/*
 * 노선 안내도(route.html?prefix=osmb-6374513- 또는 ?trail=해파랑길 [&name=…][&back=list|series]) - 국토종주 자전거길 · 국가숲길 · 코리아둘레길 ·
 * 백두대간 · 정맥(osmh-, 2026-10-12 홍TV님) 한 노선 전체를 한 장에.
 * 2026-10-12 홍TV님: 국토종주 자전거길 노선도(나무위키)처럼 - 빨간 노선 · 인증센터 차례 번호. 구간을 누르면 그 구간을 따라가기로.
 * 자료: /api/group?prefix=…&lines=1 (구간 목록 · 줄인 선 · 인증센터 이름표 자리), data/series.json(노선 이름 · 길이 · 인증센터 차례 · 다른 이름),
 * 도장은 이 핸드폰의 rf-stamps(따라가기가 남김)만 읽음.
 */
(function () {
    "use strict";
    var RF = window.RF;
    function $(id) { return document.getElementById(id); }
    // 화면 말(2026-10-17 홍TV님 - 영어): ?lang=en · 따라가기에서 고른 말(rf-lang)
    var LANG = RF.pageLang(location.search, (function () { try { return localStorage.getItem("rf-lang"); } catch (e) { return null; } })());
    if (/[?&]lang=(en|ko)\b/.test(location.search)) { try { localStorage.setItem("rf-lang", LANG); } catch (e) { /* 이번만 */ } }
    var EN = LANG === "en", T = RF.tr, NM = RF.nameIn;
    RF.setLang(LANG);
    if (EN) { document.documentElement.lang = "en"; document.title = "routefly - Route map"; RF.applyEn(document); }
    var q = new URLSearchParams(location.search), prefix = q.get("prefix") || "", trail = q.get("trail") || "", backTo = q.get("back");
    RF.setCanonical(["trail", "prefix"]);   // 검색 표준 주소는 노선 열쇠 하나만(&name · &back · &lang 은 같은 쪽, 2026-11-08)
    var map, data = null, series = null, nums = [], labels = [], flips = {}, sel = [], emptySheet = "";
    // 코스 · 구간 번호를 지도에 붙이는 노선(인증센터가 없는 것): 코리아둘레길 · 백두대간 · 정맥
    var numbered = !!trail || /^osmh-/.test(prefix);

    function getJson(url) {
        var early = window.rfEarly && window.rfEarly.take(url);   // 머리(map-early.js)에서 미리 물은 지도 설정(점검 16차 K2) - 한 번만
        return (early || fetch(url, { headers: { "Accept": "application/json" } })).then(function (r) {
            return r.json().catch(function () { return { success: false, message: "응답을 읽지 못했습니다 (HTTP " + r.status + ")" }; })
                .then(function (j) {
                    if (!r.ok || !j || j.success === false) throw new Error((j && j.message) || ("HTTP " + r.status));
                    return j;
                });
        });
    }

    /** 순수 함수 - series.json 의 노선 → [{name, href}](route.html 주소, 100대 명산 묶음은 뺌). en - 영어 화면(lang=en). */
    function routeLinks(d, en) {
        var out = [];
        ((d && d.groups) || []).forEach(function (g) {
            (g.series || []).forEach(function (s) {
                if (s.summits != null || !s.name) return;
                var key = s.prefix ? "prefix=" + encodeURIComponent(s.prefix) : "trail=" + encodeURIComponent(s.match || s.name);
                out.push({ name: s.name, href: "route.html?" + key + "&name=" + encodeURIComponent(s.name) + (en ? "&lang=en" : "") });
            });
        });
        return out;
    }

    /** 노선 없이 열면(주소가 잘렸거나 그냥 연 것) 노선 고르기 + 도장 · 완주 · 코스 모음(2026-11-03 홍TV님 점검: "노선을 찾지 못했습니다" 만 있고 갈 곳이 없었음). */
    function pickRoute() {
        var box = $("msg");
        box.classList.add("pick");
        box.textContent = T("노선을 골라 주세요 ", "Pick a route ");
        [["series.html", T("도장 · 완주 ›", "Stamps ›")], [EN ? "en/m/" : "m/", T("코스 모음 ›", "Trails ›")]].forEach(function (x) {
            var a = document.createElement("a");
            a.className = "more";
            a.href = x[0];
            a.textContent = x[1];
            box.appendChild(a);
        });
        fetch("data/series.json").then(function (r) { return r.json(); }).then(function (d) {
            var ul = document.createElement("div");
            ul.className = "rl";
            routeLinks(d, EN).forEach(function (x) {
                var a = document.createElement("a");
                a.href = x.href;
                a.textContent = x.name;
                ul.appendChild(a);
            });
            box.appendChild(ul);
        }).catch(function () { /* 링크 둘만 */ });
    }

    function loadStamps() { try { return JSON.parse(localStorage.getItem("rf-stamps") || "{}") || {}; } catch (e) { return {}; } }

    /** series.json 에서 이 노선(prefix 가 같은 것, 둘레길은 이름이 같은 것). 없으면 null. */
    function findSeries(d) {
        var hit = null, tk = trail.replace(/\s+/g, "");
        ((d && d.groups) || []).forEach(function (g) {
            g.series.forEach(function (s) {
                if (prefix ? s.prefix === prefix : (s.match || s.name || "").replace(/\s+/g, "") === tk) hit = s;
            });
        });
        return hit;
    }

    /**
     * 둘레길 · 백두대간 · 정맥 - 코스(구간)마다 시작점에 번호(1, 2, 19-1 …)와 시작 지명, 끝만 있는 곳(마지막 구간 끝 · 끊긴 곳)은 점과 지명.
     * 넓게 볼 때 겹치면 번호 먼저 남기고 지명은 숨김(확대하면 보임) - 2026-10-12 홍TV님: 구간 시작 · 끝 지명도 지도에.
     */
    function drawCourseNumbers() {
        var places = RF.routePlaces(data.courses, data.lines);
        data.courses.forEach(function (c, i) {
            var line = data.lines[c.course_id], no = RF.courseNo(c.name);
            if (!line || !no) return;
            var e = document.createElement("div");
            e.className = "ctr num";
            e.innerHTML = '<div class="no"></div>';
            e.querySelector(".no").textContent = no;
            e.title = RF.nameText(c.name);
            var pl = places.filter(function (p) { return p.start === i; })[0];
            if (pl && pl.name) {
                var lb = document.createElement("div");
                lb.className = "lb";
                lb.textContent = NM(pl.name);
                e.appendChild(lb);
                labels.push({ el: lb, no: e.querySelector(".no"), prio: 1000 + labels.length });
                pl.drawn = true;
            }
            e.setAttribute("aria-label", no + " " + RF.nameText(c.name));   // 화면 읽기에 이름(없으면 MapLibre 가 "Map marker" 로 읽음 - 2026-11-02 홍TV님 점검)
            // 위쪽 기준 - 번호 동그라미 가운데가 시작점에(아래로 지명)
            new maplibregl.Marker({ element: e, anchor: "top", offset: [0, -11] }).setLngLat(line[0]).addTo(map);
            nums.push({ el: e.querySelector(".no"), prio: +no.split("-")[0] });
        });
        places.forEach(function (p) {
            if (p.drawn) return;
            var e = document.createElement("div");
            e.className = "ctr end";
            e.innerHTML = '<div class="dot"></div><div class="lb"></div>';
            e.querySelector(".lb").textContent = NM(p.name);
            e.setAttribute("aria-label", NM(p.name));   // 화면 읽기에 이름(없으면 MapLibre 가 "Map marker" 로 읽음 - 2026-11-02 홍TV님 점검)
            new maplibregl.Marker({ element: e, anchor: "top", offset: [0, -5] }).setLngLat([p.lon, p.lat]).addTo(map);
            // 노선 맨 끝(천왕봉 · 무룡고개)은 다른 지명보다 먼저 남김
            if (p.name) labels.push({ el: e.querySelector(".lb"), no: null, prio: p.last ? 999 : 1000 + labels.length });
        });
    }

    /** 겹침 숨기기 - 번호끼리 먼저, 그다음 남은 번호와 이름표(인증센터 · 지명). 숨은 번호의 이름표는 함께 숨김. */
    function declutterAll() {
        // 지도 위 단추(오른쪽 위 ⓘ · 오른쪽 아래 위치 단추 · 왼쪽 아래 축척)를 먼저 둬서 그 밑 번호 · 이름표는 숨김(2026-10-12 PC)
        var ctl = [].slice.call(document.querySelectorAll(".maplibregl-ctrl-attrib, .maplibregl-ctrl-geolocate, .maplibregl-ctrl-scale"))
            .map(function (el) { return { el: el, prio: -1 }; });
        RF.declutter(ctl.concat(nums));
        var shown = nums.filter(function (n) { return !n.el.classList.contains("hid"); });
        labels.forEach(function (l) { if (l.no && l.no.classList.contains("hid")) l.el.classList.add("hid"); });
        // 여백 0 - 이름표는 제 번호 바로 밑(2px)이라 기본 여백 3px 이면 제 번호와 겹친다고 봄
        RF.declutter(ctl.concat(shown, labels.filter(function (l) { return !l.no || !l.no.classList.contains("hid"); })), 0);
    }

    /**
     * 구간 고르기 - 누르면 고르고 다시 누르면 뺌, 고른 것 앞 · 뒤로 이어지는 구간은 함께(2026-10-12 홍TV님: 위태-하동호에 덕산-위태 ·
     * 하동호-삼화실을 이어서). 이어지지 않는 구간을 누르면 그 구간만 새로. 아래 칸에 처음 → 끝 두 방향 단추.
     */
    function pick(c) {
        if (c) sel = RF.chainPick(sel, c.course_id, data.lines);
        map.getSource("sel").setData({ type: "FeatureCollection", features: sel.filter(function (s) { return data.lines[s.id]; }).map(function (s) {
            return { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: data.lines[s.id] } };
        }) });
        if (!sel.length) { $("sheet").innerHTML = emptySheet; return; }
        var byId = {};
        data.courses.forEach(function (x) { byId[x.course_id] = x; });
        // 구간마다 걸어 나가는 쪽의 처음 · 끝 이름(선이 이름과 거꾸로 그려진 국가숲길 GPX · 거꾸로 이은 구간도)
        var ends = function (s) {
            var e = RF.routeEnds(byId[s.id].name), a = flips[s.id] ? e.to : e.from, b = flips[s.id] ? e.from : e.to;
            return s.rev ? [b, a] : [a, b];
        };
        var from = ends(sel[0])[0], to = ends(sel[sel.length - 1])[1], one = sel.length === 1 ? byId[sel[0].id] : null;
        var meters = sel.reduce(function (m, s) { return m + (+byId[s.id].distance_m || 0); }, 0);
        $("sheet").innerHTML = "";
        var nm = document.createElement("div");
        nm.className = "nm";
        // 여러 구간: 번호가 있으면 "2~4구간", 없으면 "3구간 이어 걷기"(따라가기 제목과 같게)
        var nos = sel.map(function (s) { return RF.courseNo(byId[s.id].name); }), nums = nos.every(Boolean) ? nos.map(function (x) { return +String(x).split("-")[0]; }) : null;
        var span = nums ? Math.min.apply(null, nums) + "~" + Math.max.apply(null, nums) + (EN ? "" : /코스/.test(byId[sel[0].id].name) ? "코스" : "구간") : sel.length + T("구간 이어 걷기", " sections joined");
        if (EN && nums) span = (/코스/.test(byId[sel[0].id].name) ? "Courses " : "Sections ") + span;
        var short0 = function (x) { return x ? String(x).replace(/인증센터/g, "") : x; };
        RF.nameNodes(nm, one ? RF.nameText(one.name) : span + (from || to ? " · " + RF.endsText(short0(from), short0(to)) : ""));
        var st = document.createElement("div");
        st.className = "st";
        // 여러 구간은 오르막을 방향마다 따로 셈(목록 자료에 내리막이 없음) - 따라가기 화면에서 보임
        st.textContent = RF.km(meters) + "km" + (one ? T(" · 오르막 ", " · climb ") + RF.num(one.ascent_m) + "m" : T(" · 오르막은 따라가기 화면에서", " · climb shown in Follow"));
        var row = document.createElement("div");
        row.className = "row";
        // 자전거길은 "인증센터" 를 떼어 짧게(375px 두 단추에 "달성보인증센터 → 칠곡보인증센터" 가 잘렸음)
        var short = function (x) { return String(x).replace(/인증센터/g, ""); };
        var link = function (list) {
            return "hike.html#c=" + (list.length === 1 ? encodeURIComponent(list[0].id) + (list[0].rev ? "&rev=1" : "") : encodeURIComponent(RF.joinId(list)))
                // 따라가기 아래 "‹ 안내도" 로 이 노선 안내도 첫 화면에 돌아오게(2026-10-13 홍TV님)
                + "&guide=" + encodeURIComponent("route.html" + location.search);
        };
        var both = from && to;
        [[both ? short(from) + " → " + short(to) : T("따라가기", "Follow"), sel], [both ? short(to) + " → " + short(from) : T("거꾸로 따라가기", "Follow reversed"), RF.reverseSel(sel)]].forEach(function (d, k) {
            var a = document.createElement("a");
            if (k === 0) a.className = "main";
            a.href = link(d[1]);
            RF.nameNodes(a, d[0]);
            row.appendChild(a);
        });
        var tip = document.createElement("div");
        tip.className = "tip";
        tip.textContent = T("이어진 구간을 더 누르면 함께 고르고, 다시 누르면 뺍니다. 따라갈 방향을 고르세요.", "Tap connected sections to add them, tap again to remove. Pick the direction to follow.");
        $("sheet").appendChild(nm);
        $("sheet").appendChild(st);
        $("sheet").appendChild(tip);
        $("sheet").appendChild(row);
        studioLink(row, link(sel));   // 관리자 기기만 - 이 길을 GPX 편집으로(코스 만들기)
    }

    /**
     * 인증센터 - series.json 차례대로 번호(①②…), 도장 찍은 곳은 초록. 자리는 구간 이름표(같은 센터가 두 구간 끝에 있으면 하나만).
     * 이름표가 없는(차례 목록에만 있는) 센터는 그리지 않음.
     */
    function drawCenters() {
        if (!series || !series.centers || !data.centers) return;
        var stamps = loadStamps(), aka = series.aka || {};
        series.centers.forEach(function (n, i) {
            var ks = [n].concat(aka[n] || []).map(RF.stampKey);
            var at = data.centers.filter(function (m) {
                var k = String(m.name || "").replace(/\s+/g, "");
                return m.lat != null && ks.some(function (x) { return x && k.indexOf(x) >= 0; });
            })[0];
            if (!at) return;
            var e = document.createElement("div");
            e.className = "ctr" + (RF.stampOf(stamps, n, aka[n]) ? " got" : "");
            e.innerHTML = '<div class="no"></div><div class="lb"></div>';
            e.querySelector(".no").textContent = String(i + 1);
            e.querySelector(".lb").textContent = NM(n);
            e.title = EN ? NM(n) + " checkpoint" : n + " 인증센터";
            e.setAttribute("aria-label", (i + 1) + " " + e.title);   // 화면 읽기에 이름(없으면 MapLibre 가 "Map marker" 로 읽음 - 2026-11-02 홍TV님 점검)
            new maplibregl.Marker({ element: e, anchor: "top" }).setLngLat([+at.lon, +at.lat]).addTo(map);
            nums.push({ el: e.querySelector(".no"), prio: i });
            labels.push({ el: e.querySelector(".lb"), no: e.querySelector(".no"), prio: 1000 + i });
        });
    }

    function draw() {
        var ids = data.courses.map(function (c) { return c.course_id; }).filter(function (id) { return data.lines[id]; });
        var feats = data.courses.filter(function (c) { return data.lines[c.course_id]; }).map(function (c, i) {
            return { type: "Feature", properties: { i: data.courses.indexOf(c), alt: i % 2 }, geometry: { type: "LineString", coordinates: data.lines[c.course_id] } };
        });
        map.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: feats } });
        map.addLayer({ id: "route-case", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": "#ffffff", "line-width": 7, "line-opacity": 0.9 } });
        // 구간마다 빨강 · 진빨강 번갈아(어디서 구간이 바뀌는지 보이게)
        map.addLayer({ id: "route", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": ["case", ["==", ["get", "alt"], 1], "#a61e1e", "#e03131"], "line-width": 4 } });
        map.addSource("sel", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "sel", type: "line", source: "sel", layout: { "line-join": "round", "line-cap": "round" },
            paint: { "line-color": RF.LINE_COLOR, "line-width": 7 } });
        map.addLayer({ id: "route-hit", type: "line", source: "route", paint: { "line-color": "#000", "line-opacity": 0, "line-width": 22 } });
        map.on("click", "route-hit", function (e) {
            var f = e.features && e.features[0];
            if (!f) return;
            // 누른 자리에 선이 여럿이면 누른 점에 가장 가까운 선들 중 이어지는 것, 그다음 고른 것(빼기), 짧은 것(RF.tapPick - park.js bestHit 과 같게)
            var ii = e.features.map(function (x) { return x.properties.i; }).filter(function (v, k, a) { return a.indexOf(v) === k; });
            var cands = ii.map(function (i) {
                var c = data.courses[i], inSel = sel.some(function (x) { return x.id === c.course_id; });
                return { px: RF.pxToLine(e.point, (data.lines[c.course_id] || []).map(function (q) { return map.project(q); })), inSel: inSel,
                    joins: !inSel && sel.length > 0 && RF.chainPick(sel, c.course_id, data.lines).length > sel.length, len: +c.distance_m || 0 };
            });
            pick(data.courses[ii[RF.tapPick(cands)]]);
        });
        map.on("mouseenter", "route-hit", function () { map.getCanvas().style.cursor = "pointer"; });
        map.on("mouseleave", "route-hit", function () { map.getCanvas().style.cursor = ""; });
        // 인증센터가 없는 노선(국가숲길 · 둘레길 · 백두대간 · 정맥)은 코스 번호 · 구간 시작 · 끝 지명
        if (numbered || !(series && series.centers)) drawCourseNumbers(); else drawCenters();
        // 겹치는 이름표 · 번호 숨기기 - 지도가 움직이는 동안 0.15초마다 다시(둘레길 번호도)
        var timer = 0;
        map.on("render", function () {
            if (timer) return;
            timer = setTimeout(function () { timer = 0; declutterAll(); }, 150);
        });
        var b = null;
        ids.forEach(function (id) {
            data.lines[id].forEach(function (p) {
                if (!b) b = [p[0], p[1], p[0], p[1]];
                b = [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])];
            });
        });
        // 옆 여백은 센터 이름 글자 자리, 아래는 지명 글자가 축척 막대에 안 걸리게
        if (b) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 30, bottom: 60, left: 56, right: 56 }, duration: 0 });
        $("msg").style.display = "none";
    }

    function start() {
        // ‹ 뒤로: 따라가기 목록 카드에서 왔으면 그 목록(검색어는 rf-search 로 남아 있음), 그 밖은 도장 · 완주
        // back=m - 산 · 길 목록(/m/, 2026-10-15)
        $("back").href = backTo === "list" ? "hike.html" : backTo === "m" ? "m/" : backTo === "en" ? "en/m/" : backTo === "studio" ? "studio.html" : "series.html";   // en - 영어 목록(/en/m/)
        $("back").textContent = backTo === "list" ? T("‹ 목록", "‹ List") : backTo === "m" ? T("‹ 코스 모음", "‹ Trails") : backTo === "en" ? "‹ Back" : backTo === "studio" ? T("‹ GPX 편집", "‹ GPX editor") : T("‹ 도장 · 완주", "‹ Stamps");   // studio - GPX 편집의 안내도에서 고르기(2026-11-26, park.js 와 같게)   // 2026-10-13 홍TV님: "‹ 뒤로" → 돌아갈 곳 이름
        if (backTo === "studio") {
            // 들어온 GPX 편집 화면으로 되돌아감(history.back) - 링크로 새로 열면 그 GPX 편집의 "‹ 뒤로" 가 다시 이 화면으로 와 둘이 왔다 갔다 했음(2026-11-26 홍TV님)
            $("back").addEventListener("click", function (e) {
                var fromStudio = false;
                try { var r = new URL(document.referrer); fromStudio = r.origin === location.origin && /\/studio\.html$/.test(r.pathname); } catch (x) { /* 다른 곳 */ }
                if (fromStudio && history.length > 1) { e.preventDefault(); history.back(); }
            });
        }
        // 고른 구간이 없을 때 아래 칸(모두 빼면 다시 이것으로) - 단추는 아래 칸에 맡겨 두고 받음(다시 그려도 됨)
        emptySheet = $("sheet").innerHTML;
        $("sheet").addEventListener("click", function (e) {
            if (!e.target || e.target.id !== "followNone") return;
            e.preventDefault();
            alert(T("구간을 선택하세요.", "Pick a section first."));
        });
        if (!/^(osmb|kmf|osmh)-[0-9]+-$/.test(prefix) && !trail) { pickRoute(); return; }
        Promise.all([
            getJson("api/map-config").catch(function () { return {}; }),
            getJson(trail ? "api/group?trail=" + encodeURIComponent(trail) : "api/group?prefix=" + encodeURIComponent(prefix) + "&lines=1"),
            fetch("data/series.json").then(function (r) { return r.json(); }).catch(function () { return null; })
        ]).then(function (r) {
            var cfg = { demUrl: r[0].demUrl || "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", vworldKey: r[0].vworldKey || null };
            data = r[1];
            series = findSeries(r[2]);
            // 둘레길: 이름 검색이라 다른 길("DMZ 평화의 길" 로 찾은 다른 이름)도 섞일 수 있어 그 길 코스만, 코스 번호 차례로
            if (trail) data.courses = RF.trailCourses(data.courses, trail);
            // 이름: series.json → 주소의 name → 첫 구간 이름 앞("백두대간 1구간 · …" → 백두대간)
            var name = (series && series.name) || q.get("name")
                || (data.courses[0] && String(data.courses[0].name || "").replace(/\s*\d+(?:-\d+)?\s*(?:구간|코스|\().*$/, "").trim()) || "노선";
            var km = series && series.km ? series.km : Math.round(data.courses.reduce(function (m, c) { return m + (+c.distance_m || 0); }, 0) / 1000);
            $("title").textContent = EN ? NM(name) + " " + km + "km" + (numbered ? " · " + data.courses.length + (trail ? " courses" : " sections") + (series && series.official ? " (official " + series.official + ")" : "") : "")
                : name + " " + km + "km" + (numbered ? " · " + data.courses.length + (trail ? "코스" : "구간") + (series && series.official ? "(공식 " + series.official + ")" : "") : "");
            document.title = EN ? NM(name) + " route map - routefly" : name + " 노선 안내도 - routefly";
            if (!data.courses.length) { $("msg").textContent = T("아직 코스가 없습니다.", "No trails yet."); return; }
            flips = RF.routeFlips(data.courses, data.lines || {});
            map = new maplibregl.Map({ container: "map", style: RF.baseStyle(cfg), center: [127.8, 36.3], zoom: 7, locale: RF.mapLocale(),
                attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false });
            map.touchZoomRotate.disableRotation();
            map.addControl(new maplibregl.AttributionControl({ compact: true,
                customAttribution: T("노선: © OpenStreetMap contributors · 산림청 · 한국등산트레킹지원센터 | <a href=\"about.html\">안내</a>",
                    "Routes: © OpenStreetMap contributors · Korea Forest Service | <a href=\"about-en.html\">About</a>") }), "top-right");
            // 출처는 ⓘ 로 접어 둠(탐방 안내도와 같게 - 지도를 가리지 않게)
            var fold = function () { var at = document.querySelector(".maplibregl-ctrl-attrib"); if (at) at.classList.remove("maplibregl-compact-show"); };
            fold();
            map.once("load", fold);
            map.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), "bottom-left");
            map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), "bottom-right");
            map.once("load", draw);
        }).catch(function (e) {
            $("msg").textContent = EN ? "Could not load the route." : e.message || "노선을 읽지 못했습니다.";
        });
    }

    start();
    /**
     * 📐 고른 길을 GPX 편집으로(2026-11-16 홍TV님 "안내도에서 여러개를 이어서 … 코스를 만들려고") - 관리자 기기(/api/course-upload 의 owner)에만.
     * 따라가기 주소(hike.html#c=…)의 # 뒤를 그대로 GPX 편집(studio.html)에 넘김. park.js · route.js 같은 셈(둘 다 고침).
     */
    function studioLink(row, followHref) {
        RF.ownerDevice().then(function (own) {   // 한 번만 묻고 기억(점검 14차 F2)
            if (!own || !row.isConnected) return;   // 그 사이 다른 길을 골라 칸이 바뀌었으면 넣지 않음
            var p = document.createElement("div"), a = document.createElement("a");
            p.className = "tip studio";
            a.href = "studio.html" + followHref.slice(followHref.indexOf("#"));
            a.textContent = "📐 이 길을 GPX 편집으로 - 다듬어 코스로 올리기";
            p.appendChild(a);
            row.parentNode.insertBefore(p, row.nextSibling);
        });
    }
})();

// 글자 크기 "가+" - 위 줄 오른쪽(2026-10-14 홍TV님, 같은 설정이 모든 화면에)
(function () { var top = document.getElementById("top"), lang = top && top.querySelector(".rfBtns"); if (top && window.RF && RF.themeButton) top.insertBefore(RF.themeButton(), lang); if (top && window.RF && RF.textButton) top.insertBefore(RF.textButton(), lang);   /* ☀️ · 🌙(2026-11-21) - EN(.rfBtns, js/nav.js) 앞에(2026-12-06) */ })();
