package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import org.junit.Test;

/**
 * 2026-10-11 오픈 전 점검 - CSP script-src 'self' 가 지켜지는지: 화면 안 스크립트(inline) · javascript: 주소 · on…= 속성이 없어야
 * 브라우저가 우리 js 파일만 돌립니다(이름 등에 스크립트가 끼어들어도 돌지 않음).
 */
public class LaunchSecurityTest {

    @Test
    public void cspAllowsOnlyOwnScripts() throws Exception {
        assertTrue(SecurityFilter.CSP.contains("script-src 'self';"));
        assertFalse("inline · eval 허용 없음", SecurityFilter.CSP.matches(".*script-src[^;]*'unsafe-(inline|eval)'.*"));
        assertTrue("지도 일꾼(blob)", SecurityFilter.CSP.contains("worker-src 'self' blob:"));
        assertTrue(SecurityFilter.CSP.contains("frame-ancestors 'self'"));
        assertTrue(SecurityFilter.CSP.contains("object-src 'none'"));
        // 🧰 별거 별거만 카카오 우편번호 스크립트 더 허용(2026-10-18)
        // 2026-11-01: 도구 화면 맨 아래 광고 칸 - 애드센스 곳도(SecurityFilter.ADS_SRC)
        assertTrue(SecurityFilter.cspFor("/tools.html").contains("script-src 'self' https://*.kakaocdn.net https://*.daumcdn.net " + SecurityFilter.ADS_SRC + ";"));
        // 2026-11-19 카카오 공지(t1.daumcdn.net 2026-11-30 종료) - 스크립트는 t1.kakaocdn.net 에서
        assertTrue(java.nio.file.Files.readString(java.nio.file.Paths.get("src/main/webapp/js/tools.js")).contains("var PC_JS = \"https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js\";"));
        assertTrue("PC http 에서도 우편번호 창", SecurityFilter.cspFor("/tools.html").contains("frame-src 'self' https: http://postcode.map.kakao.com http://postcode.map.daum.net;"));
        assertTrue("칸(iframe)은 우리 것만(점검 19차 S3)", SecurityFilter.CSP.endsWith("; frame-src 'self'"));
        assertEquals("frame-src 는 한 번만(도구 화면)", 1, SecurityFilter.CSP_TOOLS.split("frame-src", -1).length - 1);
        assertEquals("frame-src 는 한 번만(광고 화면)", 1, SecurityFilter.CSP_ADS.split("frame-src", -1).length - 1);
        assertEquals("다른 화면은 그대로", SecurityFilter.CSP, SecurityFilter.cspFor("/index.html"));
        assertEquals("산악회 방 · 사무실은 양옆 광고에 따라가기와 같은 좁은 곳만(2026-11-24)", SecurityFilter.CSP_ADS, SecurityFilter.cspFor("/party.html"));
        assertEquals(SecurityFilter.CSP_ADS, SecurityFilter.cspFor("/party-office.html"));
        assertEquals("따라가기는 코스 목록 양옆 광고에 꼭 필요한 애드센스 곳만(2026-11-24, 점검 14차 B1)", SecurityFilter.CSP_ADS, SecurityFilter.cspFor("/hike.html"));
        assertFalse("따라가기에는 우회로 알려진 넓은 곳을 열지 않음", SecurityFilter.cspFor("/hike.html").contains("*.google.com") || SecurityFilter.cspFor("/hike.html").contains("*.gstatic.com"));
        assertEquals(SecurityFilter.CSP, SecurityFilter.cspFor("/tools.html/x"));
        assertFalse(SecurityFilter.CSP_TOOLS.matches(".*script-src[^;]*'unsafe-(inline|eval)'.*"));
    }

    @Test
    public void pagesHaveNoInlineScript() throws Exception {
        Pattern inline = Pattern.compile("<script(?![^>]*\\bsrc=)[^>]*>", Pattern.CASE_INSENSITIVE);
        Pattern handler = Pattern.compile("\\son[a-z]+\\s*=", Pattern.CASE_INSENSITIVE);
        try (Stream<Path> files = Files.list(Path.of("src/main/webapp"))) {
            for (Path p : (Iterable<Path>) files.filter(f -> f.toString().endsWith(".html"))::iterator) {
                String h = Files.readString(p, StandardCharsets.UTF_8);
                Matcher m = inline.matcher(h);
                assertFalse(p + " 화면 안 스크립트: " + (m.find() ? m.group() : ""), inline.matcher(h).find());
                assertFalse(p + " on…= 속성", handler.matcher(h).find());
                assertFalse(p + " javascript: 주소", h.toLowerCase().contains("javascript:"));
            }
        }
    }
}
