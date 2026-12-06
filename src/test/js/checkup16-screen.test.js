/*
 * 점검 15 · 16차 남은 화면 작업(2026-11-29 홍TV님 "나머지 작업 다 해") - 고친 화면 조각을 node 로 실제로 돌려 봄.
 * Checkup16ScreenTest 가 부름(node 가 없으면 건너뜀). 사용: node src/test/js/checkup16-screen.test.js
 */
"use strict";
var fs = require("fs"), path = require("path"), vm = require("vm"), assert = require("assert");
var web = path.join(__dirname, "../../main/webapp");
function read(f) { return fs.readFileSync(path.join(web, f), "utf8").replace(/\r\n/g, "\n"); }
var n = 0;
function eq(name, a, b) { assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b, name); n++; }
/** js 에서 (ind 칸 들여 쓴) "function 이름(" 로 시작하는 함수 하나. */
function fn(js, name, ind) {
    var sp = ind === undefined ? "    " : ind;
    var m = new RegExp("\\n" + sp + "function " + name + "\\([^)]*\\) \\{[^\\n]*\\}(   //[^\\n]*)?\\n").exec(js)
        || new RegExp("\\n" + sp + "function " + name + "\\([^)]*\\) \\{[\\s\\S]*?\\n" + sp + "\\}\\n").exec(js);
    assert(m, name + " 를 찾지 못함");
    return m[0];
}
var pending = [];
function later(ms) { return new Promise(function (r) { setTimeout(r, ms || 5); }); }

// ---- 15차 C3 · C8: 목소리 만들기(voice.js)
(function () {
    var V = read("js/voice.js");
    // C3 - 다른 산 글을 열면 영어 칸도 그 산 것으로
    var els = {}, store = { "en:가야산": "Gayasan EN", "en:북한산": "Bukhansan EN" };
    function el(id) { return els[id] || (els[id] = { value: "", scrollTop: 5, setSelectionRange: function () { } }); }
    var ctx = { $: el, save: function (k, v) { store[k] = v; }, load: function (k) { return store[k]; },
        stop: function () { }, keepText: function () { }, render: function () { }, gutter: function () { }, info: function () { } };
    vm.runInNewContext(fn(V, "newText", "  ") + fn(V, "setText", "  ") + fn(V, "fileName", "  ") + fn(V, "enKey", "  ") + " this.setText = setText;", ctx);
    el("vcName").value = "가야산"; el("vcEn").value = "Gayasan EN";
    ctx.setText("북한산", "첫 줄", "");
    eq("다른 산을 열면 영어 칸도 그 산 글(15차 C3)", el("vcEn").value, "Bukhansan EN");
    ctx.setText("새 산", "첫 줄", "");
    eq("남긴 영어 글이 없으면 빈 칸", el("vcEn").value, "");

    // C8 - 자리는 길이를 안 뒤에 · play() 실패를 받음
    function run(playFails, from) {
        var made = [], infos = [], btn = { textContent: "" };
        function Audio(src) { var a = this; a.src = src; a.currentTime = 0; a.ls = {}; a.addEventListener = function (k, f) { a.ls[k] = f; }; a.pause = function () { };
            a.play = function () { return playFails ? Promise.reject(new Error("NotAllowedError")) : Promise.resolve(); }; made.push(a); }
        var c = { Audio: Audio, URL: { createObjectURL: function () { return "blob:x"; }, revokeObjectURL: function () { } }, Blob: function () { },
            one: null, audio: null, audioSig: null, audioTimes: null, markLine: function () { }, lineAt: function () { return 0; },
            info: function (t) { infos.push(t); }, PLAY_FAIL: "소리 못 틂",
            $: function (id) { return id === "vcPlay" ? btn : { hidden: false }; } };
        c.stop = function () { c.audio = null; btn.textContent = "🔊 전체 듣기"; };
        vm.runInNewContext("var audio = null, audioSig, audioTimes, one = null;" + fn(V, "playAll", "  ") + fn(V, "playOr", "  ")
            + " this.go = function (f) { playAll('w', 's', [[0, 1]], f); }; this.cur = function () { return audio; };", c);
        c.go(from);
        var a = made[0], before = a.currentTime;
        if (a.ls.loadedmetadata) a.ls.loadedmetadata();
        return later().then(function () { return { before: before, after: a.currentTime, btn: btn.textContent, info: infos[0] || "", live: !!c.cur() }; });
    }
    pending.push(Promise.all([run(false, 12.5), run(true, 0)]).then(function (r) {
        eq("이어 듣기 자리는 metadata 뒤에 넣음(15차 C8)", [r[0].before, r[0].after, r[0].btn], [0, 12.5, "⏹ 멈춤"]);
        eq("play() 가 막히면 멈춤 단추로 남지 않고 알림", [r[1].btn, r[1].info, r[1].live], ["🔊 전체 듣기", "소리 못 틂", false]);
    }));
})();

// ---- 15차 C4: 기록 보기 📂 열기 - 늦게 온 앞 파일이 뒤 파일을 덮지 않음(trip.js)
(function () {
    var TR = read("js/trip.js"), shown = [], waits = [];
    function el() { return { hidden: false }; }
    var ctx = { RF: { gpxRecord: function (t) { return { rec: { name: t }, photos: {} }; } }, RFDialog: {}, T: function (k) { return k; }, EN: false,
        terrainRec: function (r) { return new Promise(function (res) { waits.push(function () { res(r); }); }); },
        show: function (r) { shown.push(r.name); }, $: el, keepOpen: function () { }, flyFile: function () { } };
    vm.runInNewContext("var openSeq = 0;" + fn(TR, "openText") + " this.open = openText;", ctx);
    ctx.open("A.gpx", "A"); ctx.open("B.gpx", "B");
    waits[1](); 
    pending.push(later().then(function () { waits[0](); return later(); }).then(function () {
        eq("앞 파일 지형 높이가 늦게 와도 뒤 파일만 그림(15차 C4)", shown, ["B.gpx"]);
    }));
})();

