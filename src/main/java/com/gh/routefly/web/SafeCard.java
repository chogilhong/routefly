package com.gh.routefly.web;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

/**
 * 산행 안전 카드 한 벌(2027-01-02 홍TV님 "세 곳 한꺼번에" - Google AI Studio 가 만든 화면처럼 맨 위 판단 띠 · 칸 · 시간대별 표 · 갖고 갈 것, 값은 우리가 받은 것만).
 * 쓰는 곳: 산 페이지 🕒 지금 칸(NowBlock - 서버 글) · AI 창구 hiking_safety 답 글(McpMore → 카드 safety-card.html) · 코스 모음 💬 물어보기(js/safe-card.js 가 같은 글을 카드로).
 * 갖고 갈 것은 받은 사실(특보 · 예보 · 관측)에서만 고르고, 숫자 기준은 기상청 것만 씀(강풍주의보 14m/s · 폭염주의보 33°C · 자외선 "높음" 6).
 */
final class SafeCard {

    private SafeCard() {
    }

    /** 기상청 육상 강풍주의보 기준(풍속 14m/s 이상) · 폭염주의보 기준(최고 33°C 이상) · 자외선 지수 "높음"(6 이상). */
    static final double WIND_ADV = 14, HEAT_ADV = 33;
    static final int UV_HIGH = 6;
    /** 시간대별 표 줄 수 · 간격(시간). */
    static final int HOURS_MAX = 6, STEP = 3;

    /** 시간대별 한 줄(값이 없으면 null). */
    record Hour(LocalDateTime at, String sky, Double tmp, Double feel, Double wsd, Integer pop) {
    }

    /** 갖고 갈 것 한 줄 - item, why(그 까닭, 늘 챙길 것은 null). */
    record Gear(String item, String why) {
    }

    /**
     * 순수 함수 - 기상청 겨울철 체감온도(기온 10°C 이하 · 바람 1.3m/s(4.8km/h) 이상일 때만, 그 밖은 null).
     * 13.12 + 0.6215T - 11.37V^0.16 + 0.3965 V^0.16 T (V 는 km/h).
     */
    static Double feels(Double t, Double wsdMs) {
        if (t == null || wsdMs == null || t > 10) return null;
        double v = wsdMs * 3.6;
        if (v < 4.8) return null;
        double p = Math.pow(v, 0.16);
        return Math.round((13.12 + 0.6215 * t - 11.37 * p + 0.3965 * p * t) * 10) / 10.0;
    }

    /** 순수 함수 - 단기예보 시간 값(we = /api/wx 의 weather)에서 지금부터 낮(6 ~ 21시) 3시간 간격으로 HOURS_MAX 줄. 오늘이 모자라면 내일 낮으로. */
    static List<Hour> hours(JsonObject we, LocalDateTime now) {
        List<Hour> out = new ArrayList<>();
        JsonArray hs = arr(we, "hours");
        if (hs == null) return out;
        Map<String, JsonObject> by = new LinkedHashMap<>();
        for (JsonElement e : hs) {
            JsonObject h = e.getAsJsonObject();
            String t = str(h, "t");
            if (t != null && t.length() >= 16) by.put(t.substring(0, 13), h);
        }
        LocalDateTime start = now.withMinute(0).withSecond(0).withNano(0).plusHours(now.getMinute() > 0 ? 1 : 0);
        for (LocalDateTime at = start; out.size() < HOURS_MAX && at.isBefore(now.plusHours(48)); at = at.plusHours(1)) {
            int hh = at.getHour();
            if (hh < 6 || hh > 21) continue;
            if (!out.isEmpty() && hh % STEP != 0) continue;   // 첫 줄은 지금 다음 시각, 그 뒤는 6 · 9 · 12 · 15 · 18 · 21시
            JsonObject h = by.get(at.toString().replace('T', ' ').substring(0, 13));
            if (h == null) continue;
            Double pty = dbl(h, "pty"), sky = dbl(h, "sky"), tmp = dbl(h, "tmp"), wsd = dbl(h, "wsd"), pop = dbl(h, "pop");
            String w = pty != null && pty >= 1 && pty <= 4 ? NowBlock.PTY[pty.intValue()] : sky != null && sky >= 1 && sky <= 4 ? NowBlock.SKY[sky.intValue()] : null;
            out.add(new Hour(at, w, tmp, feels(tmp, wsd), wsd, pop == null ? null : pop.intValue()));
        }
        return out;
    }

