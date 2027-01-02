package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.util.List;

import org.junit.Test;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 바다 구역 특보(풍랑)는 산에 안 붙음 - "제주도앞바다" · "경북남부앞바다" 가 시도 낱말에 걸렸음(2027-01-02 홍TV님 "풍랑 살펴보기"). */
public class SafetySeaZoneTest {

    static JsonObject line(JsonObject w, String type) {
        for (JsonElement e : w.getAsJsonArray("lines")) if (type.equals(e.getAsJsonObject().get("type").getAsString())) return e.getAsJsonObject();
        return null;
    }

    @Test
    public void 풍랑은_바다_구역만() {
        // 기상청 특보 현황 글 꼴 그대로(src/test/resources/safety/warn-status.json 의 풍랑주의보 줄)
        JsonObject raw = JsonParser.parseString("{\"lines\":["
                + "{\"type\":\"풍랑주의보\",\"areas\":\"동해남부앞바다(경북남부앞바다, 경북북부앞바다), 동해중부전해상, 서해전해상, 제주도앞바다(제주도동부앞바다, 제주도남부앞바다, 제주도서부앞바다), 제주도남쪽바깥먼바다\"},"
                + "{\"type\":\"대설주의보\",\"areas\":\"제주도(제주도산지, 제주도동부), 경상북도(울릉도, 독도)\"}]}").getAsJsonObject();
        JsonObject jeju = SafetyServlet.mark(raw, List.of("제주특별자치도"));
        assertFalse("한라산에 풍랑주의보 안 붙음", line(jeju, "풍랑주의보").get("mine").getAsBoolean());
        assertTrue("땅 구역 대설은 그대로", line(jeju, "대설주의보").get("mine").getAsBoolean());
        JsonObject gb = SafetyServlet.mark(raw, List.of("경상북도"));
        assertFalse("경북 산에도 안 붙음", line(gb, "풍랑주의보").get("mine").getAsBoolean());
        assertTrue(line(gb, "대설주의보").get("mine").getAsBoolean());
        assertEquals("제주도(제주도산지, 제주도동부), 경상북도(울릉도, 독도)", SafetyServlet.landAreas("제주도(제주도산지, 제주도동부), 제주도앞바다(제주도동부앞바다), 서해전해상, 경상북도(울릉도, 독도)"));
        assertEquals("", SafetyServlet.landAreas("동해중부전해상"));
    }

    @Test
    public void 울릉도는_울릉도_구역() throws Exception {
        // 기상청 특보 현황 글 그대로 - 강풍주의보 구역 끝 "울릉도.독도" 가 경상북도 밖에 따로 있음(PC-430)
        JsonObject w = SafetyServlet.warn(new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get("src/test/resources/safety/warn-status.json")), java.nio.charset.StandardCharsets.UTF_8));
        double[] seong = {37.498058, 130.867004};   // mountains100.json 성인봉
        assertEquals(List.of("울릉도"), SafetyServlet.warnSidos(seong, List.of("경상북도")));
        JsonObject u = SafetyServlet.mark(w, SafetyServlet.warnSidos(seong, List.of("경상북도")));
        assertTrue("성인봉에 강풍주의보", line(u, "강풍주의보").get("mine").getAsBoolean());
        assertFalse("육지만인 호우는 안 붙음", line(u, "호우주의보").get("mine").getAsBoolean());
        double[] palgong = {36.0166, 128.6948};
        assertEquals("육지 경북은 그대로", List.of("경상북도"), SafetyServlet.warnSidos(palgong, List.of("경상북도")));
        assertTrue(line(SafetyServlet.mark(w, List.of("경상북도")), "강풍주의보").get("mine").getAsBoolean());
        // 글의 곳 이름도 울릉도(PC-434 - "경상북도에 강풍주의보" 는 경북 전체로 읽힘)
        JsonObject sf = new JsonObject();
        sf.addProperty("sido", "경상북도");
        sf.addProperty("warn_area", "울릉도");
        sf.add("warn", u);
        assertEquals("울릉도", SafetyServlet.place(sf));
        assertTrue(McpMore.safetyText(sf, null), McpMore.safetyText(sf, null).contains("⚠ 이 산 지역(울릉도)에 강풍주의보 발효 중"));
        assertTrue(NowBlock.block("성인봉", sf, null, java.time.LocalDateTime.of(2026, 10, 18, 19, 0), false).contains("울릉도에 강풍주의보 발효 중"));
        assertTrue("영어는 this island(PC-435)", NowBlock.block("Seonginbong", sf, null, java.time.LocalDateTime.of(2026, 10, 18, 19, 0), true).contains("in effect for this island"));
        String sv = new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get("src/main/java/com/gh/routefly/web/SafetyServlet.java")), java.nio.charset.StandardCharsets.UTF_8);
        assertTrue("안전 답이 울릉도면 warn_area", sv.contains("if (ulleung(at[0], at[1])) out.addProperty(\"warn_area\", \"울릉도\");"));
    }
}