// ---- 15차 C5 · C9: GPX 편집(studio.js)
(function () {
    var ST = read("js/studio.js");
    // C5 - 저장마다 연 DB 를 닫음
    var closed = 0, put = 0, tx = { objectStore: function () { return { put: function () { put++; }, delete: function () { } }; } };
    var ctx = { workDirty: true, workTimer: 0, clearTimeout: function () { }, tracks: [{ name: "a", track: [[1, 2], [3, 4]] }], sel: 0, Date: Date,
        workDb: function () { return Promise.resolve({ transaction: function () { return tx; }, close: function () { closed++; } }); } };
    vm.runInNewContext(fn(ST, "saveWork") + " this.save = saveWork;", ctx);
    ctx.save();
    pending.push(later().then(function () { tx.oncomplete(); eq("작업 저장 뒤 DB 연결을 닫음(15차 C5)", [put, closed], [1, 1]); }));

    // C9 - 서버가 못 지우면 목록에서 빼지 않음 · 받는 중 두 번 눌러도 한 번만
    var msgs = [], loads = 0;
    var c2 = { msg: function (t) { msgs.push(t); }, loadSubs: function () { loads++; },
        postJson: function (u, b) { return b.id === "bad" ? Promise.reject(new Error("HTTP 500")) : Promise.resolve({ success: true }); } };
    vm.runInNewContext(fn(ST, "subDone") + " this.done = subDone;", c2);
    pending.push(Promise.all([c2.done("bad"), c2.done("ok")]).then(function (r) {
        eq("못 지우면 false · 알림, 지우면 true · 목록 다시(15차 C9)", [r, loads, /지우지 못했습니다/.test(msgs[0])], [[false, true], 1, true]);
    }));
    var fetches = 0, c3 = { tracks: [], subOpening: {}, encodeURIComponent: encodeURIComponent,
        fetch: function () { fetches++; return new Promise(function () { }); } };
    vm.runInNewContext(fn(ST, "openSub") + " this.open = openSub;", c3);
    c3.open({ id: "s1" }, {}); c3.open({ id: "s1" }, {});
    eq("받는 중에 열기를 두 번 눌러도 한 번만 받음(15차 C9)", fetches, 1);
})();

// ---- 작은 DOM 흉내 - 산 페이지 스크립트(mountain.js · mountain-en.js)를 통째로 돌려 봄
function El(tag, attrs) {
    var e = { tagName: tag, children: [], attrs: attrs || {}, hidden: false, textContent: "", className: "", style: {}, listeners: {}, parentNode: null,
        classList: { _s: {}, add: function (k) { this._s[k] = 1; }, remove: function (k) { delete this._s[k]; }, toggle: function (k, on) { if (on) this._s[k] = 1; else delete this._s[k]; }, contains: function (k) { return !!this._s[k]; } } };
    e.getAttribute = function (k) { return k in e.attrs ? String(e.attrs[k]) : null; };
    e.setAttribute = function (k, v) { e.attrs[k] = v; };
    e.appendChild = function (c) { c.parentNode = e; e.children.push(c); return c; };
    e.insertBefore = function (c, ref) { c.parentNode = e; var i = e.children.indexOf(ref); if (i < 0) e.children.push(c); else e.children.splice(i, 0, c); return c; };
    e.removeChild = function (c) { e.children.splice(e.children.indexOf(c), 1); };
    e.addEventListener = function (k, f) { (e.listeners[k] = e.listeners[k] || []).push(f); };
    e.querySelector = function () { return null; };
    e.querySelectorAll = function () { return []; };
    e.closest = function () { return null; };
    Object.defineProperty(e, "firstChild", { get: function () { return e.children[0] || null; } });
    Object.defineProperty(e, "nextSibling", { get: function () { var p = e.parentNode; return p ? p.children[p.children.indexOf(e) + 1] || null : null; } });
    return e;
}
/** 산 페이지 하나를 흉내 내어 돌림. sel - querySelector 답, kit - 진짜 kit-m.js 의 RF, fetches - 부른 주소. */
function fixedDate(now) {
    var D = function () { return arguments.length ? new (Function.prototype.bind.apply(Date, [null].concat([].slice.call(arguments))))() : new Date(now); };
    D.now = function () { return now; }; D.UTC = Date.UTC; D.parse = Date.parse; D.prototype = Date.prototype;
    return D;
}
function mountainPage(file, sel, ids, fetchAnswer, now) {
    var kitCtx = { window: {}, navigator: { userAgent: "x" }, document: { addEventListener: function () { } }, console: console };
    kitCtx.window = kitCtx; vm.runInNewContext(read("js/kit-m.js"), kitCtx);
    var real = kitCtx.RF || kitCtx.window.RF;
    var RF = new Proxy(real, { get: function (t, k) { return k in t ? t[k] : function () { return null; }; } });
    var doc = El("#doc"), body = El("body"), fetches = [], store = {}, timers = [];
    ["boardButtons", "compareButtons", "recentFold", "offlineBox", "foldOne", "foldMemory", "langToggle", "textButton", "themeButton", "staySearch", "supportLine", "esimLine", "socarLine", "tmapLinks", "ownerDevice"]
        .forEach(function (k) { real[k] = k === "textButton" ? function () { return El("button"); } : k === "ownerDevice" ? function () { return Promise.resolve(false); } : function () { return null; }; });
    Object.keys(sel).forEach(function (k) { if (sel[k] && !sel[k].parentNode) body.appendChild(sel[k]); });
    doc.querySelector = function (q) { return sel[q] || null; };
    doc.querySelectorAll = function (q) { return q === ".cs li[data-id]" && sel[".cs"] ? sel[".cs"].children : []; };
    doc.getElementById = function (id) { return (ids || {})[id] || null; };
    doc.createElement = function (t) { return El(t); };
    doc.createTextNode = function (t) { return { textContent: t }; };
    doc.documentElement = El("html");
    var ctx = { document: doc, RF: RF, navigator: { userAgent: "x" }, location: { search: "", pathname: "/en/m/x", href: "" }, console: console,
        sessionStorage: { setItem: function (k, v) { store[k] = v; }, getItem: function (k) { return store[k] || null; } },
        setTimeout: function (f, ms) { timers.push(ms); return 0; }, clearTimeout: function () { }, Date: now ? fixedDate(now) : Date, Promise: Promise, Math: Math, JSON: JSON, encodeURIComponent: encodeURIComponent,
        fetch: function (u) { fetches.push(u); var a = fetchAnswer && fetchAnswer(u); return a ? Promise.resolve({ ok: true, json: function () { return Promise.resolve(a); } }) : new Promise(function () { }); } };
    ctx.window = ctx;
    vm.runInNewContext(read(file), ctx);
    return { doc: doc, fetches: fetches, store: store, body: body };
}
function trailList(n) {
    var ul = El("ul", { "class": "cs" });
    for (var i = 0; i < n; i++) ul.appendChild(El("li", { "data-id": "c" + i, "data-dist": i < 2 ? 3000 : 15000, "data-asc": i < 2 ? 200 : 1200 }));
    return ul;
}

