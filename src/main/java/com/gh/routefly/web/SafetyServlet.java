package com.gh.routefly.web;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 🛟 오늘의 산행 안전(2026-10-18 홍TV님 추천). {@code GET /api/safety?lat=37.56&lon=126.97}
 * <ul>
 *   <li>가까운 응급실 - 국립중앙의료원 ErmctInfoInqireService getEgytLcinfoInqire(XML, 가까운 순, distance km). 첫 병원 주소의 맨 앞 낱말로 시도를 앎.</li>
 *   <li>산불위험 - 산림청 국립산림과학원 forestPointV2 forestPointListSidoSearchV2(시도별 d1 ~ d4 = 낮음 · 다소높음 · 높음 · 매우높음 면적 비율 %).</li>
 *   <li>자외선 - 기상청 LivingWthrIdxServiceV5 getUVIdxV5(areaNo = 시도 코드 + 0 여덟, time = 06 · 18시 발표, h0 ~ h75 = 발표부터 3시간 간격).</li>
 *   <li>기상특보 - 기상청 WthrWrnInfoService getPwnStatus(t6 = 지금 발효 중인 특보 "o 강풍주의보 : 강원도(…), 인천 …" 줄들).</li>
 * </ul>
 * 키는 safety.serviceKey(없으면 tour.serviceKey - 같은 개인 키, 서비스마다 활용 신청). 실제 응답 모양은 SafetyApiProbe → src/test/resources/safety/(2026-10-18).
 * 🌧 레이더 비구름(Radar - 기상청 API허브, 키 kma.apihub.key, 2026-11-14) → rain:{tm, seen, count, max, rain:[{km, dir, mmh}]}.
 * 부분마다 못 받으면 그 칸만 빠짐. → {@code {success, sido, er:[…], fire:{…}, uv:{…}, warn:{tm, lines:[{type, mine}]}, rain:{…}}}
 */
