package com.gh.routefly.web;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

import jakarta.servlet.ServletException;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 산마다 소개 페이지. {@code GET /m/} (100대 명산 목록) · {@code GET /m/가야산} (그 산 코스 · 날씨 · 일출 · 일몰).
 *
 * <p>2026-10-14 홍TV님 - "○○산 등산코스", "○○산 날씨" 같은 검색으로 들어오는 입구(앱 화면에는 단추를 더하지 않음).
 * 코스 목록은 서버가 HTML 로 그려 검색 엔진이 읽고, 날씨 · 일출 · 일몰은 js/mountain.js 가 채웁니다(script-src 'self').
 * 산 자료는 웹 앱의 data/mountains100.json, 코스는 정상(또는 두 번째 정상 alt)에서 2km 안에 끝나거나 시작하는 등산 코스
 * (course-kit.js peakCourses 와 같은 규칙).
 */
@WebServlet(urlPatterns = {"/m/*", "/en/m/*"}, loadOnStartup = 4)   // /en/m/ - 영어(MountainEn, 2026-10-15). loadOnStartup - 뜰 때 가파른 산 순위 파일을 읽음(2026-11-28)
public class MountainServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private static final Logger log = LogManager.getLogger(MountainServlet.class);
    static final double NEAR_M = 2000;
    static final int MAX_COURSES = 30;
    /** 가까운 100대 명산(2026-10-15) - 이 거리 안 몇 곳. */
    static final double NEARBY_M = 60000;
    static final int NEARBY_MAX = 6;
    /** 화면 안 링크 · css · js 는 상대 주소(/m/산 · /m/ 모두 한 단계 아래). 절대 주소는 canonical · og 만(설정 site.baseUrl). */
    static final String REL = "..";

    private volatile JsonArray peaks;
    private volatile JsonObject season = new JsonObject();   // data/season.json(벚꽃 13곳 목록 - peaks() 가 함께 읽음)
    private volatile JsonObject parks;
    private volatile JsonArray groups;
    private volatile JsonArray curious = new JsonArray();   // data/curious.json videos(산에서 궁금한 것 쇼츠 - peaks() 가 함께 읽음)

    /** 순수 함수 - 주소 조각 풀기(산 이름 · 그림 이름 - 손님이 %EC%84%A4 처럼 두 번 감싼 것도). 잘못된 % 꼴이면 null(2026-11-01 점검: IllegalArgumentException 으로 500 이었음). */
    static String decode(String s) {
        try {
            return URLDecoder.decode(s, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            return null;
        }
    }

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String path = req.getPathInfo();
        boolean en = "/en/m".equals(req.getServletPath());
        if (path == null) {   // /m → /m/ (상대 주소 ".." 가 맞게)
            resp.sendRedirect(req.getContextPath() + (en ? "/en/m/" : "/m/"));
            return;
        }
        String fixed = slashFix(path, req.getRequestURI(), req.getQueryString());
        if (fixed != null) {   // /m/두타산/ → /m/두타산 - 끝 "/" 면 상대 주소(../data/…)가 한 칸 어긋나 404 였음(2026-11-22 /stats: /m/data/agoda-cities.json)
            resp.setStatus(HttpServletResponse.SC_MOVED_PERMANENTLY);
            resp.setHeader("Location", fixed);
            return;
        }
        String raw = decode(path.replaceFirst("^/", ""));
        if (raw == null) { resp.sendError(HttpServletResponse.SC_NOT_FOUND); return; }   // 잘못된 % 꼴(2026-11-01 점검: 500 이었음)
        String name = raw.trim();
        String base = ShareServlet.baseUrl(RouteflyConfig.get("site.baseUrl"), req.getScheme(), req.getServerName(), req.getServerPort(),
                req.getContextPath(), req.getHeader("X-Forwarded-Proto"));
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        JsonArray all = peaks();
        String day = java.time.LocalDate.now(WeatherServlet.KST).toString();   // 산불조심기간 · 철 칸이 날짜로 바뀜 - 담는 열쇠에 날짜
        if (en) {
            english(name, hundred(all), base, req, resp, req.getParameter("open"), day);   // 이름난 산은 한국어 페이지만
            return;
        }
        if (name.isEmpty()) {
            // ?open=peaks - 예전 산 페이지 "‹ 코스 모음" 링크(2026-10-15, 검색 · 북마크에 남은 주소)는 100대 명산을 펼친 채. 지금 링크는 /m/ - 펼친 칸은 RF.foldMemory 가 되살림(2026-11-24)
            String open = req.getParameter("open"), ok = "peaks".equals(open) ? "peaks" : String.valueOf(SteepRank.openOf(open));
            JsonArray newsAll = NewsServlet.load(getServletContext());   // 📢 맨 위 가장 새 소식 한 줄(2027-01-01)
            sendHtml(req, resp, cached("ko-idx|" + ok + "|" + day + "|" + base, () -> NewsServlet.top(withFire(indexPage(all, seriesGroups(), base, "peaks".equals(open), SteepRank.html(steepRank(hundred(all)), false, SteepRank.openOf(open)),
                    seasonFold(hundred(all), season, java.time.LocalDate.now(WeatherServlet.KST)), curious), System.currentTimeMillis()), newsAll, false)));
            return;
        }
        List<JsonObject> same = byName(all, name);
        JsonObject peak = find(all, name);
        if (peak == null && same.size() > 1) {   // 같은 이름 산이 여럿(백운산 광양 · 정선 · 포천) - 고르게
            sendHtml(req, resp, cached("ko-pick|" + name + "|" + day + "|" + base, () -> withFire(choosePage(name, same, base), System.currentTimeMillis())));
            return;
        }
        if (peak == null) {
            resp.setStatus(HttpServletResponse.SC_NOT_FOUND);
            resp.getWriter().print(notFoundPage(name, all, base));
            return;
        }
        Shelters.load(getServletContext());   // 🏠 대피소 칸(page 가 Shelters.current 로)
        Toilets.load(getServletContext());   // 🚻 산 둘레 화장실 칸(page 가 Toilets.current 로, 2026-12-14)
        // 🕒 지금 ○○산(2027-01-01 홍TV님 "모든 산에 해야겠지") - 검색 · AI 가 읽는 글에 특보 · 레이더 비 · 산불위험 · 정상 날씨(받은 시각과 함께). NowBlock
        String shown = str(peak, "id") != null ? str(peak, "id") : str(peak, "name");
        double lat = peak.get("lat").getAsDouble(), lon = peak.get("lon").getAsDouble();
        boolean[] full = {true};   // 🕒 지금 칸 값을 기다림 안에 다 받았나 - 못 받았으면 그 페이지는 담지 않음(다음 요청이 받은 값으로 다시 만듦, PC-347)
        String html = cached("ko|" + name + "|" + day + "|" + base, () -> {
            List<JsonObject> courses = courses(peak);
            if (courses == null) return null;
            NowBlock.Got now = NowBlock.fetch(lat, lon, SafetyServlet.heads(SafetyServlet.headKey(peak), more(courses)));
            full[0] = now.done();
            return NowBlock.insert(withFire(page(peak, courses, nearbyBoth(all, peak), parking(courses), base,
                    seasonMonth(all, season, java.time.LocalDate.now(WeatherServlet.KST))), System.currentTimeMillis()), shown, now, java.time.LocalDateTime.now(WeatherServlet.KST), false);
        }, h -> full[0]);
        if (html != null) { sendNow(req, resp, html, full[0]); return; }
        resp.setHeader("Cache-Control", "no-store");   // 코스를 못 읽음 - 담지 않음
        resp.getWriter().print(NowBlock.insert(withFire(page(peak, new ArrayList<>(), nearbyBoth(all, peak), null, base,
                seasonMonth(all, season, java.time.LocalDate.now(WeatherServlet.KST))), System.currentTimeMillis()), shown, NowBlock.fetch(lat, lon, null), java.time.LocalDateTime.now(WeatherServlet.KST), false));
    }

    /**
     * 만든 산 페이지 HTML(15차 D4, 2026-11-29) - 열쇠(화면 · 산 · 날짜 · 주소 뿌리) → {만든 때, html}, PAGE_MS 동안. 전에는 코스는 10분 담아도
     * 페이지 글(목록 · 순위 · 철 칸 · 대표 사진)은 요청마다 새로 만들었고 ETag 가 없어 max-age 가 지나면 늘 전체를 다시 보냈음.
     * 찾은 산 · 코스 모음만 담음(없는 산 이름은 담지 않음 - 칸이 끝없이 늘지 않게), 대표 사진 무작위도 10분마다.
     * 2026-11-29 PC: v504 배포 뒤 톰캣이 메모리가 모자라 꺼졌음(-Xmx768m) - 처음엔 2000쪽까지 담아 한 쪽 10만 자(자바 글자 2바이트) × 주소 뿌리 여럿이면 수백 MB 가 될 수 있었음.
     * 이제 /c/ 와 같은 ResultCache 로 쪽 수(400)와 글자 수(1600만 자 ≒ 32MB)를 함께 묶고, 넘치면 오래 안 쓴 것부터 버림.
     */
    static final long PAGE_MS = 10 * 60_000L;
    private static final ResultCache PAGES = new ResultCache(400, 16L * 1024 * 1024, PAGE_MS, () -> "-", System::currentTimeMillis);

    /** 담아 둔 것이 있으면 그것, 없으면 make 로 만들어 담음. make 가 null(못 만듦)이면 담지 않고 null. */
    static String cached(String key, java.util.function.Supplier<String> make) {
        return cached(key, make, h -> true);
    }

    /** 위와 같되 keep 이 false 인 것(🕒 지금 칸 값을 다 못 받은 산 페이지 - PC-347)은 보내기만 하고 담지 않음. */
    static String cached(String key, java.util.function.Supplier<String> make, java.util.function.Predicate<String> keep) {
        ResultCache.Entry hit = PAGES.get(key, "-");
        if (hit != null) return hit.body();
        String html = make.get();
        if (html == null) return null;
        if (keep.test(html)) PAGES.put(key, "-", html, "");
        return html;
    }

    /**
     * 담아 둔 HTML 의 ETag(점검 19차 P6 - 담아 둔 10만 자 쪽도 요청마다 SHA-256 을 다시 셌음). 열쇠는 그 글 자체(약한 참조 - PAGES 에서 빠지면 함께 사라짐),
     * String 은 hashCode 를 기억하고 같은 글이면 == 로 바로 맞아 한 번 센 뒤로는 셈이 없음.
     */
    private static final java.util.Map<String, String> TAGS = java.util.Collections.synchronizedMap(new java.util.WeakHashMap<>());

    /** HTML 을 ETag 와 함께(10분 public) - 같은 ETag 로 다시 물으면 304(본문 없음). */
    /** 🕒 지금 칸 값을 다 받은 페이지(full)는 sendHtml(10분), 다 못 받은 것은 브라우저에도 안 남김(PC-348: max-age=600 으로 나가 그 사람은 10분 동안 칸 없는 페이지를 봤음). */
    static void sendNow(HttpServletRequest req, HttpServletResponse resp, String html, boolean full) throws IOException {
        if (full) { sendHtml(req, resp, html); return; }
        resp.setHeader("Cache-Control", "no-store");
        resp.getWriter().print(html);
    }

    static void sendHtml(HttpServletRequest req, HttpServletResponse resp, String html) throws IOException {
        String tag = TAGS.computeIfAbsent(html, Json::etag);
        resp.setHeader("ETag", tag);
        resp.setHeader("Cache-Control", "public, max-age=600");   // 10분 - 1시간이면 배포한 문구가 늦게 보였음(2026-10-17 PC)
        if (Json.matches(req.getHeader("If-None-Match"), tag)) { resp.setStatus(HttpServletResponse.SC_NOT_MODIFIED); return; }
        resp.getWriter().print(html);
    }

    /**
     * 순수 함수 - 산 페이지 주소 끝의 "/" 를 뺀 주소(받은 그대로의 % 꼴 · ? 뒤 유지), 고칠 것이 없으면 null.
     * pathInfo "/" (코스 모음 /m/)는 그대로. uri - 요청 주소(앱 이름 포함, 인코딩 그대로).
     */
    static String slashFix(String pathInfo, String uri, String query) {
        if (pathInfo == null || pathInfo.length() < 2 || !pathInfo.endsWith("/") || uri == null || !uri.endsWith("/")) return null;
        // 점검 15차 B7(2026-11-29): 날것 "//evil.example/../m/x/" 는 톰캣이 /m/x/ 로 이어 주지만 Location 이 "//evil.example/.." 라 남의 사이트로 넘어갔음 -
        // 정리 안 된 주소(// 로 시작 · .. · . · \ · 인코딩한 / \ .)면 넘기지 않음(그대로 404 · 페이지)
        if (uri.startsWith("//") || uri.contains("\\") || uri.matches("(?i).*(/\\.{1,2}(/|$)|%2f|%5c|%2e).*")) return null;
        String u = uri.replaceFirst("/+$", "");
        return u + (query != null && !query.isEmpty() ? "?" + query : "");
    }

    /** 영어 페이지(/en/m/ · /en/m/seoraksan). */
    private void english(String key, JsonArray all, String base, HttpServletRequest req, HttpServletResponse resp, String open, String day) throws IOException {
        if (key.isEmpty()) {
            JsonArray newsAll = NewsServlet.load(getServletContext());   // 📢 맨 위 가장 새 소식 한 줄(영어, 2027-01-01)
            sendHtml(req, resp, cached("en-idx|" + SteepRank.openOf(open) + "|" + day + "|" + base,
                    () -> NewsServlet.top(withFire(MountainEn.indexPage(all, seriesGroups(), base, SteepRank.html(steepRank(all), true, SteepRank.openOf(open))), System.currentTimeMillis(), true), newsAll, true)));
            return;
        }
        JsonObject peak = MountainEn.find(all, key);
        if (peak == null) {
            resp.setStatus(HttpServletResponse.SC_NOT_FOUND);
            resp.getWriter().print(MountainEn.notFoundPage(key, base));
            return;
        }
        Shelters.load(getServletContext());   // 🏠 Shelters 칸(MountainEn.page 가 Shelters.current 로)
        Toilets.load(getServletContext());   // 🚻 Restrooms 칸(MountainEn.page 가 Toilets.current 로, 2026-12-15)
        String enName = MountainEn.name(peak);
        double lat = peak.get("lat").getAsDouble(), lon = peak.get("lon").getAsDouble();
        boolean[] full = {true};   // 🕒 Now at 칸(한국어 페이지와 같은 NowBlock, 2027-01-01 홍TV님 "영어 산 페이지에도") - 다 못 받았으면 담지 않음
        String html = cached("en|" + MountainEn.id(peak) + "|" + day + "|" + base, () -> {
            List<JsonObject> courses = courses(peak);
            if (courses == null) return null;
            NowBlock.Got now = NowBlock.fetch(lat, lon, SafetyServlet.heads(SafetyServlet.headKey(peak), more(courses)));
            full[0] = now.done();
            return NowBlock.insert(withFire(MountainEn.page(peak, courses, nearby(all, peak, NEARBY_MAX, NEARBY_M), parking(courses), base), System.currentTimeMillis(), true),
                    enName, now, java.time.LocalDateTime.now(WeatherServlet.KST), true);
        }, h -> full[0]);
        if (html != null) { sendNow(req, resp, html, full[0]); return; }
        resp.setHeader("Cache-Control", "no-store");   // 코스를 못 읽음 - 담지 않음
        resp.getWriter().print(NowBlock.insert(withFire(MountainEn.page(peak, new ArrayList<>(), nearby(all, peak, NEARBY_MAX, NEARBY_M), null, base), System.currentTimeMillis(), true),
                enName, NowBlock.fetch(lat, lon, null), java.time.LocalDateTime.now(WeatherServlet.KST), true));
    }

    /**
     * 🧗 가파른 산 순위(SteepRank) - 산 98곳의 코스가 필요해 뒤에서 셈함. 처음 셈하는 동안은 표 없이 보냄.
     * 2026-11-28 홍TV님 "고정된 데이터인데 뭐하러 매번 새로 세지?": 셈한 결과를 파일(stats.dir 의 steep-rank.json)에 남기고,
     * 톰캣이 다시 뜨면 그 파일부터 보여 줌. 다시 셈은 하루 한 번(코스는 배치 · 등록 요청으로 가끔만 바뀜). 기동 때(init) 바로 읽고, 하루 지났으면 바로 셈을 시작.
     */
    private static final long STEEP_TTL_MS = 24 * 60 * 60 * 1000L, STEEP_RETRY_MS = 10 * 60 * 1000L;
    private volatile SteepRank.Result steepRank;
    private volatile long steepNext;
    private volatile boolean steepLoaded;
    private final java.util.concurrent.atomic.AtomicBoolean steepBusy = new java.util.concurrent.atomic.AtomicBoolean();

    @Override
    public void init() throws ServletException {
        super.init();
        try {
            steepRank(hundred(peaks()));   // 첫 손님을 기다리지 않음 - 파일을 읽고, 없거나 하루 지났으면 뒤에서 셈
        } catch (RuntimeException e) {
            log.warn("[MOUNTAIN] 가파른 산 순위 기동 준비 실패 - {}", e.toString());
        }
    }

    /** 순위 파일 - 통계(Stats)와 같은 폴더(운영에서 톰캣이 쓸 수 있는 stats.dir). */
    static java.nio.file.Path steepFile() {
        return Stats.file().resolveSibling("steep-rank.json");
    }

    private SteepRank.Result steepRank(JsonArray all) {
        if (!steepLoaded) {
            synchronized (this) {
                if (!steepLoaded) {
                    try {
                        java.nio.file.Path f = steepFile();
                        SteepRank.Saved sv = java.nio.file.Files.exists(f) ? SteepRank.fromJson(java.nio.file.Files.readString(f, StandardCharsets.UTF_8)) : null;
                        if (sv != null) {
                            steepRank = sv.result;
                            steepNext = sv.at + STEEP_TTL_MS;
                            log.info("[MOUNTAIN] 가파른 산 순위 파일 읽음 - 산 {}", sv.result.avg.size());
                        }
                    } catch (IOException | RuntimeException e) {
                        log.warn("[MOUNTAIN] 가파른 산 순위 파일 못 읽음 - {}", e.toString());
                    }
                    steepLoaded = true;
                }
            }
        }
        if (System.currentTimeMillis() >= steepNext && steepBusy.compareAndSet(false, true)) {
            Thread t = new Thread(() -> {
                try {
                    java.util.Map<String, List<JsonObject>> map = new java.util.HashMap<>();
                    for (JsonElement e : all) {
                        JsonObject p = e.getAsJsonObject();
                        List<JsonObject> cs = courses(p);
                        if (cs != null) map.put(MountainEn.id(p), steepInput(p, cs));
                    }
                    boolean ok = !all.isEmpty() && map.size() * 10 >= all.size() * 8;   // 8할 넘게 읽혀야(DB 가 안 되면 다음에)
                    if (ok) {
                        long at = System.currentTimeMillis();
                        steepRank = SteepRank.rank(all, map);
                        saveSteep(SteepRank.toJson(steepRank, at));
                    }
                    steepNext = System.currentTimeMillis() + (ok ? STEEP_TTL_MS : STEEP_RETRY_MS);
                    log.info("[MOUNTAIN] 가파른 산 순위 {} - 코스 읽은 산 {}/{}", ok ? "셈함" : "미룸", map.size(), all.size());
                } catch (Exception ex) {
                    steepNext = System.currentTimeMillis() + STEEP_RETRY_MS;
                    log.warn("[MOUNTAIN] 가파른 산 순위 실패 - {}", ex.toString());
                } finally {
                    steepBusy.set(false);
                }
            }, "steep-rank");
            t.setDaemon(true);
            t.start();
        }
        return steepRank;
    }

    /** 순위 파일 쓰기(임시 파일에 쓰고 한 번에 옮김). 실패해도 화면은 메모리 값으로 - 다음 기동 때 다시 셈. */
    private static void saveSteep(String json) {
        try {
            PrivateFile.write(steepFile(), json);   // 서버 파일 쓰기 도우미 하나로(점검 16차 G9)
        } catch (IOException | RuntimeException e) {
            log.warn("[MOUNTAIN] 가파른 산 순위 파일 못 씀 - {}", e.toString());
        }
    }

    /** 산마다 코스 목록 10분 담아 둠(2026-10-16 속도 점검 - 검색 로봇이 산 페이지 196쪽을 훑을 때 DB · 경사 계산을 줄임). 산 id → [시각, 목록]. */
    private static final long COURSES_TTL_MS = 10 * 60 * 1000;
    private final java.util.Map<String, Object[]> coursesCache = new java.util.concurrent.ConcurrentHashMap<>();

    /** 정상까지 가는 코스(앱과 같은 이름) - DB 가 안 되면 null. 10분 담아 둔 것이 있으면 그것(한국어 · 영어 페이지가 함께 씀). */
    @SuppressWarnings("unchecked")
    private List<JsonObject> courses(JsonObject peak) {
        String key = str(peak, "id") != null ? str(peak, "id") : str(peak, "name");
        Object[] hit = coursesCache.get(key);
        if (hit != null && System.currentTimeMillis() - (Long) hit[0] < COURSES_TTL_MS) return (List<JsonObject>) hit[1];
        List<JsonObject> courses = load(peak);
        if (courses != null) coursesCache.put(key, new Object[] {System.currentTimeMillis(), courses});
        return courses;
    }

    private List<JsonObject> load(JsonObject peak) {
        List<JsonObject> courses;
        try (Connection c = Db.open()) {
            double lat = peak.get("lat").getAsDouble(), lon = peak.get("lon").getAsDouble();
            double dLat = 0.05, dLon = 0.05 / Math.cos(Math.toRadians(lat));
            double[] bb = {lon - dLon, lat - dLat, lon + dLon, lat + dLat};
            JsonArray rows = CourseQueries.list(c, bb, "hike", null);
            if (rows.size() > CourseQueries.LIST_LIMIT) {   // 잘림(점검 16차 G11) - 가까운 출발점 순이라 먼 들머리의 올린 종주가 먼저 빠짐: 그것만 따로 물어 더함
                log.info("[MOUNTAIN] {} 조회 {}줄에서 잘림 - 올린 코스(u-)를 따로 물음", str(peak, "id"), CourseQueries.LIST_LIMIT);
                java.util.Set<String> have = new java.util.HashSet<>();
                for (JsonElement e : rows) have.add(str(e.getAsJsonObject(), "course_id"));
                CourseQueries.Sql us = CourseQueries.uploadedSql(bb, "hike");
                for (JsonElement e : Json.rows(c, us.sql(), us.params())) if (have.add(str(e.getAsJsonObject(), "course_id"))) rows.add(e);
            }
            courses = near(rows, peak, NEAR_M, MAX_COURSES * 2);   // 정상 이름만 같은 다른 산길을 뺀 뒤에도 30개가 차게 넉넉히(2026-10-30 점검)
            List<JsonObject> far = near(rows, peak, NEAR_M, FAR_M, FAR_MAX);   // 들머리 · 끝이 2 ~ 5km 인 원점회귀 · 종주 - 정상을 지날 때만 아래에서 남김(2026-11-21)
            List<JsonObject> mine = mine(rows, peak, far);   // 홍TV님이 올린 종주(u-) - 들머리가 멀어도 정상을 지나면 남김(2026-11-25 덕유산 육구종주)
            JsonArray picked = new JsonArray();
            courses.forEach(picked::add);
            far.forEach(picked::add);
            mine.forEach(picked::add);
            Steep.fill(c, picked, Peaks.tops(getServletContext()), Peaks.named(getServletContext()), Peaks.passTops(getServletContext()));   // passes 는 이름난 산 정상도(점검 16차 G4)   // 가장 가파른 1km(난이도) · 정상을 지나면 최고 높이는 공식 값(2026-10-16)
            courses.addAll(through(far, peak));
            courses.removeIf(o -> o.has("summit_miss_m") && o.get("summit_miss_m").getAsDouble() > Peaks.HIDE_MISS_M);   // 이름만 이 산 정상인 다른 산길(2026-10-30)
            courses = markOff(courses, peak);   // 이 산 정상에 안 가는 코스는 표시 · 뒤로(2026-11-20)
            courses = unhidden(courses, peak);   // 들어가면 안 되는 곳(정상 통제)으로 가는 코스는 뺌 - mountains100.json hide(점봉산, 2026-12-02)
            if (courses.size() > MAX_COURSES) courses = new ArrayList<>(courses.subList(0, MAX_COURSES));
            for (JsonObject o : through(mine, peak)) if (!(o.has("summit_miss_m") && o.get("summit_miss_m").getAsDouble() > Peaks.HIDE_MISS_M)) courses.add(o);   // 30개에 밀려 잘리지 않게 자른 뒤 맨 끝에
            names(courses, parks());   // 앱과 같은 이름(공단 공식 이름 · 산마다 지명) · 지금은 없는 탐방로는 뺌
            officialTimes(c, courses);   // 국립공원 공식 오름 · 내림 시간(2026-11-04 홍TV님 - 코스 목록도 공단 시간)
        } catch (Exception e) {
            log.warn("[MOUNTAIN] 코스 조회 실패 {} - {}", str(peak, "id"), e.toString());
            return null;
        }
        return courses;
    }

    /**
     * 순수 함수 - 선이 이 산 정상(정상 · alt, Peaks.PASS_M 안)을 안 지나는 코스에 summit_off = 산 이름을 붙이고 뒤로(차례는 그대로).
     * 들머리 · 끝이 정상 2km 안이면 산 페이지에 들어오는데(near), 옆 봉우리로 가는 코스도 섞임 - /m/백운산(정선) 의 "백룡동굴 → 푯대봉" 은 정상에서 1,065m
     * (2026-11-20 홍TV님 "고쳐 줘"). passes(Steep.fill - 선이 지나는 산 id)가 없으면(점을 못 읽음) 그대로. 이름의 정상을 안 가는 summit_miss 는 이미 따로 표시.
     */
    static List<JsonObject> markOff(List<JsonObject> courses, JsonObject peak) {
        // 점검 14차 F1(2026-11-24): 정상 통제(대암산)는 Peaks.named 에서 빠져 passes 에 들 수 없음 - 모든 코스에 "정상에 안 감" 이 붙던 것을 건너뜀(⛔ 안내가 따로 있음)
        if (closedPin(peak)) return courses;
        // 점검 15차 A1 → 16차 G4(2026-11-29): 이름난 산도 Peaks.passTops 로 passes 에 들어 다른 산과 같게 봄(15차에 이름난 산을 건너뛰게 했더니 옆 봉우리 코스가 "정상까지" 로 섞였음)
        String id = MountainEn.id(peak), name = str(peak, "name");
        List<JsonObject> on = new ArrayList<>(), off = new ArrayList<>();
        for (JsonObject o : courses) {
            boolean miss = o.has("passes") && o.get("passes").isJsonArray() && !o.getAsJsonArray("passes").contains(new com.google.gson.JsonPrimitive(id))
                    && str(o, "summit_miss") == null;
            if (miss) o.addProperty("summit_off", name != null ? name : id);
            (miss ? off : on).add(o);
        }
        on.addAll(off);
        return on;
    }

    /** 국립공원 코스(knps-*)의 공식 오름 · 내림 시간 · 난이도(route_course_info)를 코스에 up_min · down_min · level 로 붙임. 표가 없으면 그대로. */
    private static void officialTimes(Connection c, List<JsonObject> courses) {
        List<Object> ids = new ArrayList<>();
        for (JsonObject o : courses) if (str(o, "course_id") != null && str(o, "course_id").startsWith(CourseQueries.INFO_PREFIX)) ids.add(str(o, "course_id"));
        if (ids.isEmpty()) return;
        try {
            JsonArray rows = Json.rows(c, "SELECT course_id, up_min, down_min, level FROM route_course_info WHERE course_id IN (" + String.join(",", java.util.Collections.nCopies(ids.size(), "?")) + ")", ids.toArray());
            java.util.Map<String, JsonObject> by = new java.util.HashMap<>();
            for (JsonElement e : rows) by.put(str(e.getAsJsonObject(), "course_id"), e.getAsJsonObject());
            for (JsonObject o : courses) {
                JsonObject r = by.get(str(o, "course_id"));
                if (r == null) continue;
                for (String k : new String[] {"up_min", "down_min", "level"}) if (r.has(k) && !r.get(k).isJsonNull()) o.add(k, r.get(k));
            }
        } catch (Exception e) {
            // 표 없음(DDL 전) - 어림 시간만
        }
    }

    /** 순수 함수 - 코스 편도 분: 국립공원 공식 시간(CoursePageServlet.officialMin - 더 긴 공식 구간 것은 뺌)이 있으면 그것, 없으면 공단 기준 어림(hoursOf). */
    static long minutesOf(JsonObject c) {
        int d = c.get("distance_m").getAsInt();
        Integer off = CoursePageServlet.officialMin(c, d);
        return off != null ? off : Math.round(hoursOf(d) * 60);
    }

    /** 순수 함수 - 코스 편도 시간 글: 공식 시간이면 "52분(공단)", 아니면 "1시간 8분". en - "52 min (park service)". */
    static String timeOf(JsonObject c, boolean en) {
        long m = minutesOf(c);
        boolean off = CoursePageServlet.officialMin(c, c.get("distance_m").getAsInt()) != null;
        String t = en ? (m >= 60 ? m / 60 + " h " : "") + m % 60 + " min" : (m >= 60 ? m / 60 + "시간 " : "") + m % 60 + "분";
        return off ? t + (en ? " (park service)" : "(공단)") : t;
    }

    /** 문답의 주차장 - 가장 가까운 코스 들머리 3km 안(전국주차장정보표준데이터, 파일이 없으면 null). */
    private static Integer parking(List<JsonObject> courses) {
        if (courses.isEmpty() || !courses.get(0).has("start_lat") || courses.get(0).get("start_lat").isJsonNull()) return null;
        int n = ParkingServlet.countNear(courses.get(0).get("start_lat").getAsDouble(), courses.get(0).get("start_lon").getAsDouble(), ParkingServlet.RADIUS_M);
        return n >= 0 ? n : null;
    }

    /**
     * 100대 명산 밖 이름난 산(2026-11-27 홍TV님 "사람들에게는 유명한 산인데 100대 명산에 안 들었다고 산 페이지에 없다는게 말이 돼? 만들어야지") -
     * data/mountains-more.json 의 peaks({id, name, summit, lat, lon}). mountains100.json 은 배치가 산림청 GPX 로 만드는 파일이라 따로 둠.
     * 높이는 100대와 같이 peak-elev.json(정상석 · 국토지리정보원 - 원문으로 확인한 것만). 정상 자리(lat · lon)가 없거나 우리나라 밖이면 뺌(지어내지 않음).
     */
    static final String MORE_FILE = "/data/mountains-more.json";

    static JsonArray readMore(jakarta.servlet.ServletContext ctx) {
        try (InputStream in = ctx.getResourceAsStream(MORE_FILE)) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() && e.getAsJsonObject().has("peaks") ? e.getAsJsonObject().getAsJsonArray("peaks") : new JsonArray();
        } catch (Exception e) {
            log.warn("[MOUNTAIN] mountains-more.json 못 읽음 - {}", e.toString());
            return new JsonArray();
        }
    }

    /** 순수 함수 - 100대 명산(hundred) 뒤에 이름난 산(more)을 붙인 새 목록. more 는 id · 정상 자리(우리나라 안)가 있고 100대와 id 가 겹치지 않는 것만, "more": true 를 붙임. */
    static JsonArray plusMore(JsonArray hundred, JsonArray more) {
        JsonArray out = new JsonArray();
        java.util.Set<String> ids = new java.util.HashSet<>();
        for (JsonElement e : hundred) {
            out.add(e);
            if (e.isJsonObject() && str(e.getAsJsonObject(), "id") != null) ids.add(str(e.getAsJsonObject(), "id"));
        }
        for (JsonElement e : more == null ? new JsonArray() : more) {
            if (!e.isJsonObject()) continue;
            JsonObject o = e.getAsJsonObject().deepCopy();
            String id = str(o, "id");
            if (id == null || !id.matches("[가-힣0-9()]{2,12}") || ids.contains(id)) continue;
            Double lat = num(o, "lat"), lon = num(o, "lon");
            if (lat == null || lon == null || lat < 33 || lat > 38.7 || lon < 124.5 || lon > 131) continue;
            if (str(o, "name") == null) o.addProperty("name", id);
            o.remove("height");   // GPS 높이는 100대(산림청 GPX)만 - 정상 자리 점검(summitOk)을 건너뜀
            o.addProperty("more", true);
            ids.add(id);
            out.add(o);
        }
        return out;
    }

    private static Double num(JsonObject o, String k) {
        JsonElement e = o.get(k);
        try {
            return e == null || e.isJsonNull() ? null : e.getAsDouble();
        } catch (RuntimeException x) {
            return null;
        }
    }

    /** 이름난 산(100대 밖)인가. */
    static boolean isMore(JsonObject peak) {
        return peak != null && peak.has("more") && peak.get("more").getAsBoolean();
    }

    /** 순수 함수 - 100대 명산만(영어 페이지 · 가까운 100대 명산 · 가파른 산 순위 · 철 칸은 100대만 - 이름난 산은 영어 이름 · 산림청 자료가 없음). */
    static JsonArray hundred(JsonArray all) {
        JsonArray out = new JsonArray();
        for (JsonElement e : all) if (!isMore(e.getAsJsonObject())) out.add(e);
        return out;
    }

    /** data/knps-close.json 의 공원 이름들(산 이름 · 공원 이름 - "가야산" 등). 못 읽으면 빈 것. */
    static java.util.Set<String> readCloseParks(jakarta.servlet.ServletContext ctx) {
        java.util.Set<String> out = new java.util.HashSet<>();
        try (InputStream in = ctx.getResourceAsStream("/data/knps-close.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            if (e != null && e.isJsonObject() && e.getAsJsonObject().has("parks") && e.getAsJsonObject().get("parks").isJsonObject())
                out.addAll(e.getAsJsonObject().getAsJsonObject("parks").keySet());
        } catch (Exception e) {
            // 안내 없이
        }
        return out;
    }

    /**
     * 순수 함수 - 산불예방 통제 안내 공원 이름(knps-close.json parks)과 산 id 가 같으면 "closePark"(16차 K5 - 화면이 공원 아닌 산 · 코스 모음에서도
     * 22KB 를 받고 나서야 공원인지 봤음, 100대 18곳만 맞음). 산 페이지 h1 의 data-park 로 나감.
     */
    static void withClosePark(JsonArray peaks, java.util.Set<String> parks) {
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            if (str(o, "id") != null && parks.contains(str(o, "id"))) o.addProperty("closePark", true);
        }
    }

    private JsonArray peaks() {
        JsonArray p = peaks;
        if (p != null) return p;
        try (InputStream in = getServletContext().getResourceAsStream("/data/mountains100.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            p = e != null && e.isJsonObject() && e.getAsJsonObject().has("peaks") ? e.getAsJsonObject().getAsJsonArray("peaks") : new JsonArray();
        } catch (Exception e) {
            log.warn("[MOUNTAIN] mountains100.json 못 읽음 - {}", e.toString());
            p = new JsonArray();
        }
        p = plusMore(p, readMore(getServletContext()));   // 100대 명산 밖 이름난 산(data/mountains-more.json, 2026-11-27 홍TV님 "만들어야지")
        withElev(p, readElev(getServletContext()));
        withInfo(p, readInfo(getServletContext()));
        withShorts(p, readShorts(getServletContext()));
        withLongText(p, readJsonObj(getServletContext(), "/data/long-text.json", "mountains"));   // 📖 긴 영상 해설 글로 읽기(2026-12-22)
        withFlights(p, readJsonVideos(getServletContext(), "/data/flights.json"));   // 🛩 3D 종주 영상(2026-11-23)
        JsonArray cu = readCurious(getServletContext());   // ▶ 산에서 궁금한 것(2026-11-27) - 코스 모음 칸 · 산 페이지 문답 한 목록
        withCurious(p, cu);
        curious = cu;
        withHero(p, readHero(getServletContext()));   // 맨 위 대표 사진(data/hero.json - 2026-11-21 "고급지게" 1번)
        JsonObject sea = readSeason(getServletContext());
        withSeason(p, sea);
        withFishing(p, readArray(getServletContext(), "/data/tidefly-points.json"));
        withClosePark(p, readCloseParks(getServletContext()));   // 산불예방 통제 안내가 있는 국립공원 산(16차 K5)
        season = sea;
        peaks = p;
        return p;
    }

    /** 웹앱 안 json 배열(없거나 못 읽으면 빈 것). */
    private static JsonArray readArray(jakarta.servlet.ServletContext ctx, String path) {
        try (InputStream in = ctx.getResourceAsStream(path)) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonArray() ? e.getAsJsonArray() : new JsonArray();
        } catch (Exception e) {
            log.warn("[MOUNTAIN] {} 못 읽음 - {}", path, e.toString());
            return new JsonArray();
        }
    }

    /** 바다 낚시 포인트가 이만큼(km, 정상에서 곧은 거리) 안이면 산 페이지에 잇는 줄. */
    static final double FISH_KM = 10;

    /**
     * 순수 함수(넘긴 산을 고침) - 정상에서 FISH_KM 안 가장 가까운 tidefly 포인트(data/tidefly-points.json)를 fish_near · fish_km 로(점검 10차 E5 -
     * 금산 · 미륵산 · 마니산 · 성인봉 등 바다 가까운 명산에서 tidefly 로).
     */
    static void withFishing(JsonArray peaks, JsonArray points) {
        for (JsonElement e : peaks) {
            JsonObject pk = e.getAsJsonObject();
            if (!pk.has("lat") || !pk.has("lon")) continue;
            String best = null;
            double bm = FISH_KM * 1000;
            for (JsonElement q : points) {
                JsonObject pt = q.getAsJsonObject();
                double m = distM(pk.get("lat").getAsDouble(), pk.get("lon").getAsDouble(), pt.get("lat").getAsDouble(), pt.get("lon").getAsDouble());
                if (m <= bm) { bm = m; best = pt.get("name").getAsString(); }
            }
            if (best != null) {
                pk.addProperty("fish_near", best);
                pk.addProperty("fish_km", Math.round(bm / 100) / 10.0);
            }
        }
    }

    /** 순수 함수 - 산 페이지 "🎣 가까운 낚시 포인트" 줄(없으면 ""). en - 영어 페이지. */
    static String fishLine(JsonObject peak, boolean en) {
        String n = str(peak, "fish_near");
        if (n == null) return "";
        String km = String.valueOf(peak.get("fish_km").getAsDouble());
        return "<p class=\"fishNear\">🎣 " + (en ? "Sea fishing nearby: " : "가까운 낚시 포인트 ") + "<a href=\"" + (en ? MountainEn.REL : REL) + "/tidefly.html?lang=" + (en ? "en" : "ko")
                + "&amp;q=" + esc(enc(n)) + "\">" + esc(n) + "</a> " + (en ? "· about " + km + " km - tides, wind and waves (tidefly)" : "· 약 " + km + "km - 물때 · 바람 · 파고(tidefly)") + "</p>";
    }

    /** data/series.json 의 groups(걷기 · 자전거 노선 - 목록 /m/) - 못 읽으면 빈 것. */
    private JsonArray seriesGroups() {
        JsonArray g = groups;
        if (g != null) return g;
        try (InputStream in = getServletContext().getResourceAsStream("/data/series.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            g = e != null && e.isJsonObject() && e.getAsJsonObject().has("groups") ? e.getAsJsonObject().getAsJsonArray("groups") : new JsonArray();
        } catch (Exception e) {
            log.warn("[MOUNTAIN] series.json 못 읽음 - {}", e.toString());
            g = new JsonArray();
        }
        groups = g;
        return g;
    }

    /** data/park-notes.json 의 parks - 못 읽으면 빈 것(이름은 DB 그대로). */
    private JsonObject parks() {
        JsonObject n = parks;
        if (n != null) return n;
        try (InputStream in = getServletContext().getResourceAsStream("/data/park-notes.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            n = e != null && e.isJsonObject() && e.getAsJsonObject().has("parks") ? e.getAsJsonObject().getAsJsonObject("parks") : new JsonObject();
        } catch (Exception e) {
            n = new JsonObject();
        }
        parks = n;
        return n;
    }

    /** 순수 함수 - park-notes 의 hide(코스 ID 그대로나 앞부분)인 코스는 빼고, 이름은 공유 카드와 같은 규칙(ShareServlet.noteName)으로. */
    static void names(List<JsonObject> courses, JsonObject parks) {
        courses.removeIf(c -> hidden(parks, str(c, "course_id")));
        for (JsonObject c : courses) c.addProperty("name", ShareServlet.noteName(parks, str(c, "course_id"), str(c, "name")));
    }

    static boolean hidden(JsonObject parks, String id) {
        if (parks == null || id == null) return false;
        for (String park : parks.keySet()) {
            JsonElement pe = parks.get(park);
            if (!pe.isJsonObject() || !pe.getAsJsonObject().has("hide") || !pe.getAsJsonObject().get("hide").isJsonArray()) continue;
            for (JsonElement k : pe.getAsJsonObject().getAsJsonArray("hide")) {
                String h = k.getAsString();
                if (id.equals(h) || id.startsWith(h + "-")) return true;
            }
        }
        return false;
    }

    /**
     * 순수 함수 - 산 찾기. id(지역이 붙은 "백운산(광양)")가 같으면 그것, 아니면 이름이 같은 산이 하나뿐일 때만. 없으면 null.
     * 2026-10-14 PC: 이름으로만 찾아 /m/백운산 이 광양만 · 지리산(통영)이 지리산과 겹쳤음.
     */
    static JsonObject find(JsonArray peaks, String name) {
        for (JsonElement e : peaks) if (name.equals(str(e.getAsJsonObject(), "id"))) return e.getAsJsonObject();
        List<JsonObject> same = byName(peaks, name);
        return same.size() == 1 ? same.get(0) : null;
    }

    static List<JsonObject> byName(JsonArray peaks, String name) {
        List<JsonObject> out = new ArrayList<>();
        for (JsonElement e : peaks) if (name.equals(str(e.getAsJsonObject(), "name"))) out.add(e.getAsJsonObject());
        return out;
    }

    /**
     * 순수 함수 - 산불조심기간 안내를 첫 설명(.lead) 바로 아래에 넣은 html(기간이 아니면 그대로). 2026-11-02 홍TV님 속도 점검:
     * 예전엔 mountain.js 가 kit-m.js 를 받은 뒤 넣어, 기간 중에는 코스 모음 · 산 페이지의 그 아래 칸이 통째로 한 줄(약 83px) 밀렸음(화면 밀림 CLS 0.2~0.7).
     * mountain.js 는 이미 있으면 넣지 않음(배포 직후 받아 둔 옛 html 은 예전처럼 스크립트가 넣음).
     */
    static String withFire(String html, long ms) {
        return withFire(html, ms, false);
    }

    /** en - 영어 산 페이지(/en/m/ - 2026-11-02 홍TV님 점검: 영어 화면에만 산불조심기간 안내가 없었음). */
    static String withFire(String html, long ms, boolean en) {
        String note = fireNote(ms, en);
        int i = html.indexOf("<p class=\"lead\">"), j = i < 0 ? -1 : html.indexOf("</p>", i);
        if (note.isEmpty() || j < 0) return html;
        return html.substring(0, j + 4) + "<p class=\"fire\">" + esc(note) + "</p>" + html.substring(j + 4);
    }

    /** 순수 함수 - 산불조심기간(봄 2/1 ~ 5/15 · 가을 11/1 ~ 12/15, 한국 날짜) 안내 글, 기간이 아니면 "". course-kit.js 의 fireNote 와 같은 글(en - 영어). */
    static String fireNote(long ms, boolean en) {
        java.time.LocalDate d = java.time.Instant.ofEpochMilli(ms).atZone(java.time.ZoneOffset.ofHours(9)).toLocalDate();
        int md = d.getMonthValue() * 100 + d.getDayOfMonth();
        String season = md >= 201 && md <= 515 ? "봄철" : md >= 1101 && md <= 1215 ? "가을철" : "";
        if (en) return season.isEmpty() ? "" : "🔥 " + ("봄철".equals(season) ? "Spring" : "Autumn")
                + " wildfire season - some trails are closed and fire or smoking on the mountain is banned. Check local signs and the park website.";
        return season.isEmpty() ? "" : "🔥 " + season + " 산불조심기간 - 일부 탐방로는 입산이 통제되고 산에서 불 · 담배는 금지입니다. 현지 안내판 · 공원 누리집을 확인하세요.";
    }

    /** 순수 함수 - 같은 이름 산 고르기. */
    static String choosePage(String name, List<JsonObject> same, String base) {
        StringBuilder b = new StringBuilder(head(name + " 등산코스", "100대 명산 " + name + " " + same.size() + "곳 - 지역을 고르세요.", base + "/m/" + enc(name), base));
        b.append(topBar("⛰️ " + esc(name), null)).append("<main><h1>").append(esc(name))
                .append(" 등산코스</h1><p class=\"lead\">100대 명산에 ").append(esc(name)).append("이 ").append(same.size()).append("곳 있습니다.</p><section><ul class=\"ms\">");
        for (JsonObject o : same) b.append("<li><a href=\"").append(REL).append("/m/").append(esc(enc(str(o, "id")))).append("\">").append(esc(str(o, "id"))).append("</a></li>");
        return b.append("</ul></section>").append(foot(base)).toString();
    }

    /**
     * 들머리 · 끝이 정상에서 NEAR_M 넘게 ~ FAR_M 안인 코스도 후보로(많아야 FAR_MAX 개) - 선이 정상을 지나면(through) 산 페이지에 넣음.
     * 2026-11-21 PC: /m/백운산(정선) - 동강자연휴양림에서 백운산 정상을 지나 되돌아오는 원점회귀(u-20261121-161922, 들머리가 정상에서 약 2.3km)가 빠졌음.
     * 산 페이지 DB 조회 칸(±0.05°)이 약 5.5km 라 FAR_M 은 그 안.
     */
    static final double FAR_M = 5000;
    static final int FAR_MAX = 20;

    /** 순수 함수 - 선이 이 산 정상을 지나는 코스만(Steep.fill 의 passes 에 이 산 id). passes 가 없으면(점을 못 읽음) 넣지 않음. 정상 통제(대암산)는 passes 에 없어 늘 빔. */
    static List<JsonObject> through(List<JsonObject> far, JsonObject peak) {
        com.google.gson.JsonPrimitive id = new com.google.gson.JsonPrimitive(MountainEn.id(peak));
        List<JsonObject> out = new ArrayList<>();
        for (JsonObject o : far) if (o.has("passes") && o.get("passes").isJsonArray() && o.getAsJsonArray("passes").contains(id)) out.add(o);
        return out;
    }

    /**
     * 순수 함수 - 홍TV님이 GPX 편집으로 올린 코스(course_id "u-")가운데 들머리 · 끝이 정상에서 NEAR_M 넘게 떨어지고 far 에 아직 없는 것.
     * 2026-11-25 홍TV님 "2번으로 해" - 덕유산 육구종주(육십령 → 향적봉 → 구천동, 30km)는 들머리 · 끝이 모두 정상 5km 밖이라 산 페이지에 없었음.
     * 산 페이지에는 선이 정상을 지날 때만(through) 넣음. DB 조회는 선의 둘레 사각형(MBRIntersects)이라 먼 들머리 종주도 rows 에 듦.
     */
    static List<JsonObject> mine(JsonArray rows, JsonObject peak, List<JsonObject> far) {
        List<double[]> tops = tops(peak);
        List<JsonObject> out = new ArrayList<>();
        for (JsonElement e : rows) {
            JsonObject c = e.getAsJsonObject();
            String id = str(c, "course_id");
            if (id == null || !id.startsWith("u-") || far.contains(c) || str(c, "name") == null) continue;   // 이름 없는 코스는 near 처럼 뺌(15차 A8)
            double d = Double.POSITIVE_INFINITY;
            for (double[] t : tops) d = Math.min(d, Math.min(gap(c, "end_lat", "end_lon", t), gap(c, "start_lat", "start_lon", t)));
            if (d > NEAR_M) out.add(c);
        }
        return out;
    }

    /** 순수 함수 - 정상(또는 alt)에서 nearM 안에 끝(또는 시작)이 있는 코스, 가까운 차례로 많아야 max 개. 비법정 · 비매칭 길은 뺌. */
    static List<JsonObject> near(JsonArray rows, JsonObject peak, double nearM, int max) {
        return near(rows, peak, -1, nearM, max);
    }

    /** minM 넘게(이미 near 에 든 것은 빼려고) ~ nearM 안. */
    static List<JsonObject> near(JsonArray rows, JsonObject peak, double minM, double nearM, int max) {
        List<double[]> tops = tops(peak);
        List<Object[]> hit = new ArrayList<>();
        for (JsonElement e : rows) {
            JsonObject c = e.getAsJsonObject();
            String n = str(c, "name");
            if (n == null || n.matches(".*(비매칭|비법정).*")) continue;
            double d = Double.POSITIVE_INFINITY;
            for (double[] t : tops) {
                d = Math.min(d, gap(c, "end_lat", "end_lon", t));
                d = Math.min(d, gap(c, "start_lat", "start_lon", t));
            }
            if (d > minM && d <= nearM) hit.add(new Object[] {c, d});
        }
        hit.sort(Comparator.comparingDouble(o -> (Double) o[1]));
        List<JsonObject> out = new ArrayList<>();
        for (Object[] o : hit) {
            if (out.size() >= max) break;
            out.add((JsonObject) o[0]);
        }
        return out;
    }

    /** 순수 함수 - 정상 자리 [lat, lon] 들: 정상과 두 번째 정상(alt). 산 페이지 코스 고르기(near)와 코스 페이지의 산 찾기(CoursePageServlet)가 함께 씀. */
    static List<double[]> tops(JsonObject peak) {
        List<double[]> tops = new ArrayList<>();
        tops.add(new double[] {peak.get("lat").getAsDouble(), peak.get("lon").getAsDouble()});
        if (peak.has("alt") && peak.get("alt").isJsonArray()) {
            for (JsonElement a : peak.getAsJsonArray("alt")) {
                JsonObject q = a.getAsJsonObject();
                if (q.has("lat") && q.has("lon")) tops.add(new double[] {q.get("lat").getAsDouble(), q.get("lon").getAsDouble()});
            }
        }
        return tops;
    }

    static double gap(JsonObject c, String la, String lo, double[] t) {
        if (!c.has(la) || c.get(la).isJsonNull() || !c.has(lo) || c.get(lo).isJsonNull()) return Double.POSITIVE_INFINITY;
        return distM(c.get(la).getAsDouble(), c.get(lo).getAsDouble(), t[0], t[1]);
    }

    /** 순수 함수 - 들머리 좌표 [lat, lon]: 코스 시작 · 끝 가운데 정상에서 먼 쪽(정상에서 시작하게 적힌 코스도 있음). 좌표가 없으면 null. */
    static double[] trailhead(JsonObject c, JsonObject peak) {
        double[] t = {peak.get("lat").getAsDouble(), peak.get("lon").getAsDouble()};
        double ds = gap(c, "start_lat", "start_lon", t), de = gap(c, "end_lat", "end_lon", t);
        if (ds == Double.POSITIVE_INFINITY && de == Double.POSITIVE_INFINITY) return null;
        boolean start = ds != Double.POSITIVE_INFINITY && !fromTop(c, peak);   // 따라가기의 &rev=1(upward)과 같은 쪽
        return start ? new double[] {c.get("start_lat").getAsDouble(), c.get("start_lon").getAsDouble()}
                : new double[] {c.get("end_lat").getAsDouble(), c.get("end_lon").getAsDouble()};
    }

    /** 시작이 끝보다 이만큼 넘게 정상에 가까워야 "정상에서 시작하게 적힌 코스"(원점회귀는 두 끝이 가까워 적힌 방향 그대로). */
    static final double FROM_TOP_M = 200;

    /**
     * 순수 함수 - 정상에서 시작하게 적힌 코스인지(시작이 끝보다 정상에 FROM_TOP_M 넘게 가까움). 두 끝 좌표가 다 있어야 true.
     * 시작이 정상 NEAR_M 안일 때만 - 2026-11-26 홍TV님 "남설악탐방지원센터 → … → 소공원 인데": 정상을 넘어 반대쪽으로 내려가는 종주(오색 → 대청봉 → 공룡능선 → 소공원)는
     * 들머리 오색이 소공원보다 정상에 가까울 뿐인데 뒤집혀 "소공원 → … → 남설악" 으로 보였음. 정상에서 시작하는 코스가 아니면 적힌 방향 그대로.
     */
    static boolean fromTop(JsonObject c, JsonObject peak) {
        double[] t = {peak.get("lat").getAsDouble(), peak.get("lon").getAsDouble()};
        double ds = gap(c, "start_lat", "start_lon", t), de = gap(c, "end_lat", "end_lon", t);
        return ds != Double.POSITIVE_INFINITY && de != Double.POSITIVE_INFINITY && ds <= NEAR_M && ds + FROM_TOP_M < de;
    }

    /**
     * 순수 함수 - 산 페이지에 보일 코스: 정상에서 시작하게 적힌 코스는 들머리부터 오르게 뒤집어 보임 - 오르막 · 내리막을 바꾸고 rev(따라가기 링크에 &rev=1).
     * 2026-11-03 코스 점검: 🚌 가는 길은 들머리(끝)로 가는데 따라가기는 정상에서 시작했고, 오르막 · 예상 시간 · 일출 출발 시각도 내려가는 쪽 값이었음. MountainEn 도 씀.
     */
    static List<JsonObject> upward(List<JsonObject> courses, JsonObject peak) {
        List<JsonObject> out = new ArrayList<>();
        for (JsonObject c : courses) {
            if (!fromTop(c, peak)) {
                out.add(c);
                continue;
            }
            JsonObject r = c.deepCopy();
            JsonElement up = c.get("ascent_m"), down = c.get("descent_m");
            r.remove("ascent_m");
            r.remove("descent_m");
            if (down != null) r.add("ascent_m", down);
            if (up != null) r.add("descent_m", up);
            String name = str(c, "name");
            if (name != null) r.addProperty("name", reverseName(name));   // 카드 이름도 따라가기 제목과 같은 쪽(2026-11-03 PC: 카드 "쌀바위대피소 → 상운산 → 덕현", 따라가기 "덕현 → …")
            r.addProperty("rev", true);
            out.add(r);
        }
        return out;
    }

    /**
     * 순수 함수 - 거꾸로 걸을 때 이름: "산 · A → B → C" → "산 · C → B → A". 화살표가 없으면 그대로.
     * 화면 course-kit.js 의 reverseName 과 " → " 규칙과 같음 - 따라가기가 &rev=1 로 열며 만드는 제목과 맞춤.
     */
    static String reverseName(String name) {
        int a = name.indexOf(" → ");
        if (a < 0) return name;
        int dot = name.lastIndexOf(" · ", a);
        String head = dot >= 0 ? name.substring(0, dot + 3) : "";
        List<String> parts = new ArrayList<>(Arrays.asList(name.substring(head.length()).split(" → ", -1)));
        Collections.reverse(parts);
        return head + String.join(" → ", parts);
    }

    /** 따라가기 링크 hash 에 붙일 거꾸로 표시(upward 가 뒤집은 코스만). 3D(index.html)는 &rev=1 을 이은 코스에만 써서 붙이지 않음 - 3D 는 적힌 방향 그대로 날아감. */
    static String revArg(JsonObject c) {
        return c.has("rev") ? "&amp;rev=1" : "";
    }

    /** 순수 함수 - 카카오맵 로드뷰(그 좌표 가까운 도로 사진). 키 없이 쓰는 링크(지도 URL - 로드뷰 바로가기). 2026-11-02 홍TV님. */
    static String kakaoRoad(double[] p) {
        return "https://map.kakao.com/link/roadview/" + String.format(Locale.ROOT, "%.6f,%.6f", p[0], p[1]);
    }

    /** 순수 함수 - 카카오맵 길찾기(도착 = 들머리, 출발은 카카오맵이 내 위치로). 키 없이 쓰는 링크. 2026-10-15 홍TV님. */
    /**
     * 순수 함수 - 🚗 티맵 길안내 자리(2026-11-09 홍TV님 - 따라가기에서 안드로이드 확인 뒤 산 · 코스 페이지에도). 처음엔 숨김:
     * tmap:// 은 휴대폰(티맵 앱)에서만 열려 js(course-kit tmapLinks - 산 페이지 mountain.js · 코스 페이지 course-page.js)가 휴대폰일 때만 주소를 넣고 보임.
     */
    static String tmapA(String name, double[] p, String cls) {
        return "<a class=\"" + cls + " tmap\" hidden data-name=\"" + esc(name) + "\" data-lat=\"" + String.format(Locale.ROOT, "%.6f", p[0])
                + "\" data-lon=\"" + String.format(Locale.ROOT, "%.6f", p[1]) + "\" target=\"_blank\" rel=\"noopener\">🚗 티맵</a>";
    }

    static String kakaoTo(String name, double[] p) {
        return "https://map.kakao.com/link/to/" + enc(name.replace(",", " ")) + String.format(Locale.ROOT, ",%.6f,%.6f", p[0], p[1]);
    }

    /**
     * data/peak-elev.json 의 elev {산 id: 공식 높이 m} - 없거나 못 읽으면 빈 것. mountains100.json 은 배치(routefly-batch mountains100)가 다시 만들므로
     * 공식 높이는 이 파일에 따로 둡니다(배치를 다시 돌려도 안 지워짐).
     */
    static JsonObject readElev(jakarta.servlet.ServletContext ctx) {
        try (InputStream in = ctx.getResourceAsStream("/data/peak-elev.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() && e.getAsJsonObject().has("elev") ? e.getAsJsonObject() : new JsonObject();   // {elev, src} 통째로(withElev)
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    /**
     * 순수 함수 - 산마다 공식 높이(elev)와 그 출처(elev_src)를 붙임(id 로 맞춤). file 은 peak-elev.json 통째({elev, src}) 또는 elev 만.
     * 출처 기준(2026-10-16 홍TV님): 정상석(stone) → 국토지리정보원(ngii) → 산림청 e-book(ebook, src 에 없으면 이것).
     */
    static void withElev(JsonArray peaks, JsonObject file) {
        JsonObject elev = file.has("elev") && file.get("elev").isJsonObject() ? file.getAsJsonObject("elev") : file;
        JsonObject src = file.has("src") && file.get("src").isJsonObject() ? file.getAsJsonObject("src") : new JsonObject();
        JsonObject top = file.has("top") && file.get("top").isJsonObject() ? file.getAsJsonObject("top") : new JsonObject();
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            String id = str(o, "id") != null ? str(o, "id") : str(o, "name");
            if (id == null || !elev.has(id) || !elev.get(id).isJsonPrimitive()) continue;
            if (top.has(id) && top.get(id).isJsonObject()) {   // 높이가 GPX 정상이 아닌 최고봉 것(도봉산 자운봉 - 2026-11-27)
                JsonObject t = top.getAsJsonObject(id);
                if (str(t, "name") != null) o.addProperty("top_name", str(t, "name"));
                if (str(t, "climb") != null) o.addProperty("climb_name", str(t, "climb"));
            }
            o.add("elev", elev.get(id));
            o.addProperty("elev_src", src.has(id) && src.get(id).isJsonPrimitive() ? src.get(id).getAsString() : "ebook");
        }
    }

    /** data/mountain-info.json 의 info {산 id: {code, reason, sub}}(산림청 명산등산로 - web.MountainInfoProbe all 이 만듦) - 없거나 못 읽으면 빈 것. */
    static JsonObject readInfo(jakarta.servlet.ServletContext ctx) {
        try (InputStream in = ctx.getResourceAsStream("/data/mountain-info.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() && e.getAsJsonObject().has("info") ? e.getAsJsonObject().getAsJsonObject("info") : new JsonObject();
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    /** 순수 함수 - 산마다 산림청 100대 명산 선정 이유(reason) · 부제(reason_sub)를 붙임(id 로 맞춤, 2026-11-07 전체 점검 17번 - 지어내지 않고 공공데이터로). */
    static void withInfo(JsonArray peaks, JsonObject info) {
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            String id = str(o, "id") != null ? str(o, "id") : str(o, "name");
            JsonElement v = id == null ? null : info.get(id);
            if (v == null || !v.isJsonObject() || str(v.getAsJsonObject(), "reason") == null) continue;
            o.addProperty("reason", str(v.getAsJsonObject(), "reason"));
            if (str(v.getAsJsonObject(), "sub") != null) o.addProperty("reason_sub", str(v.getAsJsonObject(), "sub"));
        }
    }

    /** data/hero.json 의 heroes {산 id: {src, w, h, credit, license, alt?}} - 없거나 못 읽으면 빈 것. */
    static JsonObject readHero(jakarta.servlet.ServletContext ctx) {
        try (InputStream in = ctx.getResourceAsStream("/data/hero.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() && e.getAsJsonObject().has("heroes") ? e.getAsJsonObject().getAsJsonObject("heroes") : new JsonObject();
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    /**
     * 순수 함수 - 쓸 수 있는 대표 사진이면 그대로, 아니면 null. 사진 파일은 img/hero/ 아래 영문 · 숫자 이름의 jpg(서버 공유 그림도 읽음),
     * 크기(w · h - 화면이 밀리지 않게), 출처(credit)가 꼭 있고, 공공누리 1유형(kogl1) · CC0(cc0)만 - 잘라 쓰므로 CC BY-SA(그대로만)는 안 씀.
     */
    static JsonObject heroOk(JsonElement e) {
        if (e == null || !e.isJsonObject()) return null;
        JsonObject h = e.getAsJsonObject();
        String src = str(h, "src"), credit = str(h, "credit"), lic = str(h, "license");
        if (src == null || !src.matches("img/hero/[a-z0-9-]{1,40}\\.jpg") || credit == null || credit.isBlank() || !("kogl1".equals(lic) || "cc0".equals(lic))) return null;
        try {
            if (h.get("w").getAsInt() <= 0 || h.get("h").getAsInt() <= 0) return null;
        } catch (Exception x) {
            return null;
        }
        return h;
    }

    /**
     * 순수 함수 - 산마다 대표 사진을 붙임(id 로 맞춤 - withShorts 와 같게). hero.json 의 값은 사진 하나({…}) 또는 여러 장([{…}, …], 2026-11-21 홍TV님
     * "3~5개를 놓고 랜덤으로") - 쓸 수 있는 것만 heroes 로, 첫 장은 hero(공유 그림 바탕 - 같은 링크에 늘 같은 그림).
     */
    static void withHero(JsonArray peaks, JsonObject heroes) {
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            String id = str(o, "id") != null ? str(o, "id") : str(o, "name");
            JsonElement v = id == null ? null : heroes.get(id);
            JsonArray ok = new JsonArray();
            if (v != null && v.isJsonArray()) for (JsonElement x : v.getAsJsonArray()) { if (heroOk(x) != null) ok.add(x); }
            else if (heroOk(v) != null) ok.add(v);
            if (ok.isEmpty()) continue;
            o.add("hero", ok.get(0));
            o.add("heroes", ok);
        }
    }

    /** 산 페이지 맨 위 대표 사진 칸 - 여러 장이면 열 때마다 하나를 무작위로(서버가 골라 보냄 - 화면에서 바꾸면 깜박이고 두 번 받음). */
    static String heroBlock(JsonObject peak, String rel, boolean en) {
        int n = peak.has("heroes") && peak.get("heroes").isJsonArray() ? peak.getAsJsonArray("heroes").size() : 1;
        return heroBlock(peak, rel, en, n > 1 ? java.util.concurrent.ThreadLocalRandom.current().nextInt(n) : 0);
    }

    /** 대표 사진 작은 판 가로(px) - img/hero/800/ 에 같은 이름(가로가 이보다 큰 사진만, MountainHeroTest 가 파일을 봄). */
    static final int HERO_SMALL_W = 800;

    /** 순수 함수 - 대표 사진의 작은 판 주소(img/hero/x.jpg → img/hero/800/x.jpg). */
    static String smallHero(String src) {
        return src.replaceFirst("^img/hero/", "img/hero/" + HERO_SMALL_W + "/");
    }

    /** 순수 함수 - 대표 사진 칸(사진이 없으면 ""). pick - heroes 의 몇 번째(없으면 hero). rel - 앱 뿌리 상대 주소. 출처는 그 사진의 것. */
    static String heroBlock(JsonObject peak, String rel, boolean en, int pick) {
        JsonArray all = peak.has("heroes") && peak.get("heroes").isJsonArray() ? peak.getAsJsonArray("heroes") : null;
        JsonObject h = all != null && pick >= 0 && pick < all.size() ? heroOk(all.get(pick)) : peak.has("hero") ? heroOk(peak.get("hero")) : null;
        if (h == null) return "";
        String alt = str(h, "alt") != null ? str(h, "alt") : (en ? MountainEn.name(peak) + " view" : MountainEn.id(peak) + " 풍경");
        int w = h.get("w").getAsInt();
        // 800px 판(img/hero/800/ - 크기만 줄인 것, 15차 D3): 화면에는 760px 까지라 폰은 작은 판을 받음(1600px 약 250KB → 약 100KB). 공유 그림은 원본
        String set = w > HERO_SMALL_W ? "\" srcset=\"" + rel + "/" + smallHero(str(h, "src")) + " " + HERO_SMALL_W + "w, " + rel + "/" + str(h, "src") + " " + w + "w\" sizes=\"(max-width: 760px) 100vw, 760px" : "";
        return "<figure class=\"hero\"><img src=\"" + rel + "/" + str(h, "src") + set + "\" width=\"" + w + "\" height=\"" + h.get("h").getAsInt()
                + "\" alt=\"" + esc(alt) + "\" fetchpriority=\"high\" decoding=\"async\"><figcaption>" + (en ? "Photo: " : "사진: ") + esc(str(h, "credit")) + "</figcaption></figure>";
    }

    /** data/shorts.json 의 videos {산 id: [{id, title}]}(홍TV님이 올린 유튜브 쇼츠, 2026-11-19) - 없거나 못 읽으면 빈 것. */
    static JsonObject readShorts(jakarta.servlet.ServletContext ctx) {
        try (InputStream in = ctx.getResourceAsStream("/data/shorts.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() && e.getAsJsonObject().has("videos") ? e.getAsJsonObject().getAsJsonObject("videos") : new JsonObject();
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    /** data/curious.json 의 videos [{id, title, sec, faq?}](산에서 궁금한 것 쇼츠, 2026-11-27) - 없거나 못 읽으면 빈 것. */
    static JsonArray readCurious(jakarta.servlet.ServletContext ctx) {
        try (InputStream in = ctx.getResourceAsStream("/data/curious.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() && e.getAsJsonObject().has("videos") ? e.getAsJsonObject().getAsJsonArray("videos") : new JsonArray();
        } catch (Exception e) {
            return new JsonArray();
        }
    }

    /** 순수 함수 - 산마다 궁금한 것 목록(curious)을 붙임 - 산 페이지 문답(faq)이 at 자리에 한 줄씩 넣음(목록이 비면 안 붙임). */
    static void withCurious(JsonArray peaks, JsonArray videos) {
        if (videos.size() == 0) return;
        for (JsonElement e : peaks) e.getAsJsonObject().add("curious", videos);
    }

    /** 순수 함수 - 궁금한 것 영상 하나의 유튜브 쇼츠 주소(ID 가 규칙에 맞지 않으면 null). */
    static String curiousUrl(JsonObject v) {
        String vid = str(v, "id");
        return vid != null && vid.matches("[A-Za-z0-9_-]{11}") ? "https://www.youtube.com/shorts/" + vid : null;
    }

    /**
     * 순수 함수 - 산 페이지 문답에 넣을 궁금한 것 줄들(at 자리가 맞는 것만): {물음, 답, 영상 주소, 영상 길이}. 2026-11-27 홍TV님 "그래 그렇게 하자" -
     * 쇼츠가 늘면 data/curious.json 에 한 줄씩만 더함. 물음의 {산} 은 산 이름.
     */
    static List<String[]> curiousQa(JsonObject peak, String name, String at) {
        List<String[]> out = new ArrayList<>();
        if (!peak.has("curious") || !peak.get("curious").isJsonArray()) return out;
        for (JsonElement e : peak.getAsJsonArray("curious")) {
            if (!e.isJsonObject() || !e.getAsJsonObject().has("faq") || !e.getAsJsonObject().get("faq").isJsonObject()) continue;
            JsonObject v = e.getAsJsonObject(), f = v.getAsJsonObject("faq");
            String q = str(f, "q"), a = str(f, "a"), url = curiousUrl(v);
            if (!at.equals(str(f, "at")) || q == null || a == null || url == null) continue;
            String len = v.has("sec") && v.get("sec").isJsonPrimitive() ? clock(v.get("sec").getAsDouble()) : null;
            out.add(new String[] {q.replace("{산}", name), a, url, len});
        }
        return out;
    }

    /**
     * 순수 함수 - 코스 모음(/m/) "▶ 산에서 궁금한 것" 칸(영상이 없으면 ""). 유튜브로 가는 링크만(새 창). 영상이 한국어라 /en/m/ 에는 넣지 않음.
     * 2026-11-27 홍TV님 "이 둘의 위치를 바꾸자" - 등산 칸 안(100대 · 이름난 산 아래)에서 산 · 길 목록 아래(전에 🧗 가파른 산 순위가 있던 자리)의 따로 접는 칸으로.
     */
    static String curiousGroup(JsonArray videos) {
        StringBuilder li = new StringBuilder();
        int n = 0;
        for (JsonElement e : videos) {
            if (!e.isJsonObject()) continue;
            JsonObject v = e.getAsJsonObject();
            String url = curiousUrl(v), title = str(v, "title");
            if (url == null || title == null) continue;
            String len = v.has("sec") && v.get("sec").isJsonPrimitive() ? clock(v.get("sec").getAsDouble()) : null;
            li.append("<li><a href=\"").append(url).append("\" target=\"_blank\" rel=\"noopener\">").append(esc(title)).append(len != null ? " <small>" + len + "</small>" : "").append(" ›</a></li>");
            n++;
        }
        if (n == 0) return "";
        return "<section id=\"curious\"><details class=\"fold kind\" name=\"kind\"><summary><span class=\"ft\">▶ 산에서 궁금한 것</span><span class=\"fs\">짧은 영상 " + n
                + "편</span><span class=\"fa\">▾</span></summary><div class=\"fb\"><ul class=\"ms\">" + li + "</ul></div></details></section>";
    }

    /** data/flights.json 처럼 {videos: {산 id: [...]}} 모양 파일의 videos - 없거나 못 읽으면 빈 것. */
    static JsonObject readJsonVideos(jakarta.servlet.ServletContext ctx, String path) {
        try (InputStream in = ctx.getResourceAsStream(path)) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() && e.getAsJsonObject().has("videos") ? e.getAsJsonObject().getAsJsonObject("videos") : new JsonObject();
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    /** 순수 함수 - 산마다 3D 종주 영상 목록(flights)을 붙임(id 로 맞춤 - withShorts 와 같게). */
    static void withFlights(JsonArray peaks, JsonObject videos) {
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            String id = str(o, "id") != null ? str(o, "id") : str(o, "name");
            JsonElement v = id == null ? null : videos.get(id);
            if (v != null && v.isJsonArray() && v.getAsJsonArray().size() > 0) o.add("flights", v.getAsJsonArray());
        }
    }

    /**
     * 순수 함수 - "🛩 3D 종주 영상" 칸(영상이 없으면 ""). 2026-11-23 홍TV님 - 홍TV님 GPS 기록으로 만든 3D 비행 영상(유튜브) 링크와 내 GPX 로 만드는 법 한 줄.
     * 쇼츠 칸처럼 유튜브로 가는 링크만(페이지에 영상을 심지 않음). 영어 페이지는 한국어 글자 영상이라고 적음.
     */
    static String flightBlock(JsonObject peak, boolean en) {
        if (!peak.has("flights") || !peak.get("flights").isJsonArray()) return "";
        StringBuilder b = new StringBuilder();
        for (JsonElement e : peak.getAsJsonArray("flights")) {
            if (!e.isJsonObject()) continue;
            JsonObject v = e.getAsJsonObject();
            String vid = str(v, "id"), title = str(v, "title");
            if (vid == null || !vid.matches("[A-Za-z0-9_-]{6,20}") || title == null) continue;
            String len = v.has("sec") && v.get("sec").isJsonPrimitive() ? clock(v.get("sec").getAsDouble()) : null;
            String km = v.has("km") && v.get("km").isJsonPrimitive() ? (v.get("km").getAsDouble() == Math.rint(v.get("km").getAsDouble()) ? "약 " + (long) v.get("km").getAsDouble() : String.valueOf(v.get("km").getAsDouble())) + "km" : null;
            b.append("<li><a href=\"https://www.youtube.com/watch?v=").append(vid).append("\" target=\"_blank\" rel=\"noopener\">").append(esc(title))
                    .append(str(v, "route") != null ? " - " + esc(str(v, "route")) : "").append(km != null ? " · " + km : "").append(len != null ? " (" + len + ")" : "").append(" ›</a>");
            String course = str(v, "course");   // 그 종주 코스 화면(영상 → 같은 코스 3D · 따라가기, 2026-11-23) - 한국어 /m/산 은 ../c/, 영어 /en/m/산 은 ../../c/
            if (course != null && CourseQueries.validId(course)) b.append(" · <a href=\"").append(en ? "../.." : REL).append("/c/").append(course).append("\">").append(en ? "▶ This trail" : "▶ 이 코스 보기").append("</a>");
            b.append("</li>");
        }
        if (b.length() == 0) return "";
        return "<section class=\"shorts flight\"><h2>" + (en ? "🛩 3D traverse video (Korean captions)" : "🛩 3D 종주 영상") + "</h2><ul class=\"tips\">" + b
                + "</ul><p class=\"src\">" + (en ? "Made from a GPS record with routefly 🛩 3D video - make one from your own GPX: 📒 My records → 📂 Open GPX → 🛩 3D video."
                        : "GPS 기록으로 routefly 🛩 3D 영상을 만들었습니다 - 내 GPX 로도 됩니다: 📒 내 기록 → 📂 GPX 열기 → 🛩 3D 영상.") + "</p></section>";
    }

    /** 순수 함수 - 산마다 쇼츠 목록(shorts)을 붙임(id 로 맞춤 - withInfo 와 같게). */
    static void withShorts(JsonArray peaks, JsonObject videos) {
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            String id = str(o, "id") != null ? str(o, "id") : str(o, "name");
            JsonElement v = id == null ? null : videos.get(id);
            if (v != null && v.isJsonArray() && v.getAsJsonArray().size() > 0) o.add("shorts", v.getAsJsonArray());
        }
    }

    /**
     * 순수 함수 - "▶ 이 산 이야기" 칸(쇼츠가 없으면 ""). 유튜브로 가는 링크만(새 창 - 페이지에 영상을 심지 않음: 첫 화면이 무거워지고 바깥 스크립트가 붙음).
     * 2026-11-19 홍TV님 "산 페이지에 영상 링크 달고". 영어 페이지는 한국어 영상이라고 적음.
     */
    static String shortsBlock(JsonObject peak, boolean en) {
        if (!peak.has("shorts") || !peak.get("shorts").isJsonArray()) return "";
        if (!en) {
            String story = storyBlock(peak.getAsJsonArray("shorts"));
            if (story != null) return story;
        }
        StringBuilder b = new StringBuilder("<section class=\"shorts\"><h2>").append(en ? "▶ Story of this mountain (in Korean)" : "▶ 이 산 이야기").append("</h2><ul class=\"tips\">");
        for (JsonElement e : peak.getAsJsonArray("shorts")) {   // 산 페이지에는 쇼츠 하나만(2026-12-14 홍TV님 "산 페이지에 쇼츠가 하나만 있으면 되지" - 두 번째부터는 AI 창구 /api/mcp 에만)
            if (b.indexOf("<li>") >= 0) break;
            JsonObject v = e.getAsJsonObject();
            String vid = str(v, "id");
            if (vid == null || !vid.matches("[A-Za-z0-9_-]{6,20}")) continue;
            b.append("<li><a href=\"https://www.youtube.com/shorts/").append(vid).append("\" target=\"_blank\" rel=\"noopener\">").append(esc(str(v, "title"))).append(" ›</a></li>");
        }
        return b.append("</ul></section>").toString();
    }

    /**
     * 순수 함수 - 한국어 "이 산 이야기" 예고 칸(2026-11-21 홍TV님 시안 docs/youtube/v2/mock-story-두타산.html 승인 - "동일 내용이면 느낌이 덜 온다"):
     * 영상 제목의 물음(? 까지)을 크게, 볼거리 이름만 늘어놓고(답은 영상에서), 큰 "영상으로 보기" 단추, 자료 기관. 첫 영상에 볼거리(sights)가 없거나 ID 가 이상하면 null(옛 링크 칸).
     * 길이(sec)는 확인된 영상만 - 없으면 길이를 적지 않음.
     */
    static String storyBlock(JsonArray shorts) {
        if (shorts.size() == 0 || !shorts.get(0).isJsonObject()) return null;
        JsonObject v = shorts.get(0).getAsJsonObject();
        String vid = str(v, "id"), title = str(v, "title");
        if (vid == null || !vid.matches("[A-Za-z0-9_-]{6,20}") || title == null || !v.has("sights") || !v.get("sights").isJsonArray()) return null;
        List<String> sights = new ArrayList<>();
        for (JsonElement e : v.getAsJsonArray("sights")) if (e.isJsonPrimitive() && !e.getAsString().isBlank()) sights.add(esc(e.getAsString()));
        if (sights.isEmpty()) return null;
        int q = title.indexOf('?');
        // 큰 글은 hook 이 있으면 그것(물음표 없는 제목 - 2026-11-22 홍TV님 "전부다 ? 가 있는 것 같아"), 없으면 제목의 ? 까지
        String hook = str(v, "hook") != null && !str(v, "hook").isBlank() ? str(v, "hook") : q > 0 ? title.substring(0, q + 1) : title;
        String len = v.has("sec") && v.get("sec").isJsonPrimitive() ? clock(v.get("sec").getAsDouble()) : null;
        StringBuilder b = new StringBuilder("<section class=\"shorts story\"><h2>이 산 이야기</h2><p class=\"hook\">").append(esc(hook)).append("</p><p>")
                .append(String.join(" · ", sights)).append(" - 그 이야기를 ").append(len != null ? len + " " : "짧은 ").append("영상에 담았습니다.</p>")
                .append("<a class=\"watch\" href=\"https://www.youtube.com/shorts/").append(vid).append("\" target=\"_blank\" rel=\"noopener\" title=\"").append(esc(title))
                .append("\">▶ 영상으로 보기").append(len != null ? " (" + len + ")" : "").append("</a>");
        // 긴 가로 영상(2026-12-01 홍TV님 - 서울 근교 산 1편 북한산 8분 20초): shorts.json 첫 영상의 long {id, title, sec} - 쇼츠 단추 옆에 하나 더, 처음부터 열림
        JsonObject lg = v.has("long") && v.get("long").isJsonObject() ? v.getAsJsonObject("long") : null;
        String lid = lg == null ? null : str(lg, "id");
        if (lid != null && lid.matches("[A-Za-z0-9_-]{6,20}")) {
            String llen = lg.has("sec") && lg.get("sec").isJsonPrimitive() ? clock(lg.get("sec").getAsDouble()) : null;
            b.append(" <a class=\"watch long\" href=\"https://www.youtube.com/watch?v=").append(lid).append("\" target=\"_blank\" rel=\"noopener\"")
                    .append(str(lg, "title") != null ? " title=\"" + esc(str(lg, "title")) + "\"" : "").append(">▶ 긴 영상으로 보기").append(llen != null ? " (" + llen + ")" : "").append("</a>");
        }
        // 블로그 글(2026-12-12 홍TV님 "추천한 데로 작업하자" - 단추 아래 링크 한 줄, 새 탭): 첫 영상의 blog 가 우리 티스토리 글 주소일 때만.
        // 새 블로그를 올리면 그 산 첫 영상에 blog 칸만 더하면 됨(tools docs/long/블로그/README.md). 긴 영상을 비공개로 돌려 long 은 모두 뺐음(같은 날)
        String blog = str(v, "blog");
        if (blogOk(blog))
            b.append("<p class=\"blog\"><a href=\"").append(blog).append("\" target=\"_blank\" rel=\"noopener\">📝 글로 읽기 - 블로그</a></p>");
        if (v.has("src") && v.get("src").isJsonArray()) {
            List<String> src = new ArrayList<>();
            for (JsonElement e : v.getAsJsonArray("src")) if (e.isJsonPrimitive()) src.add(esc(e.getAsString()));
            if (!src.isEmpty()) b.append("<p class=\"src\">자료: ").append(String.join(" · ", src)).append("</p>");
        }
        return b.append("</section>").toString();
    }

    /**
     * 순수 함수 - 산 이야기 블로그 글 주소로 받는 꼴인지. 우리 티스토리(1 ~ 13편, 숫자 글) 또는 2026-12-21 부터 블로그스팟
     * (홍TV님 "블로그 글은 블로그스팟(hong-tv.blogspot.com) 으로" - 글 주소 /yyyy/mm/이름.html, 14편부터). 다른 곳 · 다른 꼴은 false.
     */
    static boolean blogOk(String url) {
        return url != null && (url.matches("https://hongtv\\.tistory\\.com/\\d{1,6}")
                || url.matches("https://hong-tv\\.blogspot\\.com/20\\d\\d/(0[1-9]|1[0-2])/[a-z0-9_-]{1,120}\\.html"));
    }

    /** 순수 함수 - 영상 길이(초) → "2분 33초"(반올림, 1분이 안 되면 "45초"). 0 이하는 null. */
    static String clock(double sec) {
        long t = Math.round(sec);
        if (t <= 0) return null;
        return t >= 60 ? (t / 60) + "분" + (t % 60 > 0 ? " " + (t % 60) + "초" : "") : t + "초";
    }

    /**
     * 순수 함수 - 산 페이지 칸("<section …><h2>제목</h2>내용</section>")을 접는 칸으로: 제목을 누르면 펴고 접음, 같은 무리(name="msec" · class sec)는 하나만 펴짐
     * (2026-11-20 홍TV님 "좁혔다 펼 수 있게 해줘. 이들끼리는 서로 토글 되게" - 코스 · 벚꽃 · 단풍 시기 · 선정 이유 · 자주 묻는 질문 · 산행 안전 팁).
     * 접혀도 글은 페이지에 그대로(검색 로봇이 읽음). 이 꼴이 아니면 그대로 돌려줌. 모두 처음에는 접어 둠(코스도 - 2026-11-20 홍TV님 "접혀 두었다가 … 누르면 펴지게", #trails 링크 · 주소는 course-kit foldOne 이 폄).
     */
    static String foldSec(String html) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^<section([^>]*)><h2>(.*?)</h2>(.*)</section>$", java.util.regex.Pattern.DOTALL).matcher(html == null ? "" : html);
        if (!m.matches()) return html == null ? "" : html;
        return "<section" + m.group(1) + "><details class=\"fold sec\" name=\"msec\"><summary><h2 class=\"ft\">" + m.group(2)
                + "</h2><span class=\"fa\">▾</span></summary><div class=\"fb\">" + m.group(3) + "</div></details></section>";
    }

    /** data 의 JSON 에서 칸 하나(객체) - 없거나 못 읽으면 빈 것. */
    static JsonObject readJsonObj(jakarta.servlet.ServletContext ctx, String path, String key) {
        try (InputStream in = ctx.getResourceAsStream(path)) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() && e.getAsJsonObject().has(key) ? e.getAsJsonObject().getAsJsonObject(key) : new JsonObject();
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    /** 순수 함수 - 산마다 긴 영상 해설(longText {no, video, chapters})을 붙임(id 로 맞춤 - withShorts 와 같게). */
    static void withLongText(JsonArray peaks, JsonObject texts) {
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            String id = str(o, "id") != null ? str(o, "id") : str(o, "name");
            JsonElement v = id == null ? null : texts.get(id);
            if (v != null && v.isJsonObject()) o.add("longText", v);
        }
    }

    /**
     * 순수 함수 - 📖 "이 산 이야기 - 글로 읽기" 칸(해설이 없으면 ""). 「우리나라 산」 긴 영상 해설(원문으로 확인한 말만 쓴 대본, tools 저장소 docs/long)을
     * 장(이제 X입니다)마다 제목 · 문단으로. 2026-12-22 홍TV님 "1,2 둘 다 진행하자" - 애드센스 "가치가 별로 없는 콘텐츠" 뒤, 자동 자료만이 아닌 사람이 쓴 글.
     */
    static String longTextBlock(JsonObject peak, String name) {
        if (!peak.has("longText") || !peak.get("longText").isJsonObject()) return "";
        JsonObject t = peak.getAsJsonObject("longText");
        if (!t.has("chapters") || !t.get("chapters").isJsonArray()) return "";
        StringBuilder b = new StringBuilder("<section class=\"longText\"><h2>📖 ").append(esc(name)).append(" 이야기 - 글로 읽기</h2>");
        String vid = str(t, "video");
        b.append("<p class=\"dim\">「우리나라 산」").append(t.has("no") ? " " + t.get("no").getAsInt() + "편" : "").append(" 영상의 해설을 글로 옮겼습니다. 백과사전 · 국가유산청 · 산림청 같은 원문에서 확인한 내용만 담았고, 자료와 사진 출처는 영상 설명란에 있습니다.");
        if (vid != null && vid.matches("[A-Za-z0-9_-]{6,20}"))
            b.append(" <a href=\"https://www.youtube.com/watch?v=").append(vid).append("\" target=\"_blank\" rel=\"noopener\">▶ 영상으로 보기</a>");
        b.append("</p>");
        for (JsonElement ce : t.getAsJsonArray("chapters")) {
            if (!ce.isJsonObject()) continue;
            JsonObject c = ce.getAsJsonObject();
            if (str(c, "t") != null) b.append("<h3>").append(esc(str(c, "t"))).append("</h3>");
            if (c.has("p") && c.get("p").isJsonArray()) for (JsonElement pe : c.getAsJsonArray("p")) if (pe.isJsonPrimitive()) b.append("<p>").append(esc(pe.getAsString())).append("</p>");
        }
        return b.append("</section>").toString();
    }

    /** 순수 함수 - 산 페이지 "산림청이 고른 까닭" 칸(선정 이유가 없으면 ""). 출처를 함께. */
    static String reasonBlock(JsonObject peak, String name) {
        String r = str(peak, "reason");
        if (r == null || r.isBlank()) return "";
        String sub = str(peak, "reason_sub");
        return "<section class=\"why\"><h2>" + esc(name) + " - 산림청 100대 명산 선정 이유</h2>" + (sub != null ? "<p><b>" + esc(sub) + "</b></p>" : "")
                + "<p>" + esc(r) + "</p><p class=\"dim\">출처: 산림청 「명산등산로」(공공데이터포털)</p></section>";
    }

    /** data/season.json(기상청 날씨누리 단풍 · 철쭉 관측 - web.SeasonProbe 가 만듦, 2026-11-14) - 없거나 못 읽으면 빈 것. */
    static JsonObject readSeason(jakarta.servlet.ServletContext ctx) {
        try (InputStream in = ctx.getResourceAsStream("/data/season.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() ? e.getAsJsonObject() : new JsonObject();
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    /**
     * 철마다(2026-11-14 홍TV님 "1,2 번 해주고 … 제철에 보여주는 거야?"): season.json 의 칸 이름, 그림, 낱말, 두 날짜 이름, 자주 묻는 질문, 그 철의 달(처음 · 끝).
     * 진달래(azaleaNear)는 날씨누리가 아니라 API허브 계절관측 - 산에서 15km 안 도시 관측소 기준(web.SeasonProbe.azaleaNear), 관측소 이름 · 거리 · 평년 꽃 핌을 함께.
     * 벚꽃 · 진달래 3 ~ 4월(관측 3월 중순 ~ 4월 초) · 철쭉 4 ~ 6월(지리산 바래봉 4월 말 ~ 소백산 · 한라산 5월 말 관측) · 단풍 9 ~ 11월(설악산 시작 10월 초 ~ 두륜산 절정 11월 중순 관측).
     */
    static final String[][] SEASONS = {
            {"cherry", "🌸", "벚꽃", "꽃 핌", "활짝", "벚꽃은 언제 피나요?", "3", "4"},
            {"azaleaNear", "🌷", "진달래", "꽃 핌", "활짝", "진달래는 언제 피나요?", "3", "4"},
            {"azalea", "🌺", "철쭉", "꽃 핌", "활짝", "철쭉은 언제 피나요?", "4", "6"},
            {"foliage", "🍁", "단풍", "시작", "절정", "단풍 절정은 언제인가요?", "9", "11"}};

    /**
     * 순수 함수 - 산 페이지가 쓸 달: 코스 모음 철 칸(seasonFold)이 없으면 0(철 아님) - 산 페이지 "지금 철" 도 같은 날짜 규칙으로
     * (점검 10차 A8: 산 페이지는 달로만 봐 11월 20 ~ 30일에 코스 모음은 단풍 칸이 사라졌는데 산 페이지는 "지금 철" 로 날씨 위에 있었음).
     */
    static int seasonMonth(JsonArray peaks, JsonObject season, java.time.LocalDate today) {
        return seasonFold(peaks, season, today).isEmpty() ? 0 : today.getMonthValue();
    }

    static boolean inSeason(String[] k, int month) {
        return month >= Integer.parseInt(k[6]) && month <= Integer.parseInt(k[7]);
    }

    private static boolean isDay(String d) {
        return d != null && d.matches("\\d{4}-\\d{2}-\\d{2}");
    }

    /**
     * 순수 함수 - 산마다 기상청 관측 날짜를 붙임: &lt;칸&gt;_start · &lt;칸&gt;_peak. 철쭉 · 단풍은 산 id 로, 벚꽃은 관측장소에 mountain(산 id)이 있을 때만 그 산에.
     */
    static void withSeason(JsonArray peaks, JsonObject season) {
        for (String[] k : SEASONS) {
            JsonObject m = season.has(k[0]) && season.get(k[0]).isJsonObject() ? season.getAsJsonObject(k[0]) : new JsonObject();
            for (String key : m.keySet()) {
                if (!m.get(key).isJsonObject()) continue;
                JsonObject v = m.getAsJsonObject(key);
                String id = "cherry".equals(k[0]) ? str(v, "mountain") : key;
                JsonObject o = id == null ? null : byId(peaks, id);
                if (o == null) continue;
                for (String f : new String[] {"start", "peak"}) if (isDay(str(v, f))) o.addProperty(k[0] + "_" + f, str(v, f));
                if (str(v, "stn") != null && v.has("km") && v.get("km").isJsonPrimitive()) {   // 진달래 - 관측소 이름 · 거리 · 평년(MM-DD)
                    o.addProperty(k[0] + "_stn", str(v, "stn"));
                    o.addProperty(k[0] + "_km", v.get("km").getAsDouble());
                    if (str(v, "norm") != null && str(v, "norm").matches("\\d{2}-\\d{2}")) o.addProperty(k[0] + "_norm", str(v, "norm"));
                }
            }
        }
    }

    private static JsonObject byId(JsonArray peaks, String id) {
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            if (id.equals(str(o, "id") != null ? str(o, "id") : str(o, "name"))) return o;
        }
        return null;
    }

    /** "2025-10-23" → "2025년 10월 23일"(꼴을 확인한 값만 옴). */
    static String koDay(String d) {
        return d.substring(0, 4) + "년 " + Integer.parseInt(d.substring(5, 7)) + "월 " + Integer.parseInt(d.substring(8, 10)) + "일";
    }

    /** "2025-10-23" → "10월 23일". */
    static String koMonthDay(String d) {
        return Integer.parseInt(d.substring(5, 7)) + "월 " + Integer.parseInt(d.substring(8, 10)) + "일";
    }

    /** 순수 함수 - 한 철의 한 줄(예: "단풍 시작 2025년 10월 23일 · 절정 11월 5일"), 관측이 없으면 null. */
    static String seasonLine(JsonObject peak, String[] k) {
        String a = str(peak, k[0] + "_start"), z = str(peak, k[0] + "_peak");
        if (a == null && z == null) return null;
        String stn = str(peak, k[0] + "_stn"), norm = str(peak, k[0] + "_norm");
        String word = k[2] + (stn != null ? "(" + stn + " 관측소 · 산에서 약 " + Math.round(peak.get(k[0] + "_km").getAsDouble()) + "km)" : "");
        String days = a == null ? k[4] + " " + koDay(z) : z == null ? k[3] + " " + koDay(a)
                : k[3] + " " + koDay(a) + " · " + k[4] + " " + (a.substring(0, 4).equals(z.substring(0, 4)) ? koMonthDay(z) : koDay(z));
        return word + " " + days + (norm != null ? " · 평년 꽃 핌 " + Integer.parseInt(norm.substring(0, 2)) + "월 " + Integer.parseInt(norm.substring(3)) + "일" : "");
    }

    /** 순수 함수 - 그 산에 지금 철인 관측이 있나(있으면 산 페이지에서 칸을 위로 올림). */
    static boolean seasonNow(JsonObject peak, int month) {
        for (String[] k : SEASONS) if (inSeason(k, month) && seasonLine(peak, k) != null) return true;
        return false;
    }

    /**
     * 순수 함수 - 산 페이지 "벚꽃 · 철쭉 · 단풍 시기" 칸(기상청 관측이 없는 산은 ""). 늘 보이고(철 전에 찾아보는 사람 - 검색),
     * 지금 철인 줄에는 "지금 철" 을 붙임. 지난 관측이라고 분명히 적음 - 올해 예측이 아님.
     */
    static String seasonBlock(JsonObject peak, String name, int month) {
        StringBuilder li = new StringBuilder();
        String title = "";
        for (String[] k : SEASONS) {
            String line = seasonLine(peak, k);
            if (line == null) continue;
            li.append("<li>").append(k[1]).append(" ").append(esc(line)).append(inSeason(k, month) ? " <b class=\"now\">지금 철</b>" : "").append("</li>");
            title += (title.isEmpty() ? "" : " · ") + k[2];
        }
        if (li.length() == 0) return "";
        return "<section class=\"season\"><h2>" + esc(name) + " " + title + " 시기</h2><ul class=\"wl\">" + li + "</ul>"
                + "<p class=\"dim\">가장 최근 기상청 관측입니다(올해 예측이 아님). 해마다 며칠씩 앞뒤로 달라지고, 관측 자리(탐방로 입구 · 중턱 등)보다 높은 곳은 보통 단풍이 더 이르고 꽃은 더 늦습니다. "
                + (str(peak, "azaleaNear_stn") != null ? "진달래는 산 아래 도시 관측소 기준입니다(평년은 1991 ~ 2020년). " : "")
                + "출처: 기상청 날씨누리 「봄꽃 개화현황 · 유명산 단풍현황」(공공데이터포털)" + (str(peak, "azaleaNear_stn") != null ? " · 기상청 API허브 계절관측" : "") + "</p></section>";
    }

    /**
     * 순수 함수 - 코스 모음(/m/) 위쪽 칸: 지금 철인 것만(벚꽃 3 ~ 4월 · 철쭉 4 ~ 6월 · 단풍 9 ~ 11월), 지난 관측의 절정이 이른 차례.
     * 벚꽃은 기상청 13곳(도시 포함) 모두, 산과 이어지는 곳만 산 페이지로. 철이 아니면 "".
     * 펼친 채로 보이는 것은 지난 관측의 마지막 절정일(달 · 날)까지, 그 뒤 1주는 접힌 제목 한 줄, 그다음은 칸이 없음(철 끝 전이라도)
     * (2026-11-14 홍TV님 "1주일동안은 닫히고 1주일 후에는 사라지고" - 단풍은 11월 12일까지 펼침 · 19일까지 접힘 · 20일 사라짐).
     */
    /** 마지막 절정일 뒤 접힌 채로 두는 날 수. */
    static final int FOLD_KEEP_DAYS = 7;

    static String seasonFold(JsonArray peaks, JsonObject season, java.time.LocalDate today) {
        int month = today.getMonthValue();
        String mmdd = String.format("%02d-%02d", month, today.getDayOfMonth()), last = null;
        StringBuilder b = new StringBuilder();
        String title = "";
        for (String[] k : SEASONS) {
            if (!inSeason(k, month)) continue;
            List<String[]> rows = new ArrayList<>();   // {이름, 절정일, 산 id 또는 null}
            if ("cherry".equals(k[0])) {
                JsonObject m = season.has(k[0]) && season.get(k[0]).isJsonObject() ? season.getAsJsonObject(k[0]) : new JsonObject();
                for (String place : m.keySet()) {
                    JsonObject v = m.get(place).isJsonObject() ? m.getAsJsonObject(place) : new JsonObject();
                    String id = str(v, "mountain");
                    if (isDay(str(v, "peak"))) rows.add(new String[] {place, str(v, "peak"), id != null && byId(peaks, id) != null ? id : null});
                }
            } else {
                for (JsonElement e : peaks) {
                    JsonObject o = e.getAsJsonObject();
                    if (str(o, k[0] + "_peak") != null) rows.add(new String[] {str(o, "id") != null ? str(o, "id") : str(o, "name"), str(o, k[0] + "_peak"), str(o, "id") != null ? str(o, "id") : str(o, "name")});
                }
            }
            if (rows.isEmpty()) continue;
            rows.sort(Comparator.comparing((String[] r) -> r[1].substring(5)).thenComparing(r -> r[0]));   // 달 · 날로(진달래는 관측소마다 가장 최근 해가 다를 수 있음)
            String year = null;
            for (String[] r : rows) if (year == null || r[1].substring(0, 4).compareTo(year) > 0) year = r[1].substring(0, 4);
            String end = rows.get(rows.size() - 1)[1].substring(5);   // 달 · 날 차례의 끝 = 이 철의 마지막 절정일
            if (last == null || end.compareTo(last) > 0) last = end;
            // h2 - 코스 모음은 h1 바로 아래라 h3 이면 제목 단계를 건너뜀(점검 11차 D8)
            b.append("<h2>").append(k[1]).append(" ").append(k[2]).append(" ").append(k[4]).append(" 차례 <small>(").append(year).append("년 관측)</small></h2><ol class=\"ms season\">");
            for (String[] r : rows) {
                String label = esc(r[0]) + " <small>" + (r[1].startsWith(year) ? koMonthDay(r[1]) : koDay(r[1])) + "</small>";   // 다른 해 관측은 해를 붙임
                b.append("<li>").append(r[2] != null ? "<a href=\"" + REL + "/m/" + esc(enc(r[2])) + "\">" + label + "</a>" : "<span>" + label + "</span>").append("</li>");
            }
            b.append("</ol>");
            title += (title.isEmpty() ? "" : " · ") + k[1] + " " + k[2];
        }
        if (b.length() == 0) return "";
        java.time.LocalDate lastDay = java.time.LocalDate.of(today.getYear(), Integer.parseInt(last.substring(0, 2)), Integer.parseInt(last.substring(3)));
        if (today.isAfter(lastDay.plusDays(FOLD_KEEP_DAYS))) return "";
        return "<section id=\"season\"><details class=\"fold kind\"" + (mmdd.compareTo(last) <= 0 ? " open" : "") + "><summary><span class=\"ft\">" + title + " 때</span>"
                + "<span class=\"fs\">지금 철 - 지난해 절정 차례</span><span class=\"fa\">▾</span></summary><div class=\"fb\">" + b
                + "<p class=\"dim\">가장 최근 기상청 관측(올해 예측이 아님) - 해마다 며칠씩 다릅니다."
                + (b.indexOf("진달래") >= 0 ? " 진달래는 산에서 15km 안 도시 관측소 기준이라 산 위는 보통 더 늦습니다." : "")
                + " 출처: 기상청 날씨누리(공공데이터포털)" + (b.indexOf("진달래") >= 0 ? " · 기상청 API허브 계절관측" : "") + "</p></div></details></section>";
    }

    /** 순수 함수 - 높이 출처 이름(문답 · 점검 화면). en - 영어. */
    static String elevSource(JsonObject peak, boolean en) {
        String s = str(peak, "elev_src");
        if ("stone".equals(s)) return en ? "summit stone" : "정상석";
        if ("ngii".equals(s)) return en ? "National Geographic Information Institute" : "국토지리정보원";
        return en ? "Korea Forest Service, 100 Famous Mountains" : "산림청 100대 명산";
    }

    /** 코스 최고점에서 뺄 만큼 이 산 정상보다 높은 코스(m) - 다른 산 정상까지 가는 종주. */
    static final int TOP_OVER_M = 30;

    /**
     * 순수 함수 - 산 페이지 첫 줄 "코스 최고점": 코스 ele_max_m 가운데 가장 높은 것. 이 산 정상 높이(height)보다 {@link #TOP_OVER_M} 넘게 높은 코스는 뺌 -
     * 다른 산 정상을 지나는 종주라 이 산의 최고점이 아님(2026-11-27 PC: /m/도봉산 740m 인데 불수사도북 종주 u-20261115-225753 이 북한산 백운대 836m 를 지나 "코스 최고점 약 836m").
     * height 를 모르면 모두 봄. 남는 코스가 없으면 null(첫 줄에 안 씀).
     * "정상에 안 감"(summit_off · summit_miss) 코스도 뺌(2026-12-03 홍TV님 "추천대로 해" - /m/백운산(포천) 904m 인데 정상까지 가는 코스는 모두 도마치봉 937m 를 지나 빠지고
     * 무학봉 코스(정상에 안 감) 848m 가 "코스 최고점 약 848m" 로 남았음).
     */
    static Integer courseTop(List<JsonObject> courses, Integer height) {
        Integer top = null;
        for (JsonObject c : courses) {
            if (!c.has("ele_max_m") || c.get("ele_max_m").isJsonNull()) continue;
            if (str(c, "summit_off") != null || str(c, "summit_miss") != null) continue;
            int e = (int) Math.round(c.get("ele_max_m").getAsDouble());
            if (height != null && e > height + TOP_OVER_M) continue;
            top = top == null ? e : Math.max(top, e);
        }
        return top;
    }

    /**
     * 순수 함수 - 화면에 보일 정상 높이(m): mountains100.json 의 elev(공식 높이 - 산림청 100대 명산 · 국토지리정보원, 홍TV님 PC 가 자료에서 넣음)만.
     * height 는 GPX 의 GPS 높이라 20~35m 높게 나와(설악산 1,734 ↔ 1,708 - 2026-10-15 PC) 도장 자리 맞추기에만 씀. 없으면 null(높이를 안 보임).
     */
    static Integer elev(JsonObject peak) {
        JsonElement e = peak == null ? null : peak.get("elev");
        if (e == null || e.isJsonNull()) return null;
        try {
            return (int) Math.round(e.getAsDouble());
        } catch (RuntimeException x) {
            return null;
        }
    }

    /** 난이도 5단계 [한국어, 영어] - course-kit.js LEVELS 와 같음(공단 탐방로 안내판 범례). 2026-10-15 홍TV님. */
    static final String[][] LEVELS = {{"매우 쉬움", "Very easy"}, {"쉬움", "Easy"}, {"보통", "Moderate"}, {"어려움", "Hard"}, {"매우 어려움", "Very hard"}};   // 영어는 한국어 단계 그대로(2026-11-02 점검)
    static final double[] HOUR_STEPS = {1.5, 3, 5, 8}, ASC_STEPS = {300, 700, 1100, 1500}, STEEP_STEPS = {20, 28, 36, 46};

    /**
     * 순수 함수 - 등산 코스 난이도 0~4(routefly 기준) - 표준 시간 · 오르막 총량 · 가장 가파른 1km(Steep, 오르막 · 내리막) 가운데 높은 단계.
     * course-kit.js difficulty 와 같음. 거리가 없으면 -1. 셋 다 코스가 길어져도 줄지 않아 "길어지면 내려가지 않음"(2026-10-16 - 평균 경사는 내리막에 묽어졌음).
     */
    static int difficulty(int distM, Integer ascM, Double steepPct) {
        if (distM <= 0) return -1;
        double a = ascM == null ? 0 : ascM, h = distM / 1000.0 / 4 + a / 600;
        int base = Math.max(step(h, HOUR_STEPS), step(a, ASC_STEPS));
        // 가파름은 한 단계까지 올림(2026-10-16 PC: 문턱이 낮아 설악산 57 중 47 이 매우 어려움이었음). 다만 가장 가파른 1km 가 36% 이상이면
        // 짧아도 적어도 어려움(2026-10-18 홍TV님: 내장사 → 신선봉 2.2km · 1km 41% 가 보통). 매우 어려움은 시간 · 오르막(또는 어려움에서 한 단계)으로만
        if (steepPct == null) return base;
        int s = step(steepPct, STEEP_STEPS);
        return Math.max(base, Math.min(s, s >= 3 ? Math.max(base + 1, 3) : base + 1));
    }

    private static int step(double v, double[] steps) {
        int i = 0;
        while (i < steps.length && v >= steps[i]) i++;
        return i;
    }

    /** 순수 함수 - 난이도 표(코스 이름 옆). steep - 가장 가파른 1km 경사(%, 없으면 null). en - 영어. */
    static String levelChip(int distM, Integer ascM, Double steep, boolean en) {
        int lv = difficulty(distM, ascM, steep);
        return lv < 0 ? "" : "<i class=\"lv lv" + lv + "\">" + LEVELS[lv][en ? 1 : 0] + "</i>";
    }

    /**
     * 순수 함수 - 목록 줄의 난이도 칩: 공단 난이도(level)가 있으면 그것 하나, 없으면 어림(levelChip). 코스 페이지 · 따라가기 · 3D 와 같은 차례
     * (2026-11-07 전체 점검: 산 페이지만 어림 칩이라 같은 코스가 산 페이지 "쉬움" · 코스 페이지 "공단 보통" 으로 엇갈렸음).
     */
    static String chipFor(JsonObject c, int distM, Integer ascM, Double steep, boolean en) {
        String lv = str(c, "level");
        if (lv == null || lv.isBlank()) return levelChip(distM, ascM, steep, en);
        if (!en) return officialChip(lv);
        int k = officialLevel(lv);
        return "<i class=\"lv" + (k >= 0 ? " lv" + k : "") + "\" title=\"Korea National Park Service difficulty\">KNPS " + (k >= 0 ? LEVELS[k][1] : esc(lv.trim())) + "</i>";
    }

    /** 순수 함수 - 공단 난이도 글("보통(2.57)") → LEVELS 차례, 모르면 -1. course-kit.js officialLevel 과 같음. */
    static int officialLevel(String text) {
        // 띄어쓰기는 모두 빼고 견줌 - 공단은 "매우어려움" 으로 보냄(점검 11차 A8, 2026-11-16: 칩 색이 없고 영어 페이지에 한글이 나왔음)
        String t = text == null ? "" : text.replaceAll("\\(.*$", "").replaceAll("\\s+", "");
        for (int i = 0; i < LEVELS.length; i++) if (LEVELS[i][0].replace(" ", "").equals(t)) return i;
        return -1;
    }

    /** 순수 함수 - 공단 공식 난이도 표("공단 보통(2.57)"). 코스 페이지는 공단 난이도가 있으면 routefly 어림 대신 이것 하나(2026-11-03 홍TV님 점검). */
    static String officialChip(String level) {
        int k = officialLevel(level);
        return "<i class=\"lv" + (k >= 0 ? " lv" + k : "") + "\" title=\"국립공원공단 공식 난이도\">공단 " + esc(level.trim()) + "</i>";
    }

    /** 목록 줄의 steep_pct(Steep.fill) - 없으면 null. */
    static Double steep(JsonObject c) {
        return c.has("steep_pct") && !c.get("steep_pct").isJsonNull() ? c.get("steep_pct").getAsDouble() : null;
    }

    /** GPS 높이(height)는 공식 높이보다 보통 이만큼 높음(98곳 중앙값 +24.6m - 2026-10-16). */
    static final double GPS_BIAS_M = 25;
    /** GPS 높이 - 25 가 공식 높이와 이보다 많이 다르면 정상 자리가 실제 꼭대기가 아님. */
    static final double SUMMIT_TOL_M = 50;

    /**
     * 순수 함수 - 정상 자리(lat · lon · summit)가 공식 높이의 꼭대기와 같은 곳인가. GPS 높이 - 25 가 공식과 50m 넘게 다르면 아님.
     * 2026-10-16: 점봉산(곰배령 - 정상 입산통제) · 무등산(서석대) · 계룡산(관음봉)은 일부러 다른 곳, 두타산(청옥산 쪽) · 내연산(향로봉 ↔ 공식 높이 삼지봉) ·
     * 소요산 · 적상산은 확인할 곳. 아니면 그 자리에 공식 높이를 붙이지 않고(Peaks) 화면에 "정상 곰배령 1,426m" 처럼 쓰지 않음. 비교할 값이 없으면 true.
     */
    static boolean summitOk(JsonObject peak) {
        if (closed(peak) != null) return false;   // 정상 통제(대암산) - 도장 자리는 갈 수 있는 끝
        Integer official = elev(peak);
        if (official == null || !peak.has("height") || peak.get("height").isJsonNull()) return true;
        return Math.abs(peak.get("height").getAsDouble() - GPS_BIAS_M - official) <= SUMMIT_TOL_M;
    }

    /**
     * 순수 함수 - mountains100.json 의 hide(코스 ID 앞부분 목록)로 시작하는 코스를 뺀 목록. hide 가 없으면 그대로.
     * 점봉산(2026-12-02 홍TV님 "1 · 2번 모두 해 줘"): 정상 일대 특별보호구(산림청 "출입할 수 없다")로 가는 산림청 코스 frst-428104601-* 를 산 페이지에서 뺌.
     */
    static List<JsonObject> unhidden(List<JsonObject> courses, JsonObject peak) {
        if (peak == null || !peak.has("hide") || !peak.get("hide").isJsonArray()) return courses;
        List<String> pre = new ArrayList<>();
        for (JsonElement e : peak.getAsJsonArray("hide")) if (e.isJsonPrimitive() && !e.getAsString().isEmpty()) pre.add(e.getAsString());
        List<JsonObject> out = new ArrayList<>();
        for (JsonObject c : courses) {
            String id = str(c, "course_id");
            if (id == null || pre.stream().noneMatch(id::startsWith)) out.add(c);
        }
        return out;
    }

    /**
     * 정상이 통제이고 도장 자리(lat · lon)도 정상 판정에 쓰지 않는 산 - Peaks.named 에서 빼고 "정상에 안 감" 을 붙이지 않음(대암산).
     * pin_open(점봉산 2026-12-02): 정상은 통제지만 도장 자리 곰배령은 갈 수 있는 곳이라 passes · "정상에 안 감" 은 그 자리로 그대로 봄
     * (closed 만 두었더니 들머리가 먼 공단 곰배령 코스가 빠지고 · 옆 봉우리 코스가 "정상까지" 로 섞였음 - PC 운영 확인).
     */
    static boolean closedPin(JsonObject peak) {
        return closed(peak) != null && !(peak.has("pin_open") && peak.get("pin_open").isJsonPrimitive() && peak.get("pin_open").getAsBoolean());
    }

    /** mountains100.json 의 closed - 정상까지 못 가는 까닭(대암산 통제구역 - 2026-10-18), 없으면 null. */
    static String closed(JsonObject peak) {
        return peak != null && peak.has("closed") && peak.get("closed").isJsonPrimitive() ? peak.get("closed").getAsString() : null;
    }

    /** 순수 함수 - 높이와 함께 쓸 정상 이름(정상 자리가 꼭대기일 때만, 아니면 null). */
    static String topName(JsonObject peak) {
        if (str(peak, "top_name") != null) return str(peak, "top_name");   // 높이가 이 봉우리 것(peak-elev.json top - 도봉산 자운봉)
        return summitOk(peak) ? str(peak, "summit") : null;
    }

    /** 순수 함수 - 최고봉과 따로 적을 "오를 수 있는 정상"(peak-elev.json top.climb - 도봉산 신선대), 없으면 null. */
    static String climbName(JsonObject peak) {
        return str(peak, "climb_name");
    }

    /** 순수 함수 - 두 점 거리(m, 하버사인). */
    static double distM(double lat1, double lon1, double lat2, double lon2) {
        double r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    /** 순수 함수 - 한국어 산 페이지 아래 가까운 산: 100대 명산 NEARBY_MAX 곳 + 이름난 산 NEARBY_MAX 곳(60km 안, 16차 K11). 영어 페이지는 100대만. */
    static List<Object[]> nearbyBoth(JsonArray all, JsonObject peak) {
        JsonArray more = new JsonArray();
        for (JsonElement e : all) if (isMore(e.getAsJsonObject())) more.add(e);
        List<Object[]> out = new ArrayList<>(nearby(hundred(all), peak, NEARBY_MAX, NEARBY_M));
        out.addAll(nearby(more, peak, NEARBY_MAX, NEARBY_M));
        return out;
    }

    /** 순수 함수 - 이 산에서 maxM 안의 다른 100대 명산, 가까운 차례로 max 곳. 각 [산, 거리 m]. */
    static List<Object[]> nearby(JsonArray peaks, JsonObject peak, int max, double maxM) {
        double lat = peak.get("lat").getAsDouble(), lon = peak.get("lon").getAsDouble();
        List<Object[]> hit = new ArrayList<>();
        for (JsonElement e : peaks) {
            JsonObject o = e.getAsJsonObject();
            if (o == peak || (str(o, "id") != null && str(o, "id").equals(str(peak, "id"))) || !o.has("lat") || !o.has("lon")) continue;
            double d = distM(lat, lon, o.get("lat").getAsDouble(), o.get("lon").getAsDouble());
            if (d <= maxM) hit.add(new Object[] {o, d});
        }
        hit.sort(Comparator.comparingDouble(o -> (Double) o[1]));
        return hit.size() > max ? hit.subList(0, max) : hit;
    }

    /** 🏨 근처 숙소 자리(제휴 - 설정이 있을 때만 js/mountain.js · mountain-en.js 가 채움, 2026-10-29). data-name 은 한글 산 이름(숙소 검색어). */
    /**
     * 🏨 근처 숙소 찾기 칸(js/mountain.js · mountain-en.js 가 course-kit staySearch 로 붙임). value - 미리 채울 장소(산 페이지는 대표 들머리, 2026-10-30 홍TV님 "작업해"),
     * 누를 때만 찾음(바깥 호출을 아끼려고 저절로 찾지 않음).
     * 처음부터 펴 둠(코스 모음 /m/ - 2026-10-30 홍TV님 "처음부터 이렇게 검색 가능하게 펴놓자", 산 페이지도 2026-11-03 "코스 모음 처럼"). 펴 둔 칸은
     * 다른 칸을 펼 때 같이 접히지 않게 한 묶음(name="kind")에서 뺌. data-keep - 접어도 검색 칸은 제목 아래에 남음(course-kit staySearch).
     */
    static String staySearchBox(String value, boolean en) {
        // 산 · 코스 페이지(value 있음) 칸 제목은 그림 글자 없이(2026-11-21 홍TV님 "고급지게" 3번), 코스 모음(/m/) 메뉴 줄은 다른 줄처럼 🏨 그대로
        return "<section id=\"staySearch\"><details class=\"fold kind\" open data-keep=\"1\"><summary><span class=\"ft\">" + (value != null ? "" : "🏨 ") + (en ? "Find lodging near a place" : "근처 숙소 찾기") + "</span>"
                + "<span class=\"fs\">" + (en ? (value != null ? "Trailhead · county office · station" : "County office · station · terminal · mountain") : value != null ? "들머리 · 군청 · 역 이름으로" : "군청 · 역 · 산 이름으로")
                + "</span><span class=\"fa\">▾</span></summary><div class=\"fb\">"
                + "<form id=\"ssForm\" class=\"ssForm\" role=\"search\"><input id=\"ssQ\" type=\"search\" maxlength=\"30\"" + (value != null ? " value=\"" + esc(value) + "\"" : "")
                + (en ? " placeholder=\"e.g. 산청군청 (Korean name works best)\" aria-label=\"Place to find lodging near\"><button type=\"submit\">Search</button></form>"
                        : " placeholder=\"예: 산청군청\" aria-label=\"숙소를 찾을 장소 이름\"><button type=\"submit\">찾기</button></form>")
                + "<div id=\"ssOut\" aria-live=\"polite\"></div></div></details></section>";
    }

    /**
     * 산 페이지 숙소 찾기에 미리 채울 숙박 거점(2026-10-30 홍TV님 "작업해" - 운영 /api/place 로 카카오가 그 자리를 찾는 것을 하나씩 확인).
     * 코스 자료의 들머리 이름으로 고르면 제각각이라(남벽분 기점 · 관심사 등, PC 확인) 이름난 산만 표로 둠. 없는 산은 산 이름.
     */
    static final java.util.Map<String, String> STAY_BASE = java.util.Map.ofEntries(
            java.util.Map.entry("설악산", "설악산 소공원"), java.util.Map.entry("한라산", "한라산 성판악"), java.util.Map.entry("지리산", "지리산 중산리"),
            java.util.Map.entry("북한산", "북한산우이역"), java.util.Map.entry("속리산", "속리산 법주사"), java.util.Map.entry("오대산", "오대산 월정사"),
            java.util.Map.entry("덕유산", "무주구천동"), java.util.Map.entry("계룡산", "계룡산 동학사"), java.util.Map.entry("내장산", "내장산 내장사"),
            java.util.Map.entry("월출산", "월출산 천황사"), java.util.Map.entry("주왕산", "주왕산 대전사"), java.util.Map.entry("가야산", "가야산 해인사"),
            java.util.Map.entry("치악산", "치악산 구룡사"), java.util.Map.entry("태백산", "태백산 당골"), java.util.Map.entry("월악산", "월악산 덕주사"),
            java.util.Map.entry("무등산", "무등산 증심사"), java.util.Map.entry("팔공산", "팔공산 동화사"), java.util.Map.entry("소백산", "소백산 희방사"),
            java.util.Map.entry("주흘산", "주흘산 문경새재"), java.util.Map.entry("두륜산", "두륜산 대흥사"));

    /** 순수 함수 - 숙소 찾기에 미리 채울 말: 거점 표, 없으면 산 이름(지역 붙은 이름은 "백운산(광양)" → "광양 백운산" - 같은 이름 다른 산과 섞이지 않게). */
    static String stayPrefill(String id) {
        String b = STAY_BASE.get(id);
        if (b != null) return b;
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("^(.+)\\((.+)\\)$").matcher(id);
        return m.matches() ? m.group(2) + " " + m.group(1) : id;
    }

    /**
     * 🚗 쏘카 한 줄 자리(설정 partner.socar.url 이 있고 휴대폰일 때 mountain.js 가 채움, 2026-11-03) - 🏨 근처 숙소 찾기 칸 바로 아래
     * (2026-11-20 홍TV님 "쏘카는 제일 하단 근처 숙소 찾기 아래로", 전에는 코스 안내 글 아래). 코스가 있는 산만.
     */
    static final String SOCAR = "<p class=\"stays\" id=\"socar\" hidden></p>";

    /**
     * 🏨 근처 숙소 찾기 칸(산 페이지). "🏨 근처 숙소(트립닷컴) ›" 한 줄은 뺌(2026-11-03 홍TV님 - 찾기 칸에 트립닷컴 · 아고다 · 호텔스컴바인이 다 있음).
     * 코스 모음(/m/)처럼 검색 칸을 처음부터 펴 두고, 접어도 검색 칸은 남김(2026-11-03 홍TV님 "아래 검색 창만 남겨. 코스 모음 처럼"). 산 이름(숙박 거점)은 미리 채움.
     */
    static String staysBlock(JsonObject peak, boolean en) {
        return staySearchBox(stayPrefill(str(peak, "id") != null ? str(peak, "id") : str(peak, "name")), en);
    }

    /** 공식 소식 계정(2026-11-24 홍TV님 - 페이스북 페이지 "루트플라이 - routefly", 사용자 이름 routefly.kr. routefly 는 다른 계정이 쓰고 있었음). */
    static final String FACEBOOK = "https://www.facebook.com/routefly.kr";

    /** 순수 함수 - 코스 모음(/m/ · /en/m/) 첫 화면의 schema.org Organization(JSON-LD) - 이름 · 주소 · 로고 · 공식 계정(sameAs). */
    static String orgLd(String base) {
        JsonObject o = new JsonObject();
        o.addProperty("@context", "https://schema.org");
        o.addProperty("@type", "Organization");
        o.addProperty("name", "routefly");
        o.addProperty("alternateName", "루트플라이");
        o.addProperty("url", base + "/m/");
        o.addProperty("logo", base + "/img/icon-512.png");
        JsonArray same = new JsonArray();
        same.add(FACEBOOK);
        o.add("sameAs", same);
        return "<script type=\"application/ld+json\">" + new Gson().toJson(o) + "</script>";
    }

    /** 순수 함수 - 검색 엔진용 구조 정보(schema.org Mountain, JSON-LD). Gson 이 &lt; · &gt; 를 \u003c 로 바꿔 &lt;/script&gt; 로 끊기지 않음. */
    /** desc - 페이지 설명(없으면 null), image - 대표 사진(첫 장 hero, 쓸 수 있는 사진일 때만 - 15차 E9: 이미지 검색에도). */
    static String jsonLd(JsonObject peak, String name, String url, String desc) {
        JsonObject o = new JsonObject(), geo = new JsonObject();
        o.addProperty("@context", "https://schema.org");
        o.addProperty("@type", "Mountain");
        o.addProperty("name", name);
        o.addProperty("url", url);
        if (desc != null) o.addProperty("description", desc);
        JsonObject hero = peak.has("hero") ? heroOk(peak.get("hero")) : null;
        int m = url.indexOf("/en/m/") >= 0 ? url.indexOf("/en/m/") : url.indexOf("/m/");
        if (hero != null && m >= 0) o.addProperty("image", url.substring(0, m) + "/" + str(hero, "src"));
        geo.addProperty("@type", "GeoCoordinates");
        geo.addProperty("latitude", peak.get("lat").getAsDouble());
        geo.addProperty("longitude", peak.get("lon").getAsDouble());
        if (elev(peak) != null) geo.addProperty("elevation", elev(peak));   // 공식 높이만(GPS height 는 안 씀)
        o.add("geo", geo);
        // 경로 표시(BreadcrumbList) - 검색 결과에 "routefly › 100대 명산 코스 › 산" 으로(2026-10-29 점검)
        boolean en = url.contains("/en/m/");
        return "<script type=\"application/ld+json\">" + new Gson().toJson(o) + "</script>"
                + breadcrumb(new String[][] {{en ? "100 famous mountains" : isMore(peak) ? "등산 코스" : "100대 명산 코스", url.substring(0, url.lastIndexOf('/') + 1)}, {name, url}});
    }

    /** 순수 함수 - 경로 표시(schema.org BreadcrumbList, JSON-LD) - steps {이름, 주소} 차례대로. 산 페이지 · 코스 페이지(2026-11-07 전체 점검 4단계)가 함께 씀. */
    static String breadcrumb(String[][] steps) {
        JsonObject bc = new JsonObject();
        com.google.gson.JsonArray items = new com.google.gson.JsonArray();
        for (int i = 0; i < steps.length; i++) {
            JsonObject it = new JsonObject();
            it.addProperty("@type", "ListItem");
            it.addProperty("position", i + 1);
            it.addProperty("name", steps[i][0]);
            it.addProperty("item", steps[i][1]);
            items.add(it);
        }
        bc.addProperty("@context", "https://schema.org");
        bc.addProperty("@type", "BreadcrumbList");
        bc.add("itemListElement", items);
        return "<script type=\"application/ld+json\">" + new Gson().toJson(bc) + "</script>";
    }

    /**
     * 순수 함수 - 산 페이지 문답(있는 자료로만): 코스 수 · 가장 짧은 / 긴 코스, 정상 높이, 걸리는 시간, 주차장, 날씨 · 일출. 2026-10-15.
     * parking: 들머리 3km 안 주차장 수(null 이면 그 문답은 뺌).
     */
    static List<String[]> faq(JsonObject peak, String name, List<JsonObject> all, Integer parking) {
        List<String[]> out = new ArrayList<>();
        String summit = str(peak, "summit");
        List<JsonObject> courses = toSummit(all);   // 정상에 안 가는 옆 봉우리 코스는 빼고 셈(2026-11-21 PC: /m/백운산(정선) 문답이 푯대봉 코스를 "정상까지" 로 적었음)
        String goal = goal(peak);   // 정상 통제 산은 도장 자리 이름(점봉산 "곰배령" · 대암산 "대암산 정상") - 2026-12-02 홍TV님 "추천대로 진행해"
        if (courses.isEmpty() && !all.isEmpty())
            out.add(new String[] {name + " 등산코스는 몇 개인가요?", "정상까지 가는 코스는 아직 찾지 못했습니다. 둘레 코스 " + all.size() + "개는 정상에 가지 않으니 코스 칸의 ⚠ 표시를 보세요."});
        if (!courses.isEmpty()) {
            JsonObject lo = null, hi = null;
            double loH = Double.MAX_VALUE, hiH = -1;
            for (JsonObject c : courses) {
                double h = minutesOf(c);
                if (h < loH) { loH = h; lo = c; }
                if (h > hiH) { hiH = h; hi = c; }
            }
            out.add(new String[] {name + " 등산코스는 몇 개인가요?", goal + "까지 가는 코스 " + courses.size() + "개를 소개합니다. 가장 짧은 코스는 " + courseText(lo)
                    + (courses.size() > 1 ? ", 가장 긴 코스는 " + courseText(hi) : "") + "입니다."});
            // 내려오는 시간도 넣음(2026-11-03 홍TV님 - 안전): 코스는 정상에서 시작하거나 끝나는 편도라 같은 길로 되돌아오면 오르막 · 내리막이 서로 바뀜
            out.add(new String[] {name + " 등산은 몇 시간 걸리나요?", goal + "까지 편도 약 " + timeOf(lo, false)
                    + (courses.size() > 1 ? " ~ " + timeOf(hi, false) : "") + ", 같은 길로 내려오면 왕복 약 " + roundTrip(lo, false)
                    + (courses.size() > 1 ? " ~ " + roundTrip(hi, false) : "") + "입니다(" + RULE_KO + ")."});
            out.addAll(curiousQa(peak, name, "time"));   // ▶ 산에서 궁금한 것 - 등산 시간 아래 자리(data/curious.json at: time)
        }
        if (MountainServlet.elev(peak) != null)
            out.add(new String[] {name + " 높이는 얼마인가요?", (topName(peak) != null ? "정상 " + topName(peak) + "은" : name + "은") + " 해발 약 " + String.format(Locale.KOREA, "%,d", MountainServlet.elev(peak)) + "m 입니다(" + elevSource(peak, false) + ")."});
        if (MountainServlet.elev(peak) != null) out.addAll(curiousQa(peak, name, "height"));   // ▶ 정상석 · GPS 높이(2026-11-27) - 높이가 있는 산만
        if (parking != null)
            out.add(new String[] {name + " 주차장이 있나요?", parking > 0 ? "가장 가까운 코스 들머리 3km 안에 주차장 " + parking + "곳이 있습니다(전국주차장정보표준데이터). 요금 · 운영 시간은 현지에서 확인하세요."
                    : "가장 가까운 코스 들머리 3km 안에 등록된 주차장이 없습니다. 대중교통이나 더 먼 주차장을 알아보세요."});
        for (String[] k : SEASONS) {   // "가야산 단풍 절정은 언제인가요?" - 기상청 관측이 있는 산만(2026-11-14)
            String line = str(peak, k[0] + "_peak") != null ? seasonLine(peak, k) : null;
            if (line != null) out.add(new String[] {name + " " + k[5],
                    "가장 최근 기상청 관측은 " + line + "입니다. 해마다 며칠씩 달라지니 가기 전 날씨누리 현황을 확인하세요."});
        }
        out.add(new String[] {name + " 날씨와 일출 시간은?", "이 페이지의 '날씨 · 미세먼지 · 일출 · 일몰' 칸에서 오늘부터 10일 뒤까지의 날씨와 그 날 일출 · 일몰 시각을 볼 수 있습니다(기상청 · 에어코리아)."});
        return out;
    }

    /** 순수 함수 - 문답의 "○○까지" 자리: 정상 통제(closed) 산은 도장 자리 이름(summit - 점봉산 곰배령 · 대암산 "대암산 정상"), 아니면 "정상". */
    static String goal(JsonObject peak) {
        return closed(peak) != null && str(peak, "summit") != null ? str(peak, "summit") : "정상";
    }

    /** 순수 함수 - 이 산 정상까지 가는 코스만(옆 봉우리 summit_off · 이름의 정상을 안 가는 summit_miss 는 뺌). 문답(한국어 · 영어)이 씀. */
    /** 순수 함수 - 가파른 산 순위에 넣을 코스: 산 페이지와 같게 들머리부터(upward) · 정상에 안 가는 옆 봉우리 · 정상 미포함 코스는 뺌(15차 A4 - "정상까지 가는 코스" 인데 섞였음). */
    static List<JsonObject> steepInput(JsonObject peak, List<JsonObject> courses) {
        return toSummit(upward(courses, peak));
    }

    static List<JsonObject> toSummit(List<JsonObject> courses) {
        List<JsonObject> out = new ArrayList<>();
        for (JsonObject c : courses) if (str(c, "summit_off") == null && str(c, "summit_miss") == null) out.add(c);
        return out;
    }

    static Integer asc(JsonObject c) {
        return c.has("ascent_m") && !c.get("ascent_m").isJsonNull() ? c.get("ascent_m").getAsInt() : null;
    }

    /** 코스 안 내리막(m) - 없으면 null(2026-11-03). MountainEn 도 씀. */
    static Integer desc(JsonObject c) {
        return c.has("descent_m") && !c.get("descent_m").isJsonNull() ? c.get("descent_m").getAsInt() : null;
    }

    /** 순수 함수 - 같은 길로 되돌아오는 왕복 시간 글: 공식 오름 · 내림 시간이 둘 다 있으면 그 합, 아니면 거리 두 번(공단 기준은 오름 · 내림이 같음). en - "2 h 18 min". */
    static String roundTrip(JsonObject c, boolean en) {
        int d = c.get("distance_m").getAsInt();
        Integer up = CoursePageServlet.officialMin(c, d), down = c.has("down_min") && !c.get("down_min").isJsonNull() && up != null ? c.get("down_min").getAsInt() : null;
        if (up != null && down != null && down > 0) {
            long m = up + down;
            return en ? (m >= 60 ? m / 60 + " h " : "") + m % 60 + " min" : (m >= 60 ? m / 60 + "시간 " : "") + m % 60 + "분";
        }
        return en ? MountainEn.hours(d * 2) : hours(d * 2);
    }

    private static String courseText(JsonObject c) {
        return str(c, "name") + "(" + String.format(Locale.ROOT, "%.1fkm", c.get("distance_m").getAsInt() / 1000.0) + " · 약 " + timeOf(c, false) + ")";
    }

    /** 순수 함수 - 문답 구조 정보(schema.org FAQPage, JSON-LD). */
    static String faqLd(List<String[]> qa) {
        JsonObject o = new JsonObject();
        o.addProperty("@context", "https://schema.org");
        o.addProperty("@type", "FAQPage");
        JsonArray main = new JsonArray();
        for (String[] x : qa) {
            JsonObject q = new JsonObject(), a = new JsonObject();
            q.addProperty("@type", "Question");
            q.addProperty("name", x[0]);
            a.addProperty("@type", "Answer");
            a.addProperty("text", x[1]);
            q.add("acceptedAnswer", a);
            main.add(q);
        }
        o.add("mainEntity", main);
        return "<script type=\"application/ld+json\">" + new Gson().toJson(o) + "</script>";
    }

    /** 예상 시간 어림 기준 글(산 페이지 · 코스 페이지 설명). */
    static final String RULE_KO = "국립공원공단 기준 1km 에 34분, 쉬는 시간 포함";

    /**
     * 등산 1km 에 걸리는 분 - 국립공원공단 공식 탐방 시간과 같게(2026-11-04 홍TV님 "공단과 동일하게 해. 산에서 휴식 시간도 산행이라고 봐야지").
     * 운영 knps 코스 280개의 공단 오름 · 내림 시간(560개)을 견주니 경사 · 공단 난이도와 상관없이 1km 에 중앙 34분(오름 · 내림 시간도 266개가 같음) -
     * 예전 네이스미스 변형(시속 4km + 오르막 600m/h + 내리막 1,800m/h)은 공단보다 중앙 27% 빨랐음(20% 안 30% → 34분/km 는 89%).
     * course-kit.js KINDS.hike · trek 와 같은 값.
     */
    static final double MIN_PER_KM = 34;

    /** 순수 함수 - 등산 예상 시간(시간): 국립공원공단 기준 1km 에 MIN_PER_KM 분(쉬는 시간 포함). */
    static double hoursOf(int distanceM) {
        return distanceM / 1000.0 * MIN_PER_KM / 60;
    }

    /** 순수 함수 - 예상 시간 글 "2시간 18분"(hoursOf). */
    static String hours(int distanceM) {
        long m = Math.round(hoursOf(distanceM) * 60);
        return (m >= 60 ? m / 60 + "시간 " : "") + m % 60 + "분";
    }

    /** 코스 카드의 출처 · 만든 이 한 줄(작은 흐린 글 - 2026-11-01 홍TV님). 모르는 코스는 "". MountainEn 도 씀. */
    static String madeLine(String id, boolean en) {
        String t = CourseSource.line(CourseSource.of(id), en);
        return t.isEmpty() ? "" : "<small class=\"made\">" + esc(t) + "</small>";
    }

    /** 순수 함수 - 산 페이지. month - 지금 달(벚꽃 · 철쭉 · 단풍 칸을 지금 철이면 위로, 2026-11-14) - 철이 끝났으면 0({@link #seasonMonth}). */
    /**
     * "📐 이 산 GPX 만들기" - 이 산 자리에서 GPX 편집을 엶(?at=위도,경도, 2026-11-22 홍TV님 - 송산처럼 준비된 코스가 없는 길도 그려 쓰게).
     * 정상 좌표가 없으면 "".
     */
    static String studioHere(JsonObject peak) {
        if (peak == null || !peak.has("lat") || !peak.has("lon") || peak.get("lat").isJsonNull() || peak.get("lon").isJsonNull()) return "";
        String at = String.format(java.util.Locale.ROOT, "%.5f,%.5f", peak.get("lat").getAsDouble(), peak.get("lon").getAsDouble());
        return "<p class=\"studioHere\"><a href=\"" + REL + "/studio.html?at=" + at + "\">📐 이 산 GPX 만들기 <small class=\"dim\">지도에 길을 그려 내 코스로 - 등산로를 따라 이어 줌</small> ›</a></p>";
    }

    /** 순수 함수 - 산 코스들의 들머리 → /api/safety 의 more 값(SafetyServlet.moreOf, 없으면 null) - 여러 시도에 걸친 산의 특보(2027-01-01). */
    static String more(List<JsonObject> courses) {
        JsonArray a = new JsonArray();
        if (courses != null) for (JsonObject c : courses) a.add(c);
        return SafetyServlet.moreOf(a);
    }

    /** 날씨 칸(section#wx)에 붙일 data-m(산 열쇠 - js 가 /api/safety 에 m= 으로, 들머리는 서버가 적어 둔 것만 - PC-360), 들머리가 없으면 "". */
    static String moreAttr(JsonObject peak, List<JsonObject> courses) {
        String key = SafetyServlet.headKey(peak);
        return SafetyServlet.heads(key, more(courses)) == null ? "" : " data-m=\"" + esc(key) + "\"";
    }

    static String page(JsonObject peak, List<JsonObject> courses, List<Object[]> nearby, Integer parking, String base, int month) {
        courses = upward(courses, peak);   // 정상에서 시작하게 적힌 코스는 들머리부터(오르막 · 시간 · 문답 · 링크)
        String name = str(peak, "id") != null ? str(peak, "id") : str(peak, "name"), summit = str(peak, "summit");   // id = 지역 붙은 이름(백운산(광양))
        String url = base + "/m/" + enc(name);
        // 이름난 산(100대 밖)은 정상 높이가 아직 없으면 코스 최고점을 안 보임 - 옆 산으로 가는 종주를 거를 기준이 없어 정상보다 높게 나왔음(2026-11-27 PC: 사패산 740 · 불암산 610)
        Integer top = isMore(peak) && MountainServlet.elev(peak) == null ? null : courseTop(courses, MountainServlet.elev(peak));
        String title = name + " 등산코스 · 날씨 · 일출 일몰";
        String desc = name + (summit != null && !summit.equals(name) ? "(" + summit + ")" : "") + " 등산코스 " + courses.size() + "개 - 거리 · 오르막 · 예상 시간, "
                + "오늘 날씨와 일출 · 일몰. 3D 지형 위로 코스를 미리 날아 보고 핸드폰으로 따라 걷기.";
        // 영어 페이지는 100대 명산만 - 이름난 산은 English 링크 · hreflang 을 넣지 않음(점검 16차 G1: /en/m/<slug> 가 404 였음)
        String enPath = isMore(peak) ? null : "/en/m/" + Roman.slug(name);
        StringBuilder b = new StringBuilder(head(title, desc, url, base, enPath == null ? null : base + enPath, base + "/og/m/" + enc(name) + ".png"));   // 산마다 공유 그림(2026-10-15)
        b.append(topBar("⛰️ " + esc(name), enPath == null ? null : REL + enPath)).append("<main>");   // 위 줄(2026-12-06 - "‹ 코스 모음" 은 뺌, 펼친 칸은 코스 모음이 기억 RF.foldMemory)   // 펼친 칸은 코스 모음이 기억했다가 그대로(RF.foldMemory, 2026-11-24 홍TV님 - 전에는 ?open=peaks 로 늘 100대 명산을 펼쳤음)
        b.append("<h1").append(peak.has("closePark") ? " data-park=\"" + esc(name) + "\"" : "").append(">").append(esc(name)).append(" 등산코스</h1>");   // data-park - 산불예방 통제 안내를 받을 공원 산만(js/mountain.js, 16차 K5)
        Integer height = MountainServlet.elev(peak);
        b.append(jsonLd(peak, name, url, desc));
        String topNm = topName(peak);   // 정상 자리가 꼭대기가 아니면(점봉산 곰배령 등) 높이와 이름을 붙이지 않음(2026-10-16)
        String climb = climbName(peak);   // 최고봉과 오를 수 있는 정상이 다른 산(도봉산 자운봉 · 신선대 - 2026-11-27 홍TV님 "가 로 해")
        b.append("<p class=\"lead\">").append(isMore(peak) ? "이름난 산(100대 명산 밖)" : "산림청 100대 명산").append(topNm != null ? (climb != null ? " · 최고봉 " : " · 정상 ") + esc(topNm) : height != null ? " · 해발" : "")
                .append(height != null ? String.format(Locale.KOREA, " %,dm", height) : "")
                .append(climb != null ? " · 오를 수 있는 정상 " + esc(climb) : "")
                .append(topNm == null && summit != null && !summit.equals(str(peak, "name")) ? " · 도장 자리 " + esc(summit) : "")
                .append(top != null ? String.format(Locale.KOREA, " · 코스 최고점 약 %,dm", top) : "").append("</p>");
        if (closed(peak) != null) b.append("<p class=\"closedNote\">⛔ ").append(esc(closed(peak))).append("</p>");
        b.append(heroBlock(peak, REL, false));   // 대표 사진(data/hero.json, 2026-11-21 홍TV님 "고급지게" 1번) - 사진이 있는 산만
        // 코스 목록은 날씨 · 챙길 것 · 안전 · 숙소 칸 아래라 한 번에 내려가는 링크(2026-11-02 홍TV님 점검: 폰에서 코스를 찾느라 길게 밀었음).
        // 설명 바로 아래 - 날씨 칸 아래에 두었더니 화면이 그 아래 넣는 🎒 챙길 것에 밀려 첫 화면 밖으로 나갔음(점검 6차)
        b.append(shortsBlock(peak, false));   // ▶ 이 산 이야기(유튜브 쇼츠, data/shorts.json) - "코스 n개 바로 보기" 바로 위(2026-11-20 홍TV님 "바로 위로 옮겨줘", 전에는 선정 이유 아래)
        b.append(flightBlock(peak, false));   // 🛩 3D 종주 영상(data/flights.json, 2026-11-23) - 이 산 이야기 바로 아래
        if (!courses.isEmpty()) b.append("<p class=\"jump\"><a href=\"#trails\">🥾 코스 ").append(courses.size()).append("개 바로 보기 ↓</a></p>");
        b.append(APP_SLOT);   // 원스토어 띠도 첫 화면에(2026-11-10 홍TV님 "제일 아래에 있네") - foot 의 칸은 js 가 맨 앞 칸 하나만 채워 두 번 안 나옴
        boolean seasonUp = seasonNow(peak, month);   // 지금 철(그 산에 관측이 있는 벚꽃 · 철쭉 · 단풍)이면 칸을 첫 화면(날씨 칸 위)으로(2026-11-14 홍TV님 "제철에 보여주는 거야?")
        if (seasonUp) b.append(foldSec(seasonBlock(peak, name, month)));   // 철에도 접는 칸(제목은 위에 보임, 2026-11-20 "서로 토글")
        b.append("<section id=\"wx\" data-lat=\"").append(peak.get("lat").getAsDouble()).append("\" data-lon=\"").append(peak.get("lon").getAsDouble())
                .append("\"").append(moreAttr(peak, courses)).append("><h2>날씨 · 미세먼지 · 일출 · 일몰</h2><div class=\"days\" role=\"group\" aria-label=\"날짜 고르기\"></div><p class=\"dim\" id=\"wxBody\">오늘부터 며칠 뒤까지의 날씨 · 미세먼지 · 일출 · 일몰(기상청 · 에어코리아)을 이 칸에서 봅니다.</p></section>");
        // ⛑️ 오늘의 산행 안전(api/safety - 2026-10-18 홍TV님: 별거 별거와 같은 것을 산 페이지에도) - 정상 자리로, 보이면 받음(js/mountain.js)
        b.append("<section id=\"safe\"><h2>⛑️ 오늘의 산행 안전</h2><ul class=\"wl sfl\" id=\"sfList\"><li><span>기상특보 · 레이더 비구름 · 산불위험 · 자외선 · 가까운 응급실을 이 칸에서 봅니다.</span></li></ul>")
                .append("<h3>🏥 가까운 응급실</h3><ul class=\"wl\" id=\"sfEr\"></ul><p class=\"dim\">기상특보 · 레이더 비구름(15km 안 관측 지점, 10분마다) · 자외선은 기상청, 산불위험은 산림청, 응급실은 국립중앙의료원 자료(지역은 가장 가까운 응급실 주소로, 응급실이 안 잡히면 행정동으로 - 여러 시 · 도에 걸친 산은 코스 들머리 시 · 도의 특보도). 위급하면 <b>119</b>.</p></section>");
        b.append(Shelters.block(Shelters.current(), Shelters.ofPark(Shelters.current(), name), REL, false));   // 🏠 국립공원 대피소 · 예약(2026-11-19 홍TV님) - 대피소가 있는 산만
        // 🚻 산 둘레 화장실(2026-12-14 홍TV님 "두 개 진행해") - 대피소 아래, 접어 둔 칸(정상 10km 안 가까운 10곳 · 카카오맵 · 출처). AI 창구 toilet_near_mountain 과 같은 셈
        b.append(foldSec(Toilets.block(Toilets.current(), peak.has("lat") ? peak.get("lat").getAsDouble() : null, peak.has("lon") ? peak.get("lon").getAsDouble() : null, false)));
        // 🏨 근처 숙소 + 쏘카 - 모든 산을 날씨 · 안전 · 대피소 아래(위쪽)에. 예전에는 1박 산(한라산 · 설악산 · 지리산 · 성인봉 · 깃대봉)만 위, 나머지는 맨 아래였음
        // (2026-10-29) → 2026-11-21 홍TV님 "다른 산들도 한라산 처럼 위로 올려줘"
        b.append(staysBlock(peak, false)).append(courses.isEmpty() ? "" : SOCAR);
        b.append(fishLine(peak, false));   // 바다 가까운 산 → tidefly(점검 10차 E5)
        int trails0 = b.length();   // 코스 칸 - 아래 안내 글까지 한 칸으로 접음(foldSec - 처음에는 접어 둠, 🥾 코스 n개 바로 보기 ↓ 를 누르면 펴고 감, 2026-11-20 홍TV님)
        b.append("<section id=\"trails\"><h2>코스 ").append(courses.size()).append("개</h2>");
        if (courses.isEmpty()) b.append("<p class=\"dim\">정상까지 가는 코스를 찾지 못했습니다. <a href=\"").append(REL)
                .append("/hike.html?lang=ko&amp;q=").append(esc(enc(str(peak, "name") != null ? str(peak, "name") : name))).append("\">따라가기에서 ").append(esc(str(peak, "name") != null ? str(peak, "name") : name))
                .append(" 찾아보기</a>.</p>");   // 검색어를 넘김(점검 16차 K10 - 다시 적어야 했음, hike.js urlQuery)
        else {
            b.append("<ul class=\"cs\">");
            for (JsonObject c : courses) {
                String id = str(c, "course_id");
                int dist = c.get("distance_m").getAsInt();
                Integer asc = asc(c), down = desc(c);
                Double steep = steep(c);
                b.append("<li data-id=\"").append(esc(id)).append("\" data-name=\"").append(esc(str(c, "name"))).append("\" data-dist=\"").append(dist)
                        .append(asc != null ? "\" data-asc=\"" + asc : "").append(down != null ? "\" data-desc=\"" + down : "").append(steep != null ? "\" data-steep=\"" + steep : "")
                        .append(CoursePageServlet.officialMin(c, dist) != null ? "\" data-min=\"" + CoursePageServlet.officialMin(c, dist) : "")   // 공식 시간(일출 출발 - js/mountain.js)
                        .append("\"><b><a href=\"").append(REL).append("/c/").append(esc(id)).append("\">").append(esc(str(c, "name"))).append("</a> ")   // 코스 소개 페이지(2026-10-19 - 검색 로봇이 코스까지)
                        .append(chipFor(c, dist, asc, steep, false)).append("</b>").append(madeLine(id, false)).append("<span>")
                        .append(String.format(Locale.ROOT, "%.2fkm", dist / 1000.0))
                        .append(asc != null ? String.format(Locale.KOREA, " · 오르막 %,dm", asc) : "")
                        .append(" · 약 ").append(timeOf(c, false))
                        .append(str(c, "summit_miss") != null ? " · ⚠ " + esc(str(c, "summit_miss")) + " 정상 미포함" : "")   // 이름의 정상까지 안 가는 선(2026-10-30 코스 점검)
                        .append(str(c, "summit_off") != null ? " · ⚠ " + esc(str(c, "summit_off")) + " 정상에 안 감" : "")   // 이 산 정상을 안 지나는 옆 봉우리 코스(2026-11-20, markOff)
                        // 줄 정리(2026-11-21 홍TV님 "고급지게" 2번): 거리 · 오르막 · 시간 · 난이도만 보이고(각도 · 경사는 코스 페이지 /c/ 에), 단추는 따라가기 하나 + 나머지는 "더 보기"
                        .append("</span><div class=\"go\">")
                        .append("<a class=\"main\" href=\"").append(REL).append("/hike.html?lang=ko#c=").append(esc(id)).append(revArg(c)).append("&amp;m=").append(esc(enc(name))).append("\">따라가기</a>")   // m= - 따라가기의 ‹ 가 이 화면으로
                        .append("<details class=\"more\"><summary>더 보기</summary><div class=\"mo\">")
                        .append("<a href=\"").append(REL).append("/index.html?lang=ko#c=").append(esc(id)).append("&amp;m=").append(esc(enc(name))).append("\">fly(3D)</a>");
                double[] th = trailhead(c, peak);
                if (th != null) b.append("<a class=\"way\" href=\"").append(esc(kakaoTo(str(peak, "name") + " 들머리", th)))
                        .append("\" target=\"_blank\" rel=\"noopener\">🚌 가는 길</a>");   // 카카오맵 길찾기(대중교통 · 차)
                if (th != null) b.append(tmapA(str(peak, "name") + " 들머리", th, "way"));   // 🚗 티맵(휴대폰만, 2026-11-09)
                if (th != null) b.append("<a class=\"way kmap\" href=\"").append(esc(kakaoRoad(th)))
                        .append("\" target=\"_blank\" rel=\"noopener\" title=\"들머리 근처 실제 사진(카카오맵 로드뷰) - 처음 가는 입구를 미리\">로드뷰</a>");   // 2026-11-02 홍TV님
                b.append("</div></details></div></li>");   // 📈 고도 · ⚖️ 견주기도 js 가 .mo 에 넣음(course-kit boardButtons · cmp)
            }
            b.append("</ul>");
        }
        b.append(studioHere(peak));
        if (!courses.isEmpty()) b.append("<p class=\"dim\">☆ 를 누르면 그 코스를 찜(즐겨찾기)합니다(★). 찜한 코스는 따라가기 첫 화면 \"★ 찜한 코스\" 에 모여 바로 고를 수 있고, "
                + "다시 누르면 풀립니다. 이 핸드폰에만 저장됩니다(따라가기 📒 내 기록 → 💾 백업 저장으로 옮길 수 있음). "
                + "🚌 가는 길은 카카오맵에서 지금 자리부터 그 코스 들머리까지 대중교통 · 차 길찾기를 엽니다. "
                + "난이도(매우 쉬움 ~ 매우 어려움)는 걸리는 시간 · 오르막 총량으로 routefly 가 어림한 것이고(공단 공식 등급이 아님), 📈 고도를 누르면 공단 안내판처럼 구간별 경사를 봅니다.</p>");   // 2026-10-15 홍TV님
        b.append("<p class=\"dim\">예상 시간은 " + RULE_KO + "으로 어림한 코스 처음부터 끝까지의 값입니다(공단 공식 시간이 있는 국립공원 코스는 그 시간). 코스 자료는 참고용이니 현지 안내판 · 통제를 꼭 따르세요.</p></section>");
        String trails = b.substring(trails0);
        b.setLength(trails0);
        b.append(foldSec(trails));
        if (!seasonUp) b.append(foldSec(seasonBlock(peak, name, month)));   // 🌸 벚꽃 · 🌺 철쭉 · 🍁 단풍 시기 - 철이 아니면 여기(기상청 관측이 있는 산만, 2026-11-14 홍TV님 "만들어 보자")
        b.append(foldSec(reasonBlock(peak, name)));
        b.append(foldSec(longTextBlock(peak, name)));   // 📖 「우리나라 산」 해설 글로 읽기(data/long-text.json, 2026-12-22 홍TV님 "1,2 둘 다 진행하자" - 애드센스 "가치가 별로 없는 콘텐츠" 뒤 사람이 쓴 글)   // 산림청 선정 이유(data/mountain-info.json 이 있을 때만, 2026-11-07)
        // 광고 한 칸(설정이 있을 때만, 2026-10-28) - 코스 목록 다음 · 자주 묻는 질문 앞(2026-11-07 전체 점검 4단계: 맨 아래라 거의 안 보였음).
        // 코스 단추 · 따라가기와 붙지 않게 안내 글 뒤에, 한 페이지 한 칸만
        b.append(Ads.rails());   // PC 넓은 화면 양옆 광고 - 산 페이지도(2026-11-24 홍TV님 "넣어줘. 승인나면 구글 그 전에는 쿠팡으로"), 폰 · 앱은 없음 - 화면 양옆 고정이라 HTML 자리는 상관없음
        b.append(Ads.box("m"));
        List<String[]> qa = faq(peak, name, courses, parking);   // 자주 묻는 질문(2026-10-15 홍TV님 - 검색 결과에 문답으로)
        if (!qa.isEmpty()) {
            StringBuilder f = new StringBuilder("<section class=\"faq\"><h2>").append(esc(name)).append(" 자주 묻는 질문</h2><dl>");
            for (String[] x : qa) f.append("<dt>").append(esc(x[0])).append("</dt><dd>").append(esc(x[1]))
                    .append(x.length > 2 && x[2] != null ? " <a class=\"yt\" href=\"" + esc(x[2]) + "\" target=\"_blank\" rel=\"noopener\">▶ " + (x[3] != null ? x[3] + " 영상" : "영상") + "</a>" : "")   // 궁금한 것 쇼츠(curiousQa)
                    .append("</dd>");
            b.append(foldSec(f.append("</dl></section>").toString())).append(faqLd(qa));
        }
        b.append(foldSec(tips()));
        // 가까운 100대 명산(2026-10-15) - 다음 산행 고르기 · 산 페이지끼리 잇기, 가까운 이름난 산(점검 16차 K11 - 이름난 산 133쪽은 코스 모음 한 곳에서만 링크를 받았음)
        for (boolean more : new boolean[] {false, true}) {
            StringBuilder li = new StringBuilder();
            for (Object[] n : nearby) {
                JsonObject o = (JsonObject) n[0];
                if (isMore(o) != more) continue;
                li.append("<li><a href=\"").append(REL).append("/m/").append(esc(enc(str(o, "id")))).append("\">").append(esc(str(o, "id")))
                        .append(" <small>").append(Math.round((Double) n[1] / 1000)).append("km</small></a></li>");
            }
            if (li.length() > 0) b.append("<section><h2>").append(more ? "가까운 이름난 산" : "가까운 100대 명산").append("</h2><ul class=\"ms\">").append(li).append("</ul></section>");
        }
        b.append(foot(base, enPath == null ? null : REL + enPath));
        return b.toString();
    }

    /**
     * 순수 함수 - 화면 위 줄(.rfBar - css/nav.css, ☀ · 가 · EN 단추는 js/nav.js fillBars). 산악회 방 · 따라가기 · 내 기록과 같은 줄(2026-12-06 홍TV님 "산 페이지 · 코스 페이지도 같은 줄로").
     * title - 이스케이프한 제목(이모지 + 짧은 이름), other - 짝 말 페이지 상대 주소(없으면 null - EN / 한 단추 없음). 예전 "‹ 코스 모음" · "‹ 산" 링크는 뺌(공통 메뉴 탭).
     */
    static String topBar(String title, String other) {
        return "<div class=\"rfBar\" data-rfbar=\"theme text\"" + (other != null ? " data-rfbar-lang=\"" + esc(other) + "\"" : "") + "><span class=\"rfBarTitle\">" + title + "</span></div>";
    }

    /** 첫 단계(등산 · 걷기 · 자전거) - series.js KINDS 와 같음. */
    static final String[][] KINDS = {{"hike", "⛰️ 등산"}, {"walk", "🥾 걷기"}, {"bike", "🚴 자전거"}};

    /**
     * 순수 함수 - 코스 모음 첫 화면 검색칸(2026-11-07 전체 점검 2단계 - 100곳 넘는 목록을 펼쳐 찾던 것을 이름으로).
     * 스크립트 없이도 따라가기 검색(hike.html?q=)으로 가고, js/mountain.js · mountain-en.js 는 목록에 있는 산 이름이면 그 산 페이지로 보냄.
     */
    /**
     * 💬 코스 모음 물어보기 칸(한국어 /m/ 만, 2027-01-01) - 유료 AI 없이 Ask 가 질문의 산 이름과 낱말로 AI 창구(PlayMCP)와 같은 도구를 골라 같은 답 글.
     * 스크립트가 있어야 쓰므로 hidden 으로 두고 js/mountain.js 가 엶. 예시는 PlayMCP 안내 카드와 같은 질문.
     */
    // 펴고 접는 칸(2027-01-01 홍TV님 "펴지고 접히고 하게 해줘") - 처음은 펴 둠, 접으면 이 기기에 기억(mountain.js rf-ask-fold). data-keep - 다른 칸을 펴도 같이 접히지 않음(course-kit foldOne)
    static final String ASK_BOX = "<section id=\"ask\" hidden><details class=\"fold askFold\" open data-keep=\"1\"><summary><span class=\"ft\">💬 산에 대해 물어보기</span>"
            + "<span class=\"fs\">안전 · 날씨 · 코스 · 주차 · 화장실 …</span><span class=\"fa\">▾</span></summary><div class=\"fb\"><form class=\"mSearch askForm\" role=\"search\">"
            + "<input type=\"search\" name=\"q\" maxlength=\"" + Ask.MAX + "\" enterkeyhint=\"send\" autocomplete=\"off\" required aria-label=\"산에 대해 물어보기\" placeholder=\"💬 예: 지리산 오늘 산행 안전해?\">"
            + "<button type=\"submit\">묻기</button></form>"
            + "<p class=\"askEx\">" + askEx("지리산 오늘 산행 안전해?") + askEx("설악산 날씨 어때?") + askEx("이번 주말 날씨 좋은 산은?") + askEx("북한산 둘레 화장실 어디 있어?") + askEx("레이더 비가 뭐야?") + "</p>"
            + "<div id=\"askOut\" class=\"askOut\" aria-live=\"polite\" hidden></div>"
            + "<p class=\"dim askNote\">질문의 산 이름과 낱말(안전 · 날씨 · 비 · 코스 · 주차 · 숙소 · 식당 · 대피소 · 꽃 · 단풍 · 화장실 …)로 답을 고릅니다. AI 가 아니라 routefly 가 받아 둔 기상청 · 산림청 · 공공데이터 값입니다. 위급하면 119.</p></div></details></section>";

    private static String askEx(String q) {
        return "<button type=\"button\" class=\"askQ\">" + q + "</button>";
    }

    static String searchForm(boolean en) {
        return "<form class=\"mSearch\" role=\"search\" action=\"" + (en ? MountainEn.REL : REL) + "/hike.html\" method=\"get\">"
                + "<input type=\"hidden\" name=\"lang\" value=\"" + (en ? "en" : "ko") + "\">"
                + "<input type=\"search\" name=\"q\" maxlength=\"40\" enterkeyhint=\"search\" autocomplete=\"off\" required aria-label=\""
                + (en ? "Search mountains and trails" : "산 · 코스 · 낚시 포인트 · 고기 이름으로 찾기") + "\" placeholder=\""
                // 2026-11-15 홍TV님 "여기는 어떻게 넣지?" - 낚시(tidefly) 찾기도 되어 예에 고기 이름. 360px 폰 칸(228px)에 들게 짧게(171px)
                + (en ? "Mountain or trail (e.g. Seoraksan)" : "예: 지리산, 설악산, 대진항, 쭈꾸미, 광어") + "\">"
                + "<button type=\"submit\">" + (en ? "Search" : "찾기") + "</button></form>";
    }

    /**
     * 순수 함수 - 목록(/m/). 2026-10-15 홍TV님: 도장 · 완주(series.html)처럼 등산 · 걷기 · 자전거 접는 칸, 걷기 · 자전거도.
     * 등산 › 100대 명산은 산 페이지로, 그 밖(백두대간 · 정맥 · 국가숲길 · 코리아둘레길 · 국토종주 자전거길)은 노선 안내도(route.html)로.
     * 접는 칸은 &lt;details&gt; - 스크립트 없이 열리고 검색 엔진도 안을 읽음. groups 는 data/series.json 의 groups(못 읽으면 빈 것).
     * steep - 🧗 가파른 산 순위 칸(SteepRank.html, 없으면 ""). 접는 칸들 아래 · 안전 팁 위.
     * seasonHtml - 지금 철 칸(seasonFold, 철이 아니면 ""). 검색칸 바로 아래 - 철에만 나와 첫 화면에(2026-11-14).
     * (인자가 적은 겹 메서드는 테스트만 불러 지움 - 점검 10차 G1)
     */
    /** 순수 함수 - 코스 모음 "⛰️ 이름난 산" 칸(100대 명산 밖, 2026-11-27 홍TV님) - 가나다 차례로 산 페이지(/m/산). */
    /** 이름난 산 칸의 시 · 도 차례(2026-11-27 - 130곳이 넘어 시 · 도별로 나눔). 이 밖(region 없음 등)은 맨 뒤 "그 밖". */
    static final List<String> REGIONS = List.of("서울", "경기", "인천", "강원", "대전", "세종", "충북", "충남", "대구", "경북", "부산", "울산", "경남", "전북", "전남광주", "제주");   // 광주 · 전남은 전남광주로 합침(2026-11-27 홍TV님 "합쳐졌어. 합쳐줘")

    static String moreGroup(JsonArray more) {
        java.util.Map<String, List<String>> by = new java.util.LinkedHashMap<>();
        for (String r : REGIONS) by.put(r, new ArrayList<>());
        for (JsonElement e : more) {
            JsonObject o = e.getAsJsonObject();
            String r = str(o, "region");
            by.computeIfAbsent(r != null && REGIONS.contains(r) ? r : "그 밖", k -> new ArrayList<>()).add(str(o, "id"));
        }
        StringBuilder b = new StringBuilder("<details class=\"fold group\" name=\"group\"><summary><span class=\"ft\">⛰️ 이름난 산 <small>100대 명산 밖</small></span><span class=\"fs\">")
                .append(more.size()).append("곳</span><span class=\"fa\">▾</span></summary>");
        for (java.util.Map.Entry<String, List<String>> en : by.entrySet()) {
            if (en.getValue().isEmpty()) continue;
            List<String> names = en.getValue();
            names.sort(Comparator.naturalOrder());
            b.append("<p class=\"rg\">").append(esc(en.getKey())).append(" <small>").append(names.size()).append("</small></p><ul class=\"ms\">");
            for (String n : names) b.append("<li><a href=\"").append(REL).append("/m/").append(esc(enc(n))).append("\">").append(esc(n)).append("</a></li>");
            b.append("</ul>");
        }
        return b.append("</details>").toString();
    }

    /** 묶음 줄 수 - 손으로 고른 코스 묶음(fixed, 종주)은 코스 수, 그 밖은 노선 수(코스 모음 접는 칸의 "n개"). */
    static int seriesCount(JsonObject g) {
        int n = 0;
        for (JsonElement e : g.getAsJsonArray("series")) {
            JsonObject sr = e.getAsJsonObject();
            n += sr.has("fixed") ? sr.getAsJsonArray("fixed").size() : 1;
        }
        return n;
    }

    /**
     * 순수 함수 - 손으로 고른 코스 묶음(series.json fixed · names, 종주 - 2026-11-27 홍TV님 "종주 > 이름난 종주 여기에 자료 넣어 줘")의 줄들 - 코스마다 코스 화면(rel/c/코스).
     * 전에는 묶음 이름 하나가 노선 안내도(route.html?trail=이름난 종주)로 가 빈 화면이었음. 이름이 없거나 규칙에 안 맞는 ID 는 뺌. en - 영어 화면(이름은 한국어 그대로 lang="ko").
     */
    static String fixedItems(JsonObject sr, String rel, boolean en) {
        StringBuilder b = new StringBuilder();
        JsonObject names = sr.has("names") ? sr.getAsJsonObject("names") : new JsonObject(), routes = sr.has("routes") ? sr.getAsJsonObject("routes") : new JsonObject(), videos = sr.has("videos") ? sr.getAsJsonObject("videos") : new JsonObject();
        for (JsonElement e : sr.getAsJsonArray("fixed")) {
            String id = e.getAsString(), nm = str(names, id), rt = str(routes, id);   // rt - 들머리 → 거치는 곳 → 날머리 · 거리(2026-11-27 홍TV님 "들머리 중간 날머리를 이 창에")
            if (nm == null || !CourseQueries.validId(id)) continue;
            String vid = videos.has(id) ? str(videos, id) : null;   // 🛩 3D 영상(2026-11-27 홍TV님 청광종주) - 코스 줄 옆 따로 단추(a 안에 a 를 넣을 수 없음)
            b.append("<li><a href=\"").append(rel).append("/c/").append(esc(id)).append("\"").append(en ? " lang=\"ko\"" : "").append(">").append(esc(nm))
                    .append(rt != null ? " <small>" + esc(rt) + "</small>" : "").append("</a>");
            if (vid != null && vid.matches("[A-Za-z0-9_-]{11}")) b.append(" <a class=\"yt\" href=\"https://youtu.be/").append(vid).append("\" target=\"_blank\" rel=\"noopener\">").append(en ? "▶ 3D video" : "▶ 3D 영상").append("</a>");
            b.append("</li>");
        }
        return b.toString();
    }

    /**
     * 코스 모음(/m/) 첫 화면의 설명 영상 - 홍TV님이 올린 유튜브(2026-11-25 홍TV님 "첫 화면에 올려서 볼 수 있게 해"). 영상이 한국어라 /en/m/ 에는 넣지 않음.
     * 2026-11-28 홍TV님 "이거 정리 좀 하게" → 1안: 단추 하나 "▶ 사용법 영상 7편" 을 누르면 처음이라면 · 기능별 · 산악회 줄로(빨간 단추 8개가 늘어섰던 것).
     * 2026-12-05 매뉴얼 6편 탐방 안내도(https://youtu.be/d6E8nFJjSHU, 홍TV님 "사용자 매뉴얼에 탐방 안내도 사용법을 추가") - 기능별 줄 끝, 8편.
     * 2026-12-22 routefly 광고 쇼츠 1분(https://youtube.com/shorts/m8H_qN4twAg) - 처음에 "1분 소개 넣기" 로 처음이라면 줄 맨 앞에 넣었다가
     * 같은 날 홍TV님 "routefly 광고 영상으로 사용자 매뉴얼 위로 올려" - 칸 안 맨 위 따로 줄 "▶ routefly 광고 영상"(a.adVid), 매뉴얼은 다시 8편.
     * 올린 주소는 docs/youtube/guide/manual/올리기.md · guide/사용법-올리기.txt(전체 사용법 13분 32초).
     */
    // 2026-11-28 홍TV님 "잘 보이게" → "평범한 것이 좋아": 빨간 알약 단추 대신 아래 "📍 내 근처 100대 명산" 과 같은 접는 칸(제목 · 설명 · ▾)
    /** routefly 광고 영상(쇼츠 1분, 2026-12-22 PC-224) - 사용자 매뉴얼 위 줄(영어는 MountainEn.INTRO_VIDEO). PC 넓은 화면 오른쪽 자리의 같은 영상은 2026-12-26 홍TV님 "광고 영상이 보이는 곳 모두 안 보이게 해" 로 뺌(이 글 링크 줄은 남음). */
    static final String AD_VIDEO = "m8H_qN4twAg";
    static final String GUIDE_VIDEOS = "<nav class=\"vids\" id=\"vids\" aria-label=\"설명 영상\">"
            + "<a class=\"adVid\" href=\"https://youtu.be/" + AD_VIDEO + "\" target=\"_blank\" rel=\"noopener\"><b>▶ routefly 광고 영상</b><small>1분 · 무엇을 할 수 있는지 한눈에</small><i>›</i></a>"
            + "<details class=\"fold kind vidMore\"><summary><span class=\"ft\">▶ 사용자 매뉴얼</span>"
            + "<span class=\"fs\">영상 8편 · 처음이라면 · 기능별 · 산악회</span><span class=\"fa\">▾</span></summary><div class=\"fb\"><dl>"
            + "<dt>처음이라면</dt><dd><a href=\"https://youtu.be/K1oKGDTY5t0\" target=\"_blank\" rel=\"noopener\">▶ 전체 사용법(약 14분)</a></dd>"
            + "<dt>기능별</dt><dd><a href=\"https://youtu.be/nHchQthrvvg\" target=\"_blank\" rel=\"noopener\">1 따라가기</a> · <a href=\"https://youtu.be/btKasNynfJo\" target=\"_blank\" rel=\"noopener\">2 GPX 열기</a> · <a href=\"https://youtu.be/ieeWYheGOJ8\" target=\"_blank\" rel=\"noopener\">3 3D 영상</a> · <a href=\"https://youtu.be/u-O9cRlnk1Y\" target=\"_blank\" rel=\"noopener\">5 GPX 편집</a> · <a href=\"https://youtu.be/d6E8nFJjSHU\" target=\"_blank\" rel=\"noopener\">6 탐방 안내도</a></dd>"
            + "<dt>산악회</dt><dd><a href=\"https://youtu.be/67xWxottGa4\" target=\"_blank\" rel=\"noopener\">▶ 회원용</a> · <a href=\"https://youtu.be/AoQexAxZ-58\" target=\"_blank\" rel=\"noopener\">▶ 인솔자용</a></dd></dl></div></details></nav>";

    static String indexPage(JsonArray peaks, JsonArray groups, String base, boolean openPeaks, String steep, String seasonHtml, JsonArray curious) {
        JsonArray more = new JsonArray();   // 이름난 산(100대 밖, 2026-11-27) - 100대 명산 칸 바로 아래 따로 칸, 설명 · 100곳 수는 100대만
        for (JsonElement e : peaks) if (isMore(e.getAsJsonObject())) more.add(e);
        peaks = hundred(peaks);
        boolean steepOpen = steep.contains("name=\"kind\" open");
        String steepGroup = steep.replace("<details class=\"fold kind\" name=\"kind\"", "<details class=\"fold group\" name=\"group\"");   // 등산 칸 안의 한 칸(SteepRank.html 은 영어 /en/m/ 와 같이 씀)
        StringBuilder b = new StringBuilder(head("루트플라이 100대 명산 · 둘레길 · 자전거길 코스", "routefly(루트플라이) - 산림청 100대 명산 " + peaks.size()
                + "곳의 등산코스 · 날씨 · 일출 일몰과 백두대간 · 국가숲길 · 코리아둘레길 · 국토종주 자전거길 노선. 3D 지형 위로 미리 날아 보고 핸드폰으로 따라 걷기.", base + "/m/", base, base + "/en/m/"));
        b.append(orgLd(base));   // 공식 계정(페이스북) - 검색 엔진용(2026-11-24)
        // 위 줄은 산악회 방 · 따라가기 · 내 기록과 같은 줄(2026-12-06 홍TV님 "코스 찾기 화면도 다른 화면들처럼") - 제목 + ☀ · 가 · EN(topBar · js/nav.js).
        // 예전 맨 위 큰 로고(2026-10-14)는 뺌 - 넓은 화면은 공통 메뉴 줄에 로고, 맨 아래에도 로고
        b.append(topBar("🔍 코스 찾기", REL + "/en/m/")).append("<main>")
                .append("<h1 class=\"idx\">등산 · 걷기 · 자전거 · 출조</h1>")   // 출조 - 찾기에 낚시 포인트 · 어종(쭈꾸미 등)을 넣으면 출조 화면으로 감(2026-12-06 홍TV님 "자전거 옆에 출조도")
                  // "코스" 는 뺌(2026-10-17 홍TV님 - 줄바꿈 없이 한 줄)
                .append("<p class=\"lead\">코스를 3D 지형 위로 미리 날아 보고, 핸드폰 GPS 로 따라 걷는 무료 서비스(회원 가입 없음). 산을 고르면 정상까지 가는 코스와 오늘 날씨 · 미세먼지 · 일출 · 일몰을, 길을 고르면 노선 안내도를 봅니다.</p>")   // 처음 온 사람이 무엇을 하는 곳인지(2026-11-12 점검 - root.html 첫 글과 같은 사실만). 끝의 영어 산 목록 링크는 2026-11-18 홍TV님 "이제는 필요없잖아"로 뺌 - 위 한/EN 단추로 감
                .append(GUIDE_VIDEOS)   // 설명(.lead) 아래 · 산불 안내(withFire 가 .lead 바로 뒤에 넣음) 아래 - 사용자 매뉴얼 · 산악회 방 매뉴얼 영상(2026-11-25 홍TV님 "그림 아래에")
                .append(searchForm(false))
                .append(ASK_BOX)   // 💬 물어보기(2027-01-01 홍TV님 "2로 하자" - 낱말로 AI 창구 도구를 골라 답, /api/ask · js/mountain.js)
                .append(seasonHtml)
                .append(APP_SLOT)   // 안드로이드 브라우저에만 원스토어 띠 - 맨 아래(foot)에 두었더니 끝까지 내려야 보였음(2026-11-10 홍TV님 "제일 아래에 있네")
                .append(""
                // 📍 내 근처 - 다른 칸처럼 접고 펴기(2026-10-16 홍TV님), 펴면 위치를 찾음(js/mountain.js)
                + "<section id=\"near\"><details class=\"fold kind\" name=\"kind\" id=\"nearFold\"><summary><span class=\"ft\">📍 내 근처 100대 명산</span>"
                + "<span class=\"fs\">지금 자리에서 가까운 8곳</span><span class=\"fa\">▾</span></summary><div class=\"fb\"><div id=\"nearList\"></div></div></details></section>"
                + "<div class=\"folds\">");
        boolean hasPeaks = false;
        for (JsonElement e : groups) {
            JsonArray sr = e.getAsJsonObject().getAsJsonArray("series");
            if (sr != null && sr.size() > 0 && sr.get(0).getAsJsonObject().has("summits")) hasPeaks = true;
        }
        if (!hasPeaks) {   // series.json 을 못 읽어도 100대 명산은 보이게
            JsonArray g2 = JsonParser.parseString("[{\"kind\":\"hike\",\"title\":\"100대 명산\",\"icon\":\"⛰️\",\"series\":[{\"summits\":\"\"}]}]").getAsJsonArray();
            g2.addAll(groups);
            groups = g2;
        }
        for (String[] k : KINDS) {
            List<JsonObject> gs = new ArrayList<>();
            for (JsonElement e : groups) {
                JsonObject g = e.getAsJsonObject();
                String kind = str(g, "kind") != null ? str(g, "kind") : "walk";
                if (kind.equals(k[0]) && g.has("series") && g.getAsJsonArray("series").size() > 0) gs.add(g);
            }
            if (gs.isEmpty()) continue;
            List<String> titles = new ArrayList<>();
            for (JsonObject g : gs) titles.add(str(g, "title").replaceFirst(" · .*$", ""));
            if (k[0].equals("hike") && more.size() > 0 && !titles.isEmpty()) titles.add(1, "이름난 산");   // 접힌 줄은 짧게("백두대간 · 정맥" → "백두대간" - 2026-11-03 홍TV님 점검: 폰에서 잘렸음)
            // 🧗 가파른 산 순위는 등산 칸 안(100대 · 이름난 산 아래)에 접는 칸으로(2026-11-27 홍TV님 "이 둘의 위치를 바꾸자" - 전에는 목록 아래 따로).
            // 산 페이지 "‹ 코스 모음"(?open=steep1 · steep2)으로 돌아오면 순위 칸이 펴져 있으니 등산 칸도 폄
            boolean openKind = (openPeaks || steepOpen) && k[0].equals("hike");
            b.append("<details class=\"fold kind\" name=\"kind\"").append(openKind ? " open" : "").append("><summary><span class=\"ft\">").append(esc(k[1])).append("</span><span class=\"fs\">")
                    .append(esc(String.join(" · ", titles))).append("</span><span class=\"fa\">▾</span></summary><div class=\"fb\">");
            for (JsonObject g : gs) {
                boolean peaksGroup = g.getAsJsonArray("series").get(0).getAsJsonObject().has("summits");
                int n = peaksGroup ? peaks.size() : seriesCount(g);
                b.append("<details class=\"fold group\" name=\"group\"").append(openPeaks && openKind && peaksGroup ? " open" : "").append("><summary><span class=\"ft\">").append(esc(str(g, "icon") + " " + str(g, "title")))
                        .append("</span><span class=\"fs\">").append(n).append(peaksGroup ? "곳" : "개").append("</span><span class=\"fa\">▾</span></summary><ul class=\"ms\">");
                if (peaksGroup) {
                    List<String> names = new ArrayList<>();
                    for (JsonElement e : peaks) names.add(str(e.getAsJsonObject(), "id"));
                    names.sort(Comparator.naturalOrder());
                    for (String n2 : names) b.append("<li><a href=\"").append(REL).append("/m/").append(esc(enc(n2))).append("\">").append(esc(n2)).append("</a></li>");
                } else {
                    for (JsonElement e : g.getAsJsonArray("series")) {
                        JsonObject sr = e.getAsJsonObject();
                        if (sr.has("fixed")) { b.append(fixedItems(sr, REL, false)); continue; }   // 손으로 고른 종주 - 코스마다 코스 화면으로(2026-11-27)
                        String q = str(sr, "prefix") != null ? "prefix=" + enc(str(sr, "prefix")) : "trail=" + enc(str(sr, "match") != null ? str(sr, "match") : str(sr, "name"));
                        b.append("<li><a href=\"").append(REL).append("/route.html?").append(esc(q)).append("&amp;name=").append(esc(enc(str(sr, "name"))))
                                .append("&amp;back=m&amp;lang=ko\">").append(esc(str(sr, "name")))
                                .append(sr.has("km") ? " <small>" + sr.get("km").getAsInt() + "km</small>" : "").append("</a></li>");
                    }
                }
                b.append("</ul></details>");
                if (peaksGroup && more.size() > 0) b.append(moreGroup(more));
                if (peaksGroup) b.append(steepGroup);   // 🧗 가파른 산 순위 - 100대 · 이름난 산 바로 아래(2026-11-27, 전에는 ▶ 산에서 궁금한 것 자리)
            }
            b.append("</div></details>");
        }
        // 2026-12-06 홍TV님 "작업해"(코스 찾기 화면에서 관련 없는 것 정리): 출조 · 드론 줄과 GPX 열기 · 산악회 방 · 회사 사무실 · 오늘의 안부 · 별거 별거 · 게임 카드,
        // 🔮 오늘의 산행 한마디는 뺌 - 공통 메뉴(아래 탭 · 더보기)에 있음(맨 아래 "더 보기" 글 줄도 2026-12-06 홍TV님 "없어도 되겠어"로 뺌). 순서는 산 고르기 → 안전 → 숙소 · 광고(수익 칸은 아래로)
        b.append("</div>").append("<section id=\"weekend\" hidden></section>").append(curiousGroup(curious))   // ☀️ 이번 주말 날씨 좋은 산(/api/weekend) · ▶ 산에서 궁금한 것
                .append("<section id=\"gearIdx\" hidden></section>")   // 🎒 산행 시 챙길 것(js/mountain.js - 계절 기준, 산 페이지는 그 산 오르막까지 - 2026-10-18 홍TV님)
                .append(tips())
                .append(staySearchBox(null, false))   // 🏨 근처 숙소 찾기(2026-10-29 홍TV님 - 펴 둔 채, js/mountain.js · course-kit staySearch)
                .append(Ads.box("m"))   // 광고(설정이 있을 때만)
                .append(Ads.rails())   // PC 넓은 화면 양옆 광고(2026-11-24, 설정이 있을 때만 · 폰 · 앱은 없음) - 오른쪽은 비어 있음(광고 영상은 2026-12-26 홍TV님 "모두 안 보이게 해" 로 뺌)
                .append(foot(base, REL + "/en/m/"));
        return b.toString();
    }

    /** 산행 안전 팁 - 영어판(MountainEn.tips)과 짝(2026-10-18 홍TV님). 1330(외국인 관광 통역)은 빼고 혼자 산행 알림을 넣음. */
    static String tips() {
        return "<section><h2>⚠ 산행 안전 팁</h2><ul class=\"tips\">"
                + "<li>사고 · 조난은 <b>119</b>. 가까운 다목적위치표지판(국가지점번호)의 번호를 알려 주면 빨리 찾습니다. 따라가기 화면의 🆘 SOS 는 내 위치를 문자로 보냅니다.</li>"
                + "<li>산불조심기간(대략 2월 1일 ~ 5월 15일 · 11월 1일 ~ 12월 15일)과 궂은 날씨에는 통제되는 탐방로가 있습니다.</li>"
                + "<li>일찍 출발해 해 지기 전에 내려오세요. 물 · 비옷 · 헤드랜턴을 챙기세요.</li>"
                + "<li>혼자 갈 때는 가족에게 코스와 돌아올 시각을 알려 두세요. 따라가기 화면의 공유 → 📨 가족에게 산행 계획 알리기를 누르면 코스 · 출발 · 하산 예정 시각이 담긴 문자가 내 문자 앱으로 열립니다.</li></ul></section>";
    }

    /** 없는 산 - 이름이 비슷한 산(similar) 링크 · 따라가기 검색에 이름을 넘김(점검 16차 K10: 이름난 산도 생겨 "100대 명산 목록에 없는" 은 틀린 말이었고, 검색어를 버렸음). */
    static String notFoundPage(String name, JsonArray all, String base) {
        StringBuilder alt = new StringBuilder();
        for (JsonObject o : similar(all, name, 3))
            alt.append(alt.length() == 0 ? "" : " · ").append("<a href=\"").append(REL).append("/m/").append(esc(enc(str(o, "id")))).append("\">").append(esc(str(o, "id"))).append("</a>");
        return head("산을 찾지 못했습니다", "routefly 등산코스", base + "/m/", base)
                + topBar("⛰️ " + esc(name), null) + "<main><h1>" + esc(name) + "</h1><p>routefly 산 목록(100대 명산 · 이름난 산)에 없는 산입니다. <a href=\"" + REL + "/m/\">목록 보기</a> · <a href=\""
                + REL + "/hike.html?lang=ko&amp;q=" + esc(enc(name)) + "\">따라가기에서 " + esc(name) + " 찾기</a></p>"
                + (alt.length() > 0 ? "<p>혹시 이 산인가요? " + alt + "</p>" : "") + foot(base);
    }

    /** 순수 함수 - 이름(지역 괄호 · 끝 "산" 뺌)이 비슷한 산 max 곳: 한쪽이 다른 쪽을 품거나 글자 하나만 다름(편집 거리 1, 두 글자 넘는 이름은 2까지). */
    static List<JsonObject> similar(JsonArray all, String name, int max) {
        String q = bare(name);
        List<Object[]> hit = new ArrayList<>();
        if (q.isEmpty() || all == null) return new ArrayList<>();
        for (JsonElement e : all) {
            JsonObject o = e.getAsJsonObject();
            String id = str(o, "id") != null ? str(o, "id") : str(o, "name");
            if (id == null) continue;
            String n = bare(id);
            int d = n.isEmpty() ? 99 : n.contains(q) || q.contains(n) ? 0 : edit(n, q);
            if (d <= (Math.min(n.length(), q.length()) > 2 ? 2 : 1)) hit.add(new Object[] {o, d});
        }
        hit.sort(Comparator.comparingInt(x -> (Integer) x[1]));
        List<JsonObject> out = new ArrayList<>();
        for (Object[] h : hit) if (out.size() < max) out.add((JsonObject) h[0]);
        return out;
    }

    private static String bare(String s) {
        return s == null ? "" : s.replaceAll("\\(.*?\\)", "").replaceAll("\\s+", "").replaceFirst("산$", "");
    }

    private static int edit(String a, String b) {
        int[] prev = new int[b.length() + 1], cur = new int[b.length() + 1];
        for (int j = 0; j <= b.length(); j++) prev[j] = j;
        for (int i = 1; i <= a.length(); i++) {
            cur[0] = i;
            for (int j = 1; j <= b.length(); j++) cur[j] = Math.min(Math.min(cur[j - 1] + 1, prev[j] + 1), prev[j - 1] + (a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1));
            int[] t = prev; prev = cur; cur = t;
        }
        return prev[b.length()];
    }

    private static String head(String title, String desc, String url, String base) {
        return head(title, desc, url, base, null);
    }

    /** enUrl - 영어 페이지가 있으면 hreflang 으로 서로 잇기(2026-10-15). */
    private static String head(String title, String desc, String url, String base, String enUrl) {
        return head(title, desc, url, base, enUrl, null);
    }

    /** og - 공유 그림 주소(산마다 OgServlet, null 이면 기본 img/og.jpg). */
    private static String head(String title, String desc, String url, String base, String enUrl, String og) {
        return head(title, desc, url, base, enUrl, og, true);
    }

    /** 탭 아이콘 · 홈 화면 아이콘 · 주소창 색 - 서버가 만드는 모든 화면이 같이 씀(2026-10-20 /stats 탭이 지구본으로 보였음). rel - 그 화면에서 앱 뿌리까지 상대 주소. */
    static String icons(String rel) {
        return "<link rel=\"icon\" type=\"image/svg+xml\" href=\"" + rel + "/favicon.svg?v=2\"><link rel=\"apple-touch-icon\" href=\"" + rel + "/img/apple-icon-180.png\">"
                + "<meta name=\"theme-color\" content=\"#11161d\">";
    }

    /** index - false 면 검색에 내지 않음(noindex, 링크는 따라감 - 코스 페이지 CoursePageServlet 의 OSM 조각 · 자동 생성 코스). */
    static String head(String title, String desc, String url, String base, String enUrl, String og, boolean index) {
        String t = esc(title) + " - routefly", d = esc(desc);
        return "<!DOCTYPE html><html lang=\"ko\"><head><meta charset=\"UTF-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">"
                + (index ? "" : "<meta name=\"robots\" content=\"noindex, follow\">")
                + Ads.accountMeta()   // 애드센스 사이트 확인(2026-12-02, 설정 adsense.client 가 있을 때만)
                + "<title>" + t + "</title><meta name=\"description\" content=\"" + d + "\">"
                + "<link rel=\"canonical\" href=\"" + esc(url) + "\">"
                + (enUrl == null ? "" : "<link rel=\"alternate\" hreflang=\"ko\" href=\"" + esc(url) + "\"><link rel=\"alternate\" hreflang=\"en\" href=\""
                        + esc(enUrl) + "\"><link rel=\"alternate\" hreflang=\"x-default\" href=\"" + esc(url) + "\">")
                + "<meta property=\"og:type\" content=\"website\"><meta property=\"og:site_name\" content=\"routefly\">"
                + "<meta property=\"og:title\" content=\"" + t + "\"><meta property=\"og:description\" content=\"" + d + "\">"
                + "<meta property=\"og:url\" content=\"" + esc(url) + "\"><meta property=\"og:image\" content=\"" + esc(og != null ? og : base + "/img/og.jpg?v=3") + "\">"
                + "<meta property=\"og:image:width\" content=\"1200\"><meta property=\"og:image:height\" content=\"630\">"
                + "<meta name=\"twitter:card\" content=\"summary_large_image\">"   // X · 일부 메신저 미리보기도 큰 그림(15차 E9 - 공유 링크 /s/ 에만 있었음)
                + icons(REL)
                + "<script src=\"" + REL + "/" + AssetVersion.of("js/rf-theme.js") + "\"></script>"   // 밝은 · 다크 모드를 그리기 전에(2026-11-21 홍TV님)
                + "<link rel=\"stylesheet\" href=\"" + REL + "/" + AssetVersion.of("css/course-kit.css") + "\"><link rel=\"stylesheet\" href=\"" + REL + "/" + AssetVersion.of("css/mountain.css") + "\"><link rel=\"stylesheet\" href=\"" + REL + "/" + AssetVersion.of("css/nav.css") + "\"></head><body>";   // ?v= 판(war 에서만, 2026-11-01) · 위 줄(.rfBar) 모양을 미리(2026-12-06)
    }

    private static String foot(String base) {
        return foot(base, null);
    }

    /** en - 영어 페이지 상대 주소(있으면 "English" 링크). */
    private static String foot(String base, String en) {
        return foot(en, true);
    }

    /** scripts - false 면 mountain.js 를 붙이지 않음(코스 페이지 - 날씨 · 찜 칸이 없는 스크립트 없는 글). */
    /** 앱 받기 띠 칸(js/app-store.js 가 안드로이드 브라우저에서 맨 앞 칸 하나만 채움). */
    static final String APP_SLOT = "<div data-app-store hidden></div>";

    static String foot(String en, boolean scripts) {
        String b = REL;   // 상대 주소 - 터널(https → http 톰캣)에서 http 절대 주소가 막혔음(2026-10-14)
        return "<p class=\"dim\">자료: 산림청 100대 명산 · 등산로정보, 국립공원공단 탐방로, 기상청 단기예보 · 에어코리아 대기정보 · 두루누비(공공데이터포털), © OpenStreetMap contributors. "
                + "<a href=\"" + b + "/about.html\">안전 · 출처 안내</a> · <a href=\"" + b + "/terms.html\">이용약관</a> · <a href=\"" + b + "/privacy.html\">개인정보처리방침</a> · <a href=\"" + b + "/lbs-terms.html\">위치기반서비스 이용약관</a> · <a href=\"" + b + "/feedback.html?from=/m/\">📮 의견 보내기</a>"
                + (en == null ? "" : " · <a href=\"" + esc(en) + "\" hreflang=\"en\" lang=\"en\">English</a>") + "</p>"
                + APP_SLOT   // 안드로이드 브라우저에만 "원스토어에서 루트플라이 받기"(js/app-store.js, 2026-11-10) - 위쪽 칸이 있는 화면(코스 모음 · 산 페이지)은 그쪽만
                + "<p class=\"support\" id=\"support\" hidden></p>"   // ☕ 후원(설정 donate.url 이 있을 때만 mountain.js 가 보임)
                + "<p class=\"brand\"><a href=\"" + b + "/m/\"><img src=\"" + b + "/img/logo-dark.svg\" alt=\"routefly\" width=\"160\" height=\"50\"></a></p>"   // 로고만 - "🥾 따라가기 ›" 는 공통 메뉴 탭과 겹쳐 뺌(2026-12-06 홍TV님)
                + "<p class=\"copy\">© 2026 홍TV · routefly. 코스 · 지도 자료의 권리는 위 출처에 있습니다.</p></main>"   // 저작권 표시(2026-10-17 홍TV님)
                + (scripts ? "<script src=\"" + b + "/" + AssetVersion.of("js/kit-m.js") + "\"></script><script src=\"" + b + "/" + AssetVersion.of("js/safe-card.js") + "\"></script><script src=\"" + b + "/" + AssetVersion.of("js/mountain-both.js") + "\"></script><script src=\"" + b + "/" + AssetVersion.of("js/mountain.js") + "\"></script>" : "")
                + "<script src=\"" + b + "/" + AssetVersion.of("js/app-store.js") + "\"></script>"
                + "<script src=\"" + b + "/" + AssetVersion.of("js/app-perm.js") + "\"></script>"   // 앱 접근권한 사전 안내 - 앱은 처음에 이 코스 모음(m/)으로 열림(early.js), 앱 안에서만 처음 한 번(2026-11-10 원스토어 검증 의견)
                + "<script src=\"" + b + "/" + AssetVersion.of("js/nav.js") + "\"></script>"   // 공통 메뉴(폰 아래 탭 · 넓은 화면 위쪽 줄, 2026-12-06 홍TV님 "1, A 로")
                + "<script src=\"" + b + "/" + AssetVersion.of("js/seen.js") + "\"></script></body></html>";   // 사람 확인 신호(2026-10-22) - 코스 페이지에도
    }

    static String enc(String s) {
        return URLEncoder.encode(s == null ? "" : s, StandardCharsets.UTF_8).replace("+", "%20");
    }

    private static String esc(String s) {
        return ShareServlet.esc(s == null ? "" : s);
    }

    static String str(JsonObject o, String k) {
        JsonElement e = o.get(k);
        return e == null || e.isJsonNull() ? null : e.getAsString();
    }
}
