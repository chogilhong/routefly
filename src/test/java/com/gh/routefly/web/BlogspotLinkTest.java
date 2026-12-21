package com.gh.routefly.web;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonParser;

/** 산 이야기 블로그 글을 블로그스팟으로(2026-12-21 홍TV님 "블로그 글은 블로그스팟(hong-tv.blogspot.com) 으로" - 전달 PC-217, 14편부터). */
public class BlogspotLinkTest {

    @Test
    public void 블로그스팟_글_주소도_산_페이지와_AI_답에() {
        String url = "https://hong-tv.blogspot.com/2026/12/maisan-long.html";
        assertTrue(MountainServlet.blogOk(url));
        assertTrue("티스토리 1 ~ 13편은 그대로", MountainServlet.blogOk("https://hongtv.tistory.com/2741"));
        assertTrue("한글 제목이면 블로그스팟이 붙이는 꼴", MountainServlet.blogOk("https://hong-tv.blogspot.com/2026/12/blog-post_21.html"));
        for (String bad : new String[] { null, "", "http://hong-tv.blogspot.com/2026/12/a.html", "https://other.blogspot.com/2026/12/a.html",
                "https://hong-tv.blogspot.com/2026/13/a.html", "https://hong-tv.blogspot.com/2026/12/a.html?x=1", "https://hong-tv.blogspot.com/2026/12/\"a.html",
                "https://hong-tv.blogspot.com/", "https://hongtv.tistory.com/abc" })
            assertFalse(String.valueOf(bad), MountainServlet.blogOk(bad));

        JsonArray one = JsonParser.parseString("[{\"id\":\"abcdefgh\",\"title\":\"t?\",\"sights\":[\"a\"],\"blog\":\"" + url + "\"}]").getAsJsonArray();
        assertTrue(MountainServlet.storyBlock(one).contains("<p class=\"blog\"><a href=\"" + url + "\" target=\"_blank\" rel=\"noopener\">📝 글로 읽기 - 블로그</a></p>"));
        String mcp = new java.io.File("src/main/java/com/gh/routefly/web/McpServlet.java").exists() ? read("src/main/java/com/gh/routefly/web/McpServlet.java") : "";
        assertEquals("AI 창구도 같은 판정 한 벌", 1, mcp.split("MountainServlet\\.blogOk\\(blog\\)", -1).length - 1);
    }

    private static String read(String p) {
        try { return new String(java.nio.file.Files.readAllBytes(java.nio.file.Paths.get(p)), java.nio.charset.StandardCharsets.UTF_8); }
        catch (java.io.IOException e) { throw new RuntimeException(e); }
    }
}