// ---- 15차 C6: 영어 산 페이지에도 통제 안내 · 쉬운 코스 거르기 · rf-fly-back(mountain.js 와 같게)
(function () {
    var knps = JSON.parse(read("data/knps-close.json"));   // 북한산 가을철 11 ~ 12월(2022년 기록)
    var cs = trailList(5), lead = El("p", { "class": "lead" }), h1 = El("h1", { "data-park": "북한산" }), goA = El("a");   // 공원 산만 서버가 data-park(16차 K5, 한국어 페이지와 같게)
    goA.closest = function (q) { return q === ".go a" ? goA : null; };
    var pg = mountainPage("js/mountain-en.js", { ".cs": cs, ".lead": lead, "h1[data-park]": h1 }, null, function (u) { return /knps-close/.test(u) ? knps : null; }, Date.parse("2026-11-15T03:00:00Z"));
    var chips = cs.parentNode.children.filter(function (x) { return x.className === "days easy"; })[0];
    eq("영어 쉬운 코스 거르기 단추(15차 C6)", chips.children.map(function (b) { return b.textContent; }), ["All", "Within 2 h", "Within 4 h"]);
    chips.children[1].listeners.click[0]();
    eq("2시간 이내를 누르면 짧은 코스만", cs.children.map(function (li) { return li.hidden; }), [false, false, true, true, true]);
    pg.doc.listeners.click[0]({ target: goA });
    eq("영어 페이지도 3D · 따라가기로 갈 때 rf-fly-back", pg.store["rf-fly-back"], "1");
    eq("영어 페이지도 통제 자료를 받음", pg.fetches.filter(function (u) { return /knps-close/.test(u); }), ["../../data/knps-close.json"]);
    pending.push(later(10).then(function () {
        var close = lead.parentNode.children.filter(function (x) { return x.className === "fire close"; })[0];
        eq("통제 철(11월 북한산)이면 영어 통제 안내 줄", [close.textContent.slice(0, 31), close.children[0].textContent], ["⚠ Wildfire-season closures: som", "Check today's status (KNPS) ›"]);
    }));
})();

