package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 📢 소식 화면(2027-01-01 홍TV님 "소식 화면 만들어줘" - 카카오톡에 올린 PlayMCP 글을 루트플라이에도). 글은 실제 data/news.json. */
public class NewsPageTest {

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Paths.get(f)), StandardCharsets.UTF_8).replace("\r", "");
    }

    private static JsonArray news() throws Exception {
        return JsonParser.parseString(read("src/main/webapp/data/news.json")).getAsJsonArray();
    }

    @Test
    public void 소식_화면() throws Exception {
        JsonArray n = news();
        for (int i = 0; i < n.size(); i++) {
            JsonObject o = n.get(i).getAsJsonObject();
            for (String k : new String[] {"id", "date", "title", "body"}) assertTrue(i + " " + k, o.has(k) && !o.get(k).getAsString().isBlank());
            assertTrue("날짜 꼴", o.get("date").getAsString().matches("\\d{4}-\\d{2}-\\d{2}"));
            assertTrue("id 는 주소 # 에 씀", o.get("id").getAsString().matches("[a-z0-9-]+"));
            if (i > 0) assertTrue("새 글이 앞", o.get("date").getAsString().compareTo(n.get(i - 1).getAsJsonObject().get("date").getAsString()) <= 0);
        }
        String p = NewsServlet.page(n, "https://routefly.kr/routefly");
        assertTrue(p.contains("<h2>🤖 루트플라이가 카카오 PlayMCP 에 들어갔어요</h2>"));
        assertTrue("PlayMCP 주소는 새 탭 링크", p.contains("<a href=\"https://playmcp.kakao.com/mcp/125955745366802560\" target=\"_blank\" rel=\"noopener\">"));
        assertTrue("우리 주소는 같은 탭", p.contains("<a href=\"https://routefly.kr\">https://routefly.kr</a>"));
        assertTrue("질문 글의 따옴표는 이스케이프", p.contains("&quot;지리산 오늘 산행 안전해?&quot;"));
        assertTrue("검색에 냄", !p.contains("noindex"));
        assertTrue("광고 없음", !p.contains("rfRail") && !p.contains("adsbygoogle"));
        assertTrue("위 줄 · 출처 줄", p.contains("📢 소식") && p.contains("about.html"));
    }

    @Test
    public void 글_다듬기() {
        assertEquals("<p>가<br>나</p><p>다 &lt;b&gt;</p>", NewsServlet.body("가\n나\n\n다 <b>"));
        assertEquals("<p>보기 <a href=\"https://x.kr/a?b=1&amp;c=2\" target=\"_blank\" rel=\"noopener\">https://x.kr/a?b=1&amp;c=2</a> 끝</p>", NewsServlet.body("보기 https://x.kr/a?b=1&c=2 끝"));
        assertEquals("javascript 주소는 링크로 만들지 않음", "<p>javascript:alert(1)</p>", NewsServlet.body("javascript:alert(1)"));
        assertEquals("", NewsServlet.body(null));
    }

    @Test
    public void 코스_모음_맨_위_한_줄() throws Exception {
        String l = NewsServlet.line(news());
        assertEquals("<p class=\"newsTop\"><a href=\"../news/#playmcp\">📢 🤖 루트플라이가 카카오 PlayMCP 에 들어갔어요 ›</a></p>", l);
        assertEquals("<main>" + l + "<h1>", NewsServlet.top("<main><h1>", news()));
        assertEquals("소식이 없으면 그대로", "<main><h1>", NewsServlet.top("<main><h1>", new JsonArray()));
        String m = read("src/main/java/com/gh/routefly/web/MountainServlet.java");
        assertTrue(m.contains("() -> NewsServlet.top(withFire(indexPage("));
        assertTrue("사이트맵", read("src/main/java/com/gh/routefly/web/SitemapServlet.java").contains("\"/news/\""));
        assertTrue("더보기 안내 묶음", read("src/main/webapp/js/nav.js").contains("[\"📢 소식\", \"📢 News\", \"news/\"]"));
        assertTrue("통계 화면 이름", read("src/main/java/com/gh/routefly/web/StatsServlet.java").contains("case \"/news/\" -> \"소식\";"));
        assertTrue("#글 제목이 위 줄에 가리지 않게(PC-366)", read("src/main/webapp/css/mountain.css").contains("article.news { scroll-margin-top:72px; }"));
        assertTrue("누르는 자리 44px", read("src/main/webapp/css/mountain.css").contains(".newsTop a { display:flex; align-items:center; min-height:44px;"));
    }
}