@WebServlet(urlPatterns = {"/api/safety"})
public class SafetyServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;

    static final String ER_URL = "https://apis.data.go.kr/B552657/ErmctInfoInqireService/getEgytLcinfoInqire";
    static final String FIRE_URL = "https://apis.data.go.kr/1400377/forestPointV2/forestPointListSidoSearchV2";
    static final String UV_URL = "https://apis.data.go.kr/1360000/LivingWthrIdxServiceV5/getUVIdxV5";
    static final String WARN_URL = "https://apis.data.go.kr/1360000/WthrWrnInfoService/getPwnStatus";
    private static final OpenApi.Cache<Object> CACHE = new OpenApi.Cache<>(400, 60L * 60 * 1000);
    private static final OpenApi.Cache<Object> SHORT = new OpenApi.Cache<>(50, 10L * 60 * 1000);   // 특보
    /** 못 받은 것 표시는 따로(점검 11차 C2 - 응급실 장애 때 좌표마다 표시가 특보를 밀어내 특보를 더 자주 물었음). */
    private static final OpenApi.Cache<Object> FAIL = new OpenApi.Cache<>(400, 10L * 60 * 1000);
    /** 응급실 목록(병원 자리 - 하루에 거의 안 바뀜)은 24시간, 자외선(하루 두 번 06 · 18시 발표, 열쇠에 발표 시각)은 13시간(점검 11차 C2 - 둘 다 1시간이었음). */
    private static final OpenApi.Cache<Object> ER_CACHE = new OpenApi.Cache<>(400, 24L * 60 * 60 * 1000), UV_CACHE = new OpenApi.Cache<>(40, 13L * 60 * 60 * 1000);
    /**
     * 응급실(좌표마다 다른 칸)을 바깥에 새로 묻는 횟수 상한 - 주소마다 한 시간 60번, 하루 3,000번(설정 quota.safety.ip · .day, 2026-11-01 점검:
     * 좌표를 0.01도씩 바꿔 가며 부르면 매번 바깥에 물어 하루 한도를 쓸 수 있었음). 산불 · 특보는 전국 하나, 자외선은 시도마다라 세지 않음.
     */
    private static final OutQuota QUOTA = OutQuota.of("safety", 60, 3000);

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        double[] at = StaysServlet.parse(req.getParameter("lat"), req.getParameter("lon"));
        if (at == null) {
            Json.fail(resp, HttpServletResponse.SC_BAD_REQUEST, "lat · lon 은 우리나라 안 좌표입니다.");
            return;
        }
        String ip = SecurityFilter.clientIp(req.getRemoteAddr(), req.getHeader("CF-Connecting-IP"), req.getHeader("X-Forwarded-For"));
        JsonObject out = at(at, ip, more(heads(req.getParameter("m"))));   // 들머리는 서버가 고른 것만(m = 산 id, PC-360 - 좌표를 받으면 남이 몫을 쓸 수 있음)
        if (out.has("unavailable")) { Json.ok(req, resp, out); return; }
        // 내 자리 답 - 이 기기 브라우저에만 1분(15차 D9: 다시 열거나 뒤로 가도 서버에 다시 물었음, 비구름 10분 단위보다 짧게). 남의 캐시 · 공용 캐시에는 안 남음(private)
        Json.okPrivate(req, resp, out);
    }

    /** 산 id → 그 산 들머리 more 값(산 페이지 · AI 창구가 코스로 처음 구한 것 하나 - 같은 산은 늘 같은 들머리, PC-360 민주지산). 재시작까지. */
    private static final java.util.Map<String, String> HEADS = new java.util.concurrent.ConcurrentHashMap<>();

    /** 산의 들머리 more 값을 적어 둠(이미 있으면 그대로) · 돌려줌. more 가 null 이면 적힌 것. 산 수(명산 + 이름난 산)만큼이라 작음. */
    static String heads(String id, String more) {
        if (id == null) return null;
        if (more != null && HEADS.size() < 1000) HEADS.putIfAbsent(id, more);
        return HEADS.get(id);
    }

    static String heads(String id) {
        return id == null || id.length() > 60 ? null : heads(id, null);
    }

    /** 산의 들머리 열쇠(한국어 id, 없으면 이름) - 한 · 영 페이지 · AI 창구가 같은 열쇠. */
    static String headKey(JsonObject peak) {
        String id = MountainServlet.str(peak, "id");
        return id != null ? id : MountainServlet.str(peak, "name");
    }

    /** 들머리 행정동 몫 - 서버가 고른 들머리만 물어 칸은 산 수 × 12 안(30일 담아 둠). 방문자 몫(WxServlet region)과 따로. */
    private static final OutQuota HEAD_QUOTA = OutQuota.of("region-heads", 3000, 3000);

    /** 한 번에 더 볼 들머리 수(more) · 서로 떨어진 거리 - 행정동은 0.01° 칸마다 30일 담아 둠. 지리산처럼 들머리가 많은 산도 다른 쪽 시도 들머리가 빠지지 않게 넉넉히. */
    static final int MORE_MAX = 12;
    static final double MORE_KM = 3;

    /** 순수 함수 - more="위도,경도;위도,경도"(산 들머리) → 우리나라 안 좌표만 MORE_MAX 개까지. 없거나 틀리면 빈 목록. */
    static List<double[]> more(String s) {
        List<double[]> out = new ArrayList<>();
        if (s == null || s.length() > 400) return out;
        for (String p : s.split(";")) {
            String[] ab = p.split(",");
            double[] x = ab.length == 2 ? StaysServlet.parse(ab[0].trim(), ab[1].trim()) : null;
            if (x != null) out.add(x);
            if (out.size() >= MORE_MAX) break;
        }
        return out;
    }

    /**
     * 순수 함수 - 산 코스들(start_lat · start_lon) → 서로 MORE_KM 넘게 떨어진 들머리 가운데 MORE_MAX 곳의 more 값(없으면 null). 산 페이지 · AI 창구가 씀.
     * 고르기는 서로 가장 먼 곳부터(첫 들머리 → 고른 곳들에서 가장 먼 곳 → …) - 앞에서부터 채우면 지리산은 12곳이 모두 경남이라 전남 · 전북이 빠졌음(PC-359).
     */
    static String moreOf(JsonArray courses) {
        List<double[]> got = new ArrayList<>();
        if (courses != null) for (JsonElement e : courses) {
            JsonObject c = e.isJsonObject() ? e.getAsJsonObject() : null;
            if (c == null || !c.has("start_lat") || !c.has("start_lon") || c.get("start_lat").isJsonNull() || c.get("start_lon").isJsonNull()) continue;
            double la = c.get("start_lat").getAsDouble(), lo = c.get("start_lon").getAsDouble();
            boolean near = false;
            for (double[] g : got) if (Radar.km(la, lo, g[0], g[1]) < MORE_KM) { near = true; break; }
            if (!near) got.add(new double[] {la, lo});
        }
        List<double[]> pick = new ArrayList<>();
        if (!got.isEmpty()) pick.add(got.remove(0));
        while (pick.size() < MORE_MAX && !got.isEmpty()) {
            int far = 0;
            double best = -1;
            for (int i = 0; i < got.size(); i++) {
                double d = Double.MAX_VALUE;
                for (double[] q : pick) d = Math.min(d, Radar.km(got.get(i)[0], got.get(i)[1], q[0], q[1]));
                if (d > best) { best = d; far = i; }
            }
            pick.add(got.remove(far));
        }
        StringBuilder b = new StringBuilder();
        for (double[] g : pick) b.append(b.length() > 0 ? ";" : "").append(String.format(Locale.ROOT, "%.4f,%.4f", g[0], g[1]));
        return b.length() == 0 ? null : b.toString();
    }

    /**
     * 그 자리의 안전 답 - 화면(doGet)과 산 페이지 🕒 지금 칸(NowBlock, 요청 없이)이 함께 씀. ip 는 응급실 바깥 호출 몫을 세는 열쇠.
     * more - 산의 다른 들머리들: 그 행정동의 시도도 특보를 봄(2027-01-01 홍TV님 "고쳐" - 지리산은 산청 응급실로 경남만 봐 구례(전남) 한파주의보를 놓쳤음). 산불위험 · 자외선은 첫 시도 그대로.
     */
    static JsonObject at(double[] at, String ip, List<double[]> more) {
        String key = RouteflyConfig.get("safety.serviceKey");
        if (key == null) key = RouteflyConfig.get("tour.serviceKey");
        JsonObject out = new JsonObject();
        out.addProperty("success", true);
        JsonObject rain = Radar.at(at[0], at[1]);   // 🌧 레이더 비구름(기상청 API허브 - 키가 따로라 공공데이터 키가 없어도, 2026-11-14)
        if (rain != null) out.add("rain", rain);
        if (key == null) { out.addProperty("unavailable", true); return out; }
        String k = URLEncoder.encode(key, StandardCharsets.UTF_8);

        String erKey = "er@" + String.format(Locale.ROOT, "%.2f,%.2f", at[0], at[1]);
        boolean erOk = ER_CACHE.get(erKey, System.currentTimeMillis()) != null || QUOTA.allow(ip, System.currentTimeMillis());   // 상한이면 응급실 칸만 빠짐(기억하지 않음)
        JsonArray er = !erOk ? null : (JsonArray) cached(erKey, ER_CACHE, () -> {
            String t = OpenApi.get(ER_URL + "?serviceKey=" + k + String.format(Locale.ROOT, "&WGS84_LON=%.5f&WGS84_LAT=%.5f", at[1], at[0]) + "&pageNo=1&numOfRows=" + ER_ASK, "SAFETY-ER");   // 치과병원을 빼고도 ER_MAX 곳 남게 넉넉히(2026-10-18 PC: 가야산 2곳뿐)
            return t == null ? null : er(t);
        });
        // 응급실이 안 잡히는 깊은 산(오대산 · 속리산, PC-348)은 특보 · 산불위험 줄이 늘 빠졌음 - 그때만 카카오 행정동(날씨 칸과 같은 것, 30일 담아 둠)의 맨 앞 낱말로
        String mid = sidoOf(er, er != null && er.size() > 0 ? null : WxServlet.region(at[0], at[1], ip));
        if (er != null) out.add("er", er);
        List<String> sidos = new ArrayList<>();
        if (mid != null) sidos.add(mid);
        boolean partial = false;
        for (double[] m : more) {
            JsonObject r = WxServlet.region(m[0], m[1], "heads", HEAD_QUOTA);
            if (r == null && !WxServlet.regionKnown(m[0], m[1])) partial = true;   // 못 물음(상한 · 연결) - 그 시도 특보를 모르니 "특보 없음" 이라 하지 않음(PC-360)
            String s = r != null && r.has("name") ? sido(r.get("name").getAsString()) : null;
            if (s != null && !sidos.stream().anyMatch(x -> shortSido(x).equals(shortSido(s)))) sidos.add(s);
        }
        if (partial) out.addProperty("sidos_partial", true);
        String sido = mid != null ? mid : sidos.isEmpty() ? null : sidos.get(0);   // 가운데 자리 시도를 몰라도(응급실 · 행정동 몫) 들머리 시도로 - 특보 · 산불 줄이 통째로 빠졌음(PC-361)
        if (sido != null) out.addProperty("sido", sido);
        if (sidos.size() > 1) {
            JsonArray a = new JsonArray();
            for (String s : sidos) a.add(s);
            out.add("sidos", a);
        }

        JsonArray fires = (JsonArray) cached("fire", CACHE, () -> {
            String t = OpenApi.get(FIRE_URL + "?serviceKey=" + k + "&pageNo=1&numOfRows=30&_type=json", "SAFETY-FIRE");
            return t == null ? null : fire(t);
        });
        JsonObject f = sido == null || fires == null ? null : pickFire(fires, sido);
        if (f != null) out.add("fire", f);

        if (f != null && f.has("code")) {
            String area = f.get("code").getAsString() + "00000000";
            String[] tm = uvTime(LocalDateTime.now(WeatherServlet.KST));
            JsonObject uv = (JsonObject) cached("uv@" + area + tm[0], UV_CACHE, () -> {
                String t = OpenApi.get(UV_URL + "?serviceKey=" + k + "&pageNo=1&numOfRows=10&dataType=JSON&areaNo=" + area + "&time=" + tm[0], "SAFETY-UV");
                return t == null ? null : uv(t);
            });
            if (uv != null) out.add("uv", uv);
        }

        JsonObject warn = (JsonObject) cached("warn", SHORT, () -> {
            String t = OpenApi.get(WARN_URL + "?serviceKey=" + k + "&pageNo=1&numOfRows=10&dataType=JSON", "SAFETY-WARN");
            return t == null ? null : warn(t);
        });
        if (warn != null) out.add("warn", mark(warn, warnSidos(at, sidos)));
        if (ulleung(at[0], at[1])) out.addProperty("warn_area", "울릉도");   // 특보 글의 곳 이름도 울릉도로(경상북도라 하면 경북 전체 특보로 읽힘 - PC-434, 홍TV님 "작업해")
        out.addProperty("source", "국립중앙의료원 · 산림청 · 기상청");
        return out;
    }

    interface Fetch { Object get(); }

    /** 받은 것은 cache 에, 못 받은 것은 10분(FAIL - 같은 실패를 되풀이하지 않게) 기억. 못 받았으면 null. 같은 열쇠는 한 번만 물음(Flight). */
    static Object cached(String key, OpenApi.Cache<Object> cache, Fetch f) {
        long now = System.currentTimeMillis();
        Object hit = cache.get(key, now);
        if (hit != null) return hit;
        if (FAIL.get("x@" + key, now) != null) return null;
        return Flight.once("safety|" + key, () -> {
            Object v = cache.get(key, System.currentTimeMillis());   // 앞 사람이 막 넣었을 수 있음
            if (v == null) {
                v = f.get();
                if (v != null) cache.put(key, v, now);
                else FAIL.put("x@" + key, Boolean.TRUE, now);
            }
            return v;
        });
    }

    /** 태그 이름마다 한 번 만든 정규식(2026-11-02 홍TV님 속도 점검: 항목 · 칸마다 새로 만들었음). 이름은 코드에 적힌 몇 가지뿐. */
    private static final java.util.concurrent.ConcurrentHashMap<String, Pattern> TAGS = new java.util.concurrent.ConcurrentHashMap<>();

    private static final Pattern ITEM = Pattern.compile("<item>(.*?)</item>", Pattern.DOTALL), WARN_LINE = Pattern.compile("^\\s*o\\s*([^:]+?)\\s*:\\s*(.+)$");

    private static String tag(String xml, String name) {
        Matcher m = TAGS.computeIfAbsent(name, n -> Pattern.compile("<" + n + ">([^<]*)</" + n + ">")).matcher(xml);
        return m.find() ? m.group(1).trim() : null;
    }

    /** 순수 함수 - 응급실 XML → [{name, addr, tel, km, lat, lon, kind}] (가까운 순 그대로, 치과병원 빼고 ER_MAX 곳까지). resultCode 00 이 아니면 null. */
    /** 응급실 몇 곳을 묻고(ER_ASK) 몇 곳을 보낼지(ER_MAX). */
    static final int ER_ASK = 8, ER_MAX = 4;

    static JsonArray er(String xml) {
        if (!"00".equals(tag(xml, "resultCode"))) return null;
        JsonArray out = new JsonArray();
        Matcher m = ITEM.matcher(xml);
        while (m.find()) {
            String it = m.group(1), name = tag(it, "dutyName"), addr = tag(it, "dutyAddr");
            if (name == null || addr == null) continue;
            // 치과병원 응급실(서울대치과병원 등)은 산행 부상 · 응급에 맞지 않아 뺌(2026-10-18 - 실제 응답에 섞여 옴)
            String kind = tag(it, "dutyDivName");
            if (kind != null && kind.contains("치과") || name.contains("치과병원")) continue;
            if (out.size() >= ER_MAX) break;
            JsonObject o = new JsonObject();
            o.addProperty("name", name);
            o.addProperty("addr", addr);
            o.addProperty("tel", tag(it, "dutyTel1"));
            o.addProperty("kind", kind);
            try { o.addProperty("km", Double.parseDouble(tag(it, "distance"))); } catch (RuntimeException e) { /* 없음 */ }
            try { o.addProperty("lat", Double.parseDouble(tag(it, "latitude"))); o.addProperty("lon", Double.parseDouble(tag(it, "longitude"))); } catch (RuntimeException e) { /* 없음 */ }
            out.add(o);
        }
        return out;
    }

    /** 순수 함수 - 시도: 가장 가까운 응급실 주소에서, 없으면 행정동 {name} 에서. 둘 다 없으면 null. */
    static String sidoOf(JsonArray er, JsonObject region) {
        if (er != null && er.size() > 0) return sido(er.get(0).getAsJsonObject().get("addr").getAsString());
        return region != null && region.has("name") ? sido(region.get("name").getAsString()) : null;
    }

    /** 순수 함수 - 주소의 맨 앞 낱말(시도) "서울특별시 종로구 …" → "서울특별시". */
    static String sido(String addr) {
        if (addr == null) return null;
        String s = addr.trim();
        int i = s.indexOf(' ');
        return i > 0 ? s.substring(0, i) : s.isEmpty() ? null : s;
    }

    /** 순수 함수 - 시도 이름 → 두 글자 줄임(서울 · 강원 · 전남 …). 전라남도 · 전남광주통합특별시는 "전남", 광주광역시는 "광주". */
    static String shortSido(String s) {
        if (s == null || s.length() < 2) return s;
        if (s.startsWith("전라남") || s.startsWith("전남")) return "전남";
        if (s.startsWith("전라북") || s.startsWith("전북")) return "전북";
        if (s.startsWith("충청남") || s.startsWith("충남")) return "충남";
        if (s.startsWith("충청북") || s.startsWith("충북")) return "충북";
        if (s.startsWith("경상남") || s.startsWith("경남")) return "경남";
        if (s.startsWith("경상북") || s.startsWith("경북")) return "경북";
        return s.substring(0, 2);
    }

    /** 순수 함수 - 산불위험 시도 목록 JSON → [{name, code, d1..d4, meanavg, maxi, date}]. 모양이 다르면 null. */
    static JsonArray fire(String text) {
        try {
            JsonObject res = JsonParser.parseString(text).getAsJsonObject().getAsJsonObject("response");
            if (!"00".equals(res.getAsJsonObject("header").get("resultCode").getAsString())) return null;
            JsonElement it = res.getAsJsonObject("body").getAsJsonObject("items").get("item");
            JsonArray list = it.isJsonArray() ? it.getAsJsonArray() : new JsonArray();
            if (it.isJsonObject()) list.add(it);
            JsonArray out = new JsonArray();
            for (JsonElement e : list) {
                JsonObject o = e.getAsJsonObject(), x = new JsonObject();
                x.addProperty("name", o.get("doname").getAsString().trim());
                x.addProperty("code", o.get("regioncode").getAsString().trim());
                for (String d : new String[] {"d1", "d2", "d3", "d4", "meanavg", "maxi"}) if (o.has(d)) x.addProperty(d, o.get(d).getAsDouble());
                if (o.has("analdate")) x.addProperty("date", o.get("analdate").getAsString().trim());
                out.add(x);
            }
            return out;
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * 순수 함수 - 시도에 맞는 산불위험 + 단계(level 0 낮음 · 1 다소높음 · 2 높음 · 3 매우높음 = 면적이 1% 라도 있는 가장 높은 단계).
     * 광주광역시 · 전라남도 주소는 전남광주통합특별시(2026)로도 찾음.
     */
    static JsonObject pickFire(JsonArray fires, String sido) {
        String s = shortSido(sido);
        for (JsonElement e : fires) {
            JsonObject o = e.getAsJsonObject();
            String n = o.get("name").getAsString();
            boolean hit = shortSido(n).equals(s) || ("광주".equals(s) && n.contains("광주"));
            if (!hit) continue;
            JsonObject x = o.deepCopy();
            int lv = 0;
            for (int i = 4; i >= 1; i--) if (o.has("d" + i) && o.get("d" + i).getAsDouble() >= 1) { lv = i - 1; break; }
            x.addProperty("level", lv);
            return x;
        }
        return null;
    }

    /** 순수 함수 - 자외선 발표 시각(06 · 18시, 10분 뒤부터로 어림) [time yyyyMMddHH]. */
    static String[] uvTime(LocalDateTime now) {
        LocalDateTime t = now.minusMinutes(10);
        LocalDateTime b = t.getHour() >= 18 ? t.withHour(18) : t.getHour() >= 6 ? t.withHour(6) : t.minusDays(1).withHour(18);
        return new String[] {b.format(DateTimeFormatter.ofPattern("yyyyMMddHH"))};
    }

    /** 순수 함수 - 자외선 JSON → {date, hours:[{h, v}]} (h = 발표부터 몇 시간, 값이 있는 것만). 모양이 다르면 null. */
    static JsonObject uv(String text) {
        try {
            JsonObject res = JsonParser.parseString(text).getAsJsonObject().getAsJsonObject("response");
            if (!"00".equals(res.getAsJsonObject("header").get("resultCode").getAsString())) return null;
            JsonElement it = res.getAsJsonObject("body").getAsJsonObject("items").get("item");
            JsonObject o = it.isJsonArray() ? it.getAsJsonArray().get(0).getAsJsonObject() : it.getAsJsonObject();
            JsonObject out = new JsonObject();
            out.addProperty("date", o.get("date").getAsString());
            JsonArray hs = new JsonArray();
            for (int h = 0; h <= 75; h += 3) {
                JsonElement v = o.get("h" + h);
                if (v == null || v.isJsonNull() || v.getAsString().isBlank()) continue;
                JsonObject p = new JsonObject();
                p.addProperty("h", h);
                p.addProperty("v", Integer.parseInt(v.getAsString().trim()));
                hs.add(p);
            }
            out.add("hours", hs);
            return out;
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** 순수 함수 - 특보 현황 JSON → {tm(yyyyMMddHHmm), lines:[{type, areas}]} (t6 의 "o 강풍주의보 : …" 줄). 발효 중인 특보가 없으면 빈 lines. */
    static JsonObject warn(String text) {
        try {
            JsonObject res = JsonParser.parseString(text).getAsJsonObject().getAsJsonObject("response");
            if (!"00".equals(res.getAsJsonObject("header").get("resultCode").getAsString())) return null;
            JsonElement it = res.getAsJsonObject("body").getAsJsonObject("items").get("item");
            JsonObject o = it.isJsonArray() ? it.getAsJsonArray().get(0).getAsJsonObject() : it.getAsJsonObject();
            JsonObject out = new JsonObject();
            out.addProperty("tm", o.has("tmFc") ? o.get("tmFc").getAsString() : null);
            JsonArray lines = new JsonArray();
            String t6 = o.has("t6") && !o.get("t6").isJsonNull() ? o.get("t6").getAsString() : "";
            for (String ln : t6.split("\\r?\\n")) {
                Matcher m = WARN_LINE.matcher(ln);
                if (!m.find()) continue;
                JsonObject x = new JsonObject();
                x.addProperty("type", m.group(1).trim());
                x.addProperty("areas", m.group(2).trim());
                lines.add(x);
            }
            out.add("lines", lines);
            return out;
        } catch (RuntimeException e) {
            return null;
        }
    }

    /**
     * 순수 함수 - 특보 줄마다 내 시도(여럿이면 그 가운데 하나)가 들어 있는지(mine)와 걸린 시도 줄임(where, 여럿일 때만 - "전남").
     * 예) 강원특별자치도 → "강원", 전북 → "전북"(t6 는 "전북자치도"), 세종 · 인천 같은 시는 이름 그대로.
     */
    static JsonObject mark(JsonObject warn, List<String> sidos) {
        JsonObject out = warn.deepCopy();
        List<List<String>> keyss = new ArrayList<>();
        for (String sido : sidos) keyss.add(keys(sido));
        for (JsonElement e : out.getAsJsonArray("lines")) {
            JsonObject l = e.getAsJsonObject();
            String a = landAreas(l.get("areas").getAsString());
            JsonArray where = new JsonArray();
            for (int i = 0; i < sidos.size(); i++)
                for (String k : keyss.get(i)) if (a.contains(k)) { where.add(shortSido(sidos.get(i))); break; }
            l.addProperty("mine", where.size() > 0);
            if (sidos.size() > 1 && where.size() > 0) l.add("where", where);
        }
        return out;
    }

    /**
     * 순수 함수 - 특보 구역 글에서 바다 구역(…앞바다 · …먼바다 · …해상, 괄호 안 작은 구역째)을 뺀 글.
     * "제주도앞바다" · "경북남부앞바다" 가 시도 낱말(제주 · 경북)에 걸려 한라산 · 경북 산에 풍랑주의보가 붙었음(2027-01-02 홍TV님 "풍랑 살펴보기").
     */
    static String landAreas(String a) {
        StringBuilder out = new StringBuilder(), cur = new StringBuilder();
        int depth = 0;
        for (int i = 0; i <= a.length(); i++) {
            char c = i < a.length() ? a.charAt(i) : ',';
            if (c == '(') depth++;
            if (c == ')') depth = Math.max(0, depth - 1);
            if (c == ',' && depth == 0) {
                String item = cur.toString().trim();
                String head = item.indexOf('(') >= 0 ? item.substring(0, item.indexOf('(')) : item;
                if (!item.isEmpty() && !head.contains("바다") && !head.contains("해상")) out.append(out.length() > 0 ? ", " : "").append(item);
                cur.setLength(0);
            } else cur.append(c);
        }
        return out.toString();
    }

    /** 순수 함수 - 울릉도 · 독도 둘레(바다뿐이라 넉넉한 네모). */
    static boolean ulleung(double lat, double lon) {
        return lat > 37.2 && lat < 37.6 && lon > 130.7 && lon < 132.0;
    }

    /**
     * 순수 함수 - 특보를 맞출 시도. 울릉도는 특보 구역 글에 경상북도와 따로 "울릉도.독도" 로 나와, 성인봉에 발효 중인 강풍주의보가 빠지고
     * 육지 경북의 한파 · 건조가 붙었음(PC-430, 2027-01-02 홍TV님 "풍랑 살펴보기" 뒤). 울릉도면 "울릉도" 한 낱말로만 맞춤(경상북도(울릉도 …) 꼴도 걸림).
     */
    static List<String> warnSidos(double[] at, List<String> sidos) {
        return ulleung(at[0], at[1]) ? List.of("울릉도") : sidos;
    }

    /** 순수 함수 - 안전 답의 시도 글: 여럿이면 줄임을 " · " 로("경남 · 전남 · 전북"), 하나면 그 이름, 모르면 null. */
    static String place(JsonObject sf) {
        if (sf.has("warn_area")) return sf.get("warn_area").getAsString();   // 울릉도 - warnSidos 와 같은 곳
        if (sf.has("sidos") && sf.get("sidos").isJsonArray()) {
            List<String> s = new ArrayList<>();
            for (JsonElement e : sf.getAsJsonArray("sidos")) s.add(shortSido(e.getAsString()));
            return String.join(" · ", s);
        }
        return sf.has("sido") ? sf.get("sido").getAsString() : null;
    }

    /** 순수 함수 - 특보 줄 이름 + 걸린 시도(여러 시도 산만 - "한파주의보(전남)"). */
    static String lineText(JsonObject l, String type) {
        if (!l.has("where") || !l.get("where").isJsonArray()) return type;
        List<String> s = new ArrayList<>();
        for (JsonElement e : l.getAsJsonArray("where")) s.add(e.getAsString());
        return type + "(" + String.join(" · ", s) + ")";
    }

    /** 순수 함수 - 시도 → 특보 글(t6)에서 찾을 이름들. */
    static List<String> keys(String sido) {
        String s = shortSido(sido);
        List<String> keys = new ArrayList<>();
        if (s != null) {
            keys.add(s);
            if ("전남".equals(s)) { keys.add("전라남도"); if (sido.contains("광주")) keys.add("광주"); }
            if ("전북".equals(s)) keys.add("전라북도");
            if ("충남".equals(s)) keys.add("충청남도");
            if ("충북".equals(s)) keys.add("충청북도");
            if ("경남".equals(s)) keys.add("경상남도");
            if ("경북".equals(s)) keys.add("경상북도");
        }
        return keys;
    }
}