// ---- 15차 C7 · 16차 K15: PC 양옆 쿠팡 카드(ads.js) - 영어 화면 공정위 문구 · 그림 설명 두 번 읽힘
function adsRun(lang, shared) {
    var spot = El("div", { "data-where": "side" }), body = El("body");
    spot.classList.add("adRail"); spot.offsetWidth = 160; body.appendChild(spot);
    var doc = { currentScript: { src: "https://x/routefly/js/ads.js" }, documentElement: { lang: lang }, head: El("head"),
        querySelectorAll: function (q) { return q === ".adSpot[data-where]" ? [spot] : []; }, createElement: function (t) { return El(t); } };
    var ctx = { document: doc, navigator: {}, Math: Math, encodeURIComponent: encodeURIComponent, Array: Array,
        matchMedia: function () { return { matches: true }; },
        fetch: function (u) { var a = /api\/partners/.test(u) ? { featured: [{ name: "등산 스틱", href: "https://link.coupang.com/a/T", img: "https://thumbnail.coupangcdn.com/t.jpg" }] } : {};
            return Promise.resolve({ ok: true, json: function () { return Promise.resolve(a); } }); } };
    ctx.window = ctx;
    var asked = [], f0 = ctx.fetch;
    ctx.fetch = function (u) { asked.push(u.replace(/^.*routefly\//, "")); return f0(u); };
    if (shared) ctx.rfPartnersP = Promise.resolve({ featured: [{ name: "산 페이지가 받은 것", href: "https://link.coupang.com/a/S", img: "https://thumbnail.coupangcdn.com/s.jpg" }] });
    vm.runInNewContext(read("js/ads.js"), ctx);
    return later(10).then(function () {
        var box = spot.children[0], a = box.children[1];
        return { law: box.children[2].textContent, alt: a.children[0].alt, label: a.attrs["aria-label"], cap: a.children[1].textContent, asked: asked };
    });
}
pending.push(adsRun("ko", true).then(function (r) {
    eq("산 · 코스 페이지가 받은 partners 를 같이 씀 - 두 번 안 나감(15차 D8)", [r.asked, r.cap], [["api/ad?where=side"], "산 페이지가 받은 것"]);
}));
pending.push(Promise.all([adsRun("ko"), adsRun("en")]).then(function (r) {
    var KO = "이 안내는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";
    eq("한국어 화면은 공정위 문구 그대로", r[0].law, KO);
    eq("영어 화면은 한국어 문구 뒤에 영어(15차 C7)", r[1].law, KO + " As part of Coupang Partners, routefly receives a commission from this.");
    eq("그림 설명은 비우고 링크 이름에 새 창(16차 K15)", [r[0].alt, r[0].label, r[1].label, r[0].cap], ["", "등산 스틱 (새 창)", "등산 스틱 (opens in a new tab)", "등산 스틱"]);
}));

// ---- 2026-12-02 홍TV님 "모든 화면에서 쿠팡 광고 사진을 빼줘. 왼쪽은 놔 두고 오른쪽만" - 오른쪽 자리는 비우되 지우지 않음(애드센스 자리)
(function () {
    var body = El("body"), left = El("div", { "data-where": "side" }), right = El("div", { "data-where": "side" });
    left.classList.add("adRail"); left.classList.add("left"); right.classList.add("adRail"); right.classList.add("right");
    left.offsetWidth = right.offsetWidth = 160; body.appendChild(left); body.appendChild(right);
    var doc = { currentScript: { src: "https://x/routefly/js/ads.js" }, documentElement: { lang: "ko" }, head: El("head"),
        querySelectorAll: function (q) { return q === ".adSpot[data-where]" ? [left, right] : []; }, createElement: function (t) { return El(t); } };
    var ctx = { document: doc, navigator: {}, Math: Math, encodeURIComponent: encodeURIComponent, Array: Array,
        matchMedia: function () { return { matches: true }; },
        fetch: function (u) { var a = /api\/partners/.test(u) ? { featured: [{ name: "등산 스틱", href: "https://link.coupang.com/a/T", img: "https://thumbnail.coupangcdn.com/t.jpg" }] } : {};
            return Promise.resolve({ ok: true, json: function () { return Promise.resolve(a); } }); } };
    ctx.window = ctx;
    vm.runInNewContext(read("js/ads.js"), ctx);
    pending.push(later(10).then(function () {
        eq("왼쪽만 쿠팡 카드 · 오른쪽은 빈 자리로 남음", [left.children.length, right.children.length, right.parentNode === body], [1, 0, true]);
    }));
})();

// ---- 15차 C10 · D5: 서비스워커 설치 - 깐 화면의 묶음만 · 예전 판에 있던 화면은 다시 · 미리 받기도 no-cache
function swInstall(pages, oldKeys) {
    var got = [], reqs = [], ls = {}, store = { "rf-shell-v435": oldKeys || [] };
    function cache(name) { var keys = store[name] = store[name] || [];
        return { match: function () { return Promise.resolve(null); }, put: function (k) { got.push(String(k)); return Promise.resolve(); },
            keys: function () { return Promise.resolve(keys.map(function (u) { return { url: u }; })); }, delete: function () { return Promise.resolve(); } }; }
    function Request(u, o) { this.url = u; this.cache = o && o.cache; this.headers = o && o.headers; }
    var ctx = { self: { addEventListener: function (k, f) { ls[k] = f; }, location: "https://x/routefly/sw.js", skipWaiting: function () { },
            clients: { matchAll: function () { return Promise.resolve(pages.map(function (u) { return { url: u }; })); } } },
        caches: { open: function (n) { return Promise.resolve(cache(n)); }, keys: function () { return Promise.resolve(Object.keys(store)); } },
        Request: Request, URL: URL, Promise: Promise,
        fetch: function (r) { reqs.push(r); return Promise.resolve({ ok: true, clone: function () { return this; } }); } };
    vm.runInNewContext(read("sw.js"), ctx);
    var wait = null;
    ls.install({ waitUntil: function (p) { wait = p; } });
    return wait.then(function () { return { files: reqs.map(function (r) { return r.url; }), cache: reqs.map(function (r) { return r.cache; }) }; });
}
pending.push(Promise.all([swInstall(["https://x/routefly/anbu.html"]), swInstall(["https://x/routefly/index.html#c=1"]), swInstall(["https://x/routefly/hike.html"]),
    swInstall(["https://x/routefly/anbu.html"], ["https://x/routefly/hike.html", "https://x/routefly/js/hike.js"]), swInstall([])]).then(function (r) {
    var has = function (x, f) { return x.files.indexOf(f) >= 0; };
    eq("안부 화면이 깔면 공통만 - 따라가기 · 3D 파일 안 받음(15차 D5)", [has(r[0], "js/hike.js"), has(r[0], "js/kit-app.js"), has(r[0], "js/rf-theme.js"), r[0].files.length], [false, false, true, 17]);   // + 공통 메뉴 js/nav.js · css/nav.css(2026-12-06)
    eq("3D 화면이 깔면 3D 묶음 · 따라가기 · 산악회는 안 받음", [has(r[1], "js/kit-app.js"), has(r[1], "./"), has(r[1], "js/hike.js"), has(r[1], "js/party.js")], [true, true, false, false]);
    eq("따라가기가 깔면 예전처럼 모두(산속에서 여는 화면)", [r[2].files.length, has(r[2], "js/party.js"), has(r[2], "park.html"), has(r[2], "js/map-early.js")], [60, true, true, true]);   // + js/nav.js · css/nav.css(2026-12-06)
    eq("새 판으로 바뀔 때 예전 rf-shell 에 따라가기가 있었으면 그 묶음도 다시", [has(r[3], "js/hike.js"), has(r[3], "js/kit-hike.js")], [true, true]);
    eq("아는 화면이 없으면 모두(예전 57개 + 머리 스크립트 map-early.js)", r[4].files.length, 60);   // + js/nav.js · css/nav.css(2026-12-06)
    eq("미리 받기도 브라우저 캐시를 거치지 않음(15차 C10)", r[2].cache.every(function (c) { return c === "no-cache"; }), true);
}));

// ---- 16차 J6: 3D 아래 안내 - 늦게 온 날씨가 뒤에 고른 칸을 덮지 않음(app.js openGuide)
(function () {
    var APP = read("js/app.js"), els = {}, waits = [];
    function $(id) { return els[id] || (els[id] = El(id)); }
    $("guideSheet").classList.add("open");
    $("bottom").getBoundingClientRect = function () { return { top: 500 }; };
    function el(tag, cls, text) { var e = El(tag); e.className = cls || ""; if (text != null) e.textContent = text; e.remove = function () { }; return e; }
    var c = { pois: [], spots: [], ele: [100, 300], course: { kind: "hike" } };
    var ctx = { guide: { c: c }, anim: { running: false }, stop: function () { }, $: $, el: el, T: function (k) { return k; }, NM: String, EN: false, window: { innerHeight: 800 }, document: { body: { getBoundingClientRect: function () { return { bottom: 800 }; } } },   // body 끝(공통 메뉴가 있으면 메뉴 위, 2026-12-06)
       
        gRow: function (a) { return el("div", "gRow", a); }, gLink: function (t) { return el("a", "", t); }, encodeURIComponent: encodeURIComponent, Math: Math, String: String,
        RF: { at: function () { return { lat: 37.5, lon: 127, ele: 100 }; }, courseAccess: function () { return null; }, num: String },
        getJson: function (u) { return new Promise(function (res, rej) { waits.push({ u: u, res: res, rej: rej }); }); } };
    vm.runInNewContext("var guideSeq = 0;" + fn(APP, "openGuide") + " this.open = openGuide;", ctx);
    ctx.open("weather", null);
    ctx.open("road", null);
    var road = $("guideBody").children.map(function (x) { return x.textContent; });
    waits[0].res({ weather: { hours: [{ t: "2026-11-29T09:00", tmp: 3 }] } });
    pending.push(later(10).then(function () {
        eq("☁️ 날씨 뒤 🚗 가는 길을 누르면, 늦게 온 날씨가 가는 길 칸을 덮지 않음(16차 J6)", [$("guideTitle").textContent, $("guideBody").children.map(function (x) { return x.textContent; })], ["🚗 가는 길", road]);

    }));
})();

// ---- 16차 J7: 탐방 안내도 대표 코스 칩 - 늦게 온 앞 칩이 덮지 않음 · 못 받으면 알림(park.js showBest)
(function () {
    var PK = read("js/park.js"), waits = [], drawn = [], sheet = El("div");
    sheet.firstChild;
    var ctx = { document: { createElement: function (t) { return El(t); } }, $: function () { return sheet; }, T: function (k) { return k; }, encodeURIComponent: encodeURIComponent, Math: Math,
        setTimeout: function () { }, park: "북한산", noteAll: null, noteNames: null, chosen: ["사용자"], startMk: null, endMk: null, exStart: null, exHead: null, exRound: null, exPeak: null,
        map: { getSource: function () { return { setData: function (d) { drawn.push(d.features[0].geometry.coordinates.length); } }; }, fitBounds: function () { } },
        RF: { parseJoinId: function () { return null; }, aliasName: function (n) { return n; }, noteTrailName: function () { return "x"; }, routeEnds: function () { return {}; },
            nameNodes: function (e, t) { e.textContent = t; }, nameText: function (n) { return n; }, km: String, num: String },
        flagMarker: function () { }, overview: function () { }, flagPad: function () { return 0; }, viaTag: function () { return ""; }, sessionStorage: {}, BEST_KEY: "k", emptySheet: "",
        getJson: function () { return new Promise(function (res, rej) { waits.push({ res: res, rej: rej }); }); } };
    vm.runInNewContext("var bestSeq = 0;" + fn(PK, "showBest") + " this.show = showBest;", ctx);
    function pts(n) { var P = []; for (var i = 0; i < n; i++) P.push([127 + i / 1000, 37.6, 0, i * 10]); return { points: P, course: { name: "c" } }; }
    ctx.show({ course: "A", name: "A 코스" });
    ctx.show({ course: "B", name: "B 코스" });
    waits[1].res(pts(5));
    pending.push(later().then(function () { waits[0].res(pts(9)); return later(); }).then(function () {
        eq("A 칩 → B 칩을 누르고 A 답이 늦게 와도 B 만 그림(16차 J7)", [drawn, sheet.children[0].textContent], [[5], "북한산 · B 코스"]);
        ctx.show({ course: "C", name: "C 코스" });
        waits[2].rej(new Error("offline"));
        return later();
    }).then(function () {
        eq("못 받으면 말없이 있지 않음", sheet.children[0].textContent, "코스를 받지 못했습니다 - 신호가 잡히면 다시 눌러 주세요.");
    }));
})();

// ---- 16차 J9 · J10: 안부 화면(anbu.js 통째로)
function anbuPage(saved, LN) {
    var els = {}, store = { "rf-anbu": JSON.stringify(saved) }, ls = {};
    function $(id) { if (!els[id]) { els[id] = El(id); els[id].scrollIntoView = function () { }; } return els[id]; }
    function Sel() { var e = El("select"); e.options = []; e.add = function (o) { e.options.push(o); }; e.value = ""; return e; }
    var doc = { getElementById: $, documentElement: {}, querySelector: function () { return El("span"); }, createElement: function (t) { return t === "select" ? Sel() : El(t); },
        createTextNode: function (t) { return { textContent: t }; }, addEventListener: function (k, f) { ls[k] = f; }, visibilityState: "visible" };
    var kitCtx = { window: {}, navigator: { userAgent: "x" }, document: { addEventListener: function () { } }, console: console };
    kitCtx.window = kitCtx; vm.runInNewContext(read("js/kit-anbu.js"), kitCtx);
    var RF = kitCtx.RF || kitCtx.window.RF;
    RF.themeButton = RF.textButton = function () { return El("button"); };
    var ctx = { document: doc, RF: RF, location: { search: "" }, navigator: { userAgent: "x" }, Option: function (t, v) { this.text = t; this.value = v; }, console: console,
        localStorage: { getItem: function (k) { return store[k] || null; }, setItem: function (k, v) { store[k] = v; }, removeItem: function () { } },
        setTimeout: function () { return 0; }, clearTimeout: function () { }, Date: Date, Promise: Promise, Math: Math, JSON: JSON, String: String, encodeURIComponent: encodeURIComponent, confirm: function () { return false; } };
    ctx.window = ctx;
    if (LN) ctx.Capacitor = { isNativePlatform: function () { return true; }, Plugins: { LocalNotifications: LN } };
    vm.runInNewContext(read("js/anbu.js"), ctx);
    return { $: $, ls: ls };
}
(function () {
    var pg = anbuPage({ on: true, time: "09:00", gName: "딸", gTel: "01012345678", sms: false, rep5: false, log: [] });
    eq("처음 열면 저장값을 칸에", [pg.$("gName").value, pg.$("gTel").value], ["딸", "010-1234-5678"]);
    pg.$("gName").value = "아들"; pg.$("gTel").value = "010-9999";
    pg.ls.visibilitychange();
    eq("연락처 앱에 갔다 와도 치던 이름 · 번호는 그대로(16차 J9)", [pg.$("gName").value, pg.$("gTel").value], ["아들", "010-9999"]);
})();
(function () {
    var perm = [], scheduled = [];
    var LN = { createChannel: function () { return Promise.resolve(); }, cancel: function () { return Promise.resolve(); },
        requestPermissions: function () { return new Promise(function (r) { perm.push(r); }); },
        schedule: function (o) { scheduled.push(o.notifications.length); return Promise.resolve(); } };
    var pg = anbuPage({ on: true, time: "09:00", gName: "", gTel: "", sms: false, rep5: false, log: [] }, LN);
    pending.push(later(10).then(function () {
        pg.$("okBtn").listeners.click[0]();   // 첫 맞추기가 권한 창을 기다리는 사이 "😊 오늘도 잘 지내요"
        return later(10);
    }).then(function () {
        perm[1](); return later(10);
    }).then(function () {
        perm[0](); return later(10);
    }).then(function () {
        eq("권한 창을 기다리던 앞 맞추기는 뒤 것(오늘 확인 뒤)을 덮지 않음(16차 J10)", [perm.length, scheduled.length], [2, 1]);
    }));
})();

// ---- 16차 J11: 바다 · 드론 날씨가 처음 받은 것 그대로 남지 않음
(function () {
    var TF = read("js/tidefly.js"), now = 1e12, calls = [];
    var de = fn(TF, "detailEl", "  "), cut = de.indexOf("fetchDetail(name);");
    assert(cut > 0, "detailEl 에 다시 받기가 없음");
    var head = de.slice(0, de.indexOf("\n", cut)) + "\n    return box;\n  }\n";
    var ctx = { el: function (t) { return El(t); }, tr: function (k) { return k; }, Date: fixedDate(now), detail: { 포구: { days: [] } }, detailAt: { 포구: now - 31 * 60000 }, DETAIL_FRESH_MS: 30 * 60000,
        encodeURIComponent: encodeURIComponent, fetch: function (u) { calls.push(decodeURIComponent(u.split("name=")[1])); return new Promise(function () { }); } };
    vm.runInNewContext(head + fn(TF, "fetchDetail", "  ") + " this.de = detailEl;", ctx);
    ctx.de("포구"); ctx.de("포구");
    eq("출조 자세히는 30분 지나면 다시 받음 · 받는 동안 겹쳐 묻지 않음(16차 J11)", calls, ["포구"]);
    // 다시 받다 못 받으면 앞 것을 그대로(신호 없는 바닷가)
    var c2 = { detail: { 포구: { days: [1] } }, detailAt: {}, Date: Date, items: [], draw: function () { }, encodeURIComponent: encodeURIComponent,
        fetch: function () { return Promise.reject(new Error("offline")); } };
    vm.runInNewContext(fn(TF, "fetchDetail", "  ") + " this.f = fetchDetail;", c2);
    c2.f("포구");
    pending.push(later().then(function () { eq("다시 받기를 못 하면 앞 자세히는 그대로", c2.detail["포구"], { days: [1] }); }));

    var DF = read("js/dronefly.js"), fetched = 0, t = 1e12;
    var dc = { wxCache: {}, wxWait: {}, WX_FRESH_MS: 30 * 60000, here: null, drawWx: function () { }, wxCell: function () { return [37.5, 127]; },
        Date: { now: function () { return t; } },
        fetch: function () { fetched++; return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ hours: [fetched] }); } }); } };
    vm.runInNewContext(fn(DF, "wxFor", "  ") + " this.wx = wxFor;", dc);
    eq("드론 날씨 처음은 받는 중", dc.wx(37.5, 127), null);
    pending.push(later().then(function () {
        var a = dc.wx(37.5, 127); t += 31 * 60000;
        var b = dc.wx(37.5, 127);
        return later().then(function () { eq("드론 날씨도 30분 지나면 다시(받는 동안은 앞 것)(16차 J11)", [a.hours, b.hours, dc.wx(37.5, 127).hours, fetched], [[1], [1], [2], 2]); });
    }));
})();

