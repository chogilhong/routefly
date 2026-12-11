package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/** 목소리 만들기(/check/voice) ☀ / 🌙 밝은 · 어두운 화면(2026-12-02 홍TV님 "넣어" - clipfly 목소리 화면과 같게, 다른 routefly 화면과 같은 rf-theme). */
public class VoiceThemeTest {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8);
    }

    @Test
    public void 단추와_그리기_전_모드() throws Exception {
        // 2026-12-11 홍TV님 "clipfly 를 참조해서 동일하게 소스 동기화" - clipfly 의 js/theme.js(☀ / 🌙 · [data-theme-btn]) 그대로, <head> 에서 그리기 전에
        String h = VoiceServlet.page();
        int theme = h.indexOf("js/theme.js"), css = h.indexOf("css/voice.css");
        assertTrue("그리기 전에 모드(<head> 안)", theme > 0 && css > 0 && theme < h.indexOf("</head>"));
        assertTrue("머리 줄 단추", h.contains("<button type=\"button\" class=\"vc-theme\" data-theme-btn></button>"));
        assertTrue("밝은 화면 색", read("src/main/webapp/css/voice.css").contains(":root[data-theme=\"light\"]"));
        assertTrue(read("src/main/webapp/js/theme.js").contains("[data-theme-btn]"));
    }
}
