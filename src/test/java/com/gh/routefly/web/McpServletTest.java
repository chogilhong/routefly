package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 🤖 AI 창구 /api/mcp(2026-12-14 홍TV님 "routefly 에 접목할 만한 것 작업 해" - 모두의 AI · PlayMCP · AI 에이전트 마켓플레이스). 진짜 웹앱 자료로 봄. */
public class McpServletTest {

    static final String BASE = "https://routefly.kr/routefly";

    static JsonObject read(String p) throws Exception {
        return JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/" + p)), StandardCharsets.UTF_8)).getAsJsonObject();
    }

    static JsonArray peaks() throws Exception {
        JsonArray p = MountainServlet.plusMore(read("mountains100.json").getAsJsonArray("peaks"), read("mountains-more.json").getAsJsonArray("peaks"));
        MountainServlet.withElev(p, read("peak-elev.json"));
        MountainServlet.withShorts(p, read("shorts.json").getAsJsonObject("videos"));
        return p;
    }

    static JsonObject rpc(String method, String params) {
        return JsonParser.parseString("{\"jsonrpc\":\"2.0\",\"id\":7,\"method\":\"" + method + "\"" + (params == null ? "" : ",\"params\":" + params) + "}").getAsJsonObject();
    }

    static String text(JsonObject out) {
        return out.getAsJsonObject("result").getAsJsonArray("content").get(0).getAsJsonObject().get("text").getAsString();
    }

    @Test
    public void 처음_인사_도구_목록() throws Exception {
        JsonArray p = peaks();
        JsonObject init = McpServlet.handle(rpc("initialize", "{\"protocolVersion\":\"2025-03-26\",\"capabilities\":{},\"clientInfo\":{\"name\":\"t\",\"version\":\"1\"}}"), p, null, BASE, (a, b) -> null);
        assertEquals(7, init.get("id").getAsInt());
        assertEquals("손님 판을 받으면 그대로", "2025-03-26", init.getAsJsonObject("result").get("protocolVersion").getAsString());
        assertTrue(init.getAsJsonObject("result").getAsJsonObject("capabilities").has("tools"));
        assertEquals("2025-11-25", McpServlet.handle(rpc("initialize", "{\"protocolVersion\":\"2025-11-25\"}"), p, null, BASE, (a, b) -> null).getAsJsonObject("result").get("protocolVersion").getAsString());
        assertEquals("routefly", init.getAsJsonObject("result").getAsJsonObject("serverInfo").get("name").getAsString());
        assertEquals("모르는 판이면 우리 새 판", "2025-11-25",
                McpServlet.handle(rpc("initialize", "{\"protocolVersion\":\"1999-01-01\"}"), p, null, BASE, (a, b) -> null).getAsJsonObject("result").get("protocolVersion").getAsString());
        assertNull("알림(id 없음)은 답 없음", McpServlet.handle(JsonParser.parseString("{\"jsonrpc\":\"2.0\",\"method\":\"notifications/initialized\"}"), p, null, BASE, (a, b) -> null));
        JsonArray tools = McpServlet.handle(rpc("tools/list", null), p, null, BASE, (a, b) -> null).getAsJsonObject("result").getAsJsonArray("tools");
        assertEquals("산 찾기 · 산 안내 · 정상 둘레 비 · 산 둘레 화장실(2026-12-14) + 13개(2026-12-15 \"최대로 많이 넣어 줘\")", 17, tools.size());
        for (int i = 0; i < tools.size(); i++) {
            JsonObject t = tools.get(i).getAsJsonObject();
            assertTrue(t.get("name").getAsString(), t.getAsJsonObject("annotations").get("readOnlyHint").getAsBoolean());
            // PlayMCP 심사(2026-12-14 PC-104): annotations 다섯 값 · 영문 설명에 서비스 이름 · 툴 이름 영문 · 숫자 · _ · - 만, "kakao" 없음
            for (String k : new String[] {"title", "readOnlyHint", "destructiveHint", "openWorldHint", "idempotentHint"}) assertTrue(k, t.getAsJsonObject("annotations").has(k));
            assertTrue(t.get("description").getAsString(), t.get("description").getAsString().contains("from routefly(루트플라이)"));
            assertTrue(t.get("name").getAsString().matches("[A-Za-z0-9_-]{1,128}") && !t.get("name").getAsString().toLowerCase().contains("kakao"));
            assertEquals("object", t.getAsJsonObject("inputSchema").get("type").getAsString());
        }
        // resources/list 는 2027-01-02 산행 안전 카드(MCP Apps)부터 받음(McpSafetyCardTest) - 없는 방법은 그대로 -32601
        assertEquals(-32601, McpServlet.handle(rpc("prompts/list", null), p, null, BASE, (a, b) -> null).getAsJsonObject("error").get("code").getAsInt());
        assertEquals("묶음(배열)은 안 받음", -32600, McpServlet.handle(JsonParser.parseString("[]"), p, null, BASE, (a, b) -> null).getAsJsonObject("error").get("code").getAsInt());
        assertTrue(McpServlet.originOk(null, ShareServlet.DEFAULT_HOSTS));
        assertTrue(McpServlet.originOk("https://routefly.kr", ShareServlet.DEFAULT_HOSTS));
        assertFalse("남의 사이트 브라우저는 막음", McpServlet.originOk("https://evil.example", ShareServlet.DEFAULT_HOSTS));
    }