// ---- 16차 J12: 산악회 방 만들기 시각 - "반" 30분 · 오후 · pm +12 · 모르는 글자는 null(party-kit.js parseTime)
(function () {
    var K = read("js/party-kit.js"), c = {};
    vm.runInNewContext(fn(K, "parseTime") + " this.p = parseTime;", c);
    var ins = ["7시반", "7시 반", "3pm", "3:30 PM", "오후 3시", "오후 3시 30분", "오전 7시", "오후 12시", "오전 12시", "12am", "pm 3"];
    eq("반 · 오후 · pm(16차 J12)", ins.map(c.p), [[7, 30], [7, 30], [15, 0], [15, 30], [15, 0], [15, 30], [7, 0], [12, 0], [0, 0], [0, 0], [15, 0]]);
    eq("모르는 글자 · 틀린 꼴은 null", ["7시쯤", "오후 15시", "7시 30분 반", "abc", "", "25:00", "7:60"].map(c.p), [null, null, null, null, null, null, null]);
    eq("예전 꼴은 그대로", ["0700", "700", "07:00", "7", "15", "15시 30분", "7시", "2320", "7.30", "7 30"].map(c.p), [[7, 0], [7, 0], [7, 0], [7, 0], [15, 0], [15, 30], [7, 0], [23, 20], [7, 30], [7, 30]]);
})();

