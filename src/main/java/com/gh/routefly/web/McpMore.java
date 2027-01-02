package com.gh.routefly.web;

import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.Function;

import com.gh.routefly.tidefly.Astro;
import com.gh.routefly.tidefly.TideflyServlet;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import jakarta.servlet.ServletContext;

/**
 * 🤖 AI 창구 도구 더하기(2026-12-15 홍TV님 "얼마나 사람들이 몰리겠어? 최대로 많이 넣어 줘") - 처음 네 도구(McpServlet) 밖의 것.
 * <ul>
 *   <li>바깥 자료(날씨 · 안전 · 주차 · 숙소 · 식당 · TV 맛집 · 주말 날씨 · 만조 간조)는 화면이 쓰는 우리 /api 를 서버 안에서 부름(McpApi - 같은 담아 두기).</li>
 *   <li>코스는 /api/courses(DB, 읽기만). 대피소 · 철 관측 · 산불예방 통제 · 가까운 산 · 출조 물때 이름은 웹앱 파일 · 계산값.</li>
 *   <li>여전히 위치 · 개인정보는 받지 않음 - 산 이름(출조는 포인트 이름)만. 좌표는 우리 자료의 정상 · 들머리.</li>
 * </ul>
 */
final class McpMore {

    private McpMore() {
    }

    static final int TEXT_MAX = 6000, COURSE_MAX = 15, TRAILHEADS = 3;

    /** 산 이름을 받는 도구 [이름, 제목, 설명]. */
    static final String[][] MOUNTAIN = {
        {"mountain_weather", "산 날씨",
            "Weather near a Korean mountain summit: KMA short-range forecast (hourly, about 3 days), mid-range forecast (4-10 days) and the nearest fine-dust reading, from routefly(루트플라이). Answers are in Korean."},
        {"hiking_safety", "오늘의 산행 안전",
            "Today's hiking safety near a Korean mountain: KMA weather warnings, radar rain within 15 km, Korea Forest Service wildfire risk, UV index, the nearest emergency rooms, summit weather by hour and a what-to-bring list picked from those values, from routefly(루트플라이). In an emergency call 119."},
        {"mountain_courses", "등산 코스",
            "Hiking courses that pass near a Korean mountain summit, with distance, climb, highest point and a course page URL (map, elevation profile, 3D flyover, phone trail guide), from routefly(루트플라이)."},
        {"parking_near_mountain", "들머리 주차장",
            "Public parking lots within 3 km of a Korean mountain's main trailheads (from routefly course start points), with distance, fee and spaces, from routefly(루트플라이). Data: public parking open data."},
        {"lodging_near_mountain", "들머리 숙소",
            "Lodging within 5 km of a Korean mountain's main trailhead, from routefly(루트플라이). Data: Korea Tourism Organization TourAPI. Prices and rooms are not included."},
        {"restaurants_near_mountain", "들머리 식당",
            "Restaurants within 5 km of a Korean mountain's main trailhead, from routefly(루트플라이). Data: Korea Tourism Organization TourAPI."},
        {"tv_restaurants_near_mountain", "TV 맛집",
            "Restaurants featured on Korean TV food shows within 30 km of a Korean mountain summit, from routefly(루트플라이). Data: Kakao Local search."},
        {"mountain_shelters", "국립공원 대피소",
            "Korea National Park Service shelters of a Korean mountain (national parks only) with the official booking link, from routefly(루트플라이)."},
        {"bloom_foliage_season", "꽃 · 단풍 시기",
            "Past observed dates of cherry blossom, royal azalea, azalea and autumn foliage at a Korean mountain (KMA observations, not this year's forecast), from routefly(루트플라이)."},
        {"wildfire_closures", "산불예방 통제",
            "Trail sections of a Korean national park that have been closed every spring / autumn wildfire season (Korea National Park Service records) and the link to today's official status, from routefly(루트플라이)."},
        {"nearby_mountains", "가까운 산",
            "Other Korea Forest Service top-100 and well-known mountains within 60 km of a Korean mountain, nearest first, with mountain page URLs, from routefly(루트플라이)."},
    };

    /** 산 이름 없이 받는 도구 [이름, 제목, 설명, 받는 값 이름(없으면 null), 그 설명]. */
    static final String[][] FREE = {
        {"weekend_good_mountains", "이번 주말 날씨 좋은 산",
            "Korean regions with good weather this weekend (KMA forecasts, daytime) and the top-100 mountains in each, from routefly(루트플라이).", null, null},
        {"fishing_tide", "출조 물때",
            "Sea fishing tide info for a Korean fishing point or port (Korean name): 7 days of lunar day, tide-cycle name (물때) and sunrise / sunset, plus today's high and low tides (KHOA forecast), from routefly(루트플라이) tidefly.",
            "place", "Fishing point or port name in Korean (e.g. 가거도, 대천항)"},
    };

    static boolean mountainTool(String name) {
        for (String[] t : MOUNTAIN) if (t[0].equals(name)) return true;
        return false;
    }

    static boolean freeTool(String name) {
        for (String[] t : FREE) if (t[0].equals(name)) return true;
        return false;
    }

    /** 도구 목록에 더함. */
    static void addTools(JsonArray a) {
        for (String[] t : MOUNTAIN) {
            JsonObject tool = McpServlet.tool(t[0], t[1], t[2], "mountain", "Mountain name in Korean or routefly page id (e.g. 설악산, 백운산(광양))");
            if ("hiking_safety".equals(t[0])) {   // 산행 안전 카드(MCP Apps) - 그리는 앱만 씀(McpServlet.CARD_URI)
                JsonObject meta = new JsonObject(), ui = new JsonObject();
                ui.addProperty("resourceUri", McpServlet.CARD_URI);
                meta.add("ui", ui);
                meta.addProperty("ui/resourceUri", McpServlet.CARD_URI);   // 옛 이름도(ext-apps registerAppTool 이 둘 다 씀 - PC-440)
                tool.add("_meta", meta);
            }
            a.add(tool);
        }
        for (String[] t : FREE) a.add(McpServlet.tool(t[0], t[1], t[2], t[3], t[4]));
    }

    // ------------------------------------------------------------------ 웹앱 파일(처음 한 번 읽음)

    private static volatile JsonObject close, tideRegs;
    private static volatile JsonArray tidePoints;

    /** knps-close · tidefly 포인트 · 특보구역 짝 · 대피소를 처음 한 번 읽음(못 읽으면 빈 것). */
    static void load(ServletContext ctx) {
        if (close == null) close = read(ctx, "/data/knps-close.json").map(JsonElement::getAsJsonObject).orElse(new JsonObject());
        if (tidePoints == null) tidePoints = read(ctx, "/data/tidefly-points.json").filter(JsonElement::isJsonArray).map(JsonElement::getAsJsonArray).orElse(new JsonArray());
        if (tideRegs == null) tideRegs = read(ctx, "/data/tidefly-point-wrn.json").filter(JsonElement::isJsonObject).map(JsonElement::getAsJsonObject).orElse(new JsonObject());
        Shelters.load(ctx);
    }