    @Test
    public void 산_찾기와_안내() throws Exception {
        JsonArray p = peaks();
        List<JsonObject> b = McpServlet.search(p, "백운산");
        assertTrue("백운산 셋 이상(광양 · 정선 · 포천)", b.size() >= 3);
        JsonObject many = McpServlet.handle(rpc("tools/call", "{\"name\":\"mountain_info\",\"arguments\":{\"mountain\":\"백운산\"}}"), p, null, BASE, (x, y) -> null);
        assertTrue("같은 이름이 여럿이면 id 로 다시", many.getAsJsonObject("result").get("isError").getAsBoolean());
        assertTrue(text(many), text(many).contains("백운산(광양)"));

        JsonObject s = McpServlet.handle(rpc("tools/call", "{\"name\":\"mountain_info\",\"arguments\":{\"mountain\":\"설악\"}}"), p, null, BASE, (x, y) -> null);
        String t = text(s);
        assertTrue(t, t.contains("설악산") && t.contains("1708m(정상석)") && t.contains("산림청 100대 명산"));
        assertTrue(t, t.contains(BASE + "/m/%EC%84%A4%EC%95%85%EC%82%B0?from=mcp"));
        // AI 답의 링크로 들어온 사람은 들어온 곳 "AI 도구(MCP)"(같은 사이트 안 이동은 그대로 세지 않음)
        assertEquals("AI 도구(MCP)", Stats.source("mcp", "https://playmcp.kakao.com/", "routefly.kr"));
        assertEquals("AI 도구(MCP)", Stats.source("mcp", null, "routefly.kr"));
        assertEquals("카카오", Stats.source(null, "https://playmcp.kakao.com/", "routefly.kr"));
        assertNull(Stats.source("mcp", "https://routefly.kr/routefly/m/", "routefly.kr"));
        assertTrue("긴 영상 · 블로그", t.contains("https://www.youtube.com/watch?v=YAqfHhPT2bA") && t.contains("https://hongtv.tistory.com/2742"));
        assertFalse("GPS 높이(1734)는 안 씀", t.contains("1734"));

        String d = text(McpServlet.handle(rpc("tools/call", "{\"name\":\"mountain_info\",\"arguments\":{\"mountain\":\"대암산\"}}"), p, null, BASE, (x, y) -> null));
        assertTrue("통제 안내", d.contains("⛔ 통제: 정상 일대는 통제구역"));
        String m = text(McpServlet.handle(rpc("tools/call", "{\"name\":\"mountain_info\",\"arguments\":{\"mountain\":\"월출산\"}}"), p, null, BASE, (x, y) -> null));
        assertTrue("산 이야기 쇼츠", m.contains("https://www.youtube.com/shorts/xgtZpayQtTs"));
        assertFalse("비공개로 돌린 새 쇼츠 · 긴 영상은 안 나옴(2026-12-14)", m.contains("X3vLyX5IR18") || m.contains("R3-tiirydNM"));

        JsonObject f = McpServlet.handle(rpc("tools/call", "{\"name\":\"find_mountain\",\"arguments\":{\"query\":\"불암\"}}"), p, null, BASE, (x, y) -> null);
        JsonObject first = f.getAsJsonObject("result").getAsJsonObject("structuredContent").getAsJsonArray("mountains").get(0).getAsJsonObject();
        assertEquals("불암산", first.get("id").getAsString());
        assertFalse("이름난 산(100대 밖)", first.get("hundred").getAsBoolean());
        String none = text(McpServlet.handle(rpc("tools/call", "{\"name\":\"find_mountain\",\"arguments\":{\"query\":\"없는봉우리\"}}"), p, null, BASE, (x, y) -> null));
        assertTrue(none, none.contains("찾지 못했습니다"));
    }

    @Test
    public void 정상_둘레_비() throws Exception {
        JsonArray p = peaks();
        JsonObject unknown = McpServlet.handle(rpc("tools/call", "{\"name\":\"rain_near_summit\",\"arguments\":{\"mountain\":\"한라산\"}}"), p, null, BASE, (x, y) -> null);
        assertTrue("모르면 비 없음이라 하지 않음", text(unknown).contains("비가 없다는 뜻이 아닙니다"));
        JsonObject r = JsonParser.parseString("{\"tm\":\"14:20\",\"seen\":5,\"count\":2,\"rain\":[{\"km\":3.2,\"dir\":\"북동\",\"mmh\":4.5},{\"km\":0.4,\"dir\":\"\",\"mmh\":1.0}],\"max\":4.5}").getAsJsonObject();
        double[] asked = new double[2];
        String t = text(McpServlet.handle(rpc("tools/call", "{\"name\":\"rain_near_summit\",\"arguments\":{\"mountain\":\"한라산\"}}"), p, null, BASE, (x, y) -> {
            asked[0] = x;
            asked[1] = y;
            return r;
        }));
        assertTrue("정상 자리로 물음", asked[0] > 33 && asked[0] < 34);
        assertTrue(t, t.contains("14:20 관측(예보 아님)") && t.contains("비 오는 지점 2곳") && t.contains("북동쪽 3.2km 시간당 4.5mm") && t.contains("바로 둘레 시간당 1.0mm"));
    }
}
