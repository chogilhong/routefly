package com.gh.routefly.web;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.Test;

/**
 * 점검 17차(2026-12-06 홍TV님 "점검 한 번 해보자") - 확실한 버그 셋.
 * S1 통계 화면 칸이 끝없이 늘 수 있었음 · S2 위 줄 ☀ 가 폰 상태줄 색을 안 바꿈 · S3 도장 화면 증서 링크가 밝은 모드에서 안 보임.
 */
public class Checkup17Test {

    static String read(String path) throws Exception {
        return Files.readString(Path.of(path), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    /** S1 - 하루 화면 칸은 PAGES_MAX 까지(있는 칸은 계속 셈), 산 페이지는 200 · 304 만(/m/아무글자/ 는 301). */
    @Test
    public void 통계_화면_칸_한도() throws Exception {
        String ip = "192.0.2.78";
        try {
            for (int i = 0; i < Stats.PAGES_MAX + 50; i++) Stats.hit("/m/x" + i, null, ip, null, null, null, "PC", null);
            Stats.hit("/m/x0", null, ip, null, null, null, "PC", null);
            com.google.gson.JsonObject today = null;
            for (com.google.gson.JsonObject d : Stats.days().values()) today = d;
            com.google.gson.JsonObject pages = today.getAsJsonObject("pages");
            assertTrue("한도 안", pages.size() <= Stats.PAGES_MAX);
            assertFalse("한도 넘은 새 칸은 안 생김", pages.has("/m/x" + (Stats.PAGES_MAX + 10)));
            assertEquals("있는 칸은 계속 셈", 2, pages.get("/m/x0").getAsInt());
        } finally {
            // 채운 칸을 치움 - 같은 JVM 의 다음 테스트(JsRankTest 의 "/c/" 칸)가 한도에 막히지 않게(2026-12-07 PC: 함께 돌리면 JsRankTest 실패)
            java.lang.reflect.Field f = Stats.class.getDeclaredField("DAYS");
            f.setAccessible(true);
            synchronized (Stats.class) {
                for (Object day : ((java.util.Map<?, ?>) f.get(null)).values()) {
                    com.google.gson.JsonObject pages = ((com.google.gson.JsonObject) day).getAsJsonObject("pages");
                    if (pages != null) new java.util.ArrayList<>(pages.keySet()).stream().filter(k -> k.matches("/m/x\\d+")).forEach(pages::remove);
                }
            }
        }
        assertTrue(read("src/main/java/com/gh/routefly/web/StatsFilter.java").contains(
                "if ((page.startsWith(\"/m/\") || page.startsWith(\"/en/m/\")) && res.getStatus() != 200 && res.getStatus() != 304) return;"));
    }

    /** S2 - 위 줄(nav.js fillBars) ☀ 단추도 course-kit paintThemeBtns 처럼 meta theme-color 를 바꿈(같은 색). */
    @Test
    public void 위_줄_밝은_모드_상태줄_색() throws Exception {
        String nav = read("src/main/webapp/js/nav.js"), kit = read("src/main/webapp/js/course-kit.js");
        String same = "if (meta) meta.setAttribute(\"content\", light ? \"#eef2f6\" : \"#11161d\");";
        assertTrue("course-kit", kit.contains(same));
        String fill = nav.substring(nav.indexOf("function fillBars() {"), nav.indexOf("if (want.indexOf(\" text \") >= 0) {"));
        assertTrue("nav.js 위 줄 단추", fill.contains(same) && fill.contains("var meta = document.querySelector(\"meta[name=theme-color]\");"));
    }

    /** S3 - 도장 화면 증서 링크는 --sky(밝은 모드 #0b7285). */
    @Test
    public void 도장_증서_링크_밝은_모드() throws Exception {
        String s = read("src/main/webapp/series.html");
        assertTrue(s.contains(".cert a { color:var(--sky); }"));
        assertFalse(s.contains(".cert a { color:#38d9ea; }"));
        assertTrue(read("src/main/webapp/css/rf-light.css").contains("--sky:#0b7285;"));
    }

    /** S4 - 광고가 있는 모든 화면의 CSP 는 같은 좁은 애드센스 곳만(*.google.com · *.gstatic.com 은 JSONP 로 CSP 우회가 알려짐). */
    @Test
    public void 광고_화면_CSP_좁은_곳만() {
        for (String p : new String[] {"/m/", "/m/설악산", "/en/m/seoraksan", "/c/frst-1", "/tide/x", "/series.html", "/tidefly.html", "/dronefly.html", "/games.html",
                "/party-guide.html", "/hike.html", "/party.html", "/party-office.html", "/trip.html", "/tools.html"}) {
            String c = SecurityFilter.cspFor(p);
            assertTrue(p, c.contains("https://pagead2.googlesyndication.com"));
            assertFalse(p, c.contains("*.google.com") || c.contains("*.gstatic.com") || c.contains("*.googletagservices.com") || c.contains("*.googleadservices.com"));
        }
        assertEquals(SecurityFilter.CSP_ADS, SecurityFilter.cspFor("/hike.html"));
    }

    /** A1 - 누르는 자리 44px(보이는 모양은 그대로, 보이지 않는 칸으로 넓힘). */
    @Test
    public void 누르는_자리_44() throws Exception {
        String h = read("src/main/webapp/hike.html"), se = read("src/main/webapp/series.html"), t = read("src/main/webapp/tools.html");
        assertTrue("사진 ✕ 32px + 칸", h.contains("width:32px; height:32px; padding:0; border-radius:16px;") && h.contains("#notePreview button::after { content:\"\"; position:absolute; left:-6px; right:0; top:0; bottom:-6px; }"));
        assertTrue("거리 재기 단추 34 + 위아래 5", h.contains("#measureBox button::after { content:\"\"; position:absolute; left:0; right:0; top:-5px; bottom:-5px; }"));
        assertTrue("도장 줄 34 + 위아래 5", se.contains(".row a::after, .row button.more::after { content:\"\"; position:absolute; left:0; right:0; top:-5px; bottom:-5px; }"));
        assertTrue("증서 칸 44", se.contains(".badges .certForm button { height:44px;") && se.contains(".badges .certForm input { flex:1 1 160px; min-width:0; height:44px;"));
        assertTrue("별거별거 갈래 38 + 위아래 3", t.contains(".cats button::after { content:\"\"; position:absolute; left:0; right:0; top:-3px; bottom:-3px; }"));
        assertTrue("☀ 기본 44", read("src/main/webapp/css/rf-light.css").contains(".rfThemeBtn { min-width:40px; height:44px;"));
    }

    /** C1 · C2 - 같은 일을 하는 코드가 어긋나지 않게: 글 거르기는 다섯 글자, 거리 셈 · 글자 크기 단계 · 산행 이어 하기 값은 한 벌과 같게. */
    @Test
    public void 두_벌_코드_맞춤() throws Exception {
        for (String f : new String[] {"nav.js", "park.js", "party.js", "party-office.js", "series.js", "dronefly.js", "party-bar.js"})
            assertTrue(f + " 작은따옴표까지", read("src/main/webapp/js/" + f).contains("/[&<>\"']/g"));
        String hike = read("src/main/webapp/js/hike.js"), kit = read("src/main/webapp/js/course-kit.js"), nav = read("src/main/webapp/js/nav.js"), early = read("src/main/webapp/js/early.js");
        assertTrue("hike.js 거리 셈은 RF.distM", hike.contains("function distM(lat1, lon1, lat2, lon2) { return RF.distM(lat1, lon1, lat2, lon2); }"));
        assertTrue("글자 크기 단계", kit.contains("TEXT_KEY = \"rf-text\", TEXT_STEPS = [1, 1.2, 1.4];") && nav.contains("STEPS = [1, 1.2, 1.4];"));
        assertTrue("산행 이어 하기 열쇠 · 3시간", hike.contains("var ACTIVE_KEY = \"rf-hike-active\";") && hike.contains("var RESUME_MS = 3 * 3600 * 1000;")
                && early.contains("localStorage.getItem(\"rf-hike-active\")") && early.contains("Date.now() - sv.t < 3 * 3600 * 1000"));
    }

    /** P1 - 방 만들기의 노란 단추 둘(사용법 · 영상)은 두 줄이 되어도 붙지 않게 사이를 둠(2026-12-06 홍TV님 폰 화면). */
    @Test
    public void 방_만들기_사용법_단추_사이() throws Exception {
        assertTrue(read("src/main/webapp/party.html").contains("#mkSec > .guideLink { margin:0 6px 8px 0; }"));
    }

    /** S5 - 통계 열쇠는 열쇠 칸의 POST 로만(주소의 ?key= 는 기록에 남아 받지 않음), 앱 열쇠 칸(about.js)도 POST. */
    @Test
    public void 통계_열쇠는_POST_만() throws Exception {
        java.util.function.Function<String, jakarta.servlet.http.HttpServletRequest> req = method -> (jakarta.servlet.http.HttpServletRequest) java.lang.reflect.Proxy.newProxyInstance(
                Checkup17Test.class.getClassLoader(), new Class<?>[] {jakarta.servlet.http.HttpServletRequest.class},
                (p, m, a) -> switch (m.getName()) { case "getMethod" -> method; case "getParameter" -> "key".equals(a[0]) ? "some-key-0123456789" : null; default -> null; });
        assertEquals("some-key-0123456789", StatsServlet.postedKey(req.apply("POST")));
        assertEquals("주소의 ?key= 는 받지 않음", null, StatsServlet.postedKey(req.apply("GET")));
        String about = read("src/main/webapp/js/about.js");
        assertTrue(about.contains("f.method = \"post\"; f.action = \"stats\";") && about.contains("i.name = \"key\";"));
        assertFalse("주소로 보내지 않음", about.contains("stats?key="));
        assertTrue("POST 로 연 통계 화면도 주소를 바꿔 5분 새로 고침이 다시 보내지 않게", read("src/main/webapp/js/stats.js").contains("    if (history.replaceState) history.replaceState(null, \"\", location.pathname + location.hash);"));
    }

    /** D1 - 화면 다듬기(2026-12-06 홍TV님 "전체적으로 화면 디자인 검토"): 위 줄 단추 한 모양 · 제목 16px, 산악회 방 맨 위 링크는 목록 줄 · 사용법은 테두리 단추 · 입력 칸 두 칸씩, 드론 안내 링크 색. */
    @Test
    public void 화면_다듬기() throws Exception {
        String nav = read("src/main/webapp/css/nav.css"), party = read("src/main/webapp/party.html");
        assertTrue("위 줄 단추 테두리 없이 옅은 바탕", nav.contains("html #pick .pickTop .rfThemeBtn, html #pick .pickTop .rfTextBtn, html #pick .pickTop .pickLang { border-color:transparent !important; background:rgba(255,255,255,0.08) !important; }"));
        assertTrue("제목 16px", nav.contains("html .rfBar .rfBarTitle, html #top > #title, html #recTop h2 { font-size:16px; }"));
        assertTrue("사용법 · 영상은 테두리 단추", party.contains("#mkSec > .guideLink, #joinBox > .guideLink { background:transparent; border:1.5px solid rgba(255,212,59,0.75);"));
        assertTrue("맨 위 링크는 목록 줄 ›", party.contains("#officeGo a::after, #joinShow::after, #mkShow::after { content:\"›\";"));
        assertFalse("› 는 글에서 뺌(::after 하나)", party.contains("(여러 방을 한 화면에) ›"));
        String mk = party.substring(party.indexOf("<section id=\"mkSec\">"), party.indexOf("id=\"mkPlates\""));
        assertTrue("입력 칸은 두 칸씩 - 회사 코드는 차량 수 옆", mk.indexOf("for=\"mkOffice\"") > mk.indexOf("for=\"mkBuses\"") && !mk.contains("<div></div>"));
        assertTrue("드론 안내 링크 색", read("src/main/webapp/css/tidefly.css").contains(".warn a { color: var(--link); }"));
    }

    /** D2 · D3 - 선 아이콘(산악회 방 · 사무실의 글 앞 이모지 → class="ic ic-<이름>", 모양은 css/nav.css 한 벌) · 하늘색 주요 단추 글은 var(--onsky)(밝은 모드 흰 글 - 전에는 #062026 이라 대비가 모자랐음). */
    @Test
    public void 선_아이콘_주요_단추() throws Exception {
        String nav = read("src/main/webapp/css/nav.css");
        assertTrue(nav.contains(".ic[class*=\"ic-\"]::before { content:\"\"; display:inline-block;") && nav.contains("mask:var(--ic) center / contain no-repeat;"));
        for (String f : new String[] {"party.html", "party-office.html"}) {
            String h = read("src/main/webapp/" + f);
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\bic ic-([a-z]+)").matcher(h);
            int n = 0;
            while (m.find()) { n++; assertTrue(f + " 아이콘 모양이 있음: " + m.group(1), nav.contains(".ic-" + m.group(1) + " { --ic:url(")); }
            assertTrue(f + " 아이콘 씀", n >= 10);
            String body = h.substring(h.indexOf("<body")).replaceAll("(?s)<!--.*?-->|<script.*?</script>", "");
            for (String e : new String[] {">🏢 ", ">🧭 ", ">📋 ", ">🔄 ", ">🔔 ", ">📖 ", ">▶ "})
                assertFalse(f + " 글 앞 이모지 " + e, body.contains(e) || body.contains(e.replace(">", "&gt;")));
        }
        assertTrue("JS 가 바꾸는 제목도 이모지 없이", read("src/main/webapp/js/party-office.js").contains("$(\"madeTitle\").className = \"ic ic-refresh\";")
                && read("src/main/webapp/js/party.js").contains("$(\"departBtn\").textContent = T(\"산행 시작\", \"Start the hike\");"));
        for (String f : new String[] {"feedback.html", "park.html", "party-guide.html", "party-guide-en.html", "party-office.html", "party.html", "route.html", "series.html", "hike.html"})
            assertFalse(f + " 하늘색 바탕에 어두운 글 고정", read("src/main/webapp/" + f).contains("background:var(--sky); color:#062026;"));
        assertTrue(read("src/main/webapp/hike.html").contains("#pbBtns .pb.main { background:var(--sky); color:var(--onsky,#062b30); border-color:var(--sky);"));
    }

    /** D4 - 가+ · 가++ 는 내 기록의 내용만 키움(위 줄 · 탭은 따라가기 목록처럼 그대로), 내 기록 단추 높이는 글을 따라(2026-12-06 홍TV님 "내 기록 화면이 큰데"). */
    @Test
    public void 내_기록_글자_크기() throws Exception {
        String h = read("src/main/webapp/hike.html");
        assertTrue(read("src/main/webapp/css/course-kit.css").contains(".rfz .sheet .sbox > *"));
        assertTrue(h.contains(".rfz #recSheet .sbox > #recTop, .rfz #recSheet .sbox > #recTabs { zoom:1; }"));
        assertTrue(h.contains("#recSheet .sbtn button { height:auto; min-height:46px; padding:6px 8px; font-size:14px; line-height:1.3; }"));
    }

    /** N1 - 전 화면으로 그대로(따라가기 지도 ‹ 뒤로 · 산 · 코스 페이지 위 줄 ‹), 아래 탭 코스 찾기는 처음 화면(2026-12-07 홍TV님). 갈 곳 셈은 nav.test.js backHref. */
    @Test
    public void 전_화면으로_그대로() throws Exception {
        String hike = read("src/main/webapp/js/hike.js"), nav = read("src/main/webapp/js/nav.js"), kit = read("src/main/webapp/js/course-kit.js");
        assertTrue("따라가기 ‹ 뒤로", hike.contains("var fromPrev = !fromSeries && !fromTrip && !fromMountain && /[#&]c=/.test(location.hash) && !!refUrl && refUrl.origin === location.origin")
                && hike.contains("if (history.length > 1) history.back(); else location.href = document.referrer;"));
        assertTrue("위 줄 ‹", nav.contains("var back = box.classList.contains(\"rfBar\") ? backHref(location.pathname) : null;")
                && nav.contains("if (ref === location.origin && history.length > 1) { e.preventDefault(); history.back(); }"));
        assertTrue("코스 찾기 탭 · 로고는 처음 화면", nav.contains("sessionStorage.setItem(\"rf-fold-home\", \"1\");")
                && kit.contains("if (store.getItem(\"rf-fold-home\") === \"1\") { store.removeItem(\"rf-fold-home\"); store.removeItem(k); store.removeItem(\"rf-fold-y:\" + key); store.removeItem(\"rf-fold-a:\" + key); saved = null; fresh = false; }"));   // 보던 줄 기억도 지움(PC-470)
        assertTrue(read("src/main/webapp/css/nav.css").contains("html #pick .pickTop h1.ttl { font-size:min(16px, 5.6vw); }"));
    }

    /** M1 - 산 페이지 코스 칸도 "🥾 코스 N개 바로 보기" 단추와 같은 색(2026-12-07 홍TV님). */
    @Test
    public void 코스_칸_바로_보기_색() throws Exception {
        String css = read("src/main/webapp/css/mountain.css");
        assertTrue(css.contains(".jump a { display:inline-flex;") && css.contains("border:1px solid rgba(255,135,135,0.5); background:rgba(232,80,91,0.12); color:#ff8787;"));
        assertTrue(css.contains("section#trails { border-color:rgba(255,135,135,0.5); background:rgba(232,80,91,0.12); }"));
        assertTrue(css.contains("#trails .fold.sec > summary h2.ft, #trails .fold.sec > summary .fa { color:#ff8787; }"));
        assertTrue("밝은 모드도 단추와 같은 글자색", css.contains(":root[data-theme=\"light\"] .jump a, :root[data-theme=\"light\"] #trails .fold.sec > summary h2.ft"));
    }

    /** N2 - 넓은 화면 위쪽 메뉴 줄은 붙박이, 화면 제목 줄은 그 밑(61px)에 붙음(2026-12-08 홍TV님 "상단 메뉴는 고정해 줘"). 폰 폭은 아래 탭 그대로. */
    @Test
    public void 넓은_화면_위쪽_메뉴_고정() throws Exception {
        String css = read("src/main/webapp/css/nav.css");
        int wide = css.indexOf("@media (min-width:768px) {"), end = css.indexOf("\n}", wide);
        String w = css.substring(wide, end);
        assertTrue(w.contains("html.rfNavOn:not(.rfNavHike):not(.rfNavMap) .rfNav { position:sticky; top:0; }"));
        assertTrue(w.contains("html.rfNavOn:not(.rfNavHike):not(.rfNavMap) .rfBar, html.rfNavOn:not(.rfNavHike):not(.rfNavMap) #top { top:61px; }"));
        assertTrue("# 링크가 두 줄 밑에 가리지 않게", w.contains("scroll-padding-top:130px;"));
    }
}
