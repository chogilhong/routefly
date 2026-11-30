package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.util.TreeMap;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 통계 사람 확인 순위(2026-11-30 홍TV님 "코스가 대부분 코드네. '탐방 안내도' 밑 빈 공간은 뭐지? 접고 펴고 할 수 있게 해줘. 다른 것처럼"). */
public class StatsHumanFoldTest {

    @Test
    public void 이름_빈줄_접기() {
        TreeMap<String, JsonObject> days = new TreeMap<>();
        days.put("2026-11-29", JsonParser.parseString("{\"pages\":{\"/c/\":5,\"/park.html\":2,\"/trip.html\":1,\"/zzz.html\":1},\"uniq\":3,\"bots\":0,"
                + "\"jsUniq\":{\"모바일\":2},\"courses\":{\"frst-1\":4},\"jsCourses\":{\"kmp-9\":3,\"frst-1\":1},"
                + "\"jsPages\":{\"/park.html\":2,\"/trip.html\":1,\"/zzz.html\":1}}").getAsJsonObject());
        // 사람 확인 순위의 코스도 이름을 읽음(전에는 화면 수 순위 코스만)
        assertEquals(java.util.List.of("kmp-9", "frst-1"), StatsServlet.topCourses(days, 30, 20, "jsCourses"));
        assertTrue(new String(read("src/main/java/com/gh/routefly/web/StatsServlet.java")).contains("ids.addAll(topCourses(days, 30, 20, \"jsCourses\"));"));
        // 이름 없던 화면
        assertEquals("기록 보기 · 코스 보기", StatsServlet.pageName("/trip.html"));
        assertEquals("출조(tidefly)", StatsServlet.pageName("/tidefly.html"));
        assertEquals("출조 포인트 모음", StatsServlet.pageName("/tide/"));
        String h = StatsServlet.page(days, 30, java.util.Map.of("kmp-9", "성주산 향천봉"));
        int at = h.indexOf("사람 확인 화면별");
        assertTrue(at > 0);
        String sec = h.substring(at, h.indexOf("</section>", at));
        assertTrue("모르는 화면은 주소로(빈 줄 아님)", sec.contains("<td>/zzz.html</td>") && !sec.contains("<td></td>"));
        // 접기 - 사람 확인 순위 셋은 접히고, 사람 확인 표(날마다 위)는 그대로
        for (String t : new String[] {"사람 확인 인기 산 페이지(", "사람 확인 인기 코스 상위 20(", "사람 확인 화면별("})
            assertTrue(t + " 접힘", h.contains("<details class=\"fold\" name=\"st\"><summary><h2>" + t));
        assertTrue("사람 확인 표는 늘 펼침", h.contains("<section><h2>사람 확인 <small"));
        assertTrue("사람 확인 순위 코스 이름", h.contains(">성주산 향천봉</a>"));
    }

    private static byte[] read(String p) {
        try {
            return java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(p));
        } catch (java.io.IOException e) {
            throw new AssertionError(e);
        }
    }
}
