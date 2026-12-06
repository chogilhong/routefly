package com.gh.routefly.web;

import static org.junit.Assert.*;

import org.junit.Test;

/**
 * 통계(/stats) · 목소리 만들기(/check/voice) · 없는 화면(404)에도 공통 메뉴(js/nav.js · css/nav.css) - 2026-12-06 홍TV님
 * "'/check/voice', '/stats' 뒤로 넣어주던가 하단에 메뉴 넣어 줘"(앱에서 이 화면들에 들어가면 나갈 길이 없었음).
 */
public class NavOperatorPagesTest {

    @Test
    public void 세_화면에_공통_메뉴() {
        String nf = NotFoundServlet.page("/routefly");
        assertTrue("404 - 앱 경로로(화면 깊이와 상관없이)", nf.contains("<script src=\"/routefly/js/nav.js\"></script>") && nf.contains("href=\"/routefly/css/nav.css\""));
        assertTrue("404 큰 링크 모양은 main 안에만(메뉴 링크까지 상자로 그리지 않게)", nf.contains("main a{display:block;") && !nf.contains("}a{display:block;"));
        String login = StatsServlet.loginHtml();
        assertTrue("통계 열쇠 칸", login.contains("<script src=\"js/nav.js\"></script>") && login.contains("href=\"css/nav.css\""));
        String voice = VoiceServlet.page();
        assertTrue("목소리 만들기 - /check/ 아래라 ../", voice.contains("<script src=\"../js/nav.js\"></script>") && voice.contains("href=\"../css/nav.css\""));
        assertTrue("폰 폭 아래 단추 줄은 탭 위로", voice.contains("@media (max-width:767px){html.rfNavOn .vc-bar{bottom:calc(64px + env(safe-area-inset-bottom))}}"));
    }

    @Test
    public void 통계_화면은_뒤로_대신_메뉴() throws Exception {
        String src = new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get("src/main/java/com/gh/routefly/web/StatsServlet.java")), java.nio.charset.StandardCharsets.UTF_8);
        assertFalse("탭이 있는 화면은 ‹ 뒤로 를 뺌", src.contains("statBack"));
        assertTrue("통계 본 화면 끝에 메뉴", src.contains("AssetVersion.of(\"js/stats.js\") + \"\\\"></script><script src=\\\"\" + AssetVersion.of(\"js/nav.js\")"));
    }
}
