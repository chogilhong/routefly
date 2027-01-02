/*
 * 영어 산 페이지(/en/m/seoraksan - MountainEn, 2026-10-15 홍TV님) - 날씨(api/weather) · 미세먼지(api/air) · 일출 · 일몰(course-kit.js), 내 근처 산.
 * 한국어 화면(js/mountain.js)과 같은 자료를 영어로. 이 페이지는 /en/m/ 아래라 앱 뿌리는 두 단계 위(../../).
 */
(function () {
    // 🧗 가장 가파른 코스 표시 · ⛑️ 안전 칸 · 🕒 지금 칸 새 글은 js/mountain-both.js(한 · 영 한 벌, 2027-01-02 마4)
    // 코스 모음 첫 화면 검색칸(2026-11-07 전체 점검 2단계): 목록에 있는 산 이름이면 그 산 페이지로, 아니면 따라가기 검색(form 그대로 - 스크립트가 없어도 감)
    var mSearch = document.querySelector("form.mSearch"), FIND_WAIT_MS = 3000;
    if (mSearch && window.RF && window.RF.peakHref) mSearch.addEventListener("submit", function (e) {
        var items = [].map.call(document.querySelectorAll("ul.ms a"), function (a) {
            var sm = a.querySelector("small");
            return { names: [a.textContent, a.firstChild && a.firstChild.nodeValue, sm && sm.textContent], href: a.href };
        });
        var to = window.RF.peakHref(mSearch.elements.q.value, items);
        if (to) { e.preventDefault(); location.href = to; return; }
        // 산이 아니면 낚시 포인트 · 자리 이름인지 서버에 물음(2026-11-15 홍TV님 "찾기에도 찾아질 수 있도록") - 맞으면 tidefly 찾기로, 아니면(못 물어도) 따라가기 검색 그대로.
        // mountain.js · mountain-en.js 같은 셈(둘 다 고침)
        e.preventDefault();
        var base = mSearch.action.replace(/hike\.html.*$/, ""), q = mSearch.elements.q.value;
        var go = function () { mSearch.submit(); };
        if (!window.fetch || (window.RF.mountainQuery && window.RF.mountainQuery(q))) return go();   // 산 · 코스 찾기가 분명하면 묻지 않음(점검 16차 K6)
        // 3초 넘게 답이 없으면(산속 통신) 기다리지 않고 코스 찾기로(점검 10차 G3 - 전에는 응답이 멈추면 검색이 안 됐음)
        var done = false, once = function (f) { return function (x) { if (!done) { done = true; f(x); } }; };
        var ctl = window.AbortController ? new AbortController() : null;
        setTimeout(once(function () { if (ctl) ctl.abort(); go(); }), FIND_WAIT_MS);
        fetch(base + "api/tidefly?find=" + encodeURIComponent(q), ctl ? { signal: ctl.signal } : {}).then(function (r) { return r.ok ? r.json() : null; }).then(once(function (d) {
            if (d && d.hit) location.href = base + "tidefly.html?lang=en&q=" + encodeURIComponent(d.q); else go();
        })).catch(once(go));
    });
    var RF = window.RF;
    if (!RF) return;
    // 산불조심기간 안내는 서버가 html 에 넣음(MountainServlet.withFire, 2026-11-02 홍TV님 점검) - 받아 둔 옛 화면(신호 없을 때 보기)이 기간이 지났으면 뺌
    var fireP = document.querySelector(".fire");
    if (fireP && RF.fireNote && !RF.fireNote(Date.now())) fireP.parentNode.removeChild(fireP);
    // 아래 셋은 한국어 산 페이지(mountain.js)와 같은 일 - 영어 쪽에만 빠져 있었음(점검 15차 C6). 둘 다 고침
    // 3D · 따라가기로 갈 때 적어 둠 - 그 화면의 ‹ Back 이 새로 고친 뒤에도 history.back() 으로 이 화면으로(app.js · hike.js 가 rf-fly-back 을 봄)
    document.addEventListener("click", function (e) {
        var a = e.target.closest && e.target.closest(".go a");
        if (a && !a.classList.contains("way")) try { sessionStorage.setItem("rf-fly-back", "1"); } catch (err) { /* 그때는 새로 엶 */ }
    });
    // Easy trail filter - 코스가 넷 이상이면 "All · Within 2 h · Within 4 h"(RF.EASY 의 key, 글만 영어)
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
            b.textContent = EASY_EN[e.key] || e.label;
            b.setAttribute("data-k", e.key);
            b.addEventListener("click", function () { applyEasy(e.key); });
            chips.appendChild(b);
        });
        none.className = "dim";
        none.textContent = "No trail fits in this time. Tap \"All\".";
        csList.parentNode.insertBefore(chips, csList);
        csList.parentNode.insertBefore(none, csList.nextSibling);
        applyEasy("");
    }
    // 국립공원 산이면 그 계절 산불예방 통제 안내 + 공단 통제정보 링크(data/knps-close.json, 안전). 공원 산만 서버가 제목에 data-park(한글 이름)를 넣음 - 한국어 mountain.js 와 같게(16차 K5)
    var lead = document.querySelector(".lead"), h1 = document.querySelector("h1[data-park]"), pkName = h1 && h1.getAttribute("data-park");
    if (lead && pkName && RF.parkClose) fetch("../../data/knps-close.json").then(function (r) { return r.json(); }).then(function (d) {
        var pc = RF.parkClose(d, pkName, Date.now(), true);
        if (!pc) return;
        var p = document.createElement("p"), a = document.createElement("a"), after = document.querySelector(".fire") || lead;
        p.className = "fire close";
        p.textContent = pc.text;
        a.href = pc.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = pc.link;
        p.appendChild(a);
        after.parentNode.insertBefore(p, after.nextSibling);
    }).catch(function () { /* 안내 없이 */ });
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
    var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    function clock(ms) { var d = new Date(ms + 9 * 3600000); return d.getUTCHours() + ":" + String(d.getUTCMinutes()).padStart(2, "0"); }
    var dayLabel = function (d, t) { return window.RFMountain.dayLabelEn(d, t); };   // 날짜 이름표 "Tomorrow Sat 1/3" - js/mountain-both.js 와 한 벌

    // ☀️ Good weather this weekend(/en/m/ - 한국어 코스 모음과 같은 api/weekend, 2026-10-17 홍TV님). 산 이름 · 주소는 #peakList 에서(한글 id → 영어)
    var wk = document.getElementById("weekend");
    if (wk) fetch("../../api/weekend").then(function (r) { return r.json(); }).then(function (w) {
        if (w.unavailable || !(w.regions || []).length) return;
        var en = {};
        Array.prototype.forEach.call(document.querySelectorAll("#peakList a"), function (a) {
            var sm = a.querySelector("small");
            if (sm) en[sm.textContent] = { href: a.getAttribute("href"), name: a.firstChild && a.firstChild.nodeType === 3 ? a.firstChild.nodeValue.trim() : a.textContent };
        });
        var today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        var goodOf = function (d) { return w.regions.filter(function (r) { return r.days[d] && r.days[d].good; }); };
        var det = document.createElement("details"), sum = document.createElement("summary"), ft = document.createElement("span"), fs = document.createElement("span"), fa = document.createElement("span"), body = document.createElement("div");
        det.className = "fold kind";
        ft.className = "ft"; ft.textContent = "☀️ Good weather this weekend";
        fs.className = "fs";
        fs.textContent = w.dates.map(function (d) { var n = goodOf(d).length; return DAYS[new Date(d + "T00:00:00Z").getUTCDay()] + " " + n + (n === 1 ? " region" : " regions"); }).join(" · ");
        fa.className = "fa"; fa.textContent = "▾";
        sum.appendChild(ft); sum.appendChild(fs); sum.appendChild(fa);
        body.className = "fb";
        det.appendChild(sum);
        det.appendChild(body);
        w.dates.forEach(function (d) {
            var good = goodOf(d), p = document.createElement("p"), b = document.createElement("b");
            b.textContent = dayLabel(d, today);
            p.className = "wday";
            p.appendChild(b);
            p.appendChild(document.createTextNode(good.length ? " - clear or partly cloudy, low chance of rain: " + good.length + (good.length === 1 ? " region" : " regions") : " - no region with good weather (rain or overcast)"));
            body.appendChild(p);
            good.forEach(function (r) {
                var row = document.createElement("div"), nm = document.createElement("div"), ul = document.createElement("ul");
                row.className = "wreg";
                nm.textContent = RF.regionEn(r.name) + " · " + RF.weekendWordEn(r.days[d].word) + " · rain " + r.days[d].pop + "%";
                ul.className = "ms";
                r.peaks.slice(0, 8).forEach(function (id) {
                    var li = document.createElement("li"), a = document.createElement("a"), e = en[id];
                    a.href = e ? e.href : "../../m/" + encodeURIComponent(id);
                    a.textContent = e ? e.name : RF.enName(id);
                    li.appendChild(a);
                    ul.appendChild(li);
                });
                if (r.peaks.length > 8) { var more = document.createElement("li"); more.className = "dim"; more.textContent = "+" + (r.peaks.length - 8) + " more"; ul.appendChild(more); }
                row.appendChild(nm);
                row.appendChild(ul);
                body.appendChild(row);
            });
        });
        var note = document.createElement("p");
        note.className = "dim";
        note.textContent = "Regional daytime forecast (6 am - 6 pm) from the Korea Meteorological Administration. Weather on the summit can differ - check each mountain's daily forecast too.";
        body.appendChild(note);
        wk.appendChild(det);
        wk.hidden = false;
    }).catch(function () { /* 날씨 없이 */ });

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

    // 🌄 sunrise start - 코스마다 내일 일출을 정상에서 보려면 들머리 출발 시각
    var box = document.getElementById("wx"), out = document.getElementById("wxBody"), cs = document.querySelector(".cs");
    if (!box || !out) return;
    var lat = +box.getAttribute("data-lat"), lon = +box.getAttribute("data-lon");
    var rise = RF.sunrise(Date.now() + 86400000, lat, lon);
    if (cs && rise) Array.prototype.forEach.call(cs.children, function (li) {
        var span = li.querySelector("span");
        if (!span) return;
        var s = document.createElement("small");
        s.className = "sunrise";
        s.textContent = "🌄 For tomorrow's sunrise (" + clock(rise) + ") at the top, start by " + clock(RF.sunriseStart(rise, li.getAttribute("data-min") ? +li.getAttribute("data-min") * 60000   // park service time if any(2026-11-04)
            : RF.standardMs("hike", +li.getAttribute("data-dist") || 0, +li.getAttribute("data-asc") || 0, +li.getAttribute("data-desc") || 0)));
        span.parentNode.insertBefore(s, span.nextSibling);
    });
    // 🌤 날씨 칸(날짜 고르기 · 시간마다 표 · 중기예보 · 미세먼지)은 js/mountain-both.js(한 · 영 한 벌, 2027-01-02 마4 2단계)
})();
