package com.gh.routefly.web;

import java.io.IOException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.annotation.WebFilter;
import jakarta.servlet.http.HttpFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * 2026-10-09 보안 - 모든 응답에 보안 머리글, API · 공유 링크에는 요청 횟수 제한.
 * <ul>
 *   <li>X-Content-Type-Options nosniff - 글자 파일을 스크립트로 잘못 읽지 않게</li>
 *   <li>Referrer-Policy - 다른 사이트로 넘어갈 때 우리 주소(코스 · 위치가 든 #) 를 다 넘기지 않게</li>
 *   <li>X-Frame-Options · CSP frame-ancestors - 남의 사이트가 routefly 를 끼워 넣어 누르게 하는 것(클릭재킹) 막기</li>
 *   <li>CSP script-src 'self' · object-src · base-uri · form-action - 남의 스크립트 · 플러그인 · base 태그 · 폼 바꿔치기 막기({@link #CSP})</li>
 *   <li>/api/* · /s/* · /m/* · /c/* - 같은 곳에서 너무 잦은 요청은 429 ({@link RateLimiter})</li>
 * </ul>
 */
@WebFilter(urlPatterns = {"/*"})
public class SecurityFilter extends HttpFilter {

    private static final long serialVersionUID = 1L;
    static final RateLimiter LIMITER = new RateLimiter(120, 20);   // 한 곳에서 한꺼번에 120번, 그 뒤 1초 20번
    /**
     * 2026-10-11 오픈 전 점검: 표 전체를 훑는 무거운 요청(이름 검색 q · 공원 전체 · 전국 범위 목록)은 따로 더 좁게 - 한 곳에서 1초 20번이면
     * DB 연결 10개가 계속 묶일 수 있었음. 사람이 쓰는 빠르기(글자 칠 때마다 · 지도 넘길 때마다)는 걸리지 않습니다.
     */
    static final RateLimiter HEAVY = new RateLimiter(20, 2);
    /** 이보다 넓은 bbox(도² - 위도 × 경도 폭)는 무거운 요청으로 셉니다(전국은 약 6 × 7 = 42). */
    static final double HEAVY_BBOX_DEG2 = 4;

    /**
     * 2026-10-11 오픈 전 점검: 스크립트는 우리 서버 파일만(script-src 'self') - 화면 안 스크립트 · javascript: 주소를 모두 js 파일로 옮겨,
     * 혹시 이름 등에 스크립트가 끼어들어도 돌지 않게. 지도(MapLibre)는 일꾼을 blob: 으로 띄우므로 worker-src 에 blob:.
     * 이미지 · 지도 타일 · 지형(connect) 출처는 설정마다 달라 막지 않습니다.
     */
    static final String CSP_BASE = "default-src 'self' https: data: blob:; script-src 'self'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https:; "
            + "img-src 'self' https: data: blob:; connect-src 'self' https: data: blob:; frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'";
    /**
     * 점검 19차 S3(2026-12-26 홍TV님 "전부 고쳐"): frame-src 를 정하지 않아 default-src(https: 전체)를 따라 아무 https 칸(iframe)이나 들어올 수 있었음 -
     * 우리 칸(내 기록 도장 칸 series.html)만. connect-src 는 지도 바탕 · 지형 주소가 설정(map.*)마다 달라 그대로.
     */
    static final String CSP = CSP_BASE + "; frame-src 'self'";

    /**
     * 🧰 별거 별거(tools.html - 2026-10-18 홍TV님)만 카카오(다음) 우편번호 스크립트(*.daumcdn.net)를 더 허용. 다른 화면은 {@link #CSP} 그대로.
     * 우편번호 화면 자체는 iframe(postcode.map.kakao.com 등) - frame-src.
     */
    /**
     * 애드센스가 부르는 스크립트 곳 - 광고가 있는 모든 화면이 같은 좁은 목록(점검 14차 B1 따라가기 → 점검 17차 S4 모든 광고 화면, 2026-12-06):
     * *.google.com · *.gstatic.com 처럼 JSONP · 옛 라이브러리로 CSP 를 우회할 수 있는 넓은 곳은 뺌. 광고가 승인된 뒤 브라우저가 막힘을 알리면(CSP 위반) 정확한 곳만 더함.
     */
    static final String ADS_SRC = "https://pagead2.googlesyndication.com https://tpc.googlesyndication.com https://*.doubleclick.net https://*.adtrafficquality.google";

    // 도구 화면 맨 아래 광고 칸(2026-11-01 홍TV님)이 있어 애드센스 곳도 더함
    // *.kakaocdn.net - 스크립트 주소가 t1.kakaocdn.net 으로 바뀜(카카오 공지 2026-11-30 daumcdn 종료). 스크립트가 안에서 부르는 곳이 아직 daumcdn 일 수 있어 둘 다
    static final String CSP_TOOLS = CSP_BASE.replace("script-src 'self';", "script-src 'self' https://*.kakaocdn.net https://*.daumcdn.net " + ADS_SRC + "; "
            // postcode.v2.js 가 창 주소를 "//postcode.map.kakao.com" 처럼 써서 http(PC localhost)에서는 창도 http - 그 두 곳만 더(2026-10-18 PC). https 서버 · 앱은 https
            + "frame-src 'self' https: http://postcode.map.kakao.com http://postcode.map.daum.net;");

    /**
     * 산 · 코스 소개 페이지 - 구글 애드센스(2026-10-28, js/ads.js 가 부름). 애드센스가 부르는 스크립트 곳만 더함(화면 안 스크립트는 그대로 막음).
     */
    /** 애드센스 광고 칸(iframe)이 뜨는 곳 - 스크립트 곳과 같은 좁은 목록(점검 19차 S3). 승인 뒤 막힌 곳이 보이면 그곳만 더함. */
    static final String ADS_FRAME = "https://*.googlesyndication.com https://*.doubleclick.net https://*.adtrafficquality.google";
    static final String CSP_ADS = CSP_BASE.replace("script-src 'self';", "script-src 'self' " + ADS_SRC + "; ") + "; frame-src 'self' " + ADS_FRAME;

    /** 순수 함수 - 이 경로에 줄 CSP. */
    static String cspFor(String path) {
        if ("/tools.html".equals(path)) return CSP_TOOLS;
        // 따라가기(hike.html)는 코스 목록 양옆 광고 때문에(2026-11-24 홍TV님 "목록에서만, 세 번째(따라가기 지도) 화면에서는 광고는 달지 않아") - 광고 칸은 목록(#pick) 안에만, PC 1200px 넘을 때 · 앱 제외(js/ads.js)
        if ("/hike.html".equals(path)) return CSP_ADS;
        // 산악회 방 · 회사 사무실(산악회 토큰 · 회원 위치를 다룸)은 PC 양옆 광고에 따라가기와 같은 좁은 곳만(2026-11-24 홍TV님 "넓이를 통일 시키고 광고 넣어줘")
        if ("/party.html".equals(path) || "/party-office.html".equals(path)) return CSP_ADS;
        // 기록 보기(trip.html - 이 기기의 기록 · 사진을 읽음)도 오른쪽 칸 광고 카드에 좁은 곳만(2026-11-24 홍TV님 "trip 에 넣어줘")
        if ("/trip.html".equals(path)) return CSP_ADS;
        return path != null && (path.startsWith("/m/") || path.startsWith("/en/m/") || path.startsWith("/c/") || "/m".equals(path) || "/series.html".equals(path)
                || "/tidefly.html".equals(path) || "/dronefly.html".equals(path) || path.startsWith("/tide/")   // 출조 포인트 페이지(15차 E1)도 출조 화면처럼
                || "/party-guide.html".equals(path) || "/party-guide-en.html".equals(path)
                || "/games.html".equals(path)) ? CSP_ADS : CSP;   // 산악회 안내 · 게임도(2026-11-24 홍TV님 "넓이를 통일 시키고 광고" · "게임 옆에도 광고")   // 산악회 화면도(2026-11-24 홍TV님 "넓이를 통일 시키고 광고")   // 출조 · 드론도 PC 양옆 광고(2026-11-24 홍TV님 "넣을 만한 곳에는 전부")
    }

    @Override
    protected void doFilter(HttpServletRequest req, HttpServletResponse res, FilterChain chain) throws IOException, ServletException {
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        res.setHeader("X-Frame-Options", "SAMEORIGIN");
        String path = req.getServletPath() + (req.getPathInfo() == null ? "" : req.getPathInfo());
        res.setHeader("Content-Security-Policy", cspFor(path));
        res.setHeader("Permissions-Policy", "geolocation=(self), camera=(self), microphone=(), payment=()");
        // 2026-10-09 점검(totonian 과 같은 방식): HTTPS 로 받았을 때만 HSTS - 프록시가 TLS 를 푸는 구성에서는 붙지 않아 예전과 같음
        if (req.isSecure()) res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
        // 2026-10-10 점검: 서블릿 경로(디코딩 · ;매개변수 제거 뒤) - getRequestURI 로는 /%61pi/ · /api;x/ 가 제한 · noindex 를 피했음(path 는 위 CSP 에서 구함)
        // JSON 은 검색 결과에 나와서 좋을 것이 없습니다(공유 링크 /s/ 와 화면은 그대로 색인)
        if (path.startsWith("/api/")) res.setHeader("X-Robots-Tag", "noindex");
        if (limited(path)) {
            String ip = clientIp(req.getRemoteAddr(), req.getHeader("CF-Connecting-IP"), req.getHeader("X-Forwarded-For"));
            long now = System.currentTimeMillis();
            if (!LIMITER.allow(ip, now) || (heavy(path, req.getParameter("q"), req.getParameter("bbox")) && !HEAVY.allow(ip, now))) {
                res.setHeader("Retry-After", "5");
                Json.fail(res, 429, "요청이 너무 잦습니다. 잠시 뒤 다시 해 주세요.");
                Access.status(path, 429, now);
                return;
            }
        }
        chain.doFilter(req, res);
        Access.status(path, res.getStatus(), System.currentTimeMillis());   // 오늘 접속 분석 - 결과 번호 · 404 경로(2026-10-29)
    }

    /**
     * 순수 함수 - 횟수를 세는 경로인가. /stats · /check/heights - 열쇠 맞히기 막기, /m/ 산 소개 페이지도 DB 를 씀(2026-10-14).
     * /en/m/ 영어 산 페이지 · /og/ 공유 그림(그릴 때 무거움)도(2026-11-01 점검: 빠져 있어 마음대로 부를 수 있었음).
     */
    static boolean limited(String path) {
        return path.startsWith("/api/") || path.startsWith("/s/") || path.startsWith("/m/") || path.startsWith("/en/m/") || path.startsWith("/og/")
                || path.startsWith("/drone-quiz/")   // 점검 19차 S5 - 요청마다 문항 수백 개를 글로 만드는데 빠져 있었음
                || path.startsWith("/c/") || path.startsWith("/tide/") || path.equals("/stats") || path.startsWith("/check/")
                || path.equals("/sitemap.xml");   // 점검 11차 B6 - 코스 2만여 줄을 읽어 만드는 큰 글
    }

    /** 순수 함수 - 무거운 요청인가: 공원 전체, 이름 검색(q), 넓은 bbox 목록. */
    static boolean heavy(String path, String q, String bbox) {
        if (path.startsWith("/api/park")) return true;
        if (!path.startsWith("/api/courses")) return false;
        if (q != null && !q.isBlank()) return true;
        if (bbox == null) return false;
        try {
            double[] b = CourseQueries.parseBbox(bbox);
            return b != null && (b[2] - b[0]) * (b[3] - b[1]) > HEAVY_BBOX_DEG2;
        } catch (IllegalArgumentException e) {
            return false;   // 잘못된 값은 서블릿이 400
        }
    }

    /**
     * 순수 함수 - 요청한 곳. 바로 앞이 이 컴퓨터(127.0.0.1 · Cloudflare 터널 · nginx)일 때만 전달 머리글을 믿습니다
     * (밖에서 온 요청이 머리글을 꾸며 제한을 피하지 못하게).
     */
    static String clientIp(String remote, String cfIp, String forwardedFor) {
        boolean local = remote == null || remote.equals("127.0.0.1") || remote.equals("0:0:0:0:0:0:0:1") || remote.equals("::1");
        if (!local) return remote;
        if (cfIp != null && !cfIp.isBlank()) return cfIp.trim();
        // 2026-10-09 점검: 맨 뒤 값 - 이 컴퓨터의 nginx 가 실제로 붙인 곳입니다. 맨 앞은 요청한 쪽이 마음대로 넣을 수 있어 제한을 피할 수 있었습니다.
        if (forwardedFor != null && !forwardedFor.isBlank()) {
            String[] parts = forwardedFor.split(",");
            String last = parts[parts.length - 1].trim();
            if (!last.isEmpty()) return last;
        }
        return remote == null ? "?" : remote;
    }
}
