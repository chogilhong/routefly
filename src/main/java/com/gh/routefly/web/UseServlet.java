package com.gh.routefly.web;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * 기능 쓰임 수(2027-01-02 홍TV님 "그럼 두 개 다 하시오" - 발전 검토 6장 2) - js/seen.js 의 rfUse 가 따라가기 시작 · 산행 끝냄 · GPX 열기 · 3D 영상 만듦 ·
 * 코스 페이지 단추를 누를 때 ?k=이름 하나만 보냄(sendBeacon). 이름은 Stats.USES 표에 있는 것만, 그 날 사람 확인된 방문자만 · 한 사람 · 한 기능 하루 한 번.
 * 위치 · 걸은 길 · 사진 · 코스는 받지 않음. 운영자 기기 · 확인용 · 로봇은 안 셈(AdClickServlet 과 같은 거름). 아무것도 돌려주지 않음.
 */
@WebServlet(urlPatterns = {"/api/use"})
public class UseServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) {
        String ip = SecurityFilter.clientIp(req.getRemoteAddr(), req.getHeader("CF-Connecting-IP"), req.getHeader("X-Forwarded-For"));
        if (SeenServlet.why(req.getHeader("Cookie"), req.getHeader("User-Agent"), req.getHeader("Accept-Language")) == null)
            Stats.use(ip, req.getParameter("k"));
        resp.setHeader("Cache-Control", "no-store");
        resp.setStatus(HttpServletResponse.SC_NO_CONTENT);
    }
}
