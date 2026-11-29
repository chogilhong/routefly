/*
 * 지도 화면 <head> 에서 먼저(점검 16차 K2, 2026-11-29) - 지도 설정(api/map-config)과, data-course 가 붙은 화면(따라가기 · 3D)이고
 * 주소가 코스 하나(#c=<id>)면 그 코스(api/course?id=)를 MapLibre(약 330KB)를 받기 전에 묻기 시작합니다.
 * 화면 스크립트(hike · app · park · route · trip · studio)의 getJson 이 같은 주소를 처음 물을 때 rfEarly.take(url) 로 이 답을 한 번 씀(없으면 그대로 물음).
 * 따라가기(hike.html)는 data-wait - early.js 가 앱 첫 화면을 코스 모음으로 넘길지 본 뒤 rfEarly.start()(넘어갈 화면에서 헛걸음하지 않게, 2026-11-02 홍TV님 점검).
 * 화면 안 스크립트(inline)를 쓰지 않음(CSP script-src 'self').
 */
(function () {
    var me = document.currentScript, course = !!(me && me.hasAttribute("data-course")), got = {}, started = false;
    function ask(url) {
        var p = fetch(url, { headers: { "Accept": "application/json" } });
        p.catch(function () { /* 화면 스크립트가 처리 */ });
        got[url] = p;
    }
    window.rfEarly = {
        start: function () {
            if (started || !window.fetch) return;
            started = true;
            ask("api/map-config");
            if (!course) return;
            var m = /[#&]c=([^&]+)/.exec(location.hash), id = null;
            try { id = m ? decodeURIComponent(m[1]) : null; } catch (e) { id = null; }
            // 코스 하나만 - 이은 코스(, @ ~)는 조각을 따로 받고, gpx- 는 이 기기에 있음
            if (id && /^[A-Za-z0-9_.-]+$/.test(id) && !/^gpx-/.test(id)) ask("api/course?id=" + encodeURIComponent(id));
        },
        /** 미리 물은 답(fetch 의 Promise) - 한 번만 줌(답 몸통은 한 번만 읽힘). 없으면 null. */
        take: function (url) {
            var p = got[url] || null;
            delete got[url];
            return p;
        }
    };
    // data-only-course - 3D 화면(index.html)은 코스(#c=) 없이 열면 root-go.js 가 코스 모음으로 넘김: 넘어갈 화면에서 헛걸음하지 않게
    if (me && me.hasAttribute("data-only-course") && !/[#&]c=/.test(location.hash)) return;
    if (!me || !me.hasAttribute("data-wait")) window.rfEarly.start();
})();
