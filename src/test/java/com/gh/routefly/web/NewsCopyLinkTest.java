package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/** 📢 소식 글 - 주소 끝 문장부호는 링크에서 빼고, `복사할 주소` 는 링크로 만들지 않음(PC-443, 2027-01-02 AI 앱에 붙이는 법). */
public class NewsCopyLinkTest {

    @Test
    public void 끝_문장부호와_복사할_주소() throws Exception {
        assertEquals("<p>주소 <a href=\"https://a.example/mcp\" target=\"_blank\" rel=\"noopener\">https://a.example/mcp</a>, 다음</p>", NewsServlet.body("주소 https://a.example/mcp, 다음"));
        assertEquals("<p>(<a href=\"https://a.example/x\" target=\"_blank\" rel=\"noopener\">https://a.example/x</a>).</p>", NewsServlet.body("(https://a.example/x)."));
        assertEquals("짝 있는 괄호는 주소에 둠", "<p><a href=\"https://a.example/w_(b)\" target=\"_blank\" rel=\"noopener\">https://a.example/w_(b)</a></p>", NewsServlet.body("https://a.example/w_(b)"));
        assertEquals("<p>넣을 주소 <code class=\"newsCopy\">https://routefly.kr/routefly/api/mcp</code> 끝</p>", NewsServlet.body("넣을 주소 `https://routefly.kr/routefly/api/mcp` 끝"));
        assertEquals("<p><code class=\"newsCopy\">&lt;b&gt;</code></p>", NewsServlet.body("`<b>`"));

        String news = new String(Files.readAllBytes(Paths.get("src/main/webapp/data/news.json")), StandardCharsets.UTF_8);
        for (String u : new String[] {"`https://routefly.kr/routefly/api/mcp`", "`https://playmcp.kakao.com/mcp`"})
            assertEquals("한 · 영 모두 복사할 주소로 " + u, 2, news.split(java.util.regex.Pattern.quote(u), -1).length - 1);
        // 카드는 주소를 직접 넣은 진짜 Claude 에서만 확인(PC-444 · 445) - ChatGPT 는 안 뜸
        assertTrue(news.contains("이렇게 붙인 Claude 에서는 산행 안전 답이 루트플라이 카드로 보여요.") && news.contains("Connected this way, Claude shows the hiking safety answer as a routefly card."));
        assertFalse(news.contains("ChatGPT 에서는 산행 안전") || news.contains("Claude and ChatGPT the hiking"));
        assertTrue(new String(Files.readAllBytes(Paths.get("src/main/webapp/css/mountain.css")), StandardCharsets.UTF_8).contains(".newsCopy {"));
    }
}
