package com.gh.routefly.web;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.function.Supplier;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

/**
 * 산 페이지 "🕒 지금 ○○산" 글 칸(2027-01-01 홍TV님 "모든 산에 해야겠지").
 * 사람들은 제미나이 · ChatGPT · 구글 AI 개요에 "지리산 오늘 산행 안전해?" 라고 묻고, AI 는 웹 페이지 글을 읽어 답함 - 그런데 산 페이지의 날씨 · 안전 칸은
 * 화면이 열린 뒤 js 가 받아 채워 검색 · AI 가 읽는 글에는 "이 칸에서 봅니다" 만 있었음. 이 칸은 서버가 페이지를 만들 때 같은 값(SafetyServlet.at · WxServlet.at -
 * 화면 · AI 창구와 같은 담아 두기)으로 글을 씀. 바깥이 느리면 WAIT_MS 까지만 기다림. AI 가 지난 사본을 오늘 것처럼 말하지 않게 만든 시각 · 자료마다 발표 · 관측 시각을 늘 적음.
 * 받지 못한 줄은 빼고, 하나도 없으면 칸을 넣지 않음. 페이지는 MountainServlet.PAGE_MS(10분) 동안 담아 둠.
 */
final class NowBlock {

    private NowBlock() {
    }

    static final DateTimeFormatter AT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");
    /** 칸을 넣을 자리 - 날씨 칸 바로 앞. */
    static final String ANCHOR = "<section id=\"wx\"";
    static final String[] SKY = {null, "맑음", null, "구름많음", "흐림"}, PTY = {null, "비", "비/눈", "눈", "소나기"};

    /** 두 값을 함께 기다리는 위 끝(PC-347 2027-01-01: 바깥이 느리면 첫 페이지가 7 ~ 12초 - 늦으면 받은 줄만 쓰고 그 페이지는 담지 않음, 받기는 뒤에서 이어 가 다음 요청에 씀). */
    static final long WAIT_MS = 2000;
    /** 바깥 호출 몫(응급실 · 행정동 OutQuota)을 세는 열쇠 - 검색 로봇이 산 페이지를 죽 훑어도 그 로봇 주소 몫이 아니라 이 한 몫으로(PC-347 확인할 것). */
    static final String QUOTA_KEY = "page-now";
    /** 일꾼 수 - 처음부터 8(PC-348: 처음 2 · 줄 64 로 두었더니 줄이 차야 늘어 실제로는 둘만 일해, 산 12곳을 함께 열면 7곳이 칸 없이 나갔음). 놀면 30초 뒤 줄어듦. */
    static final int WORKERS = 8;
    /** 안전 · 날씨 일꾼을 따로(PC-351: 바깥 날씨가 느리면 날씨를 기다리는 일이 일꾼을 다 차지해, 이미 받아 둔 안전 값까지 늦었음). */
    static final java.util.concurrent.ThreadPoolExecutor SAFE_POOL = pool("now-safety"), WX_POOL = pool("now-wx");

    private static java.util.concurrent.ThreadPoolExecutor pool(String name) {
        java.util.concurrent.ThreadPoolExecutor p = new java.util.concurrent.ThreadPoolExecutor(WORKERS, WORKERS, 30, java.util.concurrent.TimeUnit.SECONDS,
                new java.util.concurrent.ArrayBlockingQueue<>(64), r -> {
                    Thread th = new Thread(r, name);
                    th.setDaemon(true);
                    return th;
                });
        p.allowCoreThreadTimeOut(true);
        return p;
    }

    /** 웹앱이 내려갈 때(DbShutdown) - 두 일꾼을 멈춤. */
    static void shutdown() {
        SAFE_POOL.shutdownNow();
        WX_POOL.shutdownNow();
    }

    /** 받은 안전 · 날씨 답(못 받았으면 null)과, 둘 다 기다림 안에 끝났는지. */
    record Got(JsonObject safety, JsonObject wx, boolean done) {
    }

