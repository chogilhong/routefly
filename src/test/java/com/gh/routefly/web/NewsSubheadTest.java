package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/** 📢 소식 글 소제목 - 문단 첫 줄 "## 글" (2027-01-02 홍TV님 "두 위치를 바꿔줘. 그리고 소제목으로 폰트를 키워줘"). */
public class NewsSubheadTest {

    @Test
    public void 소제목과_차례() throws Exception {
        assertEquals("<h3 class=\"newsSub\">길 &lt;하나&gt;</h3><p>첫 줄<br>둘째 줄</p>", NewsServlet.body("## 길 <하나>\n첫 줄\n둘째 줄"));
        assertEquals("소제목만 있는 문단", "<h3 class=\"newsSub\">끝</h3>", NewsServlet.body("## 끝"));
        assertEquals("문단 가운데 ## 는 그냥 글", "<p>가<br>## 나</p>", NewsServlet.body("가\n## 나"));

        String news = new String(Files.readAllBytes(Paths.get("src/main/webapp/data/news.json")), StandardCharsets.UTF_8);
        assertTrue("주소를 직접 넣는 길이 먼저", news.indexOf("## 주소를 직접 넣는 길 - 로그인 없음") < news.indexOf("## 가장 쉬운 길 - 카카오 PlayMCP(카카오 로그인)"));
        assertTrue("영어도", news.indexOf("## Adding the address directly - no login") < news.indexOf("## Easiest way - Kakao PlayMCP (Kakao login)"));
        String css = new String(Files.readAllBytes(Paths.get("src/main/webapp/css/mountain.css")), StandardCharsets.UTF_8);
        assertTrue(css.contains(".newsSub { margin:18px 0 4px; font-size:17px; font-weight:700; }"));
    }
}
