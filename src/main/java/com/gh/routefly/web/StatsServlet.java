package com.gh.routefly.web;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import com.google.gson.JsonObject;

/**
 * 운영 통계 보기 - 설정 {@code stats.key}(12자 이상)와 같을 때만, 아니면 404. 2026-10-15 홍TV님.
 * 맞으면 보기 쿠키(30일)를 줌 - 그 뒤 30일은 {@code /stats} 만 열어도 됨.
 * 점검 15차 B5(2026-11-29): 열쇠는 {@code /stats?login=1} 의 칸(앱은 안내 화면 제목 7번 - js/about.js)에 넣어 POST 로 한 번 보냄(주소 · 접속 기록 · 방문 기록에 열쇠가 남지 않음).
 * 주소의 ?key=(GET)는 2026-12-06 부터 받지 않음(홍TV님 "그렇게 해" - 앱 열쇠 칸도 POST 로 바꾼 뒤, 점검 17차 S5).
 * 최근 30일 날마다 방문자 · 화면 수 · 로봇, 30일 인기 산 페이지 20곳, 화면별 수. 검색 엔진에 안 나오게(noindex).
 */
@WebServlet(urlPatterns = {"/stats"})
public class StatsServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    /** 운영자 기기 쿠키 이름 - 있으면 방문 수에 안 셈. */
    static final String OWNER_COOKIE = "rf-owner";
    /** 운영자 기기 쿠키 기간(초) - 90일(점검 19차 S6, 전에는 2년). */
    static final int OWNER_MAX_AGE = 90 * 24 * 3600;
    /** 보기 쿠키 - ?key= 로 한 번 들어오면 이것으로 바꾸고 주소에서 열쇠를 뺌(2026-10-21 점검: 방문 기록 · 화면 공유에 열쇠가 남았음). 30일. */
    static final String SEE_COOKIE = "rf-stats";

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        // 열쇠 넣는 칸(15차 B5) - 쿠키가 없을 때 /stats?login=1 로 열어 POST 로 한 번만 보냄. 칸만 있어 열쇠 없이는 아무것도 안 보임
        // 2026-12-06 홍TV님 "앱에서 통계나 목소리 만들기를 누르면 늘 없는 화면" - 앱(웹뷰)은 브라우저와 쿠키가 따로라 보기 쿠키가 없거나 30일이 지나면 404 였음.
        // 공통 메뉴 운영자 묶음은 ?login=1(목소리는 &to=voice)로 옴: 보기 쿠키가 맞으면 바로 그 화면, 아니면 열쇠 칸(맞는 열쇠를 넣으면 그 화면으로)
        if (req.getParameter("login") != null) {
            String want = RouteflyConfig.get("stats.key");
            boolean seen = want != null && allowed(seeToken(want), cookie(req, SEE_COOKIE));
            if (!seen) { loginPage(resp, voiceWanted(req)); return; }
            if (voiceWanted(req)) { goVoice(resp); return; }
        }
        show(req, resp);
    }

    /** 열쇠 칸에서 보낸 것(application/x-www-form-urlencoded 의 key) - 쿠키를 주고 통계를 보임(to=voice 면 목소리 만들기로). */
    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        show(req, resp);
    }

    /** 순수 함수 - 목소리 만들기로 가려고 온 것인가(to=voice - 공통 메뉴 운영자 묶음 "🎙 목소리 만들기"). */
    static boolean voiceWanted(HttpServletRequest req) {
        return "voice".equals(req.getParameter("to"));
    }

    /** 순수 함수 - 목소리 만들기로 넘기는 작은 화면. 302 는 앱(Capacitor)이 바깥 크롬으로 넘겨(2026-10-21 PC) meta refresh 로 - 앱 안에 머묾. */
    static String goVoiceHtml() {
        return "<!DOCTYPE html><html lang=\"ko\"><head><meta charset=\"UTF-8\"><meta name=\"robots\" content=\"noindex\"><meta http-equiv=\"refresh\" content=\"0;url=check/voice\">"
                + "<title>routefly 목소리 만들기</title></head><body><p><a href=\"check/voice\">목소리 만들기로 ›</a></p></body></html>";
    }

    private static void goVoice(HttpServletResponse resp) throws IOException {
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.setHeader("Cache-Control", "no-store");
        resp.setHeader("X-Robots-Tag", "noindex");
        resp.getWriter().print(goVoiceHtml());
    }

    /** 순수 함수 - 열쇠 넣는 칸(같은 주소로 POST, 자동 완성 끔). */
    static String loginHtml() {
        return loginHtml(false);
    }

    /** voice - 열쇠를 넣은 뒤 목소리 만들기로(숨은 칸 to=voice). */
    static String loginHtml(boolean voice) {
        return "<!DOCTYPE html><html lang=\"ko\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">"
                + "<meta name=\"robots\" content=\"noindex\"><title>routefly 통계</title><link rel=\"stylesheet\" href=\"" + AssetVersion.of("css/mountain.css") + "\"><link rel=\"stylesheet\" href=\"" + AssetVersion.of("css/nav.css") + "\"></head>"
                + "<body><main><h1>통계</h1><form method=\"post\" action=\"stats\"><p><label>열쇠 <input type=\"password\" name=\"key\" autocomplete=\"off\" required></label></p>"
                + "" + (voice ? "<input type=\"hidden\" name=\"to\" value=\"voice\">" : "") + "<p><button type=\"submit\">열기</button></p></form></main><script src=\"" + AssetVersion.of("js/nav.js") + "\"></script></body></html>";
    }

    private static void loginPage(HttpServletResponse resp, boolean voice) throws IOException {
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.setHeader("Cache-Control", "no-store");
        resp.setHeader("X-Robots-Tag", "noindex");
        resp.setHeader("Referrer-Policy", "no-referrer");
        resp.getWriter().print(loginHtml(voice));
    }

    private void show(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if (!seeOk(req, resp)) return;
        String want = RouteflyConfig.get("stats.key");
        String secure = req.isSecure() || "https".equalsIgnoreCase(req.getHeader("X-Forwarded-Proto")) ? "; Secure" : "";
        // 열쇠를 쿠키로 바꿈. 화면은 바로 주고 주소에서 열쇠는 js/stats.js 가 뺌 - 302 로 다시 보내면 앱(Capacitor)이 그 주소를 바깥 크롬으로 넘겨 404 였음(2026-10-21 PC)
        // 높이 점검(/check/heights)도 같은 쿠키로 열리게 그 길에도 하나 더(2026-11-02 홍TV님 점검: 그곳은 ?key= 만 받아 주소에 열쇠가 남았음)
        if (allowed(want, postedKey(req))) {
            for (String path : new String[] {"/stats", "/check"})
                resp.addHeader("Set-Cookie", SEE_COOKIE + "=" + seeToken(want) + "; Max-Age=" + (30 * 24 * 3600) + "; Path=" + req.getContextPath() + path + "; HttpOnly; SameSite=Strict" + secure);
            resp.setHeader("Referrer-Policy", "no-referrer");
        }
        // 운영자 기기 표시(2026-10-20 홍TV님 "우리가 접속한 것도 잡히지?") - 이 기기의 방문은 그 뒤로 세지 않음(StatsFilter).
        // 2년 → 90일(점검 19차 S6 - 코스 올리기 · 받은 코스 보기도 이 쿠키라, 잃어버린 기기가 오래 열려 있었음). /stats 를 열 때마다 새로 90일
        resp.addHeader("Set-Cookie", OWNER_COOKIE + "=" + ownerToken(want) + "; Max-Age=" + OWNER_MAX_AGE + "; Path=" + (req.getContextPath().isEmpty() ? "/" : req.getContextPath())
                + "; HttpOnly; SameSite=Lax" + secure);
        if (voiceWanted(req)) { goVoice(resp); return; }   // 열쇠 칸에서 목소리 만들기로 온 것 - 쿠키는 위에서 줌
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.setHeader("Cache-Control", "no-store");
        resp.setHeader("X-Robots-Tag", "noindex");
        Map<String, JsonObject> days = Stats.days();
        // 이름은 두 순위(화면 수 · 사람 확인) 코스 모두(2026-11-30 홍TV님 "코스가 대부분 코드네" - 사람 확인 순위의 코스는 이름을 안 읽어 번호만 보였음)
        java.util.Set<String> ids = new java.util.LinkedHashSet<>(topCourses(days, 30, 20, "courses"));
        ids.addAll(topCourses(days, 30, 20, "jsCourses"));
        resp.getWriter().print(page(days, 30, courseNames(new ArrayList<>(ids))));
    }

    /** 순수 함수 - 열쇠 칸에서 POST 로 보낸 열쇠만(주소의 ?key= 는 접속 기록 · 방문 기록에 남아 받지 않음, 점검 17차 S5). */
    static String postedKey(HttpServletRequest req) {
        return "POST".equalsIgnoreCase(req.getMethod()) ? req.getParameter("key") : null;
    }

    /** 틀린 열쇠 · 쿠키: IP 마다 10분에 20번, 넘으면 429(2026-11-02 홍TV님 점검 - 산악회 방 코드의 PartyServlet.MISSES 처럼 하나씩 쳐 보기 막기). */
    static final PartyServlet.Quota KEY_MISSES = new PartyServlet.Quota(20, 600_000L);

    /**
     * /stats · /check/heights 함께 - POST 로 보낸 열쇠 또는 보기 쿠키(rf-stats)가 맞으면 true. 아니면 404(열쇠를 넣었는데 틀렸으면 셈), 너무 많이 틀렸으면 429 를 쓰고 false.
     * 2026-11-02 홍TV님 점검: 열쇠를 바꾼 뒤 남은 옛 쿠키는 틀린 것으로 세지 않고 지움(Max-Age=0) - 옛 쿠키만으로 운영자 자신이 429 에 걸렸음.
     * 맞는 보기 쿠키(열쇠의 SHA-256 - 쳐 볼 수 없음)는 429 보다 먼저 봄. 열쇠는 429 뒤에(막힌 동안 맞았는지 알려 주면 하나씩 쳐 보기를 못 막음).
     */
    static boolean seeOk(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String ip = PartyServlet.missKey(RateLimiter.group(SecurityFilter.clientIp(req.getRemoteAddr(), req.getHeader("CF-Connecting-IP"), req.getHeader("X-Forwarded-For"))));
        long now = System.currentTimeMillis();
        String want = RouteflyConfig.get("stats.key"), key = postedKey(req), see = cookie(req, SEE_COOKIE);
        if (allowed(want == null ? null : seeToken(want), see)) return true;
        // 열쇠를 넣었으면 먼저 한 번 셈(자리 잡기) - 맞으면 돌려줌(2026-11-22 점검: over 로 본 뒤 take 하면 한꺼번에 보낸 요청이 모두 지나갔음)
        boolean counted = key != null && KEY_MISSES.take(ip, now);
        if (key != null ? !counted : KEY_MISSES.over(ip, now)) { resp.sendError(429); return false; }
        if (allowed(want, key)) { if (counted) KEY_MISSES.give(ip, now); return true; }
        if (see != null) {
            String secure = req.isSecure() || "https".equalsIgnoreCase(req.getHeader("X-Forwarded-Proto")) ? "; Secure" : "";
            for (String path : new String[] {"/stats", "/check"})
                resp.addHeader("Set-Cookie", SEE_COOKIE + "=; Max-Age=0; Path=" + req.getContextPath() + path + "; HttpOnly; SameSite=Strict" + secure);
        }
        resp.sendError(HttpServletResponse.SC_NOT_FOUND);
        return false;
    }

    /** 인기 코스 이름(DB) - 못 읽으면 빈 표(번호만 보임). */
    private static Map<String, String> courseNames(List<String> ids) {
        Map<String, String> out = new HashMap<>();
        if (ids.isEmpty()) return out;
        try (java.sql.Connection c = Db.open()) {
            String marks = String.join(",", java.util.Collections.nCopies(ids.size(), "?"));
            for (var e : Json.rows(c, "SELECT course_id, name FROM route_course WHERE course_id IN (" + marks + ")", ids.toArray())) {
                JsonObject o = e.getAsJsonObject();
                out.put(o.get("course_id").getAsString(), o.get("name").getAsString());
            }
        } catch (Exception e) {
            // DB 가 없거나 막힘 - 번호만
        }
        return out;
    }

    /** 순수 함수 - 최근 n 일 코스 소개 페이지 많이 본 코스 번호 위에서 k 개. field - "courses"(화면 수) · "jsCourses"(사람 확인). */
    static List<String> topCourses(Map<String, JsonObject> days, int n, int k, String field) {
        Map<String, Integer> m = new HashMap<>();
        List<String> keys = new ArrayList<>(days.keySet());
        for (String d : keys.subList(Math.max(0, keys.size() - n), keys.size())) {
            JsonObject o = days.get(d);
            if (o.has(field)) for (var e : o.getAsJsonObject(field).entrySet()) m.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
        }
        List<String> out = new ArrayList<>();
        m.entrySet().stream().sorted((x, y) -> y.getValue() - x.getValue()).limit(k).forEach(e -> out.add(e.getKey()));
        return out;
    }

    /** 순수 함수 - 보기 쿠키 값(열쇠 자체가 아니라 열쇠의 SHA-256 - 쿠키가 새어도 열쇠는 안 나옴). 열쇠를 바꾸면 옛 쿠키는 안 맞음. */
    static String seeToken(String key) {
        return hash("rf-stats:", key);
    }

    /**
     * 순수 함수 - 운영자 기기 쿠키 값(2026-10-21: 예전엔 "1" 이라 누구나 흉내 낼 수 있었음). 통계에서 빼는 데는 아무 값이나 받지만(빼 봐야 제 방문만 빠짐),
     * 산악회 방 하루 만들기 제한을 넘기는 데는 이 값이 맞아야 함(PartyServlet - 시험 많은 날).
     */
    static String ownerToken(String key) {
        return ownerToken(key, RouteflyConfig.get("stats.ownerSalt"));
    }

    /**
     * 순수 함수 - salt(설정 stats.ownerSalt, 비워도 됨)를 섞은 운영자 기기 쿠키 값(2026-11-02 홍TV님 점검: 열쇠만으로 정해진 값이라 한 번 새면 열쇠를 바꾸기 전까지 그대로였음).
     * salt 를 바꾸면 모든 운영자 기기 쿠키가 안 맞게 됨(= 운영자 기기 모두 로그아웃, /stats 를 다시 열면 새 값). 비우면 예전 값 그대로.
     */
    static String ownerToken(String key, String salt) {
        return hash("rf-owner:", salt == null || salt.isBlank() ? key : key + "\n" + salt.trim());
    }

    private static String hash(String prefix, String key) {
        try {
            byte[] h = MessageDigest.getInstance("SHA-256").digest((prefix + key).getBytes(StandardCharsets.UTF_8));
            StringBuilder b = new StringBuilder();
            for (byte x : h) b.append(String.format("%02x", x));
            return b.toString();
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String cookie(HttpServletRequest req, String name) {
        if (req.getCookies() == null) return null;
        for (jakarta.servlet.http.Cookie c : req.getCookies()) if (name.equals(c.getName())) return c.getValue();
        return null;
    }

    /** 순수 함수 - 열쇠가 설정돼 있고(12자 이상) 같을 때만(시간이 같은 견줌). */
    static boolean allowed(String want, String got) {
        if (want == null || want.length() < 12 || got == null) return false;
        return MessageDigest.isEqual(want.getBytes(StandardCharsets.UTF_8), got.getBytes(StandardCharsets.UTF_8));
    }

    /** 순수 함수 - 보기 화면(최근 n 일). */
    static String page(Map<String, JsonObject> days, int n, Map<String, String> courseNames) {
        List<String> keys = new ArrayList<>(days.keySet());
        List<String> last = keys.subList(Math.max(0, keys.size() - n), keys.size());
        Map<String, Integer> uses = new java.util.LinkedHashMap<>(), adClicks = new HashMap<>(), mountains = new HashMap<>(), enMountains = new HashMap<>(), courses = new HashMap<>(), pages = new HashMap<>(), refs = new HashMap<>(), devs = new HashMap<>(), bots = new HashMap<>(), engines = new HashMap<>();
        // 사람 확인 순위(2026-11-26 홍TV님) - 화면 js 가 돈 사람만, 한 사람 · 한 화면 하루 한 번(Stats.jsPage)
        Map<String, Integer> jsMountains = new HashMap<>(), jsEn = new HashMap<>(), jsCourses = new HashMap<>(), jsPages = new HashMap<>();
        Map<String, Integer> mcp = new HashMap<>(), mcpMountains = new HashMap<>();   // AI 창구 질문(2026-12-14 홍TV님 "진행해", Stats.mcp)
        int mcpMiss = 0;
        StringBuilder rows = new StringBuilder();
        int tu = 0, tp = 0, tb = 0;
        for (int i = last.size() - 1; i >= 0; i--) {
            JsonObject d = days.get(last.get(i));
            int views = 0;
            for (Map.Entry<String, com.google.gson.JsonElement> e : d.getAsJsonObject("pages").entrySet()) {
                int v = e.getValue().getAsInt();
                views += v;
                String k = e.getKey();
                if (k.startsWith("/m/") && k.length() > 3) mountains.merge(k.substring(3), v, Integer::sum);
                else if (k.startsWith("/en/m/") && k.length() > 6) enMountains.merge(k.substring(6), v, Integer::sum);   // 영어 산 페이지는 따로 표(2026-10-21)
                else pages.merge(k, v, Integer::sum);
            }
            if (d.has("jsPages")) for (var e : d.getAsJsonObject("jsPages").entrySet()) {
                String k = e.getKey();
                int v = e.getValue().getAsInt();
                if (k.startsWith("/m/") && k.length() > 3) jsMountains.merge(k.substring(3), v, Integer::sum);
                else if (k.startsWith("/en/m/") && k.length() > 6) jsEn.merge(k.substring(6), v, Integer::sum);
                else jsPages.merge(pageName(k).isEmpty() ? k : pageName(k), v, Integer::sum);   // 이름을 모르는 화면은 주소로(2026-11-30 홍TV님 "탐방 안내도 밑 빈 칸" - 이름 없이 빈 줄이었음)
            }
            if (d.has("jsCourses")) for (var e : d.getAsJsonObject("jsCourses").entrySet()) jsCourses.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            if (d.has("refs")) for (Map.Entry<String, com.google.gson.JsonElement> e : d.getAsJsonObject("refs").entrySet()) refs.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            int u = d.get("uniq").getAsInt(), b = d.get("bots").getAsInt();
            tu += u; tp += views; tb += b;
            if (d.has("mcp")) for (var e : d.getAsJsonObject("mcp").entrySet()) mcp.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            if (d.has("mcpMountains")) for (var e : d.getAsJsonObject("mcpMountains").entrySet()) mcpMountains.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            if (d.has("mcpMiss")) mcpMiss += d.get("mcpMiss").getAsInt();
            if (d.has("uses")) for (var e : d.getAsJsonObject("uses").entrySet()) uses.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);   // 기능 쓰임(2027-01-02)
            if (d.has("adClicks")) for (var e : d.getAsJsonObject("adClicks").entrySet()) adClicks.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);   // 광고 카드 누름(2026-11-24)
            if (d.has("courses")) for (var e : d.getAsJsonObject("courses").entrySet()) courses.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            if (d.has("botKinds")) for (var e : d.getAsJsonObject("botKinds").entrySet()) bots.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            if (d.has("engines")) for (var e : d.getAsJsonObject("engines").entrySet()) engines.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            if (d.has("devUniq")) for (var e : d.getAsJsonObject("devUniq").entrySet()) devs.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            Integer hu = humans(d);   // 사람 확인 - 방문자 바로 옆(2026-11-21 홍TV님 "방문자 옆에 사람 확인 넣어줘")
            // 다시 켠 날은 ↻(15차 A6 - 방문자 · 사람 확인이 부풀 수 있음)
            rows.append("<tr><td>").append(last.get(i)).append(d.has("restarts") ? " <span title=\"이 날 서버를 다시 켬 - 방문자 · 사람 확인이 부풀 수 있음\">↻</span>" : "").append("</td><td class=\"num\">").append(n(u)).append("</td><td class=\"num\">").append(hu == null ? "-" : n(hu))
                    .append("</td><td class=\"num\">").append(dev(d, "모바일")).append("</td><td class=\"num\">").append(dev(d, "PC"))
                    .append("</td><td class=\"num\">").append(d.has("jsApp") ? n(d.get("jsApp").getAsInt()) : "-")   // 앱으로 들어온 사람(사람 확인 중, 2026-11-11 부터)
                    .append("</td><td class=\"num\">").append(n(views)).append("</td><td class=\"num\">").append(n(b)).append("</td></tr>");
        }
        StringBuilder out = new StringBuilder("<!DOCTYPE html><html lang=\"ko\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">"
                + "<meta name=\"robots\" content=\"noindex\"><title>routefly 통계</title>" + MountainServlet.icons(".") + "<link rel=\"stylesheet\" href=\"" + AssetVersion.of("css/mountain.css") + "\"><link rel=\"stylesheet\" href=\"" + AssetVersion.of("css/nav.css") + "\">"
                // 통계 화면만 글씨 · 간격을 작게(2026-10-21 홍TV님 "전체적으로 폰트가 너무 커") - 산 페이지(mountain.css)는 그대로
                + "<style>main{font-size:13px;line-height:1.5}h1{font-size:19px;margin:0 0 4px}h2{font-size:14.5px;margin:0 0 6px}.lead{font-size:12.5px;margin:0 0 10px}"
                + "section{padding:10px 12px;margin-bottom:10px}.st{font-size:12.5px}.st th,.st td{padding:3px 6px}.st th{font-weight:normal;color:var(--dim)}"
                + ".st td.num,.st th.num{text-align:right;white-space:nowrap}.st td.kd{white-space:nowrap;font-weight:bold;font-size:14px}"   // 숫자 오른쪽 · 종류 칸 한 줄(2026-10-21 홍TV님)
                + "details summary{font-size:14px!important}.st a{text-decoration:none}.st a:hover{text-decoration:underline}"
                // 칸마다 접고 펴기(2026-10-21 홍TV님) - 제목 줄을 누름, ▾ · ▸
                + "details.fold>summary{list-style:none;cursor:pointer}details.fold>summary::-webkit-details-marker{display:none}"
                + "details.fold>summary h2{display:inline;margin:0}details.fold>summary::before{content:'▶';display:inline-block;width:16px;color:var(--sky);font-size:11px}details.fold[open]>summary::before{content:'▼'}"
                + ".pgc td{vertical-align:middle}.pgc td.bar{width:28%;min-width:60px}.pgc td.bar i{display:block;height:10px;border-radius:5px;background:#38d9ea;opacity:.75}.pgc .spk{display:block}"
                + "details.fold[open]>summary{margin-bottom:6px}.statLogo{display:flex;align-items:center;gap:10px;margin:0 0 4px}.statLogo img{height:34px;width:auto}"
                // 앱(웹뷰)에서 길을 잃지 않게: 예전 "‹ 뒤로"(안내로, 2026-10-30) 대신 공통 메뉴(js/nav.js) - 2026-12-06 홍TV님 "뒤로 넣어주던가 하단에 메뉴 넣어 줘", 탭이 있는 화면은 ‹ 뒤로 를 뺌
                + "</style></head><body><main><h1 class=\"statLogo\"><img src=\"img/logo-dark.svg\" alt=\"routefly\" width=\"110\" height=\"34\">통계</h1>"
                + "<p class=\"lead\">최근 " + last.size() + "일 · 방문자(하루마다 센 수의 합) " + String.format(Locale.KOREA, "%,d", tu) + " · 화면 " + String.format(Locale.KOREA, "%,d", tp)
                + " · 로봇 " + String.format(Locale.KOREA, "%,d", tb) + botLine(bots) + "</p>");
        out.append(trend(days, n));
        out.append(checkTable(days, last));   // 날마다 위 · 늘 펼침(2026-10-22 홍TV님)
        out.append(Access.section(System.currentTimeMillis()));   // 오늘 접속 분석 - 사람 확인 아래(2026-10-29 홍TV님)
        out.append("<section><h2>날마다</h2><table class=\"st\"><tr><th>날짜</th><th class=\"num\">방문자</th><th class=\"num\">사람 확인</th><th class=\"num\">모바일</th><th class=\"num\">PC</th><th class=\"num\">앱</th><th class=\"num\">화면</th><th class=\"num\">로봇</th></tr>").append(rows).append("</table></section>");
        // 기능 쓰임(2027-01-02 홍TV님 "그럼 두 개 다 하시오" - 따라가기 시작 · 끝냄 · GPX · 3D 영상 · 코스 페이지 단추, 사람 확인된 방문자 · 한 사람 · 한 기능 하루 한 번). 날마다 바로 아래 · 늘 펼침
        out.append(top("기능 쓰임 - 쓴 사람 수(" + last.size() + "일 - 01-02 부터, 사람 확인된 방문자만 · 한 사람 · 한 기능 하루 한 번 · 위치 · 기록은 안 받음)", uses, 20)
                .replace("<tr><td>아직 없음</td></tr>", "<tr><td>아직 없음 - 따라가기 시작 · 산행 끝냄 · GPX 열기 · 3D 영상 · 코스 페이지 단추를 쓴 사람이 없음</td></tr>"));
        // 쿠팡 카드 누름 - 자리별(2026-11-24 홍TV님): 그 날 한 사람이 한 자리를 여러 번 눌러도 한 번, 운영자 · 로봇 빼고. 애드센스는 애드센스 관리 화면에서
        // 날마다 바로 아래 · 늘 펼침(2026-11-25 홍TV님 "광고 화면별 통계는 아직 안 보이네" - 맨 아래 접힌 칸이라 못 찾음)
        out.append(top("광고 카드 누름 - 자리별(" + last.size() + "일 - 쿠팡 카드, 사람 확인된 방문자만 · 한 사람 · 한 자리 하루 한 번)", adClicks, 20)
                .replace("<tr><td>아직 없음</td></tr>", "<tr><td>아직 없음 - 쿠팡 카드를 누른 사람이 없음(애드센스 광고는 구글 칸 안이라 여기서 못 셈 - 애드센스 관리 화면에서)</td></tr>"));
        // AI 창구(/api/mcp) - 광고 바로 아래 · 늘 펼침. 질문 수(사람 수 아님), AI 답의 링크로 들어온 사람은 "들어온 곳" 의 AI 도구(MCP)
        out.append(top("AI 도구(MCP) 질문 - 도구별(" + last.size() + "일 - 12-14 부터, AI 가 /api/mcp 에 물어 온 수" + (mcpMiss > 0 ? " · 그중 답을 못 준 것 " + n(mcpMiss) : "") + ")", mcp, 5)
                .replace("<tr><td>아직 없음</td></tr>", "<tr><td>아직 없음 - PlayMCP · ChatGPT · Claude 등에서 routefly 도구를 부른 질문이 없음</td></tr>"))
                .append(top("AI 도구(MCP) 질문 - 산별(" + last.size() + "일 - 답을 준 산)", mcpMountains, 20));
        String hs = last.size() + "일 - 11-26 부터, 화면 js 가 돈 사람 수 · 한 사람 하루 한 번";
        out.append(top("모바일 · PC 방문자(" + last.size() + "일 - 10-20 부터 셈)", devs, 5))
                .append(top("인기 산 페이지(" + last.size() + "일)", mountains, 20))
                .append(top("인기 산 페이지 - 영어(" + last.size() + "일 - /en/m/, 외국 손님)", enMountains, 20))
                .append(courseTable(courses, courseNames == null ? Map.of() : courseNames, last.size()))
                .append(pageChart(days, n, pages, 20))
                // 사람 확인 순위(2026-11-26 홍TV님) - 위 순위(로봇 · 운영자만 뺀 화면 수) 바로 아래, 화면 js 가 돈 사람 수
                .append(top("사람 확인 인기 산 페이지(" + hs + ")", jsMountains, 20))
                .append(top("사람 확인 인기 산 페이지 - 영어(" + hs + ")", jsEn, 20))
                .append(courseTable("사람 확인 인기 코스 상위 20(" + hs + ")", jsCourses, courseNames == null ? Map.of() : courseNames))
                .append(top("사람 확인 화면별(" + hs + ")", jsPages, 20))
                .append(top("들어온 곳(" + last.size() + "일 - 바깥에서 처음 들어온 화면 수)", refs, 20))
                .append(botTable(bots, engines))
                .append(GUIDE);
        out.append("<p class=\"dim\">숫자만 셉니다 - 방문자는 그 날만 쓰는 해시로 겹침만 걸러 내고 IP 는 남기지 않습니다. 이 화면을 연 기기(브라우저)는 운영자로 보고 방문 수에서 뺍니다(2년, 사이트 데이터를 지우면 다시 셈). 앱은 안내 화면 \"안내\" 제목을 7번 누르고 열쇠를 넣으면 빠집니다.</p></main><script src=\"" + AssetVersion.of("js/stats.js") + "\"></script><script src=\"" + AssetVersion.of("js/nav.js") + "\"></script></body></html>");
        return fold(out.toString());
    }

    /** 늘 펼친 칸(제목 앞글자) - 접지 않음(2026-10-21 홍TV님). */
    // "사람 확인 <small" - 사람 확인 표만(2026-11-30 홍TV님 "접고 펴고 할 수 있게 해줘. 다른 것처럼": "사람 확인" 으로 시작하는 인기 산 · 코스 · 화면별 순위까지 늘 펼쳐져 있었음)
    static final List<String> ALWAYS = List.of("방문 추세", "사람 확인 <small", "오늘 접속 분석", "날마다", "기능 쓰임", "광고 카드 누름", "AI 도구(MCP) 질문 - 도구별", "모바일 · PC 방문자");   // AI 질문 도구별은 늘 펼침 · 산별은 접음(2026-12-14) · 기능 쓰임은 늘 펼침(2027-01-02)

    /**
     * 순수 함수 - 칸(section 의 h2 제목)마다 누르면 접고 펴는 details 로 감쌈(처음엔 접힘). {@link #ALWAYS} 칸은 그대로 늘 보임.
     * 접는 칸은 모두 name="st" - 하나를 펴면 다른 것은 접힘(2026-10-22 홍TV님). name 을 모르는 옛 브라우저는 js/stats.js 가 대신.
     */
    static String fold(String html) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("(?s)<section><h2>(.*?)</h2>(.*?)</section>").matcher(html);
        StringBuilder b = new StringBuilder();
        while (m.find()) {
            String title = m.group(1);
            boolean keep = ALWAYS.stream().anyMatch(title::startsWith);
            m.appendReplacement(b, java.util.regex.Matcher.quoteReplacement(keep ? m.group()
                    : "<section><details class=\"fold\" name=\"st\"><summary><h2>" + title + "</h2></summary>" + m.group(2) + "</details></section>"));
        }
        return m.appendTail(b).toString();
    }

    /** 순수 함수 - 인기 코스 상위 20(코스 소개 페이지 /c/<코스>, 10-21 부터 셈). 이름은 DB 에서(없으면 번호만), 누르면 그 코스 소개. */
    static String courseTable(Map<String, Integer> m, Map<String, String> names, int days) {
        return courseTable("인기 코스 상위 20(" + days + "일 - 코스 소개 페이지, 10-21 부터 셈)", m, names);
    }

    /** title - 칸 제목(사람 확인 순위도 같은 표 - 2026-11-26). */
    static String courseTable(String title, Map<String, Integer> m, Map<String, String> names) {
        StringBuilder b = new StringBuilder("<section><h2>" + ShareServlet.esc(title) + "</h2><table class=\"st\">");
        if (m.isEmpty()) return b.append("<tr><td>아직 없음</td></tr></table></section>").toString();
        b.append("<tr><th>코스</th><th>번호</th><th>수</th></tr>");
        m.entrySet().stream().sorted((x, y) -> y.getValue() - x.getValue()).limit(20).forEach(e -> b.append("<tr><td><a href=\"c/").append(ShareServlet.esc(e.getKey())).append("\">")
                .append(ShareServlet.esc(names.getOrDefault(e.getKey(), e.getKey()))).append("</a></td><td>").append(ShareServlet.esc(e.getKey())).append("</td><td>").append(e.getValue()).append("</td></tr>"));
        return b.append("</table></section>").toString();
    }

    /** 순수 함수 - 로봇 종류 표(사람이 아닌 접속, 10-21 부터 나눠 셈) - 줄마다 뜻(2026-10-21 홍TV님 "무슨 말이야?" - 제목에 다 넣었던 것을 줄로). */
    static String botTable(Map<String, Integer> bots, Map<String, Integer> engines) {
        StringBuilder b = new StringBuilder("<section><h2>로봇 종류 <small style=\"font-weight:normal;color:var(--dim);font-size:13px\">사람이 아닌 프로그램 - 10월 21일부터 나눠 셈</small></h2><table class=\"st\">");
        String[][] kinds = {{"검색", "구글 · 네이버 · 다음이 페이지를 읽어 감 - 많을수록 검색에 잘 나옴"}, {"미리보기", "카톡 · 페이스북에 우리 링크를 붙일 때 제목 · 그림을 가져감"},
            {"시험", "웹 · PC Claude 점검 도구"}, {"기타", "검색 순위 분석 · AI 회사 수집 프로그램"},
            {"숨은 로봇", "브라우저인 척하지만 언어 설정을 안 보내는 수집 프로그램(2026-10-21 배포부터 따로 셈 - 그 전엔 PC 방문자로 섞였음)"}};
        if (bots.isEmpty()) return b.append("<tr><td>아직 없음</td></tr></table></section>").toString();
        b.append("<tr><th>종류</th><th>뜻</th><th class=\"num\">수</th></tr>");
        for (String[] k : kinds) {
            b.append("<tr><td class=\"kd\">").append(k[0]).append("</td><td>").append(k[1]).append("</td><td class=\"num\">").append(n(bots.getOrDefault(k[0], 0))).append("</td></tr>");
            if ("검색".equals(k[0])) {   // 검색엔진마다(10-21 배포부터) - 늘 같은 차례, 0 도 보임(빙이 안 오는지 바로 알게)
                StringBuilder e = new StringBuilder();
                for (String nm : new String[] {"구글", "네이버", "다음", "빙", "애플", "덕덕고", "얀덱스", "바이두", "그 밖"}) {
                    int v = engines.getOrDefault(nm, 0);
                    if (v > 0 || nm.equals("구글") || nm.equals("네이버") || nm.equals("다음") || nm.equals("빙")) e.append(e.length() > 0 ? " · " : "").append(nm).append(" ").append(n(v));
                }
                b.append("<tr><td></td><td colspan=\"2\" style=\"color:var(--dim)\">└ ").append(e).append("</td></tr>");
            }
        }
        return b.append("</table></section>").toString();
    }

    /**
     * 순수 함수 - 사람 확인 표(2026-10-22 홍TV님 "언어 설정을 넣으면 구분을 못하겠네"). 사람으로 센 방문자 가운데 화면 js 가 돈 사람(js/seen.js)과
     * 브라우저 보안 머리글이 빠진 사람(Stats.suspect)을 기기마다. 세기 시작한 날(jsUniq · sus 가 있는 날)만 더함 - 배포한 날은 그 전 방문자도 들어가 js 비율이 낮게 나옴.
     */
    static String checkTable(Map<String, JsonObject> days, List<String> keys) {
        Map<String, Integer> vis = new HashMap<>(), js = new HashMap<>(), sus = new HashMap<>();
        Map<String, Integer> appWhy = new java.util.TreeMap<>();   // 앱 신호가 걸러진 까닭(2026-11-12)
        int nd = 0, app = 0, appDays = 0, appMob = 0, appSig = 0;   // 앱(2026-11-11 부터) - 세기 시작한 날의 모바일 사람 확인과 견줌. appSig - 걸러내기 전 받은 신호(2026-11-12)
        for (String k : keys) {
            JsonObject d = days.get(k);
            if (d.has("appSig")) appSig += d.get("appSig").getAsInt();
            if (d.has("appWhy")) for (var e : d.getAsJsonObject("appWhy").entrySet()) appWhy.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            if (!d.has("jsApp")) continue;
            appDays++;
            app += d.get("jsApp").getAsInt();
            if (d.has("jsUniq") && d.getAsJsonObject("jsUniq").has("모바일")) appMob += d.getAsJsonObject("jsUniq").get("모바일").getAsInt();
        }
        for (String k : keys) {
            JsonObject d = days.get(k);
            if (!d.has("jsUniq") && !d.has("sus")) continue;
            nd++;
            if (d.has("devUniq")) for (var e : d.getAsJsonObject("devUniq").entrySet()) vis.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            if (d.has("jsUniq")) for (var e : d.getAsJsonObject("jsUniq").entrySet()) js.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            if (d.has("sus")) for (var e : d.getAsJsonObject("sus").entrySet()) sus.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
        }
        StringBuilder b = new StringBuilder("<section><h2>사람 확인 <small style=\"font-weight:normal;color:var(--dim);font-size:13px\">사람으로 센 방문자를 한 번 더 봄 - 10월 22일부터</small></h2>");
        if (nd == 0) return b.append("<table class=\"st\"><tr><td>아직 없음</td></tr></table></section>").toString();
        b.append("<table class=\"st\"><tr><th>기기</th><th class=\"num\">방문자</th><th class=\"num\">화면 js 돎</th><th class=\"num\">비율</th><th class=\"num\">보안 머리글 빠짐</th></tr>");
        for (String dv : new String[] {"모바일", "PC"}) {
            int v = vis.getOrDefault(dv, 0), j = js.getOrDefault(dv, 0);
            b.append("<tr><td class=\"kd\">").append(dv).append("</td><td class=\"num\">").append(n(v)).append("</td><td class=\"num\">").append(n(j))   // 비율은 따로 칸 - 수끼리 자리가 맞게(2026-10-22 홍TV님)
                    .append("</td><td class=\"num\">").append(v > 0 ? Math.round(100.0 * j / v) + "%" : "-").append("</td><td class=\"num\">").append(n(sus.getOrDefault(dv, 0))).append("</td></tr>");
            // 모바일 아래 - 그 가운데 routefly 앱으로 들어온 사람(앱을 센 날만, 비율은 그 날들의 모바일 사람 확인 가운데 몫)
            if ("모바일".equals(dv) && appDays > 0)
                b.append("<tr><td>└ 그중 앱</td><td class=\"num\" title=\"앱이 보낸 신호(걸러내기 전)\">").append(appSig > 0 ? "신호 " + n(appSig) : "-").append("</td><td class=\"num\">").append(n(app)).append("</td><td class=\"num\">")
                        .append(appMob > 0 ? Math.round(100.0 * app / appMob) + "%" : "-").append("</td><td class=\"num\">-</td></tr>");
            if ("모바일".equals(dv) && !appWhy.isEmpty()) {   // 앱 신호 까닭(관리자 · 숨은 로봇 · 방문 없음 · 이미 셈 · 셈) - "그중 앱" 이 낮을 때 어디서 빠지는지
                StringBuilder w = new StringBuilder();
                for (var e : appWhy.entrySet()) w.append(w.length() > 0 ? " · " : "").append(ShareServlet.esc(e.getKey())).append(" ").append(n(e.getValue()));
                b.append("<tr><td colspan=\"5\" class=\"dim\" style=\"font-size:12px\">　앱 신호: ").append(w).append("</td></tr>");
            }
        }
        return b.append("</table><p class=\"dim\" style=\"margin:6px 0 0\">").append(nd).append("일 합. 화면 js 돎 - 방문자 가운데 화면이 열려 그 안의 프로그램이 돈 사람, 비율은 그 몫(사람 브라우저는 거의 100%). ")
                .append("낮으면 언어 설정까지 흉내 낸 수집 프로그램이 섞였다는 뜻. 보안 머리글 빠짐 - 요즘 브라우저가 늘 보내는 표식이 없는 사람(예전 아이폰도 걸릴 수 있어 로봇으로 빼지는 않음).</p></section>").toString();
    }

    /** 보는 법(2026-10-21 홍TV님 "설명자료도 추가") - 표마다 무엇을 세는지. */
    static final String GUIDE = "<section><details name=\"st\"><summary style=\"cursor:pointer;font-weight:bold;font-size:15px\">📖 통계 보는 법 (누르면 펼침)</summary>"
            + "<table class=\"st\" style=\"font-size:12.5px;line-height:1.5;margin-top:8px\"><tr><th style=\"width:30%\">항목</th><th>뜻</th></tr>"
            + "<tr><td>방문자</td><td>그 날 들어온 사람 수(같은 사람은 하루 한 번). 여러 날 합이라 이틀 온 사람은 2</td></tr>"
            + "<tr><td>화면</td><td>연 화면 수</td></tr>"
            + "<tr><td>로봇</td><td>사람이 아닌 프로그램(검색 · 미리보기 · 시험 · 기타 · 숨은 로봇 - 아래 로봇 종류 표). 방문자 · 화면 수에는 안 들어감</td></tr>"
            + "<tr><td>인기 산 페이지</td><td>산 소개(/m/산이름) - 산마다</td></tr>"
            + "<tr><td>인기 산 페이지 - 영어</td><td>외국 손님용 영어 산 소개(/en/m/영문이름, 예: daeamsan = 대암산)</td></tr>"
            + "<tr><td>인기 코스 상위 20</td><td>코스 하나짜리 소개(/c/코스번호 - 주로 네이버 · 구글 검색 손님). 이름을 누르면 그 페이지. 화면별 표의 \"코스 소개 페이지\" 는 이것을 모두 더한 한 줄</td></tr>"
            + "<tr><td>들어온 곳</td><td>바깥(네이버 · 구글 · 카톡 등)에서 처음 들어온 화면 수. 우리 화면끼리 옮긴 것은 안 셈</td></tr>"
            + "<tr><td>AI 도구(MCP) 질문</td><td>PlayMCP · ChatGPT · Claude 같은 AI 가 우리 창구(/api/mcp)에 물어 온 수 - 사람 수가 아니라 질문 수(12-14 부터). 산별은 답을 준 산. AI 답의 링크로 들어온 사람은 들어온 곳의 \"AI 도구(MCP)\"</td></tr>"
            // 2026-10-22 홍TV님 "금방 대화를 정리해서" - 숨은 로봇 · 사람 확인 읽는 법
            + "<tr><td>방문 추세 점선</td><td>오늘 - 아직 세는 중이라 낮게 보임(새벽에 0 이어도 정상)</td></tr>"
            + "<tr><td>숨은 로봇</td><td>브라우저 이름을 대지만 언어 설정을 안 보내는 수집 프로그램(진짜 브라우저 · 앱은 늘 보냄). 언어 설정까지 흉내 내면 여기서는 못 거르고 사람으로 셈 - 그래서 아래 사람 확인으로 한 번 더 봄</td></tr>"
            + "<tr><td>사람 확인 - 화면 js 돎</td><td>사람으로 센 방문자 가운데 화면이 열려 그 안의 프로그램(js)이 돈 사람(10-22 부터). 수집 프로그램은 보통 화면 글만 받아 가고 프로그램은 안 돌림</td></tr>"
            + "<tr><td>사람 확인 - 비율</td><td>js 돈 사람 ÷ 방문자. 사람 브라우저는 거의 100%. 낮을수록 숨은 수집 프로그램이 많이 섞인 것<br>예) 모바일 6 · 6 · 100% → 6명 모두 사람. PC 3 · 1 · 33% → 사람 1명, 2명은 수집 프로그램으로 보임</td></tr>"
            + "<tr><td>실제 사람 수 어림</td><td>모바일 js 돎 + PC js 돎(예: 6 + 1 = 약 7명). 화면이 뜨기 전에 닫고 나간 사람은 빠지고, 진짜 크롬을 통째로 돌리는 수집 프로그램(드묾)은 들어감 - \"대략\" 으로 보기. 운영자 기기는 원래 안 셈</td></tr>"
            + "<tr><td>사람 확인 - 보안 머리글 빠짐</td><td>요즘 브라우저가 늘 보내는 표식이 없는 사람. 의심만 셈 - 예전 아이폰도 걸릴 수 있어 로봇으로 빼지는 않음. 0 인데 js 비율이 낮으면 표식까지 잘 꾸민 수집 프로그램</td></tr>"
            + "<tr><td>판단은 언제</td><td>하루치가 다 쌓인 저녁이나 다음 날 숫자로. 오전 숫자는 적어서 비율이 크게 흔들림</td></tr>"
            + "<tr><td>모바일 · PC</td><td>방문자를 기기로 나눔(10-20 부터). 모바일은 \"휴대폰입니다\" 라고 밝힌 것이지 진짜 휴대폰이라는 뜻은 아님 - 수집 프로그램도 휴대폰인 척할 수 있음(휴대폰 화면이 가벼워 긁기 쉬움). "
            + "그래도 휴대폰에서 직접 긁는 일은 드물어 숨은 수집 프로그램은 주로 PC 쪽. 구글 검색 로봇도 휴대폰 이름표로 오지만 이름에 Googlebot 이 있어 검색 로봇으로 빠짐</td></tr>"
            + "<tr><td>운영자</td><td>이 화면을 연 브라우저는 세지 않음. 앱 · 다른 브라우저는 따로라 셈</td></tr>"
            + "<tr><td>언제 숫자</td><td>서버가 지금 세는 그대로(10분마다 파일로 저장)</td></tr>"
            + "</table></details></section>";

    /** 순수 함수 - "(검색 n · 미리보기 n · 시험 n · 기타 n)" - 나눠 센 날이 없으면 빈 글. */
    static String botLine(Map<String, Integer> bots) {
        if (bots.isEmpty()) return "";
        StringBuilder b = new StringBuilder();
        for (String k : new String[] {"검색", "미리보기", "시험", "기타", "숨은 로봇"}) {
            if (!bots.containsKey(k)) continue;
            b.append(b.length() == 0 ? "" : " · ").append(k).append(' ').append(String.format(Locale.KOREA, "%,d", bots.get(k)));
        }
        return " (" + b + ")";
    }

    /**
     * 방문 추세 그림(2026-10-20 홍TV님 "방문 추세를 그래프로"). 방문자 · 화면 두 그림(눈금이 달라 한 그림에 겹치지 않음 - 한 축).
     * 첫날부터 마지막 날까지 빈 날은 0 으로 채우고 최근 n 일. 스크립트 없이 SVG - 점에 손을 대면 날짜 · 수(title).
     */
    static String trend(Map<String, JsonObject> days, int n) {
        if (days.isEmpty()) return "";
        java.util.TreeMap<String, JsonObject> sorted = new java.util.TreeMap<>(days);
        java.time.LocalDate first = java.time.LocalDate.parse(sorted.firstKey()), end = java.time.LocalDate.parse(sorted.lastKey());
        if (first.isBefore(end.minusDays(n - 1))) first = end.minusDays(n - 1);
        List<String> dates = new ArrayList<>();
        List<Integer> uniq = new ArrayList<>(), views = new ArrayList<>(), human = new ArrayList<>();   // human - 화면 js 가 돈 사람(10-22 부터, 없는 날 null)
        for (java.time.LocalDate d = first; !d.isAfter(end); d = d.plusDays(1)) {
            JsonObject o = days.get(d.toString());
            dates.add(d.toString());
            uniq.add(o == null ? 0 : o.get("uniq").getAsInt());
            human.add(o == null ? null : humans(o));
            int v = 0;
            if (o != null) for (var e : o.getAsJsonObject("pages").entrySet()) v += e.getValue().getAsInt();
            views.add(v);
        }
        // 마지막 날이 오늘이면 아직 세는 중 - 점선 · "오늘" 로(2026-10-22 홍TV님: 새벽 1시 0명이 뚝 떨어진 것처럼 보였음)
        boolean live = end.equals(java.time.LocalDate.now(WeatherServlet.KST));
        // 사람 확인은 센 첫날(10-22)부터 - 그 뒤 빈 날은 0
        int h0 = 0;
        while (h0 < human.size() && human.get(h0) == null) h0++;
        List<String> hDates = h0 < human.size() ? dates.subList(h0, dates.size()) : null;
        List<Integer> hv = hDates == null ? null : human.subList(h0, human.size()).stream().map(x -> x == null ? 0 : x).collect(java.util.stream.Collectors.toList());
        return "<section><h2>방문 추세(" + dates.size() + "일)</h2>"   // 넓은 화면 · 휴대폰 두 벌(css 가 하나만 보임 - 한 벌을 줄이면 글자가 너무 작아짐)
                + "<div class=\"chW\">" + both(dates, uniq, views, hDates, hv, 640, live) + "</div>"
                + "<div class=\"chN\">" + both(dates, uniq, views, hDates, hv, 340, live) + "</div>"
                + "<p class=\"dim\">점에 손가락 · 마우스를 대면 그 날 수가 보입니다. 정확한 수는 아래 표."
                + (hv != null ? " 사람 확인 - 방문자 가운데 화면이 열려 그 안의 프로그램이 돈 사람(10-22 부터, 수집 프로그램을 더 뺀 실제 사람에 가까운 수). 방문자보다 폭이 작아 따로 그림(제 눈금)." : "") + (live ? " 점선은 오늘 - 아직 세는 중이라 낮게 보입니다." : "") + "</p></section>";
    }

    /**
     * 그림 두 개(2026-11-25 홍TV님 "방문자 폭이 크니 사람 확인이 평평하네. 방문자를 화면과 섞어도 될 것 같아. 사람 확인만 별도로"):
     * 방문자 · 화면 한 그림(한 눈금) + 사람 확인 따로(제 눈금 - 작은 오르내림이 보이게). 사람 확인을 세기 전 기록만이면 첫 그림만.
     */
    static String both(List<String> dates, List<Integer> uniq, List<Integer> views, List<String> hDates, List<Integer> hv, int w, boolean live) {
        return line("방문자 · 화면", dates, uniq, w, live, views, "방문자", "화면", C_UNIQ, C_VIEWS) + (hv == null ? "" : line("사람 확인", hDates, hv, w, live, null, "사람 확인", null, C_HUMAN, null));
    }

    static final String C_UNIQ = "#38d9ea", C_VIEWS = "#a9e34b", C_HUMAN = "#ffa94d";

    /**
     * 선 그림 하나(SVG). 눈금 0 · 가운데 · 위(1 · 2 · 5 × 10ⁿ 로 올림), 날짜는 며칠 안 되면 모두(아니면 처음 · 가운데 · 끝), 마지막 값은 글자로.
     * live - 마지막 날이 오늘(세는 중): 마지막 토막은 점선, 날짜는 "오늘".
     * n1 · c1 - 첫 선 이름 · 색, v2 - 둘째 선(n2 · c2 - 2026-11-25 부터 화면, 없으면 null). 둘째 선은 null 인 날을 건너뜀. 눈금은 둘 중 큰 값.
     */
    static String line(String name, List<String> dates, List<Integer> v, int w, boolean live, List<Integer> v2, String n1, String n2, String c1, String c2) {
        int h = w < 500 ? 170 : 190, l = 40, r = 36, t = 14, b = 26, k = v.size();
        int max = 1;
        for (int x : v) max = Math.max(max, x);
        boolean two = v2 != null && v2.stream().anyMatch(java.util.Objects::nonNull);
        if (two) for (Integer x : v2) if (x != null) max = Math.max(max, x);
        int top = nice(max);
        double pw = w - l - r, ph = h - t - b;
        java.util.function.IntFunction<Double> X = i -> k == 1 ? l + pw / 2 : l + pw * i / (k - 1);
        java.util.function.IntFunction<Double> Y = val -> t + ph * (1 - (double) val / top);
        StringBuilder s = new StringBuilder("<figure style=\"margin:8px 0 14px\"><figcaption class=\"dim\">" + name + " (하루)"
                + (two ? " <span style=\"color:" + c1 + "\">━ " + n1 + "</span> <span style=\"color:" + c2 + "\">━ " + n2 + "</span>" : "") + "</figcaption>")
                .append("<svg viewBox=\"0 0 ").append(w).append(' ').append(h).append("\" width=\"100%\" role=\"img\" aria-label=\"")
                .append(name).append(" 날마다 - ").append(dates.get(0)).append("부터 ").append(dates.get(k - 1)).append("까지, 마지막 날 ").append(v.get(k - 1)).append("\">");
        for (int g : new int[] {0, top / 2, top}) {   // 눈금 - 옅게
            double y = Y.apply(g);
            s.append(String.format(Locale.ROOT, "<line x1=\"%d\" x2=\"%d\" y1=\"%.1f\" y2=\"%.1f\" stroke=\"rgba(255,255,255,0.12)\" stroke-width=\"1\"/>", l, w - r, y, y))
                    .append(String.format(Locale.ROOT, "<text x=\"%d\" y=\"%.1f\" fill=\"#9aa6b4\" font-size=\"11\" text-anchor=\"end\">%,d</text>", l - 6, y + 4, g));
        }
        int[] at = k == 1 ? new int[] {0} : k <= (w < 500 ? 4 : 7) ? java.util.stream.IntStream.range(0, k).toArray()   // 며칠 안 되면 날마다(10-22: 4일인데 10-21 이 빠졌음)
                : w < 500 ? new int[] {0, k - 1} : new int[] {0, (k - 1) / 2, k - 1};   // 날짜(좁으면 처음 · 끝만)
        for (int i : at) {
            String anchor = k == 1 ? "middle" : i == 0 ? "start" : i == k - 1 ? "end" : "middle";
            String label = live && i == k - 1 ? "오늘" : dates.get(i).substring(5);
            s.append(String.format(Locale.ROOT, "<text x=\"%.1f\" y=\"%d\" fill=\"#9aa6b4\" font-size=\"11\" text-anchor=\"%s\">%s</text>", X.apply(i), h - 8, anchor, label));
        }
        double colW = k == 1 ? pw : pw / (k - 1);
        StringBuilder path = new StringBuilder(), area = new StringBuilder();
        int solid = live && k > 1 ? k - 1 : k;   // 오늘 토막은 따로 점선
        for (int i = 0; i < solid; i++) {
            path.append(i == 0 ? "M" : "L").append(String.format(Locale.ROOT, "%.1f,%.1f", X.apply(i), Y.apply(v.get(i))));
        }
        area.append(path).append(String.format(Locale.ROOT, "L%.1f,%.1fL%.1f,%.1fZ", X.apply(solid - 1), Y.apply(0), X.apply(0), Y.apply(0)));
        s.append("<path d=\"").append(area).append("\" fill=\"" + c1 + "\" fill-opacity=\"0.10\"/>");
        s.append("<path d=\"").append(path).append("\" fill=\"none\" stroke=\"" + c1 + "\" stroke-width=\"2\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>");
        if (solid < k) s.append(String.format(Locale.ROOT, "<path d=\"M%.1f,%.1fL%.1f,%.1f\" fill=\"none\" stroke=\"" + c1 + "\" stroke-opacity=\"0.6\" stroke-width=\"2\" stroke-dasharray=\"4 4\"/>",
                X.apply(k - 2), Y.apply(v.get(k - 2)), X.apply(k - 1), Y.apply(v.get(k - 1))));
        if (two) {   // 둘째 선(화면) - 값이 있는 날만 잇고(빈 날에서 끊음) 오늘 토막은 점선
            StringBuilder p2 = new StringBuilder();
            for (int i = 0; i < k; i++) {
                Integer x = v2.get(i);
                if (x == null || (live && i == k - 1 && k > 1)) continue;
                boolean cont = i > 0 && v2.get(i - 1) != null;
                p2.append(cont ? "L" : "M").append(String.format(Locale.ROOT, "%.1f,%.1f", X.apply(i), Y.apply(x)));
            }
            s.append("<path d=\"").append(p2).append("\" fill=\"none\" stroke=\"" + c2 + "\" stroke-width=\"2\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>");
            if (live && k > 1 && v2.get(k - 1) != null && v2.get(k - 2) != null) s.append(String.format(Locale.ROOT, "<path d=\"M%.1f,%.1fL%.1f,%.1f\" fill=\"none\" stroke=\"" + c2 + "\" stroke-opacity=\"0.6\" stroke-width=\"2\" stroke-dasharray=\"4 4\"/>",
                    X.apply(k - 2), Y.apply(v2.get(k - 2)), X.apply(k - 1), Y.apply(v2.get(k - 1))));
            for (int i = 0; i < k; i++) if (v2.get(i) != null && colW >= 12)
                s.append(String.format(Locale.ROOT, "<circle cx=\"%.1f\" cy=\"%.1f\" r=\"3\" fill=\"" + c2 + "\" stroke=\"#1a212b\" stroke-width=\"1.5\"/>", X.apply(i), Y.apply(v2.get(i))));
            Integer last = v2.get(k - 1);
            if (last != null) {   // 마지막 값 - 방문자 글자와 겹치지 않게 위아래로 떼어 놓음
                double y1 = Y.apply(v.get(k - 1)) + 4, y2 = Y.apply(last) + 4;
                if (Math.abs(y2 - y1) < 13) y2 = y1 + (y2 >= y1 ? 13 : -13);
                s.append(String.format(Locale.ROOT, "<text x=\"%.1f\" y=\"%.1f\" fill=\"" + c2 + "\" font-size=\"12\" font-weight=\"bold\">%,d</text>", X.apply(k - 1) + 8, y2, last));
            }
        }
        for (int i = 0; i < k; i++) {   // 점(점 사이가 넉넉할 때만) + 손 대는 칸(점보다 넓게)
            if (colW >= 12) s.append(String.format(Locale.ROOT, "<circle cx=\"%.1f\" cy=\"%.1f\" r=\"4\" fill=\"" + c1 + "\" stroke=\"#1a212b\" stroke-width=\"2\"/>", X.apply(i), Y.apply(v.get(i))));
            s.append(String.format(Locale.ROOT, "<rect x=\"%.1f\" y=\"%d\" width=\"%.1f\" height=\"%.1f\" fill=\"transparent\"><title>%s · %s %,d%s</title></rect>",
                    X.apply(i) - colW / 2, t, colW, ph, dates.get(i), n1, v.get(i), two && v2.get(i) != null ? String.format(Locale.ROOT, " · %s %,d", n2, v2.get(i)) : ""));
        }
        s.append(String.format(Locale.ROOT, "<text x=\"%.1f\" y=\"%.1f\" fill=\"#e9eef4\" font-size=\"12\" font-weight=\"bold\">%,d</text>",   // 마지막 값
                X.apply(k - 1) + 8, Y.apply(v.get(k - 1)) + 4, v.get(k - 1)));
        return s.append("</svg></figure>").toString();
    }

    /**
     * 화면별 그래프(2026-11-02 홍TV님 "통계 화면에서 화면별 그래프도 만들어줘") - 화면별 표 상위 n 줄에 막대(기간 합의 비율)와
     * 날마다 작은 선(그 화면만의 눈금, 빈 날 0 · 방문 추세와 같은 날짜 범위)을 붙임. 산 · 영어 산 소개는 위 표가 따로 있어 뺌(pages 그대로).
     */
    static String pageChart(Map<String, JsonObject> days, int n, Map<String, Integer> pages, int limit) {
        java.util.TreeMap<String, JsonObject> sorted = new java.util.TreeMap<>(days);
        List<String> dates = new ArrayList<>();
        if (!sorted.isEmpty()) {
            java.time.LocalDate first = java.time.LocalDate.parse(sorted.firstKey()), end = java.time.LocalDate.parse(sorted.lastKey());
            if (first.isBefore(end.minusDays(n - 1))) first = end.minusDays(n - 1);
            for (java.time.LocalDate d = first; !d.isAfter(end); d = d.plusDays(1)) dates.add(d.toString());
        }
        boolean live = !dates.isEmpty() && dates.get(dates.size() - 1).equals(java.time.LocalDate.now(WeatherServlet.KST).toString());
        StringBuilder b = new StringBuilder("<section><h2>화면별(" + dates.size() + "일)</h2>");
        if (pages.isEmpty()) return b.append("<table class=\"st\"><tr><td>아직 없음</td></tr></table></section>").toString();
        List<Map.Entry<String, Integer>> rows = pages.entrySet().stream().sorted((x, y) -> y.getValue() - x.getValue()).limit(limit).toList();
        int max = rows.get(0).getValue();
        b.append("<table class=\"st pgc\"><tr><th>화면</th><th class=\"num\">수</th><th>비율</th><th>날마다</th></tr>");
        for (Map.Entry<String, Integer> e : rows) {
            List<Integer> v = new ArrayList<>();
            for (String d : dates) {
                JsonObject o = days.get(d);
                v.add(o != null && o.has("pages") && o.getAsJsonObject("pages").has(e.getKey()) ? o.getAsJsonObject("pages").get(e.getKey()).getAsInt() : 0);
            }
            String name = pageName(e.getKey());
            b.append("<tr><td>").append(ShareServlet.esc(name.isEmpty() ? e.getKey() : name)).append("<br><small class=\"dim\">").append(ShareServlet.esc(e.getKey())).append("</small></td>")
                    .append("<td class=\"num\">").append(n(e.getValue())).append("</td>")
                    .append(String.format(Locale.ROOT, "<td class=\"bar\"><i style=\"width:%.1f%%\"></i></td>", Math.max(1.0, 100.0 * e.getValue() / max)))
                    .append("<td>").append(spark(name.isEmpty() ? e.getKey() : name, dates, v, live)).append("</td></tr>");
        }
        return b.append("</table><p class=\"dim\">막대는 1등 화면과 견준 크기, 작은 선은 그 화면의 날마다 수(화면마다 눈금이 다름 - 모양만 봄). 선에 손을 대면 날짜 · 수.")
                .append(live ? " 마지막 점이 빈 동그라미면 오늘 - 아직 세는 중." : "").append("</p></section>").toString();
    }

    /** 순수 함수 - 작은 선 그림(120×28 SVG). 날마다 손 대는 칸(title). live - 마지막 날은 세는 중(빈 동그라미). */
    static String spark(String name, List<String> dates, List<Integer> v, boolean live) {
        int w = 120, h = 28, k = v.size(), top = 1;
        if (k == 0) return "";
        for (int x : v) top = Math.max(top, x);
        double pad = 3, pw = w - 2 * pad, ph = h - 2 * pad, colW = k == 1 ? pw : pw / (k - 1);
        final int tp = top;
        java.util.function.IntFunction<Double> X = i -> k == 1 ? w / 2.0 : pad + pw * i / (k - 1);
        java.util.function.IntFunction<Double> Y = i -> pad + ph * (1 - (double) v.get(i) / tp);
        StringBuilder path = new StringBuilder();
        for (int i = 0; i < k; i++) path.append(i == 0 ? "M" : "L").append(String.format(Locale.ROOT, "%.1f,%.1f", X.apply(i), Y.apply(i)));
        StringBuilder s = new StringBuilder("<svg class=\"spk\" viewBox=\"0 0 ").append(w).append(' ').append(h).append("\" width=\"").append(w).append("\" height=\"").append(h)
                .append("\" role=\"img\" aria-label=\"").append(ShareServlet.esc(name)).append(" 날마다 - 가장 많은 날 ").append(top).append(", 마지막 날 ").append(v.get(k - 1)).append("\">")
                .append("<path d=\"").append(path).append("\" fill=\"none\" stroke=\"#38d9ea\" stroke-width=\"1.6\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>")
                .append(String.format(Locale.ROOT, "<circle cx=\"%.1f\" cy=\"%.1f\" r=\"2.4\" fill=\"%s\" stroke=\"#38d9ea\" stroke-width=\"1.4\"/>", X.apply(k - 1), Y.apply(k - 1), live ? "#1a212b" : "#38d9ea"));
        for (int i = 0; i < k; i++)
            s.append(String.format(Locale.ROOT, "<rect x=\"%.1f\" y=\"0\" width=\"%.1f\" height=\"%d\" fill=\"transparent\"><title>%s · %,d</title></rect>",
                    X.apply(i) - colW / 2, colW, h, live && i == k - 1 ? dates.get(i) + "(오늘, 세는 중)" : dates.get(i), v.get(i)));
        return s.append("</svg>").toString();
    }

    /** 1 · 2 · 5 × 10ⁿ 로 올림(눈금 위끝). */
    static int nice(int max) {
        int p = 1;
        while (p * 10 <= max) p *= 10;
        for (int m : new int[] {1, 2, 5, 10}) if (m * p >= max) return m * p;
        return 10 * p;
    }

    /** 숫자 - 천 단위 쉼표(2026-10-21 홍TV님). */
    static String n(int v) {
        return String.format(Locale.KOREA, "%,d", v);
    }

    private static String top(String title, Map<String, Integer> m, int n) {
        StringBuilder b = new StringBuilder("<section><h2>").append(ShareServlet.esc(title)).append("</h2><table class=\"st\">");
        m.entrySet().stream().sorted((x, y) -> y.getValue() - x.getValue()).limit(n)
                .forEach(e -> b.append("<tr><td>").append(ShareServlet.esc(e.getKey())).append("</td>")
                        .append("<td class=\"num\">").append(n(e.getValue())).append("</td></tr>"));
        if (m.isEmpty()) b.append("<tr><td>아직 없음</td></tr>");
        return b.append("</table></section>").toString();
    }

    /** 그 날 사람 확인 수 - 화면 js 가 돈 방문자(jsUniq 기기마다 합). 세기 전 날(10-22 전)은 null. 방문 추세 주황 선 · 날마다 표가 함께 씀. */
    static Integer humans(JsonObject d) {
        if (!d.has("jsUniq")) return null;
        int h = 0;
        for (var e : d.getAsJsonObject("jsUniq").entrySet()) h += e.getValue().getAsInt();
        return h;
    }

    /** 날마다 표의 모바일 · PC 방문자 칸 - 세기 전 날(10-20 전)은 "-". */
    private static String dev(JsonObject d, String k) {
        if (!d.has("devUniq")) return "-";
        JsonObject o = d.getAsJsonObject("devUniq");
        return o.has(k) ? o.get(k).getAsString() : "0";
    }

    /** 화면 주소 → 이름(2026-10-20 홍TV님 "화면 이름도 칸을 만들어"). 각 html 의 title 과 같게. */
    static String pageName(String key) {
        return switch (key) {
            case "/" -> "첫 주소(산 모음 · 3D 화면으로 넘김)";
            case "/index.html" -> "코스 미리보기(3D)";
            case "/hike.html" -> "따라가기";
            case "/route.html" -> "노선 안내도";
            case "/park.html" -> "탐방 안내도";
            case "/series.html" -> "도장 · 완주";
            case "/anbu.html" -> "오늘의 안부";
            case "/tools.html" -> "별거 별거";
            case "/games.html" -> "심심풀이 게임";
            case "/party.html" -> "산악회 방";
            case "/party-guide.html" -> "산악회 방 - 인솔자 사용법";
            case "/party-guide-en.html" -> "산악회 방 - 인솔자 사용법(영어)";
            case "/subway.html" -> "지하철 노선도(예전 화면 - 지금은 별거 별거 안)";
            case "/about.html" -> "안내 - 안전 · 개인정보 · 출처";
            case "/privacy.html" -> "개인정보처리방침";
            case "/lbs-terms.html" -> "위치기반서비스 이용약관";
            case "/terms.html" -> "이용약관";
            case "/terms-en.html" -> "이용약관(영어)";
            case "/about-en.html" -> "안내(영어)";
            case "/privacy-en.html" -> "개인정보처리방침(영어)";
            case "/lbs-terms-en.html" -> "위치기반서비스 이용약관(영어)";
            case "/feedback.html" -> "의견 보내기";
            case "/studio.html" -> "GPX 편집";
            case "/trip.html" -> "기록 보기 · 코스 보기";   // 2026-11-30 - 이름이 없어 빈 줄이었던 화면들
            case "/tidefly.html" -> "출조(tidefly)";
            case "/dronefly.html" -> "드론(dronefly)";
            case "/record.html" -> "공개 기록";
            case "/party-office.html" -> "산악회 회사 사무실";
            case "/root.html" -> "첫 화면(넘김)";
            case "/tide/" -> "출조 포인트 모음";
            case "/news/" -> "소식";
            case "/en/news/" -> "소식(영어)";   // 2026-11-02 홍TV님 - 누구나 쓰게 됨
            case "/c/" -> "코스 소개 페이지(검색 손님)";
            case "/s/" -> "공유 링크";
            case "/m/" -> "산 모음";
            case "/en/m/" -> "산 모음(영어)";
            default -> key.startsWith("/en/m/") ? "산 소개(영어) - " + key.substring(6) : key.startsWith("/m/") ? "산 소개 - " + key.substring(3) : "";
        };
    }
}
