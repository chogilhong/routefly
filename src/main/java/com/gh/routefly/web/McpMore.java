package com.gh.routefly.web;

import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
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
            "Today's hiking safety near a Korean mountain: KMA weather warnings, radar rain within 15 km, Korea Forest Service wildfire risk, UV index and the nearest emergency rooms, from routefly(루트플라이). In an emergency call 119."},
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
        for (String[] t : MOUNTAIN) a.add(McpServlet.tool(t[0], t[1], t[2], "mountain", "Mountain name in Korean or routefly page id (e.g. 설악산, 백운산(광양))"));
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

    /** 산 하나(p - 우리 자료에서 찾은 것)로 도구 부르기. api - McpApi(시험에서는 받아 둔 답). */
    static JsonObject call(JsonElement id, String name, JsonObject p, JsonArray peaks, String base, Function<String, JsonElement> api) {
        JsonObject s = McpServlet.brief(p, base);
        String nm = MountainServlet.str(s, "name");
        double lat = p.get("lat").getAsDouble(), lon = p.get("lon").getAsDouble();
        String at = "lat=" + num(lat) + "&lon=" + num(lon);
        switch (name) {
            case "mountain_weather":
                return fromApi(id, s, nm + " 정상 자리 날씨 - 단기예보(시간별) · 중기예보(4 ~ 10일) · 미세먼지(가까운 측정소). 자료: 기상청 · 에어코리아. 정상은 보통 더 춥고 바람이 셉니다.",
                        api.apply("/api/wx?" + at), "weather");
            case "hiking_safety":
                return fromApi(id, s, nm + " 둘레 오늘의 산행 안전 - 기상특보 · 레이더 비(15km, 지난 10분 관측) · 산불위험 · 자외선 · 가까운 응급실. 자료: 기상청 · 산림청 · 국립중앙의료원. 위급하면 119.",
                        api.apply("/api/safety?" + at), "safety");
            case "mountain_courses":
                return courses(id, s, nm, courseRows(api, lat, lon), base);
            case "parking_near_mountain":
            case "lodging_near_mountain":
            case "restaurants_near_mountain":
                return nearTrailheads(id, s, nm, name, courseRows(api, lat, lon), api);
            case "tv_restaurants_near_mountain":
                return fromApi(id, s, nm + " 정상 30km 안 TV 프로그램에 나온 맛집(카카오 장소 검색, 가까운 순). 영업 · 휴무는 가게에 확인하세요.", api.apply("/api/food?" + at), "tv_food");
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
    static JsonObject callFree(JsonElement id, String name, JsonObject args, String base, Function<String, JsonElement> api) {
        if ("weekend_good_mountains".equals(name))
            return fromApi(id, new JsonObject(), "이번 주말(토 · 일) 낮 날씨가 좋은 지역과 그 지역의 100대 명산. 자료: 기상청 단기 · 중기예보. 나라 전체 구역 예보라 산 위 날씨는 산 날씨(mountain_weather)로 다시 보세요.",
                    api.apply("/api/weekend"), "weekend");
        String q = McpServlet.clean(MountainServlet.str(args, "place"));
        if (q == null) return McpServlet.toolText(id, "출조 포인트 · 항구 이름(place)을 적어 주세요.", null, true);
        return tide(id, q, tidePoints == null ? new JsonArray() : tidePoints, tideRegs == null ? new JsonObject() : tideRegs, LocalDate.now(WeatherServlet.KST), base, api);
    }

    // ------------------------------------------------------------------ 순수 함수(시험)

    static String num(double v) {
        return String.format(Locale.ROOT, "%.5f", v);
    }

    /**
     * 순수 함수 - 우리 /api 답 → 도구 답: 머리 글 + 받은 JSON(success 는 뺌, TEXT_MAX 자까지). 못 받았거나 unavailable 이면 오류(지어내지 않음).
     * 구조 답(structuredContent)은 산 요약 s + key 칸에 받은 JSON 그대로.
     */
    static JsonObject fromApi(JsonElement id, JsonObject s, String head, JsonElement got, String key) {
        String nm = MountainServlet.str(s, "name");
        if (got == null || !got.isJsonObject() || got.getAsJsonObject().has("unavailable") || got.getAsJsonObject().has("success") && !got.getAsJsonObject().get("success").getAsBoolean())
            return McpServlet.toolText(id, (nm != null ? nm + " - " : "") + "지금 이 자료를 받지 못했습니다. 잠시 뒤 다시 물어 주세요.", s.size() > 0 ? s : null, true);
        JsonObject o = got.getAsJsonObject().deepCopy();
        o.remove("success");
        s.add(key, o);
        String j = o.toString();
        StringBuilder t = new StringBuilder(head).append('\n').append(j.length() > TEXT_MAX ? j.substring(0, TEXT_MAX) + " …(잘림 - 전체는 structuredContent)" : j);
        if (s.has("url")) t.append("\n산 페이지: ").append(MountainServlet.str(s, "url"));
        return McpServlet.toolText(id, t.toString(), s, false);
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
        return o.has(k) && o.get(k).isJsonPrimitive() ? o.get(k).getAsDouble() : null;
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
        String park = MountainServlet.str(p, "id") != null ? MountainServlet.str(p, "id") : nm;
        JsonObject e = data.has("parks") && data.getAsJsonObject("parks").has(park) ? data.getAsJsonObject("parks").getAsJsonObject(park) : null;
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
        JsonArray offices = e.has("offices") ? e.getAsJsonArray("offices") : new JsonArray();
        String url = offices.size() == 1 ? MountainServlet.str(data, "detail") + offices.get(0).getAsJsonArray().get(1).getAsString() : MountainServlet.str(data, "list");
        if (url != null) {
            s.addProperty("today_status_url", url);
            t.append("\n오늘 통제 상황: 국립공원공단 ").append(url);
        }
        s.add("closures", arr);
        return McpServlet.toolText(id, t.toString(), s, false);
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
