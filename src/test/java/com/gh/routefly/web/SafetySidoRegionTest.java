package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 응급실이 안 잡히는 깊은 산(오대산 · 속리산, PC-348 2027-01-01 홍TV님 "시도 찾기도 고쳐줘")은 행정동으로 시도를 정해 특보 · 산불위험 줄이 나옴. 받은 실제 응답으로 봄. */
public class SafetySidoRegionTest {

    private static String read(String res) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/test/resources/" + res)), StandardCharsets.UTF_8);
    }

    @Test
    public void 응급실_없으면_행정동으로() throws Exception {
        JsonObject region = JsonParser.parseString(read("wx/wx-baekdam.json")).getAsJsonObject().getAsJsonObject("region");   // 카카오 행정동 실제 답 "강원특별자치도 인제군 북면"
        String sido = SafetyServlet.sidoOf(new JsonArray(), region);
        assertEquals("강원특별자치도", sido);
        assertEquals(sido, SafetyServlet.sidoOf(null, region));
        assertNull(SafetyServlet.sidoOf(new JsonArray(), null));
        JsonArray er = JsonParser.parseString("[{\"addr\":\"충청북도 보은군 보은읍 …\"}]").getAsJsonArray();
        assertEquals("응급실이 있으면 전처럼 그 주소", "충청북도", SafetyServlet.sidoOf(er, region));
        // 그 시도로 산불위험 · 특보 줄이 정해짐
        assertNotNull("강원 산불위험", SafetyServlet.pickFire(SafetyServlet.fire(read("safety/fire-sido.json")), sido));
        JsonObject w = SafetyServlet.mark(SafetyServlet.warn(read("safety/warn-status.json")), java.util.List.of(sido));
        assertTrue(w.has("lines"));
        String src = new String(Files.readAllBytes(Paths.get("src/main/java/com/gh/routefly/web/SafetyServlet.java")), StandardCharsets.UTF_8);
        // 화면 글도 "응급실 주소로" 만이 아님(PC-351)
        String[][] texts = {{"src/main/java/com/gh/routefly/web/MountainServlet.java", "응급실이 안 잡히면 행정동으로 - 여러 시 · 도에 걸친 산은 코스 들머리 시 · 도의 특보도)"},
                {"src/main/java/com/gh/routefly/web/MountainEn.java", "or from the district when no ER is found; for a mountain across provinces, warnings also for its trailheads' provinces)"},
                {"src/main/webapp/tools.html", "응급실이 안 잡히면 행정동으로 정합니다."}, {"src/main/webapp/tools.html", "or from the district when no emergency room is found."},
                {"src/main/webapp/js/tools.js", "j.er && j.er.length ? T(\"지역은 가장 가까운 응급실 주소로 정했습니다\""}};
        for (String[] x : texts) assertTrue(x[0], new String(Files.readAllBytes(Paths.get(x[0])), StandardCharsets.UTF_8).contains(x[1]));
        assertTrue("응급실이 없을 때만 행정동을 물음", src.contains("sidoOf(er, er != null && er.size() > 0 ? null : WxServlet.region(at[0], at[1], ip))"));
    }
}
