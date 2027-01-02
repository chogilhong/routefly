/*
 * 산 페이지 한 · 영 같은 일(2027-01-02 발전 검토 마4 1단계, 홍TV님 "두 벌 정리 시작") - 한국어 /m/산(js/mountain.js) · 영어 /en/m/산(js/mountain-en.js)에
 * 두 벌로 있던 것을 한 곳에: 🧗 가장 가파른 코스 표시 · ⛑️ 오늘의 산행 안전 칸 · 🕒 지금 칸 5분마다 새 글(+ 🎒 갖고 갈 것 체크) · 🌤 날씨 칸(2단계) · 🔍 찾기 칸 · 쉬운 코스 거르기 · 산불 · 통제 안내 · 🌄 일출 출발 · ☀️ 주말 날씨(3단계).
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

// 찾기 칸 · 코스 줄 거들기 · 안내 줄 · 주말 날씨(2027-01-02 마4 3단계 - 한 · 영 두 벌을 한 곳으로)
(function () {
    var EN = document.documentElement.lang === "en", ROOT = EN ? "../../" : "../", L = function (ko, en) { return EN ? en : ko; }, RF = window.RF;
    // 코스 모음 첫 화면 검색칸(2026-11-07 전체 점검 2단계): 목록에 있는 산 이름이면 그 산 페이지로, 아니면 따라가기 검색(form 그대로 - 스크립트가 없어도 감)
    var mSearch = document.querySelector("form.mSearch"), FIND_WAIT_MS = 3000;
    if (mSearch && RF && RF.peakHref) mSearch.addEventListener("submit", function (e) {
        var items = [].map.call(document.querySelectorAll("ul.ms a"), function (a) {
            var sm = a.querySelector("small");
            return { names: [a.textContent, a.firstChild && a.firstChild.nodeValue, sm && sm.textContent], href: a.href };
        });
        var to = window.RF.peakHref(mSearch.elements.q.value, items);
        if (to) { e.preventDefault(); location.href = to; return; }
        // 산이 아니면 낚시 포인트 · 자리 이름인지 서버에 물음(2026-11-15 홍TV님 "찾기에도 찾아질 수 있도록") - 맞으면 tidefly 찾기로, 아니면(못 물어도) 따라가기 검색 그대로
        e.preventDefault();
        var base = mSearch.action.replace(/hike\.html.*$/, ""), q = mSearch.elements.q.value;
        var go = function () { mSearch.submit(); };
        if (!window.fetch || (RF.mountainQuery && RF.mountainQuery(q))) return go();   // 산 · 코스 찾기가 분명하면 묻지 않음(점검 16차 K6)
        // 3초 넘게 답이 없으면(산속 통신) 기다리지 않고 코스 찾기로(점검 10차 G3 - 전에는 응답이 멈추면 검색이 안 됐음)
        var done = false, once = function (f) { return function (x) { if (!done) { done = true; f(x); } }; };
        var ctl = window.AbortController ? new AbortController() : null;
        setTimeout(once(function () { if (ctl) ctl.abort(); go(); }), FIND_WAIT_MS);
        fetch(base + "api/tidefly?find=" + encodeURIComponent(q), ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.ok ? r.json() : null; }).then(once(function (d) {
            if (d && d.hit) location.href = base + "tidefly.html?lang=" + L("ko", "en") + "&q=" + encodeURIComponent(d.q); else go();
        })).catch(once(go));
    });
    if (!RF) return;
    // fly(3D) · 따라가기로 갈 때 적어 둠 - 그 화면의 ‹ 뒤로가 새로 고친 뒤에도 history.back() 으로 이 화면 · 스크롤 자리로(2026-10-14 PC, app.js · hike.js 가 rf-fly-back 을 봄)
    document.addEventListener("click", function (e) {
        var a = e.target.closest && e.target.closest(".go a");
        if (a && !a.classList.contains("way")) try { sessionStorage.setItem("rf-fly-back", "1"); } catch (err) { /* 그때는 새로 엶 */ }
    });
    // 쉬운 코스 거르기(2026-10-15 홍TV님) - 코스가 넷 이상이면 "모두 · 2시간 이내 · 4시간 이내"(RF.EASY 의 key, 영어는 글만)
    var EASY_EN = { "": "All", "2h": "Within 2 h", "4h": "Within 4 h" };
    var csList = document.querySelector(".cs");
    if (csList && RF.EASY && csList.children.length >= 4) {
        var chips = document.createElement("div"), none = document.createElement("p");
        chips.className = "days easy";
        var applyEasy = function (key) {
            var n = 0;
            Array.prototype.forEach.call(csList.children, function (li) {
                var ok = RF.easyOk(key, "hike", li.getAttribute("data-dist"), li.getAttribute("data-asc"), li.getAttribute("data-desc"));
                li.hidden = !ok;
                if (ok) n++;
            });
            Array.prototype.forEach.call(chips.children, function (b) { var on = b.getAttribute("data-k") === key; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
            none.hidden = n > 0;
        };
        RF.EASY.forEach(function (e) {
            var b = document.createElement("button");
            b.type = "button";
            b.textContent = EN ? EASY_EN[e.key] || e.label : e.label;
            b.setAttribute("data-k", e.key);
            b.addEventListener("click", function () { applyEasy(e.key); });
            chips.appendChild(b);
        });
        none.className = "dim";
        none.textContent = L("이 시간 안에 걸을 수 있는 코스가 없습니다. \"모두\" 를 눌러 보세요.", "No trail fits in this time. Tap \"All\".");
        csList.parentNode.insertBefore(chips, csList);
        csList.parentNode.insertBefore(none, csList.nextSibling);
        applyEasy("");
    }
    // 산불조심기간(봄 2/1 ~ 5/15 · 가을 11/1 ~ 12/15) 안내 - 제목 아래(2026-10-15 홍TV님)
    // 2026-11-02 홍TV님 속도 점검: 이제 서버가 html 에 넣음(MountainServlet.withFire - 늦게 넣어 아래 칸이 밀리던 것). 이미 있으면 그대로
    var lead = document.querySelector(".lead"), fire = RF.fireNote && RF.fireNote(Date.now());
    var fireP = document.querySelector(".fire");
    if (fireP && !fire) fireP.parentNode.removeChild(fireP);   // 받아 둔 옛 화면(신호 없을 때 보기)이 기간이 지났으면 뺌
    if (!EN && lead && fire && !fireP) { var fp = document.createElement("p"); fp.className = "fire"; fp.textContent = fire; lead.parentNode.insertBefore(fp, lead.nextSibling); }   // 안내 글은 한국어
    // 국립공원 산이면 그 계절 산불예방 통제 구간 + 공단 통제정보 링크(data/knps-close.json - 2026-11-10 홍TV님 "작업해").
    // 공원 산만 서버가 제목에 data-park(한글 이름)를 넣음(점검 16차 K5 - 전에는 공원 아닌 산 · 코스 모음도 이 파일을 받은 뒤에야 공원인지 봤음)
    var h1 = document.querySelector("h1[data-park]"), pkName = h1 && h1.getAttribute("data-park");
    if (lead && pkName && RF.parkClose) fetch(ROOT + "data/knps-close.json").then(function (r) { return r.json(); }).then(function (d) {
        var pc = RF.parkClose(d, pkName, Date.now(), EN);
        if (!pc) return;
        var p = document.createElement("p"), a = document.createElement("a"), after = document.querySelector(".fire") || lead;
        p.className = "fire close";
        p.textContent = pc.text;
        a.href = pc.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = pc.link;
        p.appendChild(a);
        after.parentNode.insertBefore(p, after.nextSibling);
    }).catch(function () { /* 안내 없이 */ });
    // 🌄 일출 산행 - 코스마다 "내일 일출(6:39) 보려면 들머리 4:20 출발"(표준 소요 시간, 15분 여유). 정상 좌표로 일출
    var wxs = document.getElementById("wx");
    if (wxs && csList) {
        var rise = RF.sunrise(Date.now() + 86400000, +wxs.getAttribute("data-lat"), +wxs.getAttribute("data-lon"));
        var hhmm = function (ms) { var d = new Date(ms + 9 * 3600000); return d.getUTCHours() + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
        if (rise) Array.prototype.forEach.call(csList.children, function (li) {
            var span = li.querySelector("span");
            if (!span) return;
            // 국립공원 공식 시간(data-min)이 있으면 그것, 없으면 공단 기준 어림(2026-11-04 홍TV님)
            var up = li.getAttribute("data-min") ? +li.getAttribute("data-min") * 60000 : RF.standardMs("hike", +li.getAttribute("data-dist") || 0, +li.getAttribute("data-asc") || 0, +li.getAttribute("data-desc") || 0);
            var s = document.createElement("small"), r = hhmm(rise), st = hhmm(RF.sunriseStart(rise, up));
            s.className = "sunrise";
            s.textContent = EN ? "🌄 For tomorrow's sunrise (" + r + ") at the top, start by " + st : "🌄 내일 일출(" + r + ") 보려면 들머리 " + st + " 출발";
            span.parentNode.insertBefore(s, span.nextSibling);
        });
    }
    // ☀️ 이번 주말 날씨 좋은 곳(코스 모음 /m/ · /en/m/ - 2026-10-15 · 10-17 홍TV님): 권역마다 토 · 일 낮 날씨, 좋은 권역의 100대 명산. 영어 산 이름 · 주소는 #peakList 에서(한글 id → 영어)
    var wk = document.getElementById("weekend");
    if (wk) fetch(ROOT + "api/weekend").then(function (r) { return r.json(); }).then(function (w) {
        if (w.unavailable || !(w.regions || []).length) return;
        var en = {};
        if (EN) Array.prototype.forEach.call(document.querySelectorAll("#peakList a"), function (a) {
            var sm = a.querySelector("small");
            if (sm) en[sm.textContent] = { href: a.getAttribute("href"), name: a.firstChild && a.firstChild.nodeType === 3 ? a.firstChild.nodeValue.trim() : a.textContent };
        });
        var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], regions = function (n) { return n + (n === 1 ? " region" : " regions"); };
        // 접고 펴는 칸(2026-10-15 홍TV님) - 코스 모음의 등산 · 걷기 · 자전거 칸과 같은 모양, 처음엔 접힘. 접힌 줄에 날마다 좋은 권역 수
        var today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        var goodOf = function (d) { return w.regions.filter(function (r) { return r.days[d] && r.days[d].good; }); };
        var det = document.createElement("details"), sum = document.createElement("summary"), ft = document.createElement("span"), fs = document.createElement("span"), fa = document.createElement("span"), body = document.createElement("div");
        det.className = "fold kind";
        ft.className = "ft"; ft.textContent = L("☀️ 이번 주말 날씨 좋은 곳", "☀️ Good weather this weekend");
        fs.className = "fs";
        fs.textContent = w.dates.map(function (d) {
            var wd = new Date(d + "T00:00:00Z").getUTCDay(), n = goodOf(d).length;
            return EN ? DAYS[wd] + " " + regions(n) : "일월화수목금토".charAt(wd) + " " + n + "권역";
        }).join(" · ");
        fa.className = "fa"; fa.textContent = "▾";
        sum.appendChild(ft); sum.appendChild(fs); sum.appendChild(fa);
        body.className = "fb";
        det.appendChild(sum);
        det.appendChild(body);
        w.dates.forEach(function (d) {
            var good = goodOf(d), p = document.createElement("p"), b = document.createElement("b");
            b.textContent = EN ? window.RFMountain.dayLabelEn(d, today) : RF.dayLabel(d, today).replace(/^(오늘|내일|모레|글피) /, "$1 · ");
            p.className = "wday";
            p.appendChild(b);
            p.appendChild(document.createTextNode(EN ? (good.length ? " - clear or partly cloudy, low chance of rain: " + regions(good.length) : " - no region with good weather (rain or overcast)")
                : good.length ? " 맑거나 구름 조금 · 비 걱정 적은 곳 " + good.length + "권역" : " 날씨 좋은 권역이 없습니다 - 비 · 흐림 예보"));
            body.appendChild(p);
            good.forEach(function (r) {
                var row = document.createElement("div"), nm = document.createElement("div"), ul = document.createElement("ul");
                row.className = "wreg";
                nm.textContent = EN ? RF.regionEn(r.name) + " · " + RF.weekendWordEn(r.days[d].word) + " · rain " + r.days[d].pop + "%" : r.name + " · " + r.days[d].word + " · 비 " + r.days[d].pop + "%";
                ul.className = "ms";
                r.peaks.slice(0, 8).forEach(function (id) {
                    var li = document.createElement("li"), a = document.createElement("a"), e = en[id];
                    a.href = !EN ? encodeURIComponent(id) : e ? e.href : "../../m/" + encodeURIComponent(id);
                    a.textContent = !EN ? id : e ? e.name : RF.enName(id);
                    li.appendChild(a);
                    ul.appendChild(li);
                });
                if (r.peaks.length > 8) { var more = document.createElement("li"); more.className = "dim"; more.textContent = L("외 " + (r.peaks.length - 8) + "곳", "+" + (r.peaks.length - 8) + " more"); ul.appendChild(more); }
                row.appendChild(nm);
                row.appendChild(ul);
                body.appendChild(row);
            });
        });
        var note = document.createElement("p");
        note.className = "dim";
        note.textContent = L("기상청 단기 · 중기예보의 권역 날씨(낮 06 ~ 18시)입니다. 산 위 날씨는 다를 수 있으니 산 페이지의 날짜별 예보를 함께 보세요.",
            "Regional daytime forecast (6 am - 6 pm) from the Korea Meteorological Administration. Weather on the summit can differ - check each mountain's daily forecast too.");
        body.appendChild(note);
        wk.appendChild(det);
        wk.hidden = false;
    }).catch(function () { /* 날씨 없이 */ });
})();
