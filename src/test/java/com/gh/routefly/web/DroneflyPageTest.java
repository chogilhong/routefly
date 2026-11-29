package com.gh.routefly.web;

import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.Test;

/** dronefly(2026-11-17 홍TV님): 코스 모음 타이드플라이 바로 아래 입구, 꼭 넣을 것(비행금지 · 허용구역 · 비행승인 요청), 위치는 폰 안에서만. */
public class DroneflyPageTest {

    private static String read(String p) throws Exception {
        return Files.readString(Path.of(p), StandardCharsets.UTF_8).replace("\r\n", "\n");   // PC 는 autocrlf 로 CRLF(2026-11-17 PC: "\\n" 이 안 맞아 실패)
    }

    @Test
    public void 타이드플라이_바로_아래_입구() throws Exception {
        String r = MountainServlet.droneflyRow(false), en = MountainServlet.droneflyRow(true);
        assertTrue("영어 /en/m/ 은 한 칸 더 깊음", en.contains("href=\"../../dronefly.html?lang=en\"") && en.contains("src=\"../../img/dronefly.svg\"") && en.contains("fly</span>(drones)"));
        String mc = read("src/main/webapp/css/mountain.css");
        assertTrue("코스 모음 찾기 단추는 숙소 찾기 단추와 같게(2026-11-18)", mc.contains("form.mSearch button { min-height:44px; padding:0 16px; border-radius:22px; border:1px solid var(--sky); background:rgba(56,217,234,0.12); color:var(--tx);")
                && mc.contains(".ssForm input { flex:1; min-width:0; min-height:44px; padding:0 12px; border-radius:12px; border:1px solid rgba(255,255,255,0.32); background:#2b3747;"));
        assertTrue("찾기 칸을 바탕과 구분되게(2026-11-18)", read("src/main/webapp/css/mountain.css").contains("background:#2b3747; border:1px solid rgba(255,255,255,0.32);") && read("src/main/webapp/css/tidefly.css").contains(":root[data-theme=\"dark\"] .find input { background: #2a3f49;"));
        assertTrue(r.contains("href=\"../dronefly.html?lang=ko\"") && r.contains("<img class=\"dIc\" src=\"../img/dronefly.svg\" width=\"20\" height=\"20\" alt=\"\"> drone<span class=\"fly\">fly</span>(드론)") && !r.contains("🚁"));
    }

    @Test
    public void 꼭_넣을_것과_위치는_폰_안에서만() throws Exception {
        String h = read("src/main/webapp/dronefly.html"), js = read("src/main/webapp/js/dronefly.js");
        assertTrue("허용구역(UA)", h.contains(">🟢 가까운 허용구역(UA)</h2>"));
        assertTrue("비행승인 요청", h.contains(">📝 비행승인 요청</h2>") && h.contains("href=\"https://drone.onestop.go.kr/\""));
        assertTrue("비행금지구역 판정", js.contains("'비행금지구역 - 승인 없이 날 수 없습니다'"));
        assertTrue("공역 파일을 받아 폰이 셈 - 위치를 서버로 보내는 곳 없음", js.contains("fetch('data/drone-airspace.json')") && !js.contains("api/drone") && js.contains("fetch('api/place?q=' + encodeURIComponent(q))"));
        assertTrue("개인정보처리방침", read("src/main/webapp/privacy.html").contains("<h2>dronefly(드론) (2026년 11월 17일부터)</h2>") && read("src/main/webapp/privacy-en.html").contains("<h2>dronefly (drones) (from November 17, 2026)</h2>"));
    }

    /** 머리 그림은 쿼드콥터(2026-11-17 홍TV님 "헬리콥터잖아. 드론으로") - 🚁 는 헬리콥터. */
    @Test
    public void 드론_그림은_헬리콥터가_아님() throws Exception {
        String h = read("src/main/webapp/dronefly.html");
        assertTrue(h.contains("<img class=\"dIc\" src=\"img/dronefly.svg\"") && !h.contains("🚁") && read("src/main/webapp/img/dronefly.svg").contains("<ellipse"));
    }