// ---- 16차 J15: 별거별거 나침반 - 칸을 접으면 센서 듣기를 멈춤(tools.js cmpStop)
(function () {
    var TL = read("js/tools.js"), removed = [], els = {};
    var ctx = { cmpOn: true, onOri: function () { }, T: function (k) { return k; }, $: function (id) { return els[id] || (els[id] = El(id)); },
        window: { removeEventListener: function (k, f) { removed.push(k); } } };
    vm.runInNewContext("var cmpOn = true;" + fn(TL, "cmpStop") + " this.stop = cmpStop; this.on = function () { return cmpOn; };", ctx);
    ctx.stop(); ctx.stop();
    eq("나침반을 접으면 두 센서 듣기를 모두 멈추고 단추를 되돌림(16차 J15)", [removed, ctx.on(), els.cmpBtn.textContent], [["deviceorientationabsolute", "deviceorientation"], false, "나침반 켜기"]);
})();

// ---- 16차 J16: 공개 기록 - 망이 끊기면 "Failed to fetch" 대신 쉬운 말(record.js)
(function () {
    var RC = read("js/record.js");
    function run(en, fetchImpl) {
        var c = { EN: en, T: function (k, e) { return en ? e : k; }, Error: Error, fetch: fetchImpl };
        vm.runInNewContext(fn(RC, "getJson") + fn(RC, "failText") + " this.go = function () { return getJson('api/record-share?id=x').then(function () { return 'ok'; }, failText); };", c);
        return c.go();
    }
    var off = function () { return Promise.reject(new TypeError("Failed to fetch")); };
    var gone = function () { return Promise.resolve({ ok: false, status: 404, json: function () { return Promise.resolve({ success: false, message: "꺼졌거나 없는 기록입니다." }); } }); };
    pending.push(Promise.all([run(false, off), run(true, off), run(false, gone), run(true, gone)]).then(function (r) {
        eq("망이 끊기면 한 · 영 쉬운 말, 서버 답은 그대로(16차 J16)", r, ["연결이 안 됩니다 - 잠시 뒤 다시 열어 주세요.", "No connection - please try again in a moment.", "꺼졌거나 없는 기록입니다.", "This record is not available (turned off or the link is wrong)."]);
    }));
})();

// ---- 16차 K2: 지도 화면 머리에서 지도 설정 · 코스를 먼저(map-early.js) - 화면 getJson 이 한 번 씀
function mapEarly(attrs, hash) {
    var calls = [];
    var ctx = { document: { currentScript: { hasAttribute: function (k) { return attrs.indexOf(k) >= 0; } } }, location: { hash: hash },
        fetch: function (u) { calls.push(u); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ success: true, from: "early", u: u }); } }); } };
    ctx.window = ctx;
    vm.runInNewContext(read("js/map-early.js"), ctx);
    return { calls: calls, ctx: ctx };
}
(function () {
    eq("3D 화면은 코스 없이 열면(코스 모음으로 넘어감) 안 물음 · 코스가 있으면 둘 다", [mapEarly(["data-course", "data-only-course"], "").calls, mapEarly(["data-course", "data-only-course"], "#c=knps-3").calls],
        [[], ["api/map-config", "api/course?id=knps-3"]]);
    eq("안내도 · 노선 · 기록 보기 · GPX 편집은 지도 설정만", mapEarly([], "#c=knps-3").calls, ["api/map-config"]);
    var e = mapEarly(["data-course"], "#c=knps-3"), fetched = [];
    var ctx = { window: e.ctx, fetch: function (u) { fetched.push(u); return Promise.resolve({ ok: true, status: 200, json: function () { return Promise.resolve({ success: true, from: "net" }); } }); } };
    vm.runInNewContext(fn(read("js/hike.js"), "getJson") + fn(read("js/hike.js"), "readJson") + " this.g = getJson;", ctx);
    pending.push(Promise.all([ctx.g("api/course?id=knps-3"), ctx.g("api/course?id=knps-3")]).then(function (r) {
        eq("따라가기 getJson 은 미리 물은 답을 한 번만 쓰고, 다음은 새로 물음", [r[0].from, r[1].from, fetched], ["early", "net", ["api/course?id=knps-3"]]);
    }));
})();

