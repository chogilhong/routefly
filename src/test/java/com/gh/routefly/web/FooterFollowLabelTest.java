package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.Test;

/** 2026-11-03 홍TV님: 산 페이지 아래 로고 옆 "앱 열기 ›" 를 위쪽 단추처럼 "🥾 따라가기 ›"(영어 "🥾 Follow a trail ›") 로. */
public class FooterFollowLabelTest {

    @Test
    public void footerUsesSameWordAsTopButton() throws Exception {
        String ko = Files.readString(Path.of("src/main/java/com/gh/routefly/web/MountainServlet.java"), StandardCharsets.UTF_8);
        String en = Files.readString(Path.of("src/main/java/com/gh/routefly/web/MountainEn.java"), StandardCharsets.UTF_8);
        assertFalse(ko.contains("앱 열기 ›"));
        assertFalse(en.contains("Open app ›"));
        // 2026-12-06 홍TV님 "작업해" - 아래 로고 옆 따라가기는 공통 메뉴 탭과 겹쳐 뺌, 로고만(코스 모음으로)
        assertFalse(ko.contains("🥾 따라가기 ›</a></p>") || en.contains("🥾 Follow a trail ›</a></p>"));
        assertTrue(ko.contains("<p class=\\\"brand\\\"><a href=\\\"\" + b + \"/m/\\\"><img") && en.contains("<p class=\\\"brand\\\"><a href=\\\"\" + REL + \"/en/m/\\\"><img"));
    }
}
