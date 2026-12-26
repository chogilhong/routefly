package com.gh.routefly.web;

import java.io.IOException;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * 잡지 못한 예외 · 500 화면(점검 19차 S2, 2026-12-26 홍TV님 "전부 고쳐" - web.xml 이 404 하나만 정해, 스택을 숨기는 것이
 * 톰캣 설정 ErrorReportValve showReport=false 에만 기댔음. 그 설정이 없는 톰캣에서는 예외 글 · 스택 · 톰캣 판이 나갔음).
 * WEB-INF/web.xml 의 error-page 500 · java.lang.Throwable 가 부름. 예외 글 · 받은 주소는 쓰지 않음. /api 는 JSON 한 줄.
 */
@WebServlet(urlPatterns = {"/server-error"})
public class ServerErrorServlet extends HttpServlet {

    /** 순수 함수 - 그 요청이 /api 인가(ctx - 앱 경로, uri - 원래 요청 주소). */
    static boolean api(String ctx, String uri) {
        return uri != null && uri.startsWith((ctx == null ? "" : ctx) + "/api/");
    }

    /** 순수 함수 - 500 화면. */
    static String page(String ctx) {
        return "<!doctype html><html lang=\"ko\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
            + "<meta name=\"robots\" content=\"noindex\"><title>잠시 문제가 생겼습니다 - routefly</title>"
            + "<style>body{margin:0;background:#0b1016;color:#e9eef4;font:16px/1.6 system-ui,-apple-system,'Noto Sans KR',sans-serif}"
            + "main{max-width:480px;margin:0 auto;padding:32px 16px}main a{display:block;margin:10px 0;padding:12px 14px;min-height:44px;box-sizing:border-box;border-radius:12px;background:#1b222c;color:#38d9ea;text-decoration:none;font-weight:600}</style></head>"
            + "<body><main><h1>잠시 문제가 생겼습니다</h1><p>서버에서 이 화면을 만들지 못했습니다. 잠시 뒤 다시 열어 주세요.</p>"
            + "<p lang=\"en\">Something went wrong on our side. Please try again in a moment.</p>"
            + "<a href=\"" + ctx + "/m/\">⛰ 100대 명산 · 코스 모음 ›</a>"
            + "<a href=\"" + ctx + "/hike.html\">🥾 따라가기 ›</a>"
            + "</main></body></html>";
    }

    @Override
    protected void service(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if (resp.isCommitted()) return;
        resp.resetBuffer();
        resp.setStatus(HttpServletResponse.SC_INTERNAL_SERVER_ERROR);
        resp.setHeader("Cache-Control", "no-store");
        Object uri = req.getAttribute("jakarta.servlet.error.request_uri");
        if (api(req.getContextPath(), uri == null ? null : uri.toString())) {
            resp.setContentType("application/json;charset=UTF-8");
            resp.getWriter().write("{\"error\":\"서버 오류 - 잠시 뒤 다시 시도해 주세요.\"}");
            return;
        }
        resp.setContentType("text/html;charset=UTF-8");
        resp.getWriter().write(page(req.getContextPath()));
    }
}
