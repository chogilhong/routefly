package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 천관산 정상 자리(2026-11-30 PC endpt.py) - 산림청 "→ 천관산연대봉" 코스 9개 끝점이 모두 34.531940, 126.919170 한 점(공단 kmp 두 코스도 30m 안).
 * 예전 자리(34.535402, 126.911238)는 거기서 822m 북서쪽 다른 봉우리라 장천재 · 삼산 · 외동 · 불영봉 코스가 "정상에 안 감" 으로 떴음.
 */
public class CheongwanSummitTest {

    @Test
    public void 정상_자리는_연대봉() throws Exception {
        JsonElement root = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/mountains100.json")), StandardCharsets.UTF_8));
        JsonObject m = null;
        for (JsonElement e : root.isJsonArray() ? root.getAsJsonArray() : root.getAsJsonObject().getAsJsonArray("peaks"))
            if ("천관산".equals(e.getAsJsonObject().get("id").getAsString())) m = e.getAsJsonObject();
        assertNotNull(m);
        double d = MountainServlet.distM(m.get("lat").getAsDouble(), m.get("lon").getAsDouble(), 34.531940, 126.919170);
        assertTrue("연대봉 코스 끝점에서 " + Math.round(d) + "m", d <= Peaks.PASS_M);
    }
}
