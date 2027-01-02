package com.gh.routefly.web;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import jakarta.servlet.ServletContext;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * 📢 소식(2027-01-01 홍TV님 "소식 화면 만들어줘" - 카카오톡에 올린 글을 루트플라이에도) - /news/ 한 화면에 새 글부터, 코스 모음(/m/) 맨 위에 가장 새 글 한 줄.
 * 글은 data/news.json(id · date · title · body) 맨 앞에 더함 - body 는 글 그대로(빈 줄 = 문단, 주소는 링크로). 광고 · 지도 화면에는 넣지 않음.
 * MountainServlet 처럼 처음 읽은 뒤 기억함 - news.json 만 바뀌어도 이 클래스 · MountainServlet 을 다시 복사해 재로드(CLAUDE.md 8장).
 */
@WebServlet(urlPatterns = {"/news", "/news/", "/en/news", "/en/news/"})   // 영어 /en/news/(2027-01-01 홍TV님 "영어 소식 화면도 만들어줘") - title_en · body_en 이 있는 글만
public class NewsServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private static volatile JsonArray news;

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        boolean en = req.getServletPath().startsWith("/en/");
        if (!req.getRequestURI().endsWith("/")) {
            resp.sendRedirect(req.getContextPath() + (en ? "/en/news/" : "/news/"));
            return;
        }
        String base = ShareServlet.baseUrl(RouteflyConfig.get("site.baseUrl"), req.getScheme(), req.getServerName(), req.getServerPort(),
                req.getContextPath(), req.getHeader("X-Forwarded-Proto"));
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        JsonArray all = load(getServletContext());
        MountainServlet.sendHtml(req, resp, MountainServlet.cached((en ? "news-en|" : "news|") + base, () -> en ? pageEn(all, base) : page(all, base)));
    }

    /** data/news.json - 못 읽으면 빈 목록. */
    static JsonArray load(ServletContext ctx) {
        JsonArray n = news;
        if (n != null) return n;
        try (InputStream in = ctx.getResourceAsStream("/data/news.json")) {
            JsonElement e = in == null ? null : JsonParser.parseString(new String(in.readAllBytes(), StandardCharsets.UTF_8));
            n = e != null && e.isJsonArray() ? e.getAsJsonArray() : new JsonArray();
        } catch (Exception e) {
            n = new JsonArray();
        }
        return news = n;
    }

    /** 순수 함수 - 소식 화면. */
    static String page(JsonArray all, String base) {
        StringBuilder b = new StringBuilder(MountainServlet.head("소식", "routefly(루트플라이) 새 소식 - 새 기능 · 안내.", base + "/news/", base, base + "/en/news/", null, true));
        b.append(MountainServlet.topBar("📢 소식", MountainServlet.REL + "/en/news/")).append("<main><h1>루트플라이 소식</h1>");
        if (all.isEmpty()) b.append("<p class=\"dim\">아직 소식이 없습니다.</p>");
        for (JsonElement e : all) {
            JsonObject o = e.getAsJsonObject();
            b.append("<article class=\"news\" id=\"").append(esc(str(o, "id"))).append("\"><h2>").append(esc(str(o, "title"))).append("</h2>")
                    .append("<p class=\"dim\"><time datetime=\"").append(esc(str(o, "date"))).append("\">").append(esc(str(o, "date"))).append("</time></p>")
                    .append(img(o, "", MountainServlet.REL)).append(body(str(o, "body"))).append("</article>");
        }
        b.append(MountainServlet.foot(MountainServlet.REL + "/en/news/", false));
        return b.toString();
    }

    /** 순수 함수 - 영어 소식 화면(title_en 이 있는 글만). */
    static String pageEn(JsonArray all, String base) {
        StringBuilder b = new StringBuilder(MountainEn.head("News", "routefly news - new features and notices.", base + "/en/news/", base + "/news/", base));
        b.append(MountainServlet.topBar("📢 News", MountainEn.REL + "/news/")).append("<main><h1>routefly news</h1>");
        boolean any = false;
        for (JsonElement e : all) {
            JsonObject o = e.getAsJsonObject();
            if (str(o, "title_en").isBlank()) continue;
            any = true;
            b.append("<article class=\"news\" id=\"").append(esc(str(o, "id"))).append("\"><h2>").append(esc(str(o, "title_en"))).append("</h2>")
                    .append("<p class=\"dim\"><time datetime=\"").append(esc(str(o, "date"))).append("\">").append(esc(str(o, "date"))).append("</time></p>")
                    .append(img(o, "_en", MountainEn.REL)).append(body(str(o, "body_en"))).append("</article>");
        }
        if (!any) b.append("<p class=\"dim\">No news yet.</p>");
        b.append(MountainEn.foot(MountainEn.REL + "/news/"));
        return b.toString();
    }

    /** 순수 함수 - 코스 모음(/m/ · 영어 /en/m/) 맨 위 가장 새 소식 한 줄(없으면 "", 영어는 title_en 이 있는 가장 새 글). */
    static String line(JsonArray all, boolean en) {
        if (all == null) return "";
        for (JsonElement e : all) {
            JsonObject o = e.getAsJsonObject();
            String title = str(o, en ? "title_en" : "title");
            if (title.isBlank()) continue;
            return "<p class=\"newsTop\"><a href=\"" + (en ? MountainEn.REL + "/en/news/#" : MountainServlet.REL + "/news/#") + esc(str(o, "id")) + "\">📢 " + esc(title) + " ›</a></p>";
        }
        return "";
    }

    /** 순수 함수 - 코스 모음 HTML 의 첫 &lt;main&gt; 바로 뒤에 소식 한 줄. */
    static String top(String html, JsonArray all, boolean en) {
        String l = line(all, en);
        int i = html == null || l.isEmpty() ? -1 : html.indexOf("<main>");
        return i < 0 ? html : html.substring(0, i + 6) + l + html.substring(i + 6);
    }

    private static final Pattern IMG = Pattern.compile("img/news/[a-z0-9-]+\\.(jpg|png)");

    /** 순수 함수 - 글의 그림(img · img_w · img_h · img_alt, 영어는 img_en …) - 우리 img/news/ 파일만, 없거나 다르면 "". 2027-01-01 새해 인사(홍TV님 "뉴스에 올려"). */
    static String img(JsonObject o, String suf, String rel) {
        String src = str(o, suf.isEmpty() ? "img" : "img" + suf), alt = str(o, "img_alt" + suf);
        String w = str(o, suf.isEmpty() ? "img_w" : "img" + suf + "_w"), h = str(o, suf.isEmpty() ? "img_h" : "img" + suf + "_h");
        if (!IMG.matcher(src).matches() || !w.matches("\\d{1,4}") || !h.matches("\\d{1,4}")) return "";
        return "<p class=\"newsImg\"><img src=\"" + rel + "/" + src + "\" width=\"" + w + "\" height=\"" + h + "\" alt=\"" + esc(alt) + "\" loading=\"lazy\" decoding=\"async\"></p>";
    }

    private static final Pattern URL = Pattern.compile("https?://[^\\s<>\"'`]+");
    /** `글` = 복사할 글(링크로 만들지 않음 - 누르면 오류 화면인 MCP 주소 등, PC-443). */
    private static final Pattern COPY = Pattern.compile("`([^`\\n]+)`");

    /** 순수 함수 - 글 → 문단(빈 줄) · 줄바꿈 · 문단 첫 줄 "## " 는 소제목 · 주소는 링크(다른 곳은 새 탭) · `복사할 글` 은 code. 글은 모두 이스케이프. */
    static String body(String text) {
        StringBuilder b = new StringBuilder();
        for (String para : (text == null ? "" : text.replace("\r", "")).split("\n\\s*\n")) {
            if (para.isBlank()) continue;
            String[] lines = para.strip().split("\n");
            if (lines[0].startsWith("## ")) {   // 문단 첫 줄 "## 글" = 소제목(2027-01-02 홍TV님 "소제목으로 폰트를 키워줘")
                b.append("<h3 class=\"newsSub\">").append(esc(lines[0].substring(3).strip())).append("</h3>");
                if (lines.length == 1) continue;
                lines = java.util.Arrays.copyOfRange(lines, 1, lines.length);
            }
            b.append("<p>");
            for (int i = 0; i < lines.length; i++) {
                if (i > 0) b.append("<br>");
                Matcher c = COPY.matcher(lines[i]);
                int at = 0;
                while (c.find()) {
                    links(b, lines[i].substring(at, c.start()));
                    b.append("<code class=\"newsCopy\">").append(esc(c.group(1))).append("</code>");
                    at = c.end();
                }
                links(b, lines[i].substring(at));
            }
            b.append("</p>");
        }
        return b.toString();
    }

    /** 한 줄 조각의 주소를 링크로 - 끝의 문장부호(. , ; : ! ? 와 짝 없는 ))는 주소에서 뺌(PC-443 "…/mcp," ). */
    private static void links(StringBuilder b, String s) {
        Matcher m = URL.matcher(s);
        int at = 0;
        while (m.find()) {
            String u = m.group();
            int end = u.length();
            while (end > 0) {
                char ch = u.charAt(end - 1);
                if (".,;:!?".indexOf(ch) >= 0 || ch == ')' && u.substring(0, end).chars().filter(x -> x == '(').count() < u.substring(0, end).chars().filter(x -> x == ')').count()) end--;
                else break;
            }
            u = u.substring(0, end);
            b.append(esc(s.substring(at, m.start())));
            boolean ours = u.startsWith("https://routefly.kr");
            b.append("<a href=\"").append(esc(u)).append("\"").append(ours ? "" : " target=\"_blank\" rel=\"noopener\"").append(">").append(esc(u)).append("</a>");
            at = m.start() + end;
        }
        b.append(esc(s.substring(at)));
    }

    private static String str(JsonObject o, String k) {
        return o.has(k) && o.get(k).isJsonPrimitive() ? o.get(k).getAsString() : "";
    }

    private static String esc(String s) {
        return ShareServlet.esc(s);
    }
}
