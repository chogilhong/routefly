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
            for (String k : new String[] {"id", "date", "title", "body", "title_en", "body_en"}) assertTrue(i + " " + k + " - 소식은 늘 한 · 영 쌍(홍TV님 \"항상 쌍으로 만들어\")", o.has(k) && !o.get(k).getAsString().isBlank());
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
        assertTrue("한 · 영 짝", p.contains("hreflang=\"en\" href=\"https://routefly.kr/routefly/en/news/\"") && p.contains("data-rfbar-lang=\"../en/news/\""));
        String en = NewsServlet.pageEn(n, "https://routefly.kr/routefly");
        assertTrue(en, en.contains("<html lang=\"en\">") && en.contains("<h2>🤖 routefly is now on Kakao PlayMCP</h2>"));
        assertTrue("영어 글 · 링크", en.contains("&quot;Is it safe to hike Jirisan today?&quot;") && en.contains("<a href=\"https://playmcp.kakao.com/mcp/125955745366802560\" target=\"_blank\" rel=\"noopener\">"));
        assertTrue("영어 짝 · 위 줄", en.contains("hreflang=\"ko\" href=\"https://routefly.kr/routefly/news/\"") && en.contains("data-rfbar-lang=\"../../news/\"") && en.contains("📢 News"));
        assertTrue("영어 광고 없음", !en.contains("rfRail") && !en.contains("adsbygoogle") && !en.contains("noindex"));
        assertFalse("영어 화면에 한국어 글이 섞이지 않음", en.contains("들어갔어요"));
    }

    @Test
    public void 소식_그림() throws Exception {
        // 새해 인사(2027-01-01 홍TV님 "화면을 옆으로 ~ 빼고 뉴스에 올려") - 한 · 영 그림, 우리 img/news/ 파일만
        JsonArray n = news();
        String ko = NewsServlet.page(n, "https://routefly.kr/routefly"), en = NewsServlet.pageEn(n, "https://routefly.kr/routefly");
        assertTrue(ko, ko.contains("<p class=\"newsImg\"><img src=\"../img/news/newyear-2027.jpg\" width=\"1080\" height=\"1480\" alt=\"2027 정미년"));
        assertTrue(en, en.contains("<p class=\"newsImg\"><img src=\"../../img/news/newyear-2027-en.jpg\" width=\"1080\" height=\"1420\" alt=\"Happy New Year 2027"));
        for (int i = 0; i < n.size(); i++) {
            JsonObject o = n.get(i).getAsJsonObject();
            for (String k : new String[] {"img", "img_en"})
                if (o.has(k)) {
                    java.awt.image.BufferedImage b = javax.imageio.ImageIO.read(new java.io.File("src/main/webapp/" + o.get(k).getAsString()));
                    assertEquals(k + " 가로", o.get(k + "_w").getAsInt(), b.getWidth());
                    assertEquals(k + " 세로", o.get(k.equals("img") ? "img_h" : "img_en_h").getAsInt(), b.getHeight());
                    assertTrue(k + " 그림 글", o.has(k.equals("img") ? "img_alt" : "img_alt_en"));
                }
        }
        JsonObject bad = new JsonObject();
        bad.addProperty("img", "https://x.kr/a.jpg");
        bad.addProperty("img_w", "10");
        bad.addProperty("img_h", "10");
        assertEquals("바깥 주소 그림은 넣지 않음", "", NewsServlet.img(bad, "", ".."));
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
        String l = NewsServlet.line(news(), false);
        String m = read("src/main/java/com/gh/routefly/web/MountainServlet.java");
        assertEquals("가장 새 글", "<p class=\"newsTop\"><a href=\"../news/#ai-connect\">📢 🤖 AI 앱에 루트플라이 붙이는 법 ›</a></p>", l);
        assertEquals("<main>" + l + "<h1>", NewsServlet.top("<main><h1>", news(), false));
        assertEquals("소식이 없으면 그대로", "<main><h1>", NewsServlet.top("<main><h1>", new JsonArray(), false));
        assertEquals("영어 /en/m/", "<p class=\"newsTop\"><a href=\"../../en/news/#ai-connect\">📢 🤖 How to connect routefly to your AI app ›</a></p>", NewsServlet.line(news(), true));
        assertTrue(m.contains("() -> NewsServlet.top(withFire(MountainEn.indexPage("));
        assertTrue(m.contains("() -> NewsServlet.top(withFire(indexPage("));
        assertTrue("사이트맵", read("src/main/java/com/gh/routefly/web/SitemapServlet.java").contains("\"/news/\", \"/en/news/\""));
        assertTrue("더보기 안내 묶음(영어는 /en/news/)", read("src/main/webapp/js/nav.js").contains("[\"📢 소식\", \"📢 News\", en ? \"en/news/\" : \"news/\"]"));
        assertTrue("통계 화면 이름", read("src/main/java/com/gh/routefly/web/StatsServlet.java").contains("case \"/news/\" -> \"소식\";"));
        assertTrue("#글 제목이 위 줄에 가리지 않게(PC-366)", read("src/main/webapp/css/mountain.css").contains("article.news { scroll-margin-top:72px; }"));
        assertTrue("누르는 자리 44px", read("src/main/webapp/css/mountain.css").contains(".newsTop a { display:flex; align-items:center; min-height:44px;"));
    }
}