    /** 영어 하늘 말. */
    static String skyEn(String ko) {
        for (int i = 1; i < NowBlock.SKY.length; i++) if (ko != null && ko.equals(NowBlock.SKY[i])) return NowBlock.SKY_EN[i];
        for (int i = 1; i < NowBlock.PTY.length; i++) if (ko != null && ko.equals(NowBlock.PTY[i])) return NowBlock.PTY_EN[i];
        return ko;
    }

    /** 순수 함수 - 이 산의 특보(mine) 종류만, "강풍주의보" 등. 특보를 모르면 빈 목록. */
    static List<String> mine(JsonObject sf) {
        List<String> m = new ArrayList<>();
        JsonObject w = obj(sf, "warn");
        if (w == null || arr(w, "lines") == null) return m;
        for (JsonElement e : arr(w, "lines")) {
            JsonObject l = e.getAsJsonObject();
            if (str(l, "type") != null && l.has("mine") && l.get("mine").getAsBoolean()) m.add(str(l, "type"));
        }
        return m;
    }

    /**
     * 순수 함수 - 받은 안전(sf) · 날씨(wx) 답에서 갖고 갈 것. 받은 사실이 가리키는 것부터, 그 뒤 늘 챙길 것.
     * 사실: 특보(대설 · 한파 · 강풍 · 폭염 · 건조 · 호우), 오늘 · 내일 낮 예보(눈 · 비 · 최저 · 최고 · 바람), 레이더 비, 자외선, 미세먼지, 산불위험.
     */
    static List<Gear> gear(JsonObject sf, JsonObject wx, LocalDateTime now, boolean en) {
        List<Gear> g = new ArrayList<>();
        List<String> m = mine(sf);
        JsonObject we = obj(wx, "weather");
        boolean snow = false, rain = false;
        Double tmn = null, tmx = null, wind = null;
        LocalDate today = now.toLocalDate();
        for (Hour h : hours(we, now)) {
            if (h.sky() != null && h.sky().contains("눈")) snow = true;
            if (h.sky() != null && (h.sky().contains("비") || h.sky().equals("소나기"))) rain = true;
            if (h.wsd() != null) wind = wind == null ? h.wsd() : Math.max(wind, h.wsd());
        }
        for (LocalDate d : new LocalDate[] {today, today.plusDays(1)}) {
            JsonObject day = obj(obj(we, "days"), d.toString());
            Double a = dbl(day, "tmn"), b = dbl(day, "tmx");
            if (a != null) tmn = tmn == null ? a : Math.min(tmn, a);
            if (b != null) tmx = tmx == null ? b : Math.max(tmx, b);
        }
        for (Hour h : hours(we, now)) if (h.tmp() != null) tmn = tmn == null ? h.tmp() : Math.min(tmn, h.tmp());
        JsonObject r = obj(sf, "rain");
        Double cnt = dbl(r, "count");
        boolean radar = cnt != null && cnt > 0;
        boolean has대설 = m.stream().anyMatch(s -> s.startsWith("대설")), has한파 = m.stream().anyMatch(s -> s.startsWith("한파")),
                has강풍 = m.stream().anyMatch(s -> s.startsWith("강풍") || s.startsWith("태풍")), has폭염 = m.stream().anyMatch(s -> s.startsWith("폭염")),
                has건조 = m.stream().anyMatch(s -> s.startsWith("건조")), has호우 = m.stream().anyMatch(s -> s.startsWith("호우") || s.startsWith("태풍"));
        if (has대설 || snow || tmn != null && tmn <= 0)
            g.add(new Gear(en ? "Crampons · gaiters" : "아이젠 · 스패츠", has대설 ? (en ? "heavy snow warning" : "대설 특보")
                    : snow ? (en ? "snow in the forecast" : "눈 예보") : (en ? "below freezing (low " + fmt(tmn) + "°C) - paths can be icy" : "영하(최저 " + fmt(tmn) + "°C) - 길이 얼 수 있음")));
        if (has한파 || tmn != null && tmn <= 0)
            g.add(new Gear(en ? "Warm layer · gloves · hat · hot drink" : "여벌 보온옷 · 장갑 · 모자 · 보온병", has한파 ? (en ? "cold wave warning" : "한파 특보")
                    : (en ? "low " + fmt(tmn) + "°C" : "최저 " + fmt(tmn) + "°C")));
        if (has강풍 || wind != null && wind >= WIND_ADV)
            g.add(new Gear(en ? "Windproof jacket" : "바람막이 겉옷", has강풍 ? (en ? "strong wind warning" : "강풍 특보")
                    : (en ? "wind up to " + fmt(wind) + " m/s (KMA strong wind advisory level)" : "바람 최고 " + fmt(wind) + "m/s(기상청 강풍주의보 기준 14m/s 이상)")));
        if (has호우 || rain || radar)
            g.add(new Gear(en ? "Rain jacket · pack cover" : "우비 · 배낭 덮개", has호우 ? (en ? "heavy rain warning" : "호우 특보")
                    : rain ? (en ? "rain in the forecast" : "비 예보") : (en ? "rain on the radar now" : "지금 레이더에 비")));
        if (has폭염 || tmx != null && tmx >= HEAT_ADV)
            g.add(new Gear(en ? "Plenty of water · electrolytes" : "물 넉넉히 · 이온 음료", has폭염 ? (en ? "heat wave warning" : "폭염 특보")
                    : (en ? "high " + fmt(tmx) + "°C" : "최고 " + fmt(tmx) + "°C")));
        Integer uv = uvToday(sf, today);
        if (uv != null && uv >= UV_HIGH)
            g.add(new Gear(en ? "Sunscreen · hat · sunglasses" : "선크림 · 모자 · 선글라스", (en ? "UV index " : "자외선 지수 ") + uv + (en ? "" : " " + McpMore.uvWord(uv))));
        JsonObject a = obj(wx, "air");
        String p10 = str(a, "pm10Word"), p25 = str(a, "pm25Word");
        if (bad(p10) || bad(p25))
            g.add(new Gear(en ? "Dust mask (KF80 or better)" : "보건용 마스크(KF80 이상)", (en ? "air quality " + NowBlock.AIR_EN.getOrDefault(bad(p10) ? p10 : p25, "Unhealthy") : "미세먼지 " + (bad(p10) ? p10 : p25))));   // 영어에 한글 없이(PC-450)
        JsonObject f = obj(sf, "fire");
        Double lv = dbl(f, "level");
        if (has건조 || lv != null && lv >= 2)
            g.add(new Gear(en ? "Leave lighters and stoves at home" : "라이터 · 버너 두고 가기", has건조 ? (en ? "dry air warning" : "건조 특보")
                    : (en ? "wildfire risk " + NowBlock.FIRE_EN[Math.min(3, lv.intValue())] : "산불위험 " + McpMore.FIRE[Math.min(3, lv.intValue())])));
        g.add(new Gear(en ? "Water · snacks" : "물 · 간식", null));
        g.add(new Gear(en ? "Charged phone · power bank" : "충전한 휴대폰 · 보조배터리", null));
        g.add(new Gear(en ? "Headlamp" : "헤드랜턴", null));
        return g;
    }