    private static java.util.Optional<JsonElement> read(ServletContext ctx, String path) {
        try (InputStream in = ctx.getResourceAsStream(path)) {
            return in == null ? java.util.Optional.empty() : java.util.Optional.of(JsonParser.parseString(new String(in.readAllBytes(), StandardCharsets.UTF_8)));
        } catch (Exception e) {
            return java.util.Optional.empty();
        }
    }

    // ------------------------------------------------------------------ 부르기

    /** 산행 안전 카드의 시간대별 · 갖고 갈 것에 쓰는 정상 날씨(/api/wx - 같은 담아 두기). 못 받으면 null(그때는 갖고 갈 것을 특보 · 관측만으로). */
    static JsonObject wxOf(Function<String, JsonElement> api, String at) {
        try {
            JsonElement e = api.apply("/api/wx?" + at);
            return e != null && e.isJsonObject() ? e.getAsJsonObject() : null;
        } catch (RuntimeException e) {
            return null;
        }
    }

    /** 산 하나(p - 우리 자료에서 찾은 것)로 도구 부르기. api - McpApi(시험에서는 받아 둔 답). */
    static JsonObject call(JsonElement id, String name, JsonObject p, JsonArray peaks, String base, Function<String, JsonElement> api) {
        JsonObject s = McpServlet.brief(p, base);
        String nm = MountainServlet.str(s, "name");
        double lat = p.get("lat").getAsDouble(), lon = p.get("lon").getAsDouble();
        String at = "lat=" + num(lat) + "&lon=" + num(lon);
        switch (name) {
            case "mountain_weather":
                return fromApi(id, s, nm + " 정상 자리 날씨 - 단기예보(시간별) · 중기예보(4 ~ 10일) · 미세먼지(가까운 측정소). 자료: 기상청 · 에어코리아. 정상은 보통 더 춥고 바람이 셉니다.",
                        api.apply("/api/wx?" + at), "weather", McpMore::wxText);
            case "hiking_safety":
                return fromApi(id, s, nm + " 둘레 오늘의 산행 안전 - 기상특보 · 레이더 비(15km, 지난 10분 관측) · 산불위험 · 자외선 · 가까운 응급실 · 정상 시간대별 날씨 · 갖고 갈 것. 자료: 기상청 · 산림청 · 국립중앙의료원. 위급하면 119.",
                        api.apply("/api/safety?" + at + moreParam(p, courseRows(api, lat, lon))), "safety", o -> safetyText(o, closeLine(p, nm, close)) + "\n" + SafeCard.text(o, wxOf(api, at), LocalDateTime.now(WeatherServlet.KST)).trim());
            case "mountain_courses":
                return courses(id, s, nm, courseRows(api, lat, lon), base);
            case "parking_near_mountain":
            case "lodging_near_mountain":
            case "restaurants_near_mountain":
                return nearTrailheads(id, s, nm, name, courseRows(api, lat, lon), api);
            case "tv_restaurants_near_mountain":
                return fromApi(id, s, nm + " 정상 30km 안 TV 프로그램에 나온 맛집(카카오 장소 검색, 가까운 순). 영업 · 휴무는 가게에 확인하세요.", api.apply("/api/food?" + at), "tv_food", McpMore::foodText);
            case "mountain_shelters":
                return shelters(id, s, nm, Shelters.current());
            case "bloom_foliage_season":
                return season(id, s, p, nm, LocalDate.now(WeatherServlet.KST).getMonthValue());
            case "wildfire_closures":
                return closures(id, s, p, nm, close == null ? new JsonObject() : close, LocalDate.now(WeatherServlet.KST).getMonthValue());
            case "nearby_mountains":
                return nearby(id, s, p, peaks, base);
            default:
                return McpServlet.error(id, -32602, "없는 도구입니다: " + name);
        }
    }

    /** 산 이름 없이 받는 도구. */
    static JsonObject callFree(JsonElement id, String name, JsonObject args, JsonArray peaks, String base, Function<String, JsonElement> api) {
        if ("weekend_good_mountains".equals(name))
            return fromApi(id, new JsonObject(), "이번 주말(토 · 일) 낮 날씨가 좋은 지역과 그 지역의 100대 명산. 자료: 기상청 단기 · 중기예보. 나라 전체 구역 예보라 산 위 날씨는 산 날씨(mountain_weather)로 다시 보세요.",
                    api.apply("/api/weekend"), "weekend", o -> weekendText(o, peakNames(peaks)));
        String q = McpServlet.clean(MountainServlet.str(args, "place"));
        if (q == null) return McpServlet.toolText(id, "출조 포인트 · 항구 이름(place)을 적어 주세요.", null, true);
        return tide(id, q, tidePoints == null ? new JsonArray() : tidePoints, tideRegs == null ? new JsonObject() : tideRegs, LocalDate.now(WeatherServlet.KST), base, api);
    }

    // ------------------------------------------------------------------ 순수 함수(시험)

    static String num(double v) {
        return String.format(Locale.ROOT, "%.5f", v);
    }

    /**
     * 순수 함수 - 우리 /api 답 → 도구 답: 머리 글 + fmt 가 만든 줄 글(TEXT_MAX 자까지). 못 받았거나 unavailable 이면 오류(지어내지 않음).
     * 구조 답(structuredContent)은 산 요약 s + key 칸에 받은 JSON 그대로(success 는 뺌).
     * 안전(safety)은 공공데이터 키가 없어 unavailable 이어도 레이더 비(rain)가 있으면 그것만 보임(화면 course-kit safetyRows 와 같음).
     */
    static JsonObject fromApi(JsonElement id, JsonObject s, String head, JsonElement got, String key, Function<JsonObject, String> fmt) {
        String nm = MountainServlet.str(s, "name");
        JsonObject g = got != null && got.isJsonObject() ? got.getAsJsonObject() : null;
        boolean bad = g == null || g.has("success") && !g.get("success").getAsBoolean() || g.has("unavailable") && !("safety".equals(key) && g.has("rain"));
        String body = bad ? null : fmt.apply(g);
        if (body == null || body.isBlank())
            return McpServlet.toolText(id, (nm != null ? nm + " - " : "") + "지금 이 자료를 받지 못했습니다. 잠시 뒤 다시 물어 주세요.", s.size() > 0 ? s : null, true);
        JsonObject o = g.deepCopy();
        o.remove("success");
        s.add(key, o);
        StringBuilder t = new StringBuilder(head).append('\n').append(body.length() > TEXT_MAX ? body.substring(0, TEXT_MAX) + " …(잘림 - 전체는 structuredContent)" : body);
        if (s.has("url")) t.append("\n산 페이지: ").append(MountainServlet.str(s, "url"));
        return McpServlet.toolText(id, t.toString(), s, false);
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

    /** 순수 함수 - 숫자 글(소수 .0 은 뺌). 없으면 null. */
    static String n(JsonObject o, String k) {
        Double v = dbl(o, k);
        if (v == null) return null;
        return v == Math.rint(v) ? String.valueOf(v.longValue()) : String.valueOf(Math.round(v * 10) / 10.0);
    }

    /** "2026-12-15" → "12-15(월)". 모양이 다르면 그대로. */
    static String dayName(String date) {
        try {
            LocalDate d = LocalDate.parse(date);
            return date.substring(5) + "(" + d.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.KOREAN) + ")";
        } catch (RuntimeException e) {
            return date;
        }
    }

