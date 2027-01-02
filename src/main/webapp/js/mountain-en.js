/*
 * 영어 산 페이지(/en/m/seoraksan - MountainEn, 2026-10-15 홍TV님) - 날씨(api/weather) · 미세먼지(api/air) · 일출 · 일몰(course-kit.js), 내 근처 산.
 * 한국어 화면(js/mountain.js)과 같은 자료를 영어로. 이 페이지는 /en/m/ 아래라 앱 뿌리는 두 단계 위(../../).
 */
(function () {
    // 🧗 가장 가파른 코스 표시 · ⛑️ 안전 칸 · 🕒 지금 칸 새 글은 js/mountain-both.js(한 · 영 한 벌, 2027-01-02 마4)
    // 🔍 찾기 칸 · 3D 로 갈 때 적어 두기 · 쉬운 코스 거르기 · 산불 · 통제 안내 · 🌄 일출 출발 · ☀️ 주말 날씨는 js/mountain-both.js(한 · 영 한 벌, 2027-01-02 마4 3단계)
    var RF = window.RF;
    if (!RF) return;
    // 위 줄(제목 · ☀ · 가 · EN)은 서버가 .rfBar 로 그리고 js/nav.js 가 단추를 붙임(2026-12-06 - 코스 모음 · 산 페이지 · 코스 페이지 한 벌)
    // ☕ Support routefly(PayPal - 설정 donate.en.url 이 있을 때만, 2026-10-17 홍TV님)
    var partnersP = window.rfPartnersP || (window.rfPartnersP = fetch("../../api/partners").then(function (r) { return r.json(); }));   // 한 화면에서 한 번 - PC 양옆 쿠팡 카드(ads.js)도 이 약속을 씀(window.rfPartnersP, 점검 15차 D8)
    if (RF.staySearch) RF.staySearch(document.getElementById("ssForm"), document.getElementById("ssOut"), partnersP, "../../", true);   // 🏨 Find lodging near a place(2026-10-29)
    partnersP.then(function (p) {
        RF.supportLine(document.getElementById("support"), p.donateEn, "☕ Support routefly ›");
        if (RF.esimLine) RF.esimLine(document.getElementById("esim"), p.airalo);   // 📶 Korea eSIM(Airalo, 2026-11-03)
    }).catch(function () { /* 링크 없이 */ });
    RF.foldOne(document);   // 하나를 펴면 나머지는 접힘(/m/ 과 같음)
    RF.foldMemory(document, location.pathname);   // 펼친 칸을 기억했다가 돌아오면 그대로(한국어 /m/ 과 같음, 2026-11-24)
    RF.boardButtons("../..", true);   // 📈 Elevation(한국어 화면과 같음)
    RF.compareButtons("../..", true);   // ⚖️ Compare
    RF.recentFold({ key: "rf-recent-en", title: "🕘 Recently viewed", strip: / Hiking Trails$/, sub: function (l) { return l.slice(0, 3).map(function (x) { return x.name; }).join(" · ") + (l.length > 3 ? " +" + (l.length - 3) : ""); } });
    // 📥 Save for offline(한국어 화면과 같은 칸)
    RF.offlineBox({ title: "Save for no signal", btn: "Save this mountain", again: "Save again (fresh weather)", saving: "Saving…",
        fail: "This browser cannot save pages (works in Chrome or Samsung Internet on an https address).", tip: "Tap before you go. This page, the weather and all " + document.querySelectorAll(".cs li[data-id]").length + " trails (lines) here are saved on this phone. For map imagery, save each trail in Follow. Saves are kept separately in each place (Chrome, Samsung Internet, the routefly app) - open it the same way in the mountains.",
        done: function (t) { return "✓ Saved " + t + " - this page, the weather at that time and trail following (line + GPS) open without signal. For map imagery, open a trail in Follow and save it offline there."; } },
        "../..", "mountain-en.js");

    // 📍 near me (목록 /en/m/) - 위치는 이 기기 안에서만 견줌, 페이지의 좌표(data-lat · data-lon)로
    var nearFold = document.getElementById("nearFold"), nearList = document.getElementById("nearList"), nearDone = false;   // 펴면 찾음(2026-10-16 - 접는 칸)
    if (nearFold && nearList) nearFold.addEventListener("toggle", function () {
        if (!nearFold.open || nearDone) return;
        nearDone = true;
        if (!navigator.geolocation || !window.isSecureContext) { nearList.textContent = "Location works only on an https address."; nearDone = false; return; }
        nearList.textContent = "Finding your location…";
        navigator.geolocation.getCurrentPosition(function (pos) {
            var me = pos.coords, list = Array.prototype.map.call(document.querySelectorAll("#peakList a[data-lat]"), function (a) {
                return { a: a, d: RF.distM(me.latitude, me.longitude, +a.getAttribute("data-lat"), +a.getAttribute("data-lon")) };
            }).sort(function (x, y) { return x.d - y.d; }).slice(0, 8);
            nearList.textContent = "";
            var ul = document.createElement("ul");
            ul.className = "ms";
            list.forEach(function (x) {
                var li = document.createElement("li"), a = x.a.cloneNode(true), sm = a.querySelector("small");
                if (sm) sm.textContent = Math.round(x.d / 1000) + " km";
                li.appendChild(a);
                ul.appendChild(li);
            });
            nearList.appendChild(ul);
        }, function () { nearDone = false; nearList.textContent = "Could not get your location (check location permission)."; }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
    });

    // 🌤 날씨 칸(날짜 고르기 · 시간마다 표 · 중기예보 · 미세먼지)은 js/mountain-both.js(한 · 영 한 벌, 2027-01-02 마4 2단계)
})();
