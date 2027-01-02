package com.gh.routefly.web;

import static org.junit.Assert.*;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;

/** AI 창구 답 첫 줄에 루트플라이 출처(2027-01-02 홍TV님 "넣어줘" - AI 가 "기상청 · 산림청 자료" 로만 적어 루트플라이가 빠졌음). */
public class McpSourceTest {

    @Test
    public void 답_첫_줄_출처_우리_화면은_뺌() {
        JsonObject out = McpServlet.toolText(new JsonPrimitive(1), "지리산 둘레 오늘의 산행 안전\n산 페이지: https://routefly.kr/routefly/m/x?from=mcp", null, false);
        String t = Ask.answerText(out);
        assertTrue(t, t.startsWith(McpServlet.SOURCE + "\n지리산 둘레"));
        assertTrue(McpServlet.SOURCE.contains("루트플라이") && McpServlet.SOURCE.contains("산 페이지"));
        assertEquals("물어보기 칸은 출처 줄 · 꼬리표 없이", "지리산 둘레 오늘의 산행 안전\n산 페이지: https://routefly.kr/routefly/m/x", Ask.text(t));
        String err = Ask.answerText(McpServlet.toolText(new JsonPrimitive(1), "산 이름(mountain)을 적어 주세요.", null, true));
        assertEquals("못 찾음 · 묻는 말 틀림에는 안 붙임", "산 이름(mountain)을 적어 주세요.", err);
        assertTrue(McpServlet.initialize(null).get("instructions").getAsString().contains("출처로 루트플라이(routefly)를 밝히고"));
    }
}