    static final String[] SKY = {null, "맑음", null, "구름많음", "흐림"}, PTY = {null, "비", "비/눈", "눈", "소나기"};

    /** 순수 함수 - /api/wx({weather, mid, air}) → 줄 글. 받지 못한 부분은 그렇게 적음. 셋 다 없으면 null. */
    static String wxText(JsonObject o) {
        StringBuilder t = new StringBuilder();
        int got = 0;
        JsonObject w = obj(o, "weather");
        if (w != null && !w.has("unavailable") && arr(w, "hours") != null) {
            got++;
            t.append("[단기예보] ").append(str(w, "base") != null ? str(w, "base") + " 발표" : "").append(" (시간별 중 3시간마다, 06 ~ 21시)\n");
            JsonObject days = obj(w, "days");
            String cur = null;
            for (JsonElement e : arr(w, "hours")) {
                JsonObject h = e.getAsJsonObject();
                String tm = str(h, "t");
                if (tm == null || tm.length() < 16) continue;
                int hh = Integer.parseInt(tm.substring(11, 13));
                if (hh < 6 || hh > 21 || hh % 3 != 0) continue;
                String date = tm.substring(0, 10);
                if (!date.equals(cur)) {
                    cur = date;
                    t.append("- ").append(dayName(date));
                    JsonObject d = obj(days, date);
                    if (n(d, "tmn") != null) t.append(" 최저 ").append(n(d, "tmn")).append("°C");
                    if (n(d, "tmx") != null) t.append(" 최고 ").append(n(d, "tmx")).append("°C");
                    t.append('\n');
                }
                t.append("  ").append(tm.substring(11, 13)).append("시");
                if (n(h, "tmp") != null) t.append(" ").append(n(h, "tmp")).append("°C");
                Double pty = dbl(h, "pty"), sky = dbl(h, "sky");
                String word = pty != null && pty >= 1 && pty <= 4 ? PTY[pty.intValue()] : sky != null && sky >= 1 && sky <= 4 ? SKY[sky.intValue()] : null;
                if (word != null) t.append(" ").append(word);
                if (n(h, "pop") != null) t.append(" · 강수확률 ").append(n(h, "pop")).append("%");
                String pcp = str(h, "pcp");   // "1.0mm" · "1mm 미만" 처럼 mm 가 붙은 것만(뒷날은 "0" · "1" 처럼 와 뜻을 모름)
                if (pcp != null && pcp.contains("mm")) t.append(" · 강수 ").append(pcp);
                if (n(h, "wsd") != null) t.append(" · 바람 ").append(n(h, "wsd")).append("m/s");
                t.append('\n');
            }
        } else t.append("[단기예보] 지금 받지 못했습니다.\n");
        JsonObject m = obj(o, "mid");
        if (m != null && !m.has("unavailable") && obj(m, "days") != null) {
            got++;
            t.append("[중기예보] ").append(str(m, "region") != null ? str(m, "region") : "").append(str(m, "city") != null ? "(" + str(m, "city") + " 기준)" : "")
                    .append(str(m, "tmFc") != null ? " " + str(m, "tmFc") + " 발표" : "").append('\n');
            for (java.util.Map.Entry<String, JsonElement> e : obj(m, "days").entrySet()) {
                JsonObject d = e.getValue().getAsJsonObject();
                t.append("- ").append(dayName(e.getKey()));
                if (str(d, "wfAm") != null) t.append(" 오전 ").append(str(d, "wfAm")).append(n(d, "popAm") != null ? "(" + n(d, "popAm") + "%)" : "");
                if (str(d, "wfPm") != null) t.append(" · 오후 ").append(str(d, "wfPm")).append(n(d, "popPm") != null ? "(" + n(d, "popPm") + "%)" : "");
                if (n(d, "tmn") != null) t.append(" · 최저 ").append(n(d, "tmn")).append("°C");
                if (n(d, "tmx") != null) t.append(" · 최고 ").append(n(d, "tmx")).append("°C");
                t.append('\n');
            }
        } else t.append("[중기예보] 지금 받지 못했습니다.\n");
        JsonObject a = obj(o, "air");
        if (a != null && !a.has("unavailable") && (str(a, "pm10") != null || str(a, "pm25") != null)) {
            got++;
            t.append("[미세먼지] ").append(str(a, "station") != null ? str(a, "station") + " 측정소" : "").append(str(a, "dist_km") != null ? "(" + str(a, "dist_km") + "km)" : "")
                    .append(str(a, "time") != null ? " " + str(a, "time") : "").append(": ");
            if (str(a, "pm10") != null) t.append("미세먼지 ").append(str(a, "pm10")).append("㎍/㎥").append(str(a, "pm10Word") != null ? " " + str(a, "pm10Word") : "");
            if (str(a, "pm25") != null) t.append(" · 초미세먼지 ").append(str(a, "pm25")).append("㎍/㎥").append(str(a, "pm25Word") != null ? " " + str(a, "pm25Word") : "");
            t.append('\n');
            JsonObject f = obj(a, "forecast");
            if (f != null) for (java.util.Map.Entry<String, JsonElement> e : f.entrySet()) {
                JsonObject d = e.getValue().isJsonObject() ? e.getValue().getAsJsonObject() : null;
                if (d == null) continue;
                t.append("- 예보 ").append(dayName(e.getKey())).append(": 미세먼지 ").append(str(d, "pm10") != null ? str(d, "pm10") : "-")
                        .append(" · 초미세먼지 ").append(str(d, "pm25") != null ? str(d, "pm25") : "-").append('\n');
            }
        } else t.append("[미세먼지] 지금 받지 못했습니다.\n");
        return got == 0 ? null : t.toString().trim();
    }

    static final String[] FIRE = {"낮음", "다소 높음", "높음", "매우 높음"};

    /** 자외선 지수 말(course-kit uvWord 와 같은 기상청 단계). */
    static String uvWord(int v) {
        return v <= 2 ? "낮음" : v <= 5 ? "보통" : v <= 7 ? "높음" : v <= 10 ? "매우 높음" : "위험";
    }