// ---- 16차 K4: 운영자인지는 /stats 를 연 기기(표시)만 서버에 물음(course-kit ownerDevice · stats.js)
(function () {
    function own(hint) {
        var asked = [], c = { window: {}, navigator: { userAgent: "x" }, document: { addEventListener: function () { } }, console: console,
            localStorage: { getItem: function (k) { return k === "rf-own-hint" && hint ? "1" : null; } },
            fetch: function (u) { asked.push(u); return Promise.resolve({ ok: true, json: function () { return Promise.resolve({ owner: true }); } }); } };
        c.window = c; vm.runInNewContext(read("js/kit-hike.js"), c);   // 코스 모음(kit-m)은 2026-12-06 GPX 편집 카드를 빼 ownerDevice 를 안 씀 - 따라가기 것으로
        return (c.RF || c.window.RF).ownerDevice("../").then(function (o) { return [o, asked.length]; });
    }
    pending.push(Promise.all([own(false), own(true)]).then(function (r) {
        eq("표시가 없는 손님 기기는 묻지 않고 false · 표시가 있으면 서버가 판정(16차 K4)", r, [[false, 0], [true, 1]]);
    }));
    var set = {};
    vm.runInNewContext(read("js/stats.js"), { location: { search: "" }, history: {}, document: { querySelectorAll: function () { return []; }, addEventListener: function () { } },
        setInterval: function () { }, Date: Date, Array: Array, localStorage: { setItem: function (k, v) { set[k] = v; } } });
    eq("/stats 를 연 기기에 표시를 남김", set, { "rf-own-hint": "1" });
})();

// ---- 16차 K6: 코스 모음 찾기 - 산 · 코스 찾기가 분명하면 낚시 포인트를 묻지 않음(RF.mountainQuery, mountain.js · mountain-en.js 같이)
(function () {
    var c = { window: {}, navigator: { userAgent: "x" }, document: { addEventListener: function () { } }, console: console };
    c.window = c; vm.runInNewContext(read("js/kit-m.js"), c);
    var mq = (c.RF || c.window.RF).mountainQuery;
    eq("산 · 코스 말(16차 K6)", ["북한산 숨은벽 코스", "지리산 둘레길", "설악산 공룡능선", "한라산 등산코스", "북한산성", "화엄사 계곡"].map(mq), [true, true, true, true, true, true]);
    eq("낚시 말 · 이름 하나 · 고산항 같은 곳은 그대로 물음", ["고산 낚시", "부산 방파제", "고산", "삼길포", "설악산", "낭도산 남측", "추자도", ""].map(mq), [false, false, false, false, false, false, false, false]);
    var pts = JSON.parse(read("data/tidefly-points.json")), spots = JSON.parse(read("data/tidefly-spots.json")), names = [];
    (Array.isArray(pts) ? pts : pts.points || []).forEach(function (p) { names.push(p.name); });
    JSON.stringify(spots).replace(/"name":"([^"]*)"/g, function (_, x) { names.push(x); });
    eq("낚시 포인트 · 자리 이름은 하나도 산 찾기로 보지 않음", [names.length > 300, names.filter(mq)], [true, []]);
})();