    /** 한/EN · 가(2026-11-17 홍TV님 "한/영, 가 도 넣어줘") - 타이드플라이와 같은 단추 · 같은 기억(tf-lang · tf-size). */
    @Test
    public void 한_EN_가_단추() throws Exception {
        String h = read("src/main/webapp/dronefly.html"), js = read("src/main/webapp/js/dronefly.js");
        int theme = h.indexOf("id=\"theme\""), lang = h.indexOf("<button type=\"button\" data-lang=\"ko\" lang=\"ko\" aria-label=\"한국어\" aria-pressed=\"true\">한</button><button type=\"button\" data-lang=\"en\" lang=\"en\" aria-label=\"English\" aria-pressed=\"false\">EN</button>"), size = h.indexOf("id=\"size\"");
        assertTrue("모드 · 한/EN · 가 차례", theme > 0 && lang > theme && size > lang);
        assertTrue(h.contains("<h1 data-en=\"Before you fly\">드론 비행 전 확인</h1>") && js.contains("save('tf-lang', lang)") && js.contains("save('tf-size', next)"));
    }

    /** 허용구역 줄: 🗺 지도 · 🧭 길찾기(카카오맵) · 휴대폰이면 🚗 티맵 - 산 페이지와 같은 RF.tmapHref(2026-11-17 홍TV님 "길찾기, 티맵 연결해줘"). */
    @Test
    public void 허용구역_길찾기_티맵() throws Exception {
        String h = read("src/main/webapp/dronefly.html"), js = read("src/main/webapp/js/dronefly.js");
        assertTrue("kit-dronefly.js → dronefly.js 차례", h.indexOf("js/kit-dronefly.js\"></script>") > 0 && h.indexOf("js/kit-dronefly.js") < h.indexOf("js/dronefly.js\""));
        assertTrue(read("src/main/webapp/js/kit-dronefly.js").contains("function tmapHref(name, lat, lon) {"));
        assertTrue(js.contains("'https://map.kakao.com/link/to/' + nm + at") && js.contains("if (mobile && window.RF && window.RF.tmapHref) out.push([tr('🚗 티맵', '🚗 TMAP'), window.RF.tmapHref(u.name, u.lat, u.lon), false]);"));
        assertTrue("테두리 잘 보이게", read("src/main/webapp/css/dronefly.css").contains(".uaList a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 12px; border: 1.5px solid #0b8fa0;"));
    }

    /** 공역 지도(2026-11-17 홍TV님 "이 지도 좋은데" → 3 · 4번): 우리 지도에 공역을 그리고 누르면 판정, 공식 지도로 한 번 더. */
    @Test
    public void 공역_지도와_공식_지도() throws Exception {
        String h = read("src/main/webapp/dronefly.html"), js = read("src/main/webapp/js/dronefly.js");
        assertTrue(h.contains("<div id=\"map\" class=\"dmap\"") && h.indexOf("vendor/maplibre-gl-5.24.0/maplibre-gl.js") < h.indexOf("js/dronefly.js\""));
        assertTrue("4번 - 공식 지도", h.contains(">드론원스톱 공식 지도로 한 번 더 ›</a>"));
        assertTrue("처음 열 때 지도를 만듦(6b9f14c 에서 initMap() 이 빠져 운영 지도가 빈 칸이었음)", js.contains("function init() {\n    initMap();"));
        assertTrue("지도를 누르면 그 자리 판정", js.contains("map.on('click', function (e) { setHere({ lat: e.lngLat.lat, lon: e.lngLat.lng }, true); });"));
        assertTrue("공역 출처(말과 상관없는 한 글 - 점검 12차 A7)", js.contains("attribution: '공역 Airspace: V-World (국토교통부 MOLIT)'"));
    }

