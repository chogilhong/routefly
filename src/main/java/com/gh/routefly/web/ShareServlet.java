package com.gh.routefly.web;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.PrintWriter;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.Locale;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 공유 링크. {@code GET /s/<코스ID>} (산행 화면으로는 {@code /s/<코스ID>?to=hike})
 *
 * <p>카카오톡 · 문자 등에 붙이면 미리 보기 카드(코스 이름 · 거리 · 오르막)가 뜨도록 Open Graph 를 넣은 작은 페이지를
 * 돌려주고, 브라우저는 곧장 지도 화면(index.html#c=…)이나 산행 화면으로 넘어갑니다.
 */
@WebServlet(urlPatterns = {"/s/*"})
public class ShareServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private static final Logger log = LogManager.getLogger(ShareServlet.class);

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String path = req.getPathInfo();
        String id = path == null ? null : path.replaceFirst("^/", "");
        boolean hike = "hike".equals(req.getParameter("to"));
        if (!CourseQueries.validId(id)) {
            resp.sendRedirect(req.getContextPath() + "/");
            return;
        }
        String title = "routefly 코스", desc = "3D 지형 위에서 미리 날아 보고, 핸드폰으로 따라 걷는 코스";
        boolean failed = false, index = false;
        String ogPeak = null;   // 100대 명산 정상에 닿는 코스면 그 산(공유 그림)
        try (Connection c = Db.open()) {
            JsonArray rows = Json.rows(c, "SELECT name, kind, distance_m, ascent_m, ele_max_m, start_lat, start_lon, end_lat, end_lon FROM route_course WHERE course_id = ?", id);
            if (rows.size() > 0) {
                JsonObject r = rows.get(0).getAsJsonObject();
                // 검색에 내는 코스일 때만 소개 페이지(/c/)를 canonical 로(2026-11-03 홍TV님 점검: noindex 인 /c/ 를 가리켰음) - 사이트맵과 같은 규칙
                JsonObject pk = CoursePageServlet.peakOf(peaks(), r);
                index = CoursePageServlet.indexable(id, r.get("name").getAsString(), r.get("kind").getAsString(), pk, notes());
                if (pk != null) ogPeak = pk.has("id") && !pk.get("id").isJsonNull() ? pk.get("id").getAsString() : pk.get("name").getAsString();   // 그 산의 공유 그림(2026-11-12 점검)
                title = noteName(notes(), id, r.get("name").getAsString());   // 앱과 같은 이름(park-notes 로 바로잡은 탐방로 · 산마다 다른 지명)
                desc = describe(r.get("distance_m").getAsInt(), r.get("ascent_m").isJsonNull() ? null : r.get("ascent_m").getAsInt(),
                        r.get("ele_max_m").isJsonNull() ? null : r.get("ele_max_m").getAsDouble());
            }
        } catch (Exception e) {
            failed = true;
            log.warn("[SHARE] 조회 실패 id={} - {}", id, e.toString());   // 미리 보기만 못 할 뿐 넘어가기는 됩니다
        }
        String base = baseUrl(RouteflyConfig.get("site.baseUrl"), req.getScheme(), req.getServerName(), req.getServerPort(),
                req.getContextPath(), req.getHeader("X-Forwarded-Proto"));
        String target = base + (hike ? "/hike.html#c=" : "/index.html#c=") + id;   // 3D 공유 링크는 3D 화면으로 바로(첫 주소 "/" 는 2026-11-02 부터 산 모음 · #c= 면 index.html 로 넘기는 작은 화면 - 한 번 덜 넘기게)
        resp.setStatus(HttpServletResponse.SC_OK);
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.setHeader("Cache-Control", failed ? "no-store" : "public, max-age=300");   // DB 실패 때의 빈 미리 보기는 캐시하지 않음
        PrintWriter w = resp.getWriter();
        w.print(page(title, desc, base + "/s/" + id, index ? base + "/c/" + id : null, ogPeak != null ? base + "/og/m/" + MountainServlet.enc(ogPeak) + ".png" : base + "/img/og.jpg?v=3", target));   // canonical - 검색에는 코스 소개 페이지(2026-10-19)   // v=2: 새 로고(2026-10-14) - 카카오톡 등이 예전 그림을 담아 둔 것을 피함
    }

    /** 순수 함수 - "5.81km · 오르막 1,460m · 최고 1,700m · 3D 미리 보기". */
    static String describe(int distanceM, Integer ascentM, Double eleMaxM) {
        StringBuilder sb = new StringBuilder(String.format(Locale.ROOT, "%.2fkm", distanceM / 1000.0));
        if (ascentM != null) sb.append(String.format(Locale.KOREA, " · 오르막 %,dm", ascentM));
        if (eleMaxM != null) sb.append(String.format(Locale.KOREA, " · 최고 %,dm", Math.round(eleMaxM)));
        return sb.append(" · 3D 로 미리 날아 보고 핸드폰으로 따라 걷기").toString();
    }

    /** 순수 함수 - 미리 보기 카드 + 곧장 넘어가는 페이지. canonical - 검색 사이트가 이 주소 대신 볼 코스 소개 페이지(/c/), 검색에 안 내는 코스면 null(넣지 않음). */
    static String page(String title, String desc, String url, String canonical, String image, String target) {
        String t = esc(title), d = esc(desc), u = esc(url), i = esc(image), g = esc(target);
        return "<!DOCTYPE html><html lang=\"ko\"><head><meta charset=\"UTF-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
                + "<title>" + t + " - routefly</title>"
                + MountainServlet.icons("..")
                + "<meta name=\"description\" content=\"" + d + "\">" + (canonical == null ? "" : "<link rel=\"canonical\" href=\"" + esc(canonical) + "\">")
                + "<meta property=\"og:type\" content=\"website\"><meta property=\"og:site_name\" content=\"routefly\">"
                + "<meta property=\"og:title\" content=\"" + t + "\"><meta property=\"og:description\" content=\"" + d + "\">"
                + "<meta property=\"og:url\" content=\"" + u + "\"><meta property=\"og:image\" content=\"" + i + "\">"
                + "<meta property=\"og:image:width\" content=\"1200\"><meta property=\"og:image:height\" content=\"630\">"
                + "<meta name=\"twitter:card\" content=\"summary_large_image\">"
                + "<meta http-equiv=\"refresh\" content=\"0;url=" + g + "\">"
                + "</head><body style=\"background:#11161d;color:#eee;font-family:sans-serif\">"
                + "<p><a style=\"color:#38d9ea\" href=\"" + g + "\">" + t + " 열기</a></p>"
                + "</body></html>";   // 넘어가기는 meta refresh 로(2026-11-01 점검: 화면 안 스크립트는 CSP script-src 'self' 가 늘 막았음)
    }

    /**
     * 순수 함수 - 이 사이트 주소(공유 카드 · 넘어갈 주소). 설정 site.baseUrl 이 있으면 그것.
     * 없으면 요청의 Host 로 만들되 X-Forwarded-Host 는 믿지 않습니다(2026-10-09 보안 - 누가 꾸민 머리글로 만든 페이지가
     * Cloudflare 등에 5분 캐시돼 다른 사람이 엉뚱한 사이트로 넘어갈 수 있었음). 프로토콜은 http · https 만.
     */
    static String baseUrl(String configured, String scheme, String host, int port, String contextPath, String forwardedProto) {
        return baseUrl(configured, hosts(RouteflyConfig.get("site.hosts")), scheme, host, port, contextPath, forwardedProto);
    }

    /** site.hosts 가 비었을 때 받는 Host(점검 15차 B6) - 운영 이름 · PC 개발. 사설 IPv4(폰으로 PC 를 볼 때)는 따로 받음. */
    static final java.util.List<String> DEFAULT_HOSTS = java.util.List.of("routefly.kr", "www.routefly.kr", "localhost", "127.0.0.1");

    /** 순수 함수 - 설정 site.hosts("a.kr, b.kr") → 소문자 이름 목록, 비면 DEFAULT_HOSTS. */
    static java.util.List<String> hosts(String conf) {
        java.util.List<String> out = new java.util.ArrayList<>();
        if (conf != null) for (String h : conf.split("[,\\s]+")) if (h.matches("[A-Za-z0-9.\\-]+")) out.add(h.toLowerCase(java.util.Locale.ROOT));
        return out.isEmpty() ? DEFAULT_HOSTS : out;
    }

    /**
     * 순수 함수 - site.baseUrl 이 비었을 때 Host 를 받는 목록(allowed)과 견줌(점검 15차 B6, 2026-11-29: nginx 에 아무 Host 나 받는 기본 server 가 없으면
     * 꾸민 Host 로 만든 /s/ 의 넘어갈 주소 · og:url 이 남의 사이트를 가리켰고 5분 캐시됨). 목록에 없으면 목록 첫 이름으로. 사설 IPv4(10 · 172.16-31 · 192.168)는 받음(PC 개발).
     */
    static String baseUrl(String configured, java.util.List<String> allowed, String scheme, String host, int port, String contextPath, String forwardedProto) {
        if (configured != null && configured.matches("https?://[A-Za-z0-9.:\\-]+(/[\\w./-]*)?")) return configured.replaceAll("/+$", "");
        String proto = "https".equalsIgnoreCase(forwardedProto) ? "https" : "https".equalsIgnoreCase(scheme) ? "https" : "http";
        String h = host == null ? "localhost" : host.replaceAll("[^A-Za-z0-9.\\-]", "").toLowerCase(java.util.Locale.ROOT);
        if (!allowed.contains(h) && !h.matches("(10\\.\\d{1,3}|172\\.(1[6-9]|2\\d|3[01])|192\\.168)\\.\\d{1,3}\\.\\d{1,3}")) h = allowed.get(0);
        boolean defaultPort = port == 80 || port == 443 || "https".equals(proto) && !"https".equalsIgnoreCase(scheme);
        return proto + "://" + h + (defaultPort ? "" : ":" + port) + contextPath;
    }

    /** data/mountains100.json 의 peaks(CoursePageServlet.readPeaks) - 한 번 읽어 둠. */
    private volatile JsonArray peaks;

    private JsonArray peaks() {
        JsonArray p = peaks;
        if (p == null) peaks = p = CoursePageServlet.readPeaks(getServletContext());
        return p;
    }

    /** data/park-notes.json(웹 앱과 같은 파일) - 한 번 읽어 둠. 못 읽으면 빈 것. */
    private volatile JsonObject notes;

    private JsonObject notes() {
        JsonObject n = notes;
        if (n != null) return n;
        try (InputStream in = getServletContext().getResourceAsStream("/data/park-notes.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            n = e != null && e.isJsonObject() && e.getAsJsonObject().has("parks") ? e.getAsJsonObject().getAsJsonObject("parks") : new JsonObject();
        } catch (Exception e) {
            log.warn("[SHARE] park-notes 못 읽음 - {}", e.toString());
            n = new JsonObject();
        }
        notes = n;
        return n;
    }

    /**
     * 순수 함수 - 공유 카드 제목을 앱 화면과 같게(2026-10-13 PC: 미리보기는 "북한산 · 구기분소 → 대남문", 따라가기는 "헤원사삼거리 → 대남문").
     * course-kit.js 의 noteTrailName(trails - 코스 ID 그대로나 앞부분, " · " 가 있으면 이름 전체) 뒤 aliasName(names - 그 산의 지명)과 같은 규칙.
     */
    static String noteName(JsonObject parks, String id, String name) {
        String out = name;
        if (parks == null) return out;
        for (String park : parks.keySet()) {
            JsonElement pe = parks.get(park);
            JsonObject tr = pe.isJsonObject() && pe.getAsJsonObject().has("trails") && pe.getAsJsonObject().get("trails").isJsonObject()
                    ? pe.getAsJsonObject().getAsJsonObject("trails") : null;
            if (tr == null) continue;
            for (String k : tr.keySet()) {
                if (!id.equals(k) && !id.startsWith(k + "-")) continue;
                String v = tr.get(k).getAsString();
                int i = name.indexOf(" · ");
                out = v.contains(" · ") ? v : (i > 0 ? name.substring(0, i) : park) + " · " + v;
            }
        }
        int i = out.indexOf(" · ");
        String group = i > 0 ? out.substring(0, i) : null;
        JsonElement pe = group == null ? null : parks.get(group);
        JsonObject names = pe != null && pe.isJsonObject() && pe.getAsJsonObject().has("names") && pe.getAsJsonObject().get("names").isJsonObject()
                ? pe.getAsJsonObject().getAsJsonObject("names") : null;
        if (names == null) return out;
        String[] parts = out.substring(i + 3).split(" → ", -1);
        for (int k = 0; k < parts.length; k++) {
            String key = parts[k].trim();
            if (names.has(key)) parts[k] = names.get(key).getAsString();
        }
        return group + " · " + String.join(" → ", parts);
    }

    static String esc(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;");
    }
}