    /** 비의 세기 말(course-kit rainWord 와 같은 기상청 강수강도). */
    static String rainWord(double mmh) {
        return mmh >= 15 ? "강한 비" : mmh >= 3 ? "보통 비" : "약한 비";
    }

    /** 순수 함수 - /api/safety → 줄 글(특보 · 레이더 비 · 산불위험 · 자외선 · 응급실). 화면 course-kit safetyRows 와 같은 말. */
    static String safetyText(JsonObject o, String closeLine) {
        StringBuilder t = new StringBuilder();
        JsonObject w = obj(o, "warn");
        if (w != null && arr(w, "lines") != null) {
            List<String> mine = new ArrayList<>(), all = new ArrayList<>();
            for (JsonElement e : arr(w, "lines")) {
                JsonObject l = e.getAsJsonObject();
                if (str(l, "type") == null) continue;
                all.add(str(l, "type"));
                if (l.has("mine") && l.get("mine").getAsBoolean()) mine.add(SafetyServlet.lineText(l, str(l, "type")));
            }
            String where = SafetyServlet.place(o);
            String at = where == null ? "이 산 시도" : (o.has("warn_area") ? "이 산 지역(" : "이 산 시도(") + where + ")";   // 울릉도는 시도가 아니라 지역(PC-434)   // 여러 시도에 걸친 산은 들머리 시도까지(2027-01-01)
            t.append("- 기상특보: ").append(mine.isEmpty() ? (!o.has("sido") ? "이 산 시도를 지금 확인하지 못함 - 전국 특보에서 이 산 지역을 확인하세요" : o.has("sidos_partial") ? at + "에는 특보 없음 - 들머리 일부 시 · 도는 확인하지 못함(기상청 특보 화면에서 확인)" : at + "에 발효 중인 특보 없음") : "⚠ " + at + "에 " + String.join(" · ", mine) + " 발효 중").append('\n');
            if (!mine.isEmpty() && closeLine != null) t.append(closeLine);
            if (!all.isEmpty() || !o.has("sido")) t.append("- 전국 특보: ").append(all.isEmpty() ? "없음" : String.join(" · ", all)).append(" (지역은 https://www.weather.go.kr/w/special-report/overall.do)\n");
        }
        JsonObject r = obj(o, "rain");
        if (r != null && str(r, "tm") != null) {
            JsonArray rs = arr(r, "rain");
            Double cnt = dbl(r, "count");
            if (cnt == null || cnt == 0 || rs == null || rs.size() == 0) t.append("- 레이더 비(15km 안 관측 지점): 비 없음 · ").append(str(r, "tm")).append(" 기준\n");
            else {
                JsonObject n0 = rs.get(0).getAsJsonObject();
                String dir = str(n0, "dir");
                Double max = dbl(r, "max");
                t.append("- 레이더 비(15km 안 관측 지점): ").append(n(r, "count")).append("곳 · 가까운 곳 ")
                        .append(dir == null || dir.isEmpty() ? "바로 이 근처" : dir + "쪽 " + n(n0, "km") + "km")
                        .append(max != null ? " · 가장 센 곳 " + rainWord(max) + "(시간당 " + n(r, "max") + "mm)" : "").append(" · ").append(str(r, "tm")).append(" 기준\n");
            }
        }
        if (o.has("unavailable")) {
            t.append("- 특보 · 산불위험 · 자외선 · 응급실은 지금 받지 못했습니다.");
            return t.toString().trim();
        }
        JsonObject f = obj(o, "fire");
        if (f != null && dbl(f, "level") != null) {
            int lv = Math.max(0, Math.min(3, dbl(f, "level").intValue()));
            t.append("- 산불위험(산림청): ").append(FIRE[lv]).append(" (").append(str(f, "name") != null ? str(f, "name") : "")
                    .append(n(f, "meanavg") != null ? " 평균 지수 " + n(f, "meanavg") : "").append(str(f, "date") != null ? " · " + str(f, "date") + "시 분석" : "").append(")\n");
        }
        JsonObject u = obj(o, "uv");
        String ud = str(u, "date");
        if (ud != null && ud.matches("\\d{10}") && arr(u, "hours") != null) {
            java.time.LocalDateTime b = java.time.LocalDateTime.of(Integer.parseInt(ud.substring(0, 4)), Integer.parseInt(ud.substring(4, 6)), Integer.parseInt(ud.substring(6, 8)), Integer.parseInt(ud.substring(8, 10)), 0);
            java.util.Map<LocalDate, Integer> max = new java.util.TreeMap<>();
            for (JsonElement e : arr(u, "hours")) {
                JsonObject p = e.getAsJsonObject();
                Double h = dbl(p, "h"), v = dbl(p, "v");
                if (h == null || v == null) continue;
                max.merge(b.plusHours(h.longValue()).toLocalDate(), v.intValue(), Math::max);
            }
            if (!max.isEmpty()) {
                List<String> ds = new ArrayList<>();
                max.forEach((d, v) -> ds.add(dayName(d.toString()) + " " + v + " " + uvWord(v)));
                t.append("- 자외선 지수(하루 가장 높을 때): ").append(String.join(" · ", ds)).append('\n');
            }
        }
        JsonArray er = arr(o, "er");
        if (er != null && er.size() > 0) {
            t.append("- 가까운 응급실(직선 거리):\n");
            for (JsonElement e : er) {
                JsonObject x = e.getAsJsonObject();
                t.append("  ").append(str(x, "name"));
                if (str(x, "kind") != null) t.append("(").append(str(x, "kind")).append(")");
                if (n(x, "km") != null) t.append(" ").append(n(x, "km")).append("km");
                if (str(x, "tel") != null) t.append(" · ").append(str(x, "tel"));
                if (str(x, "addr") != null) t.append(" · ").append(str(x, "addr"));
                t.append('\n');
            }
        }
        return t.toString().trim();
    }

    /** 순수 함수 - /api/food → 줄 글(가까운 순): 이름(종류) 거리 · 나온 프로그램 · 전화 · 주소 · 카카오맵. 없으면 null. */
    static String foodText(JsonObject o) {
        JsonArray fs = arr(o, "food");
        if (fs == null || fs.size() == 0) return null;
        StringBuilder t = new StringBuilder();
        for (JsonElement e : fs) {
            JsonObject x = e.getAsJsonObject();
            t.append("- ").append(str(x, "name"));
            if (str(x, "kind") != null) t.append("(").append(str(x, "kind")).append(")");
            Double d = dbl(x, "dist_m");
            if (d != null) t.append(" ").append(d < 1000 ? d.longValue() + "m" : Math.round(d / 100) / 10.0 + "km");
            JsonArray sh = arr(x, "shows");
            if (sh != null && sh.size() > 0) {
                List<String> ss = new ArrayList<>();
                sh.forEach(v -> ss.add(v.getAsString()));
                t.append(" · ").append(String.join(", ", ss));
            }
            if (str(x, "tel") != null && !str(x, "tel").isBlank()) t.append(" · ").append(str(x, "tel"));
            if (str(x, "addr") != null) t.append(" · ").append(str(x, "addr"));
            if (str(x, "url") != null) t.append(" · ").append(str(x, "url"));
            t.append('\n');
        }
        return t.toString().trim();
    }