    /** 산 정상 자리의 안전(SafetyServlet.at - more 는 들머리들, 특보를 그 시도까지) · 날씨(WxServlet.at) - 화면 · AI 창구와 같은 담아 두기, 요청 없이. */
    static Got fetch(double lat, double lon, String more) {
        return fetch(() -> SafetyServlet.at(new double[] {lat, lon}, QUOTA_KEY, SafetyServlet.more(more)), () -> WxServlet.at(lat, lon, QUOTA_KEY), WAIT_MS);
    }

    /** 둘을 함께 부르고 waitMs 까지만 기다림. 늦은 것은 null(받기는 일꾼에서 끝까지 - 담아 두기에 들어감), 일꾼이 다 차면 그것도 null. */
    static Got fetch(Supplier<JsonObject> safety, Supplier<JsonObject> wx, long waitMs) {
        CompletableFuture<JsonObject> s = start(safety, SAFE_POOL), w = start(wx, WX_POOL);
        long until = System.currentTimeMillis() + waitMs;
        JsonObject a = get(s, until), b = get(w, until);
        return new Got(a, b, s.isDone() && w.isDone() && !s.isCompletedExceptionally() && !w.isCompletedExceptionally()
                && (a == null || !a.has("sidos_partial") && (a.has("unavailable") || warnKnown(a))));   // 시도 · 특보를 못 받았으면 다 받은 것이 아님 - 담지 않음(PC-361)
    }

    private static CompletableFuture<JsonObject> start(Supplier<JsonObject> f, java.util.concurrent.Executor pool) {
        try {
            return CompletableFuture.supplyAsync(f, pool);
        } catch (java.util.concurrent.RejectedExecutionException e) {
            return CompletableFuture.failedFuture(e);
        }
    }

    private static JsonObject get(CompletableFuture<JsonObject> f, long until) {
        try {
            return f.get(Math.max(1, until - System.currentTimeMillis()), java.util.concurrent.TimeUnit.MILLISECONDS);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return null;
        } catch (Exception e) {
            return null;   // 늦음 · 실패 - 늦은 것은 끊지 않음(끝까지 받아 담아 둠)
        }
    }

    /** 받은 것(g)으로 칸을 만들어 html 의 날씨 칸 앞에 넣음. 받은 것이 없으면 html 그대로. */
    static String insert(String html, String name, Got g, LocalDateTime now, boolean en) {
        return html == null || g == null ? html : put(html, block(name, g.safety(), g.wx(), now, en));
    }

    /** 순수 함수 - 칸(block)을 날씨 칸 앞에. block 이 null 이거나 자리가 없으면 그대로. */
    static String put(String html, String block) {
        int i = block == null ? -1 : html.indexOf(ANCHOR);
        return i < 0 ? html : html.substring(0, i) + block + html.substring(i);
    }

    /** 영어 산 페이지 말(course-kit WARN_EN · FIRE_WORD · RAIN_DIR_EN 과 같은 말, 2027-01-01 홍TV님 "영어 산 페이지에도 지금 칸 넣어줘"). */
    static final java.util.Map<String, String> WARN_EN = java.util.Map.of("강풍", "Strong wind", "호우", "Heavy rain", "한파", "Cold wave", "건조", "Dry air", "폭풍해일", "Storm surge",
            "풍랑", "High seas", "태풍", "Typhoon", "대설", "Heavy snow", "황사", "Yellow dust", "폭염", "Heat wave");
    static final java.util.Map<String, String> DIR_EN = java.util.Map.of("북", "N", "북동", "NE", "동", "E", "남동", "SE", "남", "S", "남서", "SW", "서", "W", "북서", "NW");
    static final java.util.Map<String, String> AIR_EN = java.util.Map.of("좋음", "Good", "보통", "Moderate", "나쁨", "Unhealthy", "매우나쁨", "Very unhealthy");
    static final String[] FIRE_EN = {"Low", "Moderate", "High", "Very high"};
    static final String[] SKY_EN = {null, "Clear", null, "Mostly cloudy", "Overcast"}, PTY_EN = {null, "Rain", "Rain/snow", "Snow", "Showers"};

