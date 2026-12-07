package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 정상석 높이(2026-11-30 홍TV님 "바꿔") - 팔공산 비로봉 1193 · 금정산 고당봉 801, src stone · _fixed 근거를 함께(높이 기준 ① 정상석). */
public class PeakElevStoneTest {

    @Test
    public void 정상석_값() throws Exception {
        JsonObject e = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/peak-elev.json")), StandardCharsets.UTF_8)).getAsJsonObject();
        assertEquals(1193, e.getAsJsonObject("elev").get("팔공산").getAsDouble(), 0);
        assertEquals(801, e.getAsJsonObject("elev").get("금정산").getAsDouble(), 0);
        assertEquals("천마산 정상석 812M(2026-12-07 홍TV님 \"812m로 고쳐줘\")", 812, e.getAsJsonObject("elev").get("천마산").getAsDouble(), 0);
        for (String m : new String[] {"팔공산", "금정산", "천마산"}) {
            assertEquals(m, "stone", e.getAsJsonObject("src").get(m).getAsString());
            assertTrue(m + " 고친 근거", e.getAsJsonObject("_fixed").get(m).getAsString().contains("정상석"));
        }
    }
}