    /** 순수 함수 - -7.0 → "-7", 8.6 → "8.6". */
    static String fmt(Double v) {
        if (v == null) return "";
        double r = Math.round(v * 10) / 10.0;
        return r == Math.rint(r) ? String.valueOf((long) r) : String.valueOf(r);
    }

    private static boolean bad(String w) {
        return "나쁨".equals(w) || "매우나쁨".equals(w);
    }

    /** 순수 함수 - 오늘 자외선 지수 가장 높을 때(/api/safety 의 uv). 없으면 null. */
    static Integer uvToday(JsonObject sf, LocalDate today) {
        JsonObject u = obj(sf, "uv");
        String ud = str(u, "date");
        if (ud == null || !ud.matches("\\d{10}") || arr(u, "hours") == null) return null;
        LocalDateTime b = LocalDateTime.of(Integer.parseInt(ud.substring(0, 4)), Integer.parseInt(ud.substring(4, 6)), Integer.parseInt(ud.substring(6, 8)), Integer.parseInt(ud.substring(8, 10)), 0);
        Integer max = null;
        for (JsonElement e : arr(u, "hours")) {
            JsonObject p = e.getAsJsonObject();
            Double h = dbl(p, "h"), v = dbl(p, "v");
            if (h != null && v != null && b.plusHours(h.longValue()).toLocalDate().equals(today)) max = max == null ? v.intValue() : Math.max(max, v.intValue());
        }
        return max;
    }

