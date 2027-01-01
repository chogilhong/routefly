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
@WebServlet(urlPatterns = {"/news", "/news/"})
public class NewsServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private static volatile JsonArray news;

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if ("/news".equals(req.getServletPath()) && req.getPathInfo() == null && !req.getRequestURI().endsWith("/")) {
            resp.sendRedirect(req.getContextPath() + "/news/");
            return;
        }
        String base = ShareServlet.baseUrl(RouteflyConfig.get("site.baseUrl"), req.getScheme(), req.getServerName(), req.getServerPort(),
                req.getContextPath(), req.getHeader("X-Forwarded-Proto"));
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        JsonArray all = load(getServletContext());
        MountainServlet.sendHtml(req, resp, MountainServlet.cached("news|" + base, () -> page(all, base)));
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
        StringBuilder b = new StringBuilder(MountainServlet.head("소식", "routefly(루트플라이) 새 소식 - 새 기능 · 안내.", base + "/news/", base, null, null, true));
        b.append(MountainServlet.topBar("📢 소식", null)).append("<main><h1>루트플라이 소식</h1>");
        if (all.isEmpty()) b.append("<p class=\"dim\">아직 소식이 없습니다.</p>");
        for (JsonElement e : all) {
            JsonObject o = e.getAsJsonObject();
            b.append("<article class=\"news\" id=\"").append(esc(str(o, "id"))).append("\"><h2>").append(esc(str(o, "title"))).append("</h2>")
                    .append("<p class=\"dim\"><time datetime=\"").append(esc(str(o, "date"))).append("\">").append(esc(str(o, "date"))).append("</time></p>")
                    .append(body(str(o, "body"))).append("</article>");
        }
        b.append(MountainServlet.foot(null, false));
        return b.toString();
    }

    /** 순수 함수 - 코스 모음(/m/) 맨 위 가장 새 소식 한 줄(없으면 ""). */
    static String line(JsonArray all) {
        if (all == null || all.isEmpty()) return "";
        JsonObject o = all.get(0).getAsJsonObject();
        return "<p class=\"newsTop\"><a href=\"" + MountainServlet.REL + "/news/#" + esc(str(o, "id")) + "\">📢 " + esc(str(o, "title")) + " ›</a></p>";
    }

    /** 순수 함수 - 코스 모음 HTML 의 첫 &lt;main&gt; 바로 뒤에 소식 한 줄. */
    static String top(String html, JsonArray all) {
        String l = line(all);
        int i = html == null || l.isEmpty() ? -1 : html.indexOf("<main>");
        return i < 0 ? html : html.substring(0, i + 6) + l + html.substring(i + 6);
    }

    private static final Pattern URL = Pattern.compile("https?://[^\\s<>\"']+");

    /** 순수 함수 - 글 → 문단(빈 줄) · 줄바꿈 · 주소는 링크(다른 곳은 새 탭). 글은 모두 이스케이프. */
    static String body(String text) {
        StringBuilder b = new StringBuilder();
        for (String para : (text == null ? "" : text.replace("\r", "")).split("\n\\s*\n")) {
            if (para.isBlank()) continue;
            b.append("<p>");
            String[] lines = para.strip().split("\n");
            for (int i = 0; i < lines.length; i++) {
                if (i > 0) b.append("<br>");
                Matcher m = URL.matcher(lines[i]);
                int at = 0;
                while (m.find()) {
                    b.append(esc(lines[i].substring(at, m.start())));
                    String u = m.group();
                    boolean ours = u.startsWith("https://routefly.kr");
                    b.append("<a href=\"").append(esc(u)).append("\"").append(ours ? "" : " target=\"_blank\" rel=\"noopener\"").append(">").append(esc(u)).append("</a>");
                    at = m.end();
                }
                b.append(esc(lines[i].substring(at)));
            }
            b.append("</p>");
        }
        return b.toString();
    }

    private static String str(JsonObject o, String k) {
        return o.has(k) && o.get(k).isJsonPrimitive() ? o.get(k).getAsString() : "";
    }

    private static String esc(String s) {
        return ShareServlet.esc(s);
    }
}
