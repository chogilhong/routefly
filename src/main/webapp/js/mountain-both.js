/*
 * 산 페이지 한 · 영 같은 일(2027-01-02 발전 검토 마4 1단계, 홍TV님 "두 벌 정리 시작") - 한국어 /m/산(js/mountain.js) · 영어 /en/m/산(js/mountain-en.js)에
 * 두 벌로 있던 것을 한 곳에: 🧗 가장 가파른 코스 표시 · ⛑️ 오늘의 산행 안전 칸 · 🕒 지금 칸 5분마다 새 글(+ 🎒 갖고 갈 것 체크).
 * 말은 <html lang> 으로 가름, 앱 뿌리는 한국어 ../ · 영어 ../../. 한쪽만 고치지 않게 여기만 고칩니다.
 * mountain.js · mountain-en.js 보다 먼저 붙음(kit-m.js · safe-card.js 뒤).
 */
(function () {
    var EN = document.documentElement.lang === "en", ROOT = EN ? "../../" : "../";
    var L = function (ko, en) { return EN ? en : ko; };

    // 🧗 가파른 산 순위에서 왔으면(?from=steep1 · steep2) "‹ 코스 모음" 이 그 표를 펼친 순위로(2026-10-18 홍TV님: 100대 명산 목록으로 갔음)
    var fromSteep = /[?&]from=(steep[12])(?:&|$)/.exec(location.search), crumbA = document.querySelector(".crumb > a");
    if (fromSteep && crumbA) crumbA.href = L("../m/", "./") + "?open=" + fromSteep[1] + "#steep";
    // 순위의 가장 가파른 코스(?c=코스 id) - 그 코스를 코스 목록 맨 위로 올리고 표시(2026-11-28 홍TV님 "그 코스가 뭔지 알려줘야" - 23개 가운데 어느 것인지 몰랐음).
    // 접힌 코스 칸은 주소의 #trails 로 RF.foldOne 이 폄
    var stC = fromSteep && /[?&]c=([^&#]+)/.exec(location.search), stList = document.querySelector(".cs");
    if (stC && stList) {
        var stId = decodeURIComponent(stC[1].replace(/\+/g, " ")), stLi = [].filter.call(stList.children, function (x) { return x.getAttribute("data-id") === stId; })[0];
        if (stLi) {
            stList.insertBefore(stLi, stList.firstChild);
            stLi.classList.add("stHi");
            var stTag = document.createElement("span");
            stTag.className = "stTag";
            stTag.textContent = L("🧗 가장 가파른 코스", "🧗 Steepest trail");
            var stB = stLi.querySelector("b");
            if (stB) stB.appendChild(stTag);
        }
    }

    // ⛑️ 오늘의 산행 안전(api/safety - 2026-10-18 홍TV님) - 정상 자리로. 화면에 보일 때 한 번 받음(검색 로봇 · 위에서 나간 사람은 안 부름)
    (function () {
        var box = document.getElementById("wx"), sec = document.getElementById("safe"), ul = document.getElementById("sfList"), er = document.getElementById("sfEr");
        if (!box || !sec || !ul || !window.RF || !window.RF.safetyRender) return;
        var lat = +box.getAttribute("data-lat"), lon = +box.getAttribute("data-lon");
        var go = function () {
            fetch(ROOT + "api/safety?lat=" + lat.toFixed(4) + "&lon=" + lon.toFixed(4) + (box.getAttribute("data-m") ? "&m=" + encodeURIComponent(box.getAttribute("data-m")) : "")).then(function (r) { return r.json(); }).then(function (j) {
                if (!j || j.unavailable && !j.rain) { sec.hidden = true; return; }   // 공공 키가 없어도 레이더 비(rain)가 있으면 보임(점검 10차 A12 - 세 화면 같게)
                window.RF.safetyRender(ul, er, j, EN, 3);
                if (!er.children.length) er.previousElementSibling.hidden = true;
            }).catch(function () { ul.innerHTML = ""; var li = document.createElement("li"); li.textContent = L("안전 정보를 지금 받지 못했습니다.", "Could not load safety info right now."); ul.appendChild(li); });
        };
        window.RF.whenSeen(sec, go);
    })();

    // 🕒 지금 칸 - 화면이 보이는 동안 5분마다 새 글(2027-01-01 홍TV님 "권하는대로 하자" - 웹소켓 대신, 창이 숨어 있으면 묻지 않음). 서버 글(NowServlet · NowBlock)을 그대로 바꿔 끼움
    (function () {
        var wxSec = document.getElementById("wx"), key = decodeURIComponent(location.pathname.split("/").pop() || "");
        if (!wxSec || !key || !window.fetch) return;
        var EVERY = 5 * 60000, last = Date.now();
        // 🎒 갖고 갈 것 체크 - 이 기기 안에만, 그날만(js/safe-card.js keepGear - 5분마다 새 글이 와도 그대로). 영어 페이지는 열쇠 앞에 en-
        function gear() { var g = document.querySelector("#now .scGear"); if (g && window.RFSafeCard) RFSafeCard.keepGear(g, L("", "en-") + key); }
        gear();
        function pull() {
            if (document.hidden || Date.now() - last < EVERY) return;
            last = Date.now();
            fetch(ROOT + "api/now?" + L("", "en=1&") + "m=" + encodeURIComponent(key)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
                if (!j || !j.html) return;
                var box = document.createElement("div"), old = document.getElementById("now");
                box.innerHTML = j.html;
                var sec = box.firstElementChild;
                if (!sec || sec.id !== "now") return;
                if (old && !j.done) { last = Date.now() - EVERY + 60000; return; }   // 칸이 있으면 다 받은 글일 때만 바꿈(PC-354 - 바깥이 느려 줄이 빠진 글로 줄지 않게), 1분 뒤 다시
                if (old) old.parentNode.replaceChild(sec, old);
                else wxSec.parentNode.insertBefore(sec, wxSec);
                gear();
            }).catch(function () {});
        }
        setInterval(pull, 30000);
        document.addEventListener("visibilitychange", pull);
    })();
})();