// ---- 16차 K7: 따라가기 등고선 라이브러리는 처음 쓸 때 한 번 · 3D 는 영상 모드만 pmtiles
(function () {
    var H = read("js/hike.js"), added = [];
    var ctx = { window: {}, Promise: Promise, document: { createElement: function () { return {}; }, head: { appendChild: function (sc) { added.push(sc.src);
        setTimeout(function () { if (/contour/.test(sc.src)) ctx.window.mlcontour = {}; else ctx.window.RFMap = {}; sc.onload(); }, 1); } } } };
    ctx.setTimeout = setTimeout;
    vm.runInNewContext("var contourLibP = null;" + fn(H, "contourLibs") + " this.libs = contourLibs;", ctx);
    pending.push(Promise.all([ctx.libs(), ctx.libs()]).then(function () { return ctx.libs(); }).then(function () {
        eq("등고선 · 우리 지도 패키지를 차례로 한 번만 붙임(16차 K7)", added, ["vendor/maplibre-contour-0.1.1/maplibre-contour.min.js", "vendor/rfmap-1.1.8/rfmap.js"]);
    }));
    var hk = read("hike.html"), ix = read("index.html");
    eq("따라가기 · 3D 화면이 늘 받던 script 가 없음", [/maplibre-contour\.min\.js"><\/script>/.test(hk), /rfmap\.js"><\/script>/.test(hk), /pmtiles\.js"><\/script>/.test(ix)], [false, false, false]);
})();

// ---- 15차 D7: 산 페이지 날씨도 칸이 보일 때 물음(RF.whenSeen - 안전 칸과 같은 셈)
(function () {
    var obs = [], c = { window: {}, navigator: { userAgent: "x" }, document: { addEventListener: function () { } }, console: console,
        IntersectionObserver: function (cb, o) { var me = { cb: cb, o: o, el: null, off: false, observe: function (el) { me.el = el; }, disconnect: function () { me.off = true; } }; obs.push(me); return me; } };
    c.window = c; vm.runInNewContext(read("js/kit-m.js"), c);
    var RF = c.RF || c.window.RF, n = 0;
    RF.whenSeen({ id: "wx" }, function () { n++; });
    var before = n;
    obs[0].cb([{ isIntersecting: false }]); var far = n;
    obs[0].cb([{ isIntersecting: true }]);
    eq("보이기 전에는 안 부르고, 가까이 오면 한 번(15차 D7)", [before, far, n, obs[0].off, obs[0].o.rootMargin], [0, 0, 1, true, "300px"]);
    var M = read("js/mountain.js"), E = read("js/mountain-en.js");
    eq("한국어 · 영어 산 페이지 날씨 · 안전 모두 whenSeen", [/RF\.whenSeen\(box, ok\); \}\)\.then\(function \(\) \{\n        return fetch\("\.\.\/api\/wx/.test(M), /RF\.whenSeen\(box, ok\); \}\)\.then\(function \(\) \{\n        return fetch\("\.\.\/\.\.\/api\/wx/.test(E),
        M.indexOf("window.RF.whenSeen(sec, go);") > 0, E.indexOf("window.RF.whenSeen(sec, go);") > 0], [true, true, true, true]);
})();

// ---- 16차 K8 · K9 · K13 · K14: 찾은 코스가 없을 때 · 키보드 · 화면 읽기
(function () {
    var c = { window: {}, navigator: { userAgent: "x" }, document: { addEventListener: function () { } }, console: console };
    c.window = c; vm.runInNewContext(read("js/kit-hike.js"), c);
    var RF = c.RF || c.window.RF, names = ["설악산", "가리산", "북한산", "지리산", "오대산", "청량산", "대둔산", "계룡산"];
    eq("혹시 ○○산?(16차 K9) - 한 자 틀림 · 띄어쓰기 · 같으면 없음 · 멀면 없음", [RF.nearName("설학산", names), RF.nearName("북 한산", names), RF.nearName("설악산", names), RF.nearName("한라봉", names), RF.nearName("산", names)],
        ["설악산", null, null, null, null]);
    eq("네 자 넘으면 두 자까지", RF.nearName("계룡산국립공", ["계룡산국립공원"]), "계룡산국립공원");
    // 2026-11-29 PC: "설학산" → 무학산(둘 다 한 자 차이, 목록 앞) - 한글은 초성 · 중성 · 종성으로 견줘 학 ↔ 악(초성만 다름)이 가까움
    eq("한 자 차이가 여럿이면 소리가 가까운 쪽", [RF.nearName("설학산", ["무학산", "설악산"]), RF.nearName("설학산", ["설악산", "무학산"]), RF.nearName("무악산", ["무학산", "설악산"])], ["설악산", "설악산", "무학산"]);
    var ca = { window: {}, navigator: { userAgent: "x" }, document: { addEventListener: function () { } }, console: console };
    ca.window = ca; vm.runInNewContext(read("js/kit-app.js"), ca);
    var el = El("div"), clicks = 0; el.click = function () { clicks++; };
    (ca.RF || ca.window.RF).keyTap(el);
    var ev = function (k, t) { return { key: k, target: t || el, preventDefault: function () { } }; };
    el.listeners.keydown[0](ev("Enter")); el.listeners.keydown[0](ev(" ")); el.listeners.keydown[0](ev("a")); el.listeners.keydown[0](ev("Enter", El("a")));
    eq("3D 목록 · 대피소 카드 키보드(16차 K13)", [el.tabIndex, el.attrs.role, clicks], [0, "button", 2]);

    var H = read("js/hike.js"), els = {}, peaks = { peaks: names.map(function (n) { return { id: n }; }) }, wide = [];
    function $(id) { return els[id] || (els[id] = El(id)); }
    var tab = El("button"); tab.click = function () { tab.clicked = true; };
    var ctx = { $: $, T: function (k) { return k; }, RF: RF, kindFilter: "hike", nearAt: null, lastQ: "설학산", pickSeq: 3, NEAR_M: 5000, NEAR_WIDE_M: 10000, Promise: Promise, Event: function () { },
        document: { createElement: function (t) { return El(t); }, querySelector: function () { return tab; } },
        jsonOnce: function (u) { return Promise.resolve(/more/.test(u) ? { peaks: [] } : peaks); }, nearList: function (a, b, m) { wide.push(m); } };
    vm.runInNewContext(fn(H, "emptyNext") + fn(H, "pickStatus") + " this.next = emptyNext; this.st = pickStatus;", ctx);
    var box = El("div");
    ctx.next(box, false);
    pending.push(later(10).then(function () {
        var b = box.children[0].children;
        eq("찾은 코스가 없을 때 모든 종류 · 혹시 ○○산?(16차 K9)", b.map(function (x) { return x.textContent; }), ["모든 종류에서 찾기", "혹시 설악산?"]);
        b[0].listeners.click[0](); eq("모든 종류 단추는 전체 탭을 누름", tab.clicked, true);
        var nb = El("div"); ctx.kindFilter = ""; ctx.nearAt = { lat: 37, lon: 127, m: 5000 };
        ctx.next(nb, true); nb.children[0].children[0].listeners.click[0]();
        eq("내 주변 5km 가 0개면 10km 로 넓혀 보기", [nb.children[0].children[0].textContent, wide], ["🔍 10km 로 넓혀 보기", [10000]]);
        ctx.st("코스 3개"); eq("화면 읽기 한 줄(16차 K14)", $("pickStatus").textContent, "코스 3개");
    }));
    var A = read("js/app.js"), hk = read("hike.html"), ix = read("index.html");
    eq("3D 빈 목록에 개발용 글 없음(16차 K8)", /routefly-batch/.test(A.slice(A.indexOf("if (!courses.length) {"), A.indexOf("courses.forEach(function (c) {"))), false);
    eq("화면 읽기 한 줄 칸(16차 K14)", [/id="pickStatus" class="vh" role="status"/.test(hk), /id="listStatus" role="status"/.test(ix), A.indexOf('$("listStatus").textContent = head.textContent;') > 0], [true, true, true]);
})();

// ---- 15차 E2: 출조 포인트 링크로 바로 열기 · 보내기(tidefly.js)
(function () {
    var TF = read("js/tidefly.js"), c = { encodeURIComponent: encodeURIComponent, String: String };
    vm.runInNewContext(fn(TF, "pointLink", "  ") + " this.f = pointLink;", c);
    eq("포인트 링크(15차 E2)", [c.f("https://routefly.kr/routefly/tidefly.html?lang=ko&q=x#a", "방포항", "ko"), c.f("https://x/tidefly.html", "Bangpo", "en")],
        ["https://routefly.kr/routefly/tidefly.html?p=%EB%B0%A9%ED%8F%AC%ED%95%AD&lang=ko", "https://x/tidefly.html?p=Bangpo&lang=en"]);
    var shared = [], d = { navigator: { share: function (o) { shared.push(o); return Promise.resolve(); } }, location: { href: "https://x/tidefly.html?p=a" }, lang: "ko",
        tr: function (k) { return k; }, placeName: function (n) { return n; }, encodeURIComponent: encodeURIComponent, String: String, setTimeout: function () { } };
    vm.runInNewContext(fn(TF, "pointLink", "  ") + fn(TF, "sharePoint", "  ") + " this.s = sharePoint;", d);
    d.s("방포항", {});
    eq("🔗 은 폰 공유 창으로 그 포인트 주소", [shared[0].url, shared[0].title], ["https://x/tidefly.html?p=%EB%B0%A9%ED%8F%AC%ED%95%AD&lang=ko", "타이드플라이 - 방포항"]);
    assert(TF.indexOf("var urlQ = /[?&]p=([^&#]*)/.exec(location.search) || /[?&]q=([^&#]*)/.exec(location.search);") > 0, "?p= 로 열면 그 카드"); n++;
})();

Promise.all(pending).then(function () { console.log("OK " + n); }, function (e) { console.error(e); process.exit(1); });
