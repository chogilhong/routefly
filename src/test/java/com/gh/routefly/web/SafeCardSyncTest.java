package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/** ⛑ AI 창구 카드(safety-card.html)의 safe-card 조각 둘이 웹 화면의 것(css/mountain.css · js/safe-card.js)과 같음 - 한 벌(2027-01-02 홍TV님 "세 곳 한꺼번에"). */
public class SafeCardSyncTest {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8);
    }

    private static String part(String s, String from, String to) {
        int i = s.indexOf(from), j = s.indexOf(to, i);
        assertTrue(from, i >= 0 && j > i);
        return s.substring(i, j + to.length());
    }

    @Test
    public void 카드_조각이_같음() throws Exception {
        String card = read("src/main/resources/mcp/safety-card.html"), css = read("src/main/webapp/css/mountain.css"), js = read("src/main/webapp/js/safe-card.js");
        assertEquals("css 조각", part(css, "/* safe-card {", "/* } safe-card */"), part(card, "/* safe-card {", "/* } safe-card */"));
        String jsPart = part(js, "/* safe-card {", "/* } safe-card */");
        assertEquals("js 조각", jsPart, part(card.substring(card.indexOf("<script>")), "/* safe-card {", "/* } safe-card */"));
        assertTrue("카드는 같은 셈으로 그림", card.contains("RFSafeCard.build(text, { link: openLink })"));
        assertFalse("js 조각도 받은 글을 HTML 로 넣지 않음", jsPart.contains("innerHTML"));
        assertTrue("산 페이지 · 영어 산 페이지 · 코스 모음이 받음",
                read("src/main/java/com/gh/routefly/web/MountainServlet.java").contains("AssetVersion.of(\"js/safe-card.js\")") && read("src/main/java/com/gh/routefly/web/MountainEn.java").contains("AssetVersion.of(\"js/safe-card.js\")"));
    }
}
