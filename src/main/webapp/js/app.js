/* routefly 화면 - 코스를 고르면 3D 지형 위에서 경로를 그리며 따라 날아갑니다.
 *
 * 자료: /api/map-config · /api/courses · /api/course?id=  (routefly-batch 가 넣은 표)
 * 지도: MapLibre GL JS - 3D 지형(Terrarium 고도 타일) + 배경(V-World 위성사진, 키가 없으면 지형 음영)
 *
 * 비행 한 번의 흐름
 *   1) 출발점으로 날아가 낮게 기울입니다.
 *   2) 매 프레임 진행 거리(d)를 늘리고, 그 거리의 위치로 카메라를 옮깁니다. 방향은 조금 앞 지점을 바라보게 부드럽게 돌립니다.
 *   3) 경로선은 line-gradient 로 지나온 만큼만 칠합니다. 거리 · 고도 · 고도 그래프 커서 · 이름표가 같이 움직입니다.
 *   4) 끝나면 코스 전체가 보이게 물러납니다.
 * 지도를 끌거나 돌리면 비행을 멈춥니다(사용자 조작이 먼저). */
(function () {
    "use strict";

    var ROUTE_COLOR = "#ffb703";   // 화면 강조색(목록 · 버튼 · 출발점)
    var LINE_COLOR = "#38d9ea";    // 지나온 길 - 위성사진 위에서 잘 보이는 하늘색(영상처럼)
    var SPEEDS = [0.25, 0.5, 1, 2, 4];   // 빠르기 단추가 차례로 돕니다(처음은 1× - 2026-10-10 홍TV님)

    // 화면 말(2026-10-17 홍TV님 - 3D 영어): ?lang=en · 따라가기에서 고른 말(rf-lang)을 그대로
    var LANG = (function () { var s = null; try { s = localStorage.getItem("rf-lang"); } catch (e) { /* 없음 */ } return RF.pageLang(location.search, s); })();
    if (/[?&]lang=(en|ko)\b/.test(location.search)) { try { localStorage.setItem("rf-lang", LANG); } catch (e) { /* 이번만 */ } }
    var demNow = null;   // 지형 그림 주소(start 에서) - 영상의 높이 글 · 그래프가 지형 높이를 읽음
    var wxMemo = {};   // 들머리 좌표 → api/wx 약속(날씨 칸 · 숙박 칸이 함께 씀, 점검 19차 P9)
    var VIDEO = RF.videoOpts(location.search);   // 영상 모드(?video=1 - 쇼츠 마무리 3D 비행 녹화용, 2026-11-20): 단추 · 칸 숨김, 출처 늘 보임, 기본 위성 없음, 저절로 날기
    var EN = LANG === "en", T = RF.tr, NM = RF.nameIn;
    RF.setLang(LANG);
    if (EN) { document.documentElement.lang = "en"; document.title = "routefly - 3D trail preview"; RF.applyEn(document); }

    var map;
    var mapReady;            // 지도 스타일이 읽힌 뒤 경로 층을 붙이고 풀리는 약속 - 목록은 이것을 기다리지 않습니다
    var courses = [];
    var list = { q: null, kind: "", truncated: false, seq: 0, timer: 0, qTimer: 0, near: false };   // near - 📍 내 주변 코스를 누름   // 목록 상태 - 검색어가 있으면 검색, 없으면 지도 범위
    var grid = null;         // 넓은 범위라 목록이 잘렸을 때 서버가 준 격자 칸별 코스 수 [{n, lon, lat}] - 출발점 대신 지도에 그립니다
    var cur = null;          // 지금 코스 {id, course, lon[], lat[], ele[], dist[], total, pois[], markers[]}
    var anim = { running: false, d: 0, speedIdx: 2, last: 0, bearing: 0, pitch: 70, pitchWant: 70, pitchAt: 0, raf: 0 };
    // 새로 배포되면 '새 버전' 띠(누를 때 새로 고침, 날아가는 중이 아닐 때) - 산행 화면과 같음(2026-10-10)
    RF.notifyDeploy(["index.html", "js/app.js", "js/kit-app.js", "css/course-kit.css"], function () { return !anim.running; });

    // ------------------------------------------------------------------ 작은 도구

    function $(id) { return document.getElementById(id); }
    // ☆ 찜(2026-10-15 홍TV님) - 코스 이름 옆. 따라가기 첫 화면에 모아 보임(이 기기 rf-fav, hike.js 와 같음)
    var favCur = null, favBtn = RF.favButton(function () { return favCur; });
    $("courseName").parentNode.insertBefore(favBtn, $("courseName").nextSibling);
    function num(n, digits) {
        if (n == null || !isFinite(n)) return "-";
        return Number(n).toLocaleString("ko-KR", { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0 });
    }
    function km(m) { return num(m / 1000, 2); }
    function show(text) {
        var el = $("msg");
        if (!text) { el.style.display = "none"; return; }
        el.textContent = text;
        el.style.display = "block";
    }
    function getJson(url) {
        var early = window.rfEarly && window.rfEarly.take(url);   // 머리(map-early.js)에서 미리 물은 지도 설정 · 코스(점검 16차 K2) - 한 번만
        return (early || fetch(url, { headers: { "Accept": "application/json" } })).then(function (r) {
            return r.json().catch(function () { return { success: false, message: T("응답을 읽지 못했습니다 (HTTP ", "Could not read the response (HTTP ") + r.status + ")" }; })
                .then(function (j) {
                    if (!r.ok || !j.success) {
                        var err = new Error(j.message || ("HTTP " + r.status));
                        err.data = j;   // 없는 코스면 같은 산 코스(similar)
                        throw err;
                    }
                    return j;
                });
        });
    }

    // 두 점 사이 방위각은 RF.bearingOf(위도, 경도 차례) 하나로(점검 19차 C3 - 여기만 경도 · 위도 차례인 같은 이름 함수가 있어 헷갈렸음)
    /** a → b 로 가는 가장 짧은 회전(-180 ~ 180). */
    function angleDiff(a, b) { return ((b - a + 540) % 360) - 180; }

    /** 진행 거리 d(m)의 위치 · 고도(course-kit.js). */
    var at = RF.at;

    /** 코스 길이에 맞춘 따라가기 줌 · 앞을 보는 거리 · 비행 시간(1× 기준). 등산로부터 장거리까지 한 식으로. */
    function flightPlan(totalM) {
        var k = Math.max(totalM / 1000, 0.5);
        return {
            zoom: Math.max(10.3, Math.min(16.1, 16.1 - 0.6 * Math.log2(k / 5))),   // 영상처럼 가깝게
            lookAhead: Math.max(150, Math.min(totalM * 0.04, 8000)),
            durationMs: RF.flightMs(totalM)   // 시험 걷기 1× 와 같은 시간(course-kit)
        };
    }

    // ------------------------------------------------------------------ 지도

    /**
     * 3D 비행 영상 바탕을 우리 지도로(2026-11-23 홍TV님 "3D 비행 영상 바탕을 우리 지도로") - RFMap.open 의 모양 위에 3D 지형 · 하늘을 얹음.
     * 우리 지도의 층을 모두 그대로 씀(2026-11-23 홍TV님 "3D 비행에 뺀 것 다 넣어도 되겠어" - 작은 길 · 아파트 · 생활 시설 · 가게 · 산길 글자도). 위성(V-World)은 영상에 쓰지 않음.
     */
    function videoStyle(cfg, vs) {
        var st = buildStyle(cfg), out = Object.assign({}, vs, { terrain: st.terrain, sky: st.sky });
        var t = Object.assign({}, st.sources.terrain);
        delete t.attribution;   // 지형 출처는 우리 지도의 음영(hillshade) 자료에 이미 있음 - 두 번 나오지 않게(2026-11-23 PC)
        out.sources = Object.assign({}, vs.sources, { terrain: t });
        return out;
    }

    function buildStyle(cfg) {
        var demSource = {
            type: "raster-dem", tiles: [cfg.demUrl], encoding: "terrarium", tileSize: 256, maxzoom: 14,
            attribution: T("지형: ", "Terrain: ") + "<a href=\"https://registry.opendata.aws/terrain-tiles/\" target=\"_blank\" rel=\"noopener\">Terrain Tiles (AWS Open Data)</a>"
        };
        var sources = {
            // 지형과 음영은 출처를 따로 둡니다(MapLibre 권장 - 같은 출처를 쓰면 음영 해상도가 떨어집니다).
            // 받는 양 줄이기(2026-11-03 홍TV님 점검 P1): 지형은 z14 까지(z15 는 3D 에서 거의 차이 없음), 음영은 z12 까지(더 확대하면 늘려 씀) -
            // 둘의 maxzoom 이 달라 한 출처로 합칠 수 없음. 선명함은 홍TV님이 눈으로 봄
            terrain: demSource,
            hillshade: Object.assign({}, demSource, { maxzoom: 12 })
        };
        var layers = [{ id: "bg", type: "background", paint: { "background-color": cfg.vworldKey ? "#1b2430" : "#dcd6c6" } }];
        if (cfg.vworldKey) {
            var key = encodeURIComponent(cfg.vworldKey);
            sources.sat = {
                type: "raster", tileSize: 256, minzoom: 6, maxzoom: 19,
                tiles: ["https://api.vworld.kr/req/wmts/1.0.0/" + key + "/Satellite/{z}/{y}/{x}.jpeg"],
                attribution: T("위성사진: ", "Satellite: ") + "<a href=\"https://www.vworld.kr\" target=\"_blank\" rel=\"noopener\">" + T("국토교통부 V-World", "MOLIT V-World") + "</a>"
            };
            sources.label = {
                type: "raster", tileSize: 256, minzoom: 6, maxzoom: 19,
                tiles: ["https://api.vworld.kr/req/wmts/1.0.0/" + key + "/Hybrid/{z}/{y}/{x}.png"]
            };
            layers.push({ id: "sat", type: "raster", source: "sat" });
            layers.push({ id: "hillshade", type: "hillshade", source: "hillshade", minzoom: 9,   // 위성사진 위 옅은 음영 - 넓게 볼 때는 안 보여 받지 않음(P1)
                paint: { "hillshade-exaggeration": 0.25, "hillshade-shadow-color": "#000000" } });
            // 지명 · 도로 겹침. 글자가 길을 따라 비스듬히 쓰여 우리 이름표와 겹치므로 비행 중에는 흐리게 숨깁니다(setMapLabels).
            layers.push({ id: "label", type: "raster", source: "label",
                paint: { "raster-opacity": 0.9, "raster-opacity-transition": { duration: 800, delay: 0 } } });
        } else {
            // 위성사진 키가 없으면 지형 음영만으로 그립니다(산 모양은 그대로 보입니다).
            layers.push({ id: "hillshade", type: "hillshade", source: "hillshade",
                paint: { "hillshade-exaggeration": 0.65, "hillshade-shadow-color": "#3d4a3a",
                         "hillshade-highlight-color": "#fbf7ea", "hillshade-accent-color": "#5f6f55" } });
        }
        return {
            version: 8,
            sources: sources,
            layers: layers,
            terrain: { source: "terrain", exaggeration: 1.25 },
            sky: { "sky-color": "#7fb4e8", "horizon-color": "#d9e8f5", "fog-color": "#e8eef4",
                   "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.35 }
        };
    }

    function addRouteLayers() {
        // 코스 출발점(목록과 같은 코스들) - 가까운 것은 묶어서 큰 원으로. 누르면 그 코스를 엽니다.
        map.addSource("starts", { type: "geojson", data: startsData(), cluster: true, clusterRadius: 42, clusterMaxZoom: 13 });
        map.addLayer({ id: "starts-cluster", type: "circle", source: "starts", filter: ["has", "point_count"],
            paint: { "circle-color": "rgba(255,183,3,0.82)", "circle-stroke-color": "#ffffff", "circle-stroke-width": 2,
                     "circle-radius": ["step", ["get", "point_count"], 13, 10, 17, 50, 22, 200, 28] } });
        map.addLayer({ id: "starts-point", type: "circle", source: "starts", filter: ["!", ["has", "point_count"]],
            paint: { "circle-color": ROUTE_COLOR, "circle-radius": 6, "circle-stroke-color": "#ffffff", "circle-stroke-width": 2 } });
        map.on("click", "starts-point", function (e) {
            var f = e.features && e.features[0];
            if (f) select(f.properties.id);
        });
        map.on("click", "starts-cluster", function (e) {
            var f = e.features && e.features[0];
            if (!f) return;
            Promise.resolve(map.getSource("starts").getClusterExpansionZoom(f.properties.cluster_id)).then(function (z) {
                map.easeTo({ center: f.geometry.coordinates, zoom: z + 0.5 });
            });
        });
        // 넓은 범위: 격자 칸마다 코스 수(원 크기). 누르면 그쪽으로 확대합니다.
        map.addSource("grid", { type: "geojson", data: gridData() });
        map.addLayer({ id: "grid-circle", type: "circle", source: "grid",
            paint: { "circle-color": "rgba(255,183,3,0.82)", "circle-stroke-color": "#ffffff", "circle-stroke-width": 2,
                     "circle-radius": ["step", ["get", "n"], 6, 10, 8, 50, 10, 200, 13, 1000, 16] } });
        map.on("click", "grid-circle", function (e) {
            var f = e.features && e.features[0];
            if (f) map.easeTo({ center: f.geometry.coordinates, zoom: map.getZoom() + 2 });
        });
        ["starts-point", "starts-cluster", "grid-circle"].forEach(function (id) {
            map.on("mouseenter", id, function () { map.getCanvas().style.cursor = "pointer"; });
            map.on("mouseleave", id, function () { map.getCanvas().style.cursor = ""; });
        });

        map.addSource("route", { type: "geojson", lineMetrics: true, data: emptyLine() });
        map.addSource("head", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        // 남은 길 - 흐린 가는 선(비행 전에도 코스가 보이게)
        map.addLayer({ id: "route-all", type: "line", source: "route",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": "#e8fff4", "line-opacity": 0.55, "line-width": 2 } });
        // 지나온 길 - 어두운 테두리 + 번짐 + 본선(밝은 위성사진 위에서도 또렷하게)
        map.addLayer({ id: "route-casing", type: "line", source: "route",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-width": 7, "line-opacity": 0.35, "line-gradient": progressGradient(0, "rgba(0,20,30,1)") } });
        map.addLayer({ id: "route-glow", type: "line", source: "route",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-width": 12, "line-blur": 8, "line-opacity": 0.5, "line-gradient": progressGradient(0) } });
        map.addLayer({ id: "route-done", type: "line", source: "route",
            layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-width": 4, "line-gradient": progressGradient(0) } });
        // 자료가 끊긴 구간 - 붉은 점선(따라가기와 같게, 2026-10-30)
        map.addSource("gaps", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "gaps", type: "line", source: "gaps", layout: { "line-cap": "round" },
            paint: { "line-color": "#ff5a3c", "line-width": 5, "line-dasharray": [1, 1.6] } });
        // 현재 위치 바닥의 번짐 - 숨 쉬듯 커졌다 작아집니다(tick 에서). 위치 표시 자체는 동그란 배지(headMarker)
        map.addLayer({ id: "head-halo", type: "circle", source: "head",
            paint: { "circle-radius": 14, "circle-color": LINE_COLOR, "circle-opacity": 0.35, "circle-blur": 0.5,
                     "circle-pitch-alignment": "map" } });
    }

    function emptyLine() { return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } }; }

    /** 경로선 0~p 만 칠하는 색 식. p 는 0~1 (line-progress 는 선 길이 비율입니다). */
    function progressGradient(p, color) {
        var on = color || LINE_COLOR, clear = "rgba(56,217,234,0)";
        if (p <= 0.0001) return ["step", ["line-progress"], clear, 1, clear];
        if (p >= 0.9999) return ["step", ["line-progress"], on, 1, on];
        return ["step", ["line-progress"], on, p, clear];
    }

    function setProgressPaint(p) {
        var g = progressGradient(p);
        map.setPaintProperty("route-done", "line-gradient", g);
        map.setPaintProperty("route-glow", "line-gradient", g);
        map.setPaintProperty("route-casing", "line-gradient", progressGradient(p, "rgba(0,20,30,1)"));
    }

    // ------------------------------------------------------------------ 코스 목록

    function startsData() {
        // 넓은 범위(목록이 잘림)에서는 앞 300개 출발점 대신 격자 칸별 코스 수(gridData)를 그립니다
        if (grid) return { type: "FeatureCollection", features: [] };
        return { type: "FeatureCollection", features: courses.filter(function (c) {
            return !cur || c.course_id !== cur.id;
        }).map(function (c) {
            return { type: "Feature", properties: { id: c.course_id, name: c.name },
                     geometry: { type: "Point", coordinates: [+c.start_lon, +c.start_lat] } };
        }) };
    }

    /** 격자 칸마다 코스 수 - 칸 안 출발점들의 평균 자리에 원 하나(2026-10-09 - 전국을 볼 때 이름 순 앞 300개만 찍히던 것). */
    function gridData() {
        return { type: "FeatureCollection", features: (grid || []).map(function (g) {
            return { type: "Feature", properties: { n: +g.n }, geometry: { type: "Point", coordinates: [+g.lon, +g.lat] } };
        }) };
    }

    /** 격자 원들의 코스 수 합 - 지도 범위 안 코스 수. */
    function gridTotal() {
        return (grid || []).reduce(function (s, g) { return s + (+g.n); }, 0);
    }

    /**
     * 지금 지도 범위(경위도 사각형 [서, 남, 동, 북]). 기울인 화면은 바깥 사각형입니다.
     * 2026-10-10 점검: 0.01°(약 1km) 칸으로 바깥쪽으로 넓혀 맞춥니다 - 조금씩 끌 때마다 주소가 달라 캐시 · 서버를 매번 거치던 것.
     */
    function viewBbox() {
        var b = map.getBounds();
        var w = Math.max(-180, Math.floor(b.getWest() * 100) / 100), e = Math.min(180, Math.ceil(b.getEast() * 100) / 100);
        var s = Math.max(-85, Math.floor(b.getSouth() * 100) / 100), n = Math.min(85, Math.ceil(b.getNorth() * 100) / 100);
        if (w >= e || s >= n) return null;
        return [w, s, e, n];
    }

    /** 바깥 사각형 a 안에 b 가 다 들어가는지. */
    function bboxInside(b, a) { return b[0] >= a[0] && b[1] >= a[1] && b[2] <= a[2] && b[3] <= a[3]; }

    // 마지막으로 다 받은(잘리지 않은 · truncated=false) 지도 범위 목록 {bb, kind, courses}. 그 안으로 확대 · 이동하면 다시 묻지 않고 거릅니다.
    var lastView = null;

    /**
     * 목록 다시 받기. 검색어가 있으면 전국에서 이름으로, 없으면 지금 지도 범위 안에서.
     * 늦게 온 옛 응답이 새 목록을 덮지 않게 순번(seq)을 봅니다.
     */
    // 2026-10-09 점검: 빈 범위에서 종류 탭을 보면 지도를 움직일 때마다 같은 전국 목록을 다시 물었습니다 - 종류마다 10분 기억
    var nationwideMemo = {};
    function nationwide(kind) {
        var m = nationwideMemo[kind];
        if (m && Date.now() - m.t < 600000) return m.p;
        var p = getJson("api/courses?kind=" + kind).then(function (all) { all.nationwide = true; return all; });
        nationwideMemo[kind] = { t: Date.now(), p: p };
        p.catch(function () { delete nationwideMemo[kind]; });
        return p;
    }

    function loadCourses() {
        list.later = false;
        var url = "api/courses?", bb = null, kind = list.kind;
        var askBb = null;   // 서버에 묻는 범위(내 주변이면 고정 격자로 넓힌 것)
        if (list.q) url += "q=" + encodeURIComponent(list.q);
        else if (map) {
            bb = viewBbox();
            // 2026-10-11 위치기반서비스 비신고 요건 ②: '내 주변 코스' 로 내 위치에 맞춘 화면이면 그 범위가 곧 내 위치라,
            // 모든 사용자에게 같은 고정 격자(RF.snapOut, 약 10km)로 넓혀 묻고 지금 화면 안만 핸드폰에서 거릅니다
            // 2026-11-07 전체 점검 3단계: 내 주변이 아니어도 같은 격자로 - 지도를 조금씩 끌 때마다 주소가 달라 서버 캐시(ResultCache)를 못 쓰던 것.
            // 넓힌 칸이 넘쳐 잘렸으면(붐비는 곳을 크게 확대) 내 주변이 아닐 때만 지금 화면 그대로 한 번 더 물음(아래)
            askBb = bb ? RF.snapOut(bb) : null;
        }
        var bboxQ = function (b) { return "bbox=" + b.map(function (v) { return v.toFixed(2); }).join(",") + (kind ? "&kind=" + kind : ""); };
        if (askBb) url += bboxQ(askBb);
        else if (kind) url += "&kind=" + kind;   // 등산 · 걷기 · 자전거
        var seq = ++list.seq;
        // 2026-10-10 점검: 다 받은 범위 안이면 서버에 묻지 않고 그 목록에서 지금 범위만 거릅니다(비어서 전국을 봐야 하면 물음)
        if (bb && lastView && lastView.kind === kind && bboxInside(bb, lastView.bb)) {
            var inside = lastView.courses.filter(function (x) {
                return +x.start_lon >= bb[0] && +x.start_lat >= bb[1] && +x.start_lon <= bb[2] && +x.start_lat <= bb[3];
            });
            if (inside.length || !kind) {
                showCourses({ courses: inside, truncated: false });
                return Promise.resolve();
            }
        }
        return getJson(url).then(function (j) {
            if (j.truncated && askBb && !list.near && seq === list.seq && (askBb[0] < bb[0] || askBb[1] < bb[1] || askBb[2] > bb[2] || askBb[3] > bb[3])) {
                askBb = bb;
                return getJson("api/courses?" + bboxQ(bb));
            }
            return j;
        }).then(function (j) {
            if (askBb && !j.truncated) lastView = { bb: askBb, kind: kind, courses: j.courses || [] };
            if (askBb && askBb !== bb) {   // 넓혀 물었으면 지금 화면 안만
                j.courses = (j.courses || []).filter(function (x) {
                    return +x.start_lon >= bb[0] && +x.start_lat >= bb[1] && +x.start_lon <= bb[2] && +x.start_lat <= bb[3];
                });
            }
            // 종류 탭(걷기 · 자전거)인데 지금 지도 범위에 하나도 없으면 전국에서 그 종류를 보여 줍니다
            // (둘레길 · 자전거길은 해안 · 강을 따라 있어 산을 보고 있으면 범위 밖일 때가 많습니다)
            if (bb && list.kind && !(j.courses || []).length) {
                return nationwide(list.kind);
            }
            return j;
        }).then(function (j) {
            if (seq !== list.seq) return;
            showCourses(j);
        }).catch(function (e) {
            if (seq !== list.seq) return;
            listMessage(T("코스 목록을 불러오지 못했습니다: ", "Could not load trails: ") + e.message);
        });
    }

    /** 받은 목록을 목록 · 지도에 넣습니다. */
    function showCourses(j) {
        courses = j.courses || [];
        list.truncated = !!j.truncated;
        list.nationwide = !!j.nationwide;
        grid = j.grid && j.grid.length ? j.grid : null;
        renderList();
        if (map.getSource("starts")) map.getSource("starts").setData(startsData());
        if (map.getSource("grid")) map.getSource("grid").setData(gridData());
    }

    /** 지도를 움직인 뒤 잠깐 멈추면 그 범위로 목록을 다시 받습니다(검색 중 · 비행 중에는 그대로). */
    function scheduleViewLoad() {
        if (list.q || anim.running) return;
        clearTimeout(list.timer);
        list.timer = setTimeout(loadCourses, 450);
    }

    function listMessage(text) {
        var box = $("list");
        box.textContent = "";
        var e = document.createElement("div");
        e.className = "empty";
        e.textContent = text;
        box.appendChild(e);
    }

    function renderList() {
        var box = $("list");
        box.textContent = "";
        // 2026-10-09 홍TV님: 검색어를 넣거나 📍 내 주변 코스를 누르기 전에는 목록을 보이지 않습니다(지도의 원 · 출발점은 그대로)
        if (!list.q && !list.near && !cur) {
            var hint = document.createElement("div");
            hint.className = "empty";
            hint.textContent = EN ? "Type a " + searchWord(list.kind) + " name above or tap 📍 Near me." : "위에 " + searchWord(list.kind) + " 이름을 넣거나 📍 내 주변 코스를 누르세요.";
            box.appendChild(hint);
            return;
        }
        var head = document.createElement("div");
        head.className = "count";
        head.textContent = EN ? (grid
            ? num(gridTotal()) + " in this map area - showing the " + num(courses.length) + " nearest the center. Tap a circle on the map, zoom in or search."
            : (list.q ? "\u201C" + NM(list.q) + "\u201D: " : list.nationwide ? (courses.length ? "None here - all " + RF.kindOf(list.kind).label.toLowerCase() + " trails in Korea: " : "All " + RF.kindOf(list.kind).label.toLowerCase() + " trails in Korea: ") : "In this map area: ")
                + num(courses.length) + (list.truncated ? "+ - showing the first " + num(courses.length) + ". " + (list.q ? "Try a longer search." : "Zoom in or search.") : ""))
            : grid
            ? "지도 범위 안 " + num(gridTotal()) + "개 - 가운데에서 가까운 " + num(courses.length) + "개만 목록에 보여 줍니다. 지도의 원을 누르거나 확대 · 검색하세요."
            : (list.q ? "\u201C" + list.q + "\u201D 검색 "
                : list.nationwide ? (courses.length ? "이 범위에는 없어 전국 " + RF.kindOf(list.kind).label + " 코스 " : "전국 " + RF.kindOf(list.kind).label + " 코스 ") : "지도 범위 안 ") + num(courses.length) + "개"
            + (list.truncated ? " 넘음 - 앞 " + num(courses.length) + "개만 보여 줍니다. " + (list.q ? "검색어를 더 적어 주세요." : "지도를 확대하거나 검색하세요.") : "");
        box.appendChild(head);
        if ($("listStatus")) $("listStatus").textContent = head.textContent;   // 화면 읽기에 몇 개인지(점검 16차 K14 - 목록 전체에 live 를 걸면 너무 많이 읽음)
        if (!courses.length) {
            var e = document.createElement("div");
            e.className = "empty";
            e.textContent = EN ? (list.q ? "No trail names match this search." : list.nationwide ? "No " + RF.kindOf(list.kind).label.toLowerCase() + " trails yet." : "No trails in this area. Move the map or search above.")
                : list.q ? "이름에 이 검색어가 든 코스가 없습니다."
                : list.nationwide ? "아직 " + RF.kindOf(list.kind).label + " 코스가 없습니다. 지도를 옮기거나 위 검색칸에 산 이름을 적어 보세요."
                : "이 범위에 코스가 없습니다. 지도를 옮기거나 위 검색칸에 산 이름을 적어 보세요.";   // 손님에게 개발용 글(배치 이름)을 보이지 않음(점검 16차 K8)
            box.appendChild(e);
            return;
        }
        courses.forEach(function (c) {
            var item = document.createElement("div");
            item.className = "course" + (cur && cur.id === c.course_id ? " on" : "");
            item.dataset.id = c.course_id;
            var nm = document.createElement("div");
            nm.className = "nm";
            RF.showName(nm, c.name);
            var st = document.createElement("div");
            st.className = "st";
            st.textContent = statLine(c);
            item.appendChild(nm);
            item.appendChild(st);
            item.addEventListener("click", function () { select(c.course_id); });
            RF.keyTap(item);   // 키보드로도 고름(점검 16차 K13 - 따라가기 목록과 같게)
            box.appendChild(item);
        });
    }

    function statLine(c) {
        var k = RF.kindOf(c.kind), parts = [(c.kind && c.kind !== "hike" ? k.icon + " " : "") + km(c.distance_m) + "km"];
        var t = RF.standardMs(c.kind, +c.distance_m, c.ascent_m == null ? 0 : +c.ascent_m, c.descent_m == null ? 0 : +c.descent_m);   // 내리막도(2026-11-03 홍TV님)
        parts.push(T("약 ", "about ") + RF.hm(t));
        if (c.ascent_m != null) parts.push(T("오르막 ", "climb ") + num(c.ascent_m) + "m");
        if (c.ele_max_m != null) parts.push(T("최고 ", "top ") + num(c.ele_max_m) + "m");
        return parts.join(" · ");
    }

    // ------------------------------------------------------------------ 코스 하나

    // 2026-10-11 오픈 전 점검: '처음으로' · 같은 코스를 다시 고를 때 같은 코스를 또 받았음 - 최근 5개는 받아 둔 것(실패한 것은 빼서 다시 받게)
    var courseMemo = [];
    // 이은 코스의 길 이름(#…&title=밤골입구 → … - 따라가기 목록의 fly(3D) 가 붙임), 들머리(&head=)
    var joinTitle = (function () { var m = /[#&]title=([^&]*)/.exec(location.hash), t = m ? RF.safeDecode(m[1]) : ""; return t && t.length <= 60 ? t : ""; })();
    var joinExtra = RF.joinHashExtra(location.hash);
    function courseData(id) {
        for (var i = 0; i < courseMemo.length; i++) if (courseMemo[i].id === id) return courseMemo[i].p;
        // 이은 코스(탐방 안내도 대표 코스 - 숨은벽 · 백운대(밤골))는 조각을 받아 하나로(2026-10-30 홍TV님 "우리가 그 코스를 만들면 되잖아")
        var parts = RF.parseJoinId(id);
        var p = !parts ? getJson("api/course?id=" + encodeURIComponent(id))
            : Promise.all([Promise.all(RF.partBases(parts).map(function (b) { return getJson("api/course?id=" + encodeURIComponent(b)); })), parkNotes()]).then(function (r2) {
                var rs = RF.partAnswers(parts, RF.partBases(parts), r2[0]).map(function (j, i) { return RF.fixPart(r2[1], parts[i].base, j); });   // 조각마다 산 안내로 이름 다듬기(따라가기와 같게)
                var c = RF.joinedCourse(id, parts, rs);   // 같은 코스를 앞뒤로 쓰면 한 번만 받음
                if (/[#&]rev=1(&|$)/.test(location.hash)) c = RF.reverseCourse(c);
                if (joinTitle) c.course.name = RF.titledName(c.course.name, joinTitle);
                var hm = /[#&]head=([^&]*)/.exec(location.hash);
                RF.applyHead(c, hm ? RF.safeDecode(hm[1]) : "", joinTitle);   // 들머리 이름 · 원점회귀 이름(따라가기와 같게)
                return RF.toApi(c);
            });
        courseMemo.unshift({ id: id, p: p });
        if (courseMemo.length > 5) courseMemo.pop();
        p.catch(function () { courseMemo = courseMemo.filter(function (m) { return m.p !== p; }); });
        return p;
    }

    var notesOnce = null;   // data/park-notes.json 약속
    /** 산 안내(park-notes parks) - 한 번만 받음(2026-10-30 점검: 코스를 고를 때마다 받았음), 못 받았으면 다음에 다시. 없으면 null. */
    function parkNotes() {
        return notesOnce || (notesOnce = fetch("data/park-notes.json").then(function (x) { return x.json(); }).then(function (d) { return d && d.parks; }).catch(function () { notesOnce = null; return null; }));
    }
    var selectSeq = 0;   // 2026-10-09 점검: 늦게 온 앞 코스가 새로 고른 코스를 덮지 않게
    function select(id) {
        var my = ++selectSeq;
        stop();
        show(null);
        setListOpen(false);   // 고른 코스가 보이게 목록을 접음 - 넓은 화면도(2026-10-13 홍TV님: 공유 링크로 열었는데 목록이 보였음)
        // 코스 자료와 지도 준비를 같이 기다립니다(느린 기기에서 지도 타일이 늦어도 목록은 먼저 뜹니다).
        // 'gpx-' 코스는 이 기기에 둔 GPX(📂 GPX 열기 - 따라가기와 같이 씀)
        var data = RF.isGpxId(id) ? RF.storedGpx(id) : courseData(id);
        // 산 안내(park-notes) - 바로잡은 탐방로 이름 · 산마다 다른 지명을 따라가기와 같게(2026-10-13 PC: "구기분소 → 대남문" 이 "헤원사삼거리 → 대남문" 과 달랐음)
        var notesP = parkNotes();
        return Promise.all([data, mapReady, notesP]).then(function (r) {
            if (my !== selectSeq) return;
            var j = r[0];
            if (j && j.course && r[2]) {
                if (!RF.parseJoinId(id)) j.course.name = RF.noteTrailName(r[2], id, j.course.name);   // 이은 코스는 첫 조각 ID 로 공단 이름이 붙지 않게
                var pk = RF.parkOf(j.course.name), nm = pk && r[2][pk] && r[2][pk].names;
                if (nm) j.course.name = RF.aliasName(j.course.name, nm);
            }
            clearMarkers();
            var pts = j.points;
            if (!pts || pts.length < 2) throw new Error("경로 점이 없습니다.");
            var c = RF.fromApi(id, j);   // 이름표는 여기서 다듬고 같은 곳 겹침을 뺍니다
            c.plan = flightPlan(c.total);
            cur = c;
            // 고른 코스의 출발점은 "출발" 이름표와 겹치므로 점 자료에서 뺍니다(묶음 원에도 안 들어가게)
            map.getSource("starts").setData(startsData());
            try { history.replaceState(null, "", "#c=" + encodeURIComponent(id) + (RF.parseJoinId(id) ? joinExtra : "") + (fromTag ? "&from=" + fromTag : "") + (fromMountain ? "&m=" + encodeURIComponent(fromMountain) : "")); } catch (e) { /* 주소를 못 바꿔도 됩니다 */ }

            map.getSource("route").setData({ type: "Feature", properties: {},
                geometry: { type: "LineString", coordinates: c.lon.map(function (lon, i) { return [lon, c.lat[i]]; }) } });
            if (map.getSource("gaps")) map.getSource("gaps").setData(RF.gapLines(c));   // 끊긴 구간 붉은 점선
            anim.d = 0;
            setPlayButton();   // '▶ 이어서' 가 남지 않게(같은 코스를 다시 고를 때 - 2026-10-11)
            setProgressPaint(0);
            addMarkers(c);
            setHead(at(c, 0));   // 고르자마자 출발점에 종류별 배지(등산객 · 걷는 사람 · 자전거) - 이름표보다 위에
            c.captions = buildCaptions(c);
            c.capIdx = 0;
            hideCaption();

            RF.showName($("courseName"), j.course.name);
            // 난이도 - 목록 · 산 페이지와 같은 기준(가장 가파른 1km 포함, 2026-10-18 PC: 코스 화면에는 안 나왔음)
            var lvChip = (j.course.kind === "hike" || j.course.kind === "trek") && RF.levelChip(+j.course.distance_m || c.total, j.course.ascent_m != null ? +j.course.ascent_m : null, EN, RF.steepest(c.dist, c.ele), j.info);   // 공단 난이도가 있으면 그것(2026-11-03)
            if (lvChip) { $("courseName").appendChild(document.createTextNode(" ")); $("courseName").appendChild(lvChip); }
            favCur = RF.isGpxId(id) ? null : { id: id, x: RF.parseJoinId(id) ? RF.favJoinExtra(location.hash, j.course.name) || undefined : undefined, name: j.course.name, kind: j.course.kind, dist: Math.round(+j.course.distance_m || c.total),
                                                  asc: j.course.ascent_m != null ? Math.round(+j.course.ascent_m) : null };
            favBtn.refresh();
            var gap0 = RF.shownGaps(c)[0];   // 등산 코스만(내 GPX · 걷기 · 자전거 직선 길은 빼고)
            var official = RF.infoText(j.info, +j.course.distance_m || c.total);   // 국립공원 공식 코스 - 공단 기준 시간 · 난이도
            var spots = EN ? spotSummaryEn(j.spots) : RF.spotSummary(j.spots);   // 국립공원 위험지역 · 조망점
            $("courseStat").textContent = statLine(j.course)
                + (j.course.ele_source === "none" ? T(" · 고도 자료 없음", " · no elevation data") : "") + (j.course.summit_miss ? T(" · ⚠ " + j.course.summit_miss + " 정상 미포함", " · ⚠ does not reach " + NM(j.course.summit_miss)) : "") + (gap0 ? T(" · ⚠ 자료가 " + gap0.m + "m 끊긴 구간", " · ⚠ " + gap0.m + " m gap in the data") : "")   /* 따라가기와 같게(2026-10-30) */ + (official ? " · " + official : "") + (spots ? " · " + spots : "");
            setupGuide(c, j, r[2], id);
            $("bottom").style.display = "block";
            $("hud").style.display = "block";
            $("mini").style.display = "block";
            // "🏞 탐방 안내도" 단추는 뺌(2026-10-13 홍TV님) - 탐방 안내도는 따라가기 화면에서
            $("shareBtn").style.display = RF.isGpxId(id) ? "none" : "";   // 이 기기에만 있는 GPX 는 링크로 보낼 수 없습니다
            renderProfile(c);
            placeHud();
            updateHud(0);
            renderList();
            overview(true);
            if (VIDEO) videoRun(c);
        }).catch(function (e) {
            if (my !== selectSeq) return;
            // 배치를 다시 돌려 코스 번호가 바뀐 예전 링크 - 같은 산 코스를 목록에
            var similar = !RF.parseJoinId(id) && e.data && e.data.similar || [];   // 이은 코스는 조각 하나의 비슷한 코스가 아니라 그냥 오류로(2026-10-30 점검)
            if (similar.length) {
                courses = similar;
                list.later = false;   // 같은 산 코스 목록을 펼 때 덮지 않게(K3)
                list.truncated = false;
                list.nationwide = false;
                renderList();
                show(T("이 코스는 자료가 새로 바뀌어 번호가 달라졌습니다. 목록에서 같은 산의 코스를 골라 주세요.", "This trail's data was updated and its number changed. Pick it again from this mountain's trails."));
            } else {
                show(T("코스를 불러오지 못했습니다: ", "Could not load the trail: ") + e.message);
            }
        });
    }

    // ------------------------------------------------------------------ 아래 안내(2026-10-14 홍TV님 - 먼저 가야산)

    /**
     * fly(3D) 아래 안내 단추 - 가는 길 · 날씨 · 숙박 · 식당 · 일정 · 지점 · 위험. 국립공원 공단 코스(knps-)마다(처음엔 가야산만 - park-notes guide3d).
     * 위험 · 지점은 누르면 그 자리로 날아가 3D 로 보여 줍니다. 날씨 · 숙박은 서버(api/weather · api/stays)가 들머리 좌표로 묻습니다(내 위치는 보내지 않음).
     */
    var guide = { c: null, parks: null, id: null, kind: null };

    function setupGuide(c, j, parks, id) {
        // 국립공원 공단 코스 모두(2026-10-14 홍TV님: 가야산에서 보고 다른 국립공원으로 넓힘). 교통 한 줄은 park-notes access 가 있는 곳만
        var pk = RF.parkOf(j.course.name);
        var on = !!(pk && /^knps-/.test(String(id)));
        if (guide.mark) guide.mark.remove();   // 앞 코스에서 띄운 표시 고리
        guide = { c: c, parks: parks, id: String(id).split(",")[0].replace(/[~@].*$/, ""), kind: j.course.kind };
        closeGuide();
        $("guideBar").style.display = on ? "flex" : "none";
        var dangers = (c.spots || []).filter(function (s) { return s.kind === "danger"; }).length;
        $("gDanger").style.display = dangers ? "" : "none";
        $("gDanger").textContent = T("⚠️ 위험 ", "⚠️ Hazards ") + dangers;
    }

    function closeGuide() {
        $("guideSheet").classList.remove("open");
        [].forEach.call($("guideBar").children, function (b) { b.classList.remove("on"); });
    }

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    /** 한 줄 - 글(main) · 작은 글(sub) · 오른쪽(side). onTap 이 있으면 누를 수 있음. */
    function gRow(main, sub, side, onTap) {
        var r = el("div", "gRow" + (onTap ? " tap" : "")), m = el("div", "gMain", main);
        if (sub) m.appendChild(el("small", null, sub));
        r.appendChild(m);
        if (side) r.appendChild(el("div", "gSide", side));
        if (onTap) { r.addEventListener("click", onTap); r.tabIndex = 0; r.setAttribute("role", "button"); }
        return r;
    }

    function gLink(text, href) {
        var a = el("a", null, text);
        a.href = href;
        a.target = "_blank";
        a.rel = "noopener";
        return a;
    }

    /** 🐾 반려동물 - 누르면 그 곳의 반려동물 동반 정보(api/pet, TourAPI)를 줄 아래에 펼침(2026-10-14 홍TV님). */
    var petOpen = null;   // 펼친 반려동물 칸은 하나만 - 다른 곳을 펼치면 먼저 것은 닫음(2026-10-14 홍TV님)
    function petButton(id, box, food) {
        var b = el("a", null, T("🐾 반려동물", "🐾 Pets")), shown = null;
        b.href = "#";
        b.addEventListener("click", function (e) {
            e.preventDefault();
            if (shown && shown.isConnected) { shown.remove(); shown = null; petOpen = null; return; }
            if (petOpen && petOpen.isConnected) petOpen.remove();
            shown = petOpen = el("div", "gPet", T("불러오는 중…", "Loading…"));
            box.appendChild(shown);
            var me = shown;
            getJson("api/pet?id=" + encodeURIComponent(id)).then(function (w) {
                if (shown !== me) return;
                me.textContent = "";
                if (w.unavailable) { me.textContent = T("반려동물 정보를 지금 받지 못했습니다.", "Pet info is unavailable right now."); return; }
                if (!(w.pet || []).length) { me.textContent = EN ? "No pet info (pets may not be allowed - ask the " + (food ? "restaurant" : "place") + ")." : "반려동물 동반 정보가 없습니다(동반 불가이거나 등록 안 됨 - " + (food ? "가게" : "숙소") + "에 확인하세요)."; return; }
                w.pet.forEach(function (p) { me.appendChild(el("div", null, p.k + ": " + p.v)); });
            }).catch(function () { if (shown === me) me.textContent = T("반려동물 정보를 받지 못했습니다.", "Could not get pet info."); });
        });
        return b;
    }

    /**
     * 그 자리로 날아가 비스듬히(안내 칸은 닫음). 카메라 중심 높이는 그 자리 높이(ele - 없으면 코스에서 가장 가까운 점의 높이)로 -
     * 아직 지형 타일을 안 받은 곳은 queryTerrainElevation 이 틀린 값을 줘 높은 곳(위험 지점 1,300m 대 · 상왕봉)에서 화면이 까맣게 됐음(2026-10-14 PC).
     */
    function flyToSpot(lat, lon, ele) {
        closeGuide();
        var c = guide.c;
        if (ele == null && c) {
            var best = Infinity;
            for (var i = 0; i < c.lat.length; i++) {
                var m = RF.distM(+lat, +lon, c.lat[i], c.lon[i]);
                if (m < best && c.ele[i] != null) { best = m; ele = c.ele[i]; }
            }
        }
        // flyTo 는 elevation 을 무시함(MapLibre 5.24 - 2026-10-14 PC: 날아가는 동안 · 끝난 뒤 0) - 다 날아간 뒤 jumpTo 로 높이를 맞춤.
        var t = map.getTerrain && map.getTerrain(), h = ele != null && isFinite(+ele) ? +ele * (t && t.exaggeration ? t.exaggeration : 1) : null;
        // 그 자리를 크게(2026-10-14 홍TV님) - 16. 표시 고리를 잠깐 띄워 어디인지 보이게
        map.flyTo({ center: [+lon, +lat], zoom: 16, pitch: 60, bearing: map.getBearing(), duration: 1600 });
        if (guide.mark) guide.mark.remove();
        // 깜박임은 안쪽 요소에 - Marker 는 바깥 요소의 transform 으로 자리를 잡아, 거기에 애니메이션을 주면 지도 왼쪽 위로 갔음(2026-10-14 PC)
        var dot = el("div", "spotMark");
        dot.appendChild(el("div", "spotRing"));
        guide.mark = new maplibregl.Marker({ element: dot }).setLngLat([+lon, +lat]).addTo(map);
        // 높이를 바꾸면 카메라 자리를 두고 줌이 낮아짐(PC: 처음엔 15.5) - 줌 16 도 함께
        map.once("moveend", function () { if (h != null) map.jumpTo({ elevation: h, zoom: 16 }); });
        clearTimeout(guide.markT);
        guide.markT = setTimeout(function () { if (guide.mark) { guide.mark.remove(); guide.mark = null; } }, 8000);
    }

    /** 시각 "H:MM" - 한국 시간으로(2026-11-07 전체 점검: 따라가기는 11-02 에 한국 시간으로 고쳤는데 3D 는 폰 시간대 그대로였음 - 해외에서 일정을 짤 때 틀림). */
    function clockText(ms) {
        var d = new Date(ms + 9 * 3600000);
        return d.getUTCHours() + ":" + String(d.getUTCMinutes()).padStart(2, "0");
    }

    /** 오늘(한국 날짜) h:m(한국 시간)의 ms. */
    function kstToday(h, m) {
        var k = new Date(Date.now() + 9 * 3600000);
        return Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate(), h, m) - 9 * 3600000;
    }

    // ---- 영어 화면 도구(2026-10-17 - course-kit 의 같은 일을 하는 한국어 함수 대신)
    function spotSummaryEn(spots) {
        var n = { danger: 0, view: 0 };
        (spots || []).forEach(function (s) { if (n[s.kind] != null) n[s.kind]++; });
        // 하나면 단수(2026-11-03 홍TV님 점검: "1 hazard spots")
        return [n.danger ? "⚠️ " + n.danger + (n.danger === 1 ? " hazard spot" : " hazard spots") : "", n.view ? "🔭 " + n.view + (n.view === 1 ? " viewpoint" : " viewpoints") : ""].filter(Boolean).join(" · ");
    }
    var DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    function dayLabelL(date, today) {
        if (!EN) return RF.dayLabel(date, today);
        var d = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)), n = Math.round((d - Date.parse(today + "T00:00:00Z")) / 86400000);
        return (["Today ", "Tomorrow "][n] || "") + DAYS_EN[new Date(d).getUTCDay()] + " " + (+date.slice(5, 7)) + "/" + (+date.slice(8, 10));
    }
    function weatherWordL(sky, pty) {
        if (!EN) return RF.weatherWord(sky, pty);
        return { 1: "🌧 Rain", 2: "🌨 Rain/snow", 3: "❄️ Snow", 4: "🌦 Showers" }[+pty] || { 1: "☀️ Clear", 3: "⛅ Mostly cloudy", 4: "☁️ Overcast" }[+sky] || "-";
    }
    function tempRangeL(tmn, tmx) {
        if (!EN) return RF.tempRange(tmn, tmx);
        return [tmn != null ? "low " + tmn + "℃" : "", tmx != null ? "high " + tmx + "℃" : ""].filter(Boolean).join(" / ");
    }
    var AIR_EN = { "좋음": "Good", "보통": "Moderate", "나쁨": "Unhealthy", "매우나쁨": "Very unhealthy" };
    function airTextL(a) {
        if (!EN) return RF.airText(a);
        if (!a || a.unavailable || (a.pm10 == null && a.pm25 == null)) return "";
        var parts = [];
        if (a.pm10 != null) parts.push("PM10 " + (AIR_EN[a.pm10Word] || a.pm10Word) + " (" + a.pm10 + ")");
        if (a.pm25 != null) parts.push("PM2.5 " + (AIR_EN[a.pm25Word] || a.pm25Word) + " (" + a.pm25 + ")");
        return parts.join(" · ") + " - " + NM(a.station) + " station" + (a.dist_km != null ? " (" + a.dist_km + " km)" : "");
    }
    function airForecastL(a, date) {
        if (!EN) return RF.airForecastText(a, date);
        var f = a && a.forecast && a.forecast[date];
        if (!f || (!f.pm10 && !f.pm25)) return "";
        return [f.pm10 ? "PM10 " + (AIR_EN[f.pm10] || f.pm10) : "", f.pm25 ? "PM2.5 " + (AIR_EN[f.pm25] || f.pm25) : ""].filter(Boolean).join(" · ") + " (forecast)";
    }
    function midLinesL(d) {
        if (!EN) return RF.midLines(d);
        if (!d) return [];
        var half = function (n, w, p) { return (n ? n + " " : "") + (w ? RF.weekendWordEn(w) : "-") + (p != null ? " · rain " + p + "%" : ""); };
        if (d.wfAm === d.wfPm && d.popAm === d.popPm) return [half("", d.wfAm, d.popAm)];
        return [half("AM", d.wfAm, d.popAm), half("PM", d.wfPm, d.popPm)];
    }
    function windNoteL(hours, today) {
        if (!EN) return RF.windNote(hours, today, "들머리");
        return RF.windNote(hours, today, "들머리").map(function (n) {
            var at = dayLabelL(n.day, today) + " around " + n.hour + ":00 at the trailhead " + n.wsd + " m/s";
            return { text: n.wsd >= 10 ? "⚠ Gale - " + at + ". Ridges and summits are windier and it is hard to keep your balance. Consider postponing ridge hikes."
                : "⚠ Strong wind - " + at + ", stronger on ridges. Bring a windbreaker and take care on rocky ridges." };
        });
    }

    /** 제휴 · 후원 링크(api/partners - 설정에 넣은 것만, 2026-10-15). 한 번만 받음. */
    var partnersP = null;
    function partners() {
        return partnersP || (partnersP = getJson("api/partners").catch(function () { return { coupang: {} }; }));
    }

    /** 🎒 추천 상품(2026-11-03 홍TV님 - 챙길 것 목록은 빼고 쿠팡 파트너스 상품 하나만, 한국어 화면만). 설정이 없으면 아무것도 넣지 않음. */
    function drawGear(box) {
        if (EN) return;
        partners().then(function (p) {
            var feat = RF.featuredCard && RF.featuredPick && RF.featuredCard(RF.featuredPick(p.featured));   // 여러 개 가운데 하나(열 때마다 다름)
            if (!feat) return;
            box.appendChild(el("div", "gDay", "🎒 추천 상품 · 광고"));   // 광고 표시는 처음에(2026-11-12 점검 - mountain.js 와 같게)
            box.appendChild(el("div", "gNote", RF.COUPANG_NOTE));
            box.appendChild(feat);
        });
    }

    var guideSeq = 0;   // 아래 안내 칸 순번 - 늦게 온 앞 칸(날씨 등) 답이 뒤에 고른 칸을 덮지 않게(점검 16차 J6)
    function openGuide(kind, btn) {
        var c = guide.c;
        if (!c) return;
        var my = ++guideSeq, live = function () { return my === guideSeq && $("guideSheet").classList.contains("open") && guide.c === c; };
        if (anim.running) stop();
        [].forEach.call($("guideBar").children, function (b) { b.classList.toggle("on", b === btn); });
        var body = $("guideBody"), start = RF.at(c, 0);
        body.textContent = "";
        // 아래 판(버튼 줄) 위에 띄움 - 덮으면 다른 안내 단추를 못 누름
        var bt = $("bottom"), gs = $("guideSheet");
        gs.style.bottom = (document.body.getBoundingClientRect().bottom - bt.getBoundingClientRect().top + 8) + "px";   // 화면 끝 대신 body 끝 - 공통 메뉴가 있으면 body 가 메뉴만큼 짧음(css/nav.css html.rfNavMap, 2026-12-06)
        gs.style.maxHeight = Math.max(160, bt.getBoundingClientRect().top - 90) + "px";
        gs.classList.add("open");
        var title = $("guideTitle");
        if (kind === "road") {
            title.textContent = T("🚗 가는 길", "🚗 Getting there");
            var acc = RF.courseAccess(guide.parks, guide.id);
            var head = (c.pois || []).filter(function (p) { return +p.dist_m < 300; })[0];
            var hn = head ? head.name : "들머리";
            if (acc && acc.car) body.appendChild(gRow(NM(acc.car), T("공단 교통편 안내의 자동차 마지막 구간", "Last part by car (park service transport info)")));
            body.appendChild(gRow(head ? NM(hn) : T(hn, "Trailhead"), T("코스 출발점 · 해발 ", "Trail start · elevation ") + (start.ele != null ? RF.num(start.ele) + "m" : "-")));
            var links = el("div", "gLinks"), nm = String(hn).replace(/[,/?#&]/g, " ").trim();
            links.appendChild(gLink(T("카카오맵 길찾기", "Kakao Map directions"), "https://map.kakao.com/link/to/" + encodeURIComponent(nm) + "," + start.lat.toFixed(6) + "," + start.lon.toFixed(6)));
            if (acc && acc.url) links.appendChild(gLink(T("공단 교통편 ›", "Park transport ›"), acc.url));
            if (EN) links.appendChild(gLink("Google Maps (transit)", "https://www.google.com/maps/dir/?api=1&destination=" + start.lat.toFixed(6) + "," + start.lon.toFixed(6) + "&travelmode=transit"));
            body.appendChild(links);
            // 들머리 3km 안 주차장(전국주차장정보표준데이터 - 2026-10-14 홍TV님). 파일이 없으면(unavailable) 아무것도 안 보임
            var pk = el("div");
            body.appendChild(pk);
            getJson("api/parking?lat=" + start.lat.toFixed(4) + "&lon=" + start.lon.toFixed(4)).then(function (w) {
                if (w.unavailable || !live()) return;
                pk.appendChild(el("div", "gDay", T("🅿 들머리 근처 주차장", "🅿 Parking near the trailhead")));
                var prk = w.radius_km || 3;
                if (!(w.lots || []).length) { pk.appendChild(el("div", "gNote", EN ? "No registered parking within " + prk + " km of the trailhead." : "들머리 " + prk + "km 안에 등록된 주차장이 없습니다.")); return; }
                w.lots.slice(0, 5).forEach(function (p) {
                    var r = gRow(NM(p.name), EN ? [p.fee === "무료" ? "free" : p.fee === "유료" ? "paid" : null, p.spaces != null ? p.spaces + " spaces" : null].filter(Boolean).join(" · ") || null
                        : [p.kind, p.fee, p.spaces != null ? p.spaces + "면" : null].filter(Boolean).join(" · ") || null, RF.km(p.dist_m) + "km");
                    var ln = el("div", "gLinks");
                    ln.appendChild(gLink(T("길찾기", "Directions"), "https://map.kakao.com/link/to/" + encodeURIComponent(String(p.name).replace(/[,/?#&]/g, " ").trim()) + "," + (+p.lat).toFixed(6) + "," + (+p.lon).toFixed(6)));
                    r.querySelector(".gMain").appendChild(ln);
                    pk.appendChild(r);
                });
                pk.appendChild(el("div", "gNote", EN ? "Source: national parking data (data.go.kr) · within " + prk + " km of the trailhead. Check fees and hours on site."
                    : "자료: 전국주차장정보표준데이터(공공데이터포털) · 들머리 " + prk + "km 안" + (prk > 3 ? "(3km 안에 없어 넓혀 찾음)" : "")
                    + " · 요금 · 운영 시간은 현지에서 확인하세요."));
            }).catch(function () { /* 주차장 없이 */ });
            body.appendChild(el("div", "gNote", T("산행할 때는 따라가기 화면의 길찾기가 지금 위치에서 들머리까지 안내합니다.", "On the day, the Follow screen guides you from where you are to the trailhead.")));
        } else if (kind === "danger") {
            title.textContent = T("⚠️ 위험 지점", "⚠️ Hazard spots");
            (c.spots || []).filter(function (s) { return s.kind === "danger"; }).forEach(function (s) {
                body.appendChild(gRow(RF.spotText(s), T("누르면 그 자리로", "Tap to fly there"), null, function () { flyToSpot(s.lat, s.lon, s.ele_m); }));
            });
            body.appendChild(el("div", "gNote", T("국립공원공단 위험지역 자료 - 낙석 · 추락 · 미끄럼 주의 구간입니다.", "Korea National Park Service hazard data - falling rocks, fall risk and slippery sections.")));
        } else if (kind === "poi") {
            title.textContent = T("⛰ 지점", "⛰ Points");
            (c.pois || []).forEach(function (p) {
                if (p.lat == null) return;
                body.appendChild(gRow(RF.poiIcon(p.name) + " " + NM(p.name), p.ele_m != null ? T("해발 ", "elev. ") + RF.num(+p.ele_m) + "m" : null,
                    RF.km(+p.dist_m || 0) + "km", function () { flyToSpot(p.lat, p.lon, p.ele_m); }));
            });
        } else if (kind === "plan") {
            title.textContent = T("🕐 일정", "🕐 Schedule");
            var pick = el("div", "gRow"), lab = el("div", "gMain", T("출발 시각", "Start time")), inp = document.createElement("input");
            inp.type = "time";
            inp.value = "08:00";
            inp.setAttribute("aria-label", T("출발 시각", "Start time"));
            pick.appendChild(lab);
            pick.appendChild(inp);
            body.appendChild(pick);
            var out = el("div");
            body.appendChild(out);
            var draw = function () {
                out.textContent = "";
                var hmv = String(inp.value || "08:00").split(":"), d0 = new Date(kstToday(+hmv[0] || 0, +hmv[1] || 0));   // 출발 시각은 한국 시간
                var sc = RF.scheduleRows(c, d0.getTime(), guide.kind), sun = RF.sunset(d0.getTime(), start.lat, start.lon);
                sc.rows.forEach(function (x) {
                    out.appendChild(gRow(NM(x.name), RF.km(x.d) + "km" + (x.ele != null ? T(" · 해발 ", " · elev. ") + RF.num(x.ele) + "m" : ""), clockText(x.at)));
                });
                var late = sun && sc.end > sun - 30 * 60000;
                var endRow = gRow(T("도착", "Finish"), T("걸리는 시간 ", "Time ") + RF.hm(sc.end - d0.getTime(), true), clockText(sc.end));
                if (late) endRow.classList.add("gWarn");
                out.appendChild(endRow);
                if (sun) out.appendChild(el("div", "gNote" + (late ? " gWarn" : ""), T("오늘 일몰 ", "Sunset today ") + clockText(sun)
                    + (late ? T(" - 해 지기 30분 전까지 못 내려올 수 있습니다. 더 일찍 떠나세요.", " - you may not be down 30 minutes before sunset. Start earlier.") : "")));
                var official = RF.infoText(c.info, c.total);
                out.appendChild(el("div", "gNote", T(/^(hike|trek)$/.test(String(c.course && c.course.kind || "hike")) ? "국립공원공단 기준(1km 34분, 쉬는 시간 포함)으로 어림했습니다." : "표준 소요 시간(거리 · 오른 높이)으로 어림했습니다.",
                    /^(hike|trek)$/.test(String(c.course && c.course.kind || "hike")) ? "Estimated at the Korea National Park Service pace (34 min per km, rests included)." : "Estimated from standard pace (distance and climb).") + (official ? " " + official + "." : "")));
            };
            inp.addEventListener("change", draw);
            inp.addEventListener("input", draw);
            // 🌄 일출 산행 - 가장 높은 점에서 일출을 보려면 출발 시각을 맞춤(2026-10-15 홍TV님). 오늘 일출이 지났으면 내일
            var upMs = RF.msToTop(c), topI = c.ele.indexOf(Math.max.apply(null, c.ele.filter(function (e) { return e != null; })));
            var tp = topI >= 0 ? RF.at(c, c.dist[topI]) : start, rise = RF.sunrise(Date.now(), tp.lat, tp.lon);
            if (rise && rise < Date.now()) rise = RF.sunrise(Date.now() + 86400000, tp.lat, tp.lon);
            if (rise) {
                var sb = el("a", "gPetToggle", EN ? "🌄 To see sunrise (" + clockText(rise) + ") from the top, start at " + clockText(RF.sunriseStart(rise, upMs)) + " - tap to set"
                    : "🌄 일출(" + clockText(rise) + ")을 정상에서 보려면 " + clockText(RF.sunriseStart(rise, upMs)) + " 출발 - 누르면 출발 시각을 맞춤");
                sb.href = "#";
                sb.addEventListener("click", function (e) {
                    e.preventDefault();
                    var s0 = new Date(RF.sunriseStart(rise, upMs) + 9 * 3600000);   // 한국 시간
                    inp.value = String(s0.getUTCHours()).padStart(2, "0") + ":" + String(s0.getUTCMinutes()).padStart(2, "0");
                    draw();
                });
                body.insertBefore(sb, out);
            }
            var fire = RF.fireNote(Date.now());
            if (fire) body.insertBefore(el("div", "gNote gWarn", fire), pick);
            draw();
            var gear = el("div");
            body.appendChild(gear);
            drawGear(gear);
        } else if (kind === "weather") {
            title.textContent = T("☁️ 날씨 (들머리)", "☁️ Weather (trailhead)");
            body.appendChild(el("div", "gNote", T("불러오는 중…", "Loading…")));
            var top = Math.max.apply(null, c.ele.filter(function (e) { return e != null; }).concat([start.ele || 0]));
            // 단기 · 중기예보(4~10일 뒤) · 미세먼지를 한 요청으로(api/wx - 산 페이지와 같음, 2026-10-28 속도 점검: 예전엔 셋)
            var wxK = start.lat.toFixed(4) + "," + start.lon.toFixed(4);
            var wxP = wxMemo[wxK] = getJson("api/wx?lat=" + start.lat.toFixed(4) + "&lon=" + start.lon.toFixed(4));
            wxP.catch(function () { if (wxMemo[wxK] === wxP) delete wxMemo[wxK]; });   // 못 받으면 다음에 다시
            var airP = wxP.then(function (x) { return x.air || null; }).catch(function () { return null; });
            var midP = wxP.then(function (x) { return x.mid || null; }).catch(function () { return null; });
            var region = null;   // 행정동 - 기상청 날씨누리 링크(2026-10-30)
            wxP.then(function (x) { region = x.region || null; return x.weather || { unavailable: true }; }).then(function (w) {
                if (!live()) return;
                body.textContent = "";
                var ab = el("div", "gNote", "");
                body.appendChild(ab);
                airP.then(function (a) {
                    var t = airTextL(a);
                    if (t) ab.textContent = "😷 " + t + T(" · 에어코리아", " · AirKorea"); else ab.remove();
                    Object.keys(dayEls).forEach(function (dd, i) {   // 내일 · 모레는 날 이름 아래에 미세먼지 예보(에어코리아)
                        var f = i ? airForecastL(a, dd) : "";
                        if (f) dayEls[dd].appendChild(el("small", null, "😷 " + f));
                    });
                });
                if (w.unavailable || !(w.hours || []).length) { body.appendChild(el("div", "gNote", T("날씨를 지금 받지 못했습니다. 잠시 뒤 다시 눌러 주세요.", "Weather is unavailable right now. Try again shortly."))); return; }
                windNoteL(w.hours, w.hours[0].t.slice(0, 10)).forEach(function (n) { body.appendChild(el("div", "gNote gWarn", n.text)); });   // 강풍(2026-10-16 홍TV님)
                var day = "", dayEls = {};
                // 2026-10-15 홍TV님: 며칠 뒤 산행 - 단기예보가 주는 날(글피까지) 모두, 날마다 3시간 간격
                w.hours.filter(function (h, i) { return i < 24 || +h.t.slice(11, 13) % 3 === 0; }).forEach(function (h) {
                    var dd = h.t.slice(0, 10);
                    if (dd !== day) {
                        day = dd;
                        var mm = w.days && w.days[dd];
                        dayEls[dd] = body.appendChild(el("div", "gDay", dayLabelL(dd, w.hours[0].t.slice(0, 10)) + (mm && tempRangeL(mm.tmn, mm.tmx) ? " · " + tempRangeL(mm.tmn, mm.tmx) : "")));
                    }
                    var st = RF.summitTemp(h.tmp, start.ele, top), ch = RF.windChill(st, h.wsd);   // 체감 - 정상 기온 + 들머리 바람(능선은 더 셈)
                    body.appendChild(gRow(h.t.slice(11, 13) + T("시  ", ":00  ") + weatherWordL(h.sky, h.pty) + "  " + (h.tmp != null ? h.tmp + "℃" : "-"),
                        (st != null && top - (start.ele || 0) > 200 ? T("정상 약 ", "summit about ") + st + "℃" + (ch != null && ch < st - 1 ? T("(체감 ", " (feels ") + ch + "℃)" : "") + " · " : "") + T("바람 ", "wind ") + (h.wsd != null ? h.wsd + "m/s" : "-"),
                        T("비 ", "rain ") + (h.pop != null ? h.pop + "%" : "-")));
                });
                if (EN) body.appendChild(el("div", "gNote", "Source: Korea Meteorological Administration short-range forecast (" + w.base + ") · 5 km grid at the trailhead. Summit temperature is estimated from elevation."));
                else body.appendChild(el("div", "gNote", "자료: 기상청 단기예보(" + w.base + " 발표) · 들머리 둘레 5km 격자" + (w.near ? "(들머리 격자에 자료가 없어 바로 옆 격자)" : "") + ". 정상 기온은 높이로 어림한 값입니다."));
                var kl = gLink(T("기상청 날씨누리에서 자세히 ›", "More on the KMA weather site (Korean) ›"), RF.kmaLink(region, start.lat, start.lon));   // 날씨누리 동네예보(2026-10-30 홍TV님)
                body.appendChild(el("div", "gNote")).appendChild(kl);
                var midBox = body.appendChild(el("div"));
                midP.then(function (m) {
                    if (!m || m.unavailable || !m.days) return;
                    var last = day, today0 = w.hours[0].t.slice(0, 10), any = false;
                    Object.keys(m.days).sort().forEach(function (dd) {
                        if (dd <= last) return;
                        var d = m.days[dd], ml = midLinesL(d);
                        midBox.appendChild(gRow(dayLabelL(dd, today0), ml.join(" / "), d.tmn != null || d.tmx != null ? (d.tmn != null ? d.tmn : "-") + " ~ " + (d.tmx != null ? d.tmx : "-") + "℃" : null));
                        any = true;
                    });
                    if (any) midBox.appendChild(el("div", "gNote", EN ? "Later days: KMA mid-range forecast (" + m.tmFc + ") · " + RF.regionEn(m.region) + " · temperatures for " + NM(m.city) + "."
                        : "그 뒤: 기상청 중기예보(" + m.tmFc + " 발표) · " + m.region + " 권역 · 기온은 " + m.city + " 기준."));
                });
            }).catch(function () { if (!live()) return; body.textContent = ""; body.appendChild(el("div", "gNote", T("날씨를 받지 못했습니다.", "Could not get the weather."))); });
        } else if (kind === "stay" || kind === "food") {
            var food = kind === "food", what = food ? T("식당", "Restaurants") : T("숙박", "Lodging"), petOnly = !!guide.petOnly;
            title.textContent = food ? T("🍚 들머리 근처 식당", "🍚 Restaurants near the trailhead") : T("🛏 들머리 근처 숙박", "🛏 Lodging near the trailhead");
            body.appendChild(el("div", "gNote", T("불러오는 중…", "Loading…")));
            getJson("api/stays?lat=" + start.lat.toFixed(4) + "&lon=" + start.lon.toFixed(4) + (food ? "&kind=food" : "") + (petOnly ? "&pet=1" : "")).then(function (w) {
                if (!live()) return;   // 🐾 바꾸기도 openGuide 를 다시 불러 순번이 오름 - 앞 답이 뒤 답을 덮지 않음
                body.textContent = "";
                // 🐾 반려동물 동반 가능한 곳만(관광공사 반려동물 동반여행 서비스 - 2026-10-14 홍TV님) - 누르면 다시 받음
                var tg = el("a", "gPetToggle", petOnly ? T("🐾 반려동물 동반 가능한 곳만 보는 중 · 모두 보기", "🐾 Showing pet-friendly places only · show all") : T("🐾 반려동물 동반 가능한 곳만 보기", "🐾 Pet-friendly places only"));
                tg.href = "#";
                tg.addEventListener("click", function (e) { e.preventDefault(); guide.petOnly = !petOnly; openGuide(kind, btn); });
                body.appendChild(tg);
                if (w.unavailable) { body.appendChild(el("div", "gNote", EN ? what + " info is unavailable right now. Try again shortly." : what + " 정보를 지금 받지 못했습니다. 잠시 뒤 다시 눌러 주세요.")); return; }
                var rk = w.radius_km || 5;
                if (!(w.stays || []).length) body.appendChild(el("div", "gNote", EN ? "No " + (petOnly ? "pet-friendly " : "registered ") + what.toLowerCase() + " within " + rk + " km of the trailhead."
                    : "들머리 " + rk + "km 안에 " + (petOnly ? "반려동물과 함께 갈 수 있는 " : "등록된 ") + what + "이 없습니다."));
                w.stays.forEach(function (x) {
                    var r = gRow(EN ? NM(x.name) + " (" + x.name + ")" : x.name, x.addr ? (EN ? "Address (Korean): " + x.addr : x.addr) : null, x.dist_m != null ? RF.km(x.dist_m) + "km" : null);
                    var links = el("div", "gLinks"), nm = String(x.name).replace(/[,/?#&]/g, " ").trim();
                    if (x.tel) { var t = el("a", null, T("📞 전화", "📞 Call")); t.href = "tel:" + String(x.tel).replace(/[^0-9+]/g, ""); links.appendChild(t); }
                    links.appendChild(gLink(T("길찾기", "Directions"), "https://map.kakao.com/link/to/" + encodeURIComponent(nm) + "," + (+x.lat).toFixed(6) + "," + (+x.lon).toFixed(6)));
                    if (x.id) links.appendChild(petButton(x.id, r.querySelector(".gMain"), food));
                    r.querySelector(".gMain").appendChild(links);
                    body.appendChild(r);
                });
                var pk = RF.parkOf(c.course.name), pet = pk && guide.parks && guide.parks[pk] && guide.parks[pk].pet;
                if (pk) {
                    var pn = el("div", "gNote gWarn", EN ? "🐾 Pets are not allowed on most national park trails." + (pet ? " " + NM(pk) + " allows dogs in a trial program (booking needed)." : " Check the park rules before you go.")
                        : "🐾 국립공원 탐방로는 대부분 반려동물과 함께 들어갈 수 없습니다."
                        + (pet ? " " + pk + "은 시범사업으로 반려견 동반 가능(예약): " + pet.text + "." : " 산행 전에 공원 안내를 확인하세요."));
                    if (pet && /^https:\/\//.test(pet.url || "")) { var pl = gLink(T("예약 안내 ›", "Booking info ›"), pet.url); pn.appendChild(document.createTextNode(" ")); pn.appendChild(pl); }
                    body.appendChild(pn);
                }
                if (!food) {   // 아고다 제휴 링크(설정 partner.agoda.url - 2026-10-15). {lat} · {lon} 은 들머리 좌표로
                    var ag = el("div", "gNote");
                    body.appendChild(ag);
                    // 트립닷컴 검색어는 산행 끝 화면과 같게 넓은 지역(시 · 도 + 시 · 군 · 구, RF.areaWide) - 들머리 행정동은 api/wx 가 이미 알려 줌(2026-11-23 홍TV님 "다른 곳도 동일하게")
                    // 행정동은 따로 받음 - 날씨 칸의 응답 약속은 여기(숙박 칸)에 없음(2026-11-23 PC: 그 약속을 불러 숙박 칸 전체가 "받지 못했습니다" 로 깨졌음). 못 받으면 이름 없이
                    // 날씨 칸에서 같은 들머리 api/wx 를 이미 받았으면 그 답의 행정동(점검 19차 P9 - 같은 좌표로 두 번 물었음), 아니면 행정동만
                    var wxHad = wxMemo[start.lat.toFixed(4) + "," + start.lon.toFixed(4)];
                    var regionP = (wxHad || getJson("api/wx?regionOnly=1&lat=" + start.lat.toFixed(4) + "&lon=" + start.lon.toFixed(4))).then(function (j) { return j && j.region && j.region.name; }, function () { return null; });
                    Promise.all([partners(), regionP]).then(function (pr) {
                        var p = pr[0], wide = RF.areaWide(pr[1]);
                        if (!p.agoda && !p.trip) { ag.remove(); return; }
                        var at = function (u) { return u.replace(/\{lat\}/g, start.lat.toFixed(5)).replace(/\{lon\}/g, start.lon.toFixed(5)); };
                        // 링크에 {lat} · {lon} 이 있을 때만 "들머리 근처"(2026-10-28 - 트립닷컴 제휴 링크는 좌표 없이 숙소 첫 화면일 수 있음)
                        var near = function (u, ko, en, koAny, enAny) { return /\{lat\}/.test(u || "") ? T(ko, en) : T(koAny, enAny); };
                        // 트립닷컴은 들머리 좌표 · 이름으로 숙소 검색(RF.tripLink, 2026-10-28) - 이름은 "지리산 백무동" 처럼 공원 + 들머리(카드에 "…에서 직선 거리")
                        var cn = String(c.course && c.course.name || ""), head = (/·\s*([^→·]+?)\s*→/.exec(cn) || [])[1];
                        var tripUrl = p.trip && RF.tripLink(p.trip, start.lat, start.lon, wide || [RF.parkOf(cn), head].filter(Boolean).join(" ") || cn.split("→")[0]);
                        [[p.agoda, near(p.agoda, "🏨 아고다에서 들머리 근처 숙소 더 보기 ›", "🏨 More stays near the trailhead on Agoda ›", "🏨 아고다에서 숙소 찾기 ›", "🏨 Find stays on Agoda ›")],
                            [tripUrl || p.trip, tripUrl ? T("🏨 트립닷컴에서 들머리 근처 숙소 더 보기 ›", "🏨 More stays near the trailhead on Trip.com ›") : T("🏨 트립닷컴에서 숙소 찾기 ›", "🏨 Find stays on Trip.com ›")]].forEach(function (x) {   // 트립닷컴(2026-10-28 승인)
                            if (!x[0]) return;
                            if (ag.childNodes.length) ag.appendChild(document.createTextNode(" · "));
                            var al = gLink(x[1], at(x[0]));
                            al.rel = "noopener sponsored";
                            ag.appendChild(al);
                        });
                        ag.appendChild(document.createTextNode(T(" (제휴 링크 - 예약하면 routefly 가 수수료를 받습니다)", " (affiliate link - routefly earns a commission if you book)")));
                    });
                }
                var kk = /카카오/.test(w.source || "");   // 숙박은 카카오 숙박 분류도(2026-10-29)
                if (EN) body.appendChild(el("div", "gNote", "Source: " + (kk ? "Kakao · " : "") + "Korea Tourism Organization " + (petOnly ? "pet travel service" : "TourAPI") + " · within " + rk + " km of the trailhead, nearest first. "
                    + (food ? "Check opening hours with the restaurant." : "Check booking and prices with the place.")));
                else body.appendChild(el("div", "gNote", "자료: " + (kk ? "카카오 · " : "") + "한국관광공사 " + (petOnly ? "반려동물 동반여행 서비스" : "TourAPI") + (kk ? "" : "(관광공사에 등록된 곳)") + " · 들머리 " + rk + "km 안 · 가까운 순."
                    + (rk > 5 ? " 5km 안에 없어 " + rk + "km 까지 넓혀 찾았습니다." : "")
                    + (food ? " 영업시간 · 휴무는 가게에 확인하세요." : " 예약 · 요금은 숙소에 확인하세요.")));
            }).catch(function () { if (!live()) return; body.textContent = ""; body.appendChild(el("div", "gNote", EN ? "Could not get " + what.toLowerCase() + " info." : what + " 정보를 받지 못했습니다.")); });
        }
    }

    $("guideBar").addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest("button[data-g]") : null;
        if (!b) return;
        if (b.classList.contains("on") && $("guideSheet").classList.contains("open")) { closeGuide(); return; }
        openGuide(b.getAttribute("data-g"), b);
    });
    $("guideClose").addEventListener("click", closeGuide);

    function bounds(c) {
        var b = new maplibregl.LngLatBounds();
        for (var i = 0; i < c.lon.length; i++) b.extend([c.lon[i], c.lat[i]]);
        return b;
    }

    function isNarrow() { return window.innerWidth <= 640; }

    /** 좁은 화면에서는 진행 거리 표시를 아래 판 바로 위에 둡니다(판 높이가 글자 줄바꿈에 따라 달라져서). */
    function placeHud() {
        $("hud").style.bottom = isNarrow() && $("bottom").offsetHeight ? ($("bottom").offsetHeight + 24) + "px" : "";
        placeMini();
    }

    /**
     * 넓은 화면의 작은 평면도(위 142px · 160px)는 창 높이가 낮으면 아래 판의 단추를 덮었음(2026-10-11 PC: 750px 창에서 공유 · 공원 전체 위 17px) -
     * 아래 판 위 남은 높이에 맞춰 줄이고, 80px 도 안 되면 숨깁니다. 좁은 화면은 CSS 그대로(위 12px · 104px).
     */
    function placeMini() {
        var m = $("mini"), b = $("bottom");
        if (isNarrow() || !b.offsetHeight) { m.style.width = m.style.height = m.style.visibility = ""; return; }
        var size = Math.min(160, b.getBoundingClientRect().top - 8 - m.offsetTop);   // 8 = 아래 판과의 틈(크기는 테두리 · 안쪽 여백 포함)
        m.style.width = m.style.height = Math.max(size, 0) + "px";
        m.style.visibility = size < 80 ? "hidden" : "";
    }

    /**
     * 따라가는 동안의 화면 여백. 아래는 고도 그래프 판만큼 비우고, 위를 조금 비워 현재 위치가
     * 화면 가운데보다 살짝 아래에 오게 합니다 - 앞길이 위쪽으로 뻗어 보입니다.
     */
    function flightPadding() {
        var b = $("bottom"), bottom = b.offsetHeight ? b.offsetHeight + 20 : 0;
        return { top: Math.round((window.innerHeight - bottom) * 0.14), left: 0, right: 0, bottom: bottom };
    }

    /** 코스 전체가 보이게(살짝 기울여서). */
    function overview(first) {
        if (!cur) return;
        var n = cur.lon.length - 1;
        map.fitBounds(bounds(cur), {
            padding: { top: 70, bottom: ($("bottom").offsetHeight || 150) + 40, left: window.innerWidth > 640 ? 340 : 40, right: 60 },
            pitch: 50,
            bearing: first ? RF.bearingOf(cur.lat[0], cur.lon[0], cur.lat[n], cur.lon[n]) - 20 : map.getBearing(),
            duration: 1800, maxZoom: 15
        });
    }

    // ------------------------------------------------------------------ 이름표

    var poiIcon = RF.poiIcon;   // 지점 이름으로 아이콘(course-kit.js)

    /** 지도 위 이름표 - 아이콘 + 흰 글씨(영상처럼 상자 없이). 아이콘 자리가 그 지점입니다. more: 같은 자리 다른 이름들. */
    function poiMarker(text, sub, lngLat, cls, more) {
        var el = document.createElement("div");
        el.className = "poi " + (cls || "");
        var lb = document.createElement("div");
        lb.className = "lb";
        lb.textContent = EN ? ({ "출발": "Start", "도착": "Finish" }[text] || NM(text)) : text;   // 아이콘(poiIcon)은 한글 이름 그대로 봄
        (more || []).forEach(function (nm) {
            var m = document.createElement("span");
            m.className = "more";
            m.textContent = NM(nm);
            lb.appendChild(m);
        });
        if (sub) {
            var s = document.createElement("small");
            s.textContent = sub;
            lb.appendChild(s);
        }
        var ic = document.createElement("div");
        ic.className = "ic";
        ic.textContent = poiIcon(text);
        el.appendChild(lb); el.appendChild(ic);
        return new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, 13] }).setLngLat(lngLat).addTo(map);
    }

    function addMarkers(c) {
        var n = c.lon.length - 1;
        var nearStart = c.pois.some(function (p) { return +p.dist_m < 60 && +p.off_route_m < 60; });
        var nearEnd = c.pois.some(function (p) { return +p.dist_m > c.total - 60 && +p.off_route_m < 60; });
        if (!nearStart) c.markers.push({ dist: -1, end: true, m: poiMarker("출발", null, [c.lon[0], c.lat[0]], "always") });
        // 같은 자리(80m 안) 이름표는 하나로 - 대표 이름 + 아래에 다른 이름들
        var groups = RF.groupPois(c.pois, 80);
        var top = RF.summitIndex(groups.map(function (g) { return { name: g.lead.name, names: g.names, ele_m: g.lead.ele_m }; }), c.course.name);
        groups.forEach(function (g, gi) {
            var p = g.lead;
            // 출발 · 도착 자리의 이름표는 그 이름으로 출발 / 도착을 대신합니다(예: 오색(남설악탐방지원센터) · 출발)
            var atStart = +p.dist_m < 60 && +p.off_route_m < 60, atEnd = +p.dist_m > c.total - 60 && +p.off_route_m < 60;
            var sub = [atStart ? T("출발", "Start") : atEnd ? T("도착", "Finish") : null, p.ele_m != null ? num(p.ele_m) + "m" : null]
                .filter(function (x) { return x; }).join(" · ") || null;
            var more = g.names.slice(1, 3);
            if (g.names.length > 3) more[1] += T(" 외 ", " +") + (g.names.length - 3);
            c.markers.push({ dist: +p.dist_m < 60 ? -1 : +p.dist_m, end: atStart || atEnd, top: gi === top,
                m: poiMarker(p.name, sub, [+p.lon, +p.lat], "always", more) });
        });
        if (!nearEnd) c.markers.push({ dist: c.total, end: true, m: poiMarker("도착", null, [c.lon[n], c.lat[n]], "always") });
        showMarkersUpTo(c.total);
        declutterSoon();
    }

    /** 화면에서 포개지는 이름표 숨기기 - 정상 · 출발 · 도착 먼저, 그다음 지금 위치(비행 진행)에 가까운 순. 지도가 움직일 때 0.15초마다. */
    function declutterMarkers() {
        if (!cur || !cur.markers) return;
        var d = anim.d || 0;
        RF.declutter(cur.markers.map(function (k) {
            return { el: k.m.getElement(), prio: k.top ? -2 : k.end ? -1 : Math.abs(Math.max(0, k.dist) - d) };   // 정상이 먼저(출발 이름표가 길어 정상을 가렸음), 그다음 출발 · 도착
        }));
    }
    var declutterTimer = 0;
    function declutterSoon() {
        if (declutterTimer) return;
        declutterTimer = setTimeout(function () { declutterTimer = 0; declutterMarkers(); }, 150);
    }

    // ------------------------------------------------------------------ 자막

    /**
     * 순수 함수 - 비행 중 화면 가운데 큰 자막. 출발 · 지나는 지점 · 거리 이정 · 도착을 코스 자료로 만듭니다.
     * [{d: 보여 줄 진행 거리(m), text, sub}]
     */
    function buildCaptions(c) {
        var out = [], total = c.total, course = c.course || {};
        var startPoi = null, endPoi = null;
        c.pois.forEach(function (p) {
            if (+p.dist_m < 60 && +p.off_route_m < 60 && !startPoi) startPoi = p;
            else if (+p.dist_m > total - 60 && +p.off_route_m < 60) endPoi = p;
        });
        var bare = function (name) { return NM(name.replace(/\(.*\)$/, "").trim() || name); };
        out.push({ d: 0, text: startPoi ? (EN ? "Start at " + bare(startPoi.name) : bare(startPoi.name) + "에서 출발") : T("출발", "Start"),
                   sub: km(total) + "km" + (course.ascent_m != null ? T(" · 오르막 ", " · climb ") + num(course.ascent_m) + "m" : "") });
        c.pois.forEach(function (p) {
            if (p === startPoi || p === endPoi || RF.isAccess(p)) return;   // 주차장 · 정류장(경로 밖)은 자막 없이 지도에만
            var e = p.ele_m != null ? T(" · 해발 ", " · elev. ") + num(p.ele_m) + "m" : "";
            out.push({ d: +p.dist_m, text: NM(p.name), sub: km(+p.dist_m) + T("km 지점", " km") + e });
        });
        // 이름표가 드문 구간은 거리 이정(1/4 · 1/2 · 3/4)으로 채웁니다
        [0.25, 0.5, 0.75].forEach(function (f) {
            var d = total * f;
            var near = out.some(function (x) { return Math.abs(x.d - d) < total * 0.1; });
            if (near) return;
            var p = at(c, d);
            out.push({ d: d, text: T("약 ", "about ") + num(Math.round(d / 100) / 10, 1) + "km", sub: p.ele != null ? T("해발 ", "elev. ") + num(p.ele) + "m" : null });
        });
        out.push({ d: total, text: EN ? (endPoi ? bare(endPoi.name) + " - made it!" : "Finish!") : (endPoi ? bare(endPoi.name) : "도착") + (endPoi ? " 도착!" : "!"),
                   sub: T("총 ", "total ") + km(total) + "km" + (course.ascent_m != null ? T(" · 오르막 ", " · climb ") + num(course.ascent_m) + "m" : "") });
        out.sort(function (a, b) { return a.d - b.d; });
        return out;
    }

    var captionTimer = 0;

    function showCaption(cap) {
        var box = $("caption");
        box.innerHTML = "";
        var t = document.createElement("div"); t.className = "t"; t.textContent = cap.text; box.appendChild(t);
        if (cap.sub) { var s = document.createElement("div"); s.className = "s"; s.textContent = cap.sub; box.appendChild(s); }
        box.classList.add("on");
        clearTimeout(captionTimer);
        captionTimer = setTimeout(function () { box.classList.remove("on"); }, 3200);
    }

    function hideCaption() {
        clearTimeout(captionTimer);
        $("caption").classList.remove("on");
    }

    /** d 까지 지난 자막은 건너뛰도록 다음 자막 번호를 맞춥니다(되감기 · 그래프로 옮길 때). */
    function seekCaptions(d) {
        if (!cur || !cur.captions) return;
        var i = 0;
        while (i < cur.captions.length && cur.captions[i].d < d - 1) i++;
        cur.capIdx = i;
    }

    /** 비행 중 d 에 닿은 자막을 띄웁니다(한 번에 여러 개를 지나면 마지막 것만). */
    function stepCaptions(d) {
        if (!cur || !cur.captions) return;
        var shown = null;
        while (cur.capIdx < cur.captions.length && cur.captions[cur.capIdx].d <= d + 1) shown = cur.captions[cur.capIdx++];
        if (shown) showCaption(shown);
    }

    function showMarkersUpTo(d) {
        if (!cur) return;
        cur.markers.forEach(function (k) {
            k.m.getElement().classList.toggle("on", k.dist <= d + 30);
        });
    }

    function clearMarkers() {
        if (cur) cur.markers.forEach(function (k) { k.m.remove(); });
    }

    // ------------------------------------------------------------------ 고도 그래프

    /** 아래 고도 그래프(지점 이름 · km 눈금) + 작은 평면 지도(km 번호 · 지금 위치) - course-kit.js. */
    function renderProfile(c) {
        c.profile = RF.profile($("profile"), c, { gaps: RF.shownGaps(c), onSeek: function (d) {
            stop();
            anim.d = d;
            seekCaptions(d);
            frameAt(d, true);
        } });
        c.mini = RF.miniMap($("mini"), c);
    }

    // ------------------------------------------------------------------ 비행

    var headMarker = null;

    /** 현재 위치 - 흰 테두리 동그란 배지(종류별 사람 그림) + 바닥 번짐. p 가 null 이면 숨깁니다. */
    function setHead(p) {
        map.getSource("head").setData({ type: "FeatureCollection", features: p ? [{
            type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lon, p.lat] } }] : [] });
        if (!p) {
            if (headMarker) headMarker.getElement().style.display = "none";
            return;
        }
        var kind = cur && cur.course ? cur.course.kind : "hike";
        if (!headMarker) {
            var el = document.createElement("div");
            el.className = "head-badge";
            headMarker = new maplibregl.Marker({ element: el, anchor: "center", pitchAlignment: "viewport" })
                .setLngLat([p.lon, p.lat]).addTo(map);
        }
        if (headMarker.kind !== kind) {   // 종류에 맞는 사람 그림(등산객 · 걷는 사람 · 자전거)
            headMarker.getElement().innerHTML = RF.personSvg(kind, 18);
            headMarker.kind = kind;
        }
        headMarker.getElement().style.display = "";
        headMarker.setLngLat([p.lon, p.lat]);
    }

    function updateHud(d) {
        $("hudKm").textContent = km(d);
        var p = cur ? at(cur, d) : null;
        var oe = cur ? RF.officialEleAt(cur, d) : null;   // 정상 가까이면 공식 높이(2026-10-16)
        $("hudEle").textContent = T("고도 ", "elev. ") + (oe != null ? num(oe) + "m" : p && p.ele != null ? num(p.ele) + "m" : "-");
        var g = cur ? RF.grade(cur, d) : null;
        $("hudGrade").textContent = g == null ? "" : T("경사 ", "grade ") + (g > 0 ? "+" : "") + num(g) + "%";
        if (cur && cur.profile) cur.profile.set(d);
        if (cur && cur.mini) cur.mini.set(d);
    }

    var FLY_PITCH = 58;        // 평소 기울기 - 비스듬히 내려다보며 앞길이 화면 위쪽으로 뻗게(영상처럼)
    var MIN_PITCH = 42;        // 능선에 가릴 때 이 정도까지 카메라를 들어 올립니다
    var CLEAR_M = 40;          // 시선과 지형 사이에 남길 여유(m)

    /**
     * 현재 위치 p 를 bearing 방향 뒤에서 볼 때, 시선이 지형에 막히지 않는 가장 낮은(가장 많이 기운) 기울기.
     * 봉우리를 넘어 내려가는 길처럼 바로 뒤 능선이 더 높으면 70° 시선은 능선에 걸려 경로가 안 보입니다.
     * 카메라 쪽으로 몇 곳의 지형 높이를 재서, 각 지점을 넘으려면 시선이 얼마나 서야 하는지 구합니다.
     */
    function clearPitch(p, bearing) {
        if (!map.getTerrain || !map.getTerrain()) return FLY_PITCH;
        var headE = map.queryTerrainElevation([p.lon, p.lat]);
        if (headE == null) return FLY_PITCH;
        // 카메라 ~ 화면 중심 거리(m) - MapLibre 와 같은 식(시야각 · 화면 높이 · 줌)
        var fov = (map.getVerticalFieldOfView ? map.getVerticalFieldOfView() : 36.87) * Math.PI / 180;
        var px = 0.5 / Math.tan(fov / 2) * map.getCanvas().clientHeight;
        var mpp = 40075016.686 * Math.cos(p.lat * Math.PI / 180) / (512 * Math.pow(2, map.getZoom()));
        var dist = px * mpp;
        var back = (bearing + 180) * Math.PI / 180, need = 90 - FLY_PITCH;   // 시선이 지평선에서 서야 할 각도
        var maxX = dist * Math.sin(FLY_PITCH * Math.PI / 180);
        [0.02, 0.04, 0.07, 0.1, 0.14, 0.19, 0.25, 0.33, 0.43, 0.55, 0.7, 0.85].forEach(function (f) {
            var x = maxX * f;
            var dLat = Math.cos(back) * x / 111320, dLon = Math.sin(back) * x / (111320 * Math.cos(p.lat * Math.PI / 180));
            var e = map.queryTerrainElevation([p.lon + dLon, p.lat + dLat]);
            if (e == null || !e) return;   // 아직 안 받은 지형은 0 - 건너뜁니다
            var a = Math.atan2(e + CLEAR_M - headE, x) * 180 / Math.PI;
            // 이 각도로 선 카메라가 이 지점보다 멀리 있어야 걸리는 것 - 가까운 카메라는 그 위에 있습니다
            if (a > need && dist * Math.sin((90 - a) * Math.PI / 180) > x) need = a;
        });
        return Math.max(MIN_PITCH, Math.min(FLY_PITCH, 90 - need));
    }

    /**
     * 앞쪽 경로가 향하는 방향(도). 한 점이 아니라 앞 구간 세 곳을 향한 방향의 평균이라,
     * 지그재그 등산로에서도 시선이 좌우로 흔들리지 않습니다.
     */
    function lookBearing(c, d) {
        var p = at(c, d), x = 0, y = 0;
        [0.5, 1, 1.6].forEach(function (k, i) {
            var q = at(c, Math.min(d + c.plan.lookAhead * k, c.total));
            if (q.lon === p.lon && q.lat === p.lat) return;
            var b = RF.bearingOf(p.lat, p.lon, q.lat, q.lon) * Math.PI / 180, w = 1 + i;
            x += Math.sin(b) * w;
            y += Math.cos(b) * w;
        });
        return x === 0 && y === 0 ? anim.bearing : (Math.atan2(x, y) * 180 / Math.PI + 360) % 360;
    }

    /**
     * 진행 거리 d 의 화면 한 장. dt(ms)는 지난 프레임과의 간격 - 0 이면 카메라를 그 자리로 바로 옮깁니다.
     * 카메라는 현재 위치를 화면 아래쪽에 두고 낮게 기울여, 뒤에서 따라가며 앞길을 내다보는 시점입니다(flightPadding).
     */
    function frameAt(d, moveCamera, dt) {
        var c = cur, p = at(c, d);
        setProgressPaint(d / c.total);
        setHead(p);
        updateHud(d);
        showMarkersUpTo(d);
        if (moveCamera) {
            if (d < c.total - 1) {
                var want = lookBearing(c, d);
                // 시간 기준으로 부드럽게(프레임 수와 상관없이 약 0.7초에 63% 따라감)
                var k = dt ? 1 - Math.exp(-dt / 700) : 1;
                anim.bearing = (anim.bearing + angleDiff(anim.bearing, want) * k + 360) % 360;
            }
            // 능선 검사는 0.15초마다(지형 높이 읽기가 공짜는 아니라서). 지금 자리와 조금 앞 자리 중 더 서야 하는 쪽으로 -
            // 미리 들어 올려야 넘어간 뒤에 갑자기 가리지 않습니다.
            var now = performance.now();
            if (!dt || now - anim.pitchAt > 150) {
                anim.pitchAt = now;
                anim.pitchWant = Math.min(clearPitch(p, anim.bearing),
                                          clearPitch(at(c, Math.min(d + c.plan.lookAhead * 0.6, c.total)), anim.bearing));
            }
            // 가릴 때는 빨리 들고(0.4초), 풀릴 때는 천천히 내립니다(1.5초) - 오르내림이 출렁이지 않게
            var kp = dt ? 1 - Math.exp(-dt / (anim.pitchWant < anim.pitch ? 400 : 1500)) : 1;
            anim.pitch += (anim.pitchWant - anim.pitch) * kp;
            map.jumpTo(withGround({ center: [p.lon, p.lat], bearing: anim.bearing, pitch: anim.pitch, zoom: c.plan.zoom,
                                    padding: flightPadding() }, p));
        }
    }

    /**
     * 카메라 중심 높이를 그 자리 지형 높이로. MapLibre 는 지형 타일을 새로 받을 때만 중심 높이를 고치므로,
     * 매 프레임 jumpTo 로 옮기면 높이가 예전 자리 그대로 남아 산 위에서는 현재 위치가 화면 위로 밀려 나갑니다.
     */
    function withGround(opts, p) {
        var e = map.getTerrain && map.getTerrain() ? map.queryTerrainElevation([p.lon, p.lat]) : null;
        if (e != null && isFinite(e)) opts.elevation = e;
        return opts;
    }

    function tick(now) {
        if (!anim.running) return;
        var dt = Math.min(now - anim.last, 100);   // 탭이 뒤로 갔다 오면 한 번에 건너뛰지 않게
        anim.last = now;
        anim.d = Math.min(cur.total, anim.d + cur.total / cur.plan.durationMs * dt * SPEEDS[anim.speedIdx]);
        if (VIDEO && anim.d >= VIDEO.to * cur.total) {   // 영상 모드: to 에서 멈춤(멀리 보기로 돌아가지 않음)
            frameAt(VIDEO.to * cur.total, true, dt);
            stop();
            window.routeflyVideo.done = Date.now();
            return;
        }
        frameAt(anim.d, true, dt);
        stepCaptions(anim.d);
        map.setPaintProperty("head-halo", "circle-radius", 13 + 5 * Math.sin(now / 260));
        if (anim.d >= cur.total) {
            stop();
            setTimeout(function () { if (!anim.running) overview(false); }, 900);
            return;
        }
        anim.raf = requestAnimationFrame(tick);
    }

    function play() {
        if (!cur) return;
        if (anim.d >= cur.total) anim.d = 0;
        var p = at(cur, anim.d);
        anim.bearing = lookBearing(cur, anim.d);
        closeGuide();   // 날아가는 동안은 안내 칸을 닫음(2026-10-14 홍TV님) - 지도를 가림
        if (guide.mark) { guide.mark.remove(); guide.mark = null; }
        anim.running = true;
        setStartsVisible(false);   // 비행 중에는 다른 코스 출발점이 화면을 어지럽히지 않게
        setMapLabels(false);
        setPlayButton();
        // 좁은 화면에서는 목록을 접어 지도를 넓게 씁니다
        if (isNarrow()) setListOpen(false);
        if (anim.d === 0) {
            setProgressPaint(0);
            showMarkersUpTo(0);
            setHead(p);
            updateHud(0);
        }
        seekCaptions(anim.d);
        // 비행 중에는 목록을 숨겨 지도를 꽉 차게(멈추면 다시)
        document.body.classList.add("flying");
        // 인트로 - 지금 자리에서 출발 지점으로 곧장 미끄러져 내려앉습니다. 처음부터일 때는 조금 길게, 이어서일 때는 짧게.
        // flyTo(curve)는 한참 높이 물러났다가 내려와 어지러웠음(2026-10-14 홍TV님). easeTo · flyTo 는 중심 높이(elevation)를 0 으로 두어
        // 끝에서 첫 jumpTo 가 크게 튀거나 높은 산에서는 카메라가 땅속으로 들어가 까맸음(2026-10-14 PC: 가야산 772m) -
        // 매 프레임 jumpTo 로 center · zoom · pitch · bearing · 여백 · 중심 높이를 함께 옮깁니다(frameAt 과 같은 방식).
        anim.pitch = anim.pitchWant = anim.d === 0 ? FLY_PITCH : Math.min(anim.pitch, FLY_PITCH);
        anim.pitchAt = 0;
        var c0 = map.getCenter(), z0 = map.getZoom(), p0 = map.getPitch(), b0 = map.getBearing(), e0 = map.getCenterElevation() || 0;
        var pad0 = map.getPadding(), pad1 = flightPadding();
        var b1 = b0 + ((((anim.bearing - b0) % 360) + 540) % 360 - 180);   // 짧은 쪽으로 돌기
        var dur = anim.d === 0 ? 2200 : 1000, t0 = performance.now();
        var lerp = function (a, b, k) { return a + (b - a) * k; };
        var introFrame = function (now) {
            if (!anim.running) return;
            var t = Math.min(1, (now - t0) / dur), k = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;   // 천천히 - 빠르게 - 천천히
            var e1 = withGround({}, p).elevation;   // 그 자리 지형 높이(타일을 받으면 바로 맞는 값으로)
            map.jumpTo({ center: [lerp(c0.lng, p.lon, k), lerp(c0.lat, p.lat, k)], zoom: lerp(z0, cur.plan.zoom, k),
                         pitch: lerp(p0, anim.pitch, k), bearing: lerp(b0, b1, k),
                         elevation: lerp(e0, e1 != null ? e1 : e0, k),
                         padding: { top: lerp(pad0.top || 0, pad1.top || 0, k), bottom: lerp(pad0.bottom || 0, pad1.bottom || 0, k),
                                    left: lerp(pad0.left || 0, pad1.left || 0, k), right: lerp(pad0.right || 0, pad1.right || 0, k) } });
            if (t < 1) { anim.raf = requestAnimationFrame(introFrame); return; }
            stepCaptions(anim.d);   // 출발 자막
            anim.last = performance.now();
            anim.raf = requestAnimationFrame(tick);
        };
        anim.raf = requestAnimationFrame(introFrame);
    }

    /** V-World 지명 겹침 - 비행 중에는 숨겨 우리 이름표(반듯한 아이콘 + 글씨)만 보이게. */
    function setMapLabels(on) {
        if (map.getLayer("label")) map.setPaintProperty("label", "raster-opacity", on ? 0.9 : 0);
    }

    function setStartsVisible(on) {
        ["starts-point", "starts-cluster"].forEach(function (id) {
            if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", on ? "visible" : "none");
        });
    }

    // 코스 자료 출처(지도 출처 표시 · 영상 모드 출처 줄이 함께 씀)
    var ATTR_TRAILS = T("등산로: 산림청 등산로정보 | 걷기길: 한국관광공사 두루누비 | 봉우리 · 국가숲길: 한국등산·트레킹지원센터 | 지명 · 자전거길 · 등산 노선: ",
        "Trails: Korea Forest Service | Walking: Korea Tourism Organization Durunubi | Peaks · forest trails: Korea Hiking & Trekking Center | Places · bike paths: ");

    var videoVec = false;   // 영상 바탕이 우리 지도인가(출처 줄에 OpenMapTiles)
    var videoPeakNames = [];   // 100대 명산 정상 이름(우리 표시가 따로 그림)

    /** 영상 바탕의 OSM 봉우리 가운데 100대 명산 · 지금 코스 지점(📍)과 이름이 같은 것은 숨김 - 두 번 나오지 않게(2026-11-23 PC: "개천문 1,676m" 가 📍 와 ▲ 로 두 번). */
    function videoPeakFilter() {
        if (!map || !map.getLayer("peak")) return;
        var own = cur && cur.pois ? cur.pois.map(function (p) { return String(p.name || ""); }) : [];
        map.setFilter("peak", ["!", ["in", ["get", "name"], ["literal", videoPeakNames.concat(own)]]]);
        // 더하기 층 봉우리(rf-summit - 산림청 정상 · 바탕에서 옮긴 봉우리)도 같은 거름(2026-11-23 PC: 도착 "덕기봉" 📍 와 "▲ 덕기봉 89m" 가 한데 겹침)
        if (map.getLayer("rf-summit")) map.setFilter("rf-summit", ["!", ["in", ["get", "name"], ["literal", videoPeakNames.concat(own)]]]);
        // 100대 명산 표시(우리 자료)도 코스 지점과 같은 이름이면 숨김(2026-11-23 PC: 도착 "천왕봉 …m" 📍 와 "▲ 천왕봉 1915m" 가 위아래 두 번)
        if (map.getLayer("rf-peak")) map.setFilter("rf-peak", ["all", ["==", ["get", "kind"], "peak"], ["!", ["in", ["get", "name"], ["literal", own]]]]);
    }

    /**
     * 영상 바탕(우리 지도)의 대피소 · 100대 명산 표시(RF.famousFetch, 기록 보기와 같은 자료) · 아이콘 그림. 같은 이름의 OSM 봉우리 · 대피소는 숨겨 두 번 안 나오게.
     */
    /** pmtiles.js(7KB gz) - 영상 모드의 우리 지도(RFMap.open)만 씀: 그때 한 번 붙임(점검 16차 K7 - 3D 화면을 열 때마다 받았음). */
    function pmtilesLib() {
        if (window.pmtiles) return Promise.resolve();
        return new Promise(function (ok, no) {
            var sc = document.createElement("script");
            sc.src = "vendor/pmtiles-4.5.0/pmtiles.js";
            sc.onload = ok;
            sc.onerror = no;
            document.head.appendChild(sc);
        });
    }
    function videoMarks() {
        map.on("styleimagemissing", function (e) { RFMap.iconImage(map, e.id); });
        RF.famousFetch().then(function (f) {
            var put = function () {
                if (!map.getSource("marks")) { map.once("styledata", put); return; }
                map.getSource("marks").setData(f.gj);
                var names = function (kind) { return f.gj.features.filter(function (x) { return x.properties.kind === kind; }).map(function (x) { return x.properties.name; }); };
                videoPeakNames = names("peak");
                videoPeakFilter();
                if (map.getLayer("poi-hike")) map.setFilter("poi-hike", RFMap.poiShowFilter(map.getLayoutProperty("poi-hike", "icon-image"), [], names("hut")));
            };
            put();
        });
    }

    /** 영상 모드 - 출처 줄을 늘 보이고(지도 출처 단추는 숨김), 지도가 다 그려지면 from 부터 to 까지 secs 초에 날고 끝나면 window.routeflyVideo.done. */
    function videoRun(c) {
        if (VIDEO.secs) c.plan.durationMs = VIDEO.secs * 1000 / (VIDEO.to - VIDEO.from);
        anim.speedIdx = SPEEDS.indexOf(1);
        var credit = $("videoCredit");
        credit.hidden = false;
        credit.textContent = (VIDEO.sat ? T("위성사진: 국토교통부 V-World | ", "Satellite: MOLIT V-World | ") : "") + (videoVec ? T("지도: ", "Map: ") + "© OpenMapTiles | " : "")
            + T("지형: ", "Terrain: ") + "Terrain Tiles (AWS Open Data) | "
            + ATTR_TRAILS + "© OpenStreetMap contributors";
        window.routeflyVideo = { ready: false, done: 0 };
        videoPeakFilter();
        // 영상에서만 지형을 코스 높낮이에 맞춰 더 돋우고 음영을 진하게(2026-11-23 홍TV님 "고저가 잘 표현이 안 되어서 실감이 조금 덜하네")
        if (map.getTerrain && map.getTerrain()) map.setTerrain({ source: "terrain", exaggeration: RF.videoRelief(c.ele) });
        if (map.getLayer("hillshade")) map.setPaintProperty("hillshade", "hillshade-exaggeration", 0.75);
        // 찍을 때는 지도 그림을 키움 - 세로는 높이 1920, 가로는 긴 쪽 1920(PC-465: 창 800 이면 세로 영상이 450x800)
        if (VIDEO.rec && map.setPixelRatio) { var box = map.getContainer(); map.setPixelRatio(RF.videoPixelRatio(box.clientWidth, box.clientHeight, window.devicePixelRatio, VIDEO.tall)); }
        map.once("idle", function () {
            anim.d = VIDEO.from * c.total;
            if (VIDEO.rec) videoRecord(c, credit.textContent);
            play();
            window.routeflyVideo.ready = true;
        });
    }

    /**
     * 내 기록 3D 비행 영상(2026-11-22 홍TV님 - 유튜버들이 램블러 화면을 영상에 쓰듯): 따라가기 "🎬 영상용 → 🛩 3D 비행 영상" 이 기록(처음 · 끝을 자른 것)을
     * 이 기기 GPX 로 넣고 ?video=1&rec=1 로 엶. 지도 그림 + 지금 거리 · 높이 + 그 자리에 오면 그 사진(2.5초) + 출처 줄 + routefly.kr 을 한 그림에 겹쳐
     * MediaRecorder 로 영상 파일을 만들고, IndexedDB rf-video 에 둔 뒤 따라가기(hike.html#vid)로 돌아가 보내기 · 저장(hike.js vidReady). 서버로 보내지 않음.
     * 위성은 쓰지 않음(VIDEO.sat 없음 - V-World 위성은 유튜브 영상에 쓰지 않음, CLAUDE.md).
     */
    function videoRecord(c, credit) {
        var info = {};
        try { info = JSON.parse(sessionStorage.getItem("rf-fly-rec") || "{}") || {}; } catch (e) { /* 없음 */ }
        // 세로(쇼츠) - 넓은 화면이면 가운데 9:16 만(VIDEO.tall, 2027-01-02 다1). 코스 자리는 늘 지도 가운데라 잘려도 보임
        var src = map.getCanvas(), crop = RF.videoCrop(src.width, src.height, VIDEO.tall), W = crop.W, H = crop.H;
        var out = document.createElement("canvas"), g = out.getContext("2d");
        out.width = W; out.height = H;
        var type = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].filter(function (t) {
            return window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t);
        })[0];
        if (!type || !out.captureStream) { show(T("이 브라우저는 영상 파일을 만들 수 없습니다. 크롬에서 열어 주세요.", "This browser can't make video files. Please use Chrome.")); return; }
        // 사진 - 코스 위 거리(가장 가까운 점)와 그림
        var photos = (info.photos || []).map(function (n) {
            var bi = 0, bd = Infinity;
            for (var i = 0; i < c.lat.length; i++) { var x = RF.distM(n.lat, n.lon, c.lat[i], c.lon[i]); if (x < bd) { bd = x; bi = i; } }
            return { d: c.dist[bi], id: n.photo, img: null, shownAt: 0 };
        });
        photos.forEach(function (ph) { flyPhoto(ph.id).then(function (b) { if (!b) return; var im = new Image(), u = URL.createObjectURL(b); im.onload = function () { ph.img = im; URL.revokeObjectURL(u); }; im.onerror = function () { URL.revokeObjectURL(u); }; im.src = u; }); });   // 다 읽은 그림은 주소를 놓음(점검 18차 W11)
        // 출처 줄 글자 - 세로 영상은 높이로 셈(PC-466: 1080 폭에서 16px 라 폰에서 읽기 어려웠음 → 1920 높이면 24px), 가로는 전처럼 폭으로
        var CS = W < H ? Math.max(16, Math.round(H / 80)) : Math.max(16, Math.round(W / 70));
        var lines = wrapText(g, credit, W - 40, CS);
        // 높이는 기록 보기와 같이 지형 자료 높이(RF.terrainEles - 폰 GPS 높이는 약 25m 높음, 2026-11-25 홍TV님 "둘 다 해"). 받는 동안(6초까지)은 해발 · 그래프를 숨김,
        // 못 받으면 기록 높이 그대로. 비행(카메라)은 그대로 c 를 씀 - 높이 글 · 그래프만 ec
        var ec = c, eleReady = false, vp = null, vpTop = null, fam = null;
        var setTop = function () { if (vp) vpTop = RF.recordHighest(ec, fam ? fam.peaks : [], fam ? fam.elev : {}); };
        Promise.race([RF.terrainEles(c.lat, c.lon, demNow).catch(function () { return null; }), new Promise(function (ok) { setTimeout(function () { ok(null); }, 6000); })]).then(function (e) {
            if (e) ec = { lat: c.lat, lon: c.lon, dist: c.dist, total: c.total, ele: e, pois: c.pois };
            vp = RF.videoProfile(ec.dist, ec.ele, ec.total, 400);   // 오른쪽 아래 고도 그래프(2026-11-25 홍TV님 - 기록 보기 그래프처럼, 지금 자리까지 색이 참)
            setTop();
            eleReady = true;
        });
        // "최고" 는 기록 보기 요약 "가장 높은 곳" 과 같은 값(RF.recordHighest - 100대 명산 정상 200m 안이면 공식 높이, 2026-11-25 홍TV님 "일치해야지")
        // 왼쪽 위 "해발" 도 100대 명산 정상 50m 안에서는 공식 높이(코스 지점 공식 높이가 없는 GPX · 이은 코스 - 정상에서 1,897 이 아니라 1,915)
        var topPeaks = [];
        RF.famousFetch().then(function (f) {
            fam = f;
            setTop();
            topPeaks = f.peaks.filter(function (pk) { return f.elev[pk.id || pk.name] != null; }).map(function (pk) { return { lat: pk.lat, lon: pk.lon, ele: +f.elev[pk.id || pk.name] }; });
            caps = RF.videoCaps(c, f.peaks, f.elev, EN);
        }, function () { caps = RF.videoCaps(c, [], {}, EN); });
        // 지나는 곳 자막(2027-01-02 다1) - 그 거리를 지나면 3초, 코스 지점 · 100대 명산 정상(공식 높이만)
        var caps = RF.videoCaps(c, [], {}, EN), capOn = null, capAt = 0;
        function drawCap(fs) {
            var now = performance.now();
            caps.forEach(function (x) { if (!x.shown && anim.d >= x.d) { x.shown = true; capOn = x; capAt = now; } });
            if (!capOn || now - capAt > 3000) return;
            var cf = Math.round(fs * 0.8), y = Math.round(H * 0.3);
            g.save();
            g.font = "bold " + cf + "px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
            var tw = Math.min(W * 0.9, g.measureText(capOn.text).width + cf * 1.2);
            g.fillStyle = "rgba(15,23,42,0.72)";
            g.beginPath(); if (g.roundRect) g.roundRect((W - tw) / 2, y - cf * 0.9, tw, cf * 1.8, cf * 0.5); else g.rect((W - tw) / 2, y - cf * 0.9, tw, cf * 1.8); g.fill();
            g.fillStyle = "#fff"; g.fillText(capOn.text, W / 2, y, W * 0.86);
            g.restore();
        }
        /** 끝 카드(2027-01-02 다1) - 날기가 끝나면 2.5초: 이름 · 거리 · 최고(기록 보기 요약과 같은 값). */
        function drawEnd(fs) {
            g.save();
            g.fillStyle = "rgba(15,23,42,0.6)"; g.fillRect(0, 0, W, H);
            g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle";
            var y = H * 0.4;
            if (info.name) { g.font = "bold " + Math.round(fs * 0.9) + "px sans-serif"; g.fillText(info.name, W / 2, y, W * 0.9); y += fs * 1.4; }
            // 끝 가까이(300m) 지난 곳 자막(정상에서 끝나는 코스의 "▲ 정상") - 끝 카드에 덮여 흐리게만 보였음(PC-465)
            var last = caps.filter(function (x) { return x.d >= c.total - 300; }).pop();
            if (last) { g.font = "bold " + Math.round(fs * 0.8) + "px sans-serif"; g.fillText(last.text, W / 2, y, W * 0.9); y += fs * 1.4; }
            g.font = "bold " + fs + "px sans-serif";
            g.fillText(km(c.total) + " km" + (vpTop != null ? T(" · 최고 ", " · max ") + num(vpTop) + " m" : ""), W / 2, y, W * 0.9);
            g.font = "bold " + Math.round(fs * 0.7) + "px sans-serif";
            g.fillText("routefly.kr", W / 2, y + fs * 1.5);
            g.restore();
        }
        /** 고도 그래프 - 지나온 곳은 코스 선 색으로 채우고 지금 자리에 점, 위에 최고 높이(기록 보기 그래프와 같은 모양). */
        function drawProfile(cs) {
            if (!vp) return;
            var bw = Math.round(Math.min(W * 0.5, Math.max(W, H) * 0.3)), bh = Math.round(bw * 0.42), m = Math.round(Math.min(W, H) * 0.03);   // 세로 영상은 왼쪽 아래 사진(폭 0.42)과 안 겹치게 절반까지
            var bx = W - bw - m, by = H - lines.length * (cs + 4) - 12 - bh - m, pad = Math.round(bh * 0.1), top = Math.round(bh * 0.24);
            var gx = bx + pad, gw = bw - pad * 2, gy = by + top, gh = bh - top - pad;
            var X = function (t) { return gx + t[0] * gw; }, Y = function (t) { return gy + (1 - t[1]) * gh; };
            g.save();
            g.fillStyle = "rgba(15,23,42,0.78)";
            g.beginPath(); if (g.roundRect) g.roundRect(bx, by, bw, bh, Math.round(bh * 0.08)); else g.rect(bx, by, bw, bh); g.fill();
            g.fillStyle = "#fff"; g.textBaseline = "top"; g.font = "bold " + Math.round(top * 0.5) + "px sans-serif";
            g.fillText(T("최고 ", "Max ") + num(vpTop) + " m", gx, by + Math.round(top * 0.22));
            var shape = function () {
                g.beginPath(); g.moveTo(X(vp.pts[0]), gy + gh);
                vp.pts.forEach(function (t) { g.lineTo(X(t), Y(t)); });
                g.lineTo(X(vp.pts[vp.pts.length - 1]), gy + gh); g.closePath();
            };
            shape(); g.fillStyle = "rgba(255,255,255,0.12)"; g.fill();
            var done = Math.max(0, Math.min(1, anim.d / c.total)), cx = gx + done * gw;
            g.save(); g.beginPath(); g.rect(gx, gy - 2, cx - gx, gh + 4); g.clip();
            shape(); g.fillStyle = "rgba(56,217,234,0.55)"; g.fill();
            g.restore();
            g.beginPath(); vp.pts.forEach(function (t, i) { if (i) g.lineTo(X(t), Y(t)); else g.moveTo(X(t), Y(t)); });
            g.strokeStyle = "rgba(255,255,255,0.7)"; g.lineWidth = Math.max(2, bh / 90); g.stroke();
            // 지금 자리 - 그 거리의 그래프 높이에 점, 세로 선
            var k = 1; while (k < vp.pts.length - 1 && vp.pts[k][0] < done) k++;
            var a = vp.pts[k - 1], b = vp.pts[k], f = b[0] > a[0] ? (done - a[0]) / (b[0] - a[0]) : 0, cy = Y([0, a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, f))]);
            g.strokeStyle = "rgba(255,255,255,0.6)"; g.lineWidth = Math.max(1, bh / 160);
            g.beginPath(); g.moveTo(cx, gy); g.lineTo(cx, gy + gh); g.stroke();
            g.fillStyle = "#38d9ea"; g.strokeStyle = "#fff"; g.lineWidth = Math.max(2, bh / 70);
            g.beginPath(); g.arc(cx, cy, Math.max(5, bh / 22), 0, Math.PI * 2); g.fill(); g.stroke();
            g.restore();
        }
        function draw() {
            g.drawImage(src, crop.sx, 0, crop.sw, src.height, 0, 0, W, H);
            var fs = Math.max(26, Math.round(Math.min(W, H * 0.75) / 26)), p = eleReady ? at(ec, anim.d) : null, oe = eleReady ? RF.officialEleAt(c, anim.d) : null;
            g.save();
            g.shadowColor = "rgba(0,0,0,0.75)"; g.shadowBlur = 8;
            g.fillStyle = "#fff"; g.textBaseline = "top";
            g.font = "bold " + fs + "px sans-serif";
            g.fillText(km(anim.d) + " km", Math.round(fs * 0.7), Math.round(fs * 0.7));
            g.font = "bold " + Math.round(fs * 0.75) + "px sans-serif";
            if (oe == null && p) topPeaks.forEach(function (pk) { if (RF.distM(p.lat, p.lon, pk.lat, pk.lon) <= 50) oe = pk.ele; });
            var ele = oe != null ? oe : p && p.ele;
            if (ele != null) g.fillText(T("해발 ", "elev. ") + num(ele) + " m", Math.round(fs * 0.7), Math.round(fs * 1.9));
            g.textAlign = "right";
            g.font = "bold " + Math.round(fs * 0.7) + "px sans-serif";
            g.fillText("routefly.kr", W - Math.round(fs * 0.6), Math.round(fs * 0.7));
            if (info.name) { g.font = Math.round(fs * 0.55) + "px sans-serif"; g.fillText(info.name, W - Math.round(fs * 0.6), Math.round(fs * 1.6), W * 0.6); }
            g.restore();
            // 그 사진 자리를 지나면 2.5초
            var now = performance.now();
            photos.forEach(function (ph) { if (!ph.shownAt && ph.img && anim.d >= ph.d) ph.shownAt = now; });
            var on = photos.filter(function (ph) { return ph.shownAt && now - ph.shownAt < 2500; })[0];
            if (on) {
                var pw = Math.round(Math.min(W, H) * 0.42), ph2 = Math.round(pw * on.img.naturalHeight / on.img.naturalWidth), px = Math.round(W * 0.04), py = H - ph2 - Math.round(H * 0.12);
                g.fillStyle = "#fff"; g.fillRect(px - 6, py - 6, pw + 12, ph2 + 12);
                g.drawImage(on.img, px, py, pw, ph2);
            }
            if (ending) drawEnd(fs); else drawCap(fs);
            // 출처 줄(늘 - OSM ODbL · 지형 · 등산로 자료) - 끝 카드 위에도
            var cs = CS;
            if (!ending) drawProfile(cs);
            g.save();
            g.font = cs + "px sans-serif"; g.textBaseline = "bottom";
            g.fillStyle = "rgba(0,0,0,0.55)"; g.fillRect(0, H - lines.length * (cs + 4) - 12, W, lines.length * (cs + 4) + 12);
            g.fillStyle = "#fff";
            lines.forEach(function (l, i) { g.fillText(l, 20, H - 6 - (lines.length - 1 - i) * (cs + 4)); });
            g.restore();
        }
        var ending = 0;   // 끝 카드를 그리기 시작한 때
        var mr = new MediaRecorder(out.captureStream(30), { mimeType: type, videoBitsPerSecond: 8000000 }), chunks = [];
        mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
        mr.onstop = function () {
            var mime = type.split(";")[0], name = "routefly-3d-" + (info.stamp || Date.now()) + (mime === "video/mp4" ? ".mp4" : ".webm");
            flyVideoPut({ blob: new Blob(chunks, { type: mime }), name: name, title: info.name || "" }).then(function () {
                location.href = RF.vidBackUrl() || "hike.html#vid";   // 기록 보기에서 시작했으면 그 화면이 저장(2026-11-25 홍TV님 "그냥 이 자리에")
            }, function () { show(T("영상을 저장하지 못했습니다(핸드폰 저장 공간).", "Could not store the video (phone storage).")); });
        };
        mr.start(1000);
        (function frame() {
            draw();
            if (window.routeflyVideo.done && !ending) ending = performance.now();
            if (ending && performance.now() - ending > 2500) { mr.stop(); return; }
            requestAnimationFrame(frame);
        })();
    }
    /** 긴 출처 글을 폭에 맞춰 줄로. */
    function wrapText(g, text, w, fs) {
        g.font = fs + "px sans-serif";
        var out = [], line = "";
        String(text || "").split(" ").forEach(function (word) {
            var t = line ? line + " " + word : word;
            if (line && g.measureText(t).width > w) { out.push(line); line = word; } else line = t;
        });
        if (line) out.push(line);
        return out;
    }
    /** 따라가기의 사진 저장소(rf-photos)에서 한 장 - 같은 누리집이라 함께 씀. */
    function flyPhoto(id) {
        return new Promise(function (resolve) {
            if (!window.indexedDB || !id) { resolve(null); return; }
            var r = indexedDB.open("rf-photos", 1);
            r.onupgradeneeded = function () { r.result.createObjectStore("p"); };
            r.onerror = function () { resolve(null); };
            r.onsuccess = function () {
                try {
                    var q = r.result.transaction("p", "readonly").objectStore("p").get(id);
                    q.onsuccess = function () { r.result.close(); resolve(q.result || null); };
                    q.onerror = function () { r.result.close(); resolve(null); };
                } catch (e) { r.result.close(); resolve(null); }
            };
        });
    }
    /** 만든 영상을 따라가기에 넘김(IndexedDB rf-video "last" 하나만). */
    function flyVideoPut(v) {
        if (window.rfUse) window.rfUse("video-make");   // 쓴 사람 수만(2027-01-02, seen.js) - 영상은 서버로 안 감
        return new Promise(function (resolve, reject) {
            var r = indexedDB.open("rf-video", 1);
            r.onupgradeneeded = function () { r.result.createObjectStore("v"); };
            r.onerror = function () { reject(r.error); };
            r.onsuccess = function () {
                try {
                    var tx = r.result.transaction("v", "readwrite");
                    tx.objectStore("v").put(v, "last");
                    tx.oncomplete = function () { r.result.close(); resolve(); };
                    tx.onerror = tx.onabort = function () { r.result.close(); reject(tx.error); };
                } catch (e) { r.result.close(); reject(e); }
            };
        });
    }

    function stop() {
        if (anim.running && map) {
            setStartsVisible(true);
            setMapLabels(true);
        }
        anim.running = false;
        document.body.classList.remove("flying");
        if (anim.raf) cancelAnimationFrame(anim.raf);
        anim.raf = 0;
        setPlayButton();
    }

    function setPlayButton() {
        $("play").textContent = anim.running ? T("❚❚ 멈춤", "❚❚ Pause") : (cur && anim.d > 0 && anim.d < cur.total ? T("▶ 이어서", "▶ Resume") : "▶ routefly");
    }

    // ------------------------------------------------------------------ 시작

    /**
     * 순수 함수 - 코스 답(api/course 모양 - points [[lon, lat, …]])의 범위 [[서, 남], [동, 북]]. 점이 없으면 null.
     * 공유 링크(#c=)로 열면 지도를 이 범위에서 시작(2026-11-03 홍TV님 점검 P1: 전국 z6 타일을 받고 다시 코스로 날아갔음).
     */
    function startBounds(j) {
        var pts = (j && j.points) || [], w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
        pts.forEach(function (p) { if (isFinite(p[0]) && isFinite(p[1])) { w = Math.min(w, p[0]); e = Math.max(e, p[0]); s = Math.min(s, p[1]); n = Math.max(n, p[1]); } });
        return isFinite(w) ? [[w, s], [e, n]] : null;
    }

    function start(cfg, first, vs) {
        var b0 = startBounds(first);
        demNow = cfg.demUrl;   // 3D 영상의 높이 글 · 그래프(videoRecord - RF.terrainEles)
        if (VIDEO) {
            if (!VIDEO.sat) cfg = Object.assign({}, cfg, { vworldKey: null });   // 위성 없이 지형 음영만(buildStyle 의 키 없는 그림)
            document.documentElement.classList.add("video");
        }
        map = new maplibregl.Map({
            container: "map",
            style: vs ? videoStyle(cfg, vs) : buildStyle(cfg),
            center: [127.8, 36.3], zoom: 6.2, pitch: 0, maxPitch: 85,
            bounds: b0 || undefined, fitBoundsOptions: { padding: 40, maxZoom: 14 },   // #c= 면 그 코스 자리에서(위 center · zoom 대신)
            prefetchZoomDelta: 1,   // 확대 전 미리 받는 아래 단계 타일을 줄임(기본 4 - P1)
            attributionControl: false, locale: RF.mapLocale(),   // 단추 글 한국어(2026-11-03)
            canvasContextAttributes: VIDEO && VIDEO.rec ? { preserveDrawingBuffer: true } : undefined   // 내 기록 영상 - 지도 그림을 영상에 옮겨 그림(videoRecord)
        });
        if (vs) videoMarks();
        if (/[?&]debug\b/.test(location.search)) window.routeflyDebug = { map: map, anim: anim, at: function (d) { return at(cur, d); } };   // 시험용
        map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
        // 출처 표시(지형 · 위성사진 이용 조건)는 아래 판에 가리지 않게 확대 버튼 아래에 둡니다.
        // 코스 · 지점 이름은 routefly-batch 가 OpenStreetMap 지명(ODbL)으로 붙입니다 - 출처를 같이 표시합니다.
        map.addControl(new maplibregl.AttributionControl({ compact: true,
            customAttribution: ATTR_TRAILS + "<a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">© OpenStreetMap contributors</a>"
                + " | <a href=\"" + T("about.html", "about-en.html") + "\">" + T("안전 · 개인정보 · 출처 안내", "Safety · privacy · sources") + "</a>" }), "top-right");
        // 폰 가로 화면(높이 500px 밑)은 출처를 ⓘ 로 접어 둠 - 펼친 출처가 낮은 화면의 지도를 많이 가렸음(2026-11-03 홍TV님 점검, GPX 편집과 같게). ⓘ 를 누르면 보임
        if (window.matchMedia && window.matchMedia("(max-height: 500px) and (orientation: landscape)").matches) {
            var foldAttrib = function () { var a = document.querySelector("#map .maplibregl-ctrl-attrib"); if (a) a.classList.remove("maplibregl-compact-show"); };
            foldAttrib();
            map.once("styledata", foldAttrib);
            map.once("load", foldAttrib);
        }
        map.on("error", function (e) {
            // 타일 한 장이 안 와도 지도는 계속 씁니다 - 콘솔에만 남깁니다.
            if (window.console) console.warn("map", e && e.error ? e.error.message : e);
        });
        // 사용자가 지도를 직접 움직이면 비행을 멈춥니다(originalEvent 가 있으면 사람이 한 조작).
        ["dragstart", "rotatestart", "pitchstart", "wheel", "touchstart"].forEach(function (ev) {
            map.on(ev, function (e) { if (anim.running && e.originalEvent) stop(); });
        });
        // 'load' 는 첫 화면 타일을 다 받은 뒤라 느린 망에서 한참 걸립니다. 경로 층은 스타일만 읽히면 붙일 수 있어
        // 'style.load' 를 기다립니다(코스를 고르자마자 그릴 수 있게).
        mapReady = new Promise(function (resolve) {
            map.once("style.load", function () {
                addRouteLayers();
                resolve();
            });
        });
        // 처음 목록은 지도가 뜨기 전에 바로 받습니다(처음 화면 = 우리나라 전체 범위). 따라가기 화면에서 찾던 말이 있으면 그것으로.
        readSharedSearch();
        var m = /[#&]c=([^&]+)/.exec(location.hash);
        var id = m ? RF.safeDecode(m[1]) : null;   // 깨진 주소(#c=%E0)면 그냥 목록
        // 코스(#c=)로 열면 나라 전체 목록은 안 받음 - select 가 목록을 바로 접고, 코스로 날아간 뒤 moveend 가 그 범위로 받음.
        // 그 전에 목록을 펴면(‹ 뒤로) 그때 받음(setListOpen, 점검 16차 K3 - 쓰지 않을 300줄을 받았음)
        if (!id || list.q) loadCourses();
        // 2026-10-09 홍TV님: 목록을 펼친 채로 시작합니다('코스' · '접기' 단추를 없애 한 단계 줄임). 핸드폰에서 코스를 고르거나
        // 날기 시작하면 목록을 접어 지도를 넓게 쓰고, '‹ 뒤로' 를 누르면 다시 목록으로 돌아옵니다.
        setListOpen(true);
        if (id && !list.q) list.later = true;
        map.on("moveend", scheduleViewLoad);
        map.on("render", declutterSoon);   // 이름표 겹침 - 지도가 움직이는 동안 0.15초마다 다시
        if (id) select(id);
    }

    // 검색 - 입력을 멈추면(0.3초) 찾습니다. 지우면 다시 지도 범위 목록으로.
    // 2026-10-10 점검: 검색은 따로 시계(qTimer) - 지도 moveend 와 같은 list.timer 를 써서, 입력 직후 지도가 멈추면 검색이 사라졌습니다
    // 영어 화면 - 로마자 산 이름(seoraksan · bukhan)은 100대 명산 목록에서 한글 이름으로 찾음(따라가기와 같음, 2026-10-17)
    var enPeaks = [];
    // 못 받으면(요청 제한 429 등) 다음 검색 때 다시 받고, 받으면 그 검색을 한 번 더(2026-10-17 PC: 처음 seoraksan 0개)
    var enPeaksLoading = null;
    function loadEnPeaks() {
        if (enPeaks.length) return Promise.resolve();
        if (!enPeaksLoading) enPeaksLoading = fetch("data/mountains100.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
            enPeaks = ((d && d.peaks) || []).map(function (p) { var ko = String(p.id || p.name); return { ko: ko.replace(/\(.*\)$/, ""), key: RF.roman(ko).toLowerCase().replace(/[^a-z]/g, "") }; });
        }).catch(function () { /* 다음에 다시 */ }).then(function () { enPeaksLoading = null; });
        return enPeaksLoading;
    }
    if (EN) loadEnPeaks();
    function enSearch(q) {
        if (!EN || !/^[a-z][a-z\s'-]*$/i.test(q || "")) return q;
        if (!enPeaks.length) {   // 아직 못 받음 - 받은 뒤 같은 검색어면 다시
            loadEnPeaks().then(function () { if (enPeaks.length && $("q").value.trim() === q) $("q").dispatchEvent(new Event("input")); });
            return q;
        }
        var k = q.toLowerCase().replace(/[^a-z]/g, "");
        var hit = enPeaks.filter(function (p) { return p.key === k || p.key === k + "san"; })[0] || (k.length >= 4 && enPeaks.filter(function (p) { return p.key.indexOf(k) === 0; })[0]);
        return hit ? hit.ko : q;
    }
    $("q").addEventListener("input", function () {
        var v = this.value.trim();
        clearTimeout(list.qTimer);
        list.qTimer = setTimeout(function () {
            list.q = enSearch(v) || null;
            list.near = false;
            saveSharedSearch();
            loadCourses();
        }, 300);
    });
    $("q").addEventListener("keydown", function (e) {
        if (e.key === "Enter") {
            clearTimeout(list.qTimer);
            list.q = this.value.trim() || null;
            saveSharedSearch();
            loadCourses();
        } else if (e.key === "Escape") {
            clearTimeout(list.qTimer);
            this.value = "";
            list.q = null;
            saveSharedSearch();
            loadCourses();
        }
    });

    // 등산 · 걷기 · 자전거
    [].forEach.call(document.querySelectorAll("#kindTabs button"), function (b) {
        b.addEventListener("click", function () {
            list.kind = b.getAttribute("data-kind");
            [].forEach.call(document.querySelectorAll("#kindTabs button"), function (x) {
                x.classList.toggle("on", x === b);
                x.setAttribute("aria-pressed", x === b ? "true" : "false");   // 화면 읽기 프로그램에 지금 탭을 알림
            });
            $("q").placeholder = RF.searchPlaceholder(list.kind);
            saveSharedSearch();
            loadCourses();
        });
    });
    // 공유 - 그 코스의 따라가기 화면 링크(2026-10-13 홍TV님: fly(3D) 에서 공유해도 따라가기로). s/…?to=hike 라 카카오톡 등에 코스 카드도 뜸
    $("shareBtn").addEventListener("click", function () {
        if (!cur) return;
        var url = new URL(RF.parseJoinId(cur.id) ? (EN ? "hike.html?lang=en" : "hike.html") + "#c=" + encodeURIComponent(cur.id) + joinExtra   // 이은 코스는 s/ 카드가 없어 따라가기 주소로
            : EN ? "hike.html?lang=en#c=" + encodeURIComponent(cur.id) : "s/" + encodeURIComponent(cur.id) + "?to=hike", location.href).href;
        if (navigator.share) { navigator.share({ title: NM(cur.course.name), url: url }).catch(function () {}); return; }
        (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { show(T("링크를 복사했습니다: ", "Link copied: ") + url); setTimeout(function () { show(null); }, 2500); })
            .catch(function () { prompt(T("링크를 복사하세요", "Copy the link"), url); });
    });
    $("guideClose").parentNode.insertBefore(RF.textButton(), $("guideClose"));   // 안내 칸 글자 크기 "가+"(2026-10-14)
    $("play").addEventListener("click", function () { if (anim.running) stop(); else play(); });
    $("speed").addEventListener("click", function () {
        anim.speedIdx = (anim.speedIdx + 1) % SPEEDS.length;
        this.textContent = SPEEDS[anim.speedIdx] + "×";
    });
    // 뒤로 - 핸드폰에서 코스를 보는 중(목록을 접음)이면 먼저 목록으로 한 단계만. 목록이 보이면 '목록' 단추로
    // 첫 화면(따라가기의 코스 목록)으로 - 공원 전체 → 미리보기로 와도 공원 화면이 아니라 첫 화면(2026-10-11 홍TV님)
    // 어느 화면에서 왔는지 - fly 링크가 hash 에 붙인 표시(&from=hike · series)를 먼저 봄. 새로 고쳐도 hash 는 남음
    // (2026-10-14 홍TV님 앱: "새 버전" 으로 새로 고치면 referrer · 새로 고침 판단이 통하지 않아 "‹ 따라가기" 가 됐음)
    var FROM_PAGES = { hike: "hike.html", series: "series.html" };
    var fromTag = (/[#&]from=([a-z]+)/.exec(location.hash) || [])[1];
    if (!FROM_PAGES[fromTag]) fromTag = null;
    // 산 소개 페이지(/m/산)에서 왔으면 &m=산 - 그 페이지로(2026-10-14 PC: 새로 고치면 "‹ 따라가기" 가 됐음)
    var fromMountain = RF.safeDecode((/[#&]m=([^&]+)/.exec(location.hash) || [])[1] || "") || null;
    // 공유 링크(s/…)는 location.replace 로 넘어와 history 에 없음 - 앞 화면이 아니라 바로 연 것으로(2026-10-14 PC: "‹ 뒤로" 로 나왔음)
    var fromRef = !!document.referrer && document.referrer.indexOf(location.origin) === 0 && document.referrer.split("#")[0] !== location.href.split("#")[0]
        && !/\/s\//.test(document.referrer.slice(location.origin.length).split(/[?#]/)[0]);
    var fromPage = !!fromTag || !!fromMountain || fromRef;
    // history.back() 은 앞 기록이 우리 화면일 때만 - referrer 가 있거나, 이 탭에서 fly 를 눌러 왔을 때(그 화면이 적어 둠, 새로 고쳐도 남음).
    // 주소만 새 탭에 붙여 열면 앞 기록이 빈 페이지라 back 이 멈췄음(2026-10-14 PC) - 그때는 온 화면을 새로 엶
    var canBack = fromRef;
    try { canBack = canBack || ((!!fromTag || !!fromMountain) && sessionStorage.getItem("rf-fly-back") === "1"); } catch (e) { /* 저장소를 못 쓰면 referrer 만 */ }
    $("back").addEventListener("click", function () {
        // 다른 화면(탐방 안내도의 "routefly(3D) ›" 등)에서 왔으면 "‹ 뒤로" 는 바로 그 화면으로(2026-10-13 홍TV님)
        // 다른 화면(도장 · 완주의 "fly")에서 왔으면 목록이 펼쳐져 있어도 그 화면으로 - 이 화면의 코스 목록은 이제 안 씀(2026-10-13 홍TV님)
        if (fromPage && canBack && history.length > 1) { stop(); history.back(); return; }
        if (fromTag) { stop(); location.href = FROM_PAGES[fromTag]; return; }
        if (fromMountain) { stop(); location.href = EN ? "en/m/" + RF.roman(fromMountain).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : "m/" + encodeURIComponent(fromMountain); return; }   // 앞 기록이 우리 화면인지 모르면 온 화면을 새로 엶
        // 공유 링크로 바로 열었으면 이 화면 목록 대신 그 코스의 따라가기로(2026-10-13 홍TV님: 뒤로 하니 미리보기 목록이 나왔음)
        if (cur && !RF.isGpxId(cur.id)) { stop(); location.href = "hike.html#c=" + encodeURIComponent(cur.id) + (RF.parseJoinId(cur.id) ? joinExtra : ""); return; }
        var fromHike = document.referrer && document.referrer.indexOf(new URL("hike.html", location.href).href) === 0;
        if (fromHike && history.length > 1) history.back();   // 따라가기에서 왔으면 그 화면 그대로(검색 결과 포함)
        else location.href = "hike.html";
    });
    /** 뒤로 단추 글: 다른 화면에서 왔으면 '‹ 뒤로'(그 화면으로), 공유 링크로 바로 열었으면 '‹ 따라가기'(그 코스 따라가기로). */
    function setBackLabel() {
        $("back").textContent = fromPage ? T("‹ 뒤로", "‹ Back") : T("‹ 따라가기", "‹ Follow");
        $("back").title = fromPage ? T("앞 화면으로", "Back to the previous screen") : T("이 코스 따라가기로", "Follow this trail");
    }
    // 📍 내 주변 코스 · 📒 내 기록 · 📂 GPX 열기 - 따라가기 화면의 코스 고르기와 같은 세 가지
    var meDot = null;
    $("nearMe").addEventListener("click", function () {
        if (!navigator.geolocation || !window.isSecureContext) { show(T("위치는 https 주소에서만 쓸 수 있습니다. 산 이름으로 찾아보세요.", "Location only works on an https address. Search by mountain name.")); return; }
        show(T("현재 위치를 찾는 중…", "Finding your location…"));
        navigator.geolocation.getCurrentPosition(function (pos) {
            show(null);
            var ll = [pos.coords.longitude, pos.coords.latitude];
            if (!meDot) {
                var e = document.createElement("div");
                e.style.cssText = "width:14px;height:14px;border-radius:50%;background:#1a73e8;border:3px solid #fff;box-shadow:0 0 0 2px rgba(0,0,0,0.3)";
                meDot = new maplibregl.Marker({ element: e }).setLngLat(ll).addTo(map);
            } else meDot.setLngLat(ll);
            // 검색을 비우고 내 위치 둘레(약 10km)로 - 지도가 멈추면 그 범위 코스로 목록이 바뀝니다
            list.q = null;
            list.near = true;
            $("q").value = "";
            saveSharedSearch();
            stop();
            map.flyTo({ center: ll, zoom: 11.5, pitch: 0, bearing: 0, duration: 1200 });
            // 지도가 멈추면 moveend → scheduleViewLoad 가 목록을 받습니다(2026-10-09 점검: 여기서 또 받아 두 번 묻던 것)
        }, function (e) {
            show(e.code === 1 ? T("위치 권한이 꺼져 있습니다. 브라우저 설정에서 이 사이트의 위치 권한을 허용해 주세요.", "Location permission is off. Allow location for this site in your browser settings.")
                : T("현재 위치를 찾지 못했습니다.", "Could not find your location."));
        }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
    });
    $("myRecords").addEventListener("click", function () { location.href = "hike.html#rec"; });   // 기록은 따라가기 화면에 있습니다
    $("gpxOpen").addEventListener("click", function () { $("gpxFile").value = ""; $("gpxFile").click(); });
    $("gpxFile").addEventListener("change", function () {
        var f = this.files && this.files[0];
        if (!f) return;
        if (f.size > 5 * 1024 * 1024) { show(T("GPX 가 너무 큽니다(5MB 까지).", "The GPX file is too big (5 MB max).")); return; }
        f.text().then(function (text) {
            var api = RF.gpxToApi(text, f.name), id = RF.gpxId(text);
            RF.storeGpx(id, api);   // 📱 따라가기로 넘어가도 같은 GPX 로
            return select(id);
        }).catch(function (e) { show(T("GPX 를 열지 못했습니다: ", "Could not open the GPX: ") + (e && e.message || e)); });
    });

    /** 안내 글의 낱말 - 종류 탭에 맞춰("산 · 코스", "걷기길", "자전거길"). */
    function searchWord(kind) {
        if (EN) return kind === "walk" ? "walking trail" : kind === "bike" ? "bike path" : kind === "hike" ? "mountain" : "mountain or trail";
        return kind === "walk" ? "걷기길" : kind === "bike" ? "자전거길" : kind === "hike" ? "산" : "코스 · 산";
    }

    /** 목록 펼치기 · 접기(예전 '코스' · '접기' 단추가 하던 일). */
    function setListOpen(open) {
        var side = $("side");
        side.classList.toggle("closed", !open);
        // 핸드폰에서 목록을 다시 펼치면 고른 코스의 아래 판(미리보기 · 속도 · 고도 그래프)이 목록과 겹쳤습니다 - 펼친 동안 숨김
        document.body.classList.toggle("listopen", open);
        setBackLabel();
        if (open && list.later) loadCourses();   // 코스로 열어 아직 안 받은 목록(K3)
        // 핸드폰에서 목록을 펼치면 펼쳐진 출처 글 상자가 검색창을 덮으므로 ⓘ 로 접습니다 - 지도를 끌 때 MapLibre 가
        // 스스로 접는 것과 같고, ⓘ 를 누르면 다시 보입니다(2026-10-09).
        if (open && isNarrow()) {
            var attrib = document.querySelector(".maplibregl-ctrl-attrib.maplibregl-compact-show .maplibregl-ctrl-attrib-button");
            if (attrib) attrib.click();
        }
    }

    /**
     * 따라가기 화면(hike.html)과 같은 검색어 · 종류(2026-10-09 홍TV님 - 한쪽에서 '지리산' 을 넣고 넘어가면 다른 쪽에도).
     * localStorage "rf-search" {q, kind} 를 함께 씁니다(2026-10-10: 앱이 화면을 다시 열어도 남게 - sessionStorage 는 사라졌음).
     */
    var SEARCH_KEY = "rf-search";
    function saveSharedSearch() {
        try { localStorage.setItem(SEARCH_KEY, JSON.stringify({ q: list.q || "", kind: list.kind || "" })); } catch (e) { /* 이번만 */ }
    }
    /** 저장된 검색어 · 종류를 화면에 넣습니다. 바뀐 것이 있으면 true. */
    function readSharedSearch() {
        var last = null;
        try { last = JSON.parse(localStorage.getItem(SEARCH_KEY) || "null"); } catch (e) { /* 없음 */ }
        if (!last) return false;
        var q = (last.q || "").trim() || null, kind = last.kind || "";
        if (q === (list.q || null) && kind === (list.kind || "")) return false;
        list.q = q;
        list.kind = kind;
        $("q").value = q || "";
        [].forEach.call(document.querySelectorAll("#kindTabs button"), function (x) {
            var on = (x.getAttribute("data-kind") || "") === kind;
            x.classList.toggle("on", on);
            x.setAttribute("aria-pressed", on ? "true" : "false");
        });
        $("q").placeholder = RF.searchPlaceholder(kind);
        return true;
    }
    // 뒤로 가기로 이 화면에 돌아왔을 때(브라우저가 예전 화면을 그대로 살린 경우) - 따라가기에서 바꾼 검색어로 다시
    window.addEventListener("pageshow", function (e) {
        if (e.persisted && readSharedSearch() && map) { setListOpen(true); loadCourses(); }
    });
    window.addEventListener("resize", placeHud);
    window.addEventListener("resize", setBackLabel);
    setBackLabel();
    document.addEventListener("keydown", function (e) {
        if (e.code === "Space" && cur && e.target === document.body) { e.preventDefault(); $("play").click(); }
    });

    if (!window.maplibregl) { show(T("지도 라이브러리를 불러오지 못했습니다.", "Could not load the map library.")); return; }
    // 공유 링크(#c=)면 코스를 지도 설정과 같이 받기 시작(courseData 가 기억 - select 가 다시 받지 않음), 3초 안에 오면 지도를 그 자리에서 시작
    var firstId = RF.safeDecode((/[#&]c=([^&]+)/.exec(location.hash) || [])[1] || "") || null;
    var firstData = firstId && !RF.isGpxId(firstId) ? Promise.race([courseData(firstId).catch(function () { return null; }),
        new Promise(function (ok) { setTimeout(function () { ok(null); }, 3000); })]) : null;
    Promise.all([getJson("api/map-config")
        .catch(function () { return { demUrl: "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", vworldKey: null }; }), firstData])
        .then(function (r) {
            // 영상(위성 없음)은 우리 지도 파일이 있으면 그것을 바탕으로(없거나 못 읽으면 전처럼 지형 음영만)
            (VIDEO && !VIDEO.sat ? pmtilesLib().then(function () { return RFMap.open(r[0].basemapUrl, r[0].demUrl, { lang: LANG }); }, function () { return null; }) : Promise.resolve(null)).then(function (vs) {
                videoVec = !!vs;
                start(r[0], r[1], vs);
            });
        });
})();
