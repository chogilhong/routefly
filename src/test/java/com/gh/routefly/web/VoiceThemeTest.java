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
        String h = VoiceServlet.page();
        int theme = h.indexOf("js/rf-theme.js"), css = h.indexOf("css/mountain.css");
        assertTrue("그리기 전에 모드(css 보다 앞, <head> 안)", theme > 0 && theme < css && css < h.indexOf("</head>"));
        int kit = h.indexOf("js/kit-voice.js"), vjs = h.indexOf("js/voice.js");
        assertTrue("RF.themeButton 을 주는 kit-voice.js 가 voice.js 보다 먼저", kit > 0 && kit < vjs);
        assertTrue("밝은 화면에서 하늘색 단추 글은 흰색", h.contains(":root[data-theme=\"light\"] .vc button.pri{color:#fff}"));
        assertTrue(read("src/main/webapp/js/voice.js").contains("hd.appendChild(tb)") && read("src/main/webapp/js/voice.js").contains("root.RF.themeButton()"));
        assertTrue("만든 kit 에 단추", read("src/main/webapp/js/kit-voice.js").contains("function themeButton("));
    }
}