    /** 산 id → 이름(주말 지역의 산). */
    static java.util.Map<String, String> peakNames(JsonArray peaks) {
        java.util.Map<String, String> m = new java.util.HashMap<>();
        if (peaks != null) for (JsonElement e : peaks) {
            JsonObject p = e.getAsJsonObject();
            String nm = str(p, "name");
            if (nm == null) continue;
            m.put(str(p, "id") != null ? str(p, "id") : nm, nm);
        }
        return m;
    }

    /** 순수 함수 - /api/weekend → 줄 글: 좋은 날이 있는 지역부터, 지역마다 날별 날씨(강수확률) · 좋음 표시 · 그 지역 100대 명산. 지역이 없으면 null. */
    static String weekendText(JsonObject o, java.util.Map<String, String> names) {
        JsonArray rs = arr(o, "regions");
        if (rs == null || rs.size() == 0) return null;
        List<String> good = new ArrayList<>(), rest = new ArrayList<>();
        for (JsonElement e : rs) {
            JsonObject r = e.getAsJsonObject();
            JsonObject days = obj(r, "days");
            if (days == null) continue;
            StringBuilder l = new StringBuilder("- ").append(str(r, "name")).append(": ");
            List<String> ds = new ArrayList<>();
            boolean any = false;
            for (java.util.Map.Entry<String, JsonElement> d : days.entrySet()) {
                JsonObject x = d.getValue().getAsJsonObject();
                boolean ok = x.has("good") && x.get("good").getAsBoolean();
                any |= ok;
                ds.add(dayName(d.getKey()) + " " + str(x, "word") + (n(x, "pop") != null ? "(" + n(x, "pop") + "%)" : "") + (ok ? " 좋음" : ""));
            }
            l.append(String.join(" · ", ds));
            JsonArray ps = arr(r, "peaks");
            if (ps != null && ps.size() > 0) {
                List<String> pn = new ArrayList<>();
                ps.forEach(p -> pn.add(names.getOrDefault(p.getAsString(), p.getAsString())));
                l.append("\n  산: ").append(String.join(", ", pn));
            }
            (any ? good : rest).add(l.toString());
        }
        if (good.isEmpty() && rest.isEmpty()) return null;
        StringBuilder t = new StringBuilder("(좋음 = 비 · 눈 · 흐림 없고 강수확률 30% 이하)\n");
        t.append(good.isEmpty() ? "[좋은 날이 있는 지역] 없음\n" : "[좋은 날이 있는 지역]\n" + String.join("\n", good) + "\n");
        if (!rest.isEmpty()) t.append("[나머지 지역]\n").append(String.join("\n", rest));
        return t.toString().trim();
    }

    /** 정상 둘레(약 ±5km 사각형)를 지나는 등산 코스 줄(/api/courses, 가까운 출발점 순). 못 받으면 null. */
    static JsonArray courseRows(Function<String, JsonElement> api, double lat, double lon) {
        double dLat = 0.05, dLon = 0.05 / Math.cos(Math.toRadians(lat));
        JsonElement e = api.apply("/api/courses?kind=hike&bbox=" + num(lon - dLon) + "," + num(lat - dLat) + "," + num(lon + dLon) + "," + num(lat + dLat));
        if (e == null || !e.isJsonObject() || !e.getAsJsonObject().has("courses") || !e.getAsJsonObject().get("courses").isJsonArray()) return null;
        return e.getAsJsonObject().getAsJsonArray("courses");
    }

    /** 순수 함수 - 코스 페이지 주소(?from=mcp). */
    static String courseUrl(String base, String id) {
        return base + "/c/" + URLEncoder.encode(id, StandardCharsets.UTF_8).replace("+", "%20") + "?from=" + Stats.FROM_MCP;
    }

    private static Double dbl(JsonObject o, String k) {
        if (o == null || !o.has(k) || !o.get(k).isJsonPrimitive()) return null;   // 저녁 발표는 오늘 최저 · 최고가 없어 날 칸이 null(점검 18차 S1 - 17 ~ 23시 500)
        try { return o.get(k).getAsDouble(); } catch (NumberFormatException e) { return null; }
    }

    /** 순수 함수 - 등산 코스 답(COURSE_MAX 줄까지): 이름 · 거리 · 오르막 · 최고 높이 · 코스 페이지. */
    static JsonObject courses(JsonElement id, JsonObject s, String nm, JsonArray rows, String base) {
        if (rows == null) return McpServlet.toolText(id, nm + " - 지금 코스를 읽지 못했습니다. 잠시 뒤 다시 물어 주세요.", s, true);
        JsonArray arr = new JsonArray();
        StringBuilder t = new StringBuilder(nm).append(" 정상 둘레를 지나는 등산 코스 ").append(rows.size()).append("개");
        t.append(rows.size() > COURSE_MAX ? "(가까운 출발점 " + COURSE_MAX + "개):" : ":");
        for (int i = 0; i < Math.min(COURSE_MAX, rows.size()); i++) {
            JsonObject r = rows.get(i).getAsJsonObject();
            String cid = MountainServlet.str(r, "course_id"), cn = MountainServlet.str(r, "name");
            if (cid == null) continue;
            Double d = dbl(r, "distance_m"), up = dbl(r, "ascent_m"), top = dbl(r, "ele_max_m");
            JsonObject o = new JsonObject();
            o.addProperty("id", cid);
            o.addProperty("name", cn);
            if (d != null) o.addProperty("distance_km", Math.round(d / 100) / 10.0);
            if (up != null) o.addProperty("ascent_m", Math.round(up));
            if (top != null) o.addProperty("highest_m", Math.round(top));
            o.addProperty("url", courseUrl(base, cid));
            arr.add(o);
            t.append("\n- ").append(cn == null ? cid : cn).append(d != null ? " · " + o.get("distance_km").getAsDouble() + "km" : "")
                    .append(up != null ? " · 오르막 " + Math.round(up) + "m" : "").append(top != null ? " · 가장 높은 곳 약 " + Math.round(top) + "m" : "")
                    .append(" · ").append(o.get("url").getAsString());
        }
        if (rows.isEmpty()) t.append(" - 찾지 못했습니다.");
        t.append("\n코스 페이지에서 지도 · 고도 그래프 · 3D 비행 · 폰 따라가기를 볼 수 있습니다. 산 페이지: ").append(MountainServlet.str(s, "url"));
        s.addProperty("course_count", rows.size());
        s.add("courses", arr);
        return McpServlet.toolText(id, t.toString(), s, false);
    }

