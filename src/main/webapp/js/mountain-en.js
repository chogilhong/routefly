/*
 * 영어 산 페이지(/en/m/seoraksan - MountainEn, 2026-10-15 홍TV님) - 날씨(api/weather) · 미세먼지(api/air) · 일출 · 일몰(course-kit.js), 내 근처 산.
 * 한국어 화면(js/mountain.js)과 같은 자료를 영어로. 이 페이지는 /en/m/ 아래라 앱 뿌리는 두 단계 위(../../).
 */
(function () {
    // 🧗 가파른 산 순위에서 왔으면(?from=steep1 · steep2) "‹ 코스 모음" 이 그 표를 펼친 순위로(2026-10-18 홍TV님: 100대 명산 목록으로 갔음)
    var fromSteep = /[?&]from=(steep[12])(?:&|$)/.exec(location.search), crumbA = document.querySelector(".crumb > a");
    if (fromSteep && crumbA) crumbA.href = "./?open=" + fromSteep[1] + "#steep";
    // 순위의 가장 가파른 코스(?c=코스 id) - 그 코스를 코스 목록 맨 위로 올리고 표시(2026-11-28 홍TV님 "그 코스가 뭔지 알려줘야" - 23개 가운데 어느 것인지 몰랐음).
    // 접힌 코스 칸은 주소의 #trails 로 RF.foldOne 이 폄. mountain.js · mountain-en.js 같은 셈(둘 다 고침)
    var stC = fromSteep && /[?&]c=([^&#]+)/.exec(location.search), stList = document.querySelector(".cs");
    if (stC && stList) {
        var stId = decodeURIComponent(stC[1].replace(/\+/g, " ")), stLi = [].filter.call(stList.children, function (x) { return x.getAttribute("data-id") === stId; })[0];
        if (stLi) {
            stList.insertBefore(stLi, stList.firstChild);
            stLi.classList.add("stHi");
            var stTag = document.createElement("span");
            stTag.className = "stTag";
            stTag.textContent = "🧗 Steepest trail";
            var stB = stLi.querySelector("b");
            if (stB) stB.appendChild(stTag);
        }
    }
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
    var AIR = { "좋음": "Good", "보통": "Moderate", "나쁨": "Unhealthy", "매우나쁨": "Very unhealthy" };
    function clock(ms) { var d = new Date(ms + 9 * 3600000); return d.getUTCHours() + ":" + String(d.getUTCMinutes()).padStart(2, "0"); }
    function dayLabel(d, today) {
        var t = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)), n = Math.round((t - Date.parse(today + "T00:00:00Z")) / 86400000);
        return (["Today ", "Tomorrow "][n] || "") + DAYS[new Date(t).getUTCDay()] + " " + (+d.slice(5, 7)) + "/" + (+d.slice(8, 10));
    }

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
    // ⛑️ 오늘의 산행 안전(api/safety - 2026-10-18 홍TV님) - 정상 자리로. 화면에 보일 때 한 번 받음(검색 로봇 · 위에서 나간 사람은 안 부름)
    (function () {
        var sec = document.getElementById("safe"), ul = document.getElementById("sfList"), er = document.getElementById("sfEr");
        if (!sec || !ul || !window.RF.safetyRender) return;
        var go = function () {
            fetch("../../api/safety?lat=" + lat.toFixed(4) + "&lon=" + lon.toFixed(4) + (box.getAttribute("data-m") ? "&m=" + encodeURIComponent(box.getAttribute("data-m")) : "")).then(function (r) { return r.json(); }).then(function (j) {
                if (!j || j.unavailable && !j.rain) { sec.hidden = true; return; }   // rain row even without the public key (review 10 A12)
                window.RF.safetyRender(ul, er, j, true, 3);
                if (!er.children.length) er.previousElementSibling.hidden = true;
            }).catch(function () { ul.innerHTML = ""; var li = document.createElement("li"); li.textContent = "Could not load safety info right now."; ul.appendChild(li); });
        };
        window.RF.whenSeen(sec, go);
    })();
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
    function sunLine(dayMs) {
        var r = RF.sunrise(dayMs, lat, lon), s = RF.sunset(dayMs, lat, lon);
        return "🌅 Sunrise " + (r ? clock(r) : "-") + " · 🌇 Sunset " + (s ? clock(s) : "-") + " (KST)";
    }
    function show(lines) {
        out.textContent = "";
        lines.forEach(function (t, i) { var p = document.createElement(i ? "div" : "b"); p.textContent = t; out.appendChild(p); });
        out.className = "";
    }
    show([sunLine(Date.now()), "Loading weather…"]);
    // 날짜 줄은 서버가 자리를 미리 둠(2026-11-02 홍TV님 점검: 늦게 끼워 넣어 아래가 밀렸음) - 옛 화면이면 만들어 넣음
    var tabs = out.parentNode.querySelector(".days"), airBox = document.createElement("p"), wx = null, mid = null, air = null, today = null, picked = null;
    if (!tabs) {
        tabs = document.createElement("div");
        tabs.className = "days";
        tabs.setAttribute("role", "group");
        tabs.setAttribute("aria-label", "Pick a day");
        out.parentNode.insertBefore(tabs, out);
    }
    // 오늘은 단추, 나머지 날(단기예보 ~ 10일 뒤 중기예보)은 고르는 칸 - 한국어 화면과 같은 모양
    var todayBtn = document.createElement("button"), pick = document.createElement("select"), hint = document.createElement("option");
    todayBtn.type = "button";
    todayBtn.addEventListener("click", function () { picked = today; draw(); });
    pick.setAttribute("aria-label", "Pick another day");
    hint.value = "";
    hint.textContent = "Other days";
    pick.appendChild(hint);
    pick.addEventListener("change", function () { if (pick.value) { picked = pick.value; draw(); } });
    tabs.appendChild(todayBtn);
    tabs.appendChild(pick);
    airBox.className = "dim";
    box.appendChild(airBox);
    function airText(a) {
        if (!a || a.unavailable || (a.pm10 == null && a.pm25 == null)) return "";
        var p = [];
        if (a.pm10 != null) p.push("PM10 " + (AIR[a.pm10Word] || "") + " (" + a.pm10 + " µg/m³)");
        if (a.pm25 != null) p.push("PM2.5 " + (AIR[a.pm25Word] || "") + " (" + a.pm25 + " µg/m³)");
        return "😷 Air quality now: " + p.join(" · ") + (a.dist_km != null ? " - station " + a.dist_km + " km away" : "") + " · AirKorea";
    }
    function range(n, x) { return [n != null ? "Low " + n + "°C" : "", x != null ? "High " + x + "°C" : ""].filter(Boolean).join(" / "); }
    function draw() {
        if (!wx) return;
        var day = picked || today, mm = wx.days && wx.days[day], lines = [sunLine(Date.parse(day + "T12:00:00+09:00"))];
        var hours = wx.hours.filter(function (h) { return h.t.slice(0, 10) === day; }), md = mid && mid.days && mid.days[day];
        if (!hours.length && md) {   // 단기예보 뒤(4~10일) - 기상청 중기예보, 날씨 말은 영어로(RF.wfEn)
            if (range(md.tmn, md.tmx)) lines.push(range(md.tmn, md.tmx));
            var half = function (n, w, p) { return (n ? n + " " : "") + (RF.wfEn(w) || "-") + (p != null ? " · rain " + p + "%" : ""); };
            if (md.wfAm === md.wfPm && md.popAm === md.popPm) lines.push(half("", md.wfAm, md.popAm));
            else { lines.push(half("Morning", md.wfAm, md.popAm)); lines.push(half("Afternoon", md.wfPm, md.popPm)); }
            lines.push("Korea Meteorological Administration mid-term regional forecast (issued " + mid.tmFc + " KST). Temperatures are for the nearest city - "
                + "much colder and windier on the summit. Hourly forecasts appear as the day gets closer.");
        } else {
            if (mm && range(mm.tmn, mm.tmx)) lines.push(range(mm.tmn, mm.tmx));
        }
        show(lines);
        if (hours.length) {   // hourly table like the KMA site (2026-10-30)
            out.appendChild(RF.wxTable(RF.wxCols(wx.hours, day, true, 24), true));   // 24 hours, across midnight (2026-11-21)
            var src = document.createElement("div");
            src.className = "dim";
            src.textContent = "Korea Meteorological Administration short-term forecast (issued " + wx.base + " KST) for a 5 km grid around the summit. The summit can be colder and windier.";
            out.appendChild(src);
        }
        var a = document.createElement("a");   // 기상청 날씨누리(한국어 사이트)
        a.className = "kma"; a.href = RF.kmaLink(region, lat, lon); a.target = "_blank"; a.rel = "noopener";
        a.textContent = "More on the KMA weather site (Korean) ›";
        out.appendChild(a);
        airBox.textContent = day === today ? airText(air) : "";
        airBox.hidden = !airBox.textContent;
        var on = day === today;
        todayBtn.classList.toggle("on", on);
        todayBtn.setAttribute("aria-pressed", on ? "true" : "false");
        pick.classList.toggle("on", !on);
        pick.value = on ? "" : day;
    }
    function addDay(d) {
        if (d === today) { todayBtn.textContent = dayLabel(d, today); return; }
        if (pick.querySelector('[value="' + d + '"]')) return;
        var o = document.createElement("option");
        o.value = d;
        o.textContent = dayLabel(d, today);
        pick.appendChild(o);
    }
    function addMid() {
        if (!wx || !mid || !mid.days) return;
        var last = pick.options.length > 1 ? pick.options[pick.options.length - 1].value : today;
        Object.keys(mid.days).sort().forEach(function (d) { if (d > last) addDay(d); });
    }
    // 단기 · 중기예보 · 미세먼지를 한 요청으로(api/wx, 2026-10-28 속도 - 예전엔 셋)
    // 날씨 칸이 보일 때 물음(안전 칸과 같게, 점검 15차 D7 - JS 를 돌리는 검색 로봇 · 위에서 나간 손님까지 단기 · 중기 · 대기를 물었음)
    var wxAll = new Promise(function (ok) { window.RF.whenSeen(box, ok); }).then(function () {
        return fetch("../../api/wx?lat=" + lat.toFixed(4) + "&lon=" + lon.toFixed(4)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    });
    wxAll.then(function (x) { return x.mid; }).then(function (m) {
        if (m.unavailable) return;
        mid = m;
        addMid();
    }).catch(function () { /* 4일 뒤부터는 없이 */ });
    wxAll.then(function (x) { if (x.air) { air = x.air; draw(); } }).catch(function () { /* 미세먼지 없이 */ });
    var region = null;   // 행정동 for the KMA link
    wxAll.then(function (x) { region = x.region || null; return x.weather || { unavailable: true }; }).then(function (w) {
        if (w.unavailable || !(w.hours || []).length) { show([sunLine(Date.now()), "Weather is not available right now."]); return; }
        wx = w;
        today = w.hours[0].t.slice(0, 10);
        var days = [];
        w.hours.forEach(function (h) { var d = h.t.slice(0, 10); if (days.indexOf(d) < 0) days.push(d); });
        days.forEach(addDay);
        addMid();
        draw();
    }).catch(function () { show([sunLine(Date.now()), "Weather is not available right now."]); });
})();
// 🕒 지금 칸 - 화면이 보이는 동안 5분마다 새 글(2027-01-01 홍TV님 "권하는대로 하자" - 웹소켓 대신, 창이 숨어 있으면 묻지 않음). 서버 글(NowServlet · NowBlock)을 그대로 바꿔 끼움
(function () {
    var wxSec = document.getElementById("wx"), key = decodeURIComponent(location.pathname.split("/").pop() || "");
    if (!wxSec || !key || !window.fetch) return;
    var EVERY = 5 * 60000, last = Date.now();
    // 🎒 What to bring checks - this device only, today only (js/safe-card.js keepGear)
    function gear() { var g = document.querySelector("#now .scGear"); if (g && window.RFSafeCard) RFSafeCard.keepGear(g, "en-" + key); }
    gear();
    function pull() {
        if (document.hidden || Date.now() - last < EVERY) return;
        last = Date.now();
        fetch("../../api/now?en=1&m=" + encodeURIComponent(key)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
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
