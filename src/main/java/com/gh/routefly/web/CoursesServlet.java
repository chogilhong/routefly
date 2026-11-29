package com.gh.routefly.web;

import java.io.IOException;
import java.sql.Connection;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;

/**
 * 코스 목록. {@code GET /api/courses[?q=이름][&bbox=minLon,minLat,maxLon,maxLat][&kind=hike]}
 *
 * <ul>
 *   <li>{@code q} - 이름 검색(부분 일치, 예: "공룡" → "설악산 공룡능선").</li>
 *   <li>{@code bbox} - 그 화면 범위에 걸치는 코스만(공간 인덱스).</li>
 *   <li>최대 {@value CourseQueries#LIST_LIMIT}개. 더 있으면 {@code truncated: true} - 화면이 "확대하거나 검색하세요" 를 띄웁니다.
 *       지도 범위로 받을 때는 범위 가운데에서 가까운 코스부터, 잘렸으면 {@code grid: [{n, lon, lat}, ...]}(격자 칸마다 코스 수)도 보냅니다.</li>
 * </ul>
 * 경로 점은 빼고 요약만 보냅니다 - 코스를 고르면 화면이 {@code /api/course} 로 한 코스를 받습니다.
 */
@WebServlet(urlPatterns = {"/api/courses"})
public class CoursesServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private static final Logger log = LogManager.getLogger(CoursesServlet.class);

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        double[] bbox;
        String kind;
        String q = CourseQueries.parseQuery(req.getParameter("q"));
        try {
            bbox = CourseQueries.parseBbox(req.getParameter("bbox"));
            kind = CourseQueries.parseKind(req.getParameter("kind"));
        } catch (IllegalArgumentException e) {
            Json.fail(resp, HttpServletResponse.SC_BAD_REQUEST, e.getMessage());
            return;
        }
        String key = ResultCache.key("courses", bbox, kind, q), ver = ResultCache.LISTS.version();
        if (ResultCache.LISTS.send(req, resp, key, ver)) return;
        try (Connection c = Db.open()) {
            JsonArray courses = CourseQueries.list(c, bbox, kind, q);
            Steep.fill(c, courses, Peaks.tops(getServletContext()), Peaks.named(getServletContext()), Peaks.passTops(getServletContext()));   // 등산 코스마다 가장 가파른 1km 경사(steep_pct) - 난이도, 정상을 지나면 최고 높이는 공식 값(2026-10-16)
            boolean truncated = courses.size() > CourseQueries.LIST_LIMIT;   // 빼기 전에 - 잘렸는지는 읽은 줄 수로(2026-10-30 점검)
            if (truncated) courses.remove(courses.size() - 1);
            Steep.dropFarMiss(courses);   // 이름의 정상에서 1km 넘게 먼 선은 목록에서 뺌(링크로는 열림 - 2026-10-30 홍TV님 "해줘")
            JsonObject out = new JsonObject();
            out.addProperty("success", true);
            out.add("courses", courses);
            out.addProperty("truncated", truncated);
            // 넓은 범위라 잘렸으면 격자 칸마다 코스 수 - 화면이 전국 분포를 원으로 그립니다(2026-10-09)
            if (truncated && bbox != null && q == null) out.add("grid", CourseQueries.grid(c, bbox, kind));
            ResultCache.LISTS.ok(req, resp, key, ver, out);
        } catch (Exception e) {
            log.warn("[COURSES] 조회 실패 - {} (DB 접속 설정 db.url 등 · 표 routefly-batch sql/route_ddl.sql 확인)", e.toString());
            Json.fail(resp, HttpServletResponse.SC_INTERNAL_SERVER_ERROR,
                    "코스를 읽지 못했습니다. 잠시 뒤 다시 해 주세요.");
        }
    }
}
