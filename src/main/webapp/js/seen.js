/*
 * 사람 확인 신호(2026-10-22 홍TV님) - 화면이 열려 이 프로그램이 돌았다는 것만 서버에 한 번 알림(숫자만 셈, 아무것도 남기지 않음).
 * js 를 돌리지 않는 수집 프로그램은 이것을 안 보내 통계(/stats "사람 확인")에서 가려짐. 같은 창에서는 한 번만.
 */
(function () {
    "use strict";
    var me = document.currentScript, meSrc = me && me.src;
    /*
     * 기능 쓰임 한 번(2027-01-02 홍TV님 "그럼 두 개 다 하시오") - 이름 하나만 보냄(따라가기 시작 · 끝냄 · GPX 열기 · 3D 영상 만듦 · 코스 페이지 단추).
     * 위치 · 걸은 길 · 사진 · 코스는 보내지 않음. 서버가 표에 있는 이름만, 그 날 사람 확인된 방문자만 · 한 사람 · 한 기능 하루 한 번 셈(UseServlet). 못 보내도 그만.
     */
    window.rfUse = function (k) {
        try { if (meSrc && navigator.sendBeacon) navigator.sendBeacon(meSrc.replace(/js\/seen\.js(\?.*)?$/, "api/use") + "?k=" + encodeURIComponent(k)); } catch (e) { /* 못 세도 그만 */ }
    };
    // data-use 가 달린 링크 · 단추(코스 페이지 🥾 · ⛑)는 누를 때 그 이름으로
    document.addEventListener("click", function (e) {
        var a = e.target && e.target.closest ? e.target.closest("[data-use]") : null;
        if (a) window.rfUse(a.getAttribute("data-use"));
    }, true);
    try {
        // 하루에 한 번(2026-11-12 PC: 앱은 밀어도 웹뷰가 살아 있어 sessionStorage 가 남아 다음 날에도 안 보냈음) - 그 날 날짜를 적음
        var day = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        // 화면(경로)마다 하루 한 번(2026-11-26 홍TV님 "사람 확인만으로 센 순위") - 서버가 Referer 경로로 산 · 코스 · 화면별 사람 수를 셈. 사람 확인 수(한 사람 하루 한 번)는 서버가 거름
        var key = "rf-seen:" + location.pathname;
        if (!navigator.sendBeacon || sessionStorage.getItem(key) === day) return;
        var src = meSrc;
        if (!src) return;
        // routefly 앱 안이면 ?app=1 - 통계에서 앱으로 들어온 사람을 따로 셈(2026-11-11 홍TV님 "앱으로 들어온지도 알 수 있어?").
        // 앱 판별은 화면이 다 열린 뒤(2026-11-12: "그중 앱" 이 0 - 원격 화면에는 앱 연결(window.Capacitor)이 이 스크립트보다 늦게 들어올 수 있음)
        var go = function () {
            try {
                if (sessionStorage.getItem(key) === day) return;
                var app = window.Capacitor && (!window.Capacitor.isNativePlatform || window.Capacitor.isNativePlatform());
                navigator.sendBeacon(src.replace(/js\/seen\.js(\?.*)?$/, "api/seen") + (app ? "?app=1" : ""));
                sessionStorage.setItem(key, day);
            } catch (e) { /* 저장소가 막힌 창 등 */ }
        };
        if (document.readyState === "complete") go(); else window.addEventListener("load", go);
    } catch (e) { /* 저장소가 막힌 창 등 - 그냥 넘어감 */ }
})();
