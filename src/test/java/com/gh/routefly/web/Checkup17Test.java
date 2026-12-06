package com.gh.routefly.web;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.Test;

/**
 * 점검 17차(2026-12-06 홍TV님 "점검 한 번 해보자") - 확실한 버그 셋.
 * S1 통계 화면 칸이 끝없이 늘 수 있었음 · S2 위 줄 ☀ 가 폰 상태줄 색을 안 바꿈 · S3 도장 화면 증서 링크가 밝은 모드에서 안 보임.
 */
public class Checkup17Test {

    static String read(String path) throws Exception {
        return Files.readString(Path.of(path), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    /** S1 - 하루 화면 칸은 PAGES_MAX 까지(있는 칸은 계속 셈), 산 페이지는 200 · 304 만(/m/아무글자/ 는 301). */
    @Test
    public void 통계_화면_칸_한도() throws Exception {
        String ip = "192.0.2.78";
        for (int i = 0; i < Stats.PAGES_MAX + 50; i++) Stats.hit("/m/x" + i, null, ip, null, null, null, "PC", null);
        Stats.hit("/m/x0", null, ip, null, null, null, "PC", null);
        com.google.gson.JsonObject today = null;
        for (com.google.gson.JsonObject d : Stats.days().values()) today = d;
        com.google.gson.JsonObject pages = today.getAsJsonObject("pages");
        assertTrue("한도 안", pages.size() <= Stats.PAGES_MAX);
        assertFalse("한도 넘은 새 칸은 안 생김", pages.has("/m/x" + (Stats.PAGES_MAX + 10)));
        assertEquals("있는 칸은 계속 셈", 2, pages.get("/m/x0").getAsInt());
        assertTrue(read("src/main/java/com/gh/routefly/web/StatsFilter.java").contains(
                "if ((page.startsWith(\"/m/\") || page.startsWith(\"/en/m/\")) && res.getStatus() != 200 && res.getStatus() != 304) return;"));
    }

    /** S2 - 위 줄(nav.js fillBars) ☀ 단추도 course-kit paintThemeBtns 처럼 meta theme-color 를 바꿈(같은 색). */
    @Test
    public void 위_줄_밝은_모드_상태줄_색() throws Exception {
        String nav = read("src/main/webapp/js/nav.js"), kit = read("src/main/webapp/js/course-kit.js");
        String same = "if (meta) meta.setAttribute(\"content\", light ? \"#eef2f6\" : \"#11161d\");";
        assertTrue("course-kit", kit.contains(same));
        String fill = nav.substring(nav.indexOf("function fillBars() {"), nav.indexOf("if (want.indexOf(\" text \") >= 0) {"));
        assertTrue("nav.js 위 줄 단추", fill.contains(same) && fill.contains("var meta = document.querySelector(\"meta[name=theme-color]\");"));
    }

    /** S3 - 도장 화면 증서 링크는 --sky(밝은 모드 #0b7285). */
    @Test
    public void 도장_증서_링크_밝은_모드() throws Exception {
        String s = read("src/main/webapp/series.html");
        assertTrue(s.contains(".cert a { color:var(--sky); }"));
        assertFalse(s.contains(".cert a { color:#38d9ea; }"));
        assertTrue(read("src/main/webapp/css/rf-light.css").contains("--sky:#0b7285;"));
    }
}
