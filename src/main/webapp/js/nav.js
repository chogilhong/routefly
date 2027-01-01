/*
 * routefly 공통 메뉴(2026-12-06 홍TV님 "1, A 로 해서 작업해 줘" · "디자인 신경써서" - 시안 https://claude.ai/artifact/LDLLpvqkLZ8cLT4LGPrt2n 1번 반응형 + A안).
 * 폰 폭(767px 까지)은 아래 탭 5칸, 넓은 화면은 위쪽 메뉴 줄 - 같은 메뉴 · 같은 코드(이 파일 하나, 모양만 css/nav.css 의 미디어 쿼리).
 * 탭: 코스 찾기(m/) · 따라가기(hike.html) · 내 기록(hike.html#rec) · 산악회(party.html) · 더보기(묶음 5개 - 지도 · 코스 / 함께 / 바다 · 하늘 / 생활 / 안내).
 * 2026-12-06 홍TV님 "100대 명산 빼고 더보기 바로 왼쪽에 산악회 넣어줘" - 100대 명산은 더보기 지도 · 코스 첫 줄로, 산 페이지는 코스 찾기를 밝힘.
 * 통계(2026-11-26 ~ 12-06 사람 확인): 코스 페이지 509 · 산 페이지 약 65 · 따라가기 59 · 3D 17 · 탐방 안내도 10 … 산악회 2 · 도장 1 · 출조 · 드론 0.
 * 따라가기(hike.html)는 코스 목록(html.picking)일 때만 보이고, 코스를 연 지도 · 산행 중 · 산악회 방 줄(html.partyOn)일 때는 숨김(안전 - 장갑 낀 손으로 잘못 누르지 않게).
 * 운영자 기기(rf-own-hint - /stats 를 연 기기)만 더보기에 운영자 묶음(GPX 편집 · 통계 · 목소리 만들기). 서버도 따로 막음(StudioFilter · /stats 열쇠).
 * 붙이는 곳: 서버 화면(코스 모음 · 산 페이지 · 코스 페이지 · 영어 산 페이지 - MountainServlet.foot · MountainEn), hike · series · tools · anbu · games · feedback.
 * 출조 · 드론도(2026-12-06 홍TV님 "출조 · 드론 에도 넣어줘" - 아래 알림 줄은 탭 위로).
 * 2026-12-06 홍TV님 "하단 메뉴는 두 번째 화면(따라가기 지도)은 제외하고 모든 화면에 다 넣어줘" - 산악회 · 회사 사무실 · 인솔자 사용법 · 안내 · 약관 화면과
 * 지도 화면(3D index · 안내도 park · 노선 route · GPX 편집 studio · 기록 보기 trip · 공개 기록 record)에도. 지도 화면은 html.rfNavMap - body 를 메뉴만큼 줄인 고정 칸으로
 * (css/nav.css, 지도 위 단추가 메뉴 밑에 깔리지 않게), 메뉴는 body 밖(html)에 둠. 따라가기 지도 · 산행 중 · 3D 영상 찍기(html.video)는 메뉴 없음.
 */