    /** 산 · 코스들 → "&m=산 열쇠"(들머리 시도까지 특보를 봄 - 들머리는 SafetyServlet.heads 에 적어 두고 열쇠만, PC-360), 들머리가 없으면 "". */
    static String moreParam(JsonObject p, JsonArray rows) {
        String key = SafetyServlet.headKey(p);
        String m = SafetyServlet.heads(key, rows == null ? null : SafetyServlet.moreOf(rows));
        return m == null ? "" : "&m=" + java.net.URLEncoder.encode(key, java.nio.charset.StandardCharsets.UTF_8);
    }

    /** 순수 함수 - 코스 출발점들 → 서로 1km 넘게 떨어진 들머리 max 곳 [{name, lat, lon}](이름은 "A - B" 의 A, 모르면 null). */
    static List<JsonObject> trailheads(JsonArray rows, int max) {
        List<JsonObject> out = new ArrayList<>();
        if (rows == null) return out;
        for (JsonElement e : rows) {
            JsonObject r = e.getAsJsonObject();
            Double la = dbl(r, "start_lat"), lo = dbl(r, "start_lon");
            if (la == null || lo == null) continue;
            boolean near = false;
            for (JsonObject h : out) if (Radar.km(la, lo, h.get("lat").getAsDouble(), h.get("lon").getAsDouble()) < 1) near = true;
            if (near) continue;
            JsonObject h = new JsonObject();
            String cn = MountainServlet.str(r, "name");
            if (cn != null && cn.contains(" - ")) h.addProperty("name", cn.substring(0, cn.indexOf(" - ")).trim());
            h.addProperty("lat", la);
            h.addProperty("lon", lo);
            out.add(h);
            if (out.size() >= max) break;
        }
        return out;
    }

    /** 들머리 둘레 주차장(들머리 TRAILHEADS 곳) · 숙소 · 식당(첫 들머리). */
    static JsonObject nearTrailheads(JsonElement id, JsonObject s, String nm, String tool, JsonArray rows, Function<String, JsonElement> api) {
        boolean parking = "parking_near_mountain".equals(tool), food = "restaurants_near_mountain".equals(tool);
        List<JsonObject> heads = trailheads(rows, parking ? TRAILHEADS : 1);
        if (heads.isEmpty()) return McpServlet.toolText(id, nm + " - 들머리(코스 출발점)를 찾지 못했습니다.", s, true);
        JsonArray got = new JsonArray();
        StringBuilder t = new StringBuilder(nm).append(parking ? " 들머리 둘레 주차장(3km 안, 자료: 전국주차장정보표준데이터)" : food ? " 들머리 둘레 식당(5km 안, 자료: 한국관광공사 TourAPI)" : " 들머리 둘레 숙소(5km 안, 자료: 한국관광공사 TourAPI - 요금 · 빈방은 예약 사이트에서)");
        boolean any = false;
        for (JsonObject h : heads) {
            String at = "lat=" + num(h.get("lat").getAsDouble()) + "&lon=" + num(h.get("lon").getAsDouble());
            JsonElement e = api.apply(parking ? "/api/parking?" + at : "/api/stays?" + at + (food ? "&kind=food" : ""));
            if (e == null || !e.isJsonObject() || e.getAsJsonObject().has("unavailable")) continue;
            JsonObject o = e.getAsJsonObject().deepCopy();
            o.remove("success");
            o.add("trailhead", h);
            got.add(o);
            any = true;
            JsonArray list = o.has(parking ? "lots" : "stays") && o.get(parking ? "lots" : "stays").isJsonArray() ? o.getAsJsonArray(parking ? "lots" : "stays") : new JsonArray();
            t.append("\n[들머리 ").append(h.has("name") ? MountainServlet.str(h, "name") + " " : "").append(num(h.get("lat").getAsDouble())).append(", ").append(num(h.get("lon").getAsDouble())).append("]");
            if (list.isEmpty()) t.append(" 없음");
            for (int i = 0; i < Math.min(10, list.size()); i++) {
                JsonObject x = list.get(i).getAsJsonObject();
                t.append("\n- ").append(MountainServlet.str(x, "name"));
                Double dm = dbl(x, "dist_m");
                if (dm != null) t.append(" · ").append(dm < 1000 ? Math.round(dm) + "m" : Math.round(dm / 100) / 10.0 + "km");
                for (String k : new String[] {"kind", "fee", "spaces", "tel", "addr"}) {
                    String v = x.has(k) && x.get(k).isJsonPrimitive() ? x.get(k).getAsString() : null;
                    if (v != null && !v.isBlank()) t.append(" · ").append("spaces".equals(k) ? v + "면" : v);
                }
            }
        }
        if (!any) return McpServlet.toolText(id, nm + " - 지금 이 자료를 받지 못했습니다. 잠시 뒤 다시 물어 주세요.", s, true);
        s.add(parking ? "parking" : food ? "restaurants" : "lodging", got);
        t.append("\n산 페이지: ").append(MountainServlet.str(s, "url"));
        return McpServlet.toolText(id, t.toString(), s, false);
    }

    /** 순수 함수 - 국립공원 대피소(공단 자료, 이름 · 예약 받음) + 공단 예약시스템 주소. 공원이 아니면 없다고. */
    static JsonObject shelters(JsonElement id, JsonObject s, String nm, JsonObject d) {
        List<JsonObject> list = Shelters.ofPark(d, nm);
        if (list.isEmpty()) return McpServlet.toolText(id, nm + " - routefly 자료에 국립공원공단 대피소가 없습니다(국립공원 대피소만 다룹니다).", s, false);
        JsonArray arr = new JsonArray();
        StringBuilder t = new StringBuilder(nm).append(" 국립공원 대피소(국립공원공단):");
        boolean book = false;
        for (JsonObject o : list) {
            JsonObject x = new JsonObject();
            x.addProperty("name", MountainServlet.str(o, "name"));
            boolean r = o.has("reserve") && o.get("reserve").getAsBoolean();
            x.addProperty("reservation", r);
            book |= r;
            arr.add(x);
            t.append("\n- ").append(MountainServlet.str(o, "name")).append(r ? " · 예약 받음" : "");
        }
        String url = Shelters.reserveHref(d, nm);
        if (book && url != null) {
            s.addProperty("booking_url", url);
            t.append("\n예약(요금 · 남은 자리): 국립공원공단 예약시스템 ").append(url);
        }
        s.add("shelters", arr);
        t.append("\n산 페이지: ").append(MountainServlet.str(s, "url"));
        return McpServlet.toolText(id, t.toString(), s, false);
    }