    /** "강풍주의보" → "Strong wind advisory". 모르는 것은 그대로. */
    static String warnEn(String t) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^(.+?)(주의보|경보)$").matcher(t == null ? "" : t);
        return m.find() && WARN_EN.containsKey(m.group(1)) ? WARN_EN.get(m.group(1)) + ("경보".equals(m.group(2)) ? " warning" : " advisory") : t;
    }

    /**
     * 순수 함수 - 받은 안전(sf) · 날씨(wx) 답 → 칸 HTML. 줄이 하나도 없으면 null. now 는 서울 시각. en 이면 영어 산 페이지 글(한글 고유 이름 - 시도 · 산불 지역 · 측정소는 뺌).
     */
    /** 순수 함수 - 안전 답에 특보 줄을 쓸 만큼(특보 · 시도) 받았나. */
    static boolean warnKnown(JsonObject sf) {
        JsonObject w = sf == null ? null : obj(sf, "warn");
        return w != null && arr(w, "lines") != null && sf.has("sido");
    }

    static String block(String name, JsonObject sf, JsonObject wx, LocalDateTime now, boolean en) {
        return block(name, sf, wx, now, en, false);
    }

    /**
     * start - 산 페이지가 없는 코스의 출발점 칸(2027-01-02 홍TV님 "출발점 안전 넣기", 한국어만): 값을 출발점 자리로 받았으므로 "정상" 대신 "출발점",
     * 코스 페이지는 한 번만 받고(5분마다 새로 받지 않음) 아래 날씨 · 안전 칸이 없어 끝 글도 다르게(PC-461).
     */
    static String block(String name, JsonObject sf, JsonObject wx, LocalDateTime now, boolean en, boolean start) {
        List<String> li = new ArrayList<>(), cls = new ArrayList<>();   // cls - 줄마다 카드 모양(SafeCard 한 벌: 맨 위 판단 띠 scBan · 칸 t-*)
        JsonObject w = obj(sf, "warn");
        if (w != null && arr(w, "lines") != null && sf.has("sido")) {   // 내 시도를 모르면(응급실 주소에서 얻음) "이 산에 특보 없음" 이라 하지 않음
            List<String> mine = new ArrayList<>();
            for (JsonElement e : arr(w, "lines")) {
                JsonObject l = e.getAsJsonObject();
                if (str(l, "type") != null && l.has("mine") && l.get("mine").getAsBoolean()) mine.add(en ? warnEn(str(l, "type")) : SafetyServlet.lineText(l, str(l, "type")));
            }
            boolean many = sf.has("sidos");
            boolean isle = sf.has("warn_area");   // 울릉도 - 영어는 한글 이름 없이 "this island"(PC-435)   // 여러 시도에 걸친 산(들머리 시도까지, 2027-01-01) - 줄마다 걸린 시도를 괄호로
            String where = SafetyServlet.place(sf);
            boolean part = sf.has("sidos_partial");   // 들머리 일부 시도를 못 물음 - "특보 없음" 이라 하지 않음(PC-360)
            li.add(en ? "Weather warnings (KMA): " + (mine.isEmpty() ? (part ? "none found for the provinces checked (some trailhead provinces could not be checked - see the KMA warning map)"
                                    : "none in effect for " + (many ? "the provinces of its trailheads" : isle ? "this island" : "this province"))
                            : "⚠ " + String.join(" · ", mine) + " in effect for " + (many ? "a province of its trailheads" : isle ? "this island" : "this province"))
                    + tm(str(w, "tm"), "issued")
                    : "기상특보: " + (mine.isEmpty() ? (part ? where + "에는 특보 없음 - 들머리 일부 시 · 도는 확인하지 못함(기상청 특보 화면에서 확인)" : where + "에 발효 중인 특보 없음") : "⚠ " + (many ? "" : where + "에 ") + String.join(" · ", mine) + " 발효 중") + tm(str(w, "tm"), "발표"));
            cls.add(!mine.isEmpty() ? "scBan bad" : part ? "scBan unk" : "scBan ok");
        } else if (sf != null && sf.size() > 0 && !sf.has("unavailable")) {   // 받은 안전 답인데 // 특보 · 시도를 못 받음 - 줄을 그냥 빼면 "특보 없음" 처럼 읽힘(PC-361)
            li.add(en ? "Weather warnings (KMA): could not be checked just now - see the KMA warning map" : "기상특보: 지금 확인하지 못함(기상청 특보 화면에서 확인)");
            cls.add("scBan unk");
        }
        JsonObject r = obj(sf, "rain");
        if (r != null && str(r, "tm") != null) {
            JsonArray rs = arr(r, "rain");
            Double cnt = dbl(r, "count");
            String head = en ? "Rain radar (stations within 15 km of the summit): " : start ? "레이더 비(출발점 15km 안 관측 지점): " : "레이더 비(정상 15km 안 관측 지점): ", obs = " (" + clock(str(r, "tm"), now) + (en ? " observed)" : " 관측)");
            cls.add(cnt == null || cnt == 0 || rs == null || rs.size() == 0 ? "t-rain" : "t-rain bad");
            if (cnt == null || cnt == 0 || rs == null || rs.size() == 0) li.add(head + (en ? "no rain" : "비 없음") + obs);
            else {
                JsonObject n0 = rs.get(0).getAsJsonObject();
                String dir = str(n0, "dir");
                Double max = dbl(r, "max");
                boolean here = dir == null || dir.isEmpty();
                li.add(head + (en ? McpMore.n(r, "count") + " spots with rain · nearest " + (here ? "right here" : DIR_EN.getOrDefault(dir, dir) + " " + McpMore.n(n0, "km") + " km")
                        + (max != null ? " · strongest " + rainEn(max) + " (" + McpMore.n(r, "max") + " mm/h)" : "")
                        : McpMore.n(r, "count") + "곳에서 비 · 가까운 곳 " + (here ? "바로 근처" : dir + "쪽 " + McpMore.n(n0, "km") + "km")
                        + (max != null ? " · 가장 센 곳 " + McpMore.rainWord(max) + "(시간당 " + McpMore.n(r, "max") + "mm)" : "")) + obs);
            }
        }
        JsonObject f = obj(sf, "fire");
        if (f != null && dbl(f, "level") != null) {
            int lv = Math.max(0, Math.min(3, dbl(f, "level").intValue()));
            cls.add(lv >= 2 ? "t-fire bad" : "t-fire");
            li.add(en ? "Wildfire risk (Korea Forest Service): " + FIRE_EN[lv] + (McpMore.n(f, "meanavg") != null ? " · mean index " + McpMore.n(f, "meanavg") : "")
                    + (str(f, "date") != null ? " (analysed " + str(f, "date") + ":00)" : "")
                    : "산불위험(산림청): " + McpMore.FIRE[lv] + (str(f, "name") != null ? " - " + str(f, "name") : "") + (McpMore.n(f, "meanavg") != null ? " 평균 지수 " + McpMore.n(f, "meanavg") : "")
                    + (str(f, "date") != null ? " (" + str(f, "date") + "시 분석)" : ""));
        }
        JsonObject we = obj(wx, "weather");
        String wxHead = en ? "Summit weather " : start ? "출발점 날씨 " : "정상 날씨 ";
        if (we != null && !we.has("unavailable") && arr(we, "hours") != null) {
            LocalDate today = now.toLocalDate();
            for (LocalDate d : new LocalDate[] {today, today.plusDays(1)}) {
                String day = dayLine(we, d, d.equals(today) ? now.getHour() : 0, en);
                if (day != null) cls.add("t-wx");
                if (day != null) li.add(wxHead + (en ? (d.equals(today) ? "today " : "tomorrow ") + d.toString().substring(5) + " ("
                        + d.getDayOfWeek().getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.ENGLISH) + "): "
                        : (d.equals(today) ? "오늘 " : "내일 ") + McpMore.dayName(d.toString()) + ": ") + day);
            }
            if (li.stream().anyMatch(s -> s.startsWith(wxHead)) && str(we, "base") != null) {
                int k = li.size() - 1;
                li.set(k, li.get(k) + (en ? " (KMA short-range forecast issued " + str(we, "base") + ")" : " (기상청 단기예보 " + str(we, "base") + " 발표)"));
            }
        }
        JsonObject a = obj(wx, "air");
        if (a != null && !a.has("unavailable") && (str(a, "pm10Word") != null || str(a, "pm25Word") != null)) {
            String p10 = str(a, "pm10Word"), p25 = str(a, "pm25Word");
            cls.add("나쁨".equals(p10) || "매우나쁨".equals(p10) || "나쁨".equals(p25) || "매우나쁨".equals(p25) ? "t-air bad" : "t-air");
            li.add(en ? "Air quality (AirKorea): " + (p10 != null ? "PM10 " + AIR_EN.getOrDefault(p10, p10) : "") + (p25 != null ? (p10 != null ? " · " : "") + "PM2.5 " + AIR_EN.getOrDefault(p25, p25) : "")
                    + (str(a, "time") != null ? " (" + str(a, "time") + " measured)" : "")
                    : "미세먼지: " + (p10 != null ? "미세먼지 " + p10 : "") + (p25 != null ? " · 초미세먼지 " + p25 : "")
                    + (str(a, "station") != null ? " - " + str(a, "station") + " 측정소" : "") + (str(a, "time") != null ? " (" + str(a, "time") + " 측정)" : ""));
        }
        if (li.isEmpty()) return null;
        StringBuilder b = new StringBuilder("<section id=\"now\"><h2>🕒 ").append(en ? "Now at " : "지금 ").append(esc(name)).append("</h2><p class=\"dim\">");
        if (en) b.append("Written from KMA · Korea Forest Service values the routefly server held at ").append(now.format(AT))
                .append(" KST (refreshes itself every 5 minutes while this page is open). If this is old, check the weather and safety sections below or the KMA.</p><ul class=\"wl sc\">");
        else if (start) b.append(now.format(AT)).append(" 에 routefly 서버가 받아 둔 기상청 · 산림청 값으로 쓴 글입니다(이 코스 출발점 자리 - 정상은 더 춥고 바람이 셀 수 있음). 시각이 지난 글이면 이 페이지를 다시 열거나 기상청에서 다시 보세요.</p><ul class=\"wl sc\">");
        else b.append(now.format(AT)).append(" 에 routefly 서버가 받아 둔 기상청 · 산림청 값으로 쓴 글입니다(화면을 열어 두면 5분마다 저절로 새로 받음). 시각이 지난 글이면 아래 날씨 · 안전 칸이나 기상청에서 다시 보세요.</p><ul class=\"wl sc\">");
        for (int i = 0; i < li.size(); i++) b.append("<li class=\"").append(cls.get(i)).append("\"><span>").append(esc(li.get(i))).append("</span></li>");
        return b.append("</ul>").append(SafeCard.html(sf, wx, now, en, name, start)).append("</section>").toString();
    }

    /** course-kit rainWord(en) 와 같은 기상청 강수강도 말. */
    static String rainEn(double mmh) {
        return mmh >= 15 ? "heavy rain" : mmh >= 3 ? "moderate rain" : "light rain";
    }

    /** 순수 함수 - 그 날 from 시부터 21시까지: 최저 · 최고, 낮 하늘, 가장 높은 강수확률, 가장 센 바람. 시간 값이 없으면 null. */
    static String dayLine(JsonObject we, LocalDate d, int from, boolean en) {
        String date = d.toString();
        Integer popMax = null;
        Double wsdMax = null;
        String word = null;
        int wordGap = 99;
        String[] skyW = en ? SKY_EN : SKY, ptyW = en ? PTY_EN : PTY;
        for (JsonElement e : arr(we, "hours")) {
            JsonObject h = e.getAsJsonObject();
            String t = str(h, "t");
            if (t == null || t.length() < 16 || !t.startsWith(date)) continue;
            int hh = Integer.parseInt(t.substring(11, 13));
            if (hh < Math.max(6, from) || hh > 21) continue;
            Double pop = dbl(h, "pop"), wsd = dbl(h, "wsd"), pty = dbl(h, "pty"), sky = dbl(h, "sky");
            if (pop != null) popMax = Math.max(popMax == null ? 0 : popMax, pop.intValue());
            if (wsd != null) wsdMax = Math.max(wsdMax == null ? 0 : wsdMax, wsd);
            String wd = pty != null && pty >= 1 && pty <= 4 ? ptyW[pty.intValue()] : sky != null && sky >= 1 && sky <= 4 ? skyW[sky.intValue()] : null;
            if (wd != null && (pty != null && pty >= 1 || Math.abs(hh - 12) < wordGap)) {   // 비 · 눈이 오는 때가 있으면 그것, 없으면 12시에 가까운 하늘
                if (pty != null && pty >= 1) wordGap = -1;
                else wordGap = Math.abs(hh - 12);
                word = wd;
            }
        }
        if (popMax == null && wsdMax == null && word == null) return null;
        JsonObject day = obj(obj(we, "days"), date);
        List<String> p = new ArrayList<>();
        if (word != null) p.add(word);
        if (McpMore.n(day, "tmn") != null) p.add((en ? "low " : "최저 ") + McpMore.n(day, "tmn") + "°C");
        if (McpMore.n(day, "tmx") != null) p.add((en ? "high " : "최고 ") + McpMore.n(day, "tmx") + "°C");
        if (popMax != null) p.add((en ? "chance of rain up to " : "강수확률 최고 ") + popMax + "%");
        if (wsdMax != null) p.add((en ? "wind up to " : "바람 최고 ") + (wsdMax == Math.rint(wsdMax) ? String.valueOf(wsdMax.longValue()) : String.valueOf(Math.round(wsdMax * 10) / 10.0)) + " m/s".substring(en ? 0 : 1));
        return String.join(" · ", p);
    }

    /** 순수 함수 - 레이더 관측 "HH:mm" 에 날짜를 붙임(AI 가 읽어 간 사본이 며칠 뒤 쓰여도 어느 날 것인지 알게). 지금보다 늦은 시각이면 어제(자정 무렵). 다른 모양은 그대로. */
    static String clock(String hm, LocalDateTime now) {
        if (hm == null || !hm.matches("\\d{2}:\\d{2}")) return hm;
        LocalDate d = java.time.LocalTime.parse(hm).isAfter(now.toLocalTime()) ? now.toLocalDate().minusDays(1) : now.toLocalDate();
        return d + " " + hm;
    }

    /** "202701011000" → " (2027-01-01 10:00 발표)". 모양이 다르면 그대로 붙이고, 없으면 "". */
    static String tm(String t, String what) {
        if (t == null || t.isBlank()) return "";
        String s = t.matches("\\d{12}") ? t.substring(0, 4) + "-" + t.substring(4, 6) + "-" + t.substring(6, 8) + " " + t.substring(8, 10) + ":" + t.substring(10, 12) : t;
        return " (" + s + " " + what + ")";
    }

    private static String str(JsonObject o, String k) {
        return o != null && o.has(k) && o.get(k).isJsonPrimitive() ? o.get(k).getAsString() : null;
    }

    private static JsonObject obj(JsonObject o, String k) {
        return o != null && o.has(k) && o.get(k).isJsonObject() ? o.getAsJsonObject(k) : null;
    }

    private static JsonArray arr(JsonObject o, String k) {
        return o != null && o.has(k) && o.get(k).isJsonArray() ? o.getAsJsonArray(k) : null;
    }

    private static Double dbl(JsonObject o, String k) {
        if (o == null || !o.has(k) || !o.get(k).isJsonPrimitive()) return null;
        try { return o.get(k).getAsDouble(); } catch (NumberFormatException e) { return null; }
    }

    private static String esc(String s) {
        return s == null ? "" : s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