    /** 순수 함수 - 시간대별 한 줄 글 "01-02(토) 15시: 맑음 · -7°C(체감 -15°C) · 바람 8.6m/s · 강수확률 0%" (AI 창구 답 · 카드가 읽는 모양). */
    static String hourText(Hour h, boolean en) {
        List<String> p = new ArrayList<>();
        if (h.sky() != null) p.add(en ? skyEn(h.sky()) : h.sky());
        if (h.tmp() != null) p.add(fmt(h.tmp()) + "°C" + (h.feel() != null ? (en ? " (feels " : "(체감 ") + fmt(h.feel()) + "°C)" : ""));
        if (h.wsd() != null) p.add((en ? "wind " : "바람 ") + fmt(h.wsd()) + "m/s");
        if (h.pop() != null) p.add((en ? "rain chance " : "강수확률 ") + h.pop() + "%");
        String day = en ? h.at().toLocalDate().toString().substring(5) : McpMore.dayName(h.at().toLocalDate().toString());
        return day + " " + (en ? String.format("%02d:00", h.at().getHour()) : h.at().getHour() + "시") + ": " + String.join(" · ", p);
    }

    /** 순수 함수 - AI 창구 hiking_safety 답 뒤에 붙는 줄(시간대별 · 갖고 갈 것). 날씨를 못 받았으면 갖고 갈 것만. */
    static String text(JsonObject sf, JsonObject wx, LocalDateTime now) {
        StringBuilder t = new StringBuilder();
        JsonObject we = obj(wx, "weather");
        List<Hour> hs = hours(we, now);
        if (!hs.isEmpty()) {
            t.append("- 정상 시간대별 날씨: 기상청 단기예보").append(str(we, "base") != null ? " " + str(we, "base") + " 발표" : "").append('\n');   // 칸 이름에 쌍점을 넣지 않음(카드가 첫 쌍점으로 나눔)
            for (Hour h : hs) t.append("  ").append(hourText(h, false)).append('\n');
        }
        t.append("- 갖고 갈 것: 받은 특보 · 예보 · 관측으로 고름\n");
        for (Gear g : gear(sf, wx, now, false)) t.append("  ").append(g.item()).append(g.why() != null ? " - " + g.why() : "").append('\n');
        return t.toString();
    }

    /** 순수 함수 - 산 페이지 🕒 칸 아래 시간대별 표 · 갖고 갈 것(NowBlock 이 붙임). 둘 다 없으면 "". */
    /** start - 코스 출발점 칸(NowBlock start): 표 이름을 "출발점 시간대별 날씨" 로(PC-461). */
    static String html(JsonObject sf, JsonObject wx, LocalDateTime now, boolean en, String mountainKey, boolean start) {
        StringBuilder b = new StringBuilder();
        JsonObject we = obj(wx, "weather");
        List<Hour> hs = hours(we, now);
        if (!hs.isEmpty()) {
            b.append("<div class=\"scWrap\"><table class=\"scHours\"><caption>").append(en ? "Summit weather by hour" : start ? "출발점 시간대별 날씨" : "정상 시간대별 날씨").append("</caption><tr><th>")
                    .append(en ? "Time</th><th>Sky</th><th>Temp (feels)</th><th>Wind</th><th>Rain</th></tr>" : "시각</th><th>하늘</th><th>기온(체감)</th><th>바람</th><th>강수확률</th></tr>");
            for (Hour h : hs) {
                boolean today = h.at().toLocalDate().equals(now.toLocalDate());
                b.append("<tr><td>").append(en ? (today ? "" : "Tmrw ") + String.format("%02d:00", h.at().getHour()) : (today ? "오늘 " : "내일 ") + h.at().getHour() + "시")
                        .append("</td><td>").append(h.sky() == null ? "" : esc(en ? skyEn(h.sky()) : h.sky()))
                        .append("</td><td>").append(h.tmp() == null ? "" : fmt(h.tmp()) + "°C" + (h.feel() != null ? "<small>(" + fmt(h.feel()) + "°C)</small>" : ""))
                        .append("</td><td>").append(h.wsd() == null ? "" : fmt(h.wsd()) + "m/s").append("</td><td>").append(h.pop() == null ? "" : h.pop() + "%").append("</td></tr>");
            }
            b.append("</table></div>");
        }
        List<Gear> gs = gear(sf, wx, now, en);
        b.append("<div class=\"scGear\" data-key=\"").append(esc(mountainKey)).append("\"><b>🎒 ").append(en ? "What to bring" : "갖고 갈 것").append("</b><ul>");
        for (Gear g : gs) b.append("<li><label><input type=\"checkbox\"><span>").append(esc(g.item())).append(g.why() != null ? " <small>- " + esc(g.why()) + "</small>" : "").append("</span></label></li>");
        return b.append("</ul></div>").toString();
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
