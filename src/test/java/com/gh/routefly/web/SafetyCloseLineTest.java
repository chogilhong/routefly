package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 특보가 있으면 AI 창구 산행 안전 답에 탐방로 통제 안내 한 줄(2027-01-02 홍TV님 "안내 한 줄 넣기" - 실시간 통제 공개 자료 없음, 볼 곳만). */
public class SafetyCloseLineTest {

    static JsonObject safety(boolean mine) {
        return JsonParser.parseString("{\"sido\":\"경상남도\",\"warn\":{\"lines\":[{\"type\":\"대설주의보\",\"mine\":" + mine + "}]}}").getAsJsonObject();
    }

    @Test
    public void 특보_때만_공단_공지_주소() throws Exception {
        JsonObject close = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/knps-close.json")), StandardCharsets.UTF_8)).getAsJsonObject();
        JsonObject p = new JsonObject();
        p.addProperty("id", "지리산");
        String url = McpMore.closeUrl(p, "지리산", close);
        assertEquals("사무소가 셋이라 목록", "https://www.knps.or.kr/front/portal/safe/acsCtrList.do?menuNo=8000340", url);
        String on = McpMore.safetyText(safety(true), McpMore.closeLine(p, "지리산", close));
        assertTrue(on, on.contains("- 탐방로 통제: 특보 때는 국립공원 탐방로가 통제될 수 있습니다. 오늘 통제는 국립공원공단 출입통제 공지에서 확인하세요: " + url));
        assertFalse("이 산 시도에 특보가 없으면 안 붙임", McpMore.safetyText(safety(false), McpMore.closeLine(p, "지리산", close)).contains("통제"));
        p.addProperty("id", "가야산");
        assertEquals("사무소 하나는 세부 화면", "https://www.knps.or.kr/front/portal/safe/acsCtrDtl.do?menuNo=8000340&rstId=0012", McpMore.closeUrl(p, "가야산", close));
        p.addProperty("id", "주금산");
        assertNull("국립공원 밖", McpMore.closeUrl(p, "주금산", close));
        assertTrue(McpMore.safetyText(safety(true), McpMore.closeLine(p, "주금산", close)).contains("- 입산 통제: 특보 때는 입산이 통제될 수 있습니다. 그 산을 관리하는 지자체 · 산림청 공지를 확인하세요"));
        p.addProperty("id", "한라산");
        assertNull("한라산은 공단 자료에 없음", McpMore.closeUrl(p, "한라산", close));
        assertTrue("한라산은 한라산탐방 누리집(홍TV님 \"한라산 주소 달기\")", McpMore.safetyText(safety(true), McpMore.closeLine(p, "한라산", close))
                .contains("- 탐방로 통제: 특보 때는 한라산 탐방로가 통제될 수 있습니다. 오늘 통제는 한라산국립공원(제주특별자치도) 한라산탐방 누리집에서 확인하세요: https://visithalla.jeju.go.kr/ "));
        assertTrue("같은 누리집이 park-notes.json 에 있음", new String(Files.readAllBytes(Paths.get("src/main/webapp/data/park-notes.json")), StandardCharsets.UTF_8).contains("https://visithalla.jeju.go.kr/"));
    }
}
