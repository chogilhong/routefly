package com.gh.routefly.web;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonArray;

/**
 * 공통 메뉴(2026-12-06 홍TV님 "1, A 로 해서 작업해 줘" · "디자인 신경써서" - 시안 1 반응형 + A안): js/nav.js · css/nav.css.
 * 폰 폭은 아래 탭 5칸(코스 찾기 · 따라가기 · 내 기록 · 산악회 · 더보기 - 2026-12-06 홍TV님 "100대 명산 빼고 더보기 바로 왼쪽에 산악회"), 넓은 화면은 위쪽 줄. 따라가기는 코스 목록일 때만(지도 · 산행 중 · 산악회 줄은 숨김).
 * 순수 함수는 src/test/js/nav.test.js(node, 없으면 그 부분만 건너뜀).
 */
public class NavMenuTest {

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/main/webapp/" + f)), StandardCharsets.UTF_8).replace("\r\n", "\n");   // PC 는 autocrlf 라 CRLF(2026-12-06 PC)
    }

    @Test
    public void 화면마다_메뉴() throws Exception {
        String ko = MountainServlet.indexPage(new JsonArray(), new JsonArray(), "https://r.kr", false, "", "", new JsonArray());
        assertTrue("코스 모음 · 산 · 코스 페이지(MountainServlet.foot)", ko.contains("js/nav.js\"></script>"));
        assertTrue("더보기 매뉴얼 영상 자리", ko.contains("<nav class=\"vids\" id=\"vids\""));
        String en = new String(Files.readAllBytes(Paths.get("src/main/java/com/gh/routefly/web/MountainEn.java")), StandardCharsets.UTF_8);
        assertTrue("영어 산 페이지", en.contains("AssetVersion.of(\"js/nav.js\")"));
        for (String f : new String[] {"hike.html", "series.html", "tools.html", "anbu.html", "games.html", "feedback.html", "tidefly.html", "dronefly.html"})
            assertTrue("붙인 화면 " + f, read(f).contains("<script src=\"js/nav.js\"></script>"));
        for (String f : new String[] {"index.html", "park.html", "route.html", "studio.html", "trip.html", "party.html"})
            assertFalse("지도 · 자기 아래 줄이 있는 화면은 없음 " + f, read(f).contains("js/nav.js"));
        String css = read("css/nav.css");
        assertTrue("폰은 아래 고정", css.contains("@media (max-width:767px) {\n    .rfNav { position:fixed; left:0; right:0; bottom:0;"));
        assertTrue("넓은 화면은 위쪽 줄", css.contains("@media (min-width:768px) {\n    .rfNav { display:flex;"));
        assertTrue("따라가기 지도 · 산악회 줄에서는 숨김", css.contains("html.rfNavHike:not(.picking) .rfNav, html.rfNavHike.partyOn .rfNav { display:none; }"));
        assertTrue("손가락 자리", css.contains("min-height:58px") && css.contains(".rfNavGrid a { display:flex; align-items:center; min-height:48px;"));
        assertFalse("따라가기 목록의 📒 내 기록 단추는 뺌 - 탭 하나로(2026-12-06 홍TV님 \"하나만 둬\")", read("hike.html").contains("id=\"myRecords\""));
        assertTrue("탭이 #rec 로 바꾸면 따라가기가 내 기록 창을 엶", read("js/hike.js").contains("window.addEventListener(\"hashchange\", function () { if (/^#rec$/.test(location.hash)) showRecords(); });")
                && read("js/nav.js").contains("if (onHike && rec) rec.addEventListener(\"click\", function (e) { e.preventDefault(); location.hash = \"rec\"; });"));
        assertTrue("내 기록 창을 닫아 # 가 바뀌면 밝힌 탭도 따라가기로(2026-12-06 홍TV님 화면 - 목록에 내 기록이 밝게 남았음)",
                read("js/nav.js").contains("if (onHike) window.addEventListener(\"hashchange\", function () {\n            var k = activeTab(location.pathname, location.hash);"));
        assertTrue("출조 · 드론 색 이음 · 알림 줄은 탭 위로(2026-12-06 홍TV님 \"출조 · 드론 에도 넣어줘\")", css.contains("html.rfNavTide .rfNav, html.rfNavTide .rfNavMore { --panel:var(--card); --tx:var(--ink); --ln:var(--line); --sky:var(--link); }")
                && css.contains("html.rfNavTide .alarm { bottom:calc(76px + env(safe-area-inset-bottom)); }"));
        assertTrue("화면이 뒤에 말을 바꾸면 메뉴도 그 말로(드론 한/EN)", read("js/nav.js").contains("}).observe(html, { attributes: true, attributeFilter: [\"lang\"] });"));
        assertTrue("뜬 창이 있으면 탭을 숨김 - 내 기록 창 닫기 · 손전등 SOS 가 탭 밑에 깔렸음(2026-12-06 PC)",
                css.contains("html:has(.sheet[style*=\"display: flex\"], .sheet[style*=\"display: block\"], #safety[style*=\"display: flex\"], #light[style*=\"display: flex\"]) .rfNav,\nhtml.rfNavCovered .rfNav { display:none !important; }")
                && read("js/nav.js").contains("var COVER = \".sheet, #safety, #light\";"));
        String sw = read("sw.js");
        assertTrue("오프라인에도(서비스워커 공통 묶음)", sw.contains("\"js/nav.js\", \"css/nav.css\""));
    }

    @Test
    public void 순수_함수() throws Exception {
        String node = null;
        for (String c : new String[] {"node", "C:\\Program Files\\nodejs\\node.exe"}) {
            try { Process p = new ProcessBuilder(c, "--version").redirectErrorStream(true).start(); p.getInputStream().readAllBytes(); if (p.waitFor() == 0) { node = c; break; } }
            catch (Exception e) { /* 다음 후보 */ }
        }
        assumeTrue("node 없음 - 건너뜀", node != null);
        Process p = new ProcessBuilder(node, "src/test/js/nav.test.js").redirectErrorStream(true).start();
        String out = new String(p.getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        assertEquals(out, 0, p.waitFor());
    }
}
