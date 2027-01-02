package com.gh.routefly.web;

import static org.junit.Assert.*;

import org.junit.Test;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 🤖 산행 안전 카드(MCP Apps, 2027-01-02 홍TV님 "안전 카드 만들기") - 이름은 @modelcontextprotocol/ext-apps 2.2.0 그대로. */
public class McpSafetyCardTest {

    static JsonObject rpc(String method, String params) throws Exception {
        JsonObject q = JsonParser.parseString("{\"jsonrpc\":\"2.0\",\"id\":7,\"method\":\"" + method + "\",\"params\":" + params + "}").getAsJsonObject();
        return McpServlet.handle(q, McpServletTest.peaks(), null, McpServletTest.BASE, (x, y) -> null);
    }

    @Test
    public void 카드_알리기와_읽기() throws Exception {
        assertTrue("resources 를 알림", McpServlet.initialize(null, false).getAsJsonObject("capabilities").has("resources"));
        JsonObject safety = null;
        for (JsonElement e : rpc("tools/list", "{}").getAsJsonObject("result").getAsJsonArray("tools")) {
            JsonObject t = e.getAsJsonObject();
            if ("hiking_safety".equals(t.get("name").getAsString())) safety = t;
            else assertFalse("카드는 산행 안전만", t.has("_meta"));
        }
        assertEquals("ui://routefly/safety-card.html", safety.getAsJsonObject("_meta").getAsJsonObject("ui").get("resourceUri").getAsString());

        JsonObject list = rpc("resources/list", "{}").getAsJsonObject("result").getAsJsonArray("resources").get(0).getAsJsonObject();
        assertEquals(McpServlet.CARD_URI, list.get("uri").getAsString());
        assertEquals("text/html;profile=mcp-app", list.get("mimeType").getAsString());

        JsonObject c = rpc("resources/read", "{\"uri\":\"ui://routefly/safety-card.html\"}").getAsJsonObject("result").getAsJsonArray("contents").get(0).getAsJsonObject();
        assertEquals("text/html;profile=mcp-app", c.get("mimeType").getAsString());
        String html = c.get("text").getAsString();
        assertTrue(html.startsWith("<!DOCTYPE html>"));
        for (String m : new String[] {"\"ui/initialize\"", "\"ui/notifications/initialized\"", "ui/notifications/tool-result", "ui/notifications/size-changed", "\"ui/open-link\"", "PROTOCOL = \"2026-01-26\""})
            assertTrue("MCP Apps 주고받기 " + m, html.contains(m));
        assertFalse("바깥 요청 없음", html.contains("fetch(") || html.contains("XMLHttpRequest") || html.contains("<script src") || html.contains("<link "));
        assertFalse("받은 글을 HTML 로 넣지 않음", html.contains("innerHTML"));
        assertTrue("루트플라이 출처", html.contains("루트플라이(routefly) · 자료: 기상청 · 산림청 · 국립중앙의료원"));
        assertTrue("응급실 줄처럼 쌍점 뒤가 비어도 칸으로", html.contains("/^- ([^:]+): ?(.*)$/"));
        assertTrue(c.getAsJsonObject("_meta").getAsJsonObject("ui").get("prefersBorder").getAsBoolean());

        assertEquals("옛 이름도", McpServlet.CARD_URI, safety.getAsJsonObject("_meta").get("ui/resourceUri").getAsString());
        // MCP Apps 를 알린 앱에만 extensions 로 답함(PC-440) - 알리지 않은 앱은 지금 꼴 그대로
        JsonObject asked = rpc("initialize", "{\"protocolVersion\":\"2025-11-25\",\"capabilities\":{\"extensions\":{\"io.modelcontextprotocol/ui\":{\"mimeTypes\":[\"text/html;profile=mcp-app\"]}}}}").getAsJsonObject("result");
        assertEquals("text/html;profile=mcp-app", asked.getAsJsonObject("capabilities").getAsJsonObject("extensions").getAsJsonObject("io.modelcontextprotocol/ui").getAsJsonArray("mimeTypes").get(0).getAsString());
        assertFalse(rpc("initialize", "{\"protocolVersion\":\"2025-11-25\",\"capabilities\":{}}").getAsJsonObject("result").getAsJsonObject("capabilities").has("extensions"));
        assertFalse("다른 mimeType 만 알리면 답하지 않음", rpc("initialize", "{\"capabilities\":{\"extensions\":{\"io.modelcontextprotocol/ui\":{\"mimeTypes\":[\"text/x\"]}}}}").getAsJsonObject("result").getAsJsonObject("capabilities").has("extensions"));
        assertFalse("꼴이 달라도 그대로", rpc("initialize", "{\"capabilities\":{\"extensions\":[]}}").getAsJsonObject("result").getAsJsonObject("capabilities").has("extensions"));
        assertEquals(-32002, rpc("resources/read", "{\"uri\":\"ui://routefly/none.html\"}").getAsJsonObject("error").get("code").getAsInt());
        assertEquals(0, rpc("resources/templates/list", "{}").getAsJsonObject("result").getAsJsonArray("resourceTemplates").size());
    }
}
