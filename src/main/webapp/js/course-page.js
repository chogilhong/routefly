/* 코스 소개 페이지(/c/) - 🏨 근처 숙소 찾기 칸만(2026-11-04 홍TV님 "코스 페이지도 똑같이" - 산 페이지처럼 검색 칸만, 트립닷컴 한 줄은 뺌).
   course-kit staySearch(js/kit-m.js) 를 붙임 - 산 페이지 js/mountain.js 와 같은 부름. */
(function () {
    if (window.RF && window.RF.tmapLinks) window.RF.tmapLinks(document, navigator.userAgent);   // 🚗 티맵 - 휴대폰만(2026-11-09)
    // 산 페이지(/m/산 · /en/m/산 - 🛩 3D 종주 영상 "▶ 이 코스 보기" 등)에서 들어왔으면 위 ‹ 는 그 산 페이지로, 누르면 뒤로 가기(펼친 칸 · 보던 자리 그대로)
    // 2026-11-25 홍TV님 "이 경우에는 2로 가게 해야지" - 정상에 안 닿는 종주 코스(화대종주)는 ‹ 코스 모음 이라 빈 첫 화면으로 갔음
    (function () {
        var a = document.querySelector(".crumb a"), m = null, r = null;
        try { r = document.referrer ? new URL(document.referrer) : null; } catch (e) { r = null; }
        if (r && r.origin === location.origin) m = /\/m\/([^\/?#]+)\/?$/.exec(r.pathname);
        if (!a || !m) return;
        var name = m[1];
        try { name = decodeURIComponent(name); } catch (e) { /* 그대로 */ }
        a.href = r.pathname;
        a.textContent = "‹ " + name;
        a.addEventListener("click", function (e) { if (history.length > 1) { e.preventDefault(); history.back(); } });
    })();
    // 🕒 지금 이 코스 출발점(산 페이지가 없는 코스만, 2027-01-02 홍TV님 "출발점 안전 넣기") - 코스 번호만 보냄, 출발점은 서버가 DB 에서. 글은 산 페이지 🕒 칸과 같은 NowBlock
    (function () {
        var old = document.getElementById("now"), cid = old && old.getAttribute("data-c");
        if (!cid || !window.fetch) return;
        fetch("../api/now?c=" + encodeURIComponent(cid)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
            var box = document.createElement("div");
            if (!j || !j.html) { old.querySelector("p").textContent = "지금은 받지 못했습니다. 잠시 뒤 다시 열어 주세요."; return; }
            box.innerHTML = j.html;   // 우리 서버가 만든 칸(NowBlock 이 글을 모두 이스케이프)
            var sec = box.firstElementChild;
            if (!sec || sec.id !== "now") return;
            old.parentNode.replaceChild(sec, old);
            var g = sec.querySelector(".scGear");
            if (g && window.RFSafeCard) window.RFSafeCard.keepGear(g, "c-" + cid);   // 갖고 갈 것 체크 - 그날 이 기기에만(산 페이지와 같은 safe-card.js, PC-461)
            if (location.hash === "#now") sec.scrollIntoView();   // ⛑ 로 왔으면 채운 뒤 다시 그 자리
        }).catch(function () { old.querySelector("p").textContent = "지금은 받지 못했습니다. 잠시 뒤 다시 열어 주세요."; });
    })();
    var f = document.getElementById("ssForm");
    if (!f || !window.RF || !window.RF.staySearch) return;
    var partnersP = window.rfPartnersP || (window.rfPartnersP = fetch("../api/partners").then(function (r) { return r.json(); }));   // 한 화면에서 한 번 - PC 양옆 쿠팡 카드(ads.js)도 이 약속을 씀(window.rfPartnersP, 점검 15차 D8)
    partnersP.catch(function () { /* 제휴 설정 없음 - 카카오맵 등만 */ });
    window.RF.staySearch(f, document.getElementById("ssOut"), partnersP, "../", false);
    // 🎒 추천 상품(점검 14차 E1) - 산 페이지(mountain.js featBox)와 같은 모양: 제목에 "광고", 쿠팡 파트너스 문구는 상품 앞에(공정위 심사지침)
    var fc = document.getElementById("featC");
    if (fc && window.RF.featuredCard) partnersP.then(function (p) {
        var card = window.RF.featuredCard(window.RF.featuredPick(p && p.featured));
        if (!card) return;
        var n = document.createElement("p");
        n.className = "dim";
        n.textContent = window.RF.COUPANG_NOTE;
        fc.appendChild(n);
        fc.appendChild(card);
        fc.hidden = false;
    }).catch(function () { /* 상품 없이 */ });
})();
