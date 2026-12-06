package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 산악회 사무실 받은 시각(2026-12-06 홍TV님 "고쳐"): 위 줄의 "12/6 19:06 기준" 이 길어 "지금 산행 3곳 · 19:06 새로 받음" 으로 옮김.
 */
public class OfficeUpdatedTest {

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/main/webapp/" + f)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    @Test
    public void 받은_시각은_지금_산행_옆() throws Exception {
        String html = read("party-office.html"), js = read("js/party-office.js");
        String bar = html.substring(html.indexOf("<div id=\"top\""), html.indexOf("</div></div>", html.indexOf("<div id=\"top\"")));
        assertFalse("위 줄에는 시각 없음", bar.contains("id=\"updated\""));
        assertTrue("지금 산행 제목 옆", html.contains("지금 산행 <span id=\"liveCount\" class=\"tip\"></span><span id=\"updated\" class=\"tip\"></span></h2>"));
        assertTrue("영어판도 같은 자리", html.contains("&lt;span id=&quot;updated&quot; class=&quot;tip&quot;&gt;&lt;/span&gt;\">지금 산행"));
        assertTrue("짧게 시:분 새로 받음", js.contains("T(\" · \" + hm + \" 새로 받음\", \" · updated \" + hm)"));
        assertFalse("옛 기준 글 없음", js.contains("T(\" 기준\", \"\")"));
    }
}
