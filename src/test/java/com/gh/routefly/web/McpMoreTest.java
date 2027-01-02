package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Function;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 🤖 AI 창구 도구 더하기 13개(2026-12-15 홍TV님 "얼마나 사람들이 몰리겠어? 최대로 많이 넣어 줘") - 날씨 · 안전 · 코스 · 주차 · 숙소 · 식당 · TV 맛집 ·
 * 대피소 · 꽃 단풍 · 산불예방 통제 · 가까운 산 · 주말 날씨 좋은 산 · 출조 물때. 바깥 자료는 우리 /api 를 서버 안에서 부름(McpApi) - 시험은 받은 답을 흉내 냄.
 */
public class McpMoreTest {

    static final String BASE = McpServletTest.BASE;

    private static JsonObject call(JsonArray p, String tool, String args, Function<String, JsonElement> api) {
        return McpServlet.handle(McpServletTest.rpc("tools/call", "{\"name\":\"" + tool + "\",\"arguments\":" + args + "}"), p, null, BASE, (a, b) -> null, api)
                .getAsJsonObject("result");
    }

    private static String text(JsonObject r) {
        String s = r.getAsJsonArray("content").get(0).getAsJsonObject().get("text").getAsString();
        return s.startsWith(McpServlet.SOURCE + "\n") ? s.substring(McpServlet.SOURCE.length() + 1) : s;   // 첫 줄 출처(McpSourceTest)는 빼고 봄
    }

    private static boolean err(JsonObject r) {
        return r.has("isError") && r.get("isError").getAsBoolean();
    }

    @Test
    public void 도구_목록_17개() throws Exception {
        JsonArray tools = McpServlet.tools();
        assertEquals(17, tools.size());
        java.util.Set<String> names = new java.util.HashSet<>();
        for (JsonElement e : tools) assertTrue("이름 겹침 없음", names.add(e.getAsJsonObject().get("name").getAsString()));
        JsonObject weekend = null;
        for (JsonElement e : tools) if ("weekend_good_mountains".equals(e.getAsJsonObject().get("name").getAsString())) weekend = e.getAsJsonObject();
        assertFalse("주말 날씨 좋은 산은 받는 값 없음", weekend.getAsJsonObject("inputSchema").has("required"));
        assertEquals("통계 칸 이름도 17개(도구 title)", 17, Stats.MCP_TOOLS.size());
        assertEquals("산 날씨", Stats.MCP_TOOLS.get("mountain_weather"));
        assertEquals("산 안내", Stats.MCP_TOOLS.get("mountain_info"));
    }

    @Test
    public void 바깥_자료는_우리_api_로() throws Exception {
        JsonArray p = McpServletTest.peaks();
        List<String> asked = new ArrayList<>();
        JsonElement wx = JsonParser.parseString(read("wx/wx-baekdam.json"));
        Function<String, JsonElement> api = path -> {
            asked.add(path);
            if (path.startsWith("/api/wx?")) return wx;
            if (path.startsWith("/api/safety?")) return JsonParser.parseString("{\"success\":true,\"unavailable\":true}");
            return null;
        };
        JsonObject r = call(p, "mountain_weather", "{\"mountain\":\"설악산\"}", api);
        assertFalse(text(r), err(r));
        assertTrue(text(r), text(r).startsWith("설악산 정상 자리 날씨") && text(r).contains("[단기예보]") && !text(r).contains("{\"") && !text(r).contains("\"success\"") && text(r).contains("?from=mcp"));
        assertTrue("정상 좌표로 물음", asked.get(0).matches("/api/wx\\?lat=38\\.\\d{5}&lon=128\\.\\d{5}"));
        assertEquals("구조 답은 받은 JSON 그대로", "간성읍", r.getAsJsonObject("structuredContent").getAsJsonObject("weather").getAsJsonObject("air").get("station").getAsString());
        // 못 받음 · unavailable 은 오류(지어내지 않음)
        JsonObject s = call(p, "hiking_safety", "{\"mountain\":\"설악산\"}", api);
        assertTrue(err(s) && text(s).contains("받지 못했습니다"));
        assertTrue(err(call(p, "tv_restaurants_near_mountain", "{\"mountain\":\"설악산\"}", api)));
        assertTrue("주말(받는 값 없음)도 못 받으면 오류", err(call(p, "weekend_good_mountains", "{}", api)));
        assertTrue("산을 모르면 오류", err(call(p, "mountain_weather", "{\"mountain\":\"없는산이름\"}", api)));
    }

