package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.time.LocalDate;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** AI 창구(/api/mcp) 질문 수를 /stats 에(2026-12-14 홍TV님 "진행해") - 도구별 · 산별 · 답을 못 준 수, 숫자만(IP · 질문 글 없음). */
public class McpStatsTest {

    private static JsonObject rpc(String params) {
        return JsonParser.parseString("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":" + params + "}").getAsJsonObject();
    }

    @Test
    public void 질문_세기() throws Exception {
        JsonArray p = McpServletTest.peaks();
        String base = McpServletTest.BASE;
        // 산 안내 - 답을 준 산 id(우리 자료의 것)
        JsonObject q = rpc("{\"name\":\"mountain_info\",\"arguments\":{\"mountain\":\"설악\"}}");
        String[] c = McpServlet.counted(q, McpServlet.handle(q, p, null, base, (x, y) -> null));
        assertArrayEquals(new String[] {"mountain_info", "설악산", null}, c);
        // 산 찾기 - 산은 안 셈(묻는 글은 남기지 않음)
        q = rpc("{\"name\":\"find_mountain\",\"arguments\":{\"query\":\"백운\"}}");
        assertArrayEquals(new String[] {"find_mountain", null, null}, McpServlet.counted(q, McpServlet.handle(q, p, null, base, (x, y) -> null)));
        // 못 찾음 · 여럿 - miss
        q = rpc("{\"name\":\"rain_near_summit\",\"arguments\":{\"mountain\":\"없는산이름\"}}");
        assertArrayEquals(new String[] {"rain_near_summit", null, "miss"}, McpServlet.counted(q, McpServlet.handle(q, p, null, base, (x, y) -> null)));
        // 도구 부름이 아니거나 없는 도구(오류 답)는 안 셈
        JsonObject list = JsonParser.parseString("{\"jsonrpc\":\"2.0\",\"id\":2,\"method\":\"tools/list\"}").getAsJsonObject();
        assertNull(McpServlet.counted(list, McpServlet.handle(list, p, null, base, (x, y) -> null)));
        q = rpc("{\"name\":\"no_such_tool\",\"arguments\":{}}");
        assertNull(McpServlet.counted(q, McpServlet.handle(q, p, null, base, (x, y) -> null)));
        assertNull(McpServlet.counted(null, null));

        // Stats.mcp - 그 날 도구별 · 산별 · 못 줌
        String day = LocalDate.now(WeatherServlet.KST).toString();
        int before = num(day, "mcp", "산 안내"), beforeM = num(day, "mcpMountains", "설악산"), beforeMiss = miss(day);
        Stats.mcp("mountain_info", "설악산", false);
        Stats.mcp("rain_near_summit", null, true);
        Stats.mcp("no_such_tool", "설악산", false);   // 모르는 도구는 안 셈
        assertEquals(before + 1, num(day, "mcp", "산 안내"));
        assertEquals(beforeM + 1, num(day, "mcpMountains", "설악산"));
        assertEquals(beforeMiss + 1, miss(day));
        assertFalse(Stats.days().get(day).getAsJsonObject("mcp").has("no_such_tool"));

        // 통계 화면 - 광고 카드 바로 아래, 늘 펼침
        String pg = StatsServlet.page(Stats.days(), 7, null);
        int ad = pg.indexOf("<section><h2>광고 카드 누름"), ai = pg.indexOf("<section><h2>AI 도구(MCP) 질문 - 도구별");
        assertTrue(pg, ai > ad && ad > 0);
        assertTrue("산별은 접는 칸", pg.contains("<summary><h2>AI 도구(MCP) 질문 - 산별") && pg.contains("그중 답을 못 준 것"));
        assertTrue(pg.substring(ai).contains("<td>산 안내</td>"));

        // 서블릿이 세고, PC 확인용(routefly-check)은 뺌
        String src = new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get("src/main/java/com/gh/routefly/web/McpServlet.java")), java.nio.charset.StandardCharsets.UTF_8);
        assertTrue(src.contains("if (c != null && !StatsFilter.selfCheck(req.getHeader(\"User-Agent\"))) Stats.mcp(c[0], c[1], c[2] != null);"));
    }

    private static int num(String day, String key, String k) {
        JsonObject d = Stats.days().get(day);
        return d != null && d.has(key) && d.getAsJsonObject(key).has(k) ? d.getAsJsonObject(key).get(k).getAsInt() : 0;
    }

    private static int miss(String day) {
        JsonObject d = Stats.days().get(day);
        return d != null && d.has("mcpMiss") ? d.get("mcpMiss").getAsInt() : 0;
    }
}