    /** 드론원스톱 안내(2026-11-17 홍TV님 "이런 내용도 좀 공지 해 주고") - 첫 화면 글 그대로 · 신고 전화 · 처리 기간, 신청 날짜가 처리 기간보다 짧으면 알림. */
    @Test
    public void 드론원스톱_안내와_신청_기한() throws Exception {
        String h = read("src/main/webapp/dronefly.html"), js = read("src/main/webapp/js/dronefly.js");
        assertTrue(h.contains("과태료 150만원(1차 위반)") && h.contains("href=\"tel:111\"") && h.contains("href=\"tel:112\"") && h.contains("href=\"tel:1338\""));
        // 처리 기간은 "근무일 기준" 으로 표시(2026-11-17 홍TV님 "근무일 기준 이라고 표시 해줘")
        assertTrue(h.contains("처리 기간(근무일 기준, 드론원스톱)</caption>") && h.contains("<th data-en=\"Flight approval\">비행승인</th><td data-en=\"3 days\">3일</td>") && !h.contains("근무일 기준 30일</td>")   /* 표 제목에 근무일 기준이 있어 칸에서는 뺌(2026-11-18 홍TV님) */ && !h.contains("평일"));
        assertTrue(js.contains("tr('비행 날까지 근무일 ' + n + '일 - '") && !js.contains("tr('비행 날까지 평일"));
        assertTrue(js.contains("var want = photo ? 4 : 3"));
        assertTrue("이미 승인 필요 안이면 가장 가까운 공역 줄 뺌", js.contains("var ns = LEVEL[v.level] < LEVEL.need ? nearStrict(data, here.lat, here.lon) : null;"));
    }

    /** 항공촬영 사전 신청 칸(2026-11-17 홍TV님 "비행승인 요청처럼 항공촬영도 해줘") - 정리 · 복사 · 드론원스톱, 기한은 근무일 4일. */
    @Test
    public void 항공촬영_사전_신청_칸() throws Exception {
        String h = read("src/main/webapp/dronefly.html"), js = read("src/main/webapp/js/dronefly.js");
        assertTrue(h.indexOf("<details id=\"apply\" class=\"dcard fold\" open hidden>") < h.indexOf("<details id=\"shoot\" class=\"dcard fold\" open hidden>") && h.contains(">📷 항공촬영 사전 신청</h2>") && h.contains("id=\"copyShoot\""));
        assertTrue(js.contains("$('shootOut').value = shootText(f, zones);") && js.contains("var sd = dueText(today, $('date').value, false, true);"));
        // 승인이 필요할 때만 · 촬영을 고른 때만, 펴고 접기(2026-11-17 홍TV님)
        assertTrue(js.contains("$('plan').hidden = false;") && h.indexOf("<details id=\"plan\"") < h.indexOf("<details id=\"apply\"") && h.indexOf("id=\"date\"") > h.indexOf("<details id=\"plan\"") && h.indexOf("id=\"date\"") < h.indexOf("<details id=\"apply\"")
                && js.contains("$('apply').hidden = LEVEL[v.level] < LEVEL.need;") && js.contains("$('shoot').hidden = !$('photo').checked;"));
        assertTrue(h.contains("<summary><h2 data-en=\"📝 Flight approval request\">📝 비행승인 요청</h2></summary>") && h.contains("<details id=\"ua\" class=\"dcard fold\" open hidden>"));
    }

    /** 기다리는 동안 도는 표시(2026-11-17 홍TV님 "위치 찾는 중 … 작업중이라는 화면 돌아가는 것들"). */
    @Test
    public void 찾는_중_도는_표시() throws Exception {
        String js = read("src/main/webapp/js/dronefly.js"), css = read("src/main/webapp/css/dronefly.css");
        assertTrue(js.contains("busy(tr('위치를 찾는 중…', 'Finding your location…'));") && js.contains("busy(tr('찾는 중…', 'Searching…'));") && js.contains("busy(tr('공역 자료를 받는 중…', 'Loading airspace data…'));"));
        assertTrue(css.contains("animation: dspin .8s linear infinite;") && css.contains("@keyframes dspin"));
    }
}
