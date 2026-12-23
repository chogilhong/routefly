package com.gh.routefly.web;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 목소리 만들기 머리 🎙 아이콘이 clipfly 와 같게(2026-12-23 홍TV님 "너네 아이콘이 다르다").
 * routefly 화면은 공통 메뉴 css/nav.css 도 받는데, 선 아이콘 규칙(.ic::before - 빈 네모에 mask)이 머리의 &lt;div class="ic"&gt;🎙 에도 걸려 흰 네모가 그려졌음 -
 * 선 아이콘은 class 에 ic-&lt;이름&gt; 이 있을 때만.
 */
public class VoiceIconTest {

    @Test
    public void 선_아이콘은_ic_이름이_있을_때만() throws Exception {
        String nav = new String(Files.readAllBytes(Paths.get("src/main/webapp/css/nav.css")), StandardCharsets.UTF_8);
        assertTrue(nav.contains(".ic[class*=\"ic-\"]::before {"));
        assertFalse("그냥 .ic 에 그리는 규칙 없음", nav.matches("(?s).*(^|[\\s,}])\\.ic::before.*"));
        String page = VoiceServlet.page();
        assertTrue("목소리 머리는 그냥 class=\"ic\" + 🎙(clipfly 와 같음)", page.contains("<div class=\"vc-hd\"><div class=\"ic\">🎙</div>") && page.contains("css/nav.css"));
    }
}