    /** 순수 함수 - 산 페이지 칸 HTML → 글(목록은 "- ", 링크는 글(주소), 태그 · 문자 참조 풀기). */
    static String htmlText(String html) {
        String s = html.replaceAll("<a [^>]*href=\"([^\"]+)\"[^>]*>(.*?)</a>", "$2($1)").replaceAll("<li[^>]*>", "\n- ").replaceAll("</(h2|h3|p|ul)>", "\n")
                .replaceAll("<[^>]+>", "").replace("&nbsp;", " ").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&#39;", "'").replace("&amp;", "&");
        return s.replaceAll("[ \\t]+\\n", "\n").replaceAll("\\n{2,}", "\n").trim();
    }

    /** 순수 함수 - 벚꽃 · 철쭉 · 진달래 · 단풍 지난 관측(산 페이지 칸과 같은 글). 관측이 없으면 없다고. */
    static JsonObject season(JsonElement id, JsonObject s, JsonObject p, String nm, int month) {
        String h = MountainServlet.seasonBlock(p, nm, month);
        if (h.isEmpty()) return McpServlet.toolText(id, nm + " - 기상청 꽃 · 단풍 관측 자료가 없는 산입니다.", s, false);
        String t = htmlText(h);
        s.addProperty("season", t);
        return McpServlet.toolText(id, t + "\n산 페이지: " + MountainServlet.str(s, "url"), s, false);
    }

    /** 순수 함수 - 국립공원 산불예방 통제(해마다 이 철에 통제된 구간, 공단 기록) - 지금 철인지 함께. 공원 자료가 없으면 없다고. */
    static JsonObject closures(JsonElement id, JsonObject s, JsonObject p, String nm, JsonObject data, int month) {
        JsonObject e = park(p, nm, data);
        if (e == null) return McpServlet.toolText(id, nm + " - 국립공원 산불예방 통제 자료가 없습니다(국립공원만 다룹니다). 산림청 · 지자체 입산통제는 해당 기관 공지를 확인하세요.", s, false);
        StringBuilder t = new StringBuilder(nm).append(" 국립공원 산불예방 통제 - 해마다 이 철에 통제되어 온 구간(국립공원공단 통제이력, 오늘 상태가 아님):");
        JsonArray arr = new JsonArray();
        for (String k : new String[] {"봄철", "가을철"}) {
            if (!e.has(k) || !e.get(k).isJsonObject()) continue;
            JsonObject c = e.getAsJsonObject(k);
            int from = c.get("from").getAsInt(), to = c.get("to").getAsInt();
            boolean now = month >= from && month <= to;
            List<String> segs = new ArrayList<>();
            for (JsonElement x : c.getAsJsonArray("segs")) segs.add(x.getAsJsonArray().get(0).getAsString() + " ~ " + x.getAsJsonArray().get(1).getAsString());
            JsonObject o = new JsonObject();
            o.addProperty("season", k);
            o.addProperty("months", from + "-" + to);
            o.addProperty("record_year", c.get("year").getAsInt());
            o.addProperty("now", now);
            o.add("sections", new com.google.gson.Gson().toJsonTree(segs));
            arr.add(o);
            t.append("\n- ").append(k).append("(").append(from).append(" ~ ").append(to).append("월").append(now ? " · 지금 철" : "").append(", ").append(c.get("year").getAsInt()).append("년 기록): ")
                    .append(String.join(" · ", segs));
        }
        String url = closeUrl(p, nm, data);
        if (url != null) {
            s.addProperty("today_status_url", url);
            t.append("\n오늘 통제 상황: 국립공원공단 ").append(url);
        }
        s.add("closures", arr);
        return McpServlet.toolText(id, t.toString(), s, false);
    }

    /** 순수 함수 - knps-close.json 의 이 산 국립공원 칸(없으면 null - 국립공원이 아님). */
    static JsonObject park(JsonObject p, String nm, JsonObject data) {
        String park = MountainServlet.str(p, "id") != null ? MountainServlet.str(p, "id") : nm;
        return data != null && data.has("parks") && data.getAsJsonObject("parks").has(park) ? data.getAsJsonObject("parks").getAsJsonObject(park) : null;
    }

    /** 순수 함수 - 국립공원공단 출입통제 공지 주소(사무소가 하나면 그 세부 화면, 여럿이면 목록). 국립공원이 아니면 null. */
    static String closeUrl(JsonObject p, String nm, JsonObject data) {
        JsonObject e = park(p, nm, data);
        if (e == null) return null;
        JsonArray offices = e.has("offices") ? e.getAsJsonArray("offices") : new JsonArray();
        return offices.size() == 1 ? MountainServlet.str(data, "detail") + offices.get(0).getAsJsonArray().get(1).getAsString() : MountainServlet.str(data, "list");
    }

    /**
     * 한라산은 공단이 아니라 제주특별자치도가 관리 - 공단 자료(knps-close.json)에 없음(2027-01-02 홍TV님 "한라산 주소 달기").
     * 한라산국립공원 누리집 첫 화면 - 탐방로마다 오늘 통제가 보임(PC-426 확인 · PC-427 홍TV님 "그래", 처음 단 visithalla 는 예약 화면이라 통제가 안 보였음).
     */
    static final String HALLA = "https://www.jeju.go.kr/hallasan/index.htm";

    /**
     * 순수 함수 - 특보가 있을 때 탐방로 통제 안내 한 줄. 실시간 통제 공개 자료가 없어(data.go.kr 15179686 도 "실시간 통제 현황이 아님") 값 대신 볼 곳만
     * (2027-01-02 홍TV님 "안내 한 줄 넣기" - AI 세 곳이 "통제는 공단에서 확인" 이라고만 했음). 국립공원 · 한라산 · 그 밖.
     */
    static String closeLine(JsonObject p, String nm, JsonObject data) {
        String url = closeUrl(p, nm, data);
        String id = MountainServlet.str(p, "id") != null ? MountainServlet.str(p, "id") : nm;
        String tail = " (routefly 에는 실시간 통제 자료가 없음)\n";
        if (url != null) return "- 탐방로 통제: 특보 때는 국립공원 탐방로가 통제될 수 있습니다. 오늘 통제는 국립공원공단 출입통제 공지에서 확인하세요: " + url + tail;
        if ("한라산".equals(id)) return "- 탐방로 통제: 특보 때는 한라산 탐방로가 통제될 수 있습니다. 오늘 탐방로별 통제는 한라산국립공원(제주특별자치도) 누리집 첫 화면에서 확인하세요: " + HALLA + tail;
        return "- 입산 통제: 특보 때는 입산이 통제될 수 있습니다. 그 산을 관리하는 지자체 · 산림청 공지를 확인하세요" + tail;
    }

