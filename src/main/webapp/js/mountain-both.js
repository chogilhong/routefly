/*
 * 산 페이지 한 · 영 같은 일(2027-01-02 발전 검토 마4 1단계, 홍TV님 "두 벌 정리 시작") - 한국어 /m/산(js/mountain.js) · 영어 /en/m/산(js/mountain-en.js)에
 * 두 벌로 있던 것을 한 곳에: 🧗 가장 가파른 코스 표시 · ⛑️ 오늘의 산행 안전 칸 · 🕒 지금 칸 5분마다 새 글(+ 🎒 갖고 갈 것 체크) · 🌤 날씨 칸(2단계).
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

// 🌤 날씨 칸(2027-01-02 마4 2단계 - 한 · 영 두 벌을 한 곳으로). 날짜 고르기(2026-10-15 홍TV님: 며칠 뒤 산행 날의 날씨 · 미세먼지) - 기상청 단기예보가 주는 날(오늘 ~ 글피)만큼 칸,
// 그 뒤 10일 뒤까지는 중기예보. 그 날을 누르면 일출 · 일몰 · 최저 · 최고 · 시간마다 표, 미세먼지는 오늘은 지금 값 · 내일 · 모레는 에어코리아 예보(한국어 화면)
(function () {
    var EN = document.documentElement.lang === "en", ROOT = EN ? "../../" : "../", L = function (ko, en) { return EN ? en : ko; };
    var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    /** 영어 날짜 이름표 "Tomorrow Sat 1/3" - 영어 코스 모음 주말 날씨(mountain-en.js)도 씀 */
    function dayLabelEn(d, today) {
        var t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)), n = Math.round((t - Date.parse(today + "T00:00:00Z")) / 86400000);
        return (["Today ", "Tomorrow "][n] || "") + DAYS[new Date(t).getUTCDay()] + " " + (+d.slice(5, 7)) + "/" + (+d.slice(8, 10));
    }
    window.RFMountain = { dayLabelEn: dayLabelEn };
    var box = document.getElementById("wx"), out = document.getElementById("wxBody"), RF = window.RF;
    if (!box || !out || !RF) return;
    var lat = +box.getAttribute("data-lat"), lon = +box.getAttribute("data-lon");
    var AIR = { "좋음": "Good", "보통": "Moderate", "나쁨": "Unhealthy", "매우나쁨": "Very unhealthy" };
    function clock(ms) { var d = new Date(ms + 9 * 3600000); return d.getUTCHours() + ":" + String(d.getUTCMinutes()).padStart(2, "0"); }
    function dayLabel(d) { return EN ? dayLabelEn(d, today) : RF.dayLabel(d, today); }
    function sunLine(dayMs) {
        var rise = RF.sunrise(dayMs, lat, lon), set = RF.sunset(dayMs, lat, lon), r = rise ? clock(rise) : "-", s = set ? clock(set) : "-";
        return EN ? "🌅 Sunrise " + r + " · 🌇 Sunset " + s + " (KST)" : "🌅 일출 " + r + " · 🌇 일몰 " + s;
    }
    function show(lines) {
        out.textContent = "";
        lines.forEach(function (t, i) {
            var p = document.createElement(i ? "div" : "b");
            p.textContent = t;
            out.appendChild(p);
        });
        out.className = "";
    }
    var NOT_NOW = L("날씨를 지금 받지 못했습니다.", "Weather is not available right now.");
    show([sunLine(Date.now()), L("날씨를 받는 중…", "Loading weather…")]);   // 다른 칸과 같은 말(~를 받는 중… · ~를 받지 못했습니다, 2026-11-21 "고급지게" 6번)
    // 날짜 줄은 서버가 자리를 미리 둠(2026-11-02 홍TV님 점검: 늦게 끼워 넣어 아래가 밀렸음 - 폰 CLS 0.098). 옛 화면이면 만들어 넣음
    var tabs = out.parentNode.querySelector(".days");
    if (!tabs) {
        tabs = document.createElement("div");
        tabs.className = "days";
        tabs.setAttribute("role", "group");
        tabs.setAttribute("aria-label", L("날짜 고르기", "Pick a day"));
        out.parentNode.insertBefore(tabs, out);
    }
    // 오늘은 단추, 나머지 날은 고르는 칸(2026-10-15 홍TV님: 단추 11개가 세 줄을 차지했음)
    var todayBtn = document.createElement("button"), pick = document.createElement("select");
    todayBtn.type = "button";
    todayBtn.addEventListener("click", function () { picked = today; draw(); });
    pick.setAttribute("aria-label", L("다른 날 고르기", "Pick another day"));
    var hint = document.createElement("option");
    hint.value = "";
    hint.textContent = L("다른 날", "Other days");   // 고르는 칸 제 화살표가 있어 ▾ 는 뺌(2026-10-15 PC: 두 개로 보일 수 있음)
    pick.appendChild(hint);
    pick.addEventListener("change", function () { if (pick.value) { picked = pick.value; draw(); } });
    tabs.appendChild(todayBtn);
    tabs.appendChild(pick);
    var airBox = document.createElement("p");
    airBox.className = "dim";
    box.appendChild(airBox);
    var air = null, wx = null, mid = null, today = null, picked = null;
    var region = null;   // api/wx 의 행정동 - 기상청 날씨누리 동네예보 링크(2026-10-30)
    var NO_AIR = "😷 이 날 미세먼지 예보는 아직 없습니다(에어코리아 예보는 모레까지).";
    function airTextEn(a) {
        if (!a || a.unavailable || (a.pm10 == null && a.pm25 == null)) return "";
        var p = [];
        if (a.pm10 != null) p.push("PM10 " + (AIR[a.pm10Word] || "") + " (" + a.pm10 + " µg/m³)");
        if (a.pm25 != null) p.push("PM2.5 " + (AIR[a.pm25Word] || "") + " (" + a.pm25 + " µg/m³)");
        return "😷 Air quality now: " + p.join(" · ") + (a.dist_km != null ? " - station " + a.dist_km + " km away" : "") + " · AirKorea";
    }
    function range(n, x) { return EN ? [n != null ? "Low " + n + "°C" : "", x != null ? "High " + x + "°C" : ""].filter(Boolean).join(" / ") : RF.tempRange(n, x); }
    function midLines(md) {   // 영어는 날씨 말을 영어로(RF.wfEn)
        if (!EN) return RF.midLines(md);
        var half = function (n, w, p) { return (n ? n + " " : "") + (RF.wfEn(w) || "-") + (p != null ? " · rain " + p + "%" : ""); };
        if (md.wfAm === md.wfPm && md.popAm === md.popPm) return [half("", md.wfAm, md.popAm)];
        return [half("Morning", md.wfAm, md.popAm), half("Afternoon", md.wfPm, md.popPm)];
    }
    function draw() {
        if (!wx) return;
        var day = picked || today, dayMs = Date.parse(day + "T12:00:00+09:00"), mm = wx.days && wx.days[day], lines = [sunLine(dayMs)];
        var hours = wx.hours.filter(function (h) { return h.t.slice(0, 10) === day; }), md = mid && mid.days && mid.days[day];
        if (md && !hours.length) {   // 단기예보 뒤(4~10일) - 기상청 중기예보
            if (range(md.tmn, md.tmx)) lines.push(range(md.tmn, md.tmx));
            midLines(md).forEach(function (l) { lines.push(l); });
            lines.push(EN ? "Korea Meteorological Administration mid-term regional forecast (issued " + mid.tmFc + " KST). Temperatures are for the nearest city - "
                    + "much colder and windier on the summit. Hourly forecasts appear as the day gets closer."
                : "기상청 중기예보(" + mid.tmFc + " 발표) · " + mid.region + " 권역 · 기온은 " + mid.city + " 기준 - 산 위는 이보다 춥고 바람이 셉니다. 날이 가까워지면 3시간마다 예보로 바뀝니다.");
            show(lines);
            kmaA();
            airBox.textContent = EN ? "" : NO_AIR;
            airBox.hidden = !airBox.textContent;
            markTabs(day);
            return;
        }
        if (mm && range(mm.tmn, mm.tmx)) lines.push(range(mm.tmn, mm.tmx));
        var lastH = hours.length ? +hours[hours.length - 1].t.slice(11, 13) : 23;
        if (!EN) RF.windNote(hours, today, "정상 둘레").forEach(function (n) { lines.push(n.text); });   // 강풍(2026-10-16 홍TV님) - 정상 둘레 격자라 정상 바람에 가까움
        show(lines);
        // 시간마다 가로 표 - 기상청 날씨누리 동네예보처럼(2026-10-30 홍TV님 "참고해", 예전엔 3시간마다 글 줄), 24시간 - 자정을 넘어 이어서(2026-11-21 홍TV님)
        if (hours.length) {
            out.appendChild(RF.wxTable(RF.wxCols(wx.hours, day, EN, 24), EN));
            var src = document.createElement("div");
            src.className = "dim";
            src.textContent = EN ? "Korea Meteorological Administration short-term forecast (issued " + wx.base + " KST) for a 5 km grid around the summit. The summit can be colder and windier."
                : "기상청 단기예보(" + wx.base + " 발표) · 정상 둘레 5km 격자 - 정상은 이보다 춥고 바람이 셀 수 있습니다."
                    + (lastH < 21 ? " 이 날은 " + lastH + "시까지만 나왔습니다(다음 발표에 이어짐)." : "");
            out.appendChild(src);
        }
        kmaA();
        if (EN) airBox.textContent = day === today ? airTextEn(air) : "";
        else {
            var t = day === today ? RF.airText(air) : RF.airForecastText(air, day);
            airBox.textContent = t ? "😷 " + t + " · 에어코리아" : day === today ? "" : NO_AIR;
        }
        airBox.hidden = !airBox.textContent;
        markTabs(day);
    }
    function kmaA() {   // 기상청 날씨누리(한국어 사이트)
        var a = document.createElement("a");
        a.className = "kma";
        a.href = RF.kmaLink(region, lat, lon);
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = L("기상청 날씨누리에서 자세히 ›", "More on the KMA weather site (Korean) ›");
        out.appendChild(a);
    }
    function markTabs(day) {
        var on = day === today;
        todayBtn.classList.toggle("on", on);
        todayBtn.setAttribute("aria-pressed", on ? "true" : "false");
        pick.classList.toggle("on", !on);
        pick.value = on ? "" : day;
    }
    function addTab(d) {
        if (d === today) { todayBtn.setAttribute("data-day", d); todayBtn.textContent = dayLabel(d); return; }
        if (pick.querySelector('[value="' + d + '"]')) return;
        var o = document.createElement("option");
        o.value = d;
        o.textContent = dayLabel(d);
        pick.appendChild(o);
    }
    function addMidTabs() {   // 단기예보 다음 날부터 10일 뒤까지(2026-10-15 홍TV님)
        if (!wx || !mid || !mid.days) return;
        var last = pick.options.length > 1 ? pick.options[pick.options.length - 1].value : today;
        Object.keys(mid.days).sort().forEach(function (d) { if (d > last) addTab(d); });
    }
    // 단기 · 중기예보 · 미세먼지를 한 요청으로(api/wx, 2026-10-28 속도 - 예전엔 셋)
    // 날씨 칸이 보일 때 물음(안전 칸과 같게, 점검 15차 D7 - JS 를 돌리는 검색 로봇 · 위에서 나간 손님까지 단기 · 중기 · 대기를 물었음)
    var wxAll = new Promise(function (ok) { RF.whenSeen(box, ok); }).then(function () {
        return fetch(ROOT + "api/wx?lat=" + lat.toFixed(4) + "&lon=" + lon.toFixed(4)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    });
    wxAll.then(function (x) { return x.mid; }).then(function (m) {
        if (m.unavailable) return;
        mid = m;
        addMidTabs();
    }).catch(function () { /* 4일 뒤부터는 없이 */ });
    wxAll.then(function (x) { if (x.air) { air = x.air; draw(); } }).catch(function () { /* 미세먼지 없이 */ });
    wxAll.then(function (x) { region = x.region || null; return x.weather || { unavailable: true }; }).then(function (w) {
        if (w.unavailable || !(w.hours || []).length) { show([sunLine(Date.now()), NOT_NOW]); return; }
        wx = w;
        today = w.hours[0].t.slice(0, 10);
        var days = [];
        w.hours.forEach(function (h) { var d = h.t.slice(0, 10); if (days.indexOf(d) < 0) days.push(d); });
        days.forEach(addTab);   // 단기예보가 주는 날 모두(17시 발표면 나흘 뒤 일부까지 - 2026-10-15 PC: 10/19 단추가 빠졌음)
        addMidTabs();
        draw();
    }).catch(function () { show([sunLine(Date.now()), NOT_NOW]); });
})();
