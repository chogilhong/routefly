/*
 * GPX 편집(studio.html, 2026-10-31 홍TV님 "/routefly/studio.html · GPX 편집 - PC 가 주 무대, 폰에서도. 작업해줘").
 * 2026-11-23 홍TV님 "코스번호를 알더라도 나만 접근하게 해": 화면 자체를 운영자 기기만으로 했다가, 2026-11-24 홍TV님 "'등록 요청'을 'GPX 편집' 으로 바꾸고 나만 '코스 올리기',
 * 다른 사람들은 '등록 요청'": 화면은 다시 누구나(기록 보기 📐 GPX 편집 · 파일 · 그리기), #c= 코스 열기만 운영자 기기(openGuideNow).
 * 2026-11-02 홍TV님 "GPX 편집을 누구나": 열기 · 그리기 · 고치기 · 저장은 누구나. 운영자 기기만 "⬆ 코스로 올리기" · "📨 받은 GPX"(서버도 운영자 쿠키를 봄 - 403),
 * 다른 사람은 그 자리에 "📮 routefly 에 코스 보내기"(따라가기 내 기록 보내기와 같은 RF.submitSheet · /api/course-submit).
 * 길(track)은 [위도, 경도, 시각ms|null, 높이|null] 점 배열. 읽기 · 요약 · 나누기 · 잇기 · 쓰기는 course-kit(RF.gpxTracks 등 - node 테스트).
 * 파일은 이 기기 안에서만 다루고, 서버로는 "⬆ 코스로 · 📮 보내기" 때 선 모양 · 이름만.
 */