    private static String read(String res) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/test/resources/" + res)), StandardCharsets.UTF_8);
    }

    /** 2026-12-15 홍TV님 "그래 그렇게 해" - 날씨 · 안전 · TV 맛집 · 주말 네 도구도 JSON 덩어리가 아니라 읽기 쉬운 줄 글로(받은 실제 응답으로 봄). */
    @Test
    public void 네_도구_줄_글() throws Exception {
        String w = McpMore.wxText(JsonParser.parseString(read("wx/wx-baekdam.json")).getAsJsonObject());
        assertTrue(w, w.startsWith("[단기예보] 2026-11-24 11:00 발표"));
        assertTrue(w, w.contains("- 11-25(수) 최저 -12°C 최고 -2°C\n"));
        assertTrue(w, w.contains("  12시 -7°C 맑음 · 강수확률 0% · 바람 8.6m/s\n"));
        assertTrue(w, w.contains("[중기예보] 강원 영동(강릉 기준) 2026-11-24 06:00 발표\n- 11-28(토) 오전 구름많음(20%) · 오후 구름많음(20%) · 최저 7°C · 최고 12°C"));
        assertTrue(w, w.contains("[미세먼지] 간성읍 측정소(14.8km) 2026-11-24 13:00: 미세먼지 25㎍/㎥ 좋음 · 초미세먼지 2㎍/㎥ 좋음"));
        assertFalse("3시간마다만", w.contains("  13시 "));
        assertTrue(w, w.contains("  15시 9°C 비 · 강수확률 60% · 바람 2m/s\n"));   // pcp "1" 은 뜻을 몰라 안 적음
        JsonObject part = JsonParser.parseString(read("wx/wx-baekdam.json")).getAsJsonObject();
        part.getAsJsonObject("mid").addProperty("unavailable", true);
        assertTrue("못 받은 부분은 그렇게 적음", McpMore.wxText(part).contains("[중기예보] 지금 받지 못했습니다."));

        JsonObject sf = new JsonObject();
        sf.add("er", SafetyServlet.er(read("safety/er-near.xml")));
        sf.add("fire", SafetyServlet.pickFire(SafetyServlet.fire(read("safety/fire-sido.json")), "서울특별시"));
        sf.add("uv", SafetyServlet.uv(read("safety/uv.json")));
        sf.add("warn", SafetyServlet.mark(SafetyServlet.warn(read("safety/warn-status.json")), java.util.List.of("서울특별시")));
        sf.add("rain", JsonParser.parseString("{\"tm\":\"14:30\",\"seen\":9,\"count\":2,\"max\":4.5,\"rain\":[{\"km\":3.2,\"dir\":\"북동\",\"mmh\":1.0}]}"));
        String t = McpMore.safetyText(sf, null);
        assertTrue(t, t.contains("- 기상특보: "));
        assertTrue(t, t.contains("- 레이더 비(15km 안 관측 지점): 2곳 · 가까운 곳 북동쪽 3.2km · 가장 센 곳 보통 비(시간당 4.5mm) · 14:30 기준"));
        assertTrue(t, t.contains("- 산불위험(산림청): 낮음 (서울특별시 평균 지수 12 · 2026-10-18 17시 분석)"));
        assertTrue(t, t.contains("- 자외선 지수(하루 가장 높을 때): 10-18(일) "));
        assertTrue(t, t.contains("- 가까운 응급실(직선 거리):\n  "));
        JsonObject noKey = JsonParser.parseString("{\"success\":true,\"unavailable\":true,\"rain\":{\"tm\":\"14:30\",\"seen\":9,\"count\":0,\"max\":0,\"rain\":[]}}").getAsJsonObject();
        assertEquals("키가 없어도 레이더는", "- 레이더 비(15km 안 관측 지점): 비 없음 · 14:30 기준\n- 특보 · 산불위험 · 자외선 · 응급실은 지금 받지 못했습니다.", McpMore.safetyText(noKey, null));
        JsonObject r = McpMore.fromApi(null, new JsonObject(), "머리", noKey, "safety", o -> McpMore.safetyText(o, null)).getAsJsonObject("result");
        assertFalse("레이더만 있어도 답함", err(r));
        assertTrue(text(r), text(r).startsWith("머리\n- 레이더 비"));

        String f = McpMore.foodText(JsonParser.parseString(read("food/tv30-seoraksan.json")).getAsJsonObject());
        assertTrue(f, f.startsWith("- 신토불이(한식) 2.8km · 백반기행 · 033-672-3539 · 강원특별자치도 양양군 서면 설악로 1165 · https://place.map.kakao.com/10609225\n"));

        JsonObject wk = new JsonObject();
        JsonArray rs = new JsonArray();
        for (Object[] x : new Object[][] {{"서울, 인천, 경기도", "맑음", 10, "bukhansan"}, {"강원도영동", "비", 60, "seoraksan"}}) {
            JsonObject g = new JsonObject(), days = new JsonObject();
            g.addProperty("code", "x");
            g.addProperty("name", (String) x[0]);
            days.add("2026-12-19", WeekendServlet.day((String) x[1], (Integer) x[2]));
            days.add("2026-12-20", WeekendServlet.day("흐림", 20));
            g.add("days", days);
            JsonArray ps = new JsonArray();
            ps.add((String) x[3]);
            g.add("peaks", ps);
            rs.add(g);
        }
        wk.add("regions", rs);
        java.util.Map<String, String> names = new java.util.HashMap<>();
        names.put("bukhansan", "북한산");
        String k = McpMore.weekendText(wk, names);
        assertTrue(k, k.contains("[좋은 날이 있는 지역]\n- 서울, 인천, 경기도: 12-19(토) 맑음(10%) 좋음 · 12-20(일) 흐림(20%)\n  산: 북한산\n[나머지 지역]\n- 강원도영동: 12-19(토) 비(60%) · 12-20(일) 흐림(20%)\n  산: seoraksan"));
        assertNull("지역이 없으면 오류로", McpMore.weekendText(new JsonObject(), names));
    }

    @Test
    public void 코스와_들머리() throws Exception {
        JsonArray p = McpServletTest.peaks();
        JsonArray rows = JsonParser.parseString("["
                + "{\"course_id\":\"knps-1\",\"name\":\"오색탐방지원센터 - 대청봉\",\"distance_m\":5012,\"ascent_m\":1365,\"ele_max_m\":1707,\"start_lat\":38.0786,\"start_lon\":128.5357},"
                + "{\"course_id\":\"knps-2\",\"name\":\"오색 - 끝청\",\"distance_m\":6000,\"start_lat\":38.0790,\"start_lon\":128.5360},"   // 앞 들머리 1km 안 - 하나로
                + "{\"course_id\":\"knps-3\",\"name\":\"한계령 - 대청봉\",\"distance_m\":8300,\"start_lat\":38.1046,\"start_lon\":128.4174}]").getAsJsonArray();
        List<String> asked = new ArrayList<>();
        Function<String, JsonElement> api = path -> {
            asked.add(path);
            if (path.startsWith("/api/courses?kind=hike&bbox=")) { JsonObject o = new JsonObject(); o.addProperty("success", true); o.add("courses", rows); return o; }
            if (path.startsWith("/api/parking?")) return JsonParser.parseString("{\"success\":true,\"lots\":[{\"name\":\"오색주차장\",\"dist_m\":320,\"fee\":\"유료\",\"spaces\":120}]}");
            if (path.startsWith("/api/stays?") && path.endsWith("&kind=food")) return JsonParser.parseString("{\"success\":true,\"stays\":[{\"name\":\"산채식당\",\"dist_m\":1500,\"tel\":\"033-000-0000\"}]}");
            return null;
        };
        JsonObject c = call(p, "mountain_courses", "{\"mountain\":\"설악산\"}", api);
        assertTrue(text(c), text(c).startsWith("설악산 정상 둘레를 지나는 등산 코스 3개:")
                && text(c).contains("- 오색탐방지원센터 - 대청봉 · 5.0km · 오르막 1365m · 가장 높은 곳 약 1707m · " + BASE + "/c/knps-1?from=mcp"));
        assertEquals(3, c.getAsJsonObject("structuredContent").getAsJsonArray("courses").size());
        asked.clear();
        JsonObject k = call(p, "parking_near_mountain", "{\"mountain\":\"설악산\"}", api);
        assertEquals("1km 안 출발점은 하나로 - 들머리 둘에 주차장을 물음", 2, asked.stream().filter(x -> x.startsWith("/api/parking?")).count());
        assertTrue(text(k), text(k).contains("[들머리 오색탐방지원센터 38.07860, 128.53570]\n- 오색주차장 · 320m · 유료 · 120면") && text(k).contains("[들머리 한계령 "));
        JsonObject f = call(p, "restaurants_near_mountain", "{\"mountain\":\"설악산\"}", api);
        assertTrue(text(f), text(f).contains("- 산채식당 · 1.5km · 033-000-0000"));
        assertTrue("숙소를 못 받으면 오류", err(call(p, "lodging_near_mountain", "{\"mountain\":\"설악산\"}", api)));
        assertTrue("코스를 못 읽으면 오류", err(call(p, "mountain_courses", "{\"mountain\":\"설악산\"}", path -> null)));
    }

    @Test
    public void 파일_자료_도구() throws Exception {
        JsonArray p = McpServletTest.peaks();
        MountainServlet.withSeason(p, McpServletTest.read("season.json"));
        JsonObject sorak = MountainServlet.find(p, "설악산"), s = McpServlet.brief(sorak, BASE);
        // 대피소 - 공단 자료 · 예약 주소
        JsonObject sh = McpMore.shelters(JsonParser.parseString("1"), s.deepCopy(), "설악산", McpServletTest.read("knps-shelters.json")).getAsJsonObject("result");
        assertTrue(text(sh), text(sh).contains("- 희운각대피소 · 예약 받음") && text(sh).contains("국립공원공단 예약시스템 https://"));
        assertTrue(text(McpMore.shelters(JsonParser.parseString("1"), s.deepCopy(), "가리산", McpServletTest.read("knps-shelters.json")).getAsJsonObject("result")).contains("대피소가 없습니다"));
        // 산불예방 통제 - 해마다 이 철, 오늘 상태 링크
        JsonObject cl = McpMore.closures(JsonParser.parseString("1"), s.deepCopy(), sorak, "설악산", McpServletTest.read("knps-close.json"), 4).getAsJsonObject("result");
        assertTrue(text(cl), text(cl).contains("- 봄철(3 ~ 5월 · 지금 철, 2022년 기록): 마등령 ~ 한계령 · ") && text(cl).contains("- 가을철(11 ~ 12월, 2022년 기록)")
                && text(cl).contains("acsCtrDtl.do?menuNo=8000340&rstId=0008") && text(cl).contains("오늘 상태가 아님"));
        // 꽃 · 단풍 - 산 페이지 칸 글(지난 관측)
        JsonObject se = McpMore.season(JsonParser.parseString("1"), s.deepCopy(), sorak, "설악산", 10).getAsJsonObject("result");
        assertTrue(text(se), text(se).contains("단풍") && text(se).contains("올해 예측이 아님") && !text(se).contains("<"));
        // 가까운 산 - 가까운 순 · 산 페이지 주소
        JsonObject nb = McpMore.nearby(JsonParser.parseString("1"), s.deepCopy(), sorak, p, BASE).getAsJsonObject("result");
        JsonArray near = nb.getAsJsonObject("structuredContent").getAsJsonArray("nearby");
        assertTrue(near.size() > 0 && text(nb).contains("점봉산"));
        for (int i = 1; i < near.size(); i++) assertTrue(near.get(i - 1).getAsJsonObject().get("km").getAsDouble() <= near.get(i).getAsJsonObject().get("km").getAsDouble());
        assertEquals("목록 · 링크 · 문자 참조", "제목\n- 가(https://x/a?b=1&c=2)\n- 나 & 다", McpMore.htmlText("<h2>제목</h2><ul><li><a href=\"https://x/a?b=1&amp;c=2\">가</a></li><li>나 &amp; 다</li></ul>"));
    }

    @Test
    public void 출조_물때() throws Exception {
        JsonArray pts = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/tidefly-points.json")), StandardCharsets.UTF_8)).getAsJsonArray();
        JsonObject regs = McpServletTest.read("tidefly-point-wrn.json");
        List<String> asked = new ArrayList<>();
        Function<String, JsonElement> api = path -> {
            asked.add(path);
            return JsonParser.parseString("{\"success\":true,\"obs\":\"DT_0035\",\"name\":\"흑산도\",\"tides\":[{\"t\":\"2026-12-15 04:12\",\"cm\":312,\"high\":true},{\"t\":\"2026-12-15 10:30\",\"cm\":45,\"high\":false}]}");
        };
        JsonObject r = McpMore.tide(JsonParser.parseString("1"), "가거도", pts, regs, LocalDate.of(2026, 12, 15), BASE, api).getAsJsonObject("result");
        assertFalse(text(r), err(r));
        assertEquals("/api/tide?obs=DT_0035&date=2026-12-15", asked.get(0));
        assertTrue(text(r), text(r).startsWith("가거도 (") && text(r).contains("\n- 12/15(화) 음력 ") && text(r).contains("- 2026-12-15 04:12 만조 312cm") && text(r).contains(BASE + "/tide/"));
        assertEquals(7, r.getAsJsonObject("structuredContent").getAsJsonArray("days").size());
        JsonObject many = McpMore.tide(JsonParser.parseString("1"), "가", pts, regs, LocalDate.of(2026, 12, 15), BASE, api).getAsJsonObject("result");
        assertTrue("여럿이면 이름으로 다시", err(many) && text(many).contains("여럿입니다"));
        assertTrue(err(McpMore.tide(JsonParser.parseString("1"), "없는포인트", pts, regs, LocalDate.of(2026, 12, 15), BASE, api).getAsJsonObject("result")));
        JsonObject noTide = McpMore.tide(JsonParser.parseString("1"), "가거도", pts, regs, LocalDate.of(2026, 12, 15), BASE, path -> null).getAsJsonObject("result");
        assertTrue("만조 · 간조를 못 받아도 물때는", !err(noTide) && text(noTide).contains("받지 못했습니다") && text(noTide).contains("음력"));
    }
}
