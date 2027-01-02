package com.gh.routefly.web;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import jakarta.servlet.ServletContext;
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
 * 코스마다 소개 페이지. {@code GET /c/<코스ID>} (2026-10-19 홍TV님 - "○○산 ○○ 코스" 같은 검색으로 들어오는 입구).
 *
 * <p>산 소개 페이지(/m/)처럼 서버가 글로 그립니다(스크립트 없음): 거리 · 오르막 · 예상 시간 · 난이도, 국립공원 공식 정보, 고도 그림(SVG),
 * 지나는 곳, 출발점 가는 길(카카오맵), 3D · 따라가기 단추, 닿는 100대 명산.
 *
 * <p>검색에 내는 코스는 {@link #indexable} 만 - 공식 · 이름 있는 코스(국립공원 · 두루누비 · 봉우리 코스 · 국가숲길)와 100대 명산 정상에 닿는 등산 코스.
 * 나머지(산림청 등산로로 자동으로 이은 frst 1만 8천여 개 · OSM 조각)는 페이지는 열리되 noindex - 비슷한 페이지를 한꺼번에 많이 내면
 * 검색 사이트가 사이트 전체를 낮게 볼 수 있어서(2026-10-19 route_course 26,683개 - frst 18,668).
 */
@WebServlet(urlPatterns = {"/c/*"})
public class CoursePageServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private static final Logger log = LogManager.getLogger(CoursePageServlet.class);
    /** 화면 안 링크는 상대 주소(/c/코스 는 한 단계 아래 - 산 페이지와 같음). */
    static final String REL = MountainServlet.REL;
    /**
     * 코스 페이지를 검색에 내는가. 2026-12-22 홍TV님 "1,2 둘 다 진행하자" - 애드센스 세 번째 "가치가 별로 없는 콘텐츠"(빈약한 콘텐츠 - 사이트맵 1만 1천여 줄이 자동 생성 페이지) 뒤로 모두 noindex · 사이트맵에서 뺌 · 광고 없음.
     * 페이지는 그대로 열림(따라가기 · 공유 링크). 다시 내려면 true - 그때는 {@link #indexable} 대로.
     */
    static final boolean SEARCH = false;
    /** 검색에 내는 공식 · 이름 있는 코스 ID 앞머리. */
    // 2026-11-07 애드센스 "가치가 별로 없는 콘텐츠": 등산·트레킹지원센터 봉우리 코스(kmp, 6,697개 - 사이트맵 8,692 가운데)는 숫자만 다른 같은 틀이라
    // 산림청 코스처럼 100대 명산 정상에 닿는 등산 코스만(약 350개) 검색에 냈었음.
    // 2026-11-18 홍TV님 "sitemap.xml 을 애드센스 한다고 줄였잖아. 다시 늘려줘" - kmp 를 다시 모두 냄(사이트맵 약 2,300 → 8,700)
    static final Set<String> OFFICIAL = Set.of("knps", "drnb", "kmp", "kmf");
    /** 고도 그림 점 수 상한(코스 점이 수천 개라도 글이 커지지 않게). */
    static final int PROFILE_MAX = 240;
    /** 지나는 곳: 경로에서 이만큼(m) 안의 이름표만, 이만큼까지. 이보다(SIDE_M) 멀면 "길에서 ○m 옆" 을 붙임. */
    static final int POI_OFF_M = 150, POI_MAX = 25, SIDE_M = 50;

    private volatile JsonArray peaks;
    private volatile JsonObject parks;
    /** 만든 코스 페이지 HTML(15차 D2) - ETag(넣은 시각 · 곁 표 회차 · PAGE_SHAPE · 주소 뿌리)마다 10분. */
    static final ResultCache PAGES = new ResultCache(400, 16L * 1024 * 1024, ResultCache.TTL_MS, () -> "-", System::currentTimeMillis);
    /** 페이지 모양 판 - 화면 글을 바꾸면 올림(받아 둔 304 · 담아 둔 HTML 을 쓰지 않게). 재시작(배포)도 versionTag 의 STARTED 로 바뀜. */
    static final String PAGE_SHAPE = "page1";
    private volatile JsonArray npStamps;

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String path = req.getPathInfo();
        String id = path == null ? "" : path.replaceFirst("^/", "");
        if (id.isEmpty()) {
            resp.sendRedirect(req.getContextPath() + "/m/");
            return;
        }
        String base = ShareServlet.baseUrl(RouteflyConfig.get("site.baseUrl"), req.getScheme(), req.getServerName(), req.getServerPort(),
                req.getContextPath(), req.getHeader("X-Forwarded-Proto"));
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        if (!CourseQueries.validId(id)) {
            resp.setStatus(HttpServletResponse.SC_NOT_FOUND);
            resp.getWriter().print(notFoundPage(base));
            return;
        }
        JsonObject course = null, info = null;
        JsonArray near = null;   // 이 산의 다른 코스 후보(15차 E4) - 산 페이지와 같은 조회(정상 둘레 ±0.05°)
        double[] dist = null, plat = null, plon = null;
        Double[] ele = null;
        JsonArray pois = new JsonArray(), same = new JsonArray();
        String tag = null;
        try (Connection c = Db.open()) {
            // 15차 D2(2026-11-29): 넣은 시각(배치가 코스를 다시 만들 때만 바뀜)으로 먼저 ETag - 같으면 점 수천 개를 읽기 전에 304, 만든 HTML 이 있으면 그것(CourseServlet 과 같은 방식).
            // 전에는 검색 로봇이 수천 쪽을 돌 때마다 코스 · 점 · 지점 · 공식 정보를 다시 읽고 HTML 을 새로 만들었음
            JsonArray at = Json.rows(c, "SELECT imported_at FROM route_course WHERE course_id = ?", id);
            if (at.size() > 0) {
                tag = CourseServlet.versionTag(id, at.get(0).getAsJsonObject().get("imported_at").toString() + "\n" + CourseServlet.sideVersion(c) + "\n" + PAGE_SHAPE + "\n" + base
                        + "\n" + java.time.LocalDate.now(WeatherServlet.KST));   // 해 지기 전 하산 줄이 날마다 바뀜(15차 E7)
                if (Json.notModified(req, resp, tag, "public, max-age=600")) return;
                ResultCache.Entry built = PAGES.get(tag, "-");
                if (built != null) { resp.getWriter().print(built.body()); return; }
            }
            JsonArray rows = Json.rows(c, "SELECT " + CourseQueries.COURSE_COLUMNS + ", imported_at FROM route_course WHERE course_id = ?", id);
            if (rows.size() == 0) same = CourseQueries.sameGroup(c, id);   // 없어진 코스 - 같은 산 코스로 산 페이지를 찾음(아래)
            if (rows.size() > 0) {
                course = rows.get(0).getAsJsonObject();
                JsonArray pts = Json.rows(c, "SELECT dist_m, ele_m, lat, lon FROM route_course_point WHERE course_id = ? ORDER BY seq", id);
                dist = new double[pts.size()];
                ele = new Double[pts.size()];
                plat = new double[pts.size()];
                plon = new double[pts.size()];
                for (int i = 0; i < pts.size(); i++) {
                    JsonObject p = pts.get(i).getAsJsonObject();
                    plat[i] = p.get("lat").getAsDouble();
                    plon[i] = p.get("lon").getAsDouble();
                    dist[i] = p.get("dist_m").getAsDouble();
                    ele[i] = p.get("ele_m").isJsonNull() ? null : p.get("ele_m").getAsDouble();
                }
                pois = Shelters.fixPois(Shelters.load(getServletContext()),   // 잘못 놓인 대피소 이름은 공단 좌표로(api/course 와 같게, 2026-11-19)
                        Json.rows(c, "SELECT name, ele_m, dist_m, off_route_m, lat, lon FROM route_course_poi WHERE course_id = ? ORDER BY seq", id));   // lat · lon - 주차장 🚗 티맵(2026-11-09)
                JsonObject pk0 = java.util.Set.of("hike", "trek").contains(str(course, "kind")) ? peakOf(peaks(), course) : null;
                if (pk0 != null) {   // 이 산의 다른 코스(15차 E4) - 산 페이지와 같은 조회 · 가까운 차례(MountainServlet.near)
                    double la = pk0.get("lat").getAsDouble(), lo = pk0.get("lon").getAsDouble(), dLat = 0.05, dLon = 0.05 / Math.cos(Math.toRadians(la));
                    near = new JsonArray();
                    for (JsonObject o : MountainServlet.near(CourseQueries.list(c, new double[] {lo - dLon, la - dLat, lo + dLon, la + dLat}, "hike", null), pk0, MountainServlet.NEAR_M, OTHERS_MAX + 1)) near.add(o);
                }
                if (id.startsWith(CourseQueries.INFO_PREFIX)) {
                    try {
                        JsonArray r = Json.rows(c, "SELECT up_min, down_min, level, notice FROM route_course_info WHERE course_id = ?", id);
                        if (r.size() > 0) info = r.get(0).getAsJsonObject();
                    } catch (java.sql.SQLException e) {
                        // 표 없음(DDL 전) - 공식 정보 없이
                    }
                }
            }
        } catch (Exception e) {
            log.warn("[COURSE-PAGE] 조회 실패 id={} - {}", id, e.toString());
            resp.setStatus(HttpServletResponse.SC_SERVICE_UNAVAILABLE);
            resp.setHeader("Cache-Control", "no-store");
            resp.getWriter().print(failPage(base));
            return;
        }
        if (course == null) {
            // 배치를 다시 돌려 코스 번호(끝 해시)가 바뀌어 없어진 주소 - 같은 산(산 코드 앞부분)의 산 페이지로 영구 이동(2026-11-08 홍TV님 "작업해":
            // 구글이 10-24 에 색인한 연화산 코스 주소 4개 중 넷이 404 였음 - 쌓인 검색 신용과 손님을 그 산 코스 목록으로)
            String peakId = movedPeak(peaks(), same);
            if (peakId != null) {
                resp.setStatus(HttpServletResponse.SC_MOVED_PERMANENTLY);
                resp.setHeader("Location", base + "/m/" + MountainServlet.enc(peakId));
                resp.setHeader("Cache-Control", "public, max-age=3600");
                return;
            }
            resp.setStatus(HttpServletResponse.SC_NOT_FOUND);
            resp.getWriter().print(notFoundPage(base));
            return;
        }
        JsonObject pk = parks();
        String rawName = str(course, "name");
        course.addProperty("name", ShareServlet.noteName(pk, id, rawName));   // 앱 · 공유 카드와 같은 이름
        // 이름의 정상까지 안 가는 코스 - 산 페이지 · 따라가기와 같은 "정상 미포함"(등산만, CourseServlet 과 같게). 2026-11-07 전체 점검: 검색으로 이 페이지에 온 사람은 못 봤음
        if (java.util.Set.of("hike", "trek").contains(str(course, "kind"))) {
            Peaks.Miss miss = Peaks.miss(rawName, plat, plon, Peaks.named(getServletContext()));
            if (miss != null) course.addProperty("summit_miss", miss.name());
        }
        // 코스 최고 높이도 정상을 지나면 공식 높이(점검 16차 G3 - /api/course · 산 페이지 목록과 같은 규칙, 대청봉 1,700 → 1,708)
        Integer top = Peaks.courseTop(course.has("ele_max_m") && !course.get("ele_max_m").isJsonNull() ? course.get("ele_max_m").getAsDouble() : null,
                Peaks.passed(Peaks.tops(getServletContext()), plat, plon));
        if (top != null) course.addProperty("ele_max_m", top);
        JsonObject peak = peakOf(peaks(), course);
        boolean index = SEARCH && indexable(id, rawName, str(course, "kind"), peak, pk);
        // 정상에서 시작하게 적힌 코스는 산 페이지처럼 들머리부터(점검 16차 G2 - 같은 MountainServlet.upward): 이름 · 오르막 · 내리막 · 따라가기 &rev=1,
        // 고도 그림 · 지나는 곳 · 스탬프 차례도 거꾸로(전에는 🚌 출발점 가는 길은 들머리인데 따라가기는 정상에서 시작했음)
        if (peak != null && MountainServlet.fromTop(course, peak)) {
            course = MountainServlet.upward(List.of(course), peak).get(0);
            double total = dist.length > 0 ? dist[dist.length - 1] : 0;
            pois = reversePois(pois, total);
            dist = reverseDist(dist);
            ele = reverse(ele);
            plat = reverse(plat);
            plon = reverse(plon);
        }
        resp.setHeader("Cache-Control", "public, max-age=600");
        Shelters.load(getServletContext());   // 🏠 대피소 칸(page 가 Shelters.current 로) - 코스가 없을 때도
        String html = page(course, peak, info, dist, ele, pois, index, base, stampsOn(npStamps(), plat, plon, dist),
                new Extra(plat, plon, others(near, id, pk), java.time.LocalDate.now(WeatherServlet.KST)));
        if (tag != null) PAGES.put(tag, "-", html, tag);
        resp.getWriter().print(html);
    }

    /**
     * 순수 함수 - 없어진 코스 주소를 보낼 산(100대 명산 id). same - 같은 묶음(CourseQueries.sameGroup - 같은 산 코드 · 봉우리 · 노선) 지금 코스들.
     * 그 가운데 산 페이지 기준(peakOf)으로 100대 명산에 닿는 코스가 있으면 그 산, 여러 산이면 가장 많이 닿는 산(같으면 먼저 나온 것). 없으면 null(404 그대로).
     */
    static String movedPeak(JsonArray peaks, JsonArray same) {
        java.util.Map<String, Integer> n = new java.util.LinkedHashMap<>();
        for (JsonElement e : same) {
            JsonObject p = peakOf(peaks, e.getAsJsonObject());
            if (p != null) n.merge(str(p, "id") != null ? str(p, "id") : str(p, "name"), 1, Integer::sum);
        }
        String best = null;
        for (java.util.Map.Entry<String, Integer> x : n.entrySet()) if (best == null || x.getValue() > n.get(best)) best = x.getKey();
        return best;
    }

    /** 순수 함수 - 코스 ID 앞머리("knps-…" → "knps"). '-' 가 없으면 ""(GPX 로 넣은 코스). */
    static String prefix(String id) {
        int i = id == null ? -1 : id.indexOf('-');
        return i > 0 ? id.substring(0, i) : "";
    }

    /**
     * 순수 함수 - 검색에 내는 코스인가. 비매칭 · 비법정 길과 park-notes 의 hide(지금은 없는 탐방로)는 아님.
     * 공식 · 이름 있는 코스(OFFICIAL)는 냄. 그 밖은 100대 명산 정상에 닿는 등산 코스(산 페이지 목록에 나오는 것)만.
     */
    static boolean indexable(String id, String name, String kind, JsonObject peak, JsonObject parks) {
        if (name == null || name.matches(".*(비매칭|비법정).*") || MountainServlet.hidden(parks, id)) return false;
        if (OFFICIAL.contains(prefix(id))) return true;
        return peak != null && ("hike".equals(kind) || CourseQueries.TREK.equals(kind));
    }

    /** 순수 함수 - 코스 시작 · 끝이 정상(또는 alt)에서 산 페이지 기준(NEAR_M) 안인 100대 명산 가운데 가장 가까운 것. 없으면 null. */
    static JsonObject peakOf(JsonArray peaks, JsonObject c) {
        JsonObject best = null;
        double bestD = MountainServlet.NEAR_M;
        if (peaks == null) return null;
        for (JsonElement e : peaks) {
            JsonObject p = e.getAsJsonObject();
            if (!p.has("lat") || !p.has("lon")) continue;
            for (double[] t : MountainServlet.tops(p)) {
                double d = Math.min(MountainServlet.gap(c, "start_lat", "start_lon", t), MountainServlet.gap(c, "end_lat", "end_lon", t));
                if (d <= bestD) {
                    bestD = d;
                    best = p;
                }
            }
        }
        return best;
    }

    /** 순수 함수 - 코스 종류 이름. */
    static String kindLabel(String kind) {
        return switch (kind == null ? "" : kind) {
            case "hike" -> "등산";
            case "trek" -> "등산 · 걷기";
            case "walk" -> "걷기";
            case "bike" -> "자전거";
            default -> "코스";
        };
    }

    /** 순수 함수 - 자료 출처(about.html 의 출처 표와 같은 말). 모르는 앞머리는 "". */
    static String source(String id) {
        return switch (prefix(id)) {
            case "frst" -> "산림청 「산림공간정보 등산로정보」 · 국립공원공단 「국립공원 선형시설」(공공데이터포털) - routefly 가 등산로 구간을 이어 들머리 → 정상 코스로 만들었습니다.";
            case "knps" -> "국립공원공단 「국립공원 탐방로 공간데이터」(공공데이터포털)";
            case "drnb" -> "한국관광공사 「두루누비 정보 서비스」(공공데이터포털)";
            case "kmp" -> "한국등산·트레킹지원센터 「전국 주요 봉우리 코스」(공공데이터포털) - routefly 가 한 줄로 잇고 고도를 다시 계산했습니다.";
            case "kmf" -> "한국등산·트레킹지원센터 「국가숲길 코스」(공공데이터포털) - routefly 가 한 줄로 잇고 고도를 다시 계산했습니다.";
            case "osmb", "osmh" -> "<a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">© OpenStreetMap contributors</a>(ODbL) - routefly 가 구간으로 나눴습니다.";
            default -> "";
        };
    }

    /** 공단 오름 시간이 선 1km 에 이보다 길면 선이 공식 구간의 일부(course-kit.js INFO_PART_MIN_PER_KM 와 같음). */
    static final int INFO_PART_MIN_PER_KM = 65;

    /**
     * 순수 함수 - 이 선의 국립공원 공식 시간(분): 오르는 시간(코스 방향), 없으면 내려오는 시간. 공식 시간이 더 긴 공식 구간 것이면
     * (선 1km 에 65분 넘음 - course-kit infoPartial 과 같은 기준) null.
     * 2026-11-04 홍TV님: "월출산 · 구정봉 → 홍계골" 1.49km 하산 - 어림 34분, 공단 52분, 실제 안내 45분 ~ 1시간.
     */
    static Integer officialMin(JsonObject info, int distM) {
        if (info == null || distM <= 0) return null;
        Integer up = num(info, "up_min"), down = num(info, "down_min");
        Integer m = up != null && up > 0 ? up : down != null && down > 0 ? down : null;
        return m == null || m / (distM / 1000.0) > INFO_PART_MIN_PER_KM ? null : m;
    }

    /**
     * 순수 함수 - 예상 시간 글. 국립공원 공식 시간(officialMin)이 있으면 그것(2026-11-04 홍TV님 - 가파른 하산은 어림이 짧음),
     * 자전거는 시속 15km, 걷기(해안길 · 도로 둘레길 - 공단 자료 밖)는 시속 4km · 오르막 600m 에 1시간 · 내리막 300m 에 10분(WALK_RULE),
     * 등산 · 장거리는 산 페이지와 같은 국립공원공단 기준 1km 34분(쉬는 시간 포함 - 2026-11-04 홍TV님 "공단과 동일하게").
     */
    static String timeText(String kind, int distM, Integer ascM, Integer descM, Integer officialMin) {
        if (officialMin != null && !"bike".equals(kind)) {
            int h = officialMin / 60, m = officialMin % 60;
            return "약 " + (h > 0 ? h + "시간" + (m > 0 ? " " : "") : "") + (m > 0 || h == 0 ? m + "분" : "") + "(국립공원 공식 안내)";
        }
        if ("bike".equals(kind)) {
            long m = Math.round(distM / 1000.0 / 15 * 60);
            return "약 " + (m >= 60 ? m / 60 + "시간 " : "") + m % 60 + "분(시속 15km 어림)";
        }
        if ("walk".equals(kind)) {   // course-kit.js KINDS.walk 와 같은 값
            long m = Math.round(distM / 1000.0 / 4 * 60 + (ascM == null ? 0 : ascM / 10.0) + (descM == null ? 0 : descM / 30.0));
            return "약 " + (m >= 60 ? m / 60 + "시간 " : "") + m % 60 + "분(" + WALK_RULE + " 어림)";
        }
        return "약 " + MountainServlet.hours(distM) + "(" + MountainServlet.RULE_KO + ")";
    }

    /** 걷기 코스 예상 시간 기준 글(해안길 · 도로 둘레길 - 국립공원 공식 시간 자료 밖이라 예전 기준). */
    static final String WALK_RULE = "시속 4km · 오르막 600m 에 1시간 · 내리막 300m 에 10분";

    /** 순수 함수 - 고도 그림(SVG, 스크립트 없음). 높이가 있는 점이 둘보다 적으면 "". 점은 PROFILE_MAX 개로 솎음. */
    static String profileSvg(double[] dist, Double[] ele) {
        if (dist == null || ele == null || dist.length != ele.length) return "";
        List<double[]> pts = new ArrayList<>();
        int step = Math.max(1, (int) Math.ceil(dist.length / (double) PROFILE_MAX));
        for (int i = 0; i < dist.length; i++) {
            boolean keep = i % step == 0 || i == dist.length - 1;
            if (keep && ele[i] != null) pts.add(new double[] {dist[i], ele[i]});
        }
        if (pts.size() < 2) return "";
        double maxD = pts.get(pts.size() - 1)[0], lo = Double.MAX_VALUE, hi = -Double.MAX_VALUE;
        for (Double e : ele) {   // 높이 범위는 솎기 전 모든 점으로(점검 11차 D10 - 위 "높이" 칸과 1m 달랐음)
            if (e == null) continue;
            lo = Math.min(lo, e);
            hi = Math.max(hi, e);
        }
        if (maxD <= 0) return "";
        double span = Math.max(hi - lo, 50);   // 평지도 선이 납작하게만(위아래 50m 는 늘 보임)
        final int W = 640, H = 150, L = 6, R = W - 6, T = 10, B = H - 6;
        StringBuilder line = new StringBuilder();
        for (double[] p : pts) {
            double x = L + p[0] / maxD * (R - L), y = B - (p[1] - lo) / span * (B - T);
            line.append(String.format(Locale.ROOT, "%.1f,%.1f ", x, y));
        }
        String l = line.toString().trim();
        StringBuilder b = new StringBuilder("<svg class=\"prof\" viewBox=\"0 0 " + W + " " + H + "\" width=\"100%\" role=\"img\" aria-label=\"고도 그림: 최저 "
                + shownEle(lo) + "m, 최고 " + shownEle(hi) + "m, 거리 " + String.format(Locale.ROOT, "%.1f", maxD / 1000) + "km\">");
        b.append(String.format(Locale.ROOT, "<polygon points=\"%.1f,%d %s %.1f,%d\" fill=\"rgba(77,163,255,0.18)\"/>", (double) L, B, l, (double) R, B));
        b.append("<polyline points=\"").append(l).append("\" fill=\"none\" stroke=\"#4da3ff\" stroke-width=\"2\" stroke-linejoin=\"round\"/>");
        // 눈금 글자는 그림 밖 한 줄로(2026-10-19 다음 문서분석: 그림 안 글자가 본문에 "712m192m01.8km" 처럼 붙어 읽혔음)
        b.append("</svg>");
        return b.append(String.format(Locale.KOREA, "<p class=\"dim profCap\">출발 0km → 도착 %.1fkm · 높이 %,dm ~ %,dm</p>", maxD / 1000, shownEle(lo), shownEle(hi))).toString();
    }

    /** 순수 함수 - 보여 줄 높이(m) - 바닷가 지형 자료의 0 아래(-4m)는 0 으로(점검 11차 D10). */
    static long shownEle(double v) {
        return Math.max(0, Math.round(v));
    }

    /**
     * 순수 함수 - 지나는 곳: 경로에서 POI_OFF_M 안, 바로 앞과 같은 이름은 한 번만, POI_MAX 개까지. 각 [이름, 거리 m, 높이 m 또는 null, 길에서 떨어진 m].
     * 높이는 이름표 높이가 아니라 그 거리의 코스선 높이(2026-10-19 PC: 만경대 이름표 801m 인데 코스는 옆을 지나 최고 712m - 고도 그림과 어긋났음).
     */
    static List<Object[]> passes(JsonArray pois, double[] dist, Double[] ele) {
        List<Object[]> out = new ArrayList<>();
        String last = null;
        for (JsonElement e : pois) {
            JsonObject p = e.getAsJsonObject();
            String n = str(p, "name");
            if (n == null || n.isBlank() || p.get("off_route_m").getAsInt() > POI_OFF_M || n.equals(last)) continue;
            int at = p.get("dist_m").getAsInt();
            out.add(new Object[] {n, at, eleAt(dist, ele, at), p.get("off_route_m").getAsInt()});
            last = n;
            if (out.size() >= POI_MAX) break;
        }
        return out;
    }

    /**
     * 순수 함수 - 들머리 가는 길 [이름, 코스 선에서 m, 주차장인가, {위도, 경도}(없으면 null - 티맵 자리)]: 출발 쪽(dist_m 300 안) · 코스 선 밖(off_route_m 100 넘음 - course-kit isAccess)의
     * 주차장 하나 · 정류장(정류장 · 정류소로 끝남) 모두, 주차장 먼저. 따라가기(hike.js accessOf)와 같은 고르기 - 고치면 함께.
     */
    static List<Object[]> access(JsonArray pois) {
        List<Object[]> out = new ArrayList<>();
        boolean parking = false;
        if (pois == null) return out;
        for (JsonElement e : pois) {
            JsonObject p = e.getAsJsonObject();
            String n = str(p, "name");
            if (n == null || !p.has("off_route_m") || !p.has("dist_m") || p.get("off_route_m").getAsInt() <= 100 || p.get("dist_m").getAsInt() > 300) continue;
            double[] at = p.has("lat") && p.has("lon") && !p.get("lat").isJsonNull() && !p.get("lon").isJsonNull()
                    ? new double[] {p.get("lat").getAsDouble(), p.get("lon").getAsDouble()} : null;
            if (n.contains("주차장") && !parking) {
                out.add(0, new Object[] {n, p.get("off_route_m").getAsInt(), true, at});
                parking = true;
            } else if (n.matches(".*(정류장|정류소)$")) out.add(new Object[] {n, p.get("off_route_m").getAsInt(), false, at});
        }
        return out;
    }

    /** 순수 함수 - 누적 거리 at(m)에 가장 가까운 코스 점의 높이(그 점에 높이가 없거나 점이 없으면 null). dist 는 오름차순. */
    static Double eleAt(double[] dist, Double[] ele, double at) {
        if (dist == null || ele == null || dist.length == 0 || dist.length != ele.length) return null;
        int i = java.util.Arrays.binarySearch(dist, at);
        if (i < 0) {
            int hi = Math.min(-i - 1, dist.length - 1), lo = Math.max(hi - 1, 0);
            i = Math.abs(dist[lo] - at) <= Math.abs(dist[hi] - at) ? lo : hi;
        }
        return ele[i];
    }

    /** 순수 함수 - 이 산의 다른 코스 [course_id, 이름](이 코스는 빼고, 앱과 같은 이름 - ShareServlet.noteName), 많아야 OTHERS_MAX. */
    static List<String[]> others(JsonArray near, String self, JsonObject parks) {
        List<String[]> out = new ArrayList<>();
        if (near == null) return out;
        for (JsonElement e : near) {
            JsonObject o = e.getAsJsonObject();
            String oid = str(o, "course_id"), n = str(o, "name");
            if (oid == null || n == null || oid.equals(self) || !CourseQueries.validId(oid)) continue;
            if (out.size() < OTHERS_MAX) out.add(new String[] {oid, ShareServlet.noteName(parks, oid, n)});
        }
        return out;
    }

    /** 이 산의 다른 코스 몇 개까지(15차 E4). */
    static final int OTHERS_MAX = 5;

    /** 순수 함수 - 예상 시간(분): 공식 시간이 있으면 그것, 없으면 공단 기준 1km 34분(timeText 의 등산 · 장거리와 같은 값). */
    static int totalMin(int distM, Integer officialMin) {
        return officialMin != null ? officialMin : (int) Math.round(MountainServlet.hoursOf(distM) * 60);
    }

    /**
     * 순수 함수 - "해 지기(17:14) 30분 전까지 내려오려면 늦어도 12:40 출발" 글(15차 E7). 해 지기 30분 전은 따라가기 경고와 같은 선(hike.js - 예상 도착이 해 지기 30분 전보다 늦으면 알림).
     * 일몰은 들머리 자리 그 날(tidefly Astro - 미 해군 천문대 식, 1 ~ 2분). 해 뜨기 전에 나서야 하면 그렇다고. 해가 지지 않는 날 · 자리면 null.
     */
    static String sunsetLine(double lat, double lon, java.time.LocalDate day, int minutes) {
        int[] s = com.gh.routefly.tidefly.Astro.sun(lat, lon, day);
        if (s[1] < 0) return null;
        int latest = s[1] - 30 * 60 - minutes * 60;
        String set = hm(s[1]);
        if (s[0] >= 0 && latest < s[0]) return "오늘 해 뜨기(" + hm(s[0]) + ") 전에 나서야 해 지기(" + set + ") 30분 전에 내려오는 긴 코스입니다";
        return "오늘 해 지기(" + set + ") 30분 전까지 내려오려면 늦어도 " + hm(latest) + " 출발(예상 시간 기준)";
    }

    private static String hm(int sec) {
        return sec / 3600 + ":" + String.format(Locale.ROOT, "%02d", sec % 3600 / 60);
    }

    /** 코스 모양 그림 점 수 상한. */
    static final int SHAPE_MAX = 200;

    /**
     * 순수 함수 - 코스 모양 SVG(15차 E5): 위경도를 그 자리 위도의 cos 로 맞춘 평면에 그린 선(지도 타일 · 스크립트 없음), 들머리 ● · 날머리 ■ · 가장 높은 곳 ▲.
     * 점이 둘보다 적으면 "".
     */
    static String shapeSvg(double[] lat, double[] lon, Double[] ele) {
        if (lat == null || lon == null || lat.length < 2 || lat.length != lon.length) return "";
        double k = Math.cos(Math.toRadians(lat[0])), minX = Double.MAX_VALUE, maxX = -Double.MAX_VALUE, minY = Double.MAX_VALUE, maxY = -Double.MAX_VALUE;
        for (int i = 0; i < lat.length; i++) {
            minX = Math.min(minX, lon[i] * k); maxX = Math.max(maxX, lon[i] * k);
            minY = Math.min(minY, lat[i]); maxY = Math.max(maxY, lat[i]);
        }
        double span = Math.max(Math.max(maxX - minX, maxY - minY), 1e-6);
        final int S = 300, P = 12;
        double sc = (S - 2 * P) / span, ox = P + ((S - 2 * P) - (maxX - minX) * sc) / 2, oy = P + ((S - 2 * P) - (maxY - minY) * sc) / 2;
        int step = Math.max(1, (int) Math.ceil(lat.length / (double) SHAPE_MAX)), top = -1;
        StringBuilder line = new StringBuilder();
        final double x0 = minX, y0 = minY;
        java.util.function.IntFunction<String> pt = i -> String.format(Locale.ROOT, "%.1f,%.1f", ox + (lon[i] * k - x0) * sc, S - (oy + (lat[i] - y0) * sc));
        for (int i = 0; i < lat.length; i++) {
            if (i % step == 0 || i == lat.length - 1) line.append(pt.apply(i)).append(' ');
            if (ele != null && i < ele.length && ele[i] != null && (top < 0 || ele[i] > ele[top])) top = i;
        }
        String a = pt.apply(0), z = pt.apply(lat.length - 1);
        StringBuilder b = new StringBuilder("<svg class=\"prof shape\" viewBox=\"0 0 " + S + " " + S + "\" width=\"100%\" style=\"max-width:" + S + "px\" role=\"img\" aria-label=\"코스 모양: 들머리 ●, 날머리 ■"
                + (top >= 0 ? ", 가장 높은 곳 ▲" : "") + "\">");
        b.append("<polyline points=\"").append(line.toString().trim()).append("\" fill=\"none\" stroke=\"#4da3ff\" stroke-width=\"3\" stroke-linejoin=\"round\" stroke-linecap=\"round\"/>");
        String[] ac = a.split(","), zc = z.split(",");
        b.append("<circle cx=\"").append(ac[0]).append("\" cy=\"").append(ac[1]).append("\" r=\"6\" fill=\"#51cf66\"/>");
        b.append("<rect x=\"").append(String.format(Locale.ROOT, "%.1f", Double.parseDouble(zc[0]) - 5)).append("\" y=\"").append(String.format(Locale.ROOT, "%.1f", Double.parseDouble(zc[1]) - 5))
                .append("\" width=\"10\" height=\"10\" fill=\"#ff8787\"/>");
        if (top >= 0) {
            String[] tc = pt.apply(top).split(",");
            double tx = Double.parseDouble(tc[0]), ty = Double.parseDouble(tc[1]);
            b.append(String.format(Locale.ROOT, "<polygon points=\"%.1f,%.1f %.1f,%.1f %.1f,%.1f\" fill=\"#ffd43b\"/>", tx, ty - 7, tx - 6, ty + 5, tx + 6, ty + 5));
        }
        return b.append("</svg><p class=\"dim profCap\">● 들머리 · ■ 날머리").append(top >= 0 ? " · ▲ 가장 높은 곳" : "").append(" - 위가 북쪽</p>").toString();
    }

    /** 순수 함수 - 거꾸로 걸을 때 누적 거리(끝까지 - 거리, 차례도 거꾸로). */
    static double[] reverseDist(double[] dist) {
        if (dist == null) return null;
        double total = dist.length > 0 ? dist[dist.length - 1] : 0;
        double[] out = new double[dist.length];
        for (int i = 0; i < dist.length; i++) out[i] = total - dist[dist.length - 1 - i];
        return out;
    }

    static double[] reverse(double[] a) {
        if (a == null) return null;
        double[] out = new double[a.length];
        for (int i = 0; i < a.length; i++) out[i] = a[a.length - 1 - i];
        return out;
    }

    static Double[] reverse(Double[] a) {
        if (a == null) return null;
        Double[] out = new Double[a.length];
        for (int i = 0; i < a.length; i++) out[i] = a[a.length - 1 - i];
        return out;
    }

    /** 순수 함수 - 거꾸로 걸을 때 지점(dist_m = 끝까지 - dist_m, 차례도 거꾸로). 원래 것은 그대로. */
    static JsonArray reversePois(JsonArray pois, double total) {
        JsonArray out = new JsonArray();
        if (pois == null) return out;
        for (int i = pois.size() - 1; i >= 0; i--) {
            JsonObject p = pois.get(i).getAsJsonObject().deepCopy();
            if (p.has("dist_m") && !p.get("dist_m").isJsonNull()) p.addProperty("dist_m", (int) Math.round(Math.max(0, total - p.get("dist_m").getAsDouble())));
            out.add(p);
        }
        return out;
    }

    /** 매뉴얼 1편 따라가기(코스 모음 기능별 사용법 첫 줄과 같은 영상). */
    static final String HOWTO_FOLLOW = "https://youtu.be/nHchQthrvvg";

    /** 순수 함수 - 출발점 좌표가 있는 코스인가. */
    static boolean hasStart(JsonObject c) {
        return NowServlet.start(c) != null;
    }

    /** 국립공원 스탬프투어 인증지가 코스 선에서 이만큼(m) 안이면 코스 페이지에 냄. */
    static final double STAMP_NEAR_M = 300;

    /** 순수 함수 - 코스 선 STAMP_NEAR_M 안의 스탬프투어 인증지 [이름, 공원, 길에서 m, 출발에서 m], 코스 차례대로(2026-10-28 홍TV님). */
    static List<Object[]> stampsOn(JsonArray stamps, double[] lat, double[] lon, double[] dist) {
        List<Object[]> out = new java.util.ArrayList<>();
        if (stamps == null || lat == null || lat.length == 0) return out;
        for (JsonElement e : stamps) {
            JsonObject s = e.getAsJsonObject();
            if (!s.has("lat") || !s.has("lon") || !s.get("lat").isJsonPrimitive()) continue;
            double sl = s.get("lat").getAsDouble(), so = s.get("lon").getAsDouble(), best = Double.MAX_VALUE;
            int at = 0;
            for (int i = 0; i < lat.length; i++) { double d = MountainServlet.distM(sl, so, lat[i], lon[i]); if (d < best) { best = d; at = i; } }
            if (best <= STAMP_NEAR_M) out.add(new Object[] {str(s, "name"), str(s, "park"), (int) Math.round(best), dist != null && at < dist.length ? (int) Math.round(dist[at]) : 0});
        }
        out.sort((a, b) -> Integer.compare((Integer) a[3], (Integer) b[3]));
        return out;
    }

    /**
     * 코스 페이지에 더 넣을 것(15차 E4 · E5 · E7) - lat · lon(코스 점, 모양 그림), others(이 산의 다른 코스 [course_id, name], 많아야 OTHERS_MAX), day(오늘 - 해 지기 전 하산 출발 시각).
     * 없으면 null(그 칸 없음).
     */
    record Extra(double[] lat, double[] lon, List<String[]> others, java.time.LocalDate day) {
    }

    static String page(JsonObject c, JsonObject peak, JsonObject info, double[] dist, Double[] ele, JsonArray pois, boolean index, String base, List<Object[]> stamps, Extra extra) {
        String id = str(c, "course_id"), name = str(c, "name"), kind = str(c, "kind"), kl = kindLabel(kind);
        String peakId = peak == null ? null : str(peak, "id") != null ? str(peak, "id") : str(peak, "name");
        int d = c.get("distance_m").getAsInt();
        // 오르막은 산 페이지와 같게 바로잡음(DB 오르막이 최고점 - 출발점보다 작으면 그 값 - Steep.fill 과 같은 규칙)
        Integer asc = Steep.ascent(num(c, "ascent_m"), ele == null ? null : Steep.minClimb(ele)), desc = num(c, "descent_m"), hi = num(c, "ele_max_m"), lo = num(c, "ele_min_m");
        boolean hike = "hike".equals(kind) || CourseQueries.TREK.equals(kind);
        String url = base + "/c/" + id;
        String summary = String.format(Locale.ROOT, "%.2fkm", d / 1000.0) + (asc != null ? String.format(Locale.KOREA, " · 오르막 %,dm", asc) : "")
                + " · " + timeText(kind, d, asc, desc, officialMin(info, d)).replaceFirst("\\(.*\\)$", "");
        String title = name + (name.endsWith("코스") ? "" : " " + kl + " 코스");
        String metaDesc = name + " - " + kl + " 코스 " + summary + ". 고도 그림 · 지나는 곳 · 가는 길, 3D 지형 위로 미리 날아 보고 핸드폰으로 따라 걷기.";
        // 100대 명산 정상에 닿는 코스는 그 산의 공유 그림(OgServlet /og/m/산.png - 2026-11-12 점검: 코스 공유가 모두 같은 og.png 였음)
        StringBuilder b = new StringBuilder(MountainServlet.head(title, metaDesc, url, base, null, peakId != null ? base + "/og/m/" + MountainServlet.enc(peakId) + ".png" : null, index));
        // 경로 표시(검색 결과에 "routefly › 100대 명산 코스 › 산 › 코스", 2026-11-07 전체 점검 4단계) - 위 ‹ 링크와 같은 길
        b.append(peakId != null
                ? MountainServlet.breadcrumb(new String[][] {{MountainServlet.isMore(peak) ? "등산 코스" : "100대 명산 코스", base + "/m/"}, {peakId, base + "/m/" + MountainServlet.enc(peakId)}, {name, url}})
                : MountainServlet.breadcrumb(new String[][] {{"코스 모음", base + "/m/"}, {name, url}}));
        b.append(MountainServlet.topBar("🥾 " + esc(name), null)).append("<main class=\"cp\">");   // 위 줄(2026-12-06 홍TV님) - "‹ 산 · ‹ 코스 모음" 대신 아래 설명 줄의 산 이름이 그 산 페이지로
        b.append("<h1>").append(esc(name)).append("</h1>");
        b.append("<p class=\"lead\">").append(kl).append(" 코스").append(peakId != null ? (MountainServlet.isMore(peak) ? " · " : " · 100대 명산 ") + "<a href=\"" + REL + "/m/" + esc(MountainServlet.enc(peakId)) + "\">" + esc(peakId) + "</a>" : "").append("</p>");
        String made = CourseSource.line(CourseSource.of(id), false);   // 출처 · 만든 이(2026-11-01 홍TV님 - 이름에 넣지 않고 따로 한 줄)
        if (!made.isEmpty()) b.append("<p class=\"dim made\">").append(esc(made)).append("</p>");

        // 단추 - 맨 위로(2027-01-02 홍TV님 "두 개 다 하시오" - 발전 검토: 다음에서 코스 페이지로 온 손님 대부분이 한 화면만 보고 감, PC-455 · 456) ·
        // 🥾 이 코스 따라가기 · ⛑ 오늘 이 산 안전(산 페이지 🕒 지금 칸). data-use - 누른 수만 셈(js/seen.js rfUse → /api/use)
        String m = peakId != null ? "&amp;m=" + esc(MountainServlet.enc(peakId)) : "";
        // 따라가기를 맨 앞 주 단추로(2026-11-07 전체 점검: 세 단추가 같은 테두리라 할 일이 눈에 안 띄었음)
        b.append("<p class=\"go\"><a class=\"main\" href=\"").append(REL).append("/hike.html?lang=ko#c=").append(esc(id)).append(MountainServlet.revArg(c)).append(m).append("\" data-use=\"c-follow\">🥾 이 코스 따라가기</a>")
                .append(peakId != null ? "<a class=\"safe\" href=\"" + REL + "/m/" + esc(MountainServlet.enc(peakId)) + "#now\" data-use=\"c-safe\">⛑ 오늘 이 산 안전</a>"
                        : hasStart(c) ? "<a class=\"safe\" href=\"#now\" data-use=\"c-safe\">⛑ 오늘 출발점 안전</a>" : "")   // 산 페이지가 없는 코스는 이 페이지의 🕒 칸(2027-01-02 홍TV님 "출발점 안전 넣기")
                .append("<a href=\"").append(REL).append("/index.html?lang=ko#c=").append(esc(id)).append(m).append("\">🛩 3D 로 미리 날기</a>");
        double[] start = peak != null ? MountainServlet.trailhead(c, peak) : new double[] {c.get("start_lat").getAsDouble(), c.get("start_lon").getAsDouble()};
        if (start != null) b.append("<a href=\"").append(esc(MountainServlet.kakaoTo(name.replaceFirst(" · .*$", "") + " 출발점", start)))
                .append("\" target=\"_blank\" rel=\"noopener\">🚌 출발점 가는 길</a>");
        if (start != null) b.append(MountainServlet.tmapA(name.replaceFirst(" · .*$", "") + " 출발점", start, "nav"));   // 🚗 티맵(휴대폰만, 2026-11-09)
        b.append("</p>");
        // 처음 온 손님 길 하나(2027-01-02 발전 검토 마3, 홍TV님 "남은 작업 있으면 한꺼번에 작업해") - 코스 모음 매뉴얼 "1 따라가기" 영상(MountainServlet 안내 묶음과 같은 주소)
        b.append("<p class=\"howto\">처음이세요? <a href=\"").append(HOWTO_FOLLOW).append("\" target=\"_blank\" rel=\"noopener\" data-use=\"c-howto\">▶ 따라가기 사용법 영상</a></p>");
        // 요약
        Double steep = ele == null ? null : Steep.steepest(dist, ele);
        b.append("<dl class=\"sum\"><dt>거리</dt><dd>").append(String.format(Locale.ROOT, "%.2fkm", d / 1000.0)).append("</dd>");
        if (asc != null) b.append("<dt>오르막 · 내리막</dt><dd>").append(String.format(Locale.KOREA, "%,dm", asc)).append(desc != null ? String.format(Locale.KOREA, " · %,dm", desc) : "").append("</dd>");
        if (hi != null) b.append("<dt>높이</dt><dd>").append(lo != null ? String.format(Locale.KOREA, "%,dm ~ ", shownEle(lo)) : "").append(String.format(Locale.KOREA, "%,dm", shownEle(hi))).append("</dd>");
        b.append("<dt>예상 시간</dt><dd>").append(timeText(kind, d, asc, desc, officialMin(info, d))).append("</dd>");
        String sun = hike && extra != null && extra.day() != null && c.has("start_lat") && !c.get("start_lat").isJsonNull()
                ? sunsetLine(c.get("start_lat").getAsDouble(), c.get("start_lon").getAsDouble(), extra.day(), totalMin(d, officialMin(info, d))) : null;
        if (sun != null) b.append("<dt>해 지기 전 하산</dt><dd>").append(sun).append("</dd>");   // 15차 E7 - 산행 계획 때 보게(전에는 따라가기를 시작한 뒤에만)
        if (str(c, "summit_miss") != null) b.append("<dt>주의</dt><dd>⚠ ").append(esc(str(c, "summit_miss"))).append(" 정상 미포함 - 이 선은 이름의 정상까지 가지 않습니다</dd>");
        if (hike) {
            String lvOff = info != null ? str(info, "level") : null;   // 공단 난이도가 있으면 그것 하나(2026-11-03 홍TV님 점검: 두 난이도가 엇갈렸음)
            String chip = lvOff != null && !lvOff.isBlank() ? MountainServlet.officialChip(lvOff) : MountainServlet.levelChip(d, asc, steep, false);
            if (!chip.isEmpty()) b.append("<dt>난이도</dt><dd>").append(chip).append(SteepRank.slopeText(d, asc, steep, false)).append("</dd>");
        }
        b.append("</dl>");
        // 🕒 지금 이 코스 출발점 - 산 페이지가 없는 코스만(2027-01-02 홍TV님 "출발점 안전 넣기"). 페이지는 하루 담아 두므로 칸은 js/course-page.js 가 /api/now?c= 로 채움(출발점은 서버가 DB 에서)
        if (peakId == null && hasStart(c)) b.append("<section id=\"now\" data-c=\"").append(esc(id)).append("\"><h2>🕒 지금 ").append(NowServlet.START_NAME)
                .append("</h2><p class=\"dim\">기상청 · 산림청 특보 · 레이더 비 · 산불위험 · 날씨를 받는 중입니다(화면에서 js 가 켜져 있어야 보입니다).</p></section>");
        if (info != null) {   // 국립공원 공식 정보(route_course_info)
            Integer up = num(info, "up_min"), down = num(info, "down_min");
            b.append("<section><h2>국립공원 공식 안내</h2><ul class=\"tips\">");
            if (up != null || down != null) b.append("<li>").append(up != null ? "오르는 시간 " + up + "분" : "").append(up != null && down != null ? " · " : "")
                    .append(down != null ? "내려오는 시간 " + down + "분" : "").append("</li>");
            if (str(info, "level") != null) b.append("<li>난이도 ").append(esc(str(info, "level"))).append("</li>");
            if (str(info, "notice") != null) b.append("<li>통제 · 알림: ").append(esc(str(info, "notice"))).append("</li>");
            b.append("</ul></section>");
        }
        // 🅿️ · 🚌 들머리 가는 길(배치가 들머리 1km 안에서 넣은 주차장 · 정류장 - 따라가기 hike.js accessOf 와 같은 고르기, 2026-11-07 전체 점검 4단계)
        List<Object[]> acc = access(pois);
        if (!acc.isEmpty()) {
            b.append("<section><h2>들머리 가는 길</h2><ul class=\"tips\">");
            for (Object[] a : acc)
                b.append("<li>").append((Boolean) a[2] ? "🅿️ " : "🚌 ").append("<b>").append(esc((String) a[0])).append("</b> <span>출발점에서 약 ")
                        .append(String.format(Locale.KOREA, "%,d", (Integer) a[1])).append("m</span>")
                        .append((Boolean) a[2] && a[3] != null ? " " + MountainServlet.tmapA((String) a[0], (double[]) a[3], "pk") : "")   // 주차장으로 🚗 티맵(휴대폰만, 2026-11-09)
                        .append("</li>");
            b.append("</ul><p class=\"tip\">OpenStreetMap 지명이라 바뀌었을 수 있습니다. 주차 요금 · 버스 시간은 현지 안내를 확인하세요.</p></section>");
        }
        // 고도 그림
        String svg = profileSvg(dist, ele);
        if (!svg.isEmpty()) b.append("<section><h2>고도 그림</h2>").append(svg).append("</section>");
        // 코스 모양(15차 E5) - 코스 점 위경도로 그린 선(지도 타일 없음), 들머리 · 날머리 · 가장 높은 곳 표시
        String shape = extra == null ? "" : shapeSvg(extra.lat(), extra.lon(), ele);
        if (!shape.isEmpty()) b.append("<section><h2>코스 모양</h2>").append(shape).append("</section>");
        // 🏅 국립공원 스탬프투어 인증지(data/np-stamps.json - 국립공원공단 공식 목록, 2026-10-28)
        if (stamps != null && !stamps.isEmpty()) {
            b.append("<section><h2>국립공원 스탬프투어 인증지</h2><ul class=\"tips\">");
            for (Object[] s : stamps)
                b.append("<li><b>").append(esc((String) s[0])).append("</b> <span>").append(String.format(Locale.ROOT, "%.1fkm", (Integer) s[3] / 1000.0))
                        .append((Integer) s[2] > 50 ? " · 길에서 " + s[2] + "m" : "").append("</span></li>");
            b.append("</ul><p class=\"tip\">따라가기로 가까이 가면 다녀감이 남습니다(이 핸드폰). 실제 스탬프는 현장 스탬프북 · 국립공원공단 앱으로 받으세요.</p></section>");
        }
        // 🏠 이 코스가 지나는 국립공원 대피소 · 예약(2026-11-19 홍TV님 "2번으로 해줘") - 검색과 같은 거리(POI_NEAR_M) 안만
        b.append(Shelters.block(Shelters.current(), Shelters.onCourse(Shelters.current(), pois), REL, false));
        // 지나는 곳
        List<Object[]> ps = passes(pois, dist, ele);
        if (!ps.isEmpty()) {
            b.append("<section><h2>지나는 곳</h2><ol class=\"pass\">");
            for (Object[] p : ps) {
                b.append("<li><b>").append(esc((String) p[0])).append("</b> <span>").append(String.format(Locale.ROOT, "%.1fkm", (Integer) p[1] / 1000.0))
                        .append(p[2] != null ? String.format(Locale.KOREA, " · 해발 %,dm", Math.round((Double) p[2])) : "")
                        .append((Integer) p[3] > SIDE_M ? " · 길에서 " + p[3] + "m 옆" : "").append("</span></li>");
            }
            b.append("</ol></section>");
        }
        // 이 산의 다른 코스(15차 E4 - 위 ‹ 산 이름 링크 하나뿐이라 코스 쪽이 "발견됨 - 색인 안 됨" 으로 몰릴 위험)
        if (peakId != null && extra != null && extra.others() != null && !extra.others().isEmpty()) {
            b.append("<section><h2>").append(esc(peakId)).append("의 다른 코스</h2><ul class=\"tips\">");
            for (String[] o : extra.others()) b.append("<li><a href=\"").append(REL).append("/c/").append(esc(o[0])).append("\">").append(esc(o[1])).append("</a></li>");
            b.append("</ul><p class=\"tip\"><a href=\"").append(REL).append("/m/").append(esc(MountainServlet.enc(peakId))).append("#trails\">").append(esc(peakId)).append(" 코스 모두 보기 ›</a></p></section>");
        }
        String day = str(c, "imported_at");
        if (day != null && day.length() >= 10)   // 코스를 넣은 날(검색 사이트가 날짜로 읽음 - 2026-10-19 다음 문서분석 "날짜 -")
            b.append("<p class=\"dim\">코스 자료 날짜 <time datetime=\"").append(esc(day.substring(0, 10))).append("\">").append(esc(day.substring(0, 10))).append("</time></p>");
        b.append("<p class=\"dim\">예상 시간은 국립공원 공식 시간이 있으면 그 시간, 없으면 위 기준으로 어림한 값이고, 난이도는 routefly 가 거리 · 오르막으로 어림한 값입니다(공식 등급이 아님). 코스 자료는 참고용이니 현지 안내판 · 통제를 꼭 따르세요.</p>");
        if (hike) b.append(MountainServlet.tips());
        String src = source(id);
        if (!src.isEmpty()) b.append("<p class=\"dim\">코스 자료: ").append(src).append("</p>");   // 이미 이스케이프 · 링크가 든 고정 글
        // 🏨 근처 숙소 찾기 칸(2026-11-04 홍TV님 "코스 페이지도 똑같이" - 산 페이지처럼 펴 둔 검색 칸만, 트립닷컴 한 줄은 뺌).
        // 미리 채울 곳은 산 이름만(100대 명산이면 그 산, 아니면 코스 이름 앞) - 산 페이지의 숙박 거점(월출산 → 천황사)은 그 산 대표 들머리라
        // 다른 쪽 코스(구정봉 → 홍계골 - 도갑사 쪽)에 맞지 않음(2026-11-04 홍TV님 "거긴데 왜 천황사를"). js/course-page.js 가 course-kit staySearch 로 붙임
        b.append(MountainServlet.staySearchBox(peakId != null ? peakId : name.replaceFirst(" · .*$", ""), false));
        // 🎒 추천 상품(쿠팡 파트너스 상품 하나, 설정이 있을 때만 - js/course-page.js 가 채움) · PC 양옆 광고 자리 - 검색에 내는 코스만(점검 14차 E1 · E3: 사람이 가장 많이 들어오는 곳)
        if (index) b.append("<section id=\"featC\" hidden><h2>🎒 추천 상품 · 광고</h2></section>");
        if (index) b.append(Ads.box("c")).append(Ads.rails());   // 광고(설정이 있을 때만, 2026-10-28) - 검색에 내는 코스만(점검 11차 D10: noindex 틀 글 페이지에 광고가 붙으면 "가치 낮은 콘텐츠" 심사 위험)
        if (peakId == null && hasStart(c)) b.append("<script src=\"").append(REL).append("/").append(AssetVersion.of("js/safe-card.js")).append("\"></script>");   // 🕒 출발점 칸의 갖고 갈 것 체크를 그날 이 기기에(PC-461)
        b.append("<script src=\"").append(REL).append("/").append(AssetVersion.of("js/kit-m.js")).append("\"></script><script src=\"").append(REL).append("/")
                .append(AssetVersion.of("js/course-page.js")).append("\"></script>");   // 숙소 찾기 칸만(날씨 · 찜 칸 없음 - mountain.js 는 붙이지 않음)
        b.append(MountainServlet.foot(null, false));
        return b.toString();
    }

    static String notFoundPage(String base) {
        return MountainServlet.head("코스를 찾지 못했습니다", "routefly 등산 · 걷기 · 자전거 코스", base + "/m/", base, null, null, false)
                + "<main><h1>코스를 찾지 못했습니다</h1><p>지워졌거나 주소가 바뀐 코스입니다. <a href=\"" + REL + "/m/\">코스 모음</a> · <a href=\""
                + REL + "/hike.html?lang=ko\">따라가기에서 찾기</a></p>" + MountainServlet.foot(null, false);
    }

    static String failPage(String base) {
        return MountainServlet.head("잠시 뒤 다시 열어 주세요", "routefly 코스", base + "/m/", base, null, null, false)
                + "<main><h1>잠시 뒤 다시 열어 주세요</h1><p>코스 자료를 읽지 못했습니다. <a href=\"" + REL + "/m/\">코스 모음</a></p>" + MountainServlet.foot(null, false);
    }

    private JsonArray peaks() {
        JsonArray p = peaks;
        if (p == null) peaks = p = readPeaks(getServletContext());
        return p;
    }

    private JsonArray npStamps() {
        JsonArray p = npStamps;
        if (p == null) {
            try (InputStream in = getServletContext().getResourceAsStream("/data/np-stamps.json")) {
                JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
                p = e != null && e.isJsonObject() && e.getAsJsonObject().has("stamps") ? e.getAsJsonObject().getAsJsonArray("stamps") : new JsonArray();
            } catch (Exception e) {
                p = new JsonArray();
            }
            npStamps = p;
        }
        return p;
    }

    private JsonObject parks() {
        JsonObject n = parks;
        if (n == null) parks = n = readParks(getServletContext());
        return n;
    }

    /** data/mountains100.json 의 peaks - 못 읽으면 빈 것(사이트맵도 씀). */
    static JsonArray readPeaks(ServletContext ctx) {
        try (InputStream in = ctx.getResourceAsStream("/data/mountains100.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            JsonArray hundred = e != null && e.isJsonObject() && e.getAsJsonObject().has("peaks") ? e.getAsJsonObject().getAsJsonArray("peaks") : new JsonArray();
            return MountainServlet.plusMore(hundred, MountainServlet.readMore(ctx));   // 이름난 산(100대 밖, 2026-11-27)도 - 코스 화면 ‹ 산 · 공유 그림 · 사이트맵
        } catch (Exception e) {
            log.warn("[COURSE-PAGE] mountains100.json 못 읽음 - {}", e.toString());
            return new JsonArray();
        }
    }

    /** data/park-notes.json 의 parks - 못 읽으면 빈 것(사이트맵도 씀). */
    static JsonObject readParks(ServletContext ctx) {
        try (InputStream in = ctx.getResourceAsStream("/data/park-notes.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            return e != null && e.isJsonObject() && e.getAsJsonObject().has("parks") ? e.getAsJsonObject().getAsJsonObject("parks") : new JsonObject();
        } catch (Exception e) {
            return new JsonObject();
        }
    }

    private static Integer num(JsonObject o, String k) {
        JsonElement e = o.get(k);
        return e == null || e.isJsonNull() ? null : (int) Math.round(e.getAsDouble());
    }

    private static String str(JsonObject o, String k) {
        JsonElement e = o.get(k);
        return e == null || e.isJsonNull() ? null : e.getAsString();
    }

    private static String esc(String s) {
        return ShareServlet.esc(s == null ? "" : s);
    }
}
