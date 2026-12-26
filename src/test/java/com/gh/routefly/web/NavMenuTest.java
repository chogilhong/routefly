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
        String css = read("css/nav.css");
        // 2026-12-06 홍TV님 "하단 메뉴는 두 번째 화면(따라가기 지도)은 제외하고 모든 화면에 다 넣어줘" - 넘기기만 하는 root.html 밖에는 모두
        for (String f : new String[] {"index.html", "park.html", "route.html", "studio.html", "trip.html", "record.html", "party.html", "party-office.html", "party-guide.html", "party-guide-en.html",
                "about.html", "about-en.html", "terms.html", "terms-en.html", "privacy.html", "privacy-en.html", "lbs-terms.html", "lbs-terms-en.html"})
            assertTrue("붙인 화면 " + f, read(f).contains("<script src=\"js/nav.js\"></script>"));
        assertFalse("첫 주소(넘기기만)", read("root.html").contains("js/nav.js"));
        assertTrue("지도 화면은 body 를 메뉴만큼 줄인 고정 칸 - 지도 위 단추 · 아래 판이 메뉴 밑에 깔리지 않게",
                css.contains("html.rfNavMap body { position:fixed !important; left:0; right:0; top:0; bottom:0; height:auto !important; margin:0; overflow:hidden; transform:translateZ(0); }")
                && css.contains("@media (max-width:767px) { html.rfNavMap body { bottom:var(--rfNavH,")
                && read("js/nav.js").contains("if (onMap) { html.appendChild(nav); html.appendChild(sheet); html.classList.add(\"rfNavMap\"); }"));
        assertTrue("3D 안내 판은 body 끝 기준", read("js/app.js").contains("gs.style.bottom = (document.body.getBoundingClientRect().bottom - bt.getBoundingClientRect().top + 8) + \"px\";"));
        assertTrue("3D 영상 찍기는 메뉴 없음", css.contains("html.rfNavMap.video .rfNav { display:none; }"));
        assertTrue("폰은 아래 고정 - 화면 안 nav 모양(display:flex · margin)이 안 먹게(2026-12-06 PC: about · party-guide 에서 탭이 떴음)", css.contains("@media (max-width:767px) {\n    .rfNav { display:block; position:fixed; left:0; right:0; bottom:0;")
                && css.contains(".rfNav { box-sizing:border-box; z-index:40; margin:0;"));
        assertTrue("넓은 화면은 위쪽 줄", css.contains("@media (min-width:768px) {\n    .rfNav { display:flex;"));
        assertTrue("따라가기 지도 · 산악회 줄에서는 숨김", css.contains("html.rfNavHike:not(.picking) .rfNav, html.rfNavHike.partyOn .rfNav { display:none; }"));
        assertTrue("손가락 자리", css.contains("min-height:58px") && css.contains(".rfNavGrid a { display:flex; align-items:center; min-height:48px;"));
        assertFalse("따라가기 목록의 📒 내 기록 단추는 뺌 - 탭 하나로(2026-12-06 홍TV님 \"하나만 둬\")", read("hike.html").contains("id=\"myRecords\""));
        assertTrue("탭이 #rec 로 바꾸면 따라가기가 내 기록 창을 엶", read("js/hike.js").contains("window.addEventListener(\"hashchange\", function () {\n        if (/^#rec$/.test(location.hash)) showRecords();")
                && read("js/nav.js").contains("if (onHike && rec) rec.addEventListener(\"click\", function (e) { e.preventDefault(); location.hash = \"rec\"; });"));
        assertTrue("내 기록 창을 닫아 # 가 바뀌면 밝힌 탭도 따라가기로(2026-12-06 홍TV님 화면 - 목록에 내 기록이 밝게 남았음)",
                read("js/nav.js").contains("if (onHike) window.addEventListener(\"hashchange\", function () {\n            var k = activeTab(location.pathname, location.hash);"));
        assertTrue("출조 · 드론 색 이음 · 알림 줄은 탭 위로(2026-12-06 홍TV님 \"출조 · 드론 에도 넣어줘\")", css.contains("html.rfNavTide .rfNav, html.rfNavTide .rfNavMore { --panel:var(--card); --tx:var(--ink); --ln:var(--line); --sky:var(--link); }")
                && css.contains("html.rfNavTide .alarm { bottom:calc(76px + env(safe-area-inset-bottom)); }"));
        assertTrue("화면이 뒤에 말을 바꾸면 메뉴도 그 말로(드론 한/EN)", read("js/nav.js").contains("}).observe(html, { attributes: true, attributeFilter: [\"lang\"] });"));
        assertTrue("뜬 창이 있으면 탭을 숨김 - 내 기록 창 닫기 · 손전등 SOS 가 탭 밑에 깔렸음(2026-12-06 PC)",
                css.contains("html:has(.sheet:not(#recSheet)[style*=\"display: flex\"], .sheet:not(#recSheet)[style*=\"display: block\"], #safety[style*=\"display: flex\"], #light[style*=\"display: flex\"]) .rfNav,\nhtml.rfNavCovered .rfNav,\nhtml.rfNavMap:has(.rfdlg-back) .rfNav { display:none !important; }")
                && read("js/nav.js").contains("var COVER = \".sheet:not(#recSheet), #safety, #light\";"));
        // 2026-12-06 홍TV님 "내 기록을 클릭했더니 따라가기 화면 위에 팝업으로 뜨네. 독립적인 화면으로" - 뒤가 비치지 않는 전체 화면 · 탭은 그대로 · 주소 #rec · 뒤로 가기로 목록
        String hike = read("hike.html"), hj = read("js/hike.js");
        assertTrue("내 기록 전체 화면", hike.contains("#recSheet { align-items:stretch; background:var(--bg); }") && hike.contains("#recSheet .sbox { max-width:760px; max-height:none; height:100%;"));
        assertTrue("돌아갈 곳 단추 - 탭이 보이면 숨김(코스 지도에서 연 때만)", hike.contains("id=\"recClose\" data-en=\"‹ Back to the trail list\">‹ 따라가기 목록으로</button>") && hike.contains("html.rfNavHike.picking:not(.partyOn) #recCloseRow { display:none; }"));
        // 2026-12-06 홍TV님 "내 기록은 왜 이래? 산악회 방 상단처럼" - 위 줄(제목 · ☀ · 가 · EN), 제목 둘레 파란 테두리 없음
        assertTrue("산악회 방 #top 같은 위 줄", hike.contains("<div id=\"recTop\"><h2 data-en=\"📒 My records\">📒 내 기록</h2></div>")
                && hike.contains("#recTop { position:sticky; top:0; z-index:5; display:flex; align-items:center; gap:8px;") && hike.contains("#recTop h2:focus { outline:none; }")
                && hike.contains("#recTop .rfTextBtn, #recTop .rfThemeBtn, #recTop .pickLang { flex:0 0 auto; box-sizing:border-box; min-width:44px; height:44px;")
                && hj.contains("if (rt) { if (RF.themeButton) rt.appendChild(RF.themeButton()); rt.appendChild(RF.textButton()); rt.appendChild(langButton()); }"));
        assertTrue("넓은 화면은 위쪽 메뉴 줄 아래부터", css.contains("html.rfNavHike.picking:not(.partyOn) #pick, html.rfNavHike.picking:not(.partyOn) #recSheet { top:61px; }"));
        assertTrue("열면 주소 #rec(탭 밝힘)", hj.contains("if (!/^#rec$/.test(location.hash) && !/^#recdo=/.test(location.hash)) location.hash = \"rec\";"));
        assertTrue("닫으면 탭도 따라가기로(replaceState 는 hashchange 를 안 냄)", hj.contains("window.dispatchEvent(new HashChangeEvent(\"hashchange\"))"));
        assertTrue("뒤로 가기로 목록", hj.contains("else if (!location.hash && ($(\"recSheet\").style.display === \"flex\" || document.documentElement.classList.contains(\"recPage\"))) hideRecPage();"));
        // 2026-12-06 홍TV님 "내 기록은 다른 화면을 갔다가 열리나? 단독 화면이야" - #rec 로 열면 첫 그림부터 내 기록(따라가기 목록이 비치지 않게)
        assertTrue("첫 그림부터 내 기록", read("js/early.js").contains("if (/^#rec$/.test(location.hash)) document.documentElement.className += \" recPage\";")
                && hike.contains("html.recPage #recSheet { display:flex; }") && hj.contains("document.documentElement.classList.remove(\"recPage\");"));
        // 따라가기 · 코스 찾기 위 줄도 산악회 방과 같은 줄(높이 61 · ☀ 40 · 가 · EN 44, 2026-12-06 홍TV님)
        assertTrue("따라가기 위 줄", hike.contains("<h1 class=\"ttl\" data-en=\"🥾 Follow a trail\">🥾 따라가기</h1>") && hike.contains("background:var(--panel); border-bottom:1px solid var(--ln); font-size:15px; }"));
        // PC 에서도 따라가기 · 내 기록 위 줄은 다른 화면처럼 화면 끝까지(2026-12-06 홍TV님 "의견대로 해")
        assertTrue("넓은 화면 위 줄 끝까지", hike.contains("  #pick > header { max-width:none; }\n  #pick > header > *:not(.pickTop) { max-width:732px;") && hike.contains("html #recSheet .sbox { max-width:none; }") && hike.contains("#recSheet .sbox > *:not(#recTop) { max-width:728px;"));
        assertTrue("넓은 화면 위 줄 안 제목 · 단추는 공통 메뉴와 같은 가운데 960px(2026-12-06 홍TV님 \"이게 맞아?\")", css.contains(".rfBar, html.rfNavOn #top { padding-left:max(16px, calc((100% - 960px) / 2));")
                && css.contains("html.rfNavOn #pick .pickTop { padding-left:max(16px, calc((100% + 28px - 960px) / 2));") && css.contains("html.rfNavOn #recTop { padding-left:max(16px, calc((100% + 32px - 960px) / 2));"));
        // 안내 · 약관 8쪽은 위 줄 제목이 h1, 본문의 같은 큰 제목 · 로고는 뺌(2026-12-06 홍TV님 "그래") - 운영자 7번 누르기는 위 줄 제목, 열쇠 칸은 본문 맨 위
        for (String f : new String[] {"about.html", "about-en.html", "terms.html", "terms-en.html", "privacy.html", "privacy-en.html", "lbs-terms.html", "lbs-terms-en.html"}) {
            String h = read(f);
            assertTrue(f, h.contains("<h1 class=\"rfBarTitle\">") && h.split("<h1", -1).length == 2 && !h.contains("class=\"logo\""));
        }
        assertTrue("열쇠 칸은 본문 맨 위", read("js/about.js").contains("main.insertBefore(f, main.firstChild);"));
        // 2026-12-06 홍TV님 "그래": 별거별거 · 안부 가 단추는 어르신용으로 크게(58 · 18px), 출조 · 드론 모드 · 글자 크기는 다른 화면과 같이 기억(rf-theme · rf-text)
        for (String f : new String[] {"tools.html", "anbu.html"}) assertTrue(f, read(f).contains("html .rfBar .rfTextBtn, html #top.rfBar > .rfTextBtn { min-width:58px; font-size:18px; }"));
        assertTrue("id 가 top 인 위 줄도 ☀ 40", css.contains("#top:not(.rfBar) > .rfThemeBtn, #top:not(.rfBar) > .rfTextBtn { height:44px;"));
        assertTrue("출조 · 드론 같이 기억", read("js/tidefly-early.js").contains("localStorage.getItem('rf-theme') || localStorage.getItem('tf-theme')")
                && read("js/tidefly.js").contains("save('rf-theme', next);") && read("js/tidefly.js").contains("save('rf-text', { m: '1', l: '1.2', xl: '1.4' }[next]);")
                && read("js/dronefly.js").contains("save('rf-theme', next);") && read("js/dronefly.js").contains("save('rf-text', { m: '1', l: '1.2', xl: '1.4' }[next]);")
                && !read("js/tidefly.js").contains("save('tf-theme'") && !read("js/dronefly.js").contains("save('tf-size'"));
        // 2026-12-06 홍TV님 "[도장, 완주] [산행 결산] 탭으로 나눠주고 클릭했을 때 그 하단에 상세내용" - 📒 기록 · 📊 산행 결산 · 🏅 도장 · 완주 탭, 결산은 창이 아니라 칸 안, 도장은 series.html?embed=1 iframe
        assertTrue("내 기록 탭 셋", hike.contains("<div class=\"tabs\" id=\"recTabs\" role=\"tablist\"") && hike.contains("data-t=\"sum\"") && hike.contains("data-t=\"stamps\"")
                && hike.contains("<div id=\"recPaneSum\" role=\"tabpanel\" hidden>") && hike.indexOf("id=\"sumRows\"") > hike.indexOf("id=\"recPaneSum\"") && !hike.contains("id=\"sumSheet\"") && !hike.contains("id=\"sumOpen\""));
        assertTrue("도장 칸은 처음 열 때 받고 높이를 맞춤", hike.contains("<iframe id=\"recStampsFrame\"") && hj.contains("f.setAttribute(\"src\", \"series.html?embed=1&lang=\" + (EN ? \"en\" : \"ko\"));")
                && hj.contains("ro = new ResizeObserver(fit); ro.observe(f.contentDocument.body);") && !hj.contains("sumSheet"));
        assertTrue("안에서는 위 줄 · 광고 · 메뉴 없이, 링크는 화면 전체로", read("series.html").contains("html.rfEmbed .rfBar, html.rfEmbed .adRail { display:none !important; }")
                && read("js/series.js").contains("bt.target = \"_top\";") && read("js/nav.js").contains("if (window.top !== window) return;"));
        assertFalse("따라가기 단추 줄의 도장은 뺌 - 내 기록에만(2026-12-06 홍TV님 \"빼줘\")", hike.contains("href=\"series.html\" data-en=\"🏅 Stamps\""));
        assertTrue("코스 찾기 제목에 출조(찾기가 출조 화면으로도 감, 2026-12-06 홍TV님)", MountainServlet.indexPage(new com.google.gson.JsonArray(), new com.google.gson.JsonArray(), "", false, "", "", new com.google.gson.JsonArray()).contains("<h1 class=\"idx\">등산 · 걷기 · 자전거 · 출조</h1>")
                && MountainEn.indexPage(new com.google.gson.JsonArray(), new com.google.gson.JsonArray(), "", "").contains("<h1 class=\"idx\">Hike · Walk · Bike · Fish</h1>"));
        assertTrue("내 기록은 늘 📒 기록 탭부터(2026-12-06 홍TV님)", hj.contains("        recTab(\"rec\");   // 늘 📒 기록 탭부터"));
        assertTrue("앱 안 도장 칸은 증서(내려받기) 숨김", read("js/series.js").contains("document.documentElement.classList.add(\"rfEmbedApp\")") && read("series.html").contains("html.rfEmbedApp .certForm { display:none !important; }"));
        String mc = read("css/mountain.css");
        // 코스 찾기 · 산 페이지 · 코스 페이지는 서버가 그리는 위 줄(MountainServlet.topBar → .rfBar, 단추는 nav.js fillBars - 2026-12-06 "산 페이지 · 코스 페이지도 같은 줄로")
        assertTrue("코스 찾기 위 줄", !mc.contains(".topBar") && !read("js/mountain.js").contains("topBar") && !read("js/mountain-en.js").contains("topBar")
                && MountainServlet.indexPage(new com.google.gson.JsonArray(), new com.google.gson.JsonArray(), "", false, "", "", new com.google.gson.JsonArray()).contains("<div class=\"rfBar\" data-rfbar=\"theme text\" data-rfbar-lang=\"../en/m/\"><span class=\"rfBarTitle\">🔍 코스 찾기</span></div>"));
        // 2026-12-06 홍TV님 "왠만한 것은 디자인을 통일하자" → "A 줄 모양으로 모두" - 위 줄(.rfBar)은 css/nav.css 한 벌, RF 가 없는 화면의 ☀ · 가 · EN 은 nav.js fillBars
        assertTrue("위 줄 한 벌", css.contains(".rfBar { position:sticky; top:0; z-index:30; display:flex;") && read("js/nav.js").contains("function fillBars() {"));
        for (String f : new String[] {"tidefly.html", "dronefly.html", "series.html", "tools.html", "anbu.html", "games.html", "party-office.html", "feedback.html", "about.html", "about-en.html",
                "terms.html", "terms-en.html", "privacy.html", "privacy-en.html", "lbs-terms.html", "lbs-terms-en.html", "party-guide.html", "party-guide-en.html"}) {
            String h = read(f);
            assertTrue("위 줄 " + f, h.contains("class=\"rfBar\"") && h.contains("class=\"rfBarTitle") && h.contains("<link rel=\"stylesheet\" href=\"css/nav.css\">"));
        }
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
