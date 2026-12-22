package com.gh.routefly.web;

import static org.junit.Assert.assertEquals;

import java.nio.charset.StandardCharsets;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * css 괄호 짝(2026-12-22 홍TV님 산 페이지 "신호 없을 때 보기" 화면 - "다시 저장" 단추가 회색 작은 기본 단추로 보였음).
 * mountain.css 에 앞 규칙의 선택자 줄이 빠진 채 "font:bold 13px var(--font); }" 한 줄만 남아, 짝 없는 } 까지가
 * 다음 규칙 ".offline button" 의 선택자로 읽혀 그 규칙이 통째로 버려졌음. 짝 없는 } 나 닫지 않은 { 가 있으면 깨짐.
 */
public class CssBraceTest {

    @Test
    public void 모든_css_괄호_짝() throws Exception {
        StringBuilder bad = new StringBuilder();
        try (DirectoryStream<Path> ds = Files.newDirectoryStream(Paths.get("src/main/webapp/css"), "*.css")) {
            for (Path p : ds) {
                String s = new String(Files.readAllBytes(p), StandardCharsets.UTF_8).replaceAll("(?s)/\\*.*?\\*/", "");
                int d = 0, stray = 0;
                for (char c : s.toCharArray()) {
                    if (c == '{') d++;
                    else if (c == '}' && --d < 0) { stray++; d = 0; }
                }
                if (stray > 0 || d != 0) bad.append(p.getFileName()).append(" 짝 없는 } ").append(stray).append(" · 닫지 않은 { ").append(d).append('\n');
            }
        }
        assertEquals("", bad.toString());
    }
}