    /** 순수 함수 - 60km 안 100대 명산 · 이름난 산(산 페이지 아래 칸과 같은 셈 MountainServlet.nearbyBoth). */
    static JsonObject nearby(JsonElement id, JsonObject s, JsonObject p, JsonArray peaks, String base) {
        List<Object[]> near = MountainServlet.nearbyBoth(peaks, p);
        near.sort(java.util.Comparator.comparingDouble(o -> (Double) o[1]));
        JsonArray arr = new JsonArray();
        StringBuilder t = new StringBuilder(MountainServlet.str(s, "name")).append(" 둘레 60km 안 산(가까운 순):");
        for (Object[] o : near) {
            JsonObject b = McpServlet.brief((JsonObject) o[0], base);
            double km = Math.round((Double) o[1] / 100) / 10.0;
            b.addProperty("km", km);
            arr.add(b);
            t.append("\n- ").append(MountainServlet.str(b, "name")).append(b.has("height_m") ? " " + b.get("height_m").getAsInt() + "m" : "").append(" · ").append(km).append("km")
                    .append(b.get("hundred").getAsBoolean() ? " · 100대 명산" : "").append(" · ").append(MountainServlet.str(b, "url"));
        }
        if (near.isEmpty()) t.append(" 없음");
        s.add("nearby", arr);
        return McpServlet.toolText(id, t.toString(), s, false);
    }

    /** 순수 함수 - 출조 포인트 찾기: 이름이 같으면 그것, 아니면 이름에 든 것이 하나뿐일 때. 여럿이면 null(후보는 tideCandidates). */
    static JsonObject tidePoint(JsonArray points, String q) {
        JsonObject hit = TidePointServlet.find(points, q);
        if (hit != null) return hit;
        List<JsonObject> c = tideCandidates(points, q);
        return c.size() == 1 ? c.get(0) : null;
    }

    static List<JsonObject> tideCandidates(JsonArray points, String q) {
        List<JsonObject> out = new ArrayList<>();
        String k = q.replaceAll("\\s+", "");
        for (JsonElement e : points) {
            JsonObject o = e.getAsJsonObject();
            if (MountainServlet.str(o, "name") != null && MountainServlet.str(o, "name").contains(k)) out.add(o);
            if (out.size() >= McpServlet.MAX_FOUND) break;
        }
        return out;
    }

    /** 출조 물때: 7일 음력 · 물때 이름 · 일출 · 일몰(계산값 - /tide/ 페이지와 같은 셈) + 오늘 만조 · 간조(/api/tide, 국립해양조사원 예보). */
    static JsonObject tide(JsonElement id, String q, JsonArray points, JsonObject regs, LocalDate today, String base, Function<String, JsonElement> api) {
        JsonObject p = tidePoint(points, q);
        if (p == null) {
            List<JsonObject> c = tideCandidates(points, q);
            if (c.isEmpty()) return McpServlet.toolText(id, "'" + q + "' 출조 포인트를 찾지 못했습니다(국립해양조사원 바다낚시지수 포인트 · 어항 " + points.size() + "곳을 다룹니다).", null, true);
            StringBuilder t = new StringBuilder("'" + q + "' 에 맞는 포인트가 여럿입니다. 이름으로 다시 물어 주세요:");
            for (JsonObject o : c) t.append(' ').append(MountainServlet.str(o, "name")).append(';');
            return McpServlet.toolText(id, t.substring(0, t.length() - 1), null, true);
        }
        String name = MountainServlet.str(p, "name");
        List<String> reg = TideflyServlet.regIds(regs, name);
        boolean west = TideflyServlet.west(reg);
        double lat = p.get("lat").getAsDouble(), lon = p.get("lon").getAsDouble();
        JsonObject s = new JsonObject();
        s.addProperty("name", name);
        s.addProperty("area", TideflyServlet.area(reg));
        s.addProperty("kind", TidePointServlet.kind(p));
        s.addProperty("url", base + "/tide/" + TidePointServlet.enc(name));
        StringBuilder t = new StringBuilder(name).append(" (").append(TideflyServlet.area(reg)).append(" · ").append(TidePointServlet.kind(p)).append(") 7일 물때 · 일출 · 일몰(계산값, ")
                .append(west ? "서해 1 ~ 13물 · 조금 · 무시" : "남해 · 동해 · 제주 15간법").append("):");
        JsonArray days = new JsonArray();
        for (int i = 0; i < 7; i++) {
            LocalDate d = today.plusDays(i);
            int[] sun = Astro.sun(lat, lon, d);
            int ld = Astro.lunarDay(d);
            String mul = Astro.mulddae(ld, west);
            JsonObject o = new JsonObject();
            o.addProperty("date", d.toString());
            o.addProperty("lunar_day", ld);
            o.addProperty("mulddae", mul);
            o.addProperty("spring_tide", Astro.sari(ld));
            o.addProperty("sunrise", Astro.hm(sun[0]));
            o.addProperty("sunset", Astro.hm(sun[1]));
            days.add(o);
            t.append("\n- ").append(d.getMonthValue()).append("/").append(d.getDayOfMonth()).append("(").append(d.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.KOREAN)).append(") 음력 ")
                    .append(ld).append("일 · ").append(mul).append(Astro.sari(ld) ? " · 사리" : "").append(" · 일출 ").append(Astro.hm(sun[0])).append(" · 일몰 ").append(Astro.hm(sun[1]));
        }
        s.add("days", days);
        String obs = MountainServlet.str(p, "tide");
        JsonElement e = obs == null || api == null ? null : api.apply("/api/tide?obs=" + URLEncoder.encode(obs, StandardCharsets.UTF_8) + "&date=" + today);
        if (e != null && e.isJsonObject() && e.getAsJsonObject().has("tides") && !e.getAsJsonObject().has("unavailable")) {
            JsonObject o = e.getAsJsonObject();
            s.add("today_tides", o.getAsJsonArray("tides"));
            t.append("\n오늘 만조 · 간조(국립해양조사원 예보, 조석 예보지점 ").append(MountainServlet.str(o, "name") != null ? MountainServlet.str(o, "name") : MountainServlet.str(p, "tideName"))
                    .append(p.has("tideKm") ? String.format(Locale.ROOT, " · 약 %.0fkm", p.get("tideKm").getAsDouble()) : "").append("):");
            for (JsonElement x : o.getAsJsonArray("tides")) {
                JsonObject y = x.getAsJsonObject();
                t.append("\n- ").append(MountainServlet.str(y, "t")).append(" ").append(y.has("high") && y.get("high").getAsBoolean() ? "만조" : "간조")
                        .append(y.has("cm") ? " " + y.get("cm").getAsString() + "cm" : "");
            }
        } else t.append("\n오늘 만조 · 간조는 지금 받지 못했습니다.");
        t.append("\n물때표 페이지: ").append(MountainServlet.str(s, "url")).append(" · 파고 · 바람 · 특보는 routefly tidefly 에서.");
        t.append("\n사리 무렵은 물이 가장 많이 들고 빠져 갯바위 · 방파제 고립을 조심하세요. 낚시 금지 · 출입통제는 현지 공고를 확인하세요.");
        return McpServlet.toolText(id, t.toString(), s, false);
    }
}
