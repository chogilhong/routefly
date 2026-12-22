package com.gh.routefly.web;

import java.io.IOException;
import java.io.InputStream;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import com.gh.routefly.tidefly.Astro;
import com.gh.routefly.tidefly.TideflyServlet;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 🎣 출조 포인트마다 서버가 그리는 페이지(점검 15차 E1, 2026-11-29) - /tide/ (지역별 목록) · /tide/&lt;포인트 이름&gt;.
 * "○○항 물때표" 는 검색이 많은 말인데 tidefly.html 한 쪽뿐이라 거의 잡히지 않았음 - 포인트 384곳(data/tidefly-points.json)마다 한 쪽, 사이트맵에도.
 *
 * <ul>
 *   <li>보이는 것은 이미 확인한 자료만(docs/tidefly/README.md "받은 응답 확인 전 화면 없음"): 포인트 이름 · 종류 · 가까운 조석 예보지점(points.json),
 *       오늘부터 7일 음력 · 물때 이름 · 일출 · 일몰(계산 - tidefly Astro, AstroTest 가 astral · 천문연구원 음양력과 맞춤).</li>
 *   <li>만조 · 간조 시각 · 바다 예측 · 특보 ○ △ ✕ 는 바깥 자료라 이 쪽에서 묻지 않고 tidefly.html?q=&lt;이름&gt; 으로(그 카드를 펴서 엶) - 검색 로봇이 384쪽을 돌아도 공공 API 를 부르지 않음.</li>
 *   <li>PC 양옆 광고(출조 화면과 같은 규칙 - Ads.rails), 만든 HTML 은 MountainServlet.cached 로 10분 · ETag.</li>
 * </ul>
 */
@WebServlet(urlPatterns = {"/tide/*", "/tide"})
public class TidePointServlet extends HttpServlet {

    /** 출조 포인트 페이지를 검색에 내는가 - 계산값(음력 · 물때 · 일출몰)만이라 2026-12-22 홍TV님 "1,2 둘 다 진행하자" - 애드센스 세 번째 "가치가 별로 없는 콘텐츠"(빈약한 콘텐츠 - 사이트맵 1만 1천여 줄이 자동 생성 페이지) 뒤로 noindex · 사이트맵에서 뺌 · 광고 없음. 다시 내려면 true. */
    static final boolean SEARCH = false;

    private static final long serialVersionUID = 1L;
    static final String REL = MountainServlet.REL;
    /** 물때 칸 날 수(오늘 포함). */
    static final int DAYS = 7;