(function () {
    "use strict";
    var RF = window.RF, D = window.RFDialog;
    function $(id) { return document.getElementById(id); }
    function ask(t, o) { return D ? D.confirm(t, o) : Promise.resolve(confirm(t)); }
    var msgTimer = 0;
    function msg(t, ms) { var m = $("msg"); m.textContent = t; m.style.display = "block"; clearTimeout(msgTimer); msgTimer = setTimeout(function () { m.style.display = "none"; }, ms || 4000); }
    var COLORS = ["#ff922b", "#a9e34b", "#f783ac", "#ffd43b", "#9775fa", "#63e6be", "#ff8787"];
    var tracks = [], sel = -1, undo = [], map = null, mapOk = false, preview = null, hoverAt = null, hasSat = false;
    var demUrl = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", drawing = null, dragI = null, pickedI = null, moved = false;

    function km(m) { return RF.km(m); }
    function hms(ms) {
        var s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
        return h + ":" + (m < 10 ? "0" : "") + m;
    }
    function cur() { return tracks[sel] || null; }
    /** 되돌리기 - 고치기 전 목록 전체(나누기 · 잇기로 늘거나 준 길도 함께, 점 배열은 고칠 때 새로 만들어 그대로 둬도 됨). */
    function push() { undo.push({ sel: sel, list: tracks.map(function (x) { return { name: x.name, track: x.track, color: x.color, sub: x.sub, meta: x.meta, src: x.src }; }) }); if (undo.length > 30) undo.shift(); $("undoBtn").disabled = false; markWork(); }

    // ---- 작업 목록 저절로 저장(이 기기 IndexedDB rf-studio, 점검 11차 A11 - 2026-11-16): "🗺 안내도에서 고르기" 로 갔다 오거나 탭이 닫혀도
    // 열어 둔 길 · 고친 것이 남음. 고칠 때(push) · 열 때(add) · 이름 · 되돌리기 뒤 1.5초에 한 번. 목록을 다 빼면 지움.
    var workDirty = false, workTimer = 0;
    function workDb() {
        return new Promise(function (resolve, reject) {
            if (!window.indexedDB) { reject(new Error("no idb")); return; }
            var r = indexedDB.open("rf-studio", 1);
            r.onupgradeneeded = function () { r.result.createObjectStore("work"); };
            r.onsuccess = function () { resolve(r.result); };
            r.onerror = function () { reject(r.error); };
        });
    }
    function markWork() { workDirty = true; clearTimeout(workTimer); workTimer = setTimeout(saveWork, 1500); }
    function saveWork() {
        clearTimeout(workTimer);
        if (!workDirty) return;
        workDirty = false;
        var list = tracks.map(function (x) { return { name: x.name, track: x.track, color: x.color, sub: x.sub || null, meta: x.meta || null, src: x.src || "" }; });
        workDb().then(function (db) {
            var tx = db.transaction("work", "readwrite"), st = tx.objectStore("work");
            tx.oncomplete = tx.onerror = tx.onabort = function () { db.close(); };   // 저장마다 연 연결을 닫음(점검 15차 C5)
            if (list.length) st.put({ tracks: list, sel: sel, at: Date.now() }, "now"); else st.delete("now");
        }).catch(function () { /* 저장 못 함(사생활 창 등) - 편집은 그대로 */ });
    }
    // 1.5초를 기다리지 않고 바로 - 고친 뒤 곧장 "🗺 탐방 안내도" 고리를 누르거나 탭을 닫아도 마지막 수정이 남게(점검 15차 C5)
    window.addEventListener("pagehide", saveWork);
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") saveWork(); });
    /** 지난 작업 되살리기 - 목록이 비었을 때만(이미 연 길이 있으면 그대로). */
    function restoreWork() {
        return workDb().then(function (db) {
            return new Promise(function (resolve) {
                var g = db.transaction("work", "readonly").objectStore("work").get("now");
                g.onsuccess = function () { db.close(); resolve(g.result || null); };
                g.onerror = function () { db.close(); resolve(null); };
            });
        }).then(function (w) {
            if (!w || !w.tracks || !w.tracks.length || tracks.length) return;
            tracks = w.tracks.filter(function (x) { return x && x.track && x.track.length > 1; });
            sel = Math.min(Math.max(0, w.sel | 0), tracks.length - 1);
            if (!tracks.length) return;
            draw(true);
            msg("지난번 작업한 길 " + tracks.length + "개를 되살렸습니다(이 기기에만 저장 - 필요 없으면 🗑 목록에서 빼기).", 6000);
        }).catch(function () { /* 되살리지 못함 */ });
    }

    // ---- 지도 설정 · 우리 지도 파일 확인은 운영자 확인과 함께 받음(점검 14차 D3 - 전에는 운영자 확인 → 지도 설정 → 지도 파일을 차례로 기다려 첫 화면이 늦었음)
    var mapCfgP = (window.rfEarly && window.rfEarly.take("api/map-config") || fetch("api/map-config", { headers: { Accept: "application/json" } })).then(function (r) { return r.json(); })   // 머리(map-early.js)에서 미리 물은 답(점검 16차 K2)
       .catch(function () { return {}; }).then(function (j) {
        // 우리 지도 파일(map.basemap.url)이 있으면 그 모양을 먼저 - 없거나 못 읽으면(404 등) 목록에 안 나옴
        var dem = j.demUrl || "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png";
        return (window.RFMap ? RFMap.open(j.basemapUrl, dem) : Promise.resolve(null)).catch(function () { return null; }).then(function (s) { ourStyle = s; return j; });
    });
    // ---- 관리자 기기인가(/api/course-upload GET - 운영자 쿠키). 2026-11-02 홍TV님 "누구나": 아니어도 편집기를 띄우고 올리기 대신 보내기
    var owner = false;
    var ownerP = RF.ownerDevice().then(function (own) {   // 못 물으면 운영자가 아닌 것으로 - 편집은 그대로(RF.ownerDevice, 점검 14차 F2)
        owner = own;
        $("upBtn").hidden = $("upTip").hidden = !owner;
        $("guideBtn").hidden = !owner;   // 안내도의 "📐 GPX 편집으로" 도 관리자 기기에만 보여 짝을 맞춤
        $("sendBtn").hidden = $("sendTip").hidden = owner;
        $("upTool").setAttribute("data-go", owner ? "#upBtn" : "#sendBtn");
        $("upTool").title = owner ? "코스로 올리기" : "등록 요청";
        $("upTool").setAttribute("aria-label", $("upTool").title);
        $("upTool").textContent = owner ? "⬆" : "📮";
        $("saveH").textContent = owner ? "저장 · 올리기" : "저장 · 등록 요청";
        $("app").hidden = false;
        startMap();
        if (owner) loadSubs();
        guide();
    });
    /**
     * 처음 안내(2026-11-02 홍TV님 "온보딩을 studio.html 에 넣어줘") - 이 기기에서 처음 열 때 한 번 네 장(js/onboard.js), 위 '❓ 사용법' 으로 다시.
     * 마지막 장은 손님(📮 보내기) · 운영자(⬆ 올리기 · 📨 받은 GPX)가 다름 - 그래서 운영자인지 안 뒤에 만듦.
     * 작은 화면의 "💻 PC 에서 쓰기 좋아요"(같은 날 따로 띄우던 알림)는 첫 장에 넣음 - 창이 둘 겹치지 않게.
     */
    function guide() {
        if (!window.RFOnboard) return;
        var small = false;
        try { small = window.matchMedia("(max-width: 860px)").matches; } catch (e) { /* 큰 화면으로 */ }
        RFOnboard.start({ key: "rf-studio-onboard-v1", cards: studioCards(owner, small) }).auto();
    }
    /** 안내 네 장(GPX 편집은 한국어만). own: 운영자 기기, small: 작은 화면. ( ) 로 감싼 문단은 흐린 글. */
    function studioCards(own, small) {
        var first = ["GPX 파일을 열거나 지도에 새 길을 그려, <b>고치고 저장</b>하는 곳입니다.",
            "(파일은 이 기기 안에서만 다룹니다. " + (own ? "⬆ 올릴 때만 선 모양 · 이름이" : "📮 보낼 때만 선 모양 · 코스 이름(적으면 보낸 사람 이름 · 메모)이") + " 서버로 갑니다.)"];
        if (small) first.push("💻 PC 에서 쓰기 좋아요(큰 지도 · 마우스 · 파일 끌어 놓기). 폰에서도 됩니다.");
        return [
            { icon: "📐", title: ["GPX 편집"], body: [first] },
            { icon: "📂", title: ["시작하기"], body: [[
                "<b>📂 GPX 열기</b>로 파일을 고르거나 <b>📒 내 기록에서</b> 따라가기 기록을 불러옵니다. PC 는 지도 위로 GPX 파일을 끌어다 놓아도 됩니다.",
                "<b>✏️ 지도에 새 길 그리기</b>를 누르고 지도에 점을 찍으면, 점 사이를 등산로 · 걷는 길로 이어 줍니다."]] },
            { icon: "✂️", title: ["고치기"], body: [[
                "<b>✂️ 앞 · 뒤 자르기</b> · <b>🕳️ 가운데 지우기</b> · <b>➗ 나누기</b> · <b>🔗 잇기</b> · <b>↔ 뒤집기</b> · <b>⭕ 원점회귀로</b> · <b>📍 점 고치기</b>. 잘못했으면 <b>↶ 되돌리기</b>.",
                "높이 그래프에 손가락 · 마우스를 대면 지도에 그 자리가 보입니다. 다 고쳤으면 <b>💾 GPX 저장</b>."]] },
            own ? { icon: "⬆", title: ["코스로 올리기 (운영자)"], body: [[
                "<b>⬆ 코스로 올리기</b>: 선 모양과 이름만 서버로 - 1시간 안(매시 37분)에 코스 목록에 들어갑니다. 누구나 보는 코스가 되니 집 근처는 먼저 자르세요.",
                "<b>📨 받은 GPX</b>에 등산객이 보낸 길이 쌓입니다(30일 지나면 저절로 지움). 열어 점검하고 올리면 받은 목록에서 빠집니다."]] }
                : { icon: "📮", title: ["등록 요청"], body: [[
                "<b>📮 등록 요청</b>을 누르면 운영자가 확인한 뒤 코스 목록에 넣습니다.",
                "집 근처는 먼저 자르세요(출발 · 도착이 집이면 사는 곳이 드러납니다)."]] }
        ];
    }

    // ---- 지도(따라가기와 같은 바탕: V-World 위성 · 밝은 지도 + 지형 음영, 키가 없으면 지형 음영만)
    /**
     * 바탕 지도 · 겹침(2026-10-31 홍TV님 "지도 넣어줘" - gpx.studio 의 Basemaps · Overlays 처럼).
     * 2026-11-02 홍TV님 "GPX 편집을 누구나" - 누구나 쓰는 것(pub)은 공개 누리집에서 써도 되는 것만:
     *   V-World(우리 키 - api/map-config, 국토교통부가 누리집에 쓰라고 내주는 키) · 지형 음영(AWS Open Data Terrain Tiles - 누구나 쓰는 공개 자료, 출처 표시).
     * 운영자 기기만 남김: OpenStreetMap 공용 타일(tile.openstreetmap.org - OSMF 타일 이용 정책: 기부로 도는 서버라 많이 쓰는 서비스는 막을 수 있고 제 타일 서버를 쓰라고 함),
     *   OpenTopoMap(봉사로 도는 서버 - 많이 쓰는 누리집 · 앱은 미리 묻도록 함), Waymarked Trails 겹침(개인이 돌리는 서버 - 같은 까닭).
     *   손님이 늘어도 남의 공용 서버에 짐을 지우지 않으려고(정책 위반 · 막힘 걱정) 손님 화면에서는 아예 소스를 넣지 않음.
     * 출처는 지도 오른쪽 아래(AttributionControl)에 소스마다 + "© OpenStreetMap contributors" 를 늘 붙임(CLAUDE.md - 숨기지 않음).
     */
    var BASES = [
        { id: "sat", name: "🛰️ 위성사진(V-World)", vw: true, pub: true },
        { id: "base", name: "🗺️ 밝은 지도(V-World)", vw: true, pub: true },
        { id: "osm", name: "🧭 OpenStreetMap", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], max: 19, attr: "지도: © OpenStreetMap contributors" },
        { id: "topo", name: "⛰️ OpenTopoMap(등고선)", tiles: ["https://a.tile.opentopomap.org/{z}/{x}/{y}.png", "https://b.tile.opentopomap.org/{z}/{x}/{y}.png", "https://c.tile.opentopomap.org/{z}/{x}/{y}.png"], max: 17, attr: "지도: © OpenTopoMap (CC-BY-SA) · © OpenStreetMap contributors" },
        // 우리 지도(2026-11-24 홍TV님 "좋은 생각이야" - 코스를 고친 뒤 따라가기 · 영상에서 어떻게 보일지 그 자리에서 봄). 설정 map.basemap.url 이 있고 파일을 읽었을 때만(ours)
        { id: "rf", name: "🏞️ 우리 지도(따라가기 · 영상과 같음)", ours: true, pub: true },
        { id: "none", name: "지형 음영만", pub: true }
    ];
    // 겹침 출처에는 OSM 을 따로 적지 않음 - 바탕 쪽(출처 칸의 "© OpenStreetMap contributors" · 우리 지도 파일 출처 · OSM · OpenTopoMap 바탕)에 늘 한 번 있음
    // (2026-11-24 홍TV님: 우리 지도 + 등산로 노선을 켜면 OSM 이 두 번 나왔음)
    var OVERS = [
        { id: "hikeov", name: "🥾 등산로 노선(Waymarked Trails)", tiles: ["https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png"], attr: "등산로: © waymarkedtrails.org (CC-BY-SA)" },
        { id: "bikeov", name: "🚴 자전거길 노선(Waymarked Trails)", tiles: ["https://tile.waymarkedtrails.org/cycling/{z}/{x}/{y}.png"], attr: "자전거길: © waymarkedtrails.org (CC-BY-SA)" },
        { id: "hillshade", name: "🏔️ 지형 음영", pub: true }
    ];
    var MAPKEY = "rf-studio-map";
    /** 이 기기에서 고를 수 있는 바탕 · 겹침인가 - 운영자는 모두, 손님은 pub 만(위 까닭). 우리 지도는 그 파일을 읽었을 때만. */
    function usable(x) { return (owner || !!x.pub) && (!x.ours || !!ourStyle); }
    var ourStyle = null, OUR = "rfm-";   // 우리 지도 모양(RFMap.open) - 층 · 소스 이름에 rfm- 를 붙여 편집 층(bg · hillshade 등)과 겹치지 않게
    /** 우리 지도 층 l 을 보일지 - 바탕이 우리 지도이고 그 층이 원래 숨김이 아닐 때. 처음 그림(style) · 바탕 바꾸기(mapMenu)가 같이 씀(점검 14차 - 같은 식 두 벌). */
    function ourVis(l, base) { return base === "rf" && (!l.layout || l.layout.visibility !== "none") ? "visible" : "none"; }
    var ourOn = false;   // 우리 지도 소스 · 층을 지도에 넣었나(처음 그림이나 바탕으로 처음 고를 때)
    /** 우리 지도 층 l 의 복사본(rfm- 이름 · 보이기). */
    function ourLayer(l, base) {
        var c = JSON.parse(JSON.stringify(l));
        c.id = OUR + l.id;
        if (l.source) c.source = OUR + l.source;
        c.layout = c.layout || {};
        c.layout.visibility = ourVis(l, base);
        return c;
    }
    /** 바탕으로 처음 고를 때 우리 지도 소스 · 층을 넣음 - 겹침(OVERS) · 편집 선 아래. */
    function addOurs(base) {
        if (!ourStyle || ourOn || !map) return;
        var before = OVERS.map(function (o) { return o.id; }).filter(function (id) { return map.getLayer(id); })[0] || (map.getLayer("others") ? "others" : undefined);
        try {
            Object.keys(ourStyle.sources).forEach(function (k) { if (!map.getSource(OUR + k)) map.addSource(OUR + k, ourStyle.sources[k]); });
            ourStyle.layers.forEach(function (l) { if (!map.getLayer(OUR + l.id)) map.addLayer(ourLayer(l, base), before); });
            ourOn = true;
        } catch (e) { msg("우리 지도를 넣지 못했습니다. 잠시 뒤 다시 골라 주세요.", 5000); }   // 지도 모양을 아직 못 읽음
    }
    /** 기억해 둔 고름 - 키가 없어 V-World 를 못 쓰거나 손님이 못 쓰는 바탕이면 운영자는 OpenTopoMap, 손님은 지형 음영만. */
    function mapPref() {
        var p = null;
        try { p = JSON.parse(localStorage.getItem(MAPKEY) || "null"); } catch (e) { /* 처음 */ }
        p = p && typeof p === "object" ? p : { base: "sat", over: { hillshade: 1 } };
        var b = BASES.filter(function (x) { return x.id === p.base; })[0];
        if (!b || !usable(b) || (b.vw && !cfgVw)) p.base = owner && !cfgVw ? "topo" : cfgVw ? "sat" : "none";
        return p;
    }
    function style(cfg) {
        var pref = mapPref();
        // 지형 음영은 따라가기 · 안내도와 같게(2026-11-02 홍TV님 속도 점검: 열자마자 나라 전체 z7 지형 388KB 를 받았음) - 바탕 지도가 있으면 z12 까지 · z9 부터 그림
        var dem = { type: "raster-dem", tiles: [cfg.demUrl], encoding: "terrarium", tileSize: 256, maxzoom: cfg.vworldKey ? 12 : 15, attribution: "지형: Terrain Tiles (AWS Open Data)" };
        var sources = { hillshade: dem }, layers = [{ id: "bg", type: "background", paint: { "background-color": "#dcd6c6" } }];
        var key = cfg.vworldKey ? encodeURIComponent(cfg.vworldKey) : null;
        BASES.forEach(function (b) {
            if (!usable(b)) return;
            var src = b.vw ? (key ? { type: "raster", tileSize: 256, minzoom: 6, maxzoom: 19, tiles: ["https://api.vworld.kr/req/wmts/1.0.0/" + key + (b.id === "sat" ? "/Satellite/{z}/{y}/{x}.jpeg" : "/Base/{z}/{y}/{x}.png")],
                attribution: b.id === "sat" ? "위성사진: 국토교통부 V-World" : "지도: 국토교통부 V-World" } : null)
                : b.tiles ? { type: "raster", tileSize: 256, maxzoom: b.max, tiles: b.tiles, attribution: b.attr } : null;
            if (!src) return;
            sources[b.id] = src;
            layers.push({ id: b.id, type: "raster", source: b.id, layout: { visibility: pref.base === b.id ? "visible" : "none" } });
        });
        layers.push({ id: "hillshade", type: "hillshade", source: "hillshade", minzoom: cfg.vworldKey ? 9 : 0, layout: { visibility: pref.over && pref.over.hillshade ? "visible" : "none" },
            paint: { "hillshade-exaggeration": 0.3, "hillshade-shadow-color": "#3d4a3a", "hillshade-highlight-color": "#fbf7ea" } });
        // 우리 지도는 제 바탕색 · 음영 · 글이 다 있어 지형 음영 겹침 위에 통째로. 바탕으로 고를 때만 넣음(점검 14차 D4 - 숨겨도 소스를 넣으면 노선 · 역 자료 등을 받았음)
        if (ourStyle && pref.base === "rf") {
            Object.keys(ourStyle.sources).forEach(function (k) { sources[OUR + k] = ourStyle.sources[k]; });
            ourStyle.layers.forEach(function (l) { layers.push(ourLayer(l, pref.base)); });
            ourOn = true;
        }
        OVERS.forEach(function (o) {
            if (!o.tiles || !usable(o)) return;
            sources[o.id] = { type: "raster", tileSize: 256, maxzoom: 18, tiles: o.tiles, attribution: o.attr };
            layers.push({ id: o.id, type: "raster", source: o.id, layout: { visibility: pref.over && pref.over[o.id] ? "visible" : "none" }, paint: { "raster-opacity": 0.9 } });
        });
        var st = { version: 8, sources: sources, layers: layers };
        if (ourStyle && ourStyle.glyphs) st.glyphs = ourStyle.glyphs;   // 우리 지도 글(지명 · 봉우리)
        return st;
    }
    /** 🗺 지도 고르기 칸 - 바탕 하나 + 겹침 여럿, 이 기기에 기억. */
    function mapMenu() {
        var box = $("mapMenu"), pref = mapPref();
        var h = "<b>바탕 지도</b>";
        BASES.forEach(function (b) {
            if ((b.vw && !cfgVw) || !usable(b)) return;
            h += '<label><input type="radio" name="mb" value="' + b.id + '"' + (pref.base === b.id ? " checked" : "") + "> " + b.name + "</label>";
        });
        h += "<b>겹쳐 보기</b>";
        OVERS.forEach(function (o) { if (usable(o)) h += '<label><input type="checkbox" value="' + o.id + '"' + (pref.over && pref.over[o.id] ? " checked" : "") + "> " + o.name + "</label>"; });
        h += owner ? '<p class="tip">OpenStreetMap · OpenTopoMap · Waymarked 는 남의 공용 타일 - 운영자 기기에만 보입니다(손님 화면에는 없음).</p>'
            : '<p class="tip">지도: 국토교통부 V-World · 지형: AWS Terrain Tiles · © OpenStreetMap contributors</p>';
        box.innerHTML = h;
        Array.prototype.forEach.call(box.querySelectorAll("input"), function (inp) {
            inp.onchange = function () {
                var p = mapPref();
                p.over = p.over || {};
                if (inp.type === "radio") p.base = inp.value; else p.over[inp.value] = inp.checked ? 1 : 0;
                try { localStorage.setItem(MAPKEY, JSON.stringify(p)); } catch (e) { /* 이번만 */ }
                BASES.forEach(function (b) { if (map.getLayer(b.id)) map.setLayoutProperty(b.id, "visibility", p.base === b.id ? "visible" : "none"); });
                if (inp.type === "radio") attrib(p.base === "rf");
                if (p.base === "rf") addOurs(p.base);
                if (ourStyle) ourStyle.layers.forEach(function (l) { if (map.getLayer(OUR + l.id)) map.setLayoutProperty(OUR + l.id, "visibility", ourVis(l, p.base)); });
                OVERS.forEach(function (o) { if (map.getLayer(o.id)) map.setLayoutProperty(o.id, "visibility", p.over[o.id] ? "visible" : "none"); });
            };
        });
    }
    /**
     * 출처 칸 - 우리 지도일 때는 그 지도 파일 출처(© OpenMapTiles © OpenStreetMap contributors)가 이미 나와 "© OpenStreetMap contributors" 를 따로 붙이지 않음
     * (2026-11-24 홍TV님: 우리 지도를 고르면 두 번 나왔음 - 기록 보기 trip.js 와 같게). 다른 바탕일 때는 늘 붙임(CLAUDE.md). 바탕을 바꿀 때마다 새로 닮.
     */
    var attribCtl = null;
    function attrib(ours) {
        if (attribCtl) map.removeControl(attribCtl);
        attribCtl = new maplibregl.AttributionControl({ compact: true, customAttribution: ours ? undefined : "© OpenStreetMap contributors" });
        map.addControl(attribCtl, "bottom-right");
        if (phone()) foldAttrib();   // 바탕을 바꿔 새로 단 출처도 폰에서는 접음(점검 14차 C8 - 2026-11-02 에 고친 것이 바탕 바꾸기에서 다시 펼쳐졌음)
    }
    /** 폰(600px 밑) - 출처를 ⓘ 로 접어 둠(누르면 펼쳐짐 - 따라가기 foldAttrib 와 같게, 2026-11-02 홍TV님 점검: 처음에 두 줄로 펼쳐져 지도 10% 를 가렸음). PC 는 그대로. */
    function phone() { return !!(window.matchMedia && window.matchMedia("(max-width: 599px)").matches); }
    function foldAttrib() { var a = document.querySelector("#map .maplibregl-ctrl-attrib"); if (a) a.classList.remove("maplibregl-compact-show"); }
    var cfgVw = false;
    var EMPTY = { type: "FeatureCollection", features: [] };
    function startMap() {
        if (!window.maplibregl) { msg("지도를 띄우지 못했습니다(그래프 · 도구는 됩니다).", 6000); return; }
        mapCfgP.then(function (j) {
            var cfg = { demUrl: j.demUrl || "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", vworldKey: j.vworldKey || null };
            hasSat = cfgVw = !!cfg.vworldKey;   // 바탕 고름(mapPref)이 먼저 앎
            demUrl = cfg.demUrl;
            map = new maplibregl.Map({ container: "map", style: style(cfg), center: [127.8, 36.3], zoom: 6.2, locale: RF.mapLocale(), attributionControl: false, dragRotate: false, pitchWithRotate: false });
            map.touchZoomRotate.disableRotation();
            if (ourStyle) map.on("styleimagemissing", function (e) { RFMap.iconImage(map, e.id); });   // 우리 지도 아이콘(봉우리 · 대피소 · 역 등)
            attrib(mapPref().base === "rf");
            if (phone()) {   // 처음 그릴 때 펼쳐지는 것도 다시 접음
                map.once("styledata", foldAttrib);
                map.once("load", foldAttrib);
            }
            map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
            map.addControl(new maplibregl.ScaleControl({ maxWidth: 100 }), "bottom-left");
            // 바탕 타일을 다 받기 전에(지형 타일이 늦거나 막혀도) 선부터 - "load" 는 타일까지 기다려 몇 초 늦었음
            var init = function () {
                if (mapOk) return;
                try { map.addSource("others", { type: "geojson", data: EMPTY }); } catch (e) { return; }   // 바탕 글을 아직 못 읽음 - 다음 신호에
                map.addSource("sel", { type: "geojson", data: EMPTY });
                map.addSource("cut", { type: "geojson", data: EMPTY });
                map.addSource("pts", { type: "geojson", data: EMPTY });
                map.addLayer({ id: "others", type: "line", source: "others", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "c"], "line-width": 3, "line-opacity": 0.85 } });
                map.addLayer({ id: "sel-case", type: "line", source: "sel", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#000", "line-width": 8, "line-opacity": 0.45 } });
                map.addLayer({ id: "sel", type: "line", source: "sel", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#38d9ea", "line-width": 5 } });
                map.addLayer({ id: "cut", type: "line", source: "cut", paint: { "line-color": "#ffffff", "line-width": 5, "line-dasharray": [1.2, 1] } });
                map.addLayer({ id: "pts", type: "circle", source: "pts", paint: { "circle-radius": 7, "circle-stroke-width": 2, "circle-stroke-color": "#fff",
                    "circle-color": ["match", ["get", "k"], "s", "#2ecc71", "e", "#ff4d4f", "h", "#ffd43b", "#ffffff"] } });
                map.addSource("verts", { type: "geojson", data: EMPTY });
                map.addSource("draft", { type: "geojson", data: EMPTY });
                map.addLayer({ id: "draft", type: "line", source: "draft", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#ffd43b", "line-width": 5 } });
                map.addLayer({ id: "verts", type: "circle", source: "verts", paint: { "circle-radius": ["case", ["==", ["get", "on"], 1], 8, 5], "circle-color": ["case", ["==", ["get", "on"], 1], "#ff4d4f", "#ffffff"],
                    "circle-stroke-width": 1.5, "circle-stroke-color": "#0b3d45" } });
                map.on("click", "others", function (e) { if (drawing) return; var i = e.features[0] && e.features[0].properties.i; if (i != null) pick(+i, true); });
                // 점 고치기 - 점을 끌어 옮김(마우스 · 손가락), 누르면 고른 점
                var down = function (e) {
                    if (!preview || !preview.pts || !e.features || !e.features.length) return;
                    e.preventDefault();
                    dragI = +e.features[0].properties.i;
                    moved = false;
                    pickedI = dragI;
                    map.dragPan.disable();
                };
                map.on("mousedown", "verts", down);
                map.on("touchstart", "verts", function (e) { if (e.points && e.points.length === 1) down(e); });
                var dragDraw = 0;
                var move = function (e) {
                    if (dragI == null) return;
                    var c = cur();
                    if (!moved) { push(); c.track = c.track.slice(); moved = true; }   // 처음 움직일 때만 되돌리기에 남김(누르기만 하면 고르기)
                    var p = c.track[dragI];
                    c.track[dragI] = [e.lngLat.lat, e.lngLat.lng, p[2], p[3]];
                    // 그리기는 한 프레임에 한 번(점검 19차 W4 - 마우스 · 손가락이 움직일 때마다 길 전체를 다시 만들어 큰 GPX 에서 버벅였음)
                    if (!dragDraw) dragDraw = requestAnimationFrame(function () {
                        dragDraw = 0;
                        var t = cur().track;
                        map.getSource("sel").setData(line(t));
                        map.getSource("verts").setData(verts(t));
                    });
                };
                map.on("mousemove", move);
                map.on("touchmove", move);
                var up = function () { if (dragI == null) return; dragI = null; cancelAnimationFrame(dragDraw); dragDraw = 0; map.dragPan.enable(); draw(false); ptsInfo(); };
                map.on("mouseup", up);
                map.on("touchend", up);
                map.on("mouseenter", "verts", function () { map.getCanvas().style.cursor = "grab"; });
                map.on("mouseleave", "verts", function () { map.getCanvas().style.cursor = ""; });
                map.on("click", function (e) { if (drawing && !drawing.finishing) addWaypoint([e.lngLat.lat, e.lngLat.lng]); });
                map.on("mouseenter", "others", function () { map.getCanvas().style.cursor = "pointer"; });
                map.on("mouseleave", "others", function () { map.getCanvas().style.cursor = ""; });
                mapOk = true;
                // 점이 4,000 넘는 길은 점 고치기 점을 화면 안 것만 그려서, 지도를 옮기면 그 자리 점을 새로(점검 11차 - 옮긴 곳에서 점을 못 잡았음)
                if (!map._vertsMove) { map._vertsMove = true; map.on("moveend", function () { var c = cur(); if (preview && preview.pts && c && c.track.length > 4000) map.getSource("verts").setData(verts(c.track)); }); }
                draw(true);
            };
            map.on("style.load", init);
            map.on("styledata", init);
            map.on("load", init);
            init();   // 바탕을 글로 넣어 이미 준비됐을 수 있음
            $("layer").hidden = false;
            $("layer").onclick = function () {
                var m = $("mapMenu");
                m.hidden = !m.hidden;
                if (!m.hidden) mapMenu();
            };
        });
    }
    function line(t, props) { return { type: "Feature", properties: props || {}, geometry: { type: "LineString", coordinates: t.map(function (p) { return [p[1], p[0]]; }) } }; }
    function point(p, k) { return { type: "Feature", properties: { k: k }, geometry: { type: "Point", coordinates: [p[1], p[0]] } }; }
    /** 점 고치기 점들 - 고른 점(pickedI)은 빨갛게. 점이 아주 많으면(4,000 넘게) 화면 안 것만. */
    function verts(t) {
        var b = t.length > 4000 && mapOk ? map.getBounds() : null, fs = [];
        t.forEach(function (p, i) {
            if (b && !b.contains([p[1], p[0]])) return;
            fs.push({ type: "Feature", properties: { i: i, on: i === pickedI ? 1 : 0 }, geometry: { type: "Point", coordinates: [p[1], p[0]] } });
        });
        return { type: "FeatureCollection", features: fs };
    }
    function fit(t) {
        if (!mapOk || !t || t.length < 2) return;
        // 2026-11-01 점검: Math.min.apply 는 점이 6만 개 남짓 넘으면 사파리에서 RangeError(인자 수 한도) - 한 번 돌며 셈
        var w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
        for (var i = 0; i < t.length; i++) {
            if (t[i][1] < w) w = t[i][1];
            if (t[i][1] > e) e = t[i][1];
            if (t[i][0] < s) s = t[i][0];
            if (t[i][0] > n) n = t[i][0];
        }
        map.fitBounds([[w, s], [e, n]],
            { padding: { top: 50, bottom: 40, left: 40, right: 50 }, duration: 400, maxZoom: 16 });
    }

    // ---- 그리기(목록 · 지도 · 요약 · 그래프)
    /** 처음 · 끝 · 표시 · 그래프 손가락 자리 점만 다시 - 그래프 위에서 손가락을 움직일 때는 이것만(점검 11차 C10: 모든 길 통계 · 선을 다시 만들었음). */
    function drawPts() {
        if (!mapOk) return;
        var c = cur(), keep = c ? (preview ? preview.keep : c.track) : null, fs = [];
        if (keep && keep.length) { fs.push(point(keep[0], "s")); fs.push(point(keep[keep.length - 1], "e")); }
        if (preview && preview.mark) fs.push(point(preview.mark, "m"));
        if (hoverAt) fs.push(point(hoverAt, "h"));
        map.getSource("pts").setData({ type: "FeatureCollection", features: fs });
    }
    function draw(refit) {
        var box = $("list");
        box.textContent = "";
        tracks.forEach(function (x, i) {
            var it = document.createElement("div"), dot = document.createElement("i"), b = document.createElement("b"), sp = document.createElement("span");
            it.className = "it" + (i === sel ? " on" : "");
            it.tabIndex = 0;
            dot.style.background = i === sel ? "#38d9ea" : x.color;
            b.textContent = x.name;
            sp.textContent = km(RF.trackStats(x.track).dist) + " km";
            // 줄마다 ✕ - 목록에서 빼기(2026-11-21 홍TV님 "✕ 단추 좋아" - 고치기 칸 맨 아래 🗑 를 찾기 어려웠음). 줄 고르기와 겹치지 않게 stopPropagation
            var x0 = document.createElement("button");
            x0.type = "button"; x0.className = "x"; x0.textContent = "✕"; x0.title = "목록에서 빼기"; x0.setAttribute("aria-label", x.name + " 목록에서 빼기");
            x0.onclick = function (e) { e.stopPropagation(); removeAt(i); };
            x0.onkeydown = function (e) { e.stopPropagation(); };
            it.appendChild(dot); it.appendChild(b); it.appendChild(sp); it.appendChild(x0);
            it.onclick = function () { pick(i, true); };
            it.onkeydown = function (e) { if (e.key === "Enter") pick(i, true); };
            box.appendChild(it);
        });
        var c = cur();
        $("selSec").hidden = $("toolSec").hidden = $("saveSec").hidden = !c;
        toolsOff(!c);
        if (!c) $("name").value = "";   // 마지막 길을 뺀 뒤 이름이 남지 않게(2026-11-16 PC 확인)
        if (c) {
            if (document.activeElement !== $("name")) $("name").value = c.name;
            var st = RF.trackStats(c.track);
            $("stats").innerHTML = "";
            [["거리", km(st.dist) + " km"], ["오르막 · 내리막", st.hasEle ? st.up + " m · " + st.down + " m" : "높이 없음"], ["걸린 시간", st.ms ? hms(st.ms) : "시각 없음"], ["점", RF.num(st.n) + "개"]].forEach(function (r) {
                var tr = document.createElement("tr"), a = document.createElement("td"), b = document.createElement("td");
                a.textContent = r[0]; b.textContent = r[1]; tr.appendChild(a); tr.appendChild(b);
                $("stats").appendChild(tr);
            });
            profile();
        }
        if (mapOk) {
            map.getSource("others").setData({ type: "FeatureCollection", features: tracks.map(function (x, i) { return i === sel ? null : line(x.track, { c: x.color, i: i }); }).filter(Boolean) });
            var keep = c ? (preview ? preview.keep : c.track) : null;
            map.getSource("sel").setData(keep && keep.length > 1 ? line(keep) : EMPTY);
            map.getSource("cut").setData(preview && preview.cut ? { type: "FeatureCollection", features: preview.cut.filter(function (t) { return t.length > 1; }).map(function (t) { return line(t); }) } : EMPTY);
            drawPts();
            map.getSource("verts").setData(preview && preview.pts && c ? verts(c.track) : EMPTY);
            if (refit && c) fit(c.track);
        }
    }

    // 높이 그래프 - 거리(가로) · 높이(세로), 자르기 · 나누기 미리보기는 자를 쪽을 어둡게
    var profPts = null;
    function profile() {
        var cv = $("prof"), c = cur(), dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 360, H = cv.clientHeight || 130;
        cv.width = W * dpr; cv.height = H * dpr;
        var g = cv.getContext("2d");
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, W, H);
        if (!c) return;
        var t = c.track, cum = [0];
        for (var i = 1; i < t.length; i++) cum.push(cum[i - 1] + RF.distM(t[i - 1][0], t[i - 1][1], t[i][0], t[i][1]));
        var total = cum[cum.length - 1] || 1, es = t.map(function (p) { return p[3]; }).filter(function (e) { return e != null; });
        profPts = { cum: cum, total: total };
        var L = 34, R = 6, T = 8, B = 18;
        g.font = "11px Arial";
        g.fillStyle = "#9aa6b4";
        if (!es.length) { g.fillText("이 길에는 높이가 없습니다(코스가 되면 지형 높이로 매김)", L, H / 2); }
        else {
            var lo = Infinity, hi = -Infinity;   // apply 대신 돌며 셈(긴 GPX 에서 RangeError, 2026-11-01 점검)
            for (var k = 0; k < es.length; k++) { if (es[k] < lo) lo = es[k]; if (es[k] > hi) hi = es[k]; }
            if (hi - lo < 20) { hi += 10; lo -= 10; }
            var X = function (d) { return L + (W - L - R) * d / total; }, Y = function (e) { return T + (H - T - B) * (1 - (e - lo) / (hi - lo)); };
            g.beginPath();
            var started = false;
            t.forEach(function (p, k) { if (p[3] == null) return; if (!started) { g.moveTo(X(cum[k]), Y(p[3])); started = true; } else g.lineTo(X(cum[k]), Y(p[3])); });
            g.strokeStyle = "#38d9ea"; g.lineWidth = 2; g.stroke();
            g.lineTo(X(total), H - B); g.lineTo(X(0), H - B); g.closePath();
            g.fillStyle = "rgba(56,217,234,0.15)"; g.fill();
            g.fillStyle = "#9aa6b4";
            g.fillText(Math.round(hi) + "m", 2, T + 9);
            g.fillText(Math.round(lo) + "m", 2, H - B);
        }
        g.fillStyle = "#9aa6b4";
        g.fillText("0", L, H - 4);
        g.fillText(km(total) + " km", W - R - 46, H - 4);
        if (preview && preview.dim) {   // 자를 쪽 어둡게
            var Xd = function (d) { return L + (W - L - R) * d / total; };
            g.fillStyle = "rgba(0,0,0,0.55)";
            preview.dim.forEach(function (r) { g.fillRect(Xd(r[0]), 0, Xd(r[1]) - Xd(r[0]), H - B); });
        }
        if (preview && preview.markD != null) { var xm = L + (W - L - R) * preview.markD / total; g.fillStyle = "#fff"; g.fillRect(xm - 1, 0, 2, H - B); }
    }
    function profHover(e) {
        var c = cur(), cv = $("prof");
        if (!c || !profPts) return;
        var r = cv.getBoundingClientRect(), x = (e.touches ? e.touches[0].clientX : e.clientX) - r.left, L = 34, R = 6;
        var d = Math.max(0, Math.min(1, (x - L) / (r.width - L - R))) * profPts.total, k = 0;
        while (k < profPts.cum.length - 1 && profPts.cum[k] < d) k++;
        hoverAt = c.track[k];
        drawPts();
        var p = c.track[k];
        $("profTip").textContent = km(profPts.cum[k]) + " km" + (p[3] != null ? " · 높이 " + Math.round(p[3]) + " m" : "") + (p[2] != null ? " · " + new Date(p[2]).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" }) : "");
    }
    $("prof").addEventListener("mousemove", profHover);
    $("prof").addEventListener("touchmove", function (e) { profHover(e); e.preventDefault(); }, { passive: false });
    $("prof").addEventListener("mouseleave", function () { hoverAt = null; drawPts(); });

    function pick(i, refit) {
        if (preview) closeTool();
        sel = i;
        hoverAt = null;
        draw(refit);
    }
    /** src - 길 출처(💾 코스 GPX 머리 · 안내도 코스 번호 - 2026-12-04 홍TV님, 올리기 창 "길 출처" 칸에 미리). 나누기는 그대로, 잇기는 합침(RF.mergeSource). */
    function add(name, track, src) {
        tracks.push({ name: String(name || "GPX").slice(0, 60), track: track, color: COLORS[tracks.length % COLORS.length], src: src || "" });
        sel = tracks.length - 1;
        markWork();
    }
    /** 순수 함수 - 두 길이 같은가(점 수 · 처음 · 가운데 · 끝 자리가 같음). */
    function sameTrack(a, b) {
        if (!a || !b || a.length !== b.length || a.length < 2) return false;
        return [0, a.length >> 1, a.length - 1].every(function (i) { return +a[i][0] === +b[i][0] && +a[i][1] === +b[i][1]; });
    }
    /**
     * 같은 길이 이미 목록에 있으면 그것을 고르기만(점검 14차 C7 - 되살린 작업에 기록 · 안내도 · 넘겨받은 GPX 가 한 번 더 들어갔음), 없으면 넣음.
     * 이미 있었으면 true.
     */
    function addOnce(name, track, src) {
        for (var i = 0; i < tracks.length; i++) if (sameTrack(tracks[i].track, track)) { sel = i; return true; }
        add(name, track, src);
        return false;
    }

    // ---- 열기: 파일 · 끌어다 놓기 · 내 기록(IndexedDB rf-records - 따라가기와 같은 저장소)
    function readFiles(files) {
        var list = Array.prototype.slice.call(files || []).filter(function (f) { return /\.gpx$/i.test(f.name) || /xml|gpx/.test(f.type); });
        if (!list.length) { msg("GPX 파일을 골라 주세요."); return; }
        var n0 = tracks.length;
        Promise.all(list.map(function (f) { return f.text().then(function (txt) { return { f: f, txt: txt }; }); })).then(function (rs) {
            rs.forEach(function (r) {   // 고른 차례대로(먼저 읽힌 차례 아님)
                // 이름이 비었거나 "GPX" 뿐이면(두루누비 - 2026-10-31 PC) 파일 이름으로
                try { var gs = RF.gpxSource(r.txt); RF.gpxTracks(r.txt).forEach(function (x, k, all) { var base = r.f.name.replace(/\.gpx$/i, ""); add(!x.name || /^gpx(\s*\d+)?$/i.test(x.name.trim()) ? base + (all.length > 1 ? " " + (k + 1) : "") : x.name, x.track, gs); }); }
                catch (e) { msg(r.f.name + ": " + e.message, 6000); }
            });
            if (tracks.length > n0) { msg("길 " + (tracks.length - n0) + "개를 열었습니다."); draw(true); }
        });
    }
    $("openBtn").onclick = function () { $("file").value = ""; $("file").click(); };
    $("file").onchange = function () { readFiles(this.files); };
    var mw = $("mapWrap"), depth = 0;
    mw.addEventListener("dragenter", function (e) { e.preventDefault(); depth++; mw.classList.add("over"); });
    mw.addEventListener("dragover", function (e) { e.preventDefault(); });
    mw.addEventListener("dragleave", function () { if (--depth <= 0) { depth = 0; mw.classList.remove("over"); } });
    mw.addEventListener("drop", function (e) { e.preventDefault(); depth = 0; mw.classList.remove("over"); readFiles(e.dataTransfer && e.dataTransfer.files); });

    var myRecords = RF.myRecords;   // 따라가기 IndexedDB + localStorage(못 쓰는 기기) - 기록 보기와 같은 읽기(점검 14차 F2: 전에는 IndexedDB 만 봐 localStorage 에만 있는 기기에서 못 찾음)
    $("recBtn").onclick = function () {
        myRecords().then(function (recs) {
            recs = recs.filter(function (r) { return r && Array.isArray(r.track) && r.track.length > 1; });
            if (!recs.length) { msg("이 기기(브라우저)에 내 기록이 없습니다. 기록이 있는 폰이면 그 폰에서 여세요.", 6000); return; }
            var wrap = document.createElement("div");
            wrap.setAttribute("role", "dialog");
            wrap.style.cssText = "position:fixed;inset:0;z-index:40;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:12px";
            var box = document.createElement("div");
            box.style.cssText = "background:#1a212b;border-radius:14px;padding:14px;width:min(460px,100%);max-height:85vh;overflow:auto";
            box.innerHTML = "<b>📒 내 기록에서 열기</b>";
            recs.forEach(function (r) {
                var b = document.createElement("button"), d = new Date(r.start);
                b.className = "b";
                b.style.cssText = "display:block;width:100%;text-align:left;margin-top:8px;padding:8px 10px";
                b.textContent = d.getFullYear() + "." + (d.getMonth() + 1) + "." + d.getDate() + " · " + String(r.name || "기록").replace(/^.* · (?=.* · )/, "") + " · " + km(RF.trackStats(r.track).dist) + " km";
                b.onclick = function () {
                    addOnce(r.name || "기록", r.track.map(function (p) { return [p[0], p[1], p[2] != null ? p[2] : null, p[3] != null ? p[3] : null]; }));
                    wrap.remove();
                    draw(true);
                };
                box.appendChild(b);
            });
            var x = document.createElement("button");
            x.className = "b"; x.style.cssText = "display:block;width:100%;margin-top:12px"; x.textContent = "닫기";
            x.onclick = function () { wrap.remove(); };
            box.appendChild(x);
            wrap.appendChild(box);
            wrap.addEventListener("click", function (e) { if (e.target === wrap) wrap.remove(); });
            document.body.appendChild(wrap);
        });
    };

    // ---- 고치기
    $("name").addEventListener("input", function () { var c = cur(); if (c) { c.name = this.value.slice(0, 60); var it = $("list").children[sel]; if (it) it.querySelector("b").textContent = c.name; } });
    $("name").addEventListener("change", function () { draw(false); markWork(); });

    function closeTool() { preview = null; pickedI = null; dragI = null; if (mapOk) map.dragPan.enable(); $("toolBox").textContent = ""; draw(false); }
    function ptsInfo() {
        var box = $("toolBox"), c = cur(), el = box.querySelector(".pinfo");
        if (!el || !c) return;
        el.textContent = "점 " + RF.num(c.track.length) + "개 · " + km(RF.trackStats(c.track).dist) + " km" + (pickedI != null ? " · 고른 점 " + (pickedI + 1) + "번째" : "");
        box.querySelector(".pdel").disabled = pickedI == null;
    }
    /**
     * 거리 밀대 - 양옆 − · ＋ 단추는 한 칸(step, 10m)씩(2026-11-15 홍TV님 "미세하게 조정이 안 돼네" - 36km 길은 밀대 1px 이 100m 넘어 원하는 자리에 못 맞췄음).
     * 단추는 밀대에 input 을 보내 미리 보기가 그대로 따라옴(nudgeWire).
     */
    function slider(label, max, step, cls) {
        return '<label class="sl">' + label + ' <b class="' + cls + 'v"></b><span class="slrow">'
            + '<button type="button" class="b nud" data-for="' + cls + '" data-d="-1" aria-label="' + label + ' ' + step + 'm 줄이기">−</button>'
            + '<input type="range" class="' + cls + '" min="0" max="' + max + '" step="' + step + '" value="0">'
            + '<button type="button" class="b nud" data-for="' + cls + '" data-d="1" aria-label="' + label + ' ' + step + 'm 늘리기">＋</button></span></label>';
    }
    function nudgeWire(box) {
        Array.prototype.forEach.call(box.querySelectorAll(".nud"), function (b) {
            b.onclick = function (e) {
                e.preventDefault();
                var inp = box.querySelector("input." + b.getAttribute("data-for"));
                if (!inp) return;
                inp.value = Math.min(+inp.max, Math.max(0, +inp.value + +b.getAttribute("data-d") * +inp.step));
                inp.dispatchEvent(new Event("input"));
            };
        });
    }
    function toolButtons(okText) {
        return '<div class="row" style="margin-top:8px"><button class="b tno" type="button">취소</button><button class="b main tok" type="button">' + okText + '</button></div>';
    }
    function openTool(kind) {
        var c = cur();
        if (!c) return;
        var box = $("toolBox"), st = RF.trackStats(c.track), total = st.dist, step = 10, max = Math.max(0, Math.floor(total / step) * step);
        preview = null;
        if (kind === "pts") {
            pickedI = null;
            box.innerHTML = '<p class="tip">흰 점을 끌어 옮기세요(PC 마우스 · 폰 손가락). 점을 누르면 빨간 점이 되고 아래 단추로 뺄 수 있습니다. 점이 많으면 지도를 확대해서.</p>'
                + '<p class="pinfo tip" style="color:#eef2f7"></p><div class="row" style="margin-top:8px"><button class="b pdel" type="button" disabled>고른 점 빼기</button><button class="b main tno" type="button">끝내기</button></div>';
            preview = { pts: true };
            box.querySelector(".pdel").onclick = function () {
                if (pickedI == null || c.track.length <= 2) return;
                push();
                c.track = c.track.slice(0, pickedI).concat(c.track.slice(pickedI + 1));
                pickedI = null;
                draw(false);
                ptsInfo();
            };
            draw(false);
            ptsInfo();
            if (mapOk && map.getZoom() < 14) fit(c.track);
            box.querySelector(".tno").onclick = function () { pickedI = null; closeTool(); draw(false); };
            return;
        } else if (kind === "mid") {
            box.innerHTML = '<p class="tip">흰 점선 부분을 뺍니다. 빼고 곧게 이을지, 둘로 나눌지 고르세요.</p>' + slider("뺄 곳 처음", max, step, "m0") + slider("뺄 곳 끝", max, step, "m1")
                + '<label class="sl"><input type="radio" name="mm" class="mj" checked> 빼고 곧게 잇기</label><label class="sl"><input type="radio" name="mm" class="ms"> 빼고 둘로 나누기</label><p class="mkept tip" style="font-weight:bold;color:#eef2f7"></p>' + toolButtons("빼기");
            var m0 = box.querySelector(".m0"), m1 = box.querySelector(".m1");
            m0.value = Math.round(max * 0.4 / step) * step;
            m1.value = Math.round(max * 0.6 / step) * step;
            var upd4 = function (e) {
                if (+m1.value <= +m0.value) { if (e && e.target === m1) m0.value = Math.max(0, +m1.value - step); else m1.value = Math.min(max, +m0.value + step); }
                var r = RF.cutMiddle(c.track, +m0.value, +m1.value), joinIt = box.querySelector(".mj").checked;
                box.querySelector(".m0v").textContent = km(+m0.value) + " km";
                box.querySelector(".m1v").textContent = km(+m1.value) + " km";
                // 앞 · 뒤 토막은 차례대로 이어진 머리 · 꼬리(cutMiddle) - 가운데는 그 사이 조각(점검 11차 C9: indexOf 로 걸러 점 수의 제곱, 5만 점에 0.5초)
                var midTrack = c.track.slice(r.a.length, c.track.length - r.b.length);
                var keep = joinIt ? r.a.concat(r.b) : r.a.length ? r.a : r.b;
                box.querySelector(".mkept").textContent = (joinIt ? "남는 길 " + km(RF.trackStats(keep).dist) + " km" : "앞 " + km(RF.trackStats(r.a).dist) + " km · 뒤 " + km(RF.trackStats(r.b).dist) + " km");
                preview = { keep: keep, cut: [midTrack.length ? [r.a[r.a.length - 1] || midTrack[0]].concat(midTrack, [r.b[0] || midTrack[midTrack.length - 1]]) : []].concat(joinIt ? [] : [r.b]),
                    dim: [[+m0.value, +m1.value]], res: { a: r.a, b: r.b, join: joinIt } };
                box.querySelector(".tok").disabled = joinIt ? keep.length < 2 : !(r.a.length && r.b.length);
                draw(false);
            };
            m0.oninput = m1.oninput = upd4;
            box.querySelector(".mj").onchange = box.querySelector(".ms").onchange = upd4;
            upd4();
            box.querySelector(".tok").onclick = function () {
                var r = preview && preview.res;
                if (!r) return;
                push();
                if (r.join) c.track = r.a.concat(r.b);
                else { c.track = r.a; tracks.splice(sel + 1, 0, { name: (c.name + " (뒤)").slice(0, 60), track: r.b, color: COLORS[tracks.length % COLORS.length], src: c.src || "" }); }
                closeTool();
                msg(r.join ? "가운데를 빼고 이었습니다." : "가운데를 빼고 둘로 나눴습니다.");
                draw(true);
            };
        } else if (kind === "trim") {
            box.innerHTML = '<p class="tip">파란 선만 남습니다. 흰 점선 · 그래프의 어두운 쪽이 잘려 나갑니다.</p>' + slider("앞에서", max, step, "t0") + slider("뒤에서", max, step, "t1") + '<p class="tkept tip" style="font-weight:bold;color:#eef2f7"></p>' + toolButtons("자르기");
            var t0 = box.querySelector(".t0"), t1 = box.querySelector(".t1");
            var upd = function (e) {
                if (+t0.value + +t1.value > total - step) { if (e && e.target === t0) t0.value = Math.max(0, total - step - t1.value); else t1.value = Math.max(0, total - step - t0.value); }
                var r = RF.trimTrack(c.track, +t0.value, +t1.value);
                box.querySelector(".t0v").textContent = km(+t0.value) + " km";
                box.querySelector(".t1v").textContent = km(+t1.value) + " km";
                box.querySelector(".tkept").textContent = "남는 길 " + km(r.kept) + " / " + km(total) + " km";
                preview = { keep: r.track, cut: r.track.length ? [c.track.slice(0, r.from + 1), c.track.slice(r.to)] : [c.track], dim: [[0, +t0.value], [total - +t1.value, total]], res: r };
                box.querySelector(".tok").disabled = r.track.length < 2;
                draw(false);
            };
            t0.oninput = t1.oninput = upd;
            upd();
            box.querySelector(".tok").onclick = function () { if (!preview || preview.res.track.length < 2) return; push(); c.track = preview.res.track; closeTool(); msg("잘랐습니다. ↶ 되돌리기로 되돌릴 수 있습니다."); draw(true); };
        } else if (kind === "split") {
            box.innerHTML = '<p class="tip">흰 점(그래프의 흰 줄)에서 둘로 나눕니다. 뒤쪽은 목록에 새 길로 들어갑니다.</p>' + slider("나눌 자리", max, step, "sp") + toolButtons("나누기");
            var sp = box.querySelector(".sp");
            sp.value = Math.round(max / 2 / step) * step;
            var upd2 = function () {
                var r = RF.splitTrack(c.track, +sp.value);
                box.querySelector(".spv").textContent = km(+sp.value) + " km";
                preview = r ? { keep: r[0], cut: [r[1]], mark: r[1][0], markD: +sp.value, res: r } : { res: null };
                box.querySelector(".tok").disabled = !r;
                draw(false);
            };
            sp.oninput = upd2;
            upd2();
            box.querySelector(".tok").onclick = function () {
                if (!preview || !preview.res) return;
                push();
                var r = preview.res, at = sel;
                c.track = r[0];
                tracks.splice(at + 1, 0, { name: (c.name + " (뒤)").slice(0, 60), track: r[1], color: COLORS[(tracks.length) % COLORS.length], src: c.src || "" });
                sel = at;
                closeTool();
                msg("둘로 나눴습니다(뒤쪽은 목록 바로 아래).");
                draw(true);
            };
        } else if (kind === "join") {
            // 네 가지 끝 짝 가운데 가까운 쪽으로 저절로(RF.joinPlan - 2026-11-16 홍TV님 "잇기가 되는 것이 있고 안 되는 것이 있어"), 가까운 길이 맨 위
            var plans = tracks.map(function (x, i) { return i === sel ? null : { i: i, p: RF.joinPlan(c.track, x.track) }; }).filter(Boolean)
                .sort(function (x, y) { return x.p.gap - y.p.gap; });
            if (!plans.length) { box.innerHTML = '<p class="tip">이을 다른 길이 없습니다. GPX 를 하나 더 열어 주세요.</p>'; return; }
            var gapText = function (g) { return g < 1000 ? Math.round(g) + " m" : km(g) + " km"; };
            box.innerHTML = '<p class="tip">고른 길에 다른 길을 이어 붙입니다(이은 길은 목록에서 빠짐). 가까운 끝끼리 저절로 맞추고(필요하면 붙일 길을 뒤집거나 앞에), 두 끝이 ' + RF.JOIN_GAP_M + 'm 안이어야 이을 수 있습니다(곧은 선이 산을 가로지르지 않게).</p>'
                + '<label class="sl">붙일 길 <select class="jw b" style="width:100%">' + plans.map(function (x) {
                    return '<option value="' + x.i + '">' + tracks[x.i].name.replace(/[<&]/g, "") + " (" + gapText(x.p.gap) + (x.p.gap > RF.JOIN_GAP_M ? " - 멀어서 안 됨" : "") + ")</option>";
                }).join("") + '</select></label><p class="jgap tip"></p>' + toolButtons("잇기");
            var jw = box.querySelector(".jw");
            var HOW = { "ab": "고른 길 뒤에", "ab~": "붙일 길을 뒤집어 고른 길 뒤에", "ba": "고른 길 앞에", "b~a": "붙일 길을 뒤집어 고른 길 앞에" };
            var farText = function (g) {
                return "이을 수 없습니다 - 두 길의 가장 가까운 끝끼리도 " + gapText(g) + " 떨어져 있습니다(끝끼리 " + RF.JOIN_GAP_M + "m 안이어야 이음, 곧은 선이 산을 가로지르지 않게). "
                    + "붙일 길이 고른 길 가운데에 닿으면 ÷ 나누기를 먼저 하거나 ✏️ 지도에 새 길 그리기로 사이 길을 그린 뒤 이어 주세요.";
            };
            var upd3 = function () {
                var pl = RF.joinPlan(c.track, tracks[+jw.value].track), far = pl.gap > RF.JOIN_GAP_M;   // 멀면 잇지 않음(2026-11-16 홍TV님 "이런 코스는 만들면 안 돼잖아" - 2km 곧은 선)
                var gp = box.querySelector(".jgap");
                gp.textContent = far ? "⚠ " + farText(pl.gap) : HOW[pl.how] + " 잇습니다(두 끝 사이 " + gapText(pl.gap) + ").";
                gp.style.color = far ? "#ffb3b3" : "";
                if (far) msg(farText(pl.gap), 9000);   // 고르는 순간에도 분명히(2026-11-16 홍TV님 "잇기가 안된다고 알림을 줘야지")
                preview = { keep: pl.track, res: tracks[+jw.value].track, far: far, gap: pl.gap };
                draw(false);
            };
            jw.onchange = upd3;
            upd3();
            box.querySelector(".tok").onclick = function () {
                if (!preview) return;
                if (preview.far) { msg(farText(preview.gap), 9000); return; }   // 단추는 눌리게 두고 왜 안 되는지 알림(꺼진 단추는 눌러도 반응이 없었음)
                push();
                var oi = +jw.value;
                c.track = preview.keep;
                c.src = RF.mergeSource(c.src, tracks[oi].src);   // 이은 길의 출처도 함께(2026-12-04 선자령 kmf 둘)
                tracks.splice(oi, 1);
                if (oi < sel) sel--;
                closeTool();
                msg("이었습니다.");
                draw(true);
            };
        }
        nudgeWire(box);
        box.querySelector(".tno").onclick = closeTool;
    }
    Array.prototype.forEach.call(document.querySelectorAll("[data-tool]"), function (b) { b.onclick = function () { openTool(b.getAttribute("data-tool")); }; });
    // 원점회귀로(2026-11-16 홍TV님: "이 화면에서도 원점 회귀할 수 있도록") - 출발 · 도착 한쪽이 지나온 길 위면 그 사이를 같은 길로 더 걸음(RF.loopTrack)
    $("loopBtn").onclick = function () {
        var c = cur(); if (!c) return;
        var r = RF.loopTrack(c.track);
        if (r.same) { msg("이미 출발과 도착이 같은 자리입니다(원점회귀)."); return; }
        if (!r.track) {
            msg("출발 · 도착이 지나온 길 위에 있지 않아 원점회귀로 만들 수 없습니다" + (isFinite(r.nearM) ? "(가장 가까운 곳 " + (r.nearM < 1000 ? r.nearM + " m" : km(r.nearM) + " km") + ")" : "")
                + ". 🔗 잇기나 ✏️ 그리기로 이어 주세요.", 7000);
            return;
        }
        push();
        c.track = r.track;
        closeTool();
        msg((r.at === "start" ? "도착 자리에서 출발하도록 앞에 " : "출발 자리로 돌아오도록 뒤에 ") + (r.addM < 1000 ? r.addM + " m" : km(r.addM) + " km") + " 를 같은 길로 더했습니다. 잘못이면 ↶ 되돌리기.", 7000);
        draw(true);
    };
    // ✨ 점 줄이기(5m 안 모양 그대로) · ⛰ 높이 채우기(높이 없는 점에 지형 높이) - 올리기 전 다듬기(점검 11차 E6, 2026-11-16 홍TV님 "전부 작업해")
    $("simpBtn").onclick = function () {
        var c = cur(); if (!c) return;
        var t = RF.simplifyTrack(c.track, 5);
        if (t.length >= c.track.length) { msg("더 줄일 점이 없습니다(5m 안에서 모양이 같은 점이 없음)."); return; }
        push();
        var before = c.track.length;
        c.track = t;
        closeTool();
        msg("점을 " + RF.num(before) + "개 → " + RF.num(t.length) + "개로 줄였습니다(5m 안 모양 그대로). 잘못이면 ↶ 되돌리기.", 7000);
        draw(false);
    };
    $("eleBtn").onclick = function () {
        var c = cur(); if (!c) return;
        var miss = c.track.filter(function (p) { return p[3] == null; }).length;
        if (!miss) { msg("모든 점에 높이가 있습니다."); return; }
        var src = c, btn = $("eleBtn");
        btn.disabled = true;
        msg("지형 높이를 받는 중…", 20000);
        withEle(c.track).then(function (tr) {
            if (cur() !== src) return;
            var filled = src.track.map(function (p, i) { return p[3] != null ? p : [p[0], p[1], p[2], tr[i][3]]; });   // 시각 · 있던 높이는 그대로
            push();
            src.track = filled;
            msg("높이 없는 점 " + RF.num(miss) + "개에 지형 높이를 넣었습니다(AWS Terrain Tiles).", 6000);
            draw(false);
        }).catch(function (e) { msg("높이를 받지 못했습니다: " + (e && e.message || e), 6000); }).then(function () { btn.disabled = false; });
    };
    $("revBtn").onclick = function () { var c = cur(); if (!c) return; push(); c.track = RF.reverseTrack(c.track); closeTool(); msg("뒤집었습니다(출발 ↔ 도착)."); draw(false); };
    $("undoBtn").onclick = function () {
        var u = undo.pop();
        if (!u) { $("undoBtn").disabled = true; return; }
        tracks = u.list;
        sel = u.sel;
        $("undoBtn").disabled = !undo.length;
        markWork();
        closeTool();
        draw(true);
    };
    /** 목록에서 i 번째 길 빼기 - 고치기 칸 🗑 와 줄마다 ✕ 가 함께 씀. 뺀 길이 고른 길보다 앞이면 고른 자리를 한 칸 당김. */
    function removeAt(i) {
        var c = tracks[i];
        if (!c) return;
        ask("\"" + c.name + "\" 을(를) 목록에서 뺄까요? 파일 · 내 기록은 그대로입니다(↶ 되돌리기로 되살림).", { ok: "빼기" }).then(function (ok) {
            if (!ok) return;
            push();
            tracks.splice(i, 1);
            sel = !tracks.length ? -1 : i < sel ? sel - 1 : Math.min(sel, tracks.length - 1);
            closeTool();
            draw(true);
        });
    }
    $("delBtn").onclick = function () { if (cur()) removeAt(sel); };

    // ---- 지도에 새 길 그리기(3단계) - 찍은 점 사이를 OpenStreetMap 걷는 길로(이 브라우저가 Overpass 에 직접 물음 - 서버 주소가 막혀도 됨)
    /**
     * 우리 서버의 OSM 걷는 길(/api/walk-ways - routefly-batch 가 내 준 칸 파일, 2026-11-22 홍TV님 "방법 1 로 해"). 공용 Overpass 보다 먼저 -
     * 송산처럼 준비된 코스가 없는 산도 몇 초 안에 길을 따라 이음. 자료가 없으면(404 · 실패) 예전처럼 공용 Overpass(아래).
     * 둘레는 overpass() 와 같게(0.002° 칸), 서버 한도(0.06°)를 넘으면 바로 Overpass 로.
     */
    var localCache = {};
    function localWays(a, b, sig) {
        var pad = 0.004, r = function (v, up) { return (up ? Math.ceil(v / 0.002) : Math.floor(v / 0.002)) * 0.002; };
        var bb = [r(Math.min(a[1], b[1]) - pad * 1.25), r(Math.min(a[0], b[0]) - pad), r(Math.max(a[1], b[1]) + pad * 1.25, 1), r(Math.max(a[0], b[0]) + pad, 1)];
        if (bb[2] - bb[0] > 0.06 || bb[3] - bb[1] > 0.06) return Promise.reject(new Error("넓음"));
        var key = bb.map(function (v) { return v.toFixed(3); }).join(",");
        if (!localCache[key]) {
            localCache[key] = fetch("api/walk-ways?bbox=" + key, { headers: { Accept: "application/json" }, signal: sig }).then(function (res) {
                if (!res.ok) throw new Error("HTTP " + res.status);
                return res.json();
            }).then(function (j) { return (j && j.elements) || []; });
            localCache[key].catch(function () { delete localCache[key]; });
        }
        return localCache[key];
    }
    var OVERPASS = ["https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter"];
    var osmCache = {};
    function overpass(a, b, sig) {
        var pad = 0.004, s0 = Math.min(a[0], b[0]) - pad, n0 = Math.max(a[0], b[0]) + pad, w0 = Math.min(a[1], b[1]) - pad * 1.25, e0 = Math.max(a[1], b[1]) + pad * 1.25;
        // 0.002° 칸으로 맞춰 같은 둘레는 다시 묻지 않음
        var r = function (v, up) { return (up ? Math.ceil(v / 0.002) : Math.floor(v / 0.002)) * 0.002; };
        var bb = [r(s0), r(w0), r(n0, 1), r(e0, 1)].map(function (v) { return v.toFixed(3); }).join(",");
        if (osmCache[bb]) return osmCache[bb];
        var q = "[out:json][timeout:25];way[\"highway\"~\"^(" + RF.WALK_WAYS + ")$\"](" + bb + ");(._;>;);out body;";
        var tryAt = function (k) {
            if (sig && sig.aborted) return Promise.reject(new Error("멈춤"));   // 다 그림 · 점 빼기 · 오래 걸림(segment)
            if (k >= OVERPASS.length) return Promise.reject(new Error("OpenStreetMap 서버가 응답하지 않습니다"));
            var ctl = window.AbortController ? new AbortController() : null, timer = setTimeout(function () { if (ctl) ctl.abort(); }, 25000);
            if (sig && ctl) sig.addEventListener("abort", function () { ctl.abort(); });
            return fetch(OVERPASS[k], { method: "POST", body: "data=" + encodeURIComponent(q), headers: { "Content-Type": "application/x-www-form-urlencoded" }, signal: ctl ? ctl.signal : undefined })
                .then(function (res) { clearTimeout(timer); if (!res.ok) throw new Error("HTTP " + res.status); return res.json(); })
                .catch(function () { clearTimeout(timer); return tryAt(k + 1); });
        };
        osmCache[bb] = tryAt(0).then(function (j) { return j.elements || []; });
        osmCache[bb].catch(function () { delete osmCache[bb]; });
        return osmCache[bb];
    }
    /** 우리 서버 코스 선(/api/trails - 공단 · 산림청 · 두루누비 · OSM 코스)을 둘레 칸으로 받아 둠. */
    var trailCache = {};
    function ourTrails(a, b, sig) {
        var pad = 0.006, r = function (v, up) { return (up ? Math.ceil(v / 0.01) : Math.floor(v / 0.01)) * 0.01; };
        var bb = [r(Math.min(a[1], b[1]) - pad), r(Math.min(a[0], b[0]) - pad), r(Math.max(a[1], b[1]) + pad, 1), r(Math.max(a[0], b[0]) + pad, 1)];
        if (bb[2] - bb[0] > 0.2 || bb[3] - bb[1] > 0.2) return Promise.resolve([]);   // 서버 한도(0.2°) - 너무 멀리 찍으면 OSM 으로
        var key = bb.map(function (v) { return v.toFixed(2); }).join(",");
        if (!trailCache[key]) trailCache[key] = fetch("api/trails?bbox=" + key, { headers: { Accept: "application/json" }, signal: sig }).then(function (res) { return res.json(); })
            .then(function (j) { return (j && j.trails) || []; }).catch(function () { delete trailCache[key]; return []; });
        return trailCache[key];
    }
    /**
     * 두 점 사이 길 - ① 우리 코스 선(빠르고 막히지 않음) ② 우리 서버 OSM 걷는 길(/api/walk-ways, 2026-11-22) - 없을 때만 공용 OpenStreetMap(Overpass) ③ 곧은 선.
     * 2026-10-31 PC: 공용 Overpass 가 PC 에서도 시간 초과 · 429 였음. 여러 점을 빨리 찍어도 한 구간씩 차례로 물음(segQ).
     * 2026-11-02 홍TV님: 수백 km 떨어진 곳을 찍으면 "길 찾는 중…" 에 멈추고 "다 그림" 이 안 눌렸음 -
     *   곧은 거리가 SNAP_MAX_M 넘으면 묻지 않고 곧은 선, 한 구간 SNAP_WAIT_MS 넘게 걸리면 멈추고 곧은 선, 기다리는 구간은 "다 그림" · 점 빼기 · 그만으로 멈춤(ph.ctl).
     *   SNAP_MAX_M 은 우리 코스 선 서버 한도(api/trails 둘레 0.2° ≒ 20km)에 맞춤 - 더 넓으면 Overpass 도 큰 둘레를 받아야 해 느리고 무거움.
     */
    var segQ = Promise.resolve(), SNAP_MAX_M = 20000, SNAP_WAIT_MS = 15000;
    function tooFar(a, b) { return RF.distM(a[0], a[1], b[0], b[1]) > SNAP_MAX_M; }
    /** a → b 길 찾기. ph: 목록에 미리 넣은 자리(기다리는 동안 ph.ctl 로 멈춤). 답: { pts, straight?, via?, note?(알릴 글) }. */
    function segment(a, b, ph) {
        if (!drawing.snap) return Promise.resolve({ pts: [a, b], straight: true });
        if (tooFar(a, b)) return Promise.resolve({ pts: [a, b], straight: true, note: "멀어서 곧은 선으로 이었습니다(" + km(RF.distM(a[0], a[1], b[0], b[1])) + " km)." });
        var ctl = ph.ctl = window.AbortController ? new AbortController() : null, sig = ctl ? ctl.signal : undefined;
        var job = segQ.then(function () {
            if (sig && sig.aborted) return { pts: [a, b], straight: true };   // 차례를 기다리는 사이 멈춤
            var timer = 0, late = new Promise(function (done) {
                timer = setTimeout(function () { if (ctl) ctl.abort(); done({ pts: [a, b], straight: true, note: "길 찾기가 오래 걸려 곧은 선으로 이었습니다." }); }, SNAP_WAIT_MS);
            });
            return Promise.race([route(a, b, sig), late]).then(function (r) { clearTimeout(timer); return r; });
        });
        segQ = job.catch(function () { /* 다음 구간은 그대로 */ });
        return job;
    }
    function route(a, b, sig) {
        return ourTrails(a, b, sig).then(function (tr) {
            // 종류 - 자전거는 자전거 코스 선만, 등산 · 걷기는 자전거 코스를 빼고(2026-10-31 홍TV님 "버튼 더" - gpx.studio 의 Activity 처럼)
            var bike = $("kind").value === "bike";
            tr = tr.filter(function (t) { return bike ? t.kind === "bike" : t.kind !== "bike"; });
            var r = tr.length ? RF.osmRoute(RF.trailsToElements(tr), a, b, 150) : { error: "x" };
            if (!r.error) return { pts: [a].concat(r.pts, [b]), via: "routefly" };
            // 우리 서버 OSM 길 먼저 - 자료가 없을 때(404 · 실패)만 공용 Overpass. 자료는 있는데 길을 못 찾으면 같은 OSM 이라 바로 곧은 선
            return localWays(a, b, sig).then(function (el) {
                var o = RF.osmRoute(el, a, b, 200);
                if (o.error) return { pts: [a, b], straight: true, note: "곧은 선으로 이었습니다: " + o.error };
                return { pts: [a].concat(o.pts, [b]), via: "osm" };
            }, function () { return overpass(a, b, sig).then(function (el) {
                var o = RF.osmRoute(el, a, b, 200);
                if (o.error) return { pts: [a, b], straight: true, note: "곧은 선으로 이었습니다: " + o.error };
                return { pts: [a].concat(o.pts, [b]), via: "osm" };
            }, function (e) { return { pts: [a, b], straight: true, note: "곧은 선으로 이었습니다: " + e.message }; }); });
        });
    }
    /** 아직 길을 찾는 구간 수. */
    function waiting() { return drawing ? drawing.segs.filter(function (sg) { return sg && sg.wait; }).length : 0; }
    /** 기다리는 구간을 모두 멈춤(그 구간은 곧은 선으로 남음 - draftTrack). */
    function stopWaiting(d) {
        if (!d) return;
        d.segs.forEach(function (sg, i) {
            if (!sg || !sg.wait) return;
            if (sg.ctl) sg.ctl.abort();
            d.segs[i] = { pts: [d.wps[i], d.wps[i + 1]], straight: true };   // 늦게 온 답은 자리(ph)를 못 찾아 버려짐
        });
    }
    function drawPanel() {
        var box = $("drawBox");
        if (!drawing) { box.textContent = ""; $("mapWrap").classList.remove("drawing"); return; }
        $("mapWrap").classList.add("drawing");
        var dist = 0;
        drawing.segs.forEach(function (sg) { if (sg && !sg.wait) dist += RF.trackStats(sg.pts.map(function (p) { return [p[0], p[1]]; })).dist; });
        var straight = drawing.segs.filter(function (sg) { return sg && sg.straight && drawing.snap; }).length, busy = waiting() > 0 || drawing.finishing;
        box.innerHTML = '<b>✏️ 새 길 그리기</b><p class="tip">지도를 눌러 점을 찍으면 점 사이를 등산로 · 걷는 길로 잇습니다(routefly 코스 선 먼저, 없으면 OpenStreetMap). 길이 없으면 곧은 선(노란 선).</p>'
            + '<label class="sl"><input type="checkbox" class="dsnap"' + (drawing.snap ? " checked" : "") + '> 길 따라 잇기(끄면 곧은 선)</label>'
            + '<label class="sl">종류 <select class="dkind b" style="width:100%"><option value="hike">⛰️ 등산</option><option value="walk">🚶 걷기</option><option value="bike">🚴 자전거</option></select></label>'
            + '<p class="tip" style="color:#eef2f7;font-weight:bold">점 ' + drawing.wps.length + '개 · ' + km(dist) + ' km' + (waiting() ? " · 길 찾는 중…" : "") + (straight ? " · 곧은 선 " + straight + "곳" : "") + '</p>'
            + '<div class="row" style="margin-top:6px"><button class="b dhome" type="button"' + (drawing.wps.length > 1 && !busy ? "" : " disabled") + ' title="마지막 점에서 출발점까지 길로 이음">🏠 출발점으로</button>'
            + '<button class="b dround" type="button"' + (drawing.wps.length > 1 && !busy ? "" : " disabled") + ' title="온 길을 그대로 되돌아옴">🔁 왕복</button>'
            + '<button class="b drev" type="button"' + (drawing.wps.length > 1 && !busy ? "" : " disabled") + ' title="출발 ↔ 도착">↔ 뒤집기</button></div>'
            + '<div class="row" style="margin-top:6px"><button class="b dback" type="button"' + (drawing.wps.length && !drawing.finishing ? "" : " disabled") + '>↶ 마지막 점 빼기</button><button class="b dno" type="button">그만</button><button class="b main dok" type="button"' + (drawing.wps.length > 1 && !drawing.finishing ? "" : " disabled") + '>다 그림</button></div>';
        box.querySelector(".dkind").value = $("kind").value;
        box.querySelector(".dkind").onchange = function () { $("kind").value = this.value; };
        box.querySelector(".dhome").onclick = function () { addWaypoint(drawing.wps[0]); };
        box.querySelector(".dround").onclick = function () {   // 온 길을 거꾸로 이어 붙임(다시 묻지 않음)
            var n = drawing.segs.length;
            for (var i = n - 1; i >= 0; i--) {
                var sg = drawing.segs[i];
                drawing.segs.push(sg ? { pts: sg.pts.slice().reverse(), straight: sg.straight, via: sg.via } : null);
                drawing.wps.push(drawing.wps[i]);
            }
            drawDraft(); drawPanel();
            msg("왕복으로 만들었습니다(온 길 그대로 돌아옴).");
        };
        box.querySelector(".drev").onclick = function () {
            drawing.wps.reverse();
            drawing.segs = drawing.segs.reverse().map(function (sg) { return sg ? { pts: sg.pts.slice().reverse(), straight: sg.straight, via: sg.via } : null; });
            drawDraft(); drawPanel();
        };
        box.querySelector(".dsnap").onchange = function () { drawing.snap = this.checked; };
        box.querySelector(".dback").onclick = function () { drawing.wps.pop(); var sg = drawing.segs.pop(); if (sg && sg.wait && sg.ctl) sg.ctl.abort(); drawDraft(); drawPanel(); };
        box.querySelector(".dno").onclick = function () { stopWaiting(drawing); drawing = null; drawDraft(); drawPanel(); };
        box.querySelector(".dok").onclick = finishDraw;
    }
    function draftTrack() {
        var out = drawing.wps.length ? [drawing.wps[0]] : [];
        drawing.segs.forEach(function (sg, i) { out = RF.joinTracks(out, sg && !sg.wait ? sg.pts : [drawing.wps[i], drawing.wps[i + 1]]); });
        return out;
    }
    function drawDraft() {
        if (!mapOk) return;
        if (!drawing) { map.getSource("draft").setData(EMPTY); map.getSource("verts").setData(EMPTY); draw(false); return; }
        var t = draftTrack();
        map.getSource("draft").setData(t.length > 1 ? line(t) : EMPTY);
        map.getSource("verts").setData({ type: "FeatureCollection", features: drawing.wps.map(function (p, i) { return { type: "Feature", properties: { i: i, on: i === drawing.wps.length - 1 ? 1 : 0 }, geometry: { type: "Point", coordinates: [p[1], p[0]] } }; }) });
    }
    function addWaypoint(p) {
        var prev = drawing.wps[drawing.wps.length - 1];
        drawing.wps.push(p);
        if (prev) {
            var d = drawing, ph = { wait: true };
            d.segs.push(ph);
            segment(prev, p, ph).then(function (sg) {
                var at = d.segs.indexOf(ph);
                if (drawing !== d || at < 0 || d.finishing) return;   // 그사이 빼거나 그만두거나 다 그림(자리로 찾음 - 빼고 새로 찍은 점에 옛 답이 들어가지 않게)
                d.segs[at] = sg;
                if (sg.note) msg(sg.note, 5000);
                drawDraft();
                drawPanel();
            });
        }
        drawDraft();
        drawPanel();
    }
    $("drawBtn").onclick = function () {
        if (!mapOk) { msg("지도가 아직 준비되지 않았습니다."); return; }
        if (preview) closeTool();
        drawing = { wps: [], segs: [], snap: true };
        drawPanel();
        msg("지도를 눌러 출발점부터 차례로 찍으세요.", 5000);
    };
    /** 높이 - 지형 타일(Terrain Tiles terrarium, 따라가기 지도와 같은 자료) 14단계를 읽어 점마다. 못 읽으면 높이 없이. */
    // 최근 64장만 기억(2026-11-02 홍TV님 점검: 끝없이 쌓여 긴 편집에 한 장 256KB 씩 늘었음) - 쓸 때마다 맨 뒤로, 넘치면 가장 오래 안 쓴 것부터 버림
    var demTiles = new Map(), DEM_KEEP = 64;
    function demTile(z, x, y) {
        var k = z + "/" + x + "/" + y, hit = demTiles.get(k);
        if (hit) { demTiles.delete(k); demTiles.set(k, hit); return hit; }
        hit = fetch(demUrl.replace("{z}", z).replace("{x}", x).replace("{y}", y)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
            .then(function (b) { return createImageBitmap(b); }).then(function (img) {
                var cv = document.createElement("canvas");
                cv.width = img.width; cv.height = img.height;
                var g = cv.getContext("2d");
                g.drawImage(img, 0, 0);
                return { w: img.width, d: g.getImageData(0, 0, img.width, img.height).data };
            }).catch(function () { return null; });
        demTiles.set(k, hit);
        if (demTiles.size > DEM_KEEP) demTiles.delete(demTiles.keys().next().value);
        return hit;
    }
    function withEle(track) {
        var Z = 14, n = Math.pow(2, Z);
        return Promise.all(track.map(function (p) {
            var x = (p[1] + 180) / 360 * n, lr = p[0] * Math.PI / 180, y = (1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n;
            return demTile(Z, Math.floor(x), Math.floor(y)).then(function (t) {
                if (!t) return [p[0], p[1], null, null];
                var px = Math.min(t.w - 1, Math.floor((x % 1) * t.w)), py = Math.min(t.w - 1, Math.floor((y % 1) * t.w)), i = (py * t.w + px) * 4;
                return [p[0], p[1], null, Math.round((t.d[i] * 256 + t.d[i + 1] + t.d[i + 2] / 256 - 32768) * 10) / 10];
            });
        }));
    }
    function finishDraw() {
        if (waiting()) { stopWaiting(drawing); msg("길 찾기를 멈추고 그 구간은 곧은 선으로 이었습니다.", 5000); }
        var t = draftTrack();
        if (t.length < 2) return;
        // 점 사이가 30m 넘으면 사이에 점을 더 둠(높이 그래프가 맞게) - 곧은 선 한도(JOIN_GAP_M) 넘는 사이는 채우지 않아 올리기 · 보내기 검사에 걸림
        var dense = RF.densify(t, 30, RF.JOIN_GAP_M);
        var d0 = drawing;
        d0.finishing = true;
        drawPanel();
        withEle(dense).then(function (tr) {
            drawing = null;
            drawDraft();
            drawPanel();
            add("새 길 " + new Date().toLocaleDateString("ko-KR"), tr);
            var jump = RF.longestJump(tr);
            if (jump.m > RF.JOIN_GAP_M) msg("새 길을 목록에 넣었습니다. 다만 " + jumpText(jump) + "이 있어, 저장은 되지만 " + (owner ? "코스로 올리" : "등록 요청하") + "려면 ✏️ 로 그 사이에 점을 더 찍어 길을 따라 그려 주세요.", 10000);
            else msg("새 길을 목록에 넣었습니다. 이름을 고치고 저장하거나 " + (owner ? "코스로 올리세요." : "등록 요청하세요."), 6000);
            draw(true);
        });
    }

    // ---- 📨 받은 GPX(2026-11-01 홍TV님 "등산객이 GPX 를 보내 주면 없는 코스면 점검해서 올림") - /api/course-submit(운영자 기기만)
    var KIND_WORD = { hike: "⛰️ 등산", walk: "🚶 걷기", bike: "🚴 자전거" };
    function postJson(url, body) {
        return fetch(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) })
            .then(function (res) { return res.json().catch(function () { return { success: false, message: "HTTP " + res.status }; }); })
            .then(function (j) { if (!j || j.success === false) throw new Error(j && j.message || "?"); return j; });
    }
    function loadSubs() {
        fetch("api/course-submit/list", { headers: { Accept: "application/json" }, cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
            var items = (j && j.items) || [], box = $("subList");
            $("subSec").hidden = false;
            $("subN").textContent = items.length;
            box.textContent = "";
            if (!j || j.success === false) { box.textContent = (j && j.message) || "받은 GPX 를 읽지 못했습니다."; return; }
            if (!items.length) { box.innerHTML = '<p class="tip">받은 GPX 가 없습니다.</p>'; return; }
            items.forEach(function (it) {
                var row = document.createElement("div"), d = new Date(it.at);
                row.className = "sub";
                var h = document.createElement("b"), sp = document.createElement("span"), nt = document.createElement("span"), ov = document.createElement("span");
                h.textContent = (it.sender || "익명") + " · " + it.name;
                sp.textContent = (KIND_WORD[it.kind] || it.kind) + " · " + km(it.distM) + " km · " + d.getFullYear() + "." + (d.getMonth() + 1) + "." + d.getDate() + " " + d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
                nt.textContent = it.note || "";
                ov.className = "ov";
                [h, sp, nt, ov].forEach(function (e) { if (e.textContent || e === ov) row.appendChild(e); });
                var bs = document.createElement("div"), op = document.createElement("button"), del = document.createElement("button");
                bs.className = "row";
                op.className = "b main"; op.type = "button"; op.textContent = "열기";
                del.className = "b"; del.type = "button"; del.textContent = "🗑 버리기";
                op.onclick = function () { openSub(it, ov); };
                del.onclick = function () {
                    ask("\"" + h.textContent + "\" 을(를) 버릴까요?\n받은 GPX 가 서버에서 지워집니다.", { ok: "버리기", danger: true }).then(function (ok) {
                        if (!ok) return;
                        return subDone(it.id).then(function (gone) { if (gone) dropSub(it.id); });   // 서버가 지운 뒤에만 목록에서 뺌(점검 15차 C9)
                    });
                };
                bs.appendChild(op); bs.appendChild(del);
                row.appendChild(bs);
                box.appendChild(row);
            });
        }).catch(function () { $("subSec").hidden = false; $("subList").textContent = "받은 GPX 를 읽지 못했습니다."; });
    }
    /** 버린 받은 GPX 를 이 편집 화면 목록에서도 뺌(2026-11-01 홍TV님: 버린 뒤에도 지도 · 목록에 그대로였음). */
    function dropSub(id) {
        if (!tracks.some(function (x) { return x.sub === id; })) return;
        push();
        var keep = cur();
        tracks = tracks.filter(function (x) { return x.sub !== id; });
        sel = keep && tracks.indexOf(keep) >= 0 ? tracks.indexOf(keep) : tracks.length ? 0 : -1;
        closeTool();
        draw(true);
    }
    /** 받은 GPX 를 서버에서 지움 - 지웠으면 true, 못 지웠으면 알리고 false. */
    function subDone(id) {
        return postJson("api/course-submit/done", { id: id }).then(function () { loadSubs(); return true; })
            .catch(function (e) { msg("받은 GPX 를 지우지 못했습니다: " + (e && e.message || e), 6000); return false; });
    }
    var subOpening = {};   // 받는 중인 받은 GPX id
    /** 받은 GPX 열기 - 이름은 "보낸 사람 · 코스 이름"(⬆ 코스로 올리기에 그대로), 기존 코스와 겹침을 봄. */
    function openSub(it, ov) {
        // 이미 연 받은 GPX 면 그 길을 고르기만(2026-11-01 홍TV님: "열기" 를 누를 때마다 같은 길이 목록에 또 생겼음)
        var had = tracks.map(function (x) { return x.sub; }).indexOf(it.id);
        if (had >= 0) { sel = had; draw(true); msg("이미 연 길입니다 - 목록에서 골랐습니다.", 3000); return; }
        if (subOpening[it.id]) return;   // 받는 중에 "열기" 를 또 누름 - 같은 길이 두 개 생기지 않게(점검 15차 C9)
        subOpening[it.id] = true;
        fetch("api/course-submit/gpx?id=" + encodeURIComponent(it.id), { headers: { Accept: "application/json" }, cache: "no-store" }).then(function (r) { return r.json(); }).then(function (j) {
            delete subOpening[it.id];
            if (!j || j.success === false) throw new Error(j && j.message || "?");
            var t = RF.gpxTracks(j.gpx)[0];
            if (!t || t.track.length < 2) throw new Error("점이 없습니다");
            // 보낸 이름이 "산 · 들머리 → 날머리" 꼴이면 칸마다 나눠 둠, 아니면 코스 이름 칸에 - ⬆ 코스로 올리기 이름 칸에 미리. 보낸 사람은 "만든 이" 칸에(이름에는 넣지 않음)
            var np = RF.nameParts(it.name), ws = np.route.split(" → "), meta = ws.length > 1
                ? { mountain: np.group || "", maker: it.sender || "", start: ws[0], top: ws.length > 2 ? ws.slice(1, -1).join(" ") : "", end: ws[ws.length - 1] }
                : { title: it.name, maker: it.sender || "" };
            add(RF.courseName(meta), t.track);
            tracks[sel].sub = it.id;
            tracks[sel].meta = meta;
            if (KIND_WORD[it.kind]) $("kind").value = it.kind;
            draw(true);
            ov.textContent = "기존 코스와 겹침 확인 중…";
            return overlapOf(t.track).then(function (share) {
                var pct = Math.round(share * 100);
                ov.textContent = "기존 코스와 겹침 " + pct + "%" + (pct >= 70 ? " - 이미 있는 코스일 수 있음" : "");
                ov.style.color = pct >= 70 ? "#ffd43b" : "";
                msg(ov.textContent, 6000);
            });
        }).catch(function (e) { delete subOpening[it.id]; msg("받은 GPX 를 열지 못했습니다: " + (e && e.message || e), 6000); });
    }
    /** 길 둘레의 우리 코스 선(0.15° 칸마다 /api/trails - 둘레 · 반올림을 더해도 서버 한도 0.2° 안, 칸 12개까지)과 겹치는 몫. */
    function overlapOf(track) {
        var la = track.map(function (p) { return p[0]; }), lo = track.map(function (p) { return p[1]; }), S = 0.15;
        var a0 = Math.min.apply(null, la), a1 = Math.max.apply(null, la), o0 = Math.min.apply(null, lo), o1 = Math.max.apply(null, lo), jobs = [];
        for (var a = a0; a <= a1 && jobs.length < 12; a += S) for (var o = o0; o <= o1 && jobs.length < 12; o += S) jobs.push(ourTrails([a, o], [Math.min(a + S, a1), Math.min(o + S, o1)]));
        return Promise.all(jobs).then(function (rs) { return RF.overlapShare(track, [].concat.apply([], rs), 30); });
    }

    // ---- 저장 · 올리기
    function slug(s) { return String(s || "").replace(/[\\/:*?"<>|.\s·~,]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "track"; }
    $("saveBtn").onclick = function () {
        var c = cur();
        if (!c) return;
        var a = document.createElement("a");
        // 출발 · 정상 · 도착 표시(E6) · 길 출처 머리(2026-12-04 - 이어 💾 한 파일을 다시 열어도 올리기 창 "길 출처" 칸이 채워지게)
        var credit = c.src ? RF.courseGpxCredit("", { kind: "maker", text: "routefly", from: c.src }, false) : "";
        a.href = URL.createObjectURL(new Blob([RF.trackGpx(c.name, $("kind").value, c.track, { wpt: true, credit: credit })], { type: "application/gpx+xml" }));
        a.download = "routefly-" + slug(c.name) + ".gpx";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    };
    /**
     * 올릴 코스 이름 칸(2026-11-01 홍TV님 "[산 · 코스 이름] 들머리 - 정상 - 날머리") - 칸마다 넣으면 RF.courseName 꼴로 합침.
     * 만든 이는 이름에 넣지 않고 따로(2026-11-01 홍TV님 "코스 이름은 깨끗하게") - 코스 화면에 "만든 이: …" 한 줄, 비우면 routefly.
     * 받은 GPX 는 코스 이름 · 만든 이(보낸 사람)가 미리 들어감. 그 밖은 지금 이름을 들머리 · 날머리로 나눠 미리 넣음. 결과 {name, maker, from}, 취소면 null.
 * 길 출처(from, 2026-12-04 홍TV님)는 연 코스(💾 코스 GPX 머리 · 안내도 코스 번호)에서 미리 넣고 손으로 고칠 수 있음 - 코스 화면 "만든 이: routefly · 길: …".
     */
    function nameForm(c) {
        return new Promise(function (done) {
            var m = c.meta || {}, np = RF.nameParts(c.name), ends = RF.routeEnds(c.name), mids = np.route.split(" → ");
            var v = c.meta ? m : { mountain: np.group || "", start: ends.from || (np.group ? "" : c.name), top: mids.length > 2 ? mids[1] : "", end: ends.to || "" };
            var ov = document.createElement("div");
            ov.style.cssText = "position:fixed;inset:0;z-index:2000;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;padding:16px";
            var box = document.createElement("div");
            box.style.cssText = "background:#141b24;color:#e8edf3;border:1px solid #2a3442;border-radius:14px;padding:18px;width:min(460px,100%);max-height:90vh;overflow:auto";
            var F = [["mountain", "산", "예: 북한산"], ["title", "코스 이름(없으면 비움)", "예: 숨은벽"],
                     ["start", "들머리", "예: 밤골"], ["top", "정상 · 거치는 곳(없으면 비움)", "예: 백운대"], ["end", "날머리", "예: 우이동"],
                     ["maker", "만든 이(코스 화면에 따로 보임 · 비우면 routefly)", "예: 보낸 사람 이름"],
                     ["from", "길 출처(연 코스에서 저절로 · 고쳐도 됨 · 비우면 없음)", "예: 한국등산·트레킹지원센터"]];
            var h = '<h3 style="margin:0 0 10px;font-size:17px">코스로 올릴 이름</h3>';
            // 거치는 곳은 60자까지(2026-11-26 홍TV님 설악산 공룡능선 "… 양폭대피소 비선대" 가 30자에서 "비선" 으로 잘렸음) - 다 합친 이름은 아래에서 60자로 자름
            F.forEach(function (f) {
                h += '<label style="display:block;margin:0 0 8px;font-size:13px;color:#9aa6b4">' + f[1]
                    + '<input data-k="' + f[0] + '" placeholder="' + f[2] + '" maxlength="' + (f[0] === "maker" ? 20 : f[0] === "from" ? 40 : f[0] === "top" ? 60 : 30) + '" style="display:block;width:100%;box-sizing:border-box;margin-top:3px;height:38px;padding:0 10px;border-radius:8px;border:1px solid #2a3442;background:#0b1118;color:#e8edf3;font:inherit;font-size:15px"></label>';
            });
            h += '<p style="margin:10px 0 4px;font-size:13px;color:#9aa6b4">목록에 이대로 보입니다</p><p class="nfOut" style="margin:0 0 2px;font-weight:bold;word-break:keep-all"></p><p class="nfMade" style="margin:0 0 14px;font-size:12.5px;color:#9aa6b4"></p>'
                + '<div style="display:flex;gap:8px"><button type="button" class="b nfNo" style="flex:1">취소</button><button type="button" class="b nfOk" style="flex:1;background:#38d9ea;color:#062b30;font-weight:bold">다음</button></div>';
            box.innerHTML = h;
            ov.appendChild(box);
            document.body.appendChild(ov);
            var ins = box.querySelectorAll("input[data-k]");
            function val() { var o = {}; Array.prototype.forEach.call(ins, function (i) { o[i.getAttribute("data-k")] = i.value; }); return o; }
            function made() { var o = val(), m = String(o.maker || "").replace(/\s+/g, " ").trim(), f = String(o.from || "").replace(/\s+/g, " ").trim(); return { kind: "maker", text: m || "routefly", checked: !!m, from: f }; }
            function upd() {
                var n = RF.courseName(val());
                box.querySelector(".nfOut").textContent = n || "(이름을 넣어 주세요)";
                box.querySelector(".nfMade").textContent = RF.sourceText(made());   // 코스 화면 · 산 페이지에 이대로(CourseSource.line)
                box.querySelector(".nfOk").disabled = n.length < 2;
            }
            // 뜻 없는 관리 코드(t_crs_mng0000004190 처럼 한글 없이 영문 · 숫자 · _ 뿐이고 숫자가 든 것 - GPX 파일 · 길 이름)는 칸에 미리 넣지 않음(2026-11-01 PC)
            function code(x) { x = String(x || "").trim(); return /\d/.test(x) && /^[A-Za-z0-9_.\-\s]+$/.test(x); }
            Array.prototype.forEach.call(ins, function (i) {
                var k = i.getAttribute("data-k"), x = v[k] || "";
                if (k === "from") x = c.src || "";   // 길 출처 - 연 코스 GPX · 코스 번호에서(2026-12-04 홍TV님 "수동, 자동 모두")
                i.value = k !== "maker" && k !== "from" && code(x) ? "" : x;
                i.oninput = upd;
            });
            upd();
            function close(r) { ov.remove(); done(r); }
            box.querySelector(".nfNo").onclick = function () { close(null); };
            box.querySelector(".nfOk").onclick = function () { var n = RF.courseName(val()); if (n.length >= 2) close({ name: n.slice(0, 60), maker: made().checked ? made().text : "", from: made().from }); };
            ins[0].focus();
        });
    }

    /** "1.20 km 지점에 350 m 곧은 선". */
    function jumpText(jump) {
        return km(jump.at) + " km 지점에 " + (jump.m < 1000 ? Math.round(jump.m) + " m" : km(jump.m) + " km") + " 곧은 선";
    }
    /**
     * 곧은 선(이웃 점 사이 JOIN_GAP_M 넘게)이 든 길은 코스로 올리거나 보내지 않음(2026-11-16 홍TV님) - 서버(CourseUploadServlet.check)도 같은 한도.
     * 2026-11-22 점검: 📮 보내기는 이 검사 없이 서버에서만 막혀 창을 다 채운 뒤에야 알았음. 막았으면 true.
     */
    function jumpBlocked(c, what) {
        var jump = RF.longestJump(c.track);
        if (jump.m <= RF.JOIN_GAP_M) return false;
        msg(jumpText(jump) + "이 있어 " + what + " 수 없습니다. ✂ 자르기 · 📍 점 고치기 · ✏️ 그리기로 그 사이를 고쳐 주세요.", 9000);
        return true;
    }

    $("upBtn").onclick = function () {
        var c = cur();
        if (!c || jumpBlocked(c, "코스로 올릴")) return;
        nameForm(c).then(function (r) {
            var name = String((r && r.name) || "").trim();
            if (!name) return;
            var st = RF.trackStats(c.track);
            return ask("\"" + name + "\" (" + km(st.dist) + " km) 을(를) routefly 코스로 올릴까요?\n" + RF.sourceText({ kind: "maker", text: r.maker || "routefly", checked: !!r.maker, from: r.from }) + "\n\n누구나 보는 코스가 됩니다. 선 모양 · 이름 · 만든 이 · 길 출처만 올라가고 시각은 올라가지 않습니다. 1시간 안(매시 37분)에 코스 목록에 들어갑니다.", { ok: "올리기" }).then(function (ok) {
                if (!ok) return;
                return fetch("api/course-upload", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
                    body: JSON.stringify({ name: name, kind: $("kind").value, maker: r.maker, from: r.from || "", gpx: RF.trackGpx(name, $("kind").value, c.track) }) })
                    .then(function (res) { return res.json().catch(function () { return { success: false, message: "HTTP " + res.status }; }); })
                    .then(function (j) {
                        if (!j || j.success === false) throw new Error(j && j.message || "?");
                        msg("⬆ 올렸습니다 - 1시간 안(매시 37분)에 코스 목록에 들어갑니다. 코스 ID " + j.id, 9000);
                        if (c.sub) { var id = c.sub; delete c.sub; subDone(id); }   // 받은 GPX 를 올렸으면 받은 목록에서 지움
                    });
            });
        }).catch(function (e) { msg("올리지 못했습니다: " + (e && e.message || e), 7000); });
    };
    // 📮 routefly 에 코스 보내기(운영자가 아닌 기기, 2026-11-02 홍TV님) - 따라가기 내 기록 보내기와 같은 창 · 같은 동의(RF.submitSheet).
    // 보내도 편집 중인 길은 그대로(창만 닫힘). 앞 · 뒤 자르기는 이 화면의 ✂ 도구로 먼저 - 창 안내에 "집 근처는 먼저 자르세요".
    $("sendBtn").onclick = function () {
        var c = cur();
        if (!c || jumpBlocked(c, "등록 요청할")) return;
        RF.submitSheet({ name: c.name, kind: $("kind").value, track: c.track, sent: function (t) { msg("📮 " + t, 9000); } });
    };
    window.addEventListener("resize", function () { if (cur()) profile(); });
    // ‹ 뒤로 - 들어온 화면으로(코스 모음 · 내 기록), 바로 열었으면 코스 모음(2026-10-31 홍TV님 "따라가기로 하지 말고 뒤로")
    // 처음 GPX 편집을 연 화면을 이 탭에 기억(rf-studio-from) - 🗺 안내도(park · route)를 오간 뒤에도 그리로(2026-11-26 홍TV님 "처음 어디서 열었느냐가 중요해. 거기로 찾아가야지")
    var FROM_KEY = "rf-studio-from", from = studioFrom(document.referrer, location.origin);
    try {
        if (from.first) sessionStorage.setItem(FROM_KEY, from.url);
        else if (!from.guide && !from.self) sessionStorage.removeItem(FROM_KEY);   // 바로 열었으면 옛 기억은 버림(뒤로는 코스 모음)
    } catch (x) { /* 저장 안 되면 아래 기본 */ }
    $("backBtn").addEventListener("click", function (e) {
        var first = null;
        try { first = sessionStorage.getItem(FROM_KEY); } catch (x) { /* 없음 */ }
        if (from.guide) { e.preventDefault(); location.href = first || "m/"; return; }   // 안내도에서 왔으면 처음 연 화면으로(없으면 코스 모음)
        if (from.first && history.length > 1) { e.preventDefault(); history.back(); }   // 들어온 곳(다른 사이트도)으로
    });
    /**
     * 순수 함수 - 들어온 주소(referrer) → {first: 처음 연 화면, guide: GPX 편집이 연 안내도(park · route 의 back=studio)에서 옴, self: GPX 편집에서 옴, url}.
     * first 는 안내도 · GPX 편집이 아닌 모든 곳 - 다른 사이트 · 따라가기에서 연 안내도의 "이 길을 GPX 편집으로" 도 그곳으로 되돌아감(2026-11-26 홍TV님 "다른 곳에서 들어왔으면 다시 거기로").
     */
    function studioFrom(ref, origin) {
        var u = null;
        try { u = ref ? new URL(ref) : null; } catch (x) { u = null; }
        if (!u) return { first: false, guide: false, self: false, url: null };
        var here = u.origin === origin, self = here && /\/studio\.html$/.test(u.pathname);
        var guide = here && /\/(park|route)\.html$/.test(u.pathname) && /[?&]back=studio(&|$)/.test(u.search);
        return { first: !guide && !self, guide: guide, self: self, url: u.href };
    }
    /** 지도 왼쪽 도구 줄 - 길이 없으면 열기 · 그리기 말고는 흐리게(누르면 무엇을 먼저 할지 알림 - 2026-11-02 홍TV님 점검). */
    function toolsOff(off) {
        Array.prototype.forEach.call(document.querySelectorAll("#mapTools [data-go]"), function (b) {
            var go = b.getAttribute("data-go");
            if (go === "#openBtn" || go === "#drawBtn") return;
            if (off) b.setAttribute("aria-disabled", "true"); else b.removeAttribute("aria-disabled");
        });
    }
    toolsOff(!cur());
    // 지도 왼쪽 도구 줄(gpx.studio 처럼 - 2026-10-31 홍TV님 "버튼들도 더") - 옆 칸 단추와 같은 일
    Array.prototype.forEach.call(document.querySelectorAll("#mapTools [data-go]"), function (b) {
        b.onclick = function () {
            var go = b.getAttribute("data-go"), el = go.charAt(0) === "#" ? document.querySelector(go) : document.querySelector('[data-tool="' + go + '"]');
            if (!el) return;
            var sec = el.closest("section");
            if (sec && sec.hidden) { msg("먼저 GPX 를 열거나 길을 그려 주세요", 3000); return; }
            el.click();
            var box = $("toolBox").textContent ? $("toolBox") : $("drawBox").textContent ? $("drawBox") : null;
            if (box && window.matchMedia("(max-width: 860px)").matches) box.scrollIntoView({ behavior: "smooth", block: "center" });
        };
    });
    /**
     * 안내도(탐방 · 노선)에서 이어 고른 길(#c=코스ID 또는 이은 ID, &rev=1, &title=) - 따라가기와 같은 방법으로 받아 하나의 길로 목록에 넣음
     * (2026-11-16 홍TV님 "gpx 편집에 안내도를 열고 거기서 코스를 연결해서 새 코스를 만들고 싶은데"). 점은 코스 자료 그대로(시각 없음).
     */
    /**
     * 🗺 안내도에서 고르기(2026-11-16 홍TV님) - 산 · 국립공원 이름으로 탐방 안내도(park.html?name=), 백두대간 · 둘레길 · 자전거길은 노선 안내도 목록(series.html).
     * 안내도에서 길을 이어 고르고 "📐 이 길을 GPX 편집으로" 를 누르면 이 화면으로 돌아와 그 길이 목록에 들어감(openFromGuide).
     */
    $("guideBtn").onclick = function () {
        var box = $("guideBox");
        if (!box.hidden) { box.hidden = true; return; }
        box.textContent = "";
        var form = document.createElement("form"), inp = document.createElement("input"), go = document.createElement("button");
        form.className = "row";
        form.style.marginTop = "6px";
        inp.className = "b";
        inp.style.flex = "1 1 auto";
        inp.placeholder = "산 · 국립공원 이름(예: 청계산)";
        inp.maxLength = 30;
        inp.setAttribute("aria-label", "안내도를 열 산 · 국립공원 이름");
        go.className = "b main";
        go.type = "submit";
        go.textContent = "열기";
        form.appendChild(inp);
        form.appendChild(go);
        var found = document.createElement("div");
        // 따라가기 찾기와 같은 방법(RF.routeGuides · guideMaps)으로 - 국립공원이 아닌 산은 같은 이름이 여러 곳이라 코스 ID(from)가 있어야 안내도가 열림
        form.onsubmit = function (e) {
            e.preventDefault();
            var n = inp.value.trim();
            if (!n) return;
            found.textContent = "찾는 중…";
            fetch("api/courses?q=" + encodeURIComponent(n), { headers: { Accept: "application/json" } }).then(function (r) { return r.json(); }).then(function (j) {
                var rows = (j && j.courses) || [], links = [];
                RF.routeGuides(rows, 2, [], n).forEach(function (g) {
                    links.push(["🌲 " + g.name + " 노선 안내도", "route.html?" + (g.trail ? "trail=" + encodeURIComponent(g.trail) : "prefix=" + encodeURIComponent(g.prefix)) + "&name=" + encodeURIComponent(g.name) + "&back=studio"]);
                });
                RF.guideMaps(rows, 3, n).forEach(function (g) {
                    links.push(["🏞 " + g.label + " 탐방 안내도", "park.html?name=" + encodeURIComponent(g.name) + "&from=" + encodeURIComponent(g.from) + (g.label !== g.name ? "&label=" + encodeURIComponent(g.label) : "") + "&back=studio"]);
                });
                found.textContent = "";
                if (!links.length) { found.textContent = "찾은 안내도가 없습니다. 다른 이름으로 찾아 보세요."; return; }
                links.forEach(function (x) {
                    var pa = document.createElement("p"), a = document.createElement("a");
                    pa.className = "tip";
                    a.href = x[1];
                    a.textContent = x[0];
                    pa.appendChild(a);
                    found.appendChild(pa);
                });
            }).catch(function () { found.textContent = "찾지 못했습니다(인터넷 확인)."; });
        };
        box.appendChild(form);
        box.appendChild(found);
        var chips = document.createElement("p");
        chips.className = "tip parks";
        chips.appendChild(document.createTextNode("국립공원"));
        RF.PARKS.forEach(function (n) {
            var a = document.createElement("a");
            a.href = guideHref(n);
            a.textContent = n;
            chips.appendChild(a);
        });
        box.appendChild(chips);
        var more = document.createElement("p"), ra = document.createElement("a");
        more.className = "tip";
        ra.href = "series.html";
        ra.textContent = "백두대간 · 정맥 · 둘레길 · 자전거길 - 노선 안내도 목록 ›";
        more.appendChild(ra);
        more.appendChild(document.createTextNode(" 안내도에서 길을 이어 고른 뒤 \"📐 이 길을 GPX 편집으로\" 를 누르면 여기로 돌아옵니다."));
        box.appendChild(more);
        box.hidden = false;
        inp.focus();
    };
    /** 산 · 공원 이름의 탐방 안내도 주소 - &back=studio: 안내도 위 단추가 "‹ GPX 편집" 으로 여기로 돌아옴(2026-11-26 홍TV님 "GPX 편집으로 나와서 클릭하면 4화면"). */
    function guideHref(name) { return "park.html?name=" + encodeURIComponent(name) + "&back=studio"; }

    function openFromGuide() { return ownerP.then(openGuideNow); }
    /**
     * #c= 코스 열기는 운영자 기기만(2026-11-23 홍TV님 "코스번호를 알더라도 나만" - 2026-11-24 손님도 GPX 편집을 쓰게 되어 화면 대신 이 길만 막음).
     * 손님은 주소의 #c= 를 지우고 아무것도 열지 않음(내 기록 · GPX 파일 · 그리기는 그대로).
     */
    function openGuideNow() {
        var h = location.hash.replace(/^#/, ""), get = function (k) { var m = new RegExp("(?:^|&)" + k + "=([^&]*)").exec(h); return m ? RF.safeDecode(m[1]) : ""; };
        var id = get("c");
        if (!id) return;
        if (!owner) {
            try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* 주소는 그대로 */ }
            // 말없이 빈 화면이던 것에 한 줄(점검 14차 C9)
            msg("코스 번호로 바로 여는 것은 운영자 기기만 됩니다. 받아도 되는 코스는 따라가기 📊 자세히의 💾 GPX 저장으로 받은 뒤 📂 열기로 여세요.", 9000);
            return;
        }
        var parts = RF.parseJoinId(id), json = function (u) { return fetch(u, { headers: { Accept: "application/json" } }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }); };
        msg("안내도에서 고른 길을 받는 중…", 8000);
        RF.courseFetch(id, json).then(function (c) {
            // 자른 구간 하나(@ 가 든 ID)도 &rev=1 이면 거꾸로 - park.js link() 가 보냄(점검 11차 A12, 2026-11-16: 따라가기는 맞고 GPX 편집만 반대 방향이었음)
            var t = RF.courseTrack(c, (!parts || parts.length === 1) && get("rev") === "1");
            if (t.length < 2) throw new Error("선이 없습니다");
            var title = get("title"), name = title || (c.course && c.course.name) || "안내도 길";
            // 길 출처 - 이은 코스(쉼표 · @)는 조각마다, 올린 코스(u-)는 그 길 출처만(2026-12-04)
            var gs = (parts && parts.length ? parts.map(function (p) { return RF.courseSource(p.base); }) : [(c.course && c.course.source) || RF.courseSource(id)])
                .reduce(function (a, s) { return RF.mergeSource(a, !s ? "" : s.kind === "maker" ? s.from || "" : s.text === "내 GPX" ? "" : s.text); }, "");
            addOnce(RF.nameText ? RF.nameText(name) : name, t, gs);
            draw(true);
            msg("안내도에서 고른 길을 열었습니다(" + km(RF.trackStats(t).dist) + " km). 이름을 정해 코스로 올리세요.", 7000);
            try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* 주소는 그대로 */ }   // 새로 고침 때 또 넣지 않게
        }).catch(function (e) { msg("안내도 길을 받지 못했습니다: " + (e && e.message || e), 7000); });
    }
    /**
     * 산 · 동네 이름으로 지도 옮기기 · 📍 내 위치(2026-11-22 홍TV님 - 송산처럼 준비된 코스가 없는 산은 늘 나라 전체에서 손으로 찾아야 했음).
     * 이름은 서버 /api/place(카카오 · V-World, 찾는 말은 남기지 않음 - PlaceServlet), 내 위치는 이 기기 GPS(서버로 보내지 않음).
     */
    function goTo(lat, lon, z) {
        if (!mapOk) { setTimeout(function () { goTo(lat, lon, z); }, 300); return; }
        map.jumpTo({ center: [lon, lat], zoom: z || 15 });
    }
    var findNo = 0;
    $("findForm").addEventListener("submit", function (e) {
        e.preventDefault();
        var q = $("findQ").value.trim(), my = ++findNo, box = $("found");
        if (q.length < 2) { msg("두 글자 이상 적어 주세요."); return; }
        $("findQ").blur();
        box.textContent = "찾는 중…";
        fetch("api/place?q=" + encodeURIComponent(q), { headers: { Accept: "application/json" } }).then(function (r) { return r.json(); }).then(function (d) {
            if (my !== findNo) return;
            var ps = (d && d.places) || [];
            box.textContent = ps.length ? "" : "찾지 못했습니다. 다른 이름으로 찾아 주세요.";
            ps.forEach(function (p) {
                var li = document.createElement("li"), b = document.createElement("button"), sm = document.createElement("small");
                b.type = "button";
                b.className = "b";
                b.textContent = p.name + " ";
                sm.textContent = p.addr || "";
                b.appendChild(sm);
                b.onclick = function () { box.textContent = ""; goTo(p.lat, p.lon, 15); msg("✏️ 지도에 새 길 그리기로 길을 그리세요.", 5000); };
                li.appendChild(b);
                box.appendChild(li);
            });
        }).catch(function () { if (my === findNo) box.textContent = "찾기를 하지 못했습니다. 잠시 뒤 다시 해 주세요."; });
    });
    $("hereBtn").addEventListener("click", function () {
        if (!navigator.geolocation) { msg("이 기기에서는 위치를 쓸 수 없습니다."); return; }
        msg("내 위치를 찾는 중…", 8000);
        navigator.geolocation.getCurrentPosition(function (p) { goTo(p.coords.latitude, p.coords.longitude, 16); msg("내 위치로 옮겼습니다.", 2500); },
            function () { msg("위치를 받지 못했습니다(위치 권한 · GPS 를 확인해 주세요).", 6000); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    });
    /** ?at=위도,경도 로 열면 그 자리로(산 페이지 "📐 이 산 GPX 만들기" - 2026-11-22). 되살린 길 · 안내도 길을 다 넣은 뒤에. */
    function openAt() {
        var m = /[?&]at=(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/.exec(location.search);
        if (m && +m[1] > 32 && +m[1] < 39.5 && +m[2] > 123 && +m[2] < 133) goTo(+m[1], +m[2], 15);   // 우리나라 안만
    }
    /**
     * 기록 보기(trip.html)의 📐 GPX 편집으로 들어옴(#rec=시작 시각|코스 - 따라가기 recKey, 2026-11-24 홍TV님): 이 기기의 내 기록에서 그 기록을 목록에 넣음.
     * 고친 뒤 운영자는 ⬆ 코스로 올리기, 다른 사람은 📮 등록 요청. 기록은 이 기기 안에서만 읽음.
     */
    function openFromRecord() {
        if (location.hash === "#file") return openFromFile();
        var m = /^#rec=(.+)$/.exec(location.hash);
        if (!m) return;
        var key = RF.safeDecode(m[1]);
        try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* 주소는 그대로 */ }   // 새로 고침 때 또 넣지 않게
        return myRecords().then(function (recs) {
            var r = recs.filter(function (x) { return x && RF.recKey(x) === key; })[0];
            if (!r || !Array.isArray(r.track) || r.track.length < 2) { msg("이 기기(브라우저)에서 그 기록을 찾지 못했습니다.", 6000); return; }
            addOnce(r.name || "기록", r.track.map(function (p) { return [p[0], p[1], p[2] != null ? p[2] : null, p[3] != null ? p[3] : null]; }));
            if (/^(hike|walk|bike)$/.test(r.kind)) $("kind").value = r.kind;
            draw(true);
            return ownerP.then(function () { msg("내 기록을 열었습니다(" + km(RF.trackStats(cur().track).dist) + " km). 집 근처는 ✂ 로 자른 뒤 " + (owner ? "⬆ 코스로 올리세요." : "📮 등록 요청하세요."), 8000); });
        });
    }
    /**
     * 기록 보기에서 📂 GPX 열기로 연 파일의 📐 GPX 편집(#file, 2026-11-24 홍TV님) - trip.js 가 sessionStorage "rf-studio-in" 에 둔 {name, track} 를 목록에 넣고 바로 지움(이 기기 안에서만).
     */
    function openFromFile() {
        var o = null;
        try { o = JSON.parse(sessionStorage.getItem("rf-studio-in") || "null"); sessionStorage.removeItem("rf-studio-in"); } catch (e) { /* 없음 */ }
        try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* 주소는 그대로 */ }   // 새로 고침 때 또 넣지 않게
        if (!o || !Array.isArray(o.track) || o.track.length < 2) { msg("넘겨받은 GPX 가 없습니다. 📂 열기로 파일을 여세요.", 6000); return; }
        addOnce(String(o.name || "GPX"), o.track.map(function (p) { return [p[0], p[1], p[2] != null ? p[2] : null, p[3] != null ? p[3] : null]; }), String(o.src || "").slice(0, 40));
        draw(true);
        return ownerP.then(function () { msg("연 GPX 를 넣었습니다(" + km(RF.trackStats(cur().track).dist) + " km). 고친 뒤 💾 저장하거나 " + (owner ? "⬆ 코스로 올리세요." : "📮 등록 요청하세요."), 8000); });
    }
    restoreWork().then(openFromGuide).then(openFromRecord).then(openAt);   // 지난 작업을 먼저 되살린 뒤 안내도에서 가져온 길을 그 뒤에, 산 자리는 마지막에
    if (/[?&]debug\b/.test(location.search)) window.routeflyStudio = { get mapOk() { return mapOk; }, get map() { return map; }, get tracks() { return tracks; } };   // 시험용
})();
