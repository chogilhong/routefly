package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 점검 15 · 16차 남은 화면 작업(2026-11-29 홍TV님 "2단계 해, 나머지 작업 다 해") - 3 · 5 · 6단계 화면(JS · 정적 HTML · CSS · 서비스워커).
 * 셈은 checkup16-screen.test.js(node), 여기는 그 스크립트를 부르고 소스 글을 봄.
 */
public class Checkup16ScreenTest {

    static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    /** 화면 조각은 node 로(없으면 건너뜀). */
    @Test
    public void screenPieces() throws Exception {
        ReviewRound5Test.node("src/test/js/checkup16-screen.test.js");
    }

    /** 3단계 화면 버그 - node 로 못 돌린 조각은 소스 글로. */
    @Test
    public void 단계3_화면() throws Exception {
        String st = read("src/main/webapp/js/studio.js");
        assertTrue("15차 C5 작업을 화면을 떠날 때 바로 저장", st.contains("window.addEventListener(\"pagehide\", saveWork);")
                && st.contains("if (document.visibilityState === \"hidden\") saveWork();"));
        assertTrue("15차 C9 버리기는 서버가 지운 뒤에만 목록에서", st.contains("return subDone(it.id).then(function (gone) { if (gone) dropSub(it.id); });"));
        assertTrue("16차 J7 직접 고른 탐방로가 늦은 대표 코스 답에 지워지지 않음", read("src/main/webapp/js/park.js").contains("bestSeq++;   // 직접 고른 탐방로"));
        String tl = read("src/main/webapp/js/tools.js");
        assertTrue("16차 J15 손전등을 끈 뒤 온 화면 잠금은 바로 놓음", tl.contains("if (wake || $(\"light\").style.display !== \"flex\") { try { w.release(); }"));
        assertTrue("16차 J15 화면을 떠날 때 나침반도", tl.contains("function stopAll() { whStop(); ltStop(); tgStop(); blStop(); cmpStop(); }"));
        String en = read("src/main/webapp/js/mountain-en.js"), ko = read("src/main/webapp/js/mountain.js"), both = read("src/main/webapp/js/mountain-both.js");
        assertTrue("15차 C6 통제 안내 · 거르기 · rf-fly-back - 한국어 · 영어 같은 일", both.contains("RF.parkClose(d, pkName, Date.now(), EN)")
                && both.contains("RF.easyOk(key, \"hike\"") && both.contains("sessionStorage.setItem(\"rf-fly-back\", \"1\")") && !(en + ko).contains("rf-fly-back"));   // 한 · 영 한 벌(2027-01-02 마4 3단계)
    }

    /** 5단계 화면 속도 - node 로 못 돌린 조각은 소스 글로. */
    @Test
    public void 단계5_속도() throws Exception {
        String h = read("src/main/webapp/js/hike.js"), a = read("src/main/webapp/js/app.js");
        assertTrue("16차 K1 코스 없이 연 첫 화면도 위성 타일을 막음", h.contains("        var hold = true;") && !h.contains("var hold = /[#&]c=/.test(location.hash);"));
        assertTrue("16차 K3 코스로 열면 나라 전체 목록은 목록을 펼 때", a.contains("if (!id || list.q) loadCourses();") && a.contains("if (id && !list.q) list.later = true;")
                && a.contains("if (open && list.later) loadCourses();") && a.contains("list.later = false;   // 같은 산 코스 목록을 펼 때 덮지 않게(K3)"));
        for (String p : new String[] {"park", "route", "trip", "studio"})
            assertTrue("16차 K2 " + p + " 머리에서 지도 설정", read("src/main/webapp/" + p + ".html").contains("<script src=\"js/map-early.js\"></script>")
                    && read("src/main/webapp/js/" + p + ".js").contains("window.rfEarly.take("));
        assertTrue("16차 K2 3D 는 코스도 · 코스 없이 열면 안 물음", read("src/main/webapp/index.html").contains("<script src=\"js/map-early.js\" data-course data-only-course></script>"));
        assertTrue("15차 D5 · K2 오프라인에도", read("src/main/webapp/sw.js").contains("\"js/map-early.js\""));
    }

    /** 6단계 화면 - 검색 · 접근성(셈은 checkup16-screen.test.js). */
    @Test
    public void 단계6_검색_접근성() throws Exception {
        for (String p : new String[] {"series", "anbu"})
            assertTrue("15차 E10 " + p + " 검색 설명", read("src/main/webapp/" + p + ".html").matches("(?s).*<link rel=\"canonical\"[^>]*>\n<meta name=\"description\" content=\"[^\"]{40,}.*"));
        for (String p : new String[] {"tidefly", "dronefly"}) {
            String h = read("src/main/webapp/" + p + ".html"), js = read("src/main/webapp/js/" + p + ".js");
            assertTrue("15차 E11 " + p + " hreflang 짝", h.contains("<link rel=\"alternate\" hreflang=\"en\" href=\"https://routefly.kr/routefly/" + p + ".html?lang=en\">")
                    && h.contains("<link rel=\"alternate\" hreflang=\"ko\" href=\"https://routefly.kr/routefly/" + p + ".html\">"));
            assertTrue("15차 E11 " + p + " 영어 화면은 제 주소가 canonical", js.contains("cn.setAttribute('href', cn.getAttribute('href').split('?')[0] + (lang === 'en' ? '?lang=en' : ''));"));
            assertTrue("15차 E12 " + p + " EN / 한 이름(2026-12-06 한 글자 단추)", h.contains("id=\"langOne\" lang=\"en\" aria-label=\"English\"") && js.contains("langOne.setAttribute('aria-label', langOne.title);"));
        }
    }
}