    private volatile JsonArray points;
    private volatile JsonObject regs;

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String path = req.getPathInfo();
        if (path == null) { resp.sendRedirect(req.getContextPath() + "/tide/"); return; }
        String name = MountainServlet.decode(path.replaceFirst("^/", ""));
        if (name == null) { resp.sendError(HttpServletResponse.SC_NOT_FOUND); return; }
        String n = name.trim();
        String base = ShareServlet.baseUrl(RouteflyConfig.get("site.baseUrl"), req.getScheme(), req.getServerName(), req.getServerPort(),
                req.getContextPath(), req.getHeader("X-Forwarded-Proto"));
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        JsonArray all = points();
        LocalDate today = LocalDate.now(WeatherServlet.KST);
        if (n.isEmpty()) {
            MountainServlet.sendHtml(req, resp, MountainServlet.cached("tide-idx|" + base, () -> indexPage(all, regs(), base)));
            return;
        }
        JsonObject p = find(all, n);
        if (p == null) {
            resp.setStatus(HttpServletResponse.SC_NOT_FOUND);
            resp.getWriter().print(notFoundPage(n, base));
            return;
        }
        MountainServlet.sendHtml(req, resp, MountainServlet.cached("tide|" + n + "|" + today + "|" + base, () -> page(p, TideflyServlet.regIds(regs(), n), today, base)));
    }

    /** 순수 함수 - 이름이 같은 포인트(없으면 null). */
    static JsonObject find(JsonArray points, String name) {
        if (points == null || name == null) return null;
        for (JsonElement e : points) {
            JsonObject o = e.getAsJsonObject();
            if (o.has("name") && name.equals(o.get("name").getAsString())) return o;
        }
        return null;
    }

    /** 순수 함수 - 포인트 종류 글(points.json 의 port · local · boat). */
    static String kind(JsonObject p) {
        if (bool(p, "boat")) return "선상";
        if (bool(p, "port")) return bool(p, "local") ? "항구 · 방파제(지방어항)" : "항구 · 방파제(국가어항)";
        return "바다낚시 포인트(국립해양조사원 바다낚시지수)";
    }

    /** 순수 함수 - /tide/&lt;이름&gt; 상대 주소(한 단 아래에서). */
    static String href(String name) {
        return REL + "/tide/" + enc(name);
    }

    /** 순수 함수 - 포인트 한 쪽. regIds - 특보구역 짝(서해 물때 셈 · 지역 이름), 없으면 null. */
    static String page(JsonObject p, List<String> regIds, LocalDate today, String base) {
        String name = p.get("name").getAsString(), area = TideflyServlet.area(regIds);
        boolean west = TideflyServlet.west(regIds);
        double lat = p.get("lat").getAsDouble(), lon = p.get("lon").getAsDouble();
        String url = base + "/tide/" + enc(name);
        String title = name + " 물때표 · 바다낚시 물때 · 일출 일몰";
        String desc = name + "(" + area + " · " + kind(p) + ") 오늘부터 " + DAYS + "일 물때 이름 · 음력 · 일출 · 일몰. 만조 · 간조 · 파고 · 바람 · 특보는 tidefly 에서.";
        StringBuilder b = new StringBuilder(MountainServlet.head(title, desc, url, base, null, null, SEARCH));
        b.append(MountainServlet.breadcrumb(new String[][] {{"출조 포인트", base + "/tide/"}, {name, url}}));
        b.append(MountainServlet.topBar("🎣 " + esc(name) + " 물때", null)).append("<main>");   // 위 줄(2026-12-06 - "‹ 출조 포인트" 는 뺌, 목록은 맨 아래 자료 줄의 글 링크)
        b.append("<h1>").append(esc(name)).append(" 물때</h1>");
        b.append("<p class=\"lead\">").append(esc(area)).append(" · ").append(esc(kind(p)));
        if (p.has("tideName") && p.has("tideKm"))
            b.append(" · 물때는 가까운 조석 예보지점 ").append(esc(p.get("tideName").getAsString())).append(String.format(Locale.ROOT, "(약 %.0fkm)", p.get("tideKm").getAsDouble()));
        b.append("</p>");
        b.append("<p class=\"jump\"><a href=\"").append(REL).append("/tidefly.html?lang=ko&amp;q=").append(enc(name))
                .append("\">🎣 tidefly 에서 만조 · 간조 · 파고 · 바람 · 특보 보기 ›</a></p>");
        b.append("<section><h2>").append(DAYS).append("일 물때 · 일출 · 일몰</h2><div class=\"stWrap\"><table class=\"stT\"><thead><tr><th>날짜</th><th>음력</th><th>물때</th><th>일출</th><th>일몰</th></tr></thead><tbody>");
        for (int i = 0; i < DAYS; i++) {
            LocalDate d = today.plusDays(i);
            int[] sun = Astro.sun(lat, lon, d);
            int ld = Astro.lunarDay(d);
            String mul = Astro.mulddae(ld, west);
            b.append("<tr><td>").append(d.getMonthValue()).append("/").append(d.getDayOfMonth()).append("(").append(d.getDayOfWeek().getDisplayName(TextStyle.SHORT, Locale.KOREAN)).append(")")
                    .append(i == 0 ? " 오늘" : "").append("</td><td>").append(ld).append("일</td><td>").append(esc(mul)).append(Astro.sari(ld) ? " · 사리" : "")
                    .append("</td><td>").append(Astro.hm(sun[0])).append("</td><td>").append(Astro.hm(sun[1])).append("</td></tr>");
        }
        b.append("</tbody></table></div>");
        b.append("<p class=\"dim\">음력 · 물때 이름 · 일출 · 일몰은 계산한 값입니다(").append(west ? "서해 1 ~ 13물 · 조금 · 무시" : "남해 · 동해 · 제주 15간법")
                .append(", 일출 · 일몰은 이 포인트 자리 · 1 ~ 2분 차이). 사리 무렵은 물이 가장 많이 들고 빠져 갯바위 · 방파제 고립을 조심하세요. ")
                .append("만조 · 간조 시각과 바다 예측 · 기상특보 판단은 tidefly 에서 받은 자료로 봅니다.</p></section>");
        b.append("<p class=\"dim\">자료: ").append(bool(p, "port") ? "해양수산부 어항정보" : "국립해양조사원 바다낚시지수 포인트").append(" (공공데이터포털). ")
                .append("낚시 금지 · 출입통제 구역은 현지 공고를 꼭 확인하세요. <a href=\"").append(REL).append("/tide/\">다른 출조 포인트 ›</a></p>");   // 위 "‹ 출조 포인트" 를 빼며 목록으로 가는 글 링크(검색 로봇도 따라감, 2026-12-06)
        if (SEARCH) b.append(Ads.rails());   // PC 넓은 화면 양옆 광고(검색에 낼 때만 - noindex 계산값 페이지에 광고를 붙이지 않음) - 출조 화면과 같은 규칙(폰 · 앱은 없음)
        b.append(MountainServlet.foot(null, false));
        return b.toString();
    }

    /** 순수 함수 - /tide/ 지역별 포인트 목록(검색 로봇이 384쪽을 찾게). */
    static String indexPage(JsonArray points, JsonObject regs, String base) {
        Map<String, List<String>> byArea = new LinkedHashMap<>();
        for (String a : new String[] {"서해", "남해", "제주", "동해", "그 밖"}) byArea.put(a, new ArrayList<>());
        for (JsonElement e : points) {
            String n = e.getAsJsonObject().get("name").getAsString();
            byArea.computeIfAbsent(TideflyServlet.area(TideflyServlet.regIds(regs, n)), k -> new ArrayList<>()).add(n);
        }
        StringBuilder b = new StringBuilder(MountainServlet.head("바다낚시 출조 포인트 물때표 " + points.size() + "곳", "서해 · 남해 · 제주 · 동해 바다낚시 포인트 · 항구 " + points.size()
                + "곳의 물때 이름 · 일출 · 일몰. 만조 · 간조 · 파고 · 바람 · 특보는 tidefly 에서.", base + "/tide/", base, null, null, SEARCH));
        b.append(MountainServlet.topBar("🎣 출조 포인트", null)).append("<main><h1>출조 포인트 물때</h1>");   // 위 줄(2026-12-06)
        for (Map.Entry<String, List<String>> a : byArea.entrySet()) {
            if (a.getValue().isEmpty()) continue;
            b.append("<section><h2>").append(esc(a.getKey())).append(" <small>").append(a.getValue().size()).append("곳</small></h2><ul class=\"ms\">");
            for (String n : a.getValue()) b.append("<li><a href=\"").append(href(n)).append("\">").append(esc(n)).append("</a></li>");
            b.append("</ul></section>");
        }
        if (SEARCH) b.append(Ads.rails());
        b.append(MountainServlet.foot(null, false));
        return b.toString();
    }

    static String notFoundPage(String name, String base) {
        return MountainServlet.head("포인트를 찾지 못했습니다", "routefly 출조 포인트", base + "/tide/", base, null, null, false)
                + "<main><h1>" + esc(name) + "</h1><p>출조 포인트 목록에 없는 이름입니다. <a href=\"" + REL + "/tide/\">포인트 목록</a> · <a href=\""
                + REL + "/tidefly.html?lang=ko&amp;q=" + enc(name) + "\">tidefly 에서 찾기</a></p>" + MountainServlet.foot(null, false);
    }

    /** 사이트맵에 넣을 포인트 이름들(SitemapServlet). */
    static List<String> names(jakarta.servlet.ServletContext ctx) {
        List<String> out = new ArrayList<>();
        for (JsonElement e : read(ctx, "/data/tidefly-points.json", new JsonArray()).getAsJsonArray()) out.add(e.getAsJsonObject().get("name").getAsString());
        return out;
    }

    private JsonArray points() {
        JsonArray p = points;
        if (p == null) points = p = read(getServletContext(), "/data/tidefly-points.json", new JsonArray()).getAsJsonArray();
        return p;
    }

    private JsonObject regs() {
        JsonObject r = regs;
        if (r == null) regs = r = read(getServletContext(), "/data/tidefly-point-wrn.json", new JsonObject()).getAsJsonObject();
        return r;
    }

    private static JsonElement read(jakarta.servlet.ServletContext ctx, String path, JsonElement empty) {
        try (InputStream in = ctx.getResourceAsStream(path)) {
            JsonElement e = in == null ? null : JsonParser.parseString(new String(in.readAllBytes(), StandardCharsets.UTF_8));
            return e != null && (empty.isJsonArray() ? e.isJsonArray() : e.isJsonObject()) ? e : empty;
        } catch (Exception e) {
            return empty;
        }
    }

    private static boolean bool(JsonObject o, String k) {
        return o.has(k) && o.get(k).isJsonPrimitive() && o.get(k).getAsBoolean();
    }

    static String enc(String s) {
        return URLEncoder.encode(s, StandardCharsets.UTF_8).replace("+", "%20");
    }

    private static String esc(String s) {
        return ShareServlet.esc(s);
    }
}