(function () {
    "use strict";

    /** 순수 함수 - 이 화면에서 밝힐 탭 열쇠(find · hike · rec · party) 또는 ""(없음). path - location.pathname, hash · search 그대로. */
    function activeTab(path, hash, search) {
        path = String(path || ""); hash = String(hash || "");
        if (/\/hike\.html$/.test(path)) return /^#rec\b/.test(hash) ? "rec" : "hike";
        if (/\/trip\.html$/.test(path)) return /[?&]rec=/.test(String(search || "")) ? "rec" : "";   // 내 기록에서 연 기록만(?rec=) - 더보기 📂 GPX 열기 · 코스 기록 보기(?c=)는 밝히지 않음(2026-12-06 홍TV님)
        if (/\/series\.html$/.test(path)) return "rec";   // 🏅 도장 · 완주 화면도 내 기록(2026-12-06 홍TV님 "도장 화면에 있을 때 내 기록 탭 밝혀줘")
        if (/\/party(-office|-guide|-guide-en)?\.html$/.test(path)) return "party";
        if (/\/(en\/)?m\/([^/]+)?$/.test(path) || /\/c\/[^/]+$/.test(path)) return "find";   // 코스 모음 · 산 페이지 · 코스 페이지
        return "";
    }

    /** 순수 함수 - 탭 5칸 [열쇠, 한국어, 영어, 주소(앱 뿌리에서), 아이콘 path]. en - 영어 화면이면 영어 산 모음으로. */
    function tabs(en) {
        var m = en ? "en/m/" : "m/", q = en ? "?lang=en" : "";
        return [
            ["find", "코스 찾기", "Find", m, "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.6-4.6"],
            ["hike", "따라가기", "Follow", "hike.html" + q, "M12 21s-6.5-5.6-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21zM12 8.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6z"],
            ["rec", "내 기록", "Records", "hike.html" + q + "#rec", "M6 3.5h9l3.5 3.5v13.5H6zM9.5 11h6M9.5 15h6"],
            ["party", "산악회", "Group", "party.html" + q, "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19.5c0-3.3 2.5-5.5 5.5-5.5s5.5 2.2 5.5 5.5M15.5 5.2a3 3 0 0 1 0 5.6M17 14.2c2.2.6 3.5 2.6 3.5 5.3"],
            ["more", "더보기", "More", "", "M4.5 6.5h15M4.5 12h15M4.5 17.5h15"]
        ];
    }

    /** 순수 함수 - 더보기 묶음 [묶음 이름, 영어, [[글, 영어, 주소], …]]. owner - 운영자 기기면 운영자 묶음을 더함. */
    function moreGroups(en, owner, pc) {
        var q = en ? "?lang=en" : "";
        var g = [
            ["기록", "Records", [["📂 GPX 열기 · 기록 보기", "📂 Open a GPX", "trip.html" + q]]],   // ⛰ 100대 명산 · 🏞 탐방 안내도 · 🏅 도장은 2026-12-06 홍TV님 "빼줘" - 코스 찾기 · 따라가기 · 내 기록에 있음
            ["함께", "Together", [["🏢 회사 사무실", "🏢 Club office", "party-office.html" + q]]],   // 📘 인솔자 사용법은 산악회 방 화면에 있어 뺌(2026-12-06 홍TV님 "빼줘"),
            ["바다 · 하늘", "Sea · sky", [["🎣 출조(물때 · 바람 · 파고)", "🎣 Tides · fishing", "tidefly.html" + q], ["🛸 드론 비행 정보", "🛸 Drone airspace", "dronefly.html" + q]]],
            ["생활", "Everyday", [["🧰 별거별거", "🧰 Handy tools", "tools.html" + q], ["☀️ 오늘의 안부", "☀️ Daily check-in", "anbu.html" + q], ["🎲 심심풀이 게임", "🎲 Games", "games.html" + q]]],
            ["안내", "About", [["📢 소식", "📢 News", en ? "en/news/" : "news/"], ["📮 의견 보내기", "📮 Feedback", "feedback.html" + q], ["ℹ️ 안전 · 출처 안내", "ℹ️ Safety · sources", en ? "about-en.html" : "about.html"],
                ["이용약관", "Terms", en ? "terms-en.html" : "terms.html"], ["개인정보처리방침", "Privacy", en ? "privacy-en.html" : "privacy.html"], ["위치정보 약관", "Location terms", en ? "lbs-terms-en.html" : "lbs-terms.html"]]]
        ];
        // 통계 · 목소리는 ?login=1 로 - 보기 쿠키가 없으면(앱 웹뷰 · 30일 지남) 404 대신 열쇠 칸(StatsServlet, 2026-12-06 홍TV님)
        if (owner) g.push(["운영자", "Operator", [["📐 GPX 편집", "📐 GPX editor", "studio.html"], ["📊 통계", "📊 Stats", "stats?login=1"]].concat(pc ? [["🎙 목소리 만들기", "🎙 Voice", "stats?login=1&to=voice"]] : [])]);   // 목소리 만들기는 PC 에서만(앱 · 폰 폭은 뺌 - 2026-12-06 홍TV님 "pc에서만 사용할거야. 빼줘")
        return g;
    }

    /**
     * 순수 함수 - 위 줄 "‹" 가 갈 곳(전 화면이 우리 화면이 아닐 때 - 새로 열었거나 검색에서 옴). 산 페이지 → 코스 모음, 코스 페이지 → 코스 모음, 출조 포인트 → 출조. 그 밖은 null(단추 없음).
     * 전 화면이 우리 화면이면 뒤로 가기(그 화면 그대로 - 펼친 칸 · 스크롤, 2026-12-07 홍TV님 "두번째 화면에서도 전 화면으로 갈 수 있게 해줘. 전 화면 상태 그대로").
     */
    function backHref(path) {
        path = String(path || "");
        if (/\/(en\/)?m\/[^/]+$/.test(path)) return "./";
        if (/\/c\/[^/]+$/.test(path)) return "../m/";
        if (/\/tide\/[^/]+$/.test(path)) return "../tidefly.html";
        if (/\/(en\/)?news\/$/.test(path)) return "../m/";   // 📢 소식 → 코스 모음(영어는 /en/m/, 2027-01-01 홍TV님 "뒤로 가거나 닫거나 해서 전 화면으로")
        return null;
    }

    /** 순수 함수 - 지도 화면(메뉴만큼 줄인 고정 칸)인가. */
    function mapPage(path) { return /\/(index|park|route|studio|trip|record)\.html$/.test(String(path || "")); }

    /** 순수 함수 - 글자 크기 단추 글(course-kit textLabel 과 같음): 가 · 가+ · 가++ (영어 A). */
    function textLabel(v, en) { var a = en ? "A" : "가"; return v >= 1.4 ? a + "++" : v >= 1.2 ? a + "+" : a; }

    /**
     * 순수 함수 - 위 줄 EN / 한 단추가 갈 주소. spec 가 "query" 면 이 주소의 ?lang= 만 바꾸고(# 는 그대로), 아니면 spec 가 짝 문서 주소.
     * path · search · hash - location 그대로, en - 지금 영어 화면인가.
     */
    function langHref(spec, path, search, hash, en) {
        if (spec !== "query") return spec;
        var q = String(search || "").replace(/^\?/, "").split("&").filter(function (x) { return x && !/^lang=/.test(x); });
        q.push("lang=" + (en ? "ko" : "en"));
        return path + "?" + q.join("&") + (hash || "");
    }

    var RFNav = { activeTab: activeTab, tabs: tabs, moreGroups: moreGroups, mapPage: mapPage, textLabel: textLabel, langHref: langHref, backHref: backHref };
    if (typeof module !== "undefined" && module.exports) { module.exports = RFNav; return; }   // node 테스트(nav.test.js)
    window.RFNav = RFNav;
    if (window.top !== window) return;   // 다른 화면 안(내 기록의 🏅 도장 · 완주 칸 iframe)에서는 메뉴를 만들지 않음(2026-12-06)

    var me = document.currentScript, src = me ? me.src : "";
    var root = src.replace(/js\/nav\.js(\?.*)?$/, "");   // 앱 뿌리(…/routefly/) - 화면 깊이(m/ · en/m/ · c/)와 상관없이
    if (!root || root === src) return;
    var html = document.documentElement, isEn = function () { return /^en/i.test(html.lang || "") || /[?&]lang=en(&|$)/.test(location.search); }, en = isEn();
    var owner = false;
    try { owner = localStorage.getItem("rf-own-hint") === "1"; } catch (e) { /* 저장소를 못 쓰면 운영자 묶음만 안 보임 */ }
    var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]; }); };   // 작은따옴표까지 - party · series · 사무실 · 드론과 같은 다섯 글자(점검 17차 C1)
    var svg = function (d) { return '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d="' + d + '"/></svg>'; };
    var onHike = /\/hike\.html$/.test(location.pathname), onMap = mapPage(location.pathname);

    // 위 줄(.rfBar)이 있는 화면은 머리에 css/nav.css 를 미리 둠(줄 모양이 늦게 붙지 않게) - 있으면 그것을 씀(서버 화면은 ?v= 판이 붙어 href*= 로 찾음)
    var css = document.querySelector('link[rel="stylesheet"][href*="css/nav.css"]'), cssReady = !!(css && css.sheet);
    if (!css) {
        css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = root + "css/nav.css";
        document.head.appendChild(css);
    }
    css.addEventListener("load", function () { cssReady = true; });

    function build() {
        var now = activeTab(location.pathname, location.hash, location.search);
        var nav = document.createElement("nav");
        nav.className = "rfNav";
        nav.setAttribute("aria-label", en ? "Menu" : "메뉴");
        var h = '<a class="rfNavLogo" href="' + esc(root + (en ? "en/m/" : "m/")) + '" aria-label="routefly"><img src="' + esc(root + "img/logo-dark.svg") + '" alt="routefly" width="112" height="35"></a><div class="rfNavTabs">';
        tabs(en).forEach(function (t) {
            var label = en ? t[2] : t[1], on = t[0] === now;
            if (t[0] === "more") h += '<button type="button" class="rfNavTab" data-k="more" aria-haspopup="dialog" aria-expanded="false">' + svg(t[4]) + "<span>" + esc(label) + "</span></button>";
            else h += '<a class="rfNavTab' + (on ? " on" : "") + '" data-k="' + t[0] + '" href="' + esc(root + t[3]) + '"' + (on ? ' aria-current="page"' : "") + ">" + svg(t[4]) + "<span>" + esc(label) + "</span></a>";
        });
        h += "</div>";
        nav.innerHTML = h;
        var sheet = document.createElement("div");
        sheet.className = "rfNavMore";
        sheet.hidden = true;
        sheet.setAttribute("role", "dialog");
        sheet.setAttribute("aria-modal", "true");
        sheet.setAttribute("aria-label", en ? "More" : "더보기");
        var s = '<div class="rfNavBack"></div><div class="rfNavPanel"><div class="rfNavGrab" aria-hidden="true"></div><div class="rfNavHead"><b>' + (en ? "More" : "더보기") + '</b><button type="button" class="rfNavClose" aria-label="' + (en ? "Close" : "닫기") + '">✕</button></div>';
        var pc = !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()) && !!(window.matchMedia && window.matchMedia("(min-width:768px)").matches);
        moreGroups(en, owner, pc).forEach(function (g) {
            s += '<section><h3>' + esc(en ? g[1] : g[0]) + "</h3><div class=\"rfNavGrid\">";
            g[2].forEach(function (it) { s += '<a href="' + esc(root + it[2]) + '">' + esc(en ? it[1] : it[0]) + "</a>"; });
            s += "</div></section>";
        });
        sheet.innerHTML = s + "</div>";
        if (!cssReady) {   // css/nav.css 가 들어온 뒤에 보임(글자 링크만 잠깐 비치지 않게) - 말을 바꿔 다시 만들 때는 바로
            nav.hidden = true;
            css.addEventListener("load", function () { nav.hidden = false; });
            setTimeout(function () { nav.hidden = false; }, 2500);   // css 를 못 받아도 메뉴는 남김
        }
        if (onMap) { html.appendChild(nav); html.appendChild(sheet); html.classList.add("rfNavMap"); }   // body 가 메뉴만큼 줄인 칸이라 메뉴는 그 밖에
        else { document.body.insertBefore(nav, document.body.firstChild); document.body.appendChild(sheet); }
        html.classList.add("rfNavOn");
        if (onMap) {   // 메뉴 높이(폰 아래 탭 · 넓은 화면 위쪽 줄 - 글자 크기 · 아래 안전 여백에 따라 다름)를 --rfNavH 로 - 지도 칸이 꼭 그만큼만 줄게
            var fit = function () { if (nav.offsetHeight) html.style.setProperty("--rfNavH", nav.offsetHeight + "px"); };
            if (window.ResizeObserver) new ResizeObserver(fit).observe(nav); else window.addEventListener("resize", fit);
            css.addEventListener("load", fit);
            fit();
        }
        if (onHike) html.classList.add("rfNavHike");
        if (/\/(tidefly|dronefly)\.html$/.test(location.pathname)) html.classList.add("rfNavTide");   // 출조 · 드론은 색 이름이 달라(--card · --ink · --line · --link) nav.css 가 이어 줌

        var moreBtn = nav.querySelector('[data-k="more"]'), last = null, hideTimer = 0;
        function open() {
            clearTimeout(hideTimer);   // 닫는 중(180ms)에 다시 열면 그 숨김이 열린 창을 가렸음(점검 18차 W2)
            last = document.activeElement;
            sheet.hidden = false;
            moreBtn.setAttribute("aria-expanded", "true");
            html.classList.add("rfNavMoreOpen");
            requestAnimationFrame(function () { sheet.classList.add("show"); var f = sheet.querySelector(".rfNavClose"); if (f) f.focus(); });
        }
        function close() {
            sheet.classList.remove("show");
            moreBtn.setAttribute("aria-expanded", "false");
            html.classList.remove("rfNavMoreOpen");
            clearTimeout(hideTimer);
            hideTimer = setTimeout(function () { sheet.hidden = true; }, 180);
            if (last && last.focus) last.focus();
        }
        function shut() {   // 곧바로 닫음(애니메이션 없이) - 다른 화면으로 가거나 뒤로 가기로 돌아왔을 때
            clearTimeout(hideTimer);
            sheet.classList.remove("show");
            sheet.hidden = true;
            moreBtn.setAttribute("aria-expanded", "false");
            html.classList.remove("rfNavMoreOpen");
        }
        // 더보기 창의 링크를 누르고 뒤로 가기로 돌아오면(bfcache) 창이 열린 채였음 - 링크를 누를 때 · 되살아날 때 닫음(점검 18차 W1)
        sheet.addEventListener("click", function (e) { var a = e.target && e.target.closest ? e.target.closest("a[href]") : null; if (a) shut(); });
        window.addEventListener("pageshow", function (e) { if (e.persisted) shut(); });
        moreBtn.addEventListener("click", function () { if (sheet.hidden) open(); else close(); });
        sheet.querySelector(".rfNavBack").addEventListener("click", close);
        sheet.querySelector(".rfNavClose").addEventListener("click", close);
        sheet.addEventListener("keydown", function (e) {
            if (e.key === "Escape") { close(); return; }
            if (e.key !== "Tab") return;   // 창 안에서만 돎(점검 19차 W2 - aria-modal 인데 Tab 이 창 밖 지도 · 탭으로 나갔음)
            var f = Array.prototype.filter.call(sheet.querySelectorAll("a[href], button:not([disabled])"), function (x) { return x.offsetParent !== null; });
            if (!f.length) return;
            var i = f.indexOf(document.activeElement);
            if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
            else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
        });
        // 따라가기 화면에서 📒 내 기록 - 같은 화면이라 주소 # 만 바꾸면 hike.js 가 hashchange 로 내 기록 창을 엶(창을 닫으면 #rec 를 지우므로 다시 눌러도 열림)
        // 아래 탭 "코스 찾기" · 로고는 처음 열린 화면처럼(펼친 칸 · 보던 자리 없이 - course-kit foldMemory 가 rf-fold-home 을 보고 지움, 2026-12-07 홍TV님)
        Array.prototype.forEach.call(nav.querySelectorAll('[data-k="find"], .rfNavLogo'), function (a) {
            a.addEventListener("click", function () { try { sessionStorage.setItem("rf-fold-home", "1"); } catch (e) { /* 막힘 - 예전처럼 */ } });
        });
        var rec = nav.querySelector('[data-k="rec"]');
        if (onHike && rec) rec.addEventListener("click", function (e) { e.preventDefault(); location.hash = "rec"; });
        // 따라가기 ↔ 내 기록은 같은 화면이라 # 가 바뀔 때 밝힌 탭도 다시(2026-12-06 홍TV님 화면 - 내 기록을 닫은 목록에 "내 기록" 이 밝게 남았음)
        if (onHike) window.addEventListener("hashchange", function () {
            var k = activeTab(location.pathname, location.hash);
            Array.prototype.forEach.call(nav.querySelectorAll("a.rfNavTab"), function (a) {
                var on = a.getAttribute("data-k") === k;
                a.classList.toggle("on", on);
                if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
            });
        });
    }
    /** :has 가 없는 브라우저 - 아래 창 · 손전등이 떠 있는지 보고 html.rfNavCovered(css/nav.css 와 같은 고르기). */
    var COVER = ".sheet:not(#recSheet), #safety, #light";   // 내 기록은 따로 된 화면 - 탭을 그대로(2026-12-06 홍TV님)
    function covered() {
        return Array.prototype.some.call(document.querySelectorAll(COVER), function (el) { var d = el.style.display; return d === "flex" || d === "block"; });
    }
    /**
     * 화면 위 줄(.rfBar - 산악회 방 · 내 기록 · 따라가기 · 코스 찾기와 같은 줄, 2026-12-06 홍TV님 "디자인을 통일하자")의 단추 채우기.
     * data-rfbar="theme text" 에 적은 것만 ☀ · 가 차례로 붙이고, data-rfbar-lang(짝 문서 주소 또는 "query")가 있으면 EN / 한 을 마지막에.
     * RF(course-kit)가 없는 화면(안내 · 약관 · 의견 · 인솔자 사용법 · 사무실 · 게임)용 - RF 가 있는 화면은 RF.themeButton · textButton 을 그 화면 스크립트가 붙임.
     */
    function fillBars() {
        Array.prototype.forEach.call(document.querySelectorAll("[data-rfbar]"), function (box) {
            var want = " " + box.getAttribute("data-rfbar") + " ", en = isEn(), STEPS = [1, 1.2, 1.4];
            function scale() { try { var v = +localStorage.getItem("rf-text"); return STEPS.indexOf(v) >= 0 ? v : 1; } catch (e) { return 1; } }
            if (want.indexOf(" theme ") >= 0) {
                var t = document.createElement("button");
                t.type = "button";
                t.className = "rfThemeBtn";
                var paint = function () {
                    var light = html.getAttribute("data-theme") === "light", name = light ? (en ? "Dark mode" : "다크 모드로") : (en ? "Light mode" : "밝은 모드로");
                    t.textContent = light ? "🌙" : "☀️";
                    t.title = name;
                    t.setAttribute("aria-label", name);
                    var meta = document.querySelector("meta[name=theme-color]");   // 폰 상태줄 색도(course-kit paintThemeBtns 와 같은 값 - 점검 17차 S2: 밝은 모드여도 상태줄이 어둡게 남았음)
                    if (meta) meta.setAttribute("content", light ? "#eef2f6" : "#11161d");
                };
                t.addEventListener("click", function () {
                    var n = html.getAttribute("data-theme") === "light" ? "dark" : "light";
                    html.setAttribute("data-theme", n);
                    try { localStorage.setItem("rf-theme", n); } catch (e) { /* 이번만 */ }
                    paint();
                });
                paint();
                box.appendChild(t);
            }
            if (want.indexOf(" text ") >= 0) {
                var z = document.createElement("button");
                z.type = "button";
                z.className = "rfTextBtn";
                var apply = function (v) {
                    html.style.setProperty("--rfz", String(v));
                    html.classList.toggle("rfz", v !== 1);
                    z.textContent = textLabel(v, en);
                    z.title = en ? "Text size " + Math.round(v * 100) + "% - each tap 100 → 120 → 140%" : "글자 크기 " + Math.round(v * 100) + "% - 누를 때마다 100 → 120 → 140%";
                    z.setAttribute("aria-label", z.title);
                };
                z.addEventListener("click", function () {
                    var n = STEPS[(STEPS.indexOf(scale()) + 1) % STEPS.length];
                    try { localStorage.setItem("rf-text", String(n)); } catch (e) { /* 이번만 */ }
                    apply(n);
                });
                apply(scale());
                box.appendChild(z);
            }
            // ‹ 전 화면으로(산 · 코스 · 출조 포인트 페이지 - backHref). 우리 화면에서 왔으면 뒤로 가기(그 화면 그대로), 아니면 모음 화면으로
            var back = box.classList.contains("rfBar") ? backHref(location.pathname) : null;
            if (back) {
                var b = document.createElement("a");
                b.className = "rfBarBack";
                b.href = back;
                b.textContent = "‹";
                b.title = en ? "Back" : "뒤로";
                b.setAttribute("aria-label", b.title);
                b.addEventListener("click", function (e) {
                    var ref = "";
                    try { ref = new URL(document.referrer).origin; } catch (err) { /* 없음 */ }
                    if (ref === location.origin && history.length > 1) { e.preventDefault(); history.back(); }
                });
                box.insertBefore(b, box.firstChild);
            }
            var spec = box.getAttribute("data-rfbar-lang");
            if (spec) {
                var l = document.createElement("a");
                l.className = "rfBarLang";
                l.href = langHref(spec, location.pathname, location.search, location.hash, en);
                l.textContent = en ? "한" : "EN";
                l.lang = en ? "ko" : "en";
                l.title = en ? "한국어로 보기" : "View in English";
                l.setAttribute("aria-label", l.title);
                if (spec === "query") l.addEventListener("click", function (e) { e.preventDefault(); location.replace(l.href); });   // 같은 화면 말 바꾸기는 기록을 쌓지 않음(따라가기 · 산악회와 같게)
                box.appendChild(l);
            }
        });
    }
    function start() {
        fillBars();
        build();
        var hasHas = false;
        try { hasHas = !!(window.CSS && CSS.supports && CSS.supports("selector(:has(a))")); } catch (e) { /* 없음 */ }
        if (!hasHas && window.MutationObserver && document.querySelector(COVER))
            new MutationObserver(function () { html.classList.toggle("rfNavCovered", covered()); })
                .observe(document.body, { attributes: true, attributeFilter: ["style"], subtree: true });
        // 화면이 뒤에 말을 바꾸면(드론 화면의 한/EN 단추 등 - 2026-12-06 웹에서 그려 보니 영어 화면에 한국어 탭이 남았음) 메뉴도 그 말로 다시 만듦
        if (window.MutationObserver) new MutationObserver(function () {
            if (isEn() === en) return;
            en = isEn();
            Array.prototype.forEach.call(document.querySelectorAll(".rfNav, .rfNavMore"), function (n) { n.parentNode.removeChild(n); });
            build();
        }).observe(html, { attributes: true, attributeFilter: ["lang"] });
    }
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
