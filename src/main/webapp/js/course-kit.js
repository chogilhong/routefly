/*
 * routefly 공통 도구 - 비행 화면(app.js)과 산행 화면(hike.js)이 같이 씁니다.
 *   - 코스 위치 계산: at(진행 거리 → 위치 · 고도), grade(경사), snap(GPS 위치 → 코스 위 진행 거리 · 벗어난 거리)
 *   - 고도 그래프: 지점 이름(비스듬히) · km 눈금 · 지금 위치 점
 *   - 작은 평면 지도: 북쪽이 위, km 번호 · 지점 · 지금 위치
 * 코스 c = {lon[], lat[], ele[], dist[], total, pois[], course}
 */
(function (global) {
    "use strict";

    var LINE_COLOR = "#38d9ea";
    var NS = "http://www.w3.org/2000/svg";

    function num(n, digits) {
        if (n == null || !isFinite(n)) return "-";
        return Number(n).toLocaleString("ko-KR", { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0 });
    }
    function km(m) { return num(m / 1000, 2); }

    // ------------------------------------------------------------------ 화면 말(2026-10-17 홍TV님 - 따라가기 영어 1 · 2단계)
    // 따라가기(hike.js)가 RF.setLang("en") 을 부를 때만 영어 - 비행 화면 · 산 페이지(/m/ · /en/m/)는 이 값을 쓰지 않음(늘 그대로).
    var LANG = "ko";
    function setLang(l) {
        LANG = l === "en" ? "en" : "ko";
        // 종류 말(KINDS 는 같은 객체로 견주는 곳이 있어 안의 말만 바꿈)
        Object.keys(KINDS).forEach(function (k) {
            var o = KINDS[k];
            if (!o.ko) o.ko = { label: o.label, act: o.act, sos: o.sos };
            var w = LANG === "en" ? KINDS_EN[k] : o.ko;
            o.label = w.label; o.act = w.act; o.sos = w.sos;
        });
    }
    function isEn() { return LANG === "en"; }
    /** 지금 말로 고르기 - tr("출발", "Start"). */
    function tr(ko, en) { return LANG === "en" ? en : ko; }
    /** 순수 함수 - 따라가기 화면 말: 주소 ?lang=en · ?lang=ko 가 먼저(stored 는 기억해 둔 말), 없으면 stored, 없으면 "ko". */
    function pageLang(search, stored) {
        var m = /[?&]lang=(en|ko)\b/.exec(search || "");
        return m ? m[1] : stored === "en" ? "en" : "ko";
    }
    /**
     * 화면의 data-en 글을 영어로(hike.html): data-en 은 안의 HTML(우리가 쓴 글만 - 바깥 자료 아님), data-en-title · -placeholder · -aria-label · -alt · -href(영어판 문서로, 2026-10-29) 는 그 속성.
     */
    function applyEn(root) {
        Array.prototype.forEach.call(root.querySelectorAll("[data-en]"), function (el) { el.innerHTML = el.getAttribute("data-en"); });
        ["title", "placeholder", "aria-label", "alt", "href"].forEach(function (a) {
            Array.prototype.forEach.call(root.querySelectorAll("[data-en-" + a + "]"), function (el) { el.setAttribute(a, el.getAttribute("data-en-" + a)); });
        });
    }

    /**
     * 새로 배포되면 화면 위에 "새 버전이 있습니다 · 누르면 새로 고침" 띠를 띄웁니다(2026-10-10 홍TV님 - 저절로 새로 고치지 않고
     * 사용자가 누를 때만. 그 전에는 다시 볼 때 저절로 새로 고쳐 보던 창 · 지도 위치가 처음으로 돌아갔음).
     * 처음에 화면 파일들(files)의 서버 표시(ETag · Last-Modified · 크기)를 HEAD 로 받아 두고, 화면이 1분 넘게 가려졌다가
     * 다시 보일 때 한 번 더 받아 달라졌으면 띠를 띄웁니다. canShow() 가 거짓인 동안(걷는 중 · 날아가는 중)은 기다렸다가
     * 다음에 다시 보일 때 띄웁니다. 인터넷이 안 되거나 서버가 표시를 안 주면 아무것도 하지 않습니다(서비스 워커는 HEAD 를 거치지 않음).
     */
    function notifyDeploy(files, canShow) {
        if (!global.fetch || !global.document) return;
        // 2026-10-10 점검: 파일 하나라도 HEAD 가 실패하면(!ok) 표시 전체를 버립니다 - 예전에는 빈 칸을 넣은 채 first 로 남아,
        // 다음에 다 받으면 "달라졌다" 로 띠가 잘못 떴습니다.
        function sign() {
            return Promise.all(files.map(function (f) {
                return fetch(f, { method: "HEAD", cache: "no-store" }).then(function (r) {
                    if (!r.ok) throw new Error("HEAD " + f + " " + r.status);
                    return [r.headers.get("ETag"), r.headers.get("Last-Modified"), r.headers.get("Content-Length")].join("|");
                });
            })).then(function (a) { return a.join(";"); });
        }
        var first = null, latest = null, hiddenAt = 0, pending = false, bar = null;
        function show() {
            if (bar || !canShow()) return;
            // 띠 = 누르면 새로 고침, 오른쪽 작은 ✕ = 이번 배포는 띄우지 않음(걷는 중이 아니어도 지금 새로 고치기 싫을 때)
            bar = document.createElement("div");
            bar.id = "rfNewVersion";
            bar.style.cssText = "position:fixed;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top, 0px) + 8px);z-index:1000;"
                + "display:flex;align-items:center;border-radius:22px;background:#38d9ea;box-shadow:0 2px 10px rgba(0,0,0,0.45);white-space:nowrap";
            var go = document.createElement("button");
            go.type = "button";
            go.textContent = tr("새 버전이 있습니다 · 누르면 새로 고침", "New version available · tap to reload");
            go.style.cssText = "min-height:44px;padding:0 6px 0 16px;border:0;background:none;color:#062b30;font:bold 14px sans-serif;cursor:pointer";
            go.onclick = function () { location.reload(); };
            var x = document.createElement("button");
            x.type = "button";
            x.textContent = "✕";
            x.setAttribute("aria-label", tr("새 버전 알림 닫기", "Close"));
            x.style.cssText = "min-width:44px;min-height:44px;border:0;background:none;color:#062b30;font:bold 16px sans-serif;cursor:pointer";
            x.onclick = function () {
                if (bar && bar.parentNode) bar.parentNode.removeChild(bar);
                bar = null;
                pending = false;
                if (latest) first = latest;   // 다음 배포 때 다시 띄움
            };
            bar.appendChild(go);
            bar.appendChild(x);
            document.body.appendChild(bar);
        }
        // 2026-11-01 점검: 첫 표시는 화면이 다 뜬 뒤 3초에 - 화면을 열자마자 HEAD 여러 개가 첫 화면 파일과 연결을 다퉜음
        function base() { sign().then(function (v) { if (v.replace(/[|;]/g, "")) first = v; }).catch(function () { /* 오프라인 · 하나라도 실패 - 확인 안 함 */ }); }
        var later = function () { setTimeout(base, 3000); };
        if (!global.addEventListener) base();   // 창 사건이 없는 곳(node 테스트)은 바로
        else if (document.readyState === "complete") later();
        else global.addEventListener("load", later);
        // 서비스 워커가 신호가 늦어 받아 둔 옛 화면을 먼저 줬는데 새 파일이 왔을 때(sw.js tellUpdated - 2026-10-20 홍TV님 "폰에서 예전 버전")
        if (global.navigator && navigator.serviceWorker && navigator.serviceWorker.addEventListener) {
            navigator.serviceWorker.addEventListener("message", function (ev) {
                if (ev.data && ev.data.type === "rf-updated") { pending = true; show(); }
            });
            if (navigator.serviceWorker.startMessages) navigator.serviceWorker.startMessages();
        }
        document.addEventListener("visibilitychange", function () {
            if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
            if (pending) { show(); return; }
            if (!first || !hiddenAt || Date.now() - hiddenAt < 60000) return;
            if (!canShow()) return;   // 걷는 중 - 띠를 못 띄우니 묻지도 않음(2026-11-02 홍TV님 점검: 화면을 켤 때마다 HEAD 4번). 끝낸 뒤 다시 볼 때 물음
            sign().then(function (v) {
                if (v.replace(/[|;]/g, "") && v !== first) { latest = v; pending = true; show(); }
            }).catch(function () { /* 오프라인 */ });
        });
    }
    /** 검색칸 안내 글 - 종류 탭마다(2026-10-09 홍TV님: 모두 "설악산, 공룡" 이라 구분이 안 됨). 두 화면이 같이 씁니다. */
    function searchPlaceholder(kind) {
        if (LANG === "en") return kind === "hike" ? "Mountain or peak (e.g. Seoraksan, Bukhansan)" : kind === "walk" ? "Walking trail (e.g. 둘레길, 올레)"
            : kind === "bike" ? "Bike path (e.g. 국토종주, 한강)" : "Mountain or trail (e.g. Seoraksan, Jirisan)";
        return kind === "hike" ? "산 · 봉우리 이름 (예: 설악산, 대청봉)"
            : kind === "walk" ? "걷기길 이름 (예: 둘레길, 해파랑길, 올레)"
            : kind === "bike" ? "자전거길 이름 (예: 국토종주, 한강, 낙동강)"   // 국가 자전거길은 배치가 '국토종주 ○○' 로 넣음(network=ncn)
            : "코스 · 산 이름 (예: 설악산, 둘레길, 국토종주)";
    }
    /**
     * "3시간 5분" - 2026-10-09 점검: 분을 먼저 반올림하고 시 · 분을 나눕니다(예전에는 3시간 59분 40초가 "3시간 0분").
     * withZeroHour 면 1시간 안 될 때도 "0시간 40분".
     */
    function hm(ms, withZeroHour) {
        var m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60);
        if (LANG === "en") return (h || withZeroHour ? h + " h " : "") + (m % 60) + " min";
        return (h || withZeroHour ? h + "시간 " : "") + (m % 60) + "분";
    }

    /** 화면에 쓸 장소 이름 - "설악산국립공원사무소남설악탐방지원센터" → "남설악탐방지원센터", "중청 대피소" → "중청대피소". */
    /**
     * 순수 함수 - "…정상" 이름 줄이기: 봉우리 이름이 있으면 그 봉 이름("지리산 천왕봉 정상" · "천왕봉정상" → 천왕봉),
     * 없으면 "정상"("공주향교뒷산 정상" → 정상). "정상" 으로 끝나지 않으면 그대로. 2026-10-12 홍TV님.
     */
    var NOT_PASS = ["고수치"];

    /**
     * 순수 함수 - 노선 안내도의 구간 시작 · 끝 지명(2026-10-12 홍TV님). courses 는 그릴 차례, lines 는 {코스ID: [[경도, 위도]…]}.
     * 이름은 코스 이름 길("복지봉 → 팔성사")의 처음과 끝. 앞 구간 끝과 다음 구간 시작처럼 nearM 안에 이미 지명이 있으면 하나만.
     * → [{name, lon, lat, start: 이 지명에서 시작하는 courses 번호(없으면 -1)}]
     */
    /**
     * 순수 함수 - 코스 이름의 출발 · 도착 이름 {from, to}(모르면 null). "가 → 나 → 다" 는 가 · 다,
     * 화살표 없는 "창옥봉에서" · "삼각점까지"(OSM 구간 한쪽 끝 - 2026-10-12 PC: 백두대간 끝 점이 둘로 보였음),
     * 국가숲길 "지리산둘레길 가탄-송정"(2026-10-12 홍TV님: 어디가 가탄이고 어디가 송정인지).
     */
    function routeEnds(name) {
        var parts = nameParts(name).route.split(" → ");
        if (parts.length >= 2) return { from: parts[0].trim(), to: parts[parts.length - 1].trim() };
        var one = /^(.+?)(에서|까지)$/.exec(parts[0].trim());
        if (one) return one[2] === "에서" ? { from: one[1], to: null } : { from: null, to: one[1] };
        // "덕전리 순환" - 거기서 나가 거기로 돌아옴(산림청 · 등산트레킹 · 자전거 순환 코스, 2026-10-13 홍TV님: 들머리 · 날머리 이름)
        var loop = /^(.+?)\s*순환$/.exec(parts[0].trim());
        if (loop) return { from: loop[1], to: loop[1] };
        var ab = /([가-힣]+)-([가-힣]+)\s*\)?\s*$/.exec(String(name || ""));
        return ab ? { from: ab[1], to: ab[2] } : { from: null, to: null };
    }

    /**
     * 순수 함수 - 선이 이름과 거꾸로 그려진 코스({코스ID: true}). 2026-10-12: 국가숲길 지리산둘레길 GPX 가운데 "금계-동강" ·
     * "성심원-운리" 들은 선이 이름 뒤쪽(동강 · 운리)에서 시작함. 같은 이름이 여러 코스 끝에 나오면 그 끝들이 모이는 점이
     * 그 곳 - 그 점이 이름 앞쪽(from)인데 선 끝에 있으면 거꾸로. 모르면 이름 차례 그대로.
     */
    function routeFlips(courses, lines, nearM) {
        var near = nearM == null ? 300 : nearM, cands = {}, at = {}, out = {};
        function key(n) { return String(n || "").replace(/\s+/g, ""); }
        (courses || []).forEach(function (c) {
            var l = lines && lines[c.course_id], e = routeEnds(c.name);
            if (!l || l.length < 2) return;
            [e.from, e.to].forEach(function (n) {
                if (!n) return;
                (cands[key(n)] = cands[key(n)] || []).push(l[0], l[l.length - 1]);
            });
        });
        Object.keys(cands).forEach(function (k) {
            var best = null, bn = 1;
            cands[k].forEach(function (p) {
                var n = cands[k].filter(function (q) { return distM(p[1], p[0], q[1], q[0]) < near; }).length;
                if (n > bn) { bn = n; best = p; }
            });
            if (best) at[k] = best;
        });
        (courses || []).forEach(function (c) {
            var l = lines && lines[c.course_id], e = routeEnds(c.name);
            if (!l || l.length < 2) return;
            var a = l[0], z = l[l.length - 1], f = e.from && at[key(e.from)], t = e.to && at[key(e.to)];
            var d = function (p, q) { return distM(p[1], p[0], q[1], q[0]); };
            if ((f && d(f, z) < near && d(f, a) >= near) || (t && d(t, a) < near && d(t, z) >= near)) out[c.course_id] = true;
        });
        return out;
    }

    // 지명으로 다듬기(2026-10-12 PC: 해파랑길 · 백두대간 지명에 가게 · 창고 이름, 긴 괄호)
    // 가게 · 시설 이름은 빼고, 긴 괄호("(경상북도기념물제39호)")와 뒤 숫자("솔잎공원267")는 떼고, "660 봉" 은 붙이고,
    // 탐방지원센터 · 휴게소는 앞 지명만("죽령탐방지원센터" → 죽령, "제3관문휴게소" → 제3관문)
    function placeName(raw) {
        var n = cleanName(raw || "").replace(/\(([^)]*)\)/g, function (m, x) { return x.length > 6 || /[0-9]/.test(x) ? "" : m; })
            .replace(/([0-9]+)\s+(봉|고지)$/, "$1$2").replace(/([가-힣])[0-9]+$/, "$1").trim();
        // 마을 이름 뒤 민박 · 펜션 · 식당은 마을 이름으로("가탄마을민박" → 가탄마을 - 2026-10-12 홍TV님: 지리산둘레길 끝 지명이 없었음)
        var vil = /^(.+(마을|리|동))(민박|펜션|식당|슈퍼|가게)$/.exec(n);
        if (vil) n = vil[1];
        if (/(본점|해변점|역점|항점|샵|민박|낚시점|창고|쉼터|관리본부|식당|카페|펜션|모텔|마트|편의점)$|^(씨유|GS25|세븐일레븐)/.test(n)) return "";
        var cut = n.replace(/(탐방지원센터|휴게소)$/, "");
        return cut.length >= 2 ? cut : n;
    }

    function routePlaces(courses, lines, nearM) {
        var near = nearM == null ? 500 : nearM, out = [];
        function add(name, p, start) {
            name = placeName(name);
            // 어디나 있는 이름(삼각점 · 정상 · 안부 · 갈림길 …)은 지명이 아님 - 그 자리는 끝 점만
            if (!p || !name || /^(삼각점|정상|안부\s*\d*|갈림길|삼거리|사거리|헬기장|이정표)$/.test(name)) name = "";
            if (!p) return;
            var at = out.filter(function (o) { return distM(o.lat, o.lon, p[1], p[0]) < near; })[0];
            if (at) { if (start >= 0 && at.start < 0) at.start = start; if (!at.name) at.name = name; return; }
            out.push({ name: name, lon: p[0], lat: p[1], start: start });
        }
        var flips = routeFlips(courses, lines);
        (courses || []).forEach(function (c, i) {
            var line = lines && lines[c.course_id], e = routeEnds(c.name);
            if (!line || !line.length) return;
            // 선이 이름과 거꾸로면 이름을 바꿔 붙임(선 처음 = 걸어 나가는 곳)
            var first = flips[c.course_id] ? e.to : e.from, last = flips[c.course_id] ? e.from : e.to;
            if (first) add(first, line[0], i);
            if (last) add(last, line[line.length - 1], -1);
        });
        return out.filter(function (o, k) { o.last = k === out.length - 1; return o.name; });
    }

    function summitName(name) {
        var n = String(name || "").trim();
        if (!/정상$/.test(n)) return n;
        var words = n.replace(/\s*정상$/, "").trim().split(/\s+/), bong = null, last = words[words.length - 1];
        // 봉 · 단 · 대 봉우리 이름(노고단 · 백운대 · 마천대 - 2026-10-12: 이어 걷기 이름이 "만복대 → 정상" 으로 흐렸음), 전망대는 아님
        words.forEach(function (w) { if (/[가-힣](봉|단|대)(\(.*\))?$/.test(w) && !/(전망대|전망단)$/.test(w)) bong = w; });
        // 고개의 "정상" 은 고갯마루 - 고개 이름을 그대로(2026-10-12 홍TV님: "진부령정상" → 진부령, 등산 · 걷기 · 자전거 모두)
        // 고개가 아닌 것: 고수치(제주 서귀포 안덕면 고수치오름 - 2026-10-12 홍TV님 확인)
        if (!bong && /[가-힣](령|재|고개|치|티)$/.test(last) && NOT_PASS.indexOf(last) < 0) return last;
        return bong || "정상";
    }

    function cleanName(name) {
        var n = summitName(String(name || "").trim().replace(/\s+/g, " "));
        // 한글 이름 뒤 영어 이름은 뺌("피아골 대피소 Piagol Shelter" - OSM, 2026-10-12 지리산 전체 보기 글자 겹침)
        if (/[가-힣]/.test(n)) n = n.replace(/\s*\([A-Za-z0-9 '.\-]*\)\s*$/, "").replace(/\s+[A-Za-z][A-Za-z0-9 '.\-]*$/, "");   // 괄호 안 영어도("안부1 (Anbu 1)")
        var cut = n.replace(/^\S{0,12}?(국립공원(관리)?(공단|사무소)?|도립공원(관리)?사무소|군립공원(관리)?사무소|관리사무소)\s*(?=\S*(탐방지원센터|탐방안내소|안내소|안내센터|분소|매표소))/, "").trim();
        if (cut.length < 2) cut = n;
        return cut.replace(/\s+(탐방지원센터|탐방안내소|안내소|분소|매표소|대피소|휴게소|주차장|폭포)$/, "$1");
    }

    /**
     * 순수 함수 - 자료가 끊긴 구간(courseGaps 와 같은 기준)의 선 GeoJSON(FeatureCollection) - 지도에 붉은 점선으로(2026-10-30).
     * 등산 · 장거리 코스만(kind hike · trek) - 내 GPX · 걷기 · 자전거의 곧은 길은 빼고. c: {lon, lat, course.kind, id}.
     */
    function gapLines(c, minM) {
        var out = { type: "FeatureCollection", features: [] }, lim = minM || 250;
        if (!c || !c.lat || isGpxId(c.id) || !/^(hike|trek)$/.test(String(c.course && c.course.kind))) return out;
        for (var i = 1; i < c.lat.length; i++)
            if (distM(c.lat[i - 1], c.lon[i - 1], c.lat[i], c.lon[i]) > lim)
                out.features.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[c.lon[i - 1], c.lat[i - 1]], [c.lon[i], c.lat[i]]] } });
        return out;
    }

    /** 순수 함수 - 화면에 알릴 끊긴 구간(등산 · 장거리 코스만, gapLines 와 같은 거름) [{at, m}]. */
    function shownGaps(c) {
        return !c || isGpxId(c.id) || !/^(hike|trek)$/.test(String(c.course && c.course.kind)) ? [] : courseGaps(c);
    }

    /** 공단 오름 시간이 선 1km 에 이보다 길면 선이 공식 구간의 일부(2026-10-30 점검: 공단 코스 147개는 40 ~ 55분, 설악산 소공원 → 희운각 1.47km 에 230분). */
    var INFO_PART_MIN_PER_KM = 65;

    /** 순수 함수 - 공단 시간이 이 선(distM) 전체가 아니라 더 긴 공식 구간 것인가. 거리 · 시간이 없으면 false. */
    function infoPartial(info, distM) {
        return !!info && +info.up_min > 0 && +distM > 0 && +info.up_min / (+distM / 1000) > INFO_PART_MIN_PER_KM;
    }

    /**
     * 공식 정보(국립공원 탐방로 자료) → "공단 기준 오름 4시간 · 내림 3시간 · 난이도 2.27". 없으면 null.
     * info: {up_min, down_min, level} (api/course 의 info).
     * distM - 선 길이(있으면 공단 시간이 더 긴 공식 구간 것일 때 그렇다고 덧붙임 - infoPartial).
     */
    function infoText(info, distM) {
        if (!info) return null;
        var parts = [], part = infoPartial(info, distM);
        if (LANG === "en") {
            if (+info.up_min > 0) parts.push("up " + hm(+info.up_min * 60000));
            if (+info.down_min > 0) parts.push("down " + hm(+info.down_min * 60000));
            return parts.length ? "Park service: " + parts.join(" · ") + (part ? " (for the whole official route - this line is only part of it)" : "") : null;
        }
        if (+info.up_min > 0) parts.push("오름 " + hm(+info.up_min * 60000));
        if (+info.down_min > 0) parts.push("내림 " + hm(+info.down_min * 60000));
        if (info.level != null && String(info.level).trim()) parts.push("난이도 " + String(info.level).trim());
        return parts.length ? "공단 기준 " + parts.join(" · ") + (part ? " (공단 시간은 전체 구간 기준 - 이 선은 그 일부)" : "") : null;
    }

    /** 코스 미리보기 1× 의 비행 시간(ms) - 코스 길이에 맞춰 20초 ~ 90초. 시험 걷기 1× 도 같은 시간에 코스를 다 걷습니다. */
    /**
     * 순수 함수 - 3D 비행 영상의 지형 돋움 배수(2026-11-23 홍TV님 "고저가 잘 표현이 안 되어서 실감이 조금 덜하네" - 불수사도북처럼 낮은 산이 평평해 보였음).
     * 코스 높이 차(가장 높은 곳 - 가장 낮은 곳)가 작을수록 더 돋움: 500m 아래 2.0 · 1,000m 아래 1.8 · 그 위 1.5(보통 화면은 1.25 그대로). 높이가 없으면 1.5.
     */
    function videoRelief(ele) {
        var e = (ele || []).filter(function (v) { return v != null && isFinite(v); });
        if (!e.length) return 1.5;
        var d = Math.max.apply(null, e) - Math.min.apply(null, e);
        return d < 500 ? 2.0 : d < 1000 ? 1.8 : 1.5;
    }

    function flightMs(totalM) {
        var k = Math.max(totalM / 1000, 0.5);
        return Math.max(20000, Math.min(k * 2500, 90000));
    }

    /**
     * 코스 이름 → {group, route}. 2026-10-10 홍TV님: "[무등산 서인봉 1코스] 증심사 → 무등산" 처럼 보이게 -
     * 첫 " · " 앞(산 · 코스 이름)을 group, 뒤(들머리 → 정상)를 route 로. " · " 가 없으면 group 없음.
     */
    function nameParts(name) {
        var n = String(name || "");
        var i = n.indexOf(" · ");
        // 무리에 든 산 이름이 길 이름 앞에 또 붙은 봉우리는 떼어 냄("[가야산 동성봉 자락 2코스] … → 가야산칠불봉" → 칠불봉, 2026-10-14 홍TV님)
        var mts = i > 0 ? n.slice(0, i).split(/\s+/).map(function (w) { return w.replace(/\(.*\)$/, ""); }).filter(function (w) { return /산$/.test(w); }) : [];
        var route = (i > 0 ? n.slice(i + 3) : n).split(" → ").map(function (x) { return summitName(numberedPark(stripMountain(x, mts))); }).join(" → ");   // "→ 공주향교뒷산 정상" → "→ 정상", 문화공원11(부안공원) → 부안공원
        return i > 0 ? { group: n.slice(0, i), route: route } : { group: null, route: route };
    }

    /** 순수 함수 - "가야산칠불봉" 처럼 산 이름(mts 가운데 하나) 바로 뒤에 봉우리 · 고개 이름이 붙었으면 봉우리 이름만. 아니면 그대로("가야산소리길" · "남산제일봉"). */
    function stripMountain(x, mts) {
        var t = String(x || "").trim();
        for (var k = 0; k < (mts || []).length; k++) {
            var m = mts[k], rest = t.indexOf(m) === 0 ? t.slice(m.length) : "";
            // "남산제일봉" 처럼 차례 이름(제일 · 제이 …)이 붙은 봉우리는 한 이름이라 그대로
            // 봉우리(…봉 · …대)만 - 고개("어산이재") · 전망대("무등산전망대")는 그대로(2026-10-14 PC, 배치 MountainNames.liftMountain 과 같게)
            if (rest && !/^제[일이삼사오]/.test(rest) && !/전망대$/.test(rest) && /^[가-힣]{1,8}(봉|대)(\(.*\))?$/.test(rest)) return rest;
        }
        return x;
    }

    /** el 에 코스 이름을 "[무리] 길" 로(무리는 흐리게). 글은 textContent 로만 넣습니다. */
    function showName(el, name, routeFirst) {
        var p = nameParts(name);
        el.textContent = "";
        // routeFirst - 좁은 머리글(따라가기 제목)은 길("하동호 → 덕산")만.
        // 2026-10-12 홍TV님: "[지리산둘레길 2구…" 에서 잘려 어느 쪽으로 가는지 안 보였고, 무리를 뒤에 붙여도 길어서 길만
        if (routeFirst) {
            nameNodes(el, routeOnly(name));
            return;
        }
        if (p.group) {
            var g = document.createElement("span");
            g.className = "rf-grp";
            g.textContent = "[" + (LANG === "en" ? enName(p.group) : p.group) + "] ";
            el.appendChild(g);
        }
        var r = document.createElement("span");
        nameNodes(r, p.route);
        el.appendChild(r);
    }

    /** 길만 - "가 → 나", 국가숲길 "지리산둘레길 가탄-송정" 은 "가탄 → 송정"(2026-10-12 PC: 머리글 117px 를 넘어 잘림). */
    function routeOnly(name) {
        var p = nameParts(name);
        if (p.route.indexOf(" → ") >= 0) return p.route;
        var e = routeEnds(name);
        // "덕전리 순환" 은 그대로("덕전리 → 덕전리" 가 됐음 - 2026-10-13 PC)
        return e.from && e.to && e.from !== e.to ? e.from + " → " + e.to : p.route;
    }

    /** 글로만 쓸 곳(창 제목 등) - "[무리] 길", routeFirst 면 길만(따라가기 탭 제목 - 머리글과 같게). */
    function nameText(name, routeFirst) {
        if (LANG === "en") { var en = LANG; LANG = "ko"; var t = nameText(name, routeFirst); LANG = en; return enName(t); }
        var p = nameParts(name);
        if (routeFirst) return routeOnly(name);
        return p.group ? "[" + p.group + "] " + p.route : p.route;
    }

    function distM(lat1, lon1, lat2, lon2) {
        var r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
        var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 6371000 * 2 * Math.asin(Math.sqrt(a));
    }

    /**
     * 이름표 정리 - 이름을 다듬고, 같은 곳이 여러 이름으로 들어온 것을 하나만 남깁니다
     * (이름이 서로 들어 있고 200m 안, 또는 40m 안이면 같은 곳). 경로 순서 · 짧은 이름 먼저.
     */
    function dedupePois(pois) {
        var key = function (s) { return s.replace(/[\s()·]/g, ""); };
        var list = (pois || []).map(function (p) { return Object.assign({}, p, { name: cleanName(p.name) }); })
            .sort(function (a, b) { return Math.round(+a.dist_m / 20) - Math.round(+b.dist_m / 20) || a.name.length - b.name.length; });
        var kept = [];
        list.forEach(function (p) {
            var k = key(p.name);
            var dup = kept.some(function (w) {
                var d = distM(+w.lat, +w.lon, +p.lat, +p.lon), wk = key(w.name);
                // 이름이 다르면 가까워도 남깁니다 - 같은 자리 이름표는 groupPois 가 한 이름표로 묶습니다
                // 2026-10-09 점검: 같은 이름도 200m 안일 때만 - 3km 떨어진 두 "쉼터" · "약수터" 는 다른 곳입니다
                return (wk === k || wk.indexOf(k) >= 0 || k.indexOf(wk) >= 0) && d < 200;
            });
            if (!dup) kept.push(p);
        });
        return kept;
    }

    /**
     * 순수 함수 - 같은 자리(radiusM 안) 이름표를 한 묶음으로. 코스에 가장 가까운 것이 대표(그림 · 고도), 나머지는 이름만 덧붙입니다
     * (예: 로타리대피소 / 법계사 / 로타리대피소샘터). [{lead, names[], pois[]}] - 대표의 진행 거리 순.
     */
    function groupPois(pois, radiusM) {
        var r = radiusM || 80, groups = [];
        (pois || []).slice().sort(function (a, b) { return (+a.off_route_m || 0) - (+b.off_route_m || 0); }).forEach(function (p) {
            var g = null;
            for (var i = 0; i < groups.length && !g; i++) {
                if (distM(+groups[i].lead.lat, +groups[i].lead.lon, +p.lat, +p.lon) <= r) g = groups[i];
            }
            // 같은 이름은 한 번만(원점회귀는 출발 · 도착 이름표가 같은 자리 같은 이름 - 2026-10-13 홍TV님: 윗새재마을이 두 줄)
            if (g) { g.pois.push(p); if (g.names.indexOf(p.name) < 0) g.names.push(p.name); } else groups.push({ lead: p, names: [p.name], pois: [p] });
        });
        return groups.sort(function (a, b) { return +a.lead.dist_m - +b.lead.dist_m; });
    }

    /**
     * 화면에서 포개지는 이름표 숨기기. items: [{el, prio}] (prio 작을수록 먼저 남김). 남긴 것과 겹치면 el 에 "hid" 를 붙입니다.
     * 3D 로 기울여 보면 떨어진 지점도 화면에서 겹칩니다 - 출발 · 도착 · 지금 위치에 가까운 것을 남깁니다.
     */
    function declutter(items, pad) {
        var p = pad == null ? 3 : pad, kept = [];
        // 자리를 모두 먼저 읽고 그다음 한꺼번에 숨김(2026-11-02 홍TV님 점검: 읽기 · 쓰기를 번갈아 이름표마다 화면 배치를 다시 셈).
        // hid 는 opacity · visibility 만 바꿔 자리는 그대로라 먼저 읽어도 같음
        var sorted = items.slice().sort(function (a, b) { return a.prio - b.prio; }), rects = sorted.map(function (it) { return it.el.getBoundingClientRect(); });
        var hide = rects.map(function (r) {
            if (!r.width) return false;
            var hit = kept.some(function (k) {
                return r.left < k.right + p && r.right > k.left - p && r.top < k.bottom + p && r.bottom > k.top - p;
            });
            if (!hit) kept.push(r);
            return hit;
        });
        sorted.forEach(function (it, i) { it.el.classList.toggle("hid", hide[i]); });
    }

    /**
     * 순수 함수 - 정상 이름표(늘 보이게 할 것)의 번호. 2026-10-10 홍TV님: 백무동 → 천왕봉 → 중산리 미리보기에 제석봉은 보이고
     * 천왕봉이 겹침으로 숨었음. 코스 이름 길(" → ") 가운데 출발이 아닌 이름과 같은 이름표, 없으면 가장 높은 이름표. 없으면 -1.
     * pois: [{name, ele_m}] (같은 자리 묶음이면 names 도 봄).
     */
    function summitIndex(pois, courseName) {
        var route = nameParts(courseName).route.split(" → ").slice(1).map(function (x) { return x.trim(); });
        var best = -1, bestEle = -Infinity;
        (pois || []).forEach(function (p, i) {
            var names = p.names || [p.name];
            var named = names.some(function (n) { return route.indexOf(n) >= 0; }) && !/(탐방지원센터|안내소|매표소|분소|주차장|휴게소|마을)$/.test(p.name);
            var e = p.ele_m == null ? -1 : +p.ele_m;
            var score = (named ? 1e6 : 0) + e;
            if (score > bestEle) { bestEle = score; best = i; }
        });
        return best;
    }

    var JUNCTION = "갈림길";   // routefly-batch 가 넣는 갈림길 이름표 - 지도 글자 대신 산행 화면 미리 알림에 씁니다

    /** 코스 자료(api/course 응답) → 계산하기 쉬운 모양. 갈림길은 이름표와 따로 c.junctions(진행 거리 목록). */
    /** 두루누비 사진 지점 이름("49코스 (거진항~통일안보 공원)_12.3km-0") - 지점 이름표로 쓰지 않음(2026-10-13 PC: 해파랑길 처음 · 끝 이름표). */
    var PHOTO_POI = /_[\d.]+\s*km(-\d+)?$/;
    /** 기계가 붙인 번호 이름("GPX-726" · "WPT012") - 이름표가 아님(2026-10-13 홍TV님: 서해랑길 20코스 지점 730개가 GPX-n. 배치 GpxReader.autoName 과 같게). */
    var AUTO_POI = /^(gpx|wpt|wp|waypoint|point|pt)[-_ ]?\d+$/i;

    var NUMBERED_PARK = /[^\s·→()\d]+\d+\s*\(([^()]+공원)\)/g;
    // "수변공원49까지"(서해랑길 16코스) - 공원 이름 뒤 관리 번호도 뗌
    var PARK_NO = /([가-힣](?:공원|광장))\d+(?![\d)])/g;
    function numberedPark(name) { return name == null ? name : String(name).replace(NUMBERED_PARK, "$1").replace(PARK_NO, "$1"); }

    function fromApi(id, j) {
        var raw = j.pois || [];
        // 사진 지점 이름의 "(가~나)" 는 코스 이름에 출발 · 도착이 없을 때 들머리 · 날머리 이름으로
        var photoEnds = null;
        raw.forEach(function (p) {
            var m = PHOTO_POI.test(String(p.name || "")) && /\(([^~()]+)~([^~()]+)\)/.exec(p.name);
            if (m && !photoEnds) photoEnds = { start: m[1].trim(), end: m[2].trim() };
        });
        var all = raw.filter(function (p) { var n = String(p.name || ""); return !PHOTO_POI.test(n) && !AUTO_POI.test(n.trim()); });
        // OSM 의 띄어 쓴 "남벽분 기점" → 남벽분기점(배치 tidyEnd 와 같게 - 이름표는 배치를 다시 돌리기 전 것도 있음)
        all.forEach(function (p) { if (/\s+기점$/.test(String(p.name || ""))) p.name = String(p.name).replace(/\s+기점$/, "기점"); });
        // 관리 번호가 붙은 공원 이름은 괄호 안 공원 이름으로(서해랑길 50코스 "문화공원11(부안공원)" → 부안공원, 배치 EndNames.firstName 과 같게)
        all.forEach(function (p) { p.name = numberedPark(p.name); });
        // "931 봉" → 931봉(배치 EndNames.firstName 과 같게 - 덕유산 육십령, 2026-10-13 PC)
        all.forEach(function (p) { p.name = String(p.name || "").replace(/^(\d+)\s+(봉|고지)$/, "$1$2"); });
        // 이름 없는 안부에 붙은 번호("안부1")는 뗌 - 번호는 자료가 붙인 것이라 현장에서 알 수 없음
        all.forEach(function (p) { p.name = String(p.name || "").replace(/^안부\s*\d+(\s*\([^()]*\))?$/, "안부"); });   // 실제 이름은 "안부1 (Anbu 1)"
        // 같은 번호가 뒤에 한 번 더 붙은 이름("551계단 551" - 화대종주, 2026-10-13 PC)
        all.forEach(function (p) { p.name = String(p.name || "").replace(/^(\d+)(\S+)\s+\1(\s+[A-Za-z][A-Za-z ]*)?$/, "$1$2"); });   // 실제 이름은 "551계단 551 Stairs"(PC 확인)
        if (j.course && j.course.name) j.course.name = numberedPark(j.course.name);
        var se = j.ends || {};
        // 코스 자기 자료("(거진항~통일안보 공원)")가 서버가 찾은 둘레 이름(고성군관광안내소)보다 먼저(2026-10-13 PC)
        var ends = photoEnds || se.start || se.end ? { start: (photoEnds && photoEnds.start) || se.start, end: (photoEnds && photoEnds.end) || se.end } : null;
        var c = { id: id, course: j.course, info: j.info || null, ends: ends, signs: j.signs || [], spots: j.spots || [], lon: [], lat: [], ele: [], dist: [], markers: [],
                  pois: dedupePois(all.filter(function (p) { return p.name !== JUNCTION; })),
                  junctions: all.filter(function (p) { return p.name === JUNCTION; }).map(function (p) { return +p.dist_m; })
                      .sort(function (a, b) { return a - b; }) };
        (j.points || []).forEach(function (p) {
            c.lon.push(+p[0]); c.lat.push(+p[1]); c.ele.push(p[2] == null ? null : +p[2]); c.dist.push(+p[3]);
        });
        c.total = c.dist.length ? c.dist[c.dist.length - 1] : 0;
        c.asc = cumAscent(c.ele);
        endPois(c);
        return c;
    }

    /**
     * 출발 · 도착 자리에 이름표가 없으면 코스 이름의 출발 · 도착 이름으로 하나씩(지도 · 고도 그래프 이름표).
     * 2026-10-12 PC: 국가숲길(kmf) 코스는 이름표가 없어 그래프 이름 0개 · 지도 "출발 · 도착" 만 - "지리산둘레길 가탄-송정" 이면 가탄 · 송정.
     */
    function endPois(c) {
        var n = c.lon.length - 1, e = routeEnds(c.course && c.course.name);
        if (n < 1) return;
        // 이름에 출발 · 도착이 없으면 서버가 찾은 둘레 다른 코스 끝 이름(api/course ends - 2026-10-13 홍TV님: 모든 산 · 걷기 · 자전거 "출발" 대신 들머리 이름)
        e = { from: e.from || (c.ends && c.ends.start) || null, to: e.to || (c.ends && c.ends.end) || null };
        // 코스 끝 이름이 탐방지원센터 같은 들머리면, 그 끝 500m 안 다른 들머리 이름표(배치가 지도용으로 받은 OSM 주차장 · 안내소)는 빼고
        // (2026-10-13 PC: 중산리 출발 이름표가 "중산리탐방안내소" + "중산리주차장" 두 줄, 그래프 처음 "중산리주차장")
        var HEADISH = /(탐방지원센터|탐방안내소|안내소|분소|매표소|주차장)$/;
        // 길찾기의 들머리 주차장 · 정류장(hike.js accessOf)은 아래 이름표 정리 전 것으로(2026-11-09 PC: 광양 가야산 - 출발 500m 안 주차장 둘 가운데
        // 길에 가까운 "주차장"(37m)만 남고 길 밖 "공영주차장"(255m)이 빠져, 길찾기 창에 주차장 고르기가 안 나왔음). 거꾸로 걷기는 reverseCourse 가 함께 뒤집음
        c.access = c.pois.filter(function (q) { return isAccess(q); });
        c.pois = c.pois.filter(function (q) {
            var nm = String(q.name || "").replace(/\s+/g, "");
            if (!HEADISH.test(nm)) return true;
            if (e.from && HEADISH.test(e.from) && +q.dist_m < 500 && nm !== e.from.replace(/\s+/g, "")) return false;
            if (e.to && HEADISH.test(e.to) && +q.dist_m > c.total - 500 && nm !== e.to.replace(/\s+/g, "")) return false;
            return true;
        });
        // 끝 이름이 "중산리" 처럼 짧으면, 그 끝 500m 안 들머리 이름표(주차장 · 안내소) 가운데 그 낱말이 든 것 하나만(없으면 길에 가장 가까운 것)
        // (2026-10-13 PC: 중산리 → 천왕봉 그래프 처음이 "중산리주차장", 지도에 "대원사집단시설지구주차장" 까지)
        [[e.from, function (q) { return +q.dist_m < 500; }], [e.to, function (q) { return +q.dist_m > c.total - 500; }]].forEach(function (w) {
            if (!w[0] || HEADISH.test(w[0])) return;
            var key = w[0].replace(/\s+/g, "");
            var hs = c.pois.filter(function (q) { return HEADISH.test(String(q.name || "").replace(/\s+/g, "")) && w[1](q); });
            if (hs.length < 2) return;
            var byOff = hs.slice().sort(function (a, b) { return +a.off_route_m - +b.off_route_m; });
            var keep = byOff.filter(function (q) { return String(q.name).replace(/\s+/g, "").indexOf(key) >= 0; }).concat(byOff)[0];
            c.pois = c.pois.filter(function (q) { return hs.indexOf(q) < 0 || q === keep; });
        });
        var near = function (d) { return c.pois.some(function (q) { return Math.abs(+q.dist_m - d) < 60 && +q.off_route_m < 60; }); };
        // 같은 이름 이름표가 그 끝 300m 안에 있으면 더 붙이지 않음(2026-10-12 PC: 중산리 → 천왕봉 은 천왕봉 이름표가 끝 123m 앞 - 두 번 나왔음)
        // 같은 이름이 길에서 떨어져 있으면(설악산 백담사 이름표 - 길에서 117m) 그 이름표를 들머리 · 날머리 자리로 옮김 - "출발" 로 남았었음(2026-10-13 홍TV님)
        var same = function (nm, d) {
            var q = c.pois.filter(function (x) { return x.name === nm && Math.abs(+x.dist_m - d) < 300; })[0];
            if (q && +q.off_route_m >= 60) {
                var k = d ? n : 0;
                q.lat = c.lat[k]; q.lon = c.lon[k]; q.ele_m = c.ele[k]; q.dist_m = d; q.off_route_m = 0; q.end = true;
            }
            return !!q;
        };
        if (e.from && !near(0) && !same(e.from, 0)) c.pois.unshift({ name: e.from, lat: c.lat[0], lon: c.lon[0], ele_m: c.ele[0], dist_m: 0, off_route_m: 0, end: true });
        // 원점회귀(처음 · 끝 이름 같고 300m 안)는 끝 둘레 다른 이름표가 있어도 끝 이름을 붙임(탄금호 순환 그래프 끝이 "루암리" 였음)
        var back = e.from && e.from === e.to && distM(c.lat[0], c.lon[0], c.lat[n], c.lon[n]) < 300;
        // again - 순환 코스 끝(출발과 같은 이름 · 같은 자리)은 그래프에만, 지도에는 출발 이름표 하나(9px 차이로 둘 다 보였음)
        var atEnd = function (nm) { return c.pois.some(function (q) { return q.name === nm && +q.dist_m > c.total - 60; }); };
        if (back ? !atEnd(e.to) : e.to && !near(c.total) && !same(e.to, c.total)) c.pois.push({ name: e.to, lat: c.lat[n], lon: c.lon[n], ele_m: c.ele[n], dist_m: c.total, off_route_m: 0, end: true, again: back });
    }

    /**
     * 위험 · 조망 아이콘(낙석주의 · 구급함 · 헬기장 …)을 보이는 확대 정도. 넓게 볼 때는 들머리 · 날머리 · 중요 지점만 보이고,
     * 확대하면 자연스럽게 나타남(2026-10-13 홍TV님: 따라가기 첫 화면에서 '낙석주의' 는 중요하지 않음). 줌 14 - 폰 축척 막대 300m 쯤.
     */
    var SPOT_ZOOM = 14;

    /** 지도가 넓게 보이면(SPOT_ZOOM 미만) 지도 상자에 "far" - CSS 가 .spot 을 숨김. 확대 · 축소할 때마다. */
    function spotsByZoom(map) {
        var box = map.getContainer(), set = function () { box.classList.toggle("far", map.getZoom() < SPOT_ZOOM); };
        map.on("zoom", set);
        set();
    }

    /** 지금 자리에서 이 거리(m) 안의 위치표지판만 "가까운 표지" 로 봅니다(멀면 구조대에 헷갈림). */
    var SIGN_M = 500;

    /**
     * 순수 함수 - (lat, lon) 에서 가장 가까운 국립공원 위치표지판 {sign, m}. SIGN_M 안에 없으면 null.
     * 2026-10-10 홍TV님: 공단 다목적위치표지판(지리10-05) - 119 에 이 번호를 말하면 자리가 전해집니다.
     */
    function nearSign(c, lat, lon) {
        var best = null;
        ((c && c.signs) || []).forEach(function (s) {
            var m = distM(lat, lon, +s.lat, +s.lon);
            if (m <= SIGN_M && (!best || m < best.m)) best = { sign: s, m: m };
        });
        return best;
    }

    /** 순수 함수 - 가까운 표지 글: "지리10-05 · 120m (백무동매표소 시발 2.5km (참샘))". 없으면 "". */
    function signText(ns) {
        if (!ns) return "";
        var s = ns.sign, place = s.place_name ? " (" + (LANG === "en" ? enName(s.place_name) : s.place_name) + ")" : "";
        if (LANG === "en") return enName(s.loc_no) + " · " + (ns.m < 10 ? "right here" : (ns.m < 100 ? Math.round(ns.m) : Math.round(ns.m / 10) * 10) + " m") + place;
        // 100m 넘으면 10m 단위(걸을 때마다 숫자가 1m 씩 바뀌어 어지럽지 않게 - 2026-10-10 PC)
        return s.loc_no + " · " + (ns.m < 10 ? "바로 옆" : (ns.m < 100 ? Math.round(ns.m) : Math.round(ns.m / 10) * 10) + "m") + place;
    }

    /**
     * 순수 함수 - 🚻 가까운 화장실(2026-12-14 홍TV님 "두 개 진행해" - 따라가기 지도). list - data/toilets.json 의 t({a 위도, o 경도, n 이름, s k|o, h 개방, d 장애인 칸, f 유료, c 손님만, e 해발}).
     * maxM 안 가까운 순 n 곳 [{t, m, az}]. 위치는 폰 안에서만 셈(서버로 안 감).
     */
    function nearToilets(list, lat, lon, maxM, n) {
        lat = +lat; lon = +lon;
        if (!list || !list.length || !isFinite(lat) || !isFinite(lon)) return [];
        var dLat = maxM / 111000 + 0.001, dLon = dLat / Math.max(0.2, Math.cos(lat * Math.PI / 180)), out = [];
        for (var i = 0; i < list.length; i++) {
            var t = list[i];
            if (Math.abs(t.a - lat) > dLat || Math.abs(t.o - lon) > dLon) continue;   // 먼 것은 거리 셈 없이 건너뜀
            var m = distM(lat, lon, t.a, t.o);
            if (m <= maxM) out.push({ t: t, m: m, az: bearingOf(lat, lon, t.a, t.o) });
        }
        out.sort(function (x, y) { return x.m - y.m; });
        return out.slice(0, n || 10);
    }

    /** 순수 함수 - 화장실 한 줄: "도선사 화장실 · 350m 남동쪽 · 늘 열림 · 장애인 칸"(이름이 없으면 "화장실", 1km 넘으면 0.1km 단위). */
    function toiletText(x) {
        var t = x.t, en = LANG === "en", m = x.m;
        var far = m < 20 ? (en ? "right here" : "바로 옆")
            : (m < 1000 ? Math.round(m / 10) * 10 + (en ? " m " : "m ") : (Math.round(m / 100) / 10) + (en ? " km " : "km ")) + (en ? azWord(x.az) : azWord(x.az) + "쪽");
        var nm = t.n ? (en ? enName(t.n) : t.n) : (en ? "Restroom" : "화장실");
        var h = t.h ? (en ? (t.h === "늘 열림" ? "open 24 h" : "open " + t.h) : t.h) : "";
        return [nm, far, h, t.d ? (en ? "accessible" : "장애인 칸") : "", t.f ? (en ? "paid" : "유료") : "", t.c ? (en ? "customers only" : "손님만") : ""]
            .filter(function (s) { return s; }).join(" · ");
    }

    /** 국립공원 이름(서버 ParkServlet.PARKS 와 같은 차례). */
    var PARKS = ["지리산", "경주", "계룡산", "한려해상", "설악산", "속리산", "한라산", "내장산", "가야산", "덕유산", "오대산", "주왕산",
        "태안해안", "다도해해상", "북한산", "치악산", "월악산", "소백산", "월출산", "변산반도", "무등산", "태백산", "팔공산"];

    /**
     * 순수 함수 - 코스 이름이 국립공원 이름으로 시작하면 그 공원("지리산 · 백무동 → 천왕봉" · "지리산 자락 21코스" · "지리산(천왕봉) 1코스" → 지리산).
     * 아니면 null. 2026-10-10 홍TV님: 공원 전체 보기 · 공식 안내도 바로가기.
     */
    function parkOf(name) {
        var n = String(name || "").replace(/^\[|\]/g, "").trim();
        for (var i = 0; i < PARKS.length; i++) {
            var p = PARKS[i];
            if (n.indexOf(p) === 0 && (n.length === p.length || /[\s·(]/.test(n.charAt(p.length)))) return p;
        }
        return null;
    }

    /**
     * 순수 함수 - 코스 이름 맨 앞의 산 이름("모악산 · 화율봉 → 모악산" · "마이산 자락 2코스" · "대둔산(마천대) 1코스" → 모악산 · 마이산 · 대둔산).
     * id 가 산림청 코스(frst-)면 앞의 시 · 군 낱말을 건너뜀.
     * 도립 · 군립공원과 다른 산의 전체 보기용(2026-10-11 홍TV님). 국립공원이면 parkOf 가 먼저. 산 이름이 아니면 null.
     */
    /** 산 이름 낱말 - (숫자) + 한글 + 산 · 봉 · 악 · 령 · 대 · 오름 · 고지. 서버 ParkServlet.MOUNTAIN 과 같은 규칙. */
    var MOUNTAIN_WORD = /^(?:[0-9]{1,4}[가-힣]{0,12}|[가-힣]{1,12})(?:산|봉|악|령|대|오름|고지)(?:\(.*\))?$/;
    var MOUNTAIN_HEAD = /^((?:[0-9]{1,4}[가-힣]{0,12}|[가-힣]{1,12})(?:산|봉|악|령|대|오름|고지))(?=[\s·(]|$)/;

    function mountainOf(name, id) {
        var n = String(name || "").replace(/^\[|\]/g, "").trim();
        // 산림청 코스(frst-)는 앞에 시 · 군 - "김제 모악산 · …", "논산 대둔산 마천대 · …" 는 둘째 낱말(2026-10-11 PC)
        // 낱말이 여럿이면 "…산" 으로 끝나는 마지막 낱말("서산 덕산 가야산" → 가야산, "논산 대둔산 마천대" → 대둔산), 없으면 둘째 낱말
        // 2026-10-12 PC(전국 등산 25,809개 중 카드 없음 1,939): 앞에 시 · 구가 둘 이상("인천 영종 국사봉", "전남광주통합 동구 깃대봉"),
        // …오름(제주) · …고지(100고지)도 산으로 봄. 정맥 · 대간 · 숲길은 산이 아니라 그대로 null
        if (/^frst-/.test(id || "")) {
            var head = n.split(" · ")[0].split(/\s+/), pick = -1;
            for (var i = 1; i < head.length; i++) if (MOUNTAIN_WORD.test(head[i]) && /(산|오름|고지)(\(.*\))?$/.test(head[i])) pick = i;
            for (var j = 1; pick < 0 && j < head.length; j++) if (MOUNTAIN_WORD.test(head[j])) pick = j;   // …봉 · 악 · 령 · 대 - 앞에서 첫 것
            if (pick > 0) n = head.slice(pick).join(" ");
        }
        // 숫자로 시작하는 산 이름도("157고지우송대뒷산" - 2026-10-12 PC: 전체 보기 단추가 없었음)
        var m = MOUNTAIN_HEAD.exec(n);
        return m ? m[1] : null;
    }

    /**
     * 순수 함수 - 지역이 없는 무리 이름에 지역 붙이기(2026-10-14 홍TV님: "가야산" 검색의 "[가야산 자락 1코스] 적벽 → 금강블루빌" 이
     * 국립공원 가야산인지 광양 가야산인지 몰랐음). 같은 목록에 "광양 가야산 · …" 처럼 지역이 붙은 같은 산 코스가 출발점 20km 안에 있으면
     * 그 지역을 앞에 붙임 → {course_id: "광양 가야산 자락 1코스 · 적벽 → 금강블루빌"}. 공단 코스(knps-)는 그대로(국립공원).
     */
    function regionNames(rows) {
        var reg = [];
        (rows || []).forEach(function (r) {
            // "광양 가야산" - 마지막 낱말이 산 이름(앞은 지역). 산림청 코스가 아니면 mountainOf 가 지역 붙은 이름을 못 읽어 낱말로 봄
            var g = nameParts(r.name).group, w = g ? g.split(/\s+/) : [], m = w[w.length - 1];
            if (w.length >= 2 && MOUNTAIN_WORD.test(m) && r.start_lat != null) reg.push({ m: m, region: w.slice(0, -1).join(" "), lat: +r.start_lat, lon: +r.start_lon });
        });
        var out = {};
        (rows || []).forEach(function (r) {
            if (/^knps-/.test(String(r.course_id || "")) || r.start_lat == null) return;
            var g = nameParts(r.name).group, m = mountainOf(r.name, r.course_id);
            if (!g || !m || g.indexOf(m) !== 0) return;
            var best = null, bd = 20000;
            reg.forEach(function (x) {
                if (x.m !== m) return;
                var d = distM(+r.start_lat, +r.start_lon, x.lat, x.lon);
                if (d < bd) { bd = d; best = x; }
            });
            if (best) out[r.course_id] = best.region + " " + String(r.name);
        });
        return out;
    }

    /** 순수 함수 - 인증센터 도장 열쇠("섬진강댐인증센터" · "섬진강댐 인증센터" · "섬진강댐" → "섬진강댐"). */
    /**
     * 위치를 서버로 보내지 않기(2026-10-11 위치기반서비스 비신고 요건 ② - 위치는 단말기에서만 쓰고 사업자 시스템으로 보내지 않음):
     * 내 둘레 코스를 찾을 때 서버에는 모든 사용자에게 같은 고정 격자 칸(GRID_DEG, 약 10km)만 물어, 요청이 내 위치를 담지 않게 합니다
     * (그 칸으로 지도를 옮겨 본 사람과 같은 요청). 거리 계산 · 고르기는 핸드폰이 합니다.
     */
    var GRID_DEG = 0.1;

    /** 순수 함수 - 범위 [서, 남, 동, 북] 을 고정 격자 칸 경계로 바깥쪽으로 넓힘. */
    function snapOut(bb, cell) {
        cell = cell || GRID_DEG;
        var k = 1e6;   // 0.1 배수의 소수 오차(0.30000000000000004) 없이
        function down(v) { return Math.round(Math.floor(v / cell + 1e-9) * cell * k) / k; }
        function up(v) { return Math.round(Math.ceil(v / cell - 1e-9) * cell * k) / k; }
        return [down(bb[0]), down(bb[1]), up(bb[2]), up(bb[3])];
    }

    /**
     * 순수 함수 - 서버에 묻는 자리(날씨 · 안전): 내 위치 대신 0.05도(약 5km) 고정 칸의 가운데 [lat, lon] - 그 칸 안 모든 사람이 같음.
     * 개인정보처리방침 "GPS 위치는 서버로 보내지 않음"(2026-10-18 점검: 별거 별거 "내 위치로" 가 GPS 그대로 보냈음).
     */
    function cellCenter(lat, lon) {
        var c = 0.05, k = 1e6, f = function (v) { return Math.round((Math.floor(v / c + 1e-9) * c + c / 2) * k) / k; };
        return [f(lat), f(lon)];
    }
    /** 순수 함수 - 범위와 겹치는 고정 격자 칸들([서, 남, 동, 북] 목록, 칸마다 한 번 물으면 칸마다 목록 한도까지 받음). */
    function gridCells(bb, cell) {
        cell = cell || GRID_DEG;
        var s = snapOut(bb, cell), out = [], k = 1e6;
        for (var x = s[0]; x < s[2] - 1e-9; x = Math.round((x + cell) * k) / k) {
            for (var y = s[1]; y < s[3] - 1e-9; y = Math.round((y + cell) * k) / k) {
                out.push([x, y, Math.round((x + cell) * k) / k, Math.round((y + cell) * k) / k]);
            }
        }
        return out;
    }

    /** 순수 함수 - 주소의 % 글자 풀기. 깨진 값(#c=%E0)이면 예외 대신 null - 화면이 멈추지 않게(2026-10-11 오픈 전 점검). */
    function safeDecode(s) {
        try { return decodeURIComponent(s); } catch (e) { return null; }
    }

    /**
     * 순수 함수 - 주소의 검색어(?q=, 코스 모음 첫 화면 검색칸 · 2026-11-07 전체 점검 2단계). + 는 띄어쓰기, 깨진 값 · 없음은 "", 40자까지.
     */
    function urlQuery(search) {
        var m = /[?&]q=([^&#]*)/.exec(String(search || ""));
        return m ? String(safeDecode(m[1].replace(/\+/g, " ")) || "").trim().slice(0, 40) : "";
    }

    /**
     * 순수 함수 - 티맵 앱 길안내 링크(2026-11-08 홍TV님 "작업해" - 차로 들머리 · 주차장에 가는 분이 많이 씀). 출발은 티맵이 폰의 지금 위치로 잡음(우리 서버로 위치가 가지 않음).
     * 형식은 티맵 공식 문서가 아니라 개발 글들로 찾은 것(X 가 경도, Y 가 위도):
     * 안드로이드 tmap://route?referrer=com.skt.Tmap&goalx=경도&goaly=위도&goalname=이름(TMAP API 고객센터 안내라는 글), 아이폰 rGoName · rGoX · rGoY.
     * 2026-11-09 PC · 홍TV님 안드로이드 폰: rGo… 만 넣었더니 티맵은 열리는데 도착 칸이 비었음 → 둘 다 넣음(읽지 않는 칸은 티맵이 버림).
     */
    function tmapHref(name, lat, lon) {
        var nm = encodeURIComponent(String(name || "").trim() || "목적지"), x = (+lon).toFixed(6), y = (+lat).toFixed(6);
        return "tmap://route?referrer=com.skt.Tmap&goalx=" + x + "&goaly=" + y + "&goalname=" + nm + "&rGoName=" + nm + "&rGoX=" + x + "&rGoY=" + y;
    }

    /**
     * 순수 함수 - CSV 글 → 줄마다 칸 배열(2026-11-18 홍TV님 "1~5 번까지" 1 - 드론 기록장 · 조과 일지를 저장한 CSV 로 되살리기).
     * 맨 앞 BOM 을 떼고, 따옴표로 감싼 칸의 쉼표 · 줄바꿈 · "" 를 읽음(우리 logCsv · catchCsv 가 쓰는 모양). 빈 줄은 버림.
     */
    function csvRows(text) {
        var s = String(text || "").replace(/^\ufeff/, ""), rows = [], row = [], cell = "", q = false;
        for (var i = 0; i < s.length; i++) {
            var ch = s.charAt(i);
            if (q) {
                if (ch === '"') { if (s.charAt(i + 1) === '"') { cell += '"'; i++; } else q = false; }
                else cell += ch;
            } else if (ch === '"') q = true;
            else if (ch === ",") { row.push(cell); cell = ""; }
            else if (ch === "\n" || ch === "\r") {
                if (ch === "\r" && s.charAt(i + 1) === "\n") i++;
                row.push(cell); cell = "";
                if (row.join("") !== "") rows.push(row);
                row = [];
            } else cell += ch;
        }
        row.push(cell);
        if (row.join("") !== "") rows.push(row);
        return rows;
    }

    /**
     * 순수 함수 - CSV 저장 권유(2026-11-18 홍TV님 "1, 5 작업해주고" 5 - 드론 기록장 · 조과 일지는 폰에만 있음).
     * 기록이 5개 이상인데 한 번도 저장하지 않았거나 마지막 저장이 30일 넘었으면 {days}(저장한 지 며칠, 없으면 null), 아니면 null.
     * saved · today 는 "YYYY-MM-DD"(KST 날짜).
     */
    function backupDue(n, saved, today) {
        if (!(n >= 5)) return null;
        var ok = /^\d{4}-\d\d-\d\d$/;
        if (!saved || !ok.test(saved)) return { days: null };
        if (!ok.test(today || "")) return null;
        var days = Math.round((Date.parse(today + "T00:00:00Z") - Date.parse(saved + "T00:00:00Z")) / 86400000);
        return days >= 30 ? { days: days } : null;
    }

    /**
     * 순수 함수 - 불러온 기록 합치기(드론 기록장 · 조과 일지 같이 씀): fields 칸이 모두 같은 기록은 건너뜀,
     * 날짜(d) 새 것이 위(같은 날은 있던 차례 - 있던 것 먼저), max 개까지. {list, added}.
     */
    function mergeRows(list, add, fields, max) {
        var key = function (e) { return fields.map(function (f) { return String(e[f] == null ? "" : e[f]); }).join("\u0001"); };
        var seen = {}, out = (list || []).slice(), n0 = out.length;
        out.forEach(function (e) { seen[key(e)] = 1; });
        (add || []).forEach(function (e) { if (!seen[key(e)]) { seen[key(e)] = 1; out.push(e); } });
        var kept = out.map(function (e, i) { return { e: e, i: i }; })
            .sort(function (a, b) { return a.e.d < b.e.d ? 1 : a.e.d > b.e.d ? -1 : a.i - b.i; }).slice(0, max);
        // 더한 수는 max 로 자른 뒤 남은 새 기록만(점검 13차 4: 500개가 찬 뒤 옛 CSV 는 모두 잘리는데 "100개를 더했습니다" 라 했음)
        return { list: kept.map(function (x) { return x.e; }), added: kept.filter(function (x) { return x.i >= n0; }).length };
    }

    /**
     * CSV 파일 받기(드론 기록장 · 조과 일지 같이, 점검 13차 6) - 앱(안드로이드 웹뷰)은 a.download 가 되지 않아 따라가기 GPX 처럼 Filesystem + Share 로.
     * 끝나면 true(앱은 공유 창을 닫거나 막히면 false - 저장한 날을 적지 않게), 브라우저는 내려받기를 맡기고 true.
     */
    function saveCsvFile(name, text) {
        var CAP = window.Capacitor, P = CAP && CAP.isNativePlatform && CAP.isNativePlatform() && CAP.Plugins || null;
        if (P && P.Filesystem && P.Share) {
            return Promise.resolve(P.Filesystem.writeFile({ path: name, data: text, directory: "CACHE", encoding: "utf8" }))
                .then(function (r) { return P.Share.share({ title: name, files: [r.uri], dialogTitle: name }); })
                .then(function () { return true; }, function () { return false; });
        }
        var a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
        a.download = name;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
        return Promise.resolve(true);
    }

    /**
     * 고른 CSV 파일을 글로(점검 13차 8): 2MB 넘으면 거절(null), UTF-8 로 읽고 깨지면 EUC-KR(엑셀이 한국 윈도에서 다시 저장한 CSV).
     */
    function readCsvFile(f) {
        if (!f || f.size > 2 * 1024 * 1024) return Promise.resolve(null);
        return new Promise(function (ok, no) {
            var r = new FileReader();
            r.onload = function () {
                try { ok(new TextDecoder("utf-8", { fatal: true }).decode(r.result)); }
                catch (e) { try { ok(new TextDecoder("euc-kr").decode(r.result)); } catch (e2) { no(e2); } }
            };
            r.onerror = no;
            r.readAsArrayBuffer(f);
        });
    }

    /**
     * 산 · 코스 페이지의 숨긴 🚗 티맵 자리(a.tmap[data-lat] - 서버 MountainServlet.tmapA)를 휴대폰일 때만 주소를 넣고 보임(2026-11-09).
     * tmap:// 은 PC 에서는 열리지 않아 숨긴 채로 둠. 보인 수를 돌려줌. 산 페이지 mountain.js · 코스 페이지 course-page.js 가 부름.
     */
    function tmapLinks(root, ua) {
        if (!root || !/Android|iPhone|iPad|iPod/i.test(ua || "")) return 0;
        var n = 0;
        Array.prototype.forEach.call(root.querySelectorAll("a.tmap[data-lat][data-lon]"), function (a) {
            a.href = tmapHref(a.getAttribute("data-name"), a.getAttribute("data-lat"), a.getAttribute("data-lon"));
            a.hidden = false;
            n++;
        });
        return n;
    }

    /**
     * 순수 함수 - 검색 표준 주소(canonical): 지금 주소에서 keys 가운데 처음 있는 것 하나만 남김(없으면 쪽 주소만).
     * 노선 안내도 · 국립공원(route.html · park.html)은 같은 빈 틀에 주소 꼬리(&name= · &back= · &lang=)만 달라 구글이 "표준이 없는 중복" 62개로 봤음(2026-11-08 Search Console).
     */
    function canonicalHref(href, keys) {
        var u = new URL(href), q = new URLSearchParams(u.search), out = u.origin + u.pathname;
        for (var i = 0; i < keys.length; i++) {
            var v = q.get(keys[i]);
            if (v) return out + "?" + keys[i] + "=" + encodeURIComponent(v);
        }
        return out;
    }

    /** 화면 머리의 canonical 을 canonicalHref 로(없으면 만듦). route.js · park.js 가 부름. */
    function setCanonical(keys) {
        var l = document.querySelector('link[rel="canonical"]');
        if (!l) { l = document.createElement("link"); l.rel = "canonical"; document.head.appendChild(l); }
        l.href = canonicalHref(location.href, keys);
    }

    /** 누르는 칸(div)을 키보드 · 화면 읽기로도 - tabIndex 0 · role(기본 button) · Enter · Space 는 누름(3D 코스 목록 · 기록 보기 대피소 카드, 점검 16차 K13). 안쪽 링크는 그대로. */
    function keyTap(el, role) {
        el.tabIndex = 0;
        el.setAttribute("role", role || "button");
        el.addEventListener("keydown", function (e) {
            if (e.target !== el || (e.key !== "Enter" && e.key !== " ")) return;
            e.preventDefault();
            el.click();
        });
        return el;
    }

    /**
     * 순수 함수 - 찾은 코스가 없을 때 "혹시 ○○산?"(점검 16차 K9): 산 이름 목록에서 글자가 한 자(네 자 넘으면 두 자) 다른 이름 가운데 가장 가까운 것. 같거나 없으면 null.
     * 띄어쓰기는 보지 않음. 거리가 같으면 목록 앞의 것.
     */
    /**
     * 순수 함수 - 두 글자를 바꾸는 값(0 ~ 1). 한글 음절은 초성 · 중성 · 종성 가운데 다른 것 수 / 3(2026-11-29 PC: "설학산" 이 무학산 · 설악산 둘 다 1글자 차이라
     * 목록 앞의 무학산을 골랐음 - 학 ↔ 악 은 초성만 달라 1/3, 설 ↔ 무 는 1), 그 밖은 같으면 0 · 다르면 1.
     */
    function syllableGap(x, y) {
        if (x === y) return 0;
        var p = x.charCodeAt(0) - 0xAC00, q = y.charCodeAt(0) - 0xAC00;
        if (p < 0 || q < 0 || p > 11171 || q > 11171) return 1;
        return ((Math.floor(p / 588) !== Math.floor(q / 588)) + (Math.floor(p % 588 / 28) !== Math.floor(q % 588 / 28)) + (p % 28 !== q % 28)) / 3;
    }

    function nearName(q, names) {
        var a = String(q == null ? "" : q).replace(/\s+/g, "");
        if (a.length < 2) return null;
        var limit = a.length >= 4 ? 3 : 2, best = null, bestD = Infinity;
        /** 고치는 값 - 받아들이는 것은 글자 수(sub 0/1)로, 같은 글자 수끼리는 소리 차이(syllableGap)로 고름. */
        function dist(b, sub) {
            var prev = [], k, j;
            for (j = 0; j <= b.length; j++) prev[j] = j;
            for (k = 1; k <= a.length; k++) {
                var cur = [k];
                for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + sub(a[k - 1], b[j - 1]));
                prev = cur;
            }
            return prev[b.length];
        }
        (names || []).forEach(function (nm) {
            var b = String(nm || "").replace(/\s+/g, "");
            if (!b || b === a || Math.abs(b.length - a.length) >= limit) return;
            var n = dist(b, function (x, y) { return x === y ? 0 : 1; });
            if (n >= limit) return;
            var d = n + dist(b, syllableGap) / 10;   // 글자 수가 먼저, 같으면 소리가 가까운 쪽(2026-11-29 PC: "설학산" → 무학산)
            if (d < bestD) { bestD = d; best = nm; }
        });
        return best;
    }

    /** el 이 화면 가까이(margin, 기본 300px) 오면 f 를 한 번 - 검색 로봇 · 위에서 나간 사람은 부르지 않음(산 페이지 안전 · 날씨 칸, 점검 15차 D7). IntersectionObserver 가 없으면 바로. */
    function whenSeen(el, f, margin) {
        if (!el || !("IntersectionObserver" in window)) { f(); return; }
        var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { io.disconnect(); f(); } }, { rootMargin: margin || "300px" });
        io.observe(el);
    }

    /**
     * 순수 함수 - 코스 모음 찾기 말이 산 · 코스 찾기가 분명한가(그러면 낚시 포인트인지 서버에 묻지 않고 바로 따라가기 찾기로, 점검 16차 K6 - 최대 3초 기다렸음).
     * 낚시 자리 이름(data/tidefly-points · spots)에 없는 말만 셈: 코스 · 둘레 · 종주 · 능선 · 숲 · 계곡 · 고개 · 대피소 · 등산 · 탐방로 · 트레킹 · 봉우리 · 정상 · 산성,
     * "산" · "봉" · "길" 이나 "○○산 뒷말" 로는 안 봄 - 고산항 · 봉포항 · 삼길포항 · "낭도산 남측" 같은 자리 이름이 있음. 낚시 말(낚시 · 포인트 · 갯바위 · 방파제 · 항)이 있으면 늘 물음.
     */
    function mountainQuery(q) {
        var t = String(q == null ? "" : q).trim();
        if (!t || /낚시|포인트|갯바위|방파제|항/.test(t)) return false;
        return /코스|둘레|종주|능선|숲|계곡|고개|대피소|등산|탐방로|트레킹|봉우리|정상|산성/.test(t);
    }

    /**
     * 순수 함수 - 코스 모음 첫 화면 검색칸(2026-11-07): 검색어가 목록의 산 이름이면 그 산 페이지 주소, 아니면 null(→ 따라가기 검색).
     * items: [{ names: ["설악산"] 또는 ["Seoraksan", "설악산"], href }]. 띄어쓰기 · 괄호(지역) · 대소문자는 보지 않고, "설악" · "Seorak" 처럼 산 · san 을 빼도 됨.
     */
    function peakHref(q, items) {
        var bare = function (v) { return String(v || "").toLowerCase().replace(/[^0-9a-z\uac00-\ud7a3()]/g, ""); };
        var norm = function (v) { return bare(v).replace(/\(.*?\)/g, "").replace(/[()]/g, ""); };
        var qb = bare(q), k = norm(q), hit = [];
        if (!k) return null;
        for (var i = 0; i < (items || []).length; i++) {
            for (var j = 0; j < items[i].names.length; j++) {
                if (bare(items[i].names[j]) === qb) return items[i].href;   // 이름 그대로("지리산" - 지리산(통영)이 있어도 · "백운산(광양)")
                var n = norm(items[i].names[j]);
                if (n && (n === k || n === k + "산" || n === k + "san") && hit.indexOf(items[i].href) < 0) hit.push(items[i].href);
            }
        }
        return hit.length === 1 ? hit[0] : null;   // 백운산처럼 같은 이름이 여럿이면 따라가기 검색(모두 보임)
    }

    function stampKey(name) { return String(name || "").replace(/\s+/g, "").replace(/인증센터$/, ""); }

    /**
     * 순수 함수 - series.json 의 센터 이름(n)에 찍힌 도장. 똑같은 키가 없으면 키에 n 이 든 것
     * (2026-10-11 PC: 공식 파일 이름은 "통일전망대(민통선내)" · "삼척임원무인" 처럼 길어 "통일전망대" · "임원" 과 안 맞았음).
     * alts: 다른 이름(series.json aka - "영산하구둑" · OSM 오타 "망양휴계소").
     */
    function stampOf(stamps, n, alts) {
        if (!stamps) return null;
        var ks = [n].concat(alts || []).map(stampKey).filter(Boolean);
        for (var i = 0; i < ks.length; i++) if (stamps[ks[i]]) return stamps[ks[i]];
        for (var key in stamps) {
            if (!Object.prototype.hasOwnProperty.call(stamps, key)) continue;
            for (var j = 0; j < ks.length; j++) if (key.indexOf(ks[j]) >= 0) return stamps[key];
        }
        return null;
    }

    /**
     * 순수 함수 - 지금 자리(lat, lon)에서 radiusM(기본 100m) 안의, 아직 찍지 않은 인증센터 이름표들. have 는 찍은 것(stampKey → 무엇이든).
     * 2026-10-11 홍TV님: 국토종주 인증센터 도장 - 실제 GPS 로 그 자리에 가면 찍힘(시험 걷기는 아님).
     */
    function stampsDue(c, lat, lon, have, radiusM) {
        var r = radiusM || 100;
        return ((c && c.pois) || []).filter(function (p) {
            return /인증센터$/.test(String(p.name || "").trim()) && !(have && have[stampKey(p.name)]) && distM(lat, lon, +p.lat, +p.lon) <= r;
        });
    }

    /**
     * 순수 함수 - 도장 인식 거리(m): GPS 오차 + 20m, 40m 보다 좁히지 않고 max(정상 150 · 인증센터 100)를 넘지 않음. 오차를 모르면 max.
     * 2026-10-16 홍TV님: 다른 도장 앱은 보통 30 ~ 40m(오차를 생각해 50 ~ 200m 까지 넓히기도) - 신호가 좋으면 정상에 가까이 가야 찍히게.
     */
    /**
     * 순수 함수 - 기록 점(track [위도, 경도, 시각, GPS 높이])의 오른 높이(m). GPS 높이는 흔들려서 step(기본 10m) 넘게 바뀐 것만 셈.
     * 2026-10-17 홍TV님 송산: 코스 밖(새 들머리)을 걸으면 코스 고도로 세는 오른 높이가 0m 였음 - 기록에는 이것과 큰 쪽을 남김.
     */
    function trackClimb(track, step) {
        step = step || 10;
        var up = 0, ref = null;
        (track || []).forEach(function (p) {
            var a = p && p[3];
            if (a == null || !isFinite(a)) return;
            if (ref == null) { ref = a; return; }
            if (a - ref >= step) { up += a - ref; ref = a; } else if (ref - a >= step) ref = a;
        });
        return Math.round(up);
    }

    /**
     * 재미로 보는 산행 한마디(2026-10-17 홍TV님) - 정상 도장 카드 · 코스 모음 첫 화면. 안전 · 날씨에 관한 말은 넣지 않음
     * (실제 예보 · 강풍 경고와 어긋나면 위험 - "오늘은 산에 가기 좋은 날" 같은 말 금지).
     */
    var FORTUNE = {
        ko: ["끝까지 오른 사람에게 바람이 시원하게 분다.", "오늘 만난 풍경이 한 주의 힘이 된다.", "천천히 걸은 길이 가장 오래 남는다.",
             "정상에서 마신 물 한 모금이 오늘의 행운.", "함께 오른 사람과의 이야기가 복을 부른다.", "작은 오르막을 넘으면 큰 일도 풀린다.",
             "발밑의 들꽃을 본 사람에게 좋은 소식이 온다.", "쉬어 간 자리에서 좋은 생각이 떠오른다.", "오늘 찍은 사진 한 장이 오래 웃음을 준다.",
             "다음 산을 정한 사람에게 새 길이 열린다.", "땀 흘린 만큼 마음이 가벼워진다.", "내려가는 길에서 반가운 얼굴을 만난다.",
             "정상의 하늘처럼 머릿속이 맑아진다.", "한 걸음씩 쌓은 것이 큰 열매가 된다.", "오늘의 인사 한마디가 좋은 인연이 된다.",
             "아껴 둔 간식이 가장 맛있는 날.", "느긋한 마음이 가장 좋은 지도.", "돌아보면 꽤 높이 와 있다.",
             "산이 준 기운으로 미뤄 둔 일을 시작하기 좋다.", "고마운 사람에게 사진 한 장 보내면 복이 두 배.",
             "오늘 오른 높이만큼 자신감도 올라간다.", "산길에서 나눈 인사가 하루를 밝힌다.", "숨이 찰 때 한 번 쉬면 길이 다시 열린다.",
             "정상 사진보다 오르는 길의 웃음이 더 오래 간다.", "새소리를 들은 사람에게 기분 좋은 일이 생긴다.", "오늘은 처음 보는 풍경이 반가운 날.",
             "도시락 뚜껑을 여는 순간이 오늘의 보물.", "나무 그늘 아래에서 좋은 계획이 떠오른다.", "가벼운 가방처럼 마음의 짐도 가벼워진다.",
             "정상석 앞에서 웃으면 한 해가 즐겁다.", "오늘의 한 걸음이 내일의 체력이 된다.", "꾸준히 걷는 사람에게 산이 길을 보여 준다.",
             "능선에서 본 하늘이 마음을 넓혀 준다.", "함께 걷는 발걸음이 맞으면 일도 잘 맞는다.", "내려와서 먹는 국수 한 그릇이 최고의 상.",
             "오늘 본 나무 한 그루가 오래 기억에 남는다.", "서두르지 않는 마음에 좋은 일이 따라온다.", "산에 내려놓은 걱정은 다시 따라오지 않는다.",
             "오늘의 땀방울이 내일의 웃음이 된다.", "정상에서 보낸 문자 한 통이 누군가를 웃게 한다.", "산을 닮은 사람은 흔들려도 무너지지 않는다.",
             "작은 돌탑처럼 하루하루가 쌓인다.", "오르막 끝의 평지가 오늘의 선물.", "오늘 걸은 길을 기록하면 다음 산이 쉬워진다.",
             "산 아래 첫 커피가 유난히 맛있는 날.", "발걸음이 가벼운 날, 좋은 소식도 가볍게 온다.", "산은 꾸준한 사람의 편이다.",
             "정상에서 크게 숨 한 번, 걱정이 반으로 준다.", "옆 사람에게 건넨 사탕 하나가 복이 되어 돌아온다.", "지도 위 점 하나가 오늘의 추억이 된다.",
             "오늘의 풍경은 오늘만 볼 수 있다.", "천천히 가도 멈추지 않으면 닿는다.", "산에서 들은 이야기가 좋은 실마리가 된다.",
             "나를 위한 하루, 산이 박수를 친다.", "오늘 만난 다람쥐가 행운을 전해 준다.", "정상 표지판 앞 사진이 올해의 사진이 된다.",
             "등산화 끈을 단단히 맨 날은 일도 술술 풀린다.", "땀을 닦는 손수건 한 장에도 고마움이 담긴다.", "산을 다녀온 저녁, 단잠이 기다린다.",
             "어제보다 한 걸음 더, 그게 오늘의 기록."],
        en: ["The wind is kindest to those who reach the top.", "Today's view will carry you through the week.", "The slowest trail stays longest in memory.",
             "A sip of water at the summit is today's luck.", "Good talk on the trail brings good fortune.", "Small climbs today, big wins tomorrow.",
             "Notice the wildflowers - good news is on its way.", "A great idea waits at your next rest stop.", "One photo from today will make you smile for years.",
             "Pick your next mountain and a new path opens.", "Every drop of sweat lightens the mind.", "Look back - you have come further than you think.",
             "Every step today builds tomorrow's strength.", "A friendly hello on the trail brightens the whole day.", "Lunch on the mountain tastes like treasure.",
             "Birdsong is a sign of good things ahead.", "A light pack, a light heart.", "Smile at the summit stone - the year will smile back.",
             "Steady feet find the way.", "The sky from the ridge widens the mind.", "Noodles after the hike are the best prize.",
             "No rush - good things follow a calm heart.", "Worries left on the mountain don't follow you home.", "Today's sweat is tomorrow's smile.",
             "A message from the top will make someone smile.", "Mountains favour the patient.", "One deep breath at the top halves your worries.",
             "Share a snack, and luck comes back to you.", "Today's view is yours alone.", "A good sleep waits after a mountain day."]
    };

    /** 순수 함수 - 같은 씨앗(날짜 + 산 이름)이면 같은 한마디. lang "ko" · "en". */
    function fortune(seed, lang) {
        var list = FORTUNE[lang === "en" ? "en" : "ko"], h = 0, str = String(seed || "");
        for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
        return list[Math.abs(h) % list.length];
    }

    /**
     * 순수 함수 - 오늘의 한마디(코스 모음 /m/ · /en/m/): 바퀴마다 섞은 순서로 하루 하나 - 한 바퀴(한국어 60일 · 영어 30일) 안에서는 겹치지 않음
     * (2026-10-17 홍TV님: 20개면 21일째에 반복? - 예전 해시 방식은 18일째에 겹쳤음). y · m(1~12) · d 는 폰의 날짜.
     */
    function fortuneDay(y, m, d, lang) {
        var list = FORTUNE[lang === "en" ? "en" : "ko"], len = list.length, n = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
        var round = Math.floor(n / len), pos = n - round * len, order = [], i, j, t, r = (round * 2654435761 + 12345) >>> 0;
        // 바퀴마다 순서를 섞음(랜덤처럼 - 2026-10-17 홍TV님). 같은 날이면 늘 같은 순서
        for (i = 0; i < len; i++) order.push(i);
        for (i = len - 1; i > 0; i--) { r = (r * 1103515245 + 12345) >>> 0; j = r % (i + 1); t = order[i]; order[i] = order[j]; order[j] = t; }
        return list[order[pos]];
    }

    // ------------------------------------------------------------------ 🏠 오늘의 안부(2026-10-17 홍TV님 - 혼자 사는 분, 서버 없이 가볍게. 늦은 귀가 안심은 2026-10-18 뺌)

    /** 순수 함수 - 이 기기 시각의 날짜 "2026-10-17". */
    function dayKey(ms) {
        var d = new Date(ms);
        return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
    }

    /**
     * 순수 함수 - 안부 알림 일정(앱 알림): 오늘부터 days 일, 날마다 정한 시각(hhmm "10:00")과 2시간 · 4시간 뒤.
     * repeat5 면 정한 시각부터 1시간 동안 5분마다 더(2026-10-18 홍TV님 - '5분마다 다시 울림'). 오늘 이미 확인했으면(checkedDay === 오늘) 오늘 것은 빼고,
     * 지난 시각도 뺌. → [{id, at, k(0 처음 · 1 다시 · 2 네 시간 뒤), day}] - id 7100 + 날 × 16 + 차례(앱 알림 번호).
     */
    function anbuPlan(nowMs, hhmm, checkedDay, days, repeat5) {
        var m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ""), out = [];
        if (!m) return out;
        var mins = repeat5 ? [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 120, 240] : [0, 120, 240];
        for (var i = 0; i < (days || 7); i++) {
            var d = new Date(nowMs);
            d.setDate(d.getDate() + i);
            d.setHours(+m[1], +m[2], 0, 0);
            var day = dayKey(d.getTime());
            if (day === checkedDay) continue;
            mins.forEach(function (mn, n) {
                var at = d.getTime() + mn * 60000;
                if (at > nowMs) out.push({ id: 7100 + i * 16 + n, at: at, k: mn === 0 ? 0 : mn === 240 ? 2 : 1, day: day });
            });
        }
        return out;
    }

    /** 순수 함수 - 안부 알림 글(k: 0 정한 시각 · 1 두 시간 뒤 · 2 네 시간 뒤). */
    function anbuText(k, en) {
        return en ? [["😊 How are you today?", "Tap and press \"I'm fine today\"."], ["Still no check-in today", "Tap to let us know you're OK."],
                     ["No check-in for 4 hours", "Tap to check in - or contact your guardian if you need help."]][k]
            : [["😊 오늘도 잘 지내세요?", "눌러서 '오늘도 잘 지내요' 를 알려 주세요."], ["아직 오늘 안부 확인이 없어요", "괜찮으시면 눌러 주세요."],
               ["안부 확인이 4시간째 없어요", "눌러서 확인해 주세요. 도움이 필요하면 보호자에게 연락하세요."]][k];
    }

    /** 순수 함수 - 보호자에게 보낼 "잘 지내요" 문자. */
    function anbuSms(clock, en) {
        return en ? "[routefly check-in] I'm fine today 😊 (" + clock + ")" : "[routefly 안부] 오늘도 잘 지내요 😊(" + clock + ")";
    }

    /** 순수 함수 - 전화번호 정리(숫자 · + 만, 8 ~ 15자리). 아니면 "". */
    function telClean(s) {
        var t = String(s || "").replace(/[^0-9+]/g, "");
        return /^\+?\d{8,15}$/.test(t) ? t : "";
    }

    /**
     * 순수 함수 - 전화번호 입력 모양(2026-10-18 홍TV님): 숫자만 받아 "010-1234-5678" 처럼 - 를 넣음. - 를 쳐도 무시.
     * 02(서울)는 02-123-4567 · 02-1234-5678, 그 밖은 3자리 지역 · 휴대폰 번호. 다 치지 않은 중간도 그때까지 모양대로. 11자리까지.
     */
    function telFormat(s) {
        var d = String(s || "").replace(/\D/g, "").slice(0, 11);
        var a = d.indexOf("02") === 0 ? 2 : 3;
        if (d.length <= a) return d;
        var rest = d.slice(a);
        if (rest.length <= 3) return d.slice(0, a) + "-" + rest;
        var mid = rest.length <= 7 ? rest.length - 4 : 4;   // 뒷자리는 늘 4자리
        if (rest.length < 7) return d.slice(0, a) + "-" + rest.slice(0, 3) + "-" + rest.slice(3);
        return d.slice(0, a) + "-" + rest.slice(0, mid) + "-" + rest.slice(mid);
    }

    /**
     * 🧰 별거 별거 - 단위 변환(tools.html - 2026-10-18 홍TV님). 칸마다 [영문 기호, 한국어 이름, 영어 이름, 기준 단위로 몇(곱)].
     * 길이 m · 무게 g · 넓이 ㎡ · 부피 mL · 속도 m/s · 주파수 Hz · 데이터 B(1KB = 1024B). 온도는 곱이 아니라 따로(unitConv).
     * 평 = 400/121 ㎡(1평 = 3.3058㎡), 자 = 10/33 m, 근 = 600g(고기 - 채소는 375g), 돈 = 3.75g, 컵 = 200mL(한국 요리 계량).
     */
    var UNITS = {
        length: { ko: "길이", en: "Length", u: [["mm", "밀리미터", "millimeter", 0.001], ["cm", "센티미터", "centimeter", 0.01], ["m", "미터", "meter", 1], ["km", "킬로미터", "kilometer", 1000],
            ["in", "인치", "inch", 0.0254], ["ft", "피트", "foot", 0.3048], ["yd", "야드", "yard", 0.9144], ["mi", "마일", "mile", 1609.344], ["자", "자(척)", "ja (Korean foot)", 10 / 33]] },
        weight: { ko: "무게", en: "Weight", u: [["mg", "밀리그램", "milligram", 0.001], ["g", "그램", "gram", 1], ["kg", "킬로그램", "kilogram", 1000], ["t", "톤", "tonne", 1e6],
            ["oz", "온스", "ounce", 28.349523125], ["lb", "파운드", "pound", 453.59237], ["근", "근(고기 600g)", "geun (600 g)", 600], ["돈", "돈(3.75g)", "don (3.75 g)", 3.75]] },
        area: { ko: "넓이", en: "Area", u: [["㎡", "제곱미터", "square meter", 1], ["평", "평", "pyeong", 400 / 121], ["a", "아르", "are", 100], ["ha", "헥타르", "hectare", 10000],
            ["㎢", "제곱킬로미터", "square kilometer", 1e6], ["ft²", "제곱피트", "square foot", 0.09290304], ["ac", "에이커", "acre", 4046.8564224]] },
        volume: { ko: "부피", en: "Volume", u: [["mL", "밀리리터", "milliliter", 1], ["L", "리터", "liter", 1000], ["㎥", "세제곱미터", "cubic meter", 1e6], ["컵", "컵(200mL)", "cup (200 mL)", 200],
            ["fl oz", "액량 온스(미국)", "fluid ounce (US)", 29.5735295625], ["gal", "갤런(미국)", "gallon (US)", 3785.411784]] },
        temp: { ko: "온도", en: "Temperature", u: [["°C", "섭씨", "Celsius"], ["°F", "화씨", "Fahrenheit"], ["K", "켈빈", "Kelvin"]] },
        speed: { ko: "속도", en: "Speed", u: [["m/s", "초속 미터", "meters per second", 1], ["km/h", "시속 킬로미터", "kilometers per hour", 1 / 3.6], ["mph", "시속 마일", "miles per hour", 0.44704],
            ["kn", "노트", "knot", 1852 / 3600]] },
        freq: { ko: "주파수", en: "Frequency", u: [["Hz", "헤르츠", "hertz", 1], ["kHz", "킬로헤르츠", "kilohertz", 1e3], ["MHz", "메가헤르츠", "megahertz", 1e6], ["GHz", "기가헤르츠", "gigahertz", 1e9]] },
        data: { ko: "데이터", en: "Data", u: [["B", "바이트", "byte", 1], ["KB", "킬로바이트", "kilobyte", 1024], ["MB", "메가바이트", "megabyte", 1048576], ["GB", "기가바이트", "gigabyte", 1073741824],
            ["TB", "테라바이트", "terabyte", 1099511627776]] }
    };
    /** 순수 함수 - 단위 변환. cat 은 UNITS 의 칸, from · to 는 기호. 모르는 단위 · 숫자가 아니면 null. */
    function unitConv(cat, v, from, to) {
        var c = UNITS[cat], x = Number(v);
        if (!c || v === "" || v == null || !isFinite(x)) return null;
        function find(sym) { for (var i = 0; i < c.u.length; i++) if (c.u[i][0] === sym) return c.u[i]; return null; }
        var a = find(from), b = find(to);
        if (!a || !b) return null;
        if (cat === "temp") {
            var k = from === "°C" ? x + 273.15 : from === "°F" ? (x - 32) * 5 / 9 + 273.15 : x;
            return to === "°C" ? k - 273.15 : to === "°F" ? (k - 273.15) * 9 / 5 + 32 : k;
        }
        return x * a[3] / b[3];
    }
    /** 순수 함수 - 변환 결과 글: 유효숫자 10자리까지, 정수 부분에 쉼표, 아주 크거나 작으면 1.2345e-7 꼴. */
    function unitFmt(x) {
        if (x == null || !isFinite(x)) return "";
        if (x === 0) return "0";
        var ax = Math.abs(x);
        if (ax >= 1e15 || ax < 1e-6) return x.toExponential(4).replace(/\.?0+e/, "e");
        var s = String(Number(x.toPrecision(10)));
        if (s.indexOf("e") >= 0) s = Number(s).toFixed(10).replace(/\.?0+$/, "");
        var p = s.split(".");
        return p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (p[1] ? "." + p[1] : "");
    }

    // ── 🧰 별거 별거 계산(2026-10-18 홍TV님 - 서버 없이) ──
    /** 순수 함수 - 날짜 [년, 월, 일] 을 날 번호로(시간대 · 서머타임 영향 없게 UTC 로). 잘못된 날짜(2월 30일 등)는 null. */
    function dayNo(y, m, d) {
        y = +y; m = +m; d = +d;
        if (!y || !m || !d) return null;
        var t = Date.UTC(y, m - 1, d), dt = new Date(t);
        if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
        return Math.round(t / 86400000);
    }
    /** 순수 함수 - 날 번호 → [년, 월, 일]. */
    function dayYmd(n) { var dt = new Date(n * 86400000); return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()]; }
    var DDI = [["쥐", "Rat"], ["소", "Ox"], ["호랑이", "Tiger"], ["토끼", "Rabbit"], ["용", "Dragon"], ["뱀", "Snake"], ["말", "Horse"], ["양", "Goat"], ["원숭이", "Monkey"], ["닭", "Rooster"], ["개", "Dog"], ["돼지", "Pig"]];
    /**
     * 순수 함수 - 나이(2023-06-28 부터 법 · 행정은 만 나이). birth · today 는 [년, 월, 일].
     * man 만 나이(생일이 지나야 한 살), year 연 나이(올해 - 태어난 해), ddi 띠(태어난 해 기준 - 음력 설 전 1 · 2월생은 앞 해 띠일 수 있음), nextDays 다음 생일까지 날 수.
     */
    function ageInfo(birth, today) {
        var b = dayNo(birth[0], birth[1], birth[2]), t = dayNo(today[0], today[1], today[2]);
        if (b == null || t == null || b > t) return null;
        var man = today[0] - birth[0] - (today[1] < birth[1] || (today[1] === birth[1] && today[2] < birth[2]) ? 1 : 0);
        function bd(y) { return dayNo(y, birth[1], birth[2]) != null ? dayNo(y, birth[1], birth[2]) : dayNo(y, 3, 1); }   // 2월 29일생은 평년에 3월 1일
        var nx = bd(today[0]);
        if (nx < t) nx = bd(today[0] + 1);
        var z = DDI[((birth[0] - 4) % 12 + 12) % 12];
        return { man: man, year: today[0] - birth[0], ddi: LANG === "en" ? z[1] : z[0], nextDays: nx - t };
    }
    /** 순수 함수 - D-day 글: 오늘 기준 target 이 남았으면 "D-12", 지났으면 "D+3", 오늘이면 "D-day". */
    function dDay(today, target) {
        var t = dayNo(today[0], today[1], today[2]), g = dayNo(target[0], target[1], target[2]);
        if (t == null || g == null) return "";
        return g === t ? "D-day" : g > t ? "D-" + (g - t) : "D+" + (t - g);
    }
    /** 순수 함수 - 날짜 더하기: [년, 월, 일] 에서 n 일 뒤(음수면 앞). firstIsOne 이면 첫날을 1일로 셈(100일 기념일 - 100일째는 99일 뒤). */
    function dateAdd(ymd, n, firstIsOne) {
        var s = dayNo(ymd[0], ymd[1], ymd[2]);
        if (s == null || !isFinite(+n)) return null;
        return dayYmd(s + Math.trunc(+n) - (firstIsOne && +n > 0 ? 1 : 0));
    }
    /** 순수 함수 - 두 날짜 사이 날 수(b - a). firstIsOne 이면 첫날을 1일로(사귄 지 며칠째). */
    function dateDiff(a, b, firstIsOne) {
        var x = dayNo(a[0], a[1], a[2]), y = dayNo(b[0], b[1], b[2]);
        if (x == null || y == null) return null;
        return y - x + (firstIsOne && y >= x ? 1 : 0);
    }
    /**
     * 순수 함수 - 퍼센트 계산. kind: "of" b 의 a%, "is" a 는 b 의 몇 %, "change" a → b 몇 % 올랐나(내렸나), "sale" 값 a 를 b% 깎으면.
     */
    function pctCalc(kind, a, b) {
        a = Number(a); b = Number(b);
        if (!isFinite(a) || !isFinite(b)) return null;
        if (kind === "of") return b * a / 100;
        if (kind === "is") return b === 0 ? null : a / b * 100;
        if (kind === "change") return a === 0 ? null : (b - a) / Math.abs(a) * 100;
        if (kind === "sale") return a * (100 - b) / 100;
        return null;
    }
    /**
     * 순수 함수 - 더치페이: total 을 n 명이 unit 원 단위로 올려 나눔. per 한 사람, rest 마지막 한 사람(총무)이 덜 내는 몫을 뺀 값.
     * 예) 50,000원 3명 100원 단위 → 16,700원씩 2명 + 16,600원 1명.
     */
    function dutchPay(total, n, unit) {
        total = Math.round(Number(total)); n = Math.floor(Number(n)); unit = Math.max(1, Math.round(Number(unit) || 1));
        if (!isFinite(total) || total <= 0 || !(n >= 1)) return null;
        var per = Math.ceil(total / n / unit) * unit, last = total - per * (n - 1);
        if (last <= 0) { per = Math.floor(total / n); last = total - per * (n - 1); }
        return { per: per, last: last, n: n };
    }
    /**
     * 순수 함수 - 글자 수: chars 공백 포함, noSpace 공백 · 줄바꿈 빼고, bytes 문자 기준(한글 · 그 밖 2바이트, 영문 · 숫자 1바이트 - 단문 90 · 장문 2,000바이트),
     * words 낱말, lines 줄. 이모지 같은 두 칸 글자도 한 글자로.
     */
    function textCount(t) {
        var a = Array.from(String(t || "")), bytes = 0, ns = 0;
        a.forEach(function (c) { bytes += c.charCodeAt(0) <= 0x7f ? 1 : 2; if (!/\s/.test(c)) ns++; });
        var w = String(t || "").trim();
        return { chars: a.length, noSpace: ns, bytes: bytes, words: w ? w.split(/\s+/).length : 0, lines: a.length ? String(t).split("\n").length : 0 };
    }
    /** 순수 함수 - 문자 종류: 90바이트까지 단문(SMS), 2,000바이트까지 장문(LMS), 넘으면 null. */
    function smsKind(bytes) { return bytes <= 90 ? "SMS" : bytes <= 2000 ? "LMS" : null; }
    /**
     * 순수 함수 - 나침반 방향(0 = 북, 시계 방향 도). iOS 는 webkitCompassHeading(이미 북 기준), 안드로이드는 절대 방향 alpha(반시계)라 360 - alpha.
     * 화면을 가로로 돌렸으면 screenAngle 만큼 더함. 모르면 null.
     */
    function compassHeading(alpha, absolute, webkitHeading, screenAngle) {
        var h;
        if (webkitHeading != null && isFinite(webkitHeading)) h = +webkitHeading;
        else if (absolute && alpha != null && isFinite(alpha)) h = 360 - alpha;
        else return null;
        return Math.round((((h + (+screenAngle || 0)) % 360) + 360) % 360);
    }
    /** SOS 깜박임 · 호루라기 박자(ms): 짧게 셋 · 길게 셋 · 짧게 셋, 그다음 쉼. [켜짐, 꺼짐] 쌍. */
    var SOS_PATTERN = [[200, 200], [200, 200], [200, 600], [600, 200], [600, 200], [600, 600], [200, 200], [200, 200], [200, 1400]];
    /** 순수 함수 - 환율 바꾸기: rates 는 base 1 에 대한 각 통화 값({KRW: 1380, JPY: 150 ...}, base 자신은 없어도 됨). */
    function fxConv(v, from, to, base, rates) {
        v = Number(v);
        if (!isFinite(v) || !rates) return null;
        function r(c) { return c === base ? 1 : rates[c]; }
        var a = r(from), b = r(to);
        if (!a || !b) return null;
        return v / a * b;
    }

    // ── 🧰 별거 별거 2차(2026-10-18 홍TV님 "전부 해줘") ──
    /**
     * 음력(한국 - Intl 의 dangi 달력, 없으면 chinese). 양력 [년, 월, 일] → {y, m, d, leap}. 브라우저가 음력을 모르면 null.
     * dangi 는 서울 기준이라 중국 음력(chinese)과 가끔 하루 다름(1950 ~ 2050 사이 1,377일).
     */
    var LUNAR_FMT;
    function lunarFmt() {
        if (LUNAR_FMT !== undefined) return LUNAR_FMT;
        LUNAR_FMT = null;
        ["dangi", "chinese"].some(function (c) {
            try {
                var f = new Intl.DateTimeFormat("en-u-ca-" + c, { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" });
                if (f.resolvedOptions().calendar !== c) return false;
                LUNAR_FMT = { f: f, cal: c };
                return true;
            } catch (e) { return false; }
        });
        return LUNAR_FMT;
    }
    function toLunar(ymd) {
        var n = dayNo(ymd[0], ymd[1], ymd[2]), L = lunarFmt();
        if (n == null || !L) return null;
        var o = {};
        L.f.formatToParts(new Date(n * 86400000)).forEach(function (p) { o[p.type] = p.value; });
        var m = /^(\d+)(bis)?$/.exec(o.month || "");
        if (!m || !o.day || !(o.relatedYear || o.year)) return null;
        return { y: +(o.relatedYear || o.year), m: +m[1], d: +o.day, leap: !!m[2], cal: L.cal };
    }
    /** 순수 함수(브라우저 달력 씀) - 음력 → 양력 [년, 월, 일]. 그 해에 없는 날(윤달이 없는 해의 윤달, 30일이 없는 달)은 null. */
    function fromLunar(y, m, d, leap) {
        var s = dayNo(y, 1, 1);
        if (s == null || !lunarFmt()) return null;
        for (var n = s; n < s + 420; n++) {   // 음력 y년 m월은 양력 y년 1월 ~ y+1년 2월 사이
            var l = toLunar(dayYmd(n));
            if (l && l.y === +y && l.m === +m && l.d === +d && l.leap === !!leap) return dayYmd(n);
        }
        return null;
    }
    /**
     * 순수 함수(브라우저 달력 씀) - 음력 생일 m월 d일이 오늘(today [년, 월, 일]) 뒤로 처음 오는 양력 날짜. 그 해에 30일이 없으면 29일로(흔히 그렇게 쇰).
     * 윤달 생일은 보통 평달에 쇠므로 평달로 셈. 못 찾으면 null. 2026-10-18 홍TV님(만 나이 · 띠 - 음력 생일).
     */
    /** 순수 함수(브라우저 달력 씀) - 음력 y년의 윤달(몇 월), 없으면 0, 음력 달력이 없으면 null. 2026-10-18 홍TV님("윤달은?") */
    function leapMonth(y) {
        if (!lunarFmt()) return null;
        var s = dayNo(y, 1, 15);
        for (var n = s; n < s + 400; n += 10) {   // 한 달은 29일 넘으니 10일마다 보면 윤달을 놓치지 않음
            var l = toLunar(dayYmd(n));
            if (l && l.y === +y && l.leap) return l.m;
            if (l && l.y > +y) break;
        }
        return 0;
    }
    function nextLunarBirthday(m, d, today) {
        var lt = toLunar(today);
        if (!lt) return null;
        var t = dayNo(today[0], today[1], today[2]);
        for (var y = lt.y - 1; y <= lt.y + 1; y++) {
            var s = fromLunar(y, m, d, false) || (d === 30 ? fromLunar(y, m, 29, false) : null);
            if (s && dayNo(s[0], s[1], s[2]) >= t) return s;
        }
        return null;
    }
    /**
     * 순수 함수 - 달 모양(ms 때). 기준 삭 2000-01-06 18:14 UTC, 삭망월 29.530588853일로 어림(하루 안팎 차이).
     * age 월령(일), illum 밝은 부분(0 ~ 1), i 모양 번호(0 삭 · 1 초승 · 2 상현 · 3 차오름 · 4 보름 · 5 기욺 · 6 하현 · 7 그믐), nextFull · nextNew 다음 보름 · 삭(ms).
     */
    var SYNODIC = 29.530588853;
    function moonPhase(ms) {
        var days = (ms - Date.UTC(2000, 0, 6, 18, 14)) / 86400000, age = ((days % SYNODIC) + SYNODIC) % SYNODIC;
        var illum = (1 - Math.cos(2 * Math.PI * age / SYNODIC)) / 2;
        var i = Math.floor((age / SYNODIC * 8) + 0.5) % 8;
        var full = SYNODIC / 2, toFull = age <= full ? full - age : SYNODIC - age + full;
        return { age: age, illum: illum, i: i, nextFull: ms + toFull * 86400000, nextNew: ms + (SYNODIC - age) * 86400000 };
    }
    var MOON_NAMES = [["🌑", "삭(달이 안 보임)", "New moon"], ["🌒", "초승달", "Waxing crescent"], ["🌓", "상현달", "First quarter"], ["🌔", "보름 앞 달", "Waxing gibbous"],
        ["🌕", "보름달", "Full moon"], ["🌖", "보름 지난 달", "Waning gibbous"], ["🌗", "하현달", "Last quarter"], ["🌘", "그믐달", "Waning crescent"]];
    /**
     * 순수 함수 - 이자. kind: "deposit" 예금(a 원금, months 개월, compound 면 월복리), "saving" 적금(a 매달 넣는 돈, 단리),
     * "loanEq" 대출 원리금균등 · "loanPr" 원금균등 · "loanBullet" 만기일시(a 빌린 돈). rate 연 %. 세금은 이자소득세 15.4%(일반과세).
     * → 예금 · 적금 {paid 넣은 돈, interest 세전 이자, tax, net 세후 받는 돈}, 대출 {first 첫 달 갚을 돈, last 마지막 달, interest 총이자, total 총 갚을 돈}.
     */
    var INTEREST_TAX = 0.154;
    function interestCalc(kind, a, rate, months, compound) {
        a = Number(a); rate = Number(rate) / 100; months = Math.round(Number(months));
        if (!(a > 0) || !(rate >= 0) || !(months >= 1)) return null;
        var i = rate / 12, interest;
        if (kind === "deposit" || kind === "saving") {
            var paid = kind === "deposit" ? a : a * months;
            if (kind === "deposit") interest = compound ? a * (Math.pow(1 + i, months) - 1) : a * i * months;
            else interest = a * i * months * (months + 1) / 2;
            interest = Math.floor(interest);
            var tax = Math.floor(interest * INTEREST_TAX / 10) * 10;   // 원 단위 버림(10원 미만)
            return { paid: paid, interest: interest, tax: tax, net: paid + interest - tax };
        }
        if (kind === "loanEq") {
            var pay = i === 0 ? a / months : a * i / (1 - Math.pow(1 + i, -months));
            return { first: Math.round(pay), last: Math.round(pay), interest: Math.round(pay * months - a), total: Math.round(pay * months) };
        }
        if (kind === "loanPr") {
            interest = a * i * (months + 1) / 2;
            return { first: Math.round(a / months + a * i), last: Math.round(a / months * (1 + i)), interest: Math.round(interest), total: Math.round(a + interest) };
        }
        if (kind === "loanBullet") return { first: Math.round(a * i), last: Math.round(a * i + a), interest: Math.round(a * i * months), total: Math.round(a + a * i * months) };
        return null;
    }
    /** 순수 함수 - 부가세 10%. mode "supply" 면 a 가 공급가, "total" 이면 a 가 합계(부가세 포함). 원 단위(합계에서 나눌 때는 공급가 반올림). */
    function vatCalc(a, mode) {
        a = Math.round(Number(a));
        if (!isFinite(a) || a < 0) return null;
        if (mode === "total") { var sp = Math.round(a / 1.1); return { supply: sp, vat: a - sp, total: a }; }
        var v = Math.floor(a * 0.1);
        return { supply: a, vat: v, total: a + v };
    }
    /**
     * 순수 함수 - BMI(대한비만학회 2022 기준: 18.5 미만 저체중 · 23 미만 정상 · 25 미만 비만 전단계 · 30 미만 1단계 비만 · 35 미만 2단계 · 그 위 3단계).
     * → {bmi(소수 한 자리), k 단계 번호(0 ~ 5), lo · hi 정상 체중 범위(kg)}.
     */
    var BMI_WORDS = [["저체중", "Underweight"], ["정상", "Normal"], ["비만 전단계", "Pre-obese"], ["1단계 비만", "Obese class 1"], ["2단계 비만", "Obese class 2"], ["3단계 비만(고도 비만)", "Obese class 3"]];
    function bmiInfo(cm, kg) {
        cm = Number(cm); kg = Number(kg);
        if (!(cm >= 50 && cm <= 250) || !(kg >= 10 && kg <= 400)) return null;
        var m2 = cm * cm / 10000, b = kg / m2, r = Math.round(b * 10) / 10;
        var k = r < 18.5 ? 0 : r < 23 ? 1 : r < 25 ? 2 : r < 30 ? 3 : r < 35 ? 4 : 5;
        return { bmi: r, k: k, word: BMI_WORDS[k][LANG === "en" ? 1 : 0], lo: Math.round(18.5 * m2 * 10) / 10, hi: Math.round(22.9 * m2 * 10) / 10 };
    }
    /** 순수 함수 - 불쾌지수(기상청 식, 기온 ℃ · 습도 %) → {di, k(0 낮음 · 1 보통 · 2 높음 · 3 매우 높음)}. */
    function discomfort(t, rh) {
        t = Number(t); rh = Number(rh);
        if (!isFinite(t) || !(rh >= 0 && rh <= 100)) return null;
        var di = Math.round((0.81 * t + 0.01 * rh * (0.99 * t - 14.3) + 46.3) * 10) / 10;
        return { di: di, k: di >= 80 ? 3 : di >= 75 ? 2 : di >= 68 ? 1 : 0 };
    }
    /**
     * 순수 함수 - 여권 영문 이름. 성은 흔히 쓰는 표기(김 KIM · 이 LEE · 박 PARK …)와 표준 로마자를 함께, 이름은 글자마다 따로 로마자(여권은 소리 바뀜을 적지 않음 - 한복남 BOKNAM).
     * 두 글자 성(남궁 · 황보 · 제갈 · 선우 · 독고 · 사공 · 서문)은 네 글자 이름이거나 twoSur 일 때. → {sur, surStd, given, alt}. 한글 아닌 글자가 있으면 null.
     */
    var SUR_COMMON = { "김": "KIM", "이": "LEE", "박": "PARK", "최": "CHOI", "정": "JUNG", "강": "KANG", "조": "CHO", "윤": "YOON", "장": "JANG", "임": "LIM", "한": "HAN", "오": "OH",
        "서": "SEO", "신": "SHIN", "권": "KWON", "황": "HWANG", "안": "AHN", "송": "SONG", "류": "RYU", "유": "YOO", "전": "JEON", "홍": "HONG", "고": "KO", "문": "MOON", "양": "YANG",
        "손": "SON", "배": "BAE", "백": "BAEK", "허": "HEO", "남": "NAM", "심": "SHIM", "노": "NOH", "하": "HA", "곽": "KWAK", "성": "SUNG", "차": "CHA", "주": "JOO", "우": "WOO",
        "구": "KOO", "민": "MIN", "진": "JIN", "나": "NA", "지": "JI", "엄": "UM", "변": "BYUN", "채": "CHAE", "원": "WON", "천": "CHUN", "방": "BANG", "공": "KONG", "현": "HYUN",
        "함": "HAM", "여": "YEO", "추": "CHOO", "도": "DO", "석": "SEOK", "선": "SUN", "설": "SEOL", "길": "KIL", "연": "YEON", "표": "PYO", "명": "MYUNG", "기": "KI", "반": "BAN",
        "왕": "WANG", "금": "KEUM", "옥": "OK", "육": "YOOK", "인": "IN", "맹": "MAENG", "탁": "TAK", "국": "KOOK", "은": "EUN", "편": "PYUN", "용": "YONG", "경": "KYUNG",
        "남궁": "NAMGOONG", "황보": "HWANGBO", "제갈": "JEGAL", "선우": "SUNWOO", "독고": "DOKGO", "사공": "SAGONG", "서문": "SEOMUN" };
    var SUR_TWO = ["남궁", "황보", "제갈", "선우", "독고", "사공", "서문"];
    function nameRoman(name, twoSur) {
        var n = String(name || "").replace(/\s+/g, "");
        if (!n || !/^[가-힣]+$/.test(n) || n.length < 2) return null;
        var two = SUR_TWO.indexOf(n.slice(0, 2)) >= 0 && (n.length >= 4 || twoSur), sur = n.slice(0, two ? 2 : 1), giv = n.slice(sur.length);
        function syl(t) { return Array.from(t).map(function (c) { return roman(c).toUpperCase(); }).join(""); }
        var std = syl(sur), g = syl(giv);
        return { sur: SUR_COMMON[sur] || std, surStd: std, given: g, alt: g.length > 0 && giv.length > 1 ? syl(giv.charAt(0)) + "-" + syl(giv.slice(1)) : g };
    }
    /** 순수 함수 - 그 시간대가 UTC 보다 몇 분 빠른가(서머타임 포함, Intl). 모르는 시간대면 null. */
    function tzOffsetMin(tz, ms) {
        try {
            var o = {};
            new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
                .formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
            return Math.round((Date.UTC(+o.year, +o.month - 1, +o.day, +o.hour % 24, +o.minute) - Math.floor(ms / 60000) * 60000) / 60000);
        } catch (e) { return null; }
    }
    /**
     * 순수 함수 - 사다리: n 줄, rows 칸. rnd() 는 0 ~ 1(테스트는 고정 값). 가로줄은 옆 가로줄과 붙지 않게. → rungs[row][col](col 과 col+1 사이 가로줄이면 true).
     */
    function ladderMake(n, rows, rnd) {
        var r = [];
        for (var y = 0; y < rows; y++) {
            var line = [];
            for (var x = 0; x < n - 1; x++) line.push(!(x > 0 && line[x - 1]) && rnd() < 0.45);
            r.push(line);
        }
        for (var c = 0; c < n - 1; c++) {   // 이웃 두 줄 사이에 가로줄이 하나도 없으면 하나 넣음(섞이게)
            if (!r.some(function (l) { return l[c]; })) {
                for (var t = 0; t < rows; t++) if (!(c > 0 && r[t][c - 1]) && !(c < n - 2 && r[t][c + 1])) { r[t][c] = true; break; }
            }
        }
        return r;
    }
    /** 순수 함수 - 사다리 타기: start 줄에서 내려가 닿는 줄과 지나간 [줄, 칸] 길. */
    function ladderTrace(rungs, start) {
        var x = start, path = [[x, 0]];
        rungs.forEach(function (l, y) {
            if (l[x]) { path.push([x, y + 0.5]); x++; path.push([x, y + 0.5]); }
            else if (x > 0 && l[x - 1]) { path.push([x, y + 0.5]); x--; path.push([x, y + 0.5]); }
        });
        path.push([x, rungs.length]);
        return { end: x, path: path };
    }

    /**
     * 순수 함수 - 연휴: 공휴일 날짜("2026-10-03")와 토 · 일을 이어 3일 이상 쉬는 덩어리(공휴일이 하나라도 낀 것만). → [{from, to, days}] 날짜 차례.
     */
    function holidayRuns(dates) {
        var hol = {}, ns = [];
        (dates || []).forEach(function (d) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(d); if (m) { var n = dayNo(+m[1], +m[2], +m[3]); if (n != null) { hol[n] = true; ns.push(n); } } });
        if (!ns.length) return [];
        ns.sort(function (a, b) { return a - b; });
        function off(n) { var w = new Date(n * 86400000).getUTCDay(); return hol[n] || w === 0 || w === 6; }
        function key(n) { var y = dayYmd(n); return y[0] + "-" + String(y[1]).padStart(2, "0") + "-" + String(y[2]).padStart(2, "0"); }
        var out = [], seen = {};
        ns.forEach(function (n) {
            if (seen[n]) return;
            var a = n, b = n;
            while (off(a - 1)) a--;
            while (off(b + 1)) b++;
            for (var i = a; i <= b; i++) seen[i] = true;
            if (b - a + 1 >= 3) out.push({ from: key(a), to: key(b), days: b - a + 1 });
        });
        return out;
    }

    /**
     * 순수 함수 - 🧮 큰 글씨 계산기(2026-10-18 홍TV님). "12+3×4" · "50%" · "-3÷2" 처럼 + − × ÷ % 와 소수점. 곱셈 · 나눗셈 먼저.
     * eval 을 쓰지 않음(CSP). 0 으로 나누기 · 잘못된 식은 null. 끝이 연산 기호면 그것만 빼고 계산.
     */
    function calcEval(expr) {
        var s = String(expr || "").replace(/\s+/g, "").replace(/[x*]/g, "×").replace(/\//g, "÷").replace(/-/g, "−");
        s = s.replace(/[+−×÷]+$/, "");
        if (!s) return null;
        var toks = [], i = 0;
        while (i < s.length) {
            var c = s.charAt(i);
            if (/[0-9.]/.test(c) || (c === "−" && (i === 0 || /[+−×÷]/.test(s.charAt(i - 1))))) {
                var j = i + 1;
                while (j < s.length && /[0-9.]/.test(s.charAt(j))) j++;
                var t = s.slice(i, j).replace("−", "-");
                if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
                var n = parseFloat(t);
                while (s.charAt(j) === "%") { n /= 100; j++; }
                toks.push(n); i = j;
            } else if (/[+−×÷]/.test(c)) { toks.push(c); i++; }
            else return null;
        }
        if (typeof toks[0] !== "number") return null;
        var terms = [toks[0]], ops = [];
        for (var k = 1; k < toks.length; k += 2) {
            var op = toks[k], v = toks[k + 1];
            if (typeof op !== "string" || typeof v !== "number") return null;
            if (op === "×") terms[terms.length - 1] *= v;
            else if (op === "÷") { if (v === 0) return null; terms[terms.length - 1] /= v; }
            else { ops.push(op); terms.push(v); }
        }
        var r = terms[0];
        for (var m = 0; m < ops.length; m++) r = ops[m] === "+" ? r + terms[m + 1] : r - terms[m + 1];
        return isFinite(r) ? Number(r.toPrecision(12)) : null;
    }

    /** 순수 함수 - 핸드폰에서만 열리는 송금 링크(카카오페이 송금 코드 qr.kakaopay.com - PC 브라우저는 404). */
    function mobileOnlyUrl(url) { return /^https:\/\/qr\.kakaopay\.com\//i.test(url || ""); }
    /** PC 에서 그런 링크를 누르면 열지 않고 안내(2026-10-17 홍TV님: 핸드폰은 되는데 PC 는 404). */
    function mobileOnlyGuard(a, url, box, pcUrl) {
        if (!mobileOnlyUrl(url) || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "")) return;
        a.addEventListener("click", function (e) {
            e.preventDefault();
            if (box.querySelector(".rfMobileOnly")) return;
            var p = document.createElement("small");
            p.className = "rfMobileOnly";
            p.style.cssText = "display:block;margin-top:6px;color:#9aa6b4";
            p.textContent = "카카오페이 송금은 핸드폰에서만 열립니다. 핸드폰으로 이 페이지를 열어 눌러 주세요.";
            // PC 에서는 PayPal(카드 결제 - donate.en.url)로도(2026-10-17 홍TV님: 토스 아이디는 서비스 종료)
            if (/^https:\/\//.test(pcUrl || "")) {
                var pp = document.createElement("a");
                pp.href = pcUrl; pp.target = "_blank"; pp.rel = "noopener";
                pp.textContent = "PC 에서는 PayPal(카드)로 후원 ›";
                pp.style.color = "#38d9ea";
                p.appendChild(document.createTextNode(" "));   // 문장과 링크 사이(링크 글 앞 빈칸은 붙어 보였음 - 2026-10-17 PC)
                p.appendChild(pp);
            }
            box.appendChild(p);
        });
    }

    /** 산 페이지 맨 아래 ☕ 후원 줄(2026-10-17 홍TV님) - https 주소일 때만 보임. 한국어 donate.url · 영어 donate.en.url(PayPal). */
    /**
     * 🏨 근처 숙소 줄(산 페이지 /m/ · /en/m/, 2026-10-29 점검) - 정상 좌표로 트립닷컴(없으면 아고다) 제휴 링크 + 수수료 알림. 설정이 없으면 숨김 그대로.
     * box 의 data-name(한글 산 이름)으로 찾음. 돌려줌: 보였나.
     */
    /**
     * 순수 함수 - "🏨 근처 숙소 찾기"(/m/, 2026-10-29 홍TV님 "산청군청 근처 숙소") 예약 단추들: 설정된 제휴(트립닷컴 · 아고다 · 호텔스컴바인) + 카카오맵 숙소 검색(제휴 아님). 여기어때 · 야놀자는 뺌(2026-10-30 홍TV님).
     * q - 찾은 장소 이름, lat · lon - 그 좌표. → [{text, href, sponsored}]
     */
    function stayLinks(p, q, lat, lon, en, area, agodaCity, wide) {
        p = p || {};
        // area - 주소의 시 · 군 · 구(예: 산청군). 아고다 검색어로(장소 이름 "산청군청" 보다 결과가 많음, 2026-10-29). 없으면 장소 이름
        var kw = String(area || q || "").replace(/\s+/g, " ").trim().slice(0, 20);
        var out = [], ok = isFinite(lat) && isFinite(lon) && lat !== null && lon !== null, nm = String(q || "").replace(/\s+/g, " ").trim().slice(0, 30);
        // 트립닷컴 검색어는 산행 끝 화면 · 3D 와 같게 넓은 지역(wide - "경남 산청군", RF.areaWide), 모르면 장소 이름(2026-11-23 홍TV님 "다른 곳도 동일하게")
        var trip = p.trip && ok ? tripLink(p.trip, lat, lon, wide || nm) : null;
        if (trip) out.push({ text: en ? "🏨 Trip.com" : "🏨 트립닷컴", href: trip, sponsored: true });
        function fill(u) { return u.replace(/\{q\}/g, encodeURIComponent(nm)).replace(/\{lat\}/g, ok ? (+lat).toFixed(5) : "").replace(/\{lon\}/g, ok ? (+lon).toFixed(5) : ""); }
        // 제휴 링크가 설정되면 그것(🏨, 수수료), 아직이면 그 사이트 첫 화면(🔎, 제휴 아님 - 2026-10-29). 여기어때 · 야놀자는 뺌(2026-10-30 홍TV님 "빼줘")
        // 첫 화면 주소만 씀 - 검색 주소 모양은 확인한 뒤(지어내지 않음). 호텔스컴바인은 설정했을 때만
        // 아고다는 도시 번호(city=)가 있어야 결과가 열려, 없으면 첫 화면
        [["agoda", "아고다", "Agoda", en ? "https://www.agoda.com/" : "https://www.agoda.com/ko-kr/"],
            ["hotels", "호텔스컴바인", "HotelsCombined", null]].forEach(function (x) {
            var u = p[x[0]];
            // 자리({q} · {lat}) 없는 제휴 링크도 씀 - 아고다 파트너스 텍스트 링크(partnersearch.aspx?cid=…)처럼 그 사이트 검색 화면으로 가고, 거기서 예약하면 수수료(2026-10-29 홍TV님 화면)
            // 아고다 도시 번호(data/agoda-cities.json 의 가까운 도시)가 있으면 그 지역 결과로 - 아고다는 city= 가 있어야 결과가 열림(2026-10-29 PC)
            var city = x[0] === "agoda" && agodaCity ? "city=" + agodaCity + (kw ? "&textToSearch=" + encodeURIComponent(kw) : "") : "";
            if (u && !(/\{lat\}/.test(u) && !ok)) { out.push({ text: "🏨 " + (en ? x[2] : x[1]), href: fill(u) + (city && !/[?&]city=/.test(u) ? (u.indexOf("?") < 0 ? "?" : "&") + city : ""), sponsored: true }); return; }
            if (city) { out.push({ text: "🔎 " + (en ? x[2] : x[1]), href: (en ? "https://www.agoda.com/search?" : "https://www.agoda.com/ko-kr/search?") + city, sponsored: false }); return; }
            if (x[3]) out.push({ text: "🔎 " + (en ? x[2] : x[1]), href: x[3], sponsored: false });
        });
        if (nm) out.push({ text: en ? "🗺 Kakao Map lodging" : "🗺 카카오맵 숙소", href: "https://map.kakao.com/link/search/" + encodeURIComponent(nm + " 숙소"), sponsored: false });
        return out;
    }
    /**
     * "🏨 근처 숙소 찾기" 칸(/m/ · /en/m/, 2026-10-29 홍TV님) - 장소 이름(산청군청 등) → api/place 로 좌표 → 예약 단추(stayLinks) + 그 근처 숙소 목록(api/stays, 한국관광공사).
     * form 안의 input · out 칸. partnersP - api/partners 약속. base - "../" 처럼 api 앞에 붙일 길.
     */
    /** 순수 함수 - 가장 가까운 아고다 도시 번호(40km 안, 숙소가 많은 도시를 조금 더 쳐 줌). 없으면 null. */
    function nearCity(cities, lat, lon) {
        if (!cities || !isFinite(lat) || !isFinite(lon)) return null;
        var best = null, bd = Infinity;
        cities.forEach(function (c) {
            if (!(c && /^\d{1,9}$/.test(String(c.id)))) return;   // 번호를 아직 못 채운 시 · 군(id null)은 건너뜀
            var d = distM(lat, lon, c.lat, c.lon), score = d / (1 + Math.log(1 + (c.n || 1)) / 10);
            if (d <= 40000 && score < bd) { bd = score; best = c.id; }
        });
        return best;
    }
    /**
     * 순수 함수 - 숙소 예약 사이트에 넘길 검색어: 찾은 말에 산 이름(…산 · …봉 낱말)이 있으면 그것, 없으면 찾은 곳 이름(place).
     * 2026-11-04 홍TV님: "월출산 천황사" 로 찾으면 트립닷컴에 "천황사" 가 넘어가 결과가 없었음 - "월출산 만 넣어". 좌표는 찾은 곳(천황사) 그대로.
     */
    function stayWord(q, place) {
        var m = /(?:^|\s)(\S{1,12}?(?:산|봉))(?=\s|$)/.exec(String(q || ""));
        return m ? m[1] : place;
    }
    function staySearch(form, out, partnersP, base, en) {
        // form 없이도(2026-11-15 홍TV님 tidefly 카드 "이런식으로 해줘") - 돌려준 함수 showAt(장소, 찾은 말)이 그 자리 숙소를 같은 모양(예약 단추 · 번호 지도 · 목록)으로
        if (!out || (form && form.rfBound)) return null;
        if (form) form.rfBound = true;
        var T = function (ko, e) { return en ? e : ko; }, input = form ? form.querySelector("input") : null;
        // 접어도 검색 칸은 보이게(/m/ 처음부터 펴 둔 칸, data-keep - 2026-10-30 홍TV님 "접으면? 그래도 검색창은 보이게 해"):
        // 접으면 검색 칸을 칸 밖(제목 바로 아래)으로 옮기고 결과 · 지도만 접힘, 펴면 제자리로. 접힌 채로 찾으면 다시 폄
        var det = form && form.closest ? form.closest("details[data-keep]") : null, home = form ? form.parentNode : null;
        // 마우스로 제목을 누르면 브라우저가 먼저 초점을 제목으로 옮김 - 누르는 순간에 입력 칸이었는지 기억(2026-10-30 PC 확인)
        var wasIn = false, sum = det && det.querySelector("summary");
        if (sum) sum.addEventListener("pointerdown", function () { wasIn = document.activeElement === input; });
        if (det) det.addEventListener("toggle", function () {
            var had = wasIn || document.activeElement === input;   // 옮기면 입력 칸 초점이 풀림 - 다시 줌(2026-10-30 점검, 키보드 · 화면 읽기)
            wasIn = false;
            if (det.open) home.insertBefore(form, home.firstChild);
            else det.parentNode.insertBefore(form, det.nextSibling);
            form.classList.toggle("ssOutside", !det.open);
            if (had) input.focus();
        });
        function el(tag, text, cls) { var x = document.createElement(tag); if (text != null) x.textContent = text; if (cls) x.className = cls; return x; }
        /** 주소에서 시 · 군 · 구 하나("경상남도 산청군 산청읍 …" → 산청군, "서울특별시 종로구 …" → 종로구). */
        function areaOf(a) { var m = /(?:^|\s)(\S+(?:군|구|시))(?=\s)/.exec(" " + String(a || "").replace(/^\S+(?:도|특별시|광역시|특별자치시|특별자치도)\s+/, "") + " "); return m ? m[1] : ""; }
        // 아고다 도시 번호표(tools/agoda-cities 로 만듦) - 없으면 그대로(도시 번호 없이)
        // 찾기를 누를 때 한 번 받고 기다림(2026-10-30 - 화면을 열자마자 받으면 다 받기 전에 누른 찾기는 도시 번호 없이 열렸음, 안 찾는 사람은 안 받음)
        var cities = null, citiesP = null, lastQ = "";
        function loadCities() {
            if (!citiesP) citiesP = fetch(base + "data/agoda-cities.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { cities = j && j.cities; }).catch(function () { /* 없음 - 도시 번호 없이 */ });
            return citiesP;
        }
        function agodaCity(lat, lon) { return nearCity(cities, lat, lon); }
        function links(p, q, lat, lon, area, city, wide) {
            var row = el("p", null, "ssLinks"), ls = stayLinks(p, q, lat, lon, en, area, city, wide), spon = false;
            ls.forEach(function (x) {
                var a = el("a", x.text + " ›");
                a.href = x.href; a.target = "_blank"; a.rel = x.sponsored ? "noopener sponsored" : "noopener";
                row.appendChild(a);
                spon = spon || x.sponsored;
            });
            if (spon) out.appendChild(el("p", T("🏨 표시는 제휴 링크 - 예약하면 routefly 가 수수료를 받습니다(값은 같음).", "🏨 links are affiliate links - routefly earns a commission if you book (same price)."), "dim"));   // 제휴 표시는 링크 앞에(2026-11-12 점검 - 공정위 심사지침 "처음에")
            out.appendChild(row);
        }
        // 작은 지도 - 찾은 곳(📍)과 숙소 번호 핀. V-World 지도 키(api/map-config)가 없으면 그리지 않음
        var mapKeyP = null;
        function stayMap(pl, st, before, my) {
            if (!mapKeyP) mapKeyP = fetch(base + "api/map-config").then(function (r) { return r.json(); }).then(function (c) { return c.vworldKey || null; }).catch(function () { return null; });
            var box = el("div", null, "ssMap");
            box.setAttribute("role", "group");   // 핀이 단추라 그림(img) 대신 묶음
            box.setAttribute("aria-label", T("찾은 곳과 숙소 자리 지도 - 번호는 아래 목록 번호", "Map of the place and lodging - numbers match the list below"));
            before.parentNode.insertBefore(box, before);
            mapKeyP.then(function (key) {
                if (my !== seq) return;
                var w = box.clientWidth || 320, h = box.clientHeight || 220, lay = key && stayTiles(pl, st, w, h);
                if (!lay) { box.remove(); return; }
                lay.tiles.forEach(function (t) {
                    var im = el("img"); im.alt = "";
                    im.addEventListener("error", function () { im.style.visibility = "hidden"; });
                    im.src = "https://api.vworld.kr/req/wmts/1.0.0/" + encodeURIComponent(key) + "/Base/" + lay.z + "/" + t.y + "/" + t.x + ".png";
                    im.style.left = t.left + "px"; im.style.top = t.top + "px";
                    box.appendChild(im);
                });
                // 핀을 누르면 아래 목록의 그 숙소로 내려가 잠깐 밝힘(2026-10-30)
                lay.pins.forEach(function (q, i) {
                    var pn = el("button", String(i + 1), "ssPin"); pn.type = "button"; pn.style.left = q[0] + "px"; pn.style.top = q[1] + "px";
                    pn.setAttribute("aria-label", (i + 1) + T("번 ", ". ") + (st[i] && st[i].name || "") + T(" - 목록에서 보기", " - show in the list"));
                    pn.addEventListener("click", function () {
                        var li = document.getElementById("ss" + my + "-" + (i + 1));
                        if (!li) return;
                        li.scrollIntoView({ behavior: "smooth", block: "center" });
                        li.classList.add("ssHi");
                        setTimeout(function () { li.classList.remove("ssHi"); }, 1600);
                    });
                    box.appendChild(pn);
                });
                var me = el("span", "📍", "ssHere"); me.style.left = lay.at[0] + "px"; me.style.top = lay.at[1] + "px";
                box.appendChild(me);
                box.appendChild(el("small", T("지도: 국토교통부 V-World", "Map: V-World (Korea MOLIT)"), "ssAttr"));
            });
        }
        var seq = 0;   // 찾기 · 다른 곳 고르기마다 하나씩 - 늦게 온 앞 답이 새 결과에 섞이지 않게(2026-10-30)
        var src = "";   // 위치 자료 출처(카카오 · 국토교통부 V-World) - 답의 source
        function show(p, pl, all, note) {
            var my = ++seq;
            out.textContent = "";
            if (note) out.appendChild(el("p", note, "dim"));   // 뒤 낱말은 못 찾아 앞 낱말(산 이름) 근처로(2026-10-29)
            out.appendChild(el("p", "📍 " + pl.name + (pl.addr && pl.addr !== pl.name ? " · " + pl.addr : "") + T(" 근처", " - nearby"), "ssAt"));
            if (all.length > 1) {   // 다른 곳이면 고르기
                var alt = el("p", T("다른 곳: ", "Other matches: "), "dim");
                all.forEach(function (o) {
                    if (o === pl) return;
                    // 이름이 같은 곳이 많음(산청군청 3곳 - 본청 · 별관 등, 2026-10-29 PC) - 시 · 도 · 군을 뺀 주소를 붙여 구분
                    var b = el("button", o.name + (o.addr ? " · " + String(o.addr).replace(/^(\S+(도|시)\s+)?(\S+(군|구|시)\s+)?/, "") : ""), "ssAlt");
                    b.type = "button";
                    b.addEventListener("click", function () { show(p, o, all); });
                    alt.appendChild(b);
                });
                out.appendChild(alt);
            }
            links(p, stayWord(lastQ, pl.name), pl.lat, pl.lon, areaOf(pl.addr), agodaCity(pl.lat, pl.lon), areaWide(pl.addr));   // 트립닷컴 · 호텔스컴바인 · 카카오맵 검색어는 산 이름(있으면)
            var list = el("ul", null, "wl ssList");
            list.appendChild(el("li", T("근처 숙소를 찾는 중…", "Finding lodging nearby…")));
            out.appendChild(list);
            fetch(base + "api/stays?lat=" + pl.lat + "&lon=" + pl.lon).then(function (r) { return r.json(); }).then(function (j) {
                if (my !== seq) return;
                list.textContent = "";
                var st = (j.stays || []).slice(0, 10);
                if (st.length && j.radius_km > 5) list.appendChild(el("li", T("5km 안에 없어 " + j.radius_km + "km 까지 넓혀 찾았습니다.", "None within 5 km - widened to " + j.radius_km + " km."), "dim"));
                if (!st.length) { list.appendChild(el("li", j.unavailable ? T("숙소 목록을 지금 받지 못했습니다. 위 예약 단추로 찾아 주세요.", "Couldn't load the lodging list now. Use the buttons above.") : T((j.radius_km || 5) + "km 안에 등록된 숙소가 없습니다. 위 예약 단추로 찾아 주세요.", "No registered lodging within " + (j.radius_km || 5) + " km. Use the buttons above."))); return; }
                stayMap(pl, st, list, my);
                st.forEach(function (x, i) {
                    var li = el("li"), b = el("b"), nm = el("a", x.name), sm = el("small", " " + (x.kind ? (en ? stayKindEn(x.kind) : x.kind) + " · " : "") + (x.dist_m != null ? (x.dist_m / 1000).toFixed(1) + "km" : "") + (x.addr ? " · " + x.addr : ""));
                    li.id = "ss" + my + "-" + (i + 1);   // 지도 핀이 가리킴
                    li.appendChild(el("span", String(i + 1), "ssNo"));
                    if (x.photo) {   // 관광공사 대표 사진(있는 곳만)
                        var ph = el("img", null, "ssPh"); ph.src = x.photo; ph.alt = ""; ph.loading = "lazy"; ph.referrerPolicy = "no-referrer";
                        ph.addEventListener("error", function () { ph.remove(); });
                        li.appendChild(ph);
                    }
                    // 이름을 누르면 카카오맵 장소 화면(사진 · 후기) - 없으면 그 자리(2026-10-29 홍TV님)
                    var mh = /^https:\/\/place\.map\.kakao\.com\/\d+$/.test(x.url || "") ? x.url : stayMapLink(x.name, x.lat, x.lon);
                    if (mh) { nm.href = mh; nm.target = "_blank"; nm.rel = "noopener"; nm.setAttribute("aria-label", x.name + T(" - 카카오맵에서 보기", " - view on Kakao Map")); }
                    b.appendChild(nm); li.appendChild(b); li.appendChild(sm);
                    if (x.tel) { var t = el("a", " 📞 " + x.tel); t.href = "tel:" + String(x.tel).replace(/[^0-9+]/g, ""); li.appendChild(t); }
                    list.appendChild(li);
                });
                var kk = /카카오/.test(j.source || "");
                out.appendChild(el("p", T("숙소 목록: " + (kk ? "카카오 · " : "") + "한국관광공사(TourAPI) · 위치: " + (src || "국토교통부 V-World") + ". 요금 · 빈방은 예약 사이트에서 확인하세요.", "Lodging list: " + (kk ? "Kakao · " : "") + "Korea Tourism Organization · location: " + (src === "카카오" ? "Kakao" : !src || /V-World/.test(src) ? "V-World" : src) + ". Check prices and rooms on the booking sites."), "dim"));
            }).catch(function () { if (my !== seq) return; list.textContent = ""; list.appendChild(el("li", T("숙소 목록을 받지 못했습니다.", "Couldn't load the lodging list."))); });
        }
        if (form) form.addEventListener("submit", function (e) {
            e.preventDefault();
            if (det && !det.open) det.open = true;   // 결과가 보이게
            var q = String(input.value || "").trim();
            lastQ = q;
            if (q.length < 2) { out.textContent = T("장소 이름을 두 글자 넘게 적어 주세요(예: 산청군청).", "Enter a place name (e.g. Sancheong County Office in Korean: 산청군청)."); input.focus(); return; }
            out.textContent = T("찾는 중…", "Searching…");
            var my = ++seq;
            Promise.all([fetch(base + "api/place?q=" + encodeURIComponent(q)).then(function (r) { return r.json(); }), partnersP.catch(function () { return {}; }), loadCities()]).then(function (r) {
                if (my !== seq) return;   // 그사이 다시 찾음 - 늦게 온 답은 버림
                var pl = (r[0].places || []), p = r[1] || {};
                src = r[0].source || "";
                if (!pl.length) {
                    out.textContent = "";
                    out.appendChild(el("p", r[0].unavailable ? T("지금은 장소를 찾지 못합니다. 아래 지도로 찾아 주세요.", "Place search is unavailable now. Try the map below.")
                        : T("\"" + q + "\" 을(를) 찾지 못했습니다. 군청 · 역 · 터미널 · 산 이름처럼 적어 보세요.", "Couldn't find \"" + q + "\". Try a county office, station, terminal or mountain name.")));
                    links(p, q, NaN, NaN);   // 카카오맵 숙소 검색은 이름만으로
                    return;
                }
                show(p, pl[0], pl, r[0].partial ? T("\"" + q + "\" 을(를) 그대로는 찾지 못해 \"" + r[0].partial + "\" 근처로 보여 드립니다.", "Couldn't find \"" + q + "\" exactly - showing near \"" + r[0].partial + "\".") : "");
            }).catch(function () { if (my === seq) out.textContent = T("서버에 닿지 않습니다. 잠시 뒤 다시 해 주세요.", "Can't reach the server. Please try again shortly."); });
        });
        /** 이름으로 찾지 않고 이 자리(pl = {name, addr, lat, lon})로 바로 - 예약 단추 검색어는 q(산 이름 · 포인트 이름), where 는 위치 자료 출처(아래 글). */
        return function showAt(pl, q, where) {
            lastQ = q || pl.name;
            src = where || "";
            var my = ++seq;
            Promise.all([partnersP.catch(function () { return {}; }), loadCities()]).then(function (r) {
                if (my !== seq) return;
                show(r[0] || {}, pl, [pl], "");
            });
        };
    }
    /**
     * 산 페이지 코스 목록 아래 쏘카 한 줄(2026-11-03 홍TV님 - 링크프라이스 제휴). 쏘카는 휴대폰 앱 예약만 실적이라 휴대폰(ua)일 때만.
     * box - 숨겨 둔 칸, url - api/partners 의 socar(서버가 linkprice.com 인지 봄), label - 링크 글(없으면 등산 들머리 글, tidefly 는 포인트 글). 보였으면 true.
     * 제휴 안내는 링크 앞(점검 10차 F1 - 규칙: 안내가 먼저, 전에는 링크 뒤였음). esimLine 도 같게.
     */
    function socarLine(box, url, ua, label) {
        if (!box || !/^https:\/\//.test(url || "") || !/Android|iPhone|iPad|iPod/i.test(ua || "")) return false;
        var a = document.createElement("a"), s = document.createElement("small");
        a.href = url; a.target = "_blank"; a.rel = "noopener sponsored";
        a.textContent = label || "🚗 대중교통이 없는 들머리는 쏘카 ›";
        s.textContent = "[제휴] 쏘카 앱에서 예약하면 routefly 가 수수료를 받습니다. ";   // "(값은 같음)" 은 뺌(2026-11-20 홍TV님 "빼도 됨")
        box.textContent = "";
        box.appendChild(s); box.appendChild(a);
        box.hidden = false;
        return true;
    }
    /**
     * 영어 산 페이지 코스 목록 아래 Airalo 한국 eSIM 한 줄(2026-11-03 홍TV님 - 링크프라이스 제휴, 외국인 등산객).
     * 112 · 119 전화는 데이터 없이도 되므로 "지도 · 날씨 · 따라가기" 데이터라고만 씀. 보였으면 true.
     */
    function esimLine(box, url) {
        if (!box || !/^https:\/\//.test(url || "")) return false;
        var a = document.createElement("a"), s = document.createElement("small");
        a.href = url; a.target = "_blank"; a.rel = "noopener sponsored";
        a.textContent = "📶 Korea eSIM - mobile data for maps, weather and GPS follow ›";
        s.textContent = "[Affiliate] Airalo - routefly earns a commission if you buy (same price). ";
        box.textContent = "";
        box.appendChild(s); box.appendChild(a);
        box.hidden = false;
        return true;
    }
    /**
     * 🎒 추천 상품 상품 하나(2026-11-03 홍TV님 "가민 택틱스 8", 챙길 것 목록은 뺌) - 쿠팡 파트너스 배너(이미지 + 텍스트) 그림을 원래 크기로, 그림 전체가 링크.
     * 그림은 줄이지 않음(2026-11-03 홍TV님 "1로 해줘" - 72px 로 줄이니 글이 안 읽혔음). 배너 안 이름은 한 줄로 잘려 그림 아래에 이름 전체를 글로(같은 날 "대부분 짤리잖아"), 그림 설명(alt)은 비움(점검 16차 K15).
     * f - api/partners 의 featured {name, img, href}(서버가 쿠팡 주소인지 봄). 그림은 화면에 가까워질 때 받음(loading=lazy). 없으면 null.
     */
    /** 순수 함수 - api/partners 의 featured(여러 개, 2026-11-03 홍TV님 "5개쯤 넣어 놓고 랜덤하게")에서 하나를 고름. rnd 는 0 이상 1 미만(없으면 Math.random). 없으면 null. */
    function featuredPick(list, rnd) {
        var l = Array.isArray(list) ? list : list ? [list] : [];
        if (!l.length) return null;
        var r = rnd == null ? Math.random() : rnd;
        return l[Math.min(l.length - 1, Math.floor(r * l.length))];
    }
    function featuredCard(f) {
        if (!f || !/^https:\/\//.test(f.href || "") || !/^https:\/\//.test(f.img || "") || !f.name) return null;
        var a = document.createElement("a"), img = document.createElement("img");
        a.href = f.href; a.target = "_blank"; a.rel = "noopener sponsored"; a.className = "rfFeat";
        a.setAttribute("aria-label", f.name + " (새 창)");   // 부르는 곳(산 · 코스 페이지 · 3D 안내)은 모두 한국어 화면만
        a.style.cssText = "display:block;width:fit-content;max-width:100%;margin:4px auto 12px;border-radius:12px;overflow:hidden;line-height:0;text-decoration:none";   // 이름 글 밑줄 없음(2026-11-04 홍TV님)
        img.src = f.img; img.alt = ""; img.loading = "lazy";   // 이름은 아래 글 · 링크 이름에 있어 그림 설명은 비움 - 화면 읽기가 두 번 읽지 않게(점검 16차 K15)
        img.style.cssText = "display:block;max-width:min(100%,240px);height:auto;background:#fff";
        a.appendChild(img);
        // 상품 이름 전체를 그림 아래 글로(2026-11-03 홍TV님 "제품 설명이 그림 안에 있으니 대부분 짤리잖아" - 배너 안 이름은 한 줄로 잘림)
        var cap = document.createElement("span");
        cap.textContent = f.name;
        cap.style.cssText = "display:block;max-width:240px;padding:8px 2px 0;line-height:1.45;font-size:14px;color:inherit;text-align:center;word-break:keep-all;overflow-wrap:anywhere";
        a.appendChild(cap);
        return a;
    }
    function supportLine(box, url, text, pcUrl) {
        if (!box || !/^https:\/\//.test(url || "")) return false;
        var a = document.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = text;
        box.textContent = "";
        box.appendChild(a);
        box.hidden = false;
        mobileOnlyGuard(a, url, box, pcUrl);
        return true;
    }

    /** 순수 함수 - 정상 도장 카드: 제목(⛰️ 산 이름 · 정상 이름)과 그날의 한마디, 공유 글. day 는 "2026-10-17". */
    function summitCard(name, summit, day) {
        var title = "⛰️ " + name + (summit && summit !== name ? " " + summit : "");
        if (LANG === "en") {
            var t = "⛰️ " + enName(name + (summit && summit !== name ? " " + summit : "")), l = fortune(day + "|" + name, "en");
            return { title: t, line: l, share: t + " - made it!\nToday's summit fortune: " + l + "\n(just for fun · routefly)" };
        }
        var line = fortune(day + "|" + name, "ko");
        return { title: title, line: line, share: title + " 도착!\n오늘의 정상 한마디: " + line + "\n(재미로 보는 글 · routefly)" };
    }

    /**
     * 순수 함수 - 지난 기록과 비교(2026-10-16 홍TV님 추가 기능 2번): 기록의 점(track [위도, 경도, 시각, 높이])을 코스에 붙여
     * [코스 거리 m, 출발 뒤 ms] - 앞으로 나아간 점만(되돌아간 · 코스 밖 60m 넘는 점은 뺌). 2점이 안 되면 null.
     */
    function paceProfile(c, track, startMs) {
        var out = [], prevD = null;
        (track || []).forEach(function (p) {
            var s = snap(c, p[0], p[1], prevD);
            if (s.off > 60) return;
            prevD = s.d;
            if (!out.length || s.d > out[out.length - 1][0] + 10) out.push([s.d, p[2] - startMs]);
        });
        return out.length >= 2 ? out : null;
    }

    /** 순수 함수 - 지난번에 코스 거리 d 에 닿은 때(출발 뒤 ms, 사이는 고르게). 그 기록이 닿지 않은 곳이면 null. */
    function paceAt(prof, d) {
        if (!prof || d < prof[0][0] || d > prof[prof.length - 1][0]) return null;
        for (var i = 1; i < prof.length; i++) {
            if (d <= prof[i][0]) {
                var a = prof[i - 1], b = prof[i], f = (d - a[0]) / (b[0] - a[0]);
                return Math.round(a[1] + (b[1] - a[1]) * f);
            }
        }
        return prof[prof.length - 1][1];
    }

    /** 순수 함수 - 지난번 같은 시각(출발 뒤 ms)에 있던 코스 거리 - 지도 위 "지난번의 나". 기록 끝을 지나면 끝 자리. */
    function paceDistAt(prof, ms) {
        if (!prof) return null;
        if (ms <= prof[0][1]) return prof[0][0];
        for (var i = 1; i < prof.length; i++) {
            if (ms <= prof[i][1]) {
                var a = prof[i - 1], b = prof[i], f = b[1] > a[1] ? (ms - a[1]) / (b[1] - a[1]) : 1;
                return a[0] + (b[0] - a[0]) * f;
            }
        }
        return prof[prof.length - 1][0];
    }

    /** 순수 함수 - 차이(ms, 지금 - 지난번: 음수면 빠름) → "지난번보다 3분 빠름" · "지난번과 비슷". 1분 안쪽이면 비슷. */
    function paceText(diffMs) {
        if (diffMs == null || !isFinite(diffMs)) return "";
        var m = Math.round(Math.abs(diffMs) / 60000);
        if (LANG === "en") return Math.abs(diffMs) < 60000 ? "same pace as last time" : hm(m * 60000) + (diffMs < 0 ? " faster" : " slower") + " than last time";
        if (Math.abs(diffMs) < 60000) return "지난번과 비슷";
        var t = m >= 60 ? Math.floor(m / 60) + "시간" + (m % 60 ? " " + (m % 60) + "분" : "") : m + "분";
        return "지난번보다 " + t + (diffMs < 0 ? " 빠름" : " 늦음");
    }

    /**
     * 순수 함수 - 움직임 없음 알림(2026-10-16 홍TV님 - 혼자 산행 안전). anchor 는 멈추기 시작한 자리 {lat, lon, t}, fix 는 마지막 위치(없으면 null).
     * moveM(+ GPS 오차, 60m 까지)보다 멀리 움직이면 그 자리 · 시각으로 다시 잼. waitMs 동안 그 안에 있으면 due.
     */
    function stillCheck(anchor, fix, nowMs, moveM, waitMs) {
        if (fix && (!anchor || distM(anchor.lat, anchor.lon, fix.lat, fix.lon) > moveM + Math.min(fix.acc || 0, 60)))
            anchor = { lat: fix.lat, lon: fix.lon, t: fix.t != null ? Math.min(fix.t, nowMs) : nowMs };
        return { anchor: anchor, due: !!anchor && nowMs - anchor.t >= waitMs };
    }

    function stampRadius(acc, max) {
        if (acc == null || !isFinite(+acc)) return max;
        return Math.max(40, Math.min(max, Math.round(+acc) + 20));
    }

    /** 산 정상 도장 열쇠 - 자료의 id(같은 이름 산이 여럿 - 백운산 등), 없으면 이름. */
    function peakKey(p) { return String((p && (p.id || p.name)) || "").replace(/\s+/g, ""); }

    /**
     * 순수 함수 - 지금 자리에서 radiusM(기본 150m) 안의, 아직 도장이 없는 정상들. peaks: data/mountains100.json 의 peaks, have: {peakKey: …}.
     * 코스와 상관없이 실제 GPS 로 그 정상에 가면 찍힘 - 핸드폰 안에서만 견줌(위치를 서버로 보내지 않음). 2026-10-11 홍TV님 100대 명산.
     */
    function peaksDue(peaks, lat, lon, have, radiusM) {
        var r = radiusM || 150;
        return (peaks || []).filter(function (p) {
            return p && isFinite(+p.lat) && isFinite(+p.lon) && !(have && have[peakKey(p)]) && peakGapM(p, lat, lon) <= r;
        });
    }

    /**
     * 순수 함수 - (lat, lon) 에서 그 산 정상까지 거리(m). 정상 둘(alt - 가야산은 산림청 자료의 칠불봉과 정상석이 있는 상왕봉이 약 240m 떨어짐,
     * 2026-10-14 홍TV님 도장 · 완주 검토: 해인사 → 상왕봉 코스는 칠불봉 150m 밖이라 도장이 안 찍혔음)이면 가까운 쪽.
     */
    function peakGapM(p, lat, lon) {
        return [p].concat(p.alt || []).reduce(function (m, q) {
            return isFinite(+q.lat) && isFinite(+q.lon) ? Math.min(m, distM(lat, lon, +q.lat, +q.lon)) : m;
        }, Infinity);
    }

    /**
     * 순수 함수 - 정상(peak.lat/lon)까지 가는 코스: 끝(없으면 시작)이 nearM(기본 2km - 2026-10-12 PC: 강천산 · 선운산 등 코스 끝이 정상에서 1~1.8km) 안인 것, 가까운 차례.
     * 이름 검색(같은 이름 산이 여럿 - 백운산)에서 그 산 코스만 고릅니다. 2026-10-12 홍TV님 "100대 명산은 따라가기 버튼이 없어?"
     */
    /**
     * 순수 함수 - 비법정탐방로(출입 금지 구간)인가. 국립공원공단 자료의 "비매칭코스"(2026-10-13 홍TV님: 북한산 상장능선 · 염초봉 · 파랑새능선 ·
     * 만경대 · 보현봉 · 향로봉 일부 · 도선사 무당골 같은 비법정탐방로). 목록 · 탐방 안내도 · 대표 산 코스에서 뺌.
     */
    function isClosedTrail(name) { return /비매칭|비법정/.test(String(name || "")); }

    /**
     * 순수 함수 - 지금은 없는 공단 탐방로(park-notes hide - 코스 ID 그대로나 앞부분). 목록 · 탐방 안내도에서만 빼고 DB 는 그대로.
     * 2026-10-14 홍TV님: 가야산3코스(knps-7014)는 공단 누리집 목록에 없음(2017 자료에만 있음).
     */
    function isHiddenCourse(notes, id) {
        var s = String(id || "");
        return Object.keys(notes || {}).some(function (park) {
            return ((notes[park] && notes[park].hide) || []).some(function (k) { return s === k || s.indexOf(k + "-") === 0; });
        });
    }

    function peakCourses(courses, peak, nearM) {
        var r = nearM || 2000, out = [];
        (courses || []).filter(function (c) { return !isClosedTrail(c.name); }).forEach(function (c) {
            var d = Math.min(c.end_lat != null ? peakGapM(peak, +c.end_lat, +c.end_lon) : Infinity,
                             c.start_lat != null ? peakGapM(peak, +c.start_lat, +c.start_lon) : Infinity);
            if (d <= r) out.push({ c: c, d: d });
        });
        return out.sort(function (a, b) { return a.d - b.d; }).map(function (x) { return x.c; });
    }

    /**
     * 순수 함수 - 인증센터마다 따라갈 구간 코스(centers 와 같은 길이, 못 찾으면 null).
     * marks: /api/group 의 centers - 구간마다 지나는 인증센터 이름표 {course_id, name, dist_m(구간 시작에서)}. aka: 센터의 다른 이름(series.json).
     * 그 센터에서 출발하거나 구간 안에 있는 구간(도착 500m 앞까지) 중 가장 앞(dist_m 작은) 것, 없으면 도착하는 구간(노선 마지막 센터).
     * 이름표가 없으면(예전 서버) 구간 이름 "… · A인증센터 → B인증센터" 의 출발 · 도착으로. 공식 이름이 길어("통일전망대(민통선내)") 이름 안에 든 것으로 봄.
     * 2026-10-12 홍TV님 "인증센터마다 따라가기" - PC: 이름만으로는 구간 안 센터가 다음 구간에 붙었음(낙단보 → 9구간).
     */
    function centerCourses(courses, centers, marks, aka) {
        var byId = {};
        (courses || []).forEach(function (c) { byId[c.course_id] = c; });
        function key(n) { return String(n || "").replace(/\s+/g, ""); }
        function ends(c) {
            var tail = key(String((c && c.name) || "").split(" · ").slice(1).join(" · "));
            var parts = tail ? tail.split("→") : [];
            return parts.length >= 2 ? [parts[0], parts[parts.length - 1]] : null;
        }
        return (centers || []).map(function (n) {
            var ks = [n].concat((aka && aka[n]) || []).map(stampKey).filter(Boolean);
            if (!ks.length) return null;
            var has = function (t) { return ks.some(function (k) { return t.indexOf(k) >= 0; }); };
            var best = null, bestD = Infinity, last = null;
            (marks || []).forEach(function (m) {
                var c = byId[m.course_id];
                if (!c || !has(key(m.name))) return;
                var d = +m.dist_m || 0, len = +c.distance_m || 0;
                if (len && d > len - 500) { last = last || c; return; }   // 도착 - 다음 구간에서 출발하면 그쪽
                if (d < bestD) { bestD = d; best = c; }
            });
            if (best || last) return best || last;
            var hit = null;
            (courses || []).some(function (c) { var e = ends(c); return e && has(e[0]) && (hit = c); });
            if (!hit) (courses || []).some(function (c) { var e = ends(c); return e && has(e[1]) && (hit = c); });
            return hit;
        });
    }

    /**
     * 순수 함수 - 검색어가 국립공원 대피소 이름(data/knps-shelters.json, 띄어쓰기 무시)이면 그 대피소 {name, park, reserve ...}, 아니면 null.
     * 따라가기 검색 맨 위 "🏠 예약" 카드(2026-11-19 홍TV님 "2번으로 해줘") - 서버 산 · 코스 페이지의 Shelters 와 같은 자료.
     */
    function shelterOf(d, q) {
        var k = String(q || "").replace(/\s+/g, "");
        if (!k || !d || !d.shelters) return null;
        for (var i = 0; i < d.shelters.length; i++) if (d.shelters[i].name.replace(/\s+/g, "") === k) return d.shelters[i];
        return null;
    }

    /**
     * 순수 함수 - 코스 목록에 든 공원 · 산의 탐방 안내도(코스 목록 맨 위 카드). [{name, label, from(그 산 첫 코스 ID), n(코스 수)}].
     * 같은 이름 다른 산(광양 · 정선 · 포천 백운산)은 출발점 거리(20km)로 갈라 따로, 이름은 코스 무리 글("광양 백운산")이 있으면 그것.
     * q(검색어)가 이름에 든 산이 있으면 그 산들만. 코스가 많은 산 먼저, 같으면 목록에 먼저 나온 산.
     * 2026-10-12 홍TV님: 산에 가면 먼저 보는 것이 탐방 안내도 - 첫 화면에서 바로.
     */
    function guideMaps(rows, max, q) {
        var order = [];
        // 공단 코스(knps-)를 먼저 묶어 국립공원 카드의 출발점을 다 모은 뒤 다른 자료 코스를 견줌(2026-11-01 홍TV님 북한산 안내도 둘 -
        // 맨 앞의 이은 코스(출발점 좌표 없음)가 국립공원 카드를 점 없이 만들어, 바로 뒤 산림청 코스가 20km 비교를 못 하고 따로 "북한산(…)" 카드가 됐음)
        var list = (rows || []).filter(function (r) { return /^knps-/.test(String(r.course_id || "")); })
            .concat((rows || []).filter(function (r) { return !/^knps-/.test(String(r.course_id || "")); }));
        list.forEach(function (r) {
            // 국립공원 묶음은 공단 코스(knps-)만 이름으로 - 다른 자료의 "가야산 1코스"(광양)가 국립공원 가야산 카드에 섞여 카드 이름이 "광양 가야산"
            // 이 됐음(2026-10-14 PC). 다른 자료 코스는 아래 거리(20km) 규칙으로 같은 산인지 봄
            var park = /^knps-/.test(String(r.course_id || "")) ? parkOf(r.name) : null, n = park || parkOf(r.name) || mountainOf(r.name, r.course_id);
            if (!n) return;
            // 백두대간 · 정맥 무리("백두대간건의령고적대")는 산이 아님 - 노선 안내도(routeGuides)로(2026-10-12 PC)
            // 다만 "금남정맥안골산" 처럼 뒤에 산 이름이 붙으면 그 산(안골산 - 2026-10-12 PC)
            var tail = !park && /(?:대간|정맥)([가-힣]{1,12}(?:산|봉|악|오름))$/.exec(n), own = false;
            if (tail) { n = tail[1]; own = true; }
            else if (!park && /대간|정맥/.test(nameParts(r.name).group || String(r.name || ""))) return;
            var lat = +r.start_lat, lon = +r.start_lon, has = r.start_lat != null && isFinite(lat) && isFinite(lon);
            // 국립공원 코스는 이름으로 한 장. 그 밖은 같은 이름이고 그 묶음 어느 코스 출발점과 20km 안이면 같은 산
            // (산림청 지리산 코스 → 지리산 국립공원), 멀면 다른 산(광양 · 정선 백운산, 통영 지리산)
            // 이름이 같거나 한쪽이 다른 쪽으로 끝나면(사량도지리산 · 지리산 - 통영 사량도) 같은 이름으로 봄
            var same = function (o) { return o.name === n || (o.name.length > n.length ? o.name.slice(-n.length) === n : n.slice(-o.name.length) === o.name); };
            var g = order.filter(function (o) {
                if (!same(o)) return false;
                if (park && o.park) return true;
                return has ? o.pts.some(function (q) { return distM(lat, lon, q[0], q[1]) < 20000; }) : !o.pts.length;
            })[0];
            if (!g) {
                var grp = nameParts(r.name).group || "";
                g = { name: n, label: !own && grp.indexOf(n) > 0 && grp.length <= n.length + 6 ? grp : n, from: r.course_id, n: 0, park: !!park, pts: [] };
                order.push(g);
            }
            if (park && !g.park) { g.park = true; g.label = n; g.from = r.course_id; }   // 국립공원 코스가 있으면 그 이름 · 그 코스로
            else if (g.label === g.name && !own) {   // 지역이 붙은 무리 이름("포천 백운산")이 뒤에 나오면 그것으로
                var grp2 = nameParts(r.name).group || "";
                if (grp2.indexOf(n) > 0 && grp2.length <= n.length + 6) g.label = grp2;
            }
            if (!g.start) g.start = firstPlace(r.name);
            if (has) g.pts.push([lat, lon]);
            g.n++;
        });
        var key = String(q || "").replace(/\s+/g, "");
        var hit = key ? order.filter(function (g) { return g.label.replace(/\s+/g, "").indexOf(key) >= 0; }) : [];
        var ranked = (hit.length ? hit : order).map(function (g, i) { return { g: g, i: i }; })
            .sort(function (a, b) { return b.g.n - a.g.n || a.i - b.i; }).map(function (x) { return x.g; });
        // 국립공원 카드는 코스 수와 상관없이 맨 앞, 장 수(max)에도 세지 않음(2026-10-14 PC: "가야산" 에서 서산 40 · 나주 18 · 광양 13 에 밀려
        // 국립공원 카드가 빠졌고, 앞에 두니 광양이 빠졌음 - 같은 이름 산이 셋이면 셋 다)
        var out = ranked.filter(function (g) { return g.park; }).concat(ranked.filter(function (g) { return !g.park; }).slice(0, max || 3));
        // 그래도 같은 이름표가 둘 이상이면(지역 없는 백운산 둘) 첫 코스 들머리로 가름: "백운산(오두재)"
        var dup = out.map(function (g) { return out.filter(function (o) { return o.label === g.label; }).length > 1; });
        out.forEach(function (g, i) { if (dup[i] && g.start) g.label += "(" + g.start + ")"; });
        return out.map(function (g) { return { name: g.name, label: g.label, from: g.from, n: g.n }; });
    }

    /**
     * 순수 함수 - 코스 목록에 든 노선(국토종주 자전거길 osmb- · 국가숲길 kmf- · 코리아둘레길 drnb-)의 노선 안내도(route.html) 카드.
     * [{prefix 또는 trail, name, kind, n}],
     * 코스가 많은 노선 먼저. 이름은 "국토종주 섬진강 자전거길 1구간 · …" → 섬진강 자전거길, "지리산둘레길 주천-운봉" → 지리산둘레길.
     * 2026-10-12 홍TV님: 국토종주 자전거길 지도(나무위키 노선도)처럼 노선 전체를 한 장으로.
     */
    function routeGuides(rows, max, series, q) {
        var by = {}, order = [];
        // 다른 자료의 같은 노선(산림청 "금호남정맥 · …" = OSM 금남호남정맥) - series.json 의 이름 · aka 와 무리 이름이 같으면 그 노선(2026-10-12 PC)
        var named = {};
        (series || []).forEach(function (s) {
            if (!s.prefix) return;
            [s.name].concat(s.aka || []).forEach(function (n) { named[String(n).replace(/\s+/g, "")] = s; });
        });
        (rows || []).forEach(function (r) {
            var id = String(r.course_id || ""), m = /^((osmb|kmf|osmh)-[0-9]+-)/.exec(id);
            var alias = !m && named[String(nameParts(r.name).group || "").replace(/\s+/g, "")];
            if (alias) {
                var ak = /^((osmb|kmf|osmh)-[0-9]+-)/.exec(alias.prefix);
                if (!ak) return;
                if (!by[ak[1]]) { by[ak[1]] = { prefix: ak[1], name: alias.name, kind: ak[2] === "osmb" ? "bike" : ak[2] === "osmh" ? "ridge" : "walk", n: 0 }; order.push(by[ak[1]]); }
                by[ak[1]].n++;
                return;
            }
            // 코리아둘레길(두루누비 drnb-) - 코스 ID 에 노선 묶음이 없어 이름("해파랑길 1코스 · …")으로 묶음, trail 로 찾음
            if (!m && /^drnb-/.test(id)) {
                var tn = (nameParts(r.name).group || String(r.name || "")).replace(/\s*\d+(?:-\d+)?\s*(?:코스|\().*$/, "").trim();   // "64-3(지선3코스)" 도 번호에서 뗌(2026-11-03 코스 점검 - "서해랑길 64-3(지선" 카드가 따로 생겼음)
                if (!tn || tn === String(r.name || "").trim()) return;
                var tk = "trail:" + tn.replace(/\s+/g, "");
                if (!by[tk]) { by[tk] = { trail: tn, name: tn, kind: "walk", n: 0 }; order.push(by[tk]); }
                by[tk].n++;
                return;
            }
            if (!m) return;
            if (!by[m[1]]) {
                var g = nameParts(r.name).group, nm = g ? g : String(r.name || "").split(/\s+/)[0];
                nm = nm.replace(/^국토종주\s*/, "").replace(/\s*[0-9]+구간$/, "").trim();
                // ⛰ 는 백두대간 · 정맥만(OSM 등산 · 걷기 노선에는 둘레길 한 구간도 있음 - "지리산둘레길 (가탄-송정)")
                by[m[1]] = { prefix: m[1], name: nm, kind: m[2] === "osmb" ? "bike" : m[2] === "osmh" && /대간|정맥/.test(nm) ? "ridge" : "walk", n: 0 };
                order.push(by[m[1]]);
            }
            by[m[1]].n++;
        });
        // 다른 자료의 같은 길 한 구간(OSM "지리산둘레길 (가탄-송정)" ⊂ 국가숲길 지리산둘레길)은 그 길 카드에 맡김 - 2026-10-12 홍TV님
        var key = function (s) { return String(s || "").replace(/\s+/g, ""); };
        order = order.filter(function (g) {
            return !order.some(function (h) { return h !== g && key(h.name) !== key(g.name) && key(g.name).indexOf(key(h.name) + "(") === 0; });   // "백두대간트레일" 은 다른 길
        });
        // 검색어와 이름이 같은 노선을 맨 앞에(2026-10-12 PC: "호남정맥" 에 금남호남정맥(33) 이 호남정맥(32) 보다 위)
        var qk = key(q), same = function (g) { return qk && key(g.name) === qk ? 1 : 0; };
        return order.map(function (g, i) { return { g: g, i: i }; }).sort(function (a, b) { return same(b.g) - same(a.g) || b.g.n - a.g.n || a.i - b.i; })
            .slice(0, max || 3).map(function (x) { return x.g; });
    }

    /** 순수 함수 - 코스 이름의 들머리("백운산 · 오두재 → 백운산" → 오두재). 없으면 null. */
    function firstPlace(name) {
        var r = nameParts(name).route.split(" → ")[0].trim();
        return r && r !== nameParts(name).route ? r : null;
    }

    /**
     * 안내도(탐방 안내도 park.html · 노선 안내도 route.html) 바탕 지도 - V-World 지도(위성은 숨겨 둠) + 지형 음영, 키가 없으면 음영만.
     * c: {demUrl, vworldKey} (/api/map-config).
     */
    function baseStyle(c) {
        // V-World 지도 위 옅은 음영만이라 지형은 z12 까지(더 가까이는 늘려 씀 - 2026-11-02 홍TV님 점검: z15 까지 받던 타일). 키가 없어 음영이 바탕 전부면 z15
        var dem = { type: "raster-dem", tiles: [c.demUrl], encoding: "terrarium", tileSize: 256, maxzoom: c.vworldKey ? 12 : 15, attribution: tr("지형: ", "Terrain: ") + "Terrain Tiles (AWS Open Data)" };
        var sources = { hillshade: dem }, layers = [{ id: "bg", type: "background", paint: { "background-color": c.vworldKey ? "#1b2430" : "#dcd6c6" } }];
        if (c.vworldKey) {
            var key = encodeURIComponent(c.vworldKey);
            sources.sat = { type: "raster", tileSize: 256, minzoom: 6, maxzoom: 19, attribution: tr("위성사진: 국토교통부 V-World", "Satellite: V-World (Korea MOLIT)"),
                tiles: ["https://api.vworld.kr/req/wmts/1.0.0/" + key + "/Satellite/{z}/{y}/{x}.jpeg"] };
            sources.base = { type: "raster", tileSize: 256, minzoom: 6, maxzoom: 19, attribution: tr("지도: 국토교통부 V-World", "Map: V-World (Korea MOLIT)"),
                tiles: ["https://api.vworld.kr/req/wmts/1.0.0/" + key + "/Base/{z}/{y}/{x}.png"] };
            layers.push({ id: "sat", type: "raster", source: "sat", layout: { visibility: "none" } });
            layers.push({ id: "base", type: "raster", source: "base" });
            layers.push({ id: "hillshade", type: "hillshade", source: "hillshade", minzoom: 9, paint: { "hillshade-exaggeration": 0.3 } });
        } else {
            layers.push({ id: "hillshade", type: "hillshade", source: "hillshade",
                paint: { "hillshade-exaggeration": 0.65, "hillshade-shadow-color": "#3d4a3a", "hillshade-highlight-color": "#fbf7ea" } });
        }
        return { version: 8, sources: sources, layers: layers };
    }

    /** 구간 끊는 곳 둘이 이만큼(m, minGapM 보다 크지 않게) 안이면 같은 자리 - 선에 더 가까운 이름 하나로(trackSegments). */
    var SAME_CUT_M = 300;
    /** 구간 색(탐방 안내도처럼 구간마다 다른 색 - 바탕의 초록 · 갈색 · 파랑 물과 헷갈리지 않는 진한 색). */
    var SEG_COLORS = ["#e8590c", "#5b45ff", "#d6336c", "#1c7ed6", "#9c36b5", "#f59f00", "#0b7285", "#c92a2a"];

    /**
     * 순수 함수 - 기록 선을 지나간 쉼터 · 정상에서 끊어 구간마다 다른 색으로(2026-11-23 홍TV님 "안내도처럼 코스를 전부 다른 색으로").
     * c = recordCourse, stops = [{lat, lon}](공단 대피소 · 100대 명산 정상), 선에서 maxM 안인 것만 끊는 곳으로, 끊는 곳끼리 minGapM 보다 가까우면 하나로.
     * 돌려줌 GeoJSON 선 목록 - properties: color, seg(차례), from · to(구간 처음 · 끝 이름 - 끊은 곳 이름, 기록 처음 · 끝은 null),
     * d(구간 처음까지 거리), m(거리), ms(걸린 시간 - 시각이 없으면 null), up · down(오르막 · 내리막 m - cumAscent 와 같은 셈, 높이가 없으면 null).
     * 끊을 곳이 없으면 선 하나(첫 색). 2026-11-23 홍TV님 "구간마다 거리 · 시간 · 구간 목록"
     */
    function trackSegments(c, stops, maxM, minGapM) {
        var n = c.lat.length, cuts = [];
        (stops || []).forEach(function (s) {
            // 지날 때마다(원점회귀로 비선대를 오갈 때 두 번 - 2026-11-26 홍TV님 "소공원 ~ 비선대 … 비선대 ~ 소공원")
            passesNear(c, s.lat, s.lon, maxM).forEach(function (q) {
                if (q.d > minGapM && q.d < c.total - minGapM) cuts.push({ d: q.d, off: q.off, name: s.name || null });
            });
        });
        cuts.sort(function (a, b) { return a.d - b.d; });
        var at0 = [0], names = [null], offs = [0], asc = c.asc || cumAscent(c.ele);
        cuts.forEach(function (q) {
            var k = at0.length - 1;
            // 거의 같은 자리(SAME_CUT_M 안)에 둘이면 선에 더 가까운 이름으로(2026-11-26 홍TV님: 무너미고개에서 끊은 곳이 옆 "희운각대피소" 로 나왔음 - "희운각은 안 들렸어")
            if (k > 0 && Math.abs(q.d - c.dist[at0[k]]) < Math.min(SAME_CUT_M, minGapM)) { if (q.off < offs[k]) { names[k] = q.name; offs[k] = q.off; } return; }
            if (q.d - c.dist[at0[k]] < minGapM) return;
            var i = indexAt(c, q.d) + 1;
            if (i > at0[k] && i < n - 1) { at0.push(i); names.push(q.name); offs.push(q.off); }
        });
        at0.push(n - 1); names.push(null);
        var out = [];
        for (var k = 0; k + 1 < at0.length; k++) {
            var a = at0[k], b = at0[k + 1], co = [];
            for (var i = a; i <= b; i++) co.push([c.lon[i], c.lat[i]]);   // 끝점을 다음 구간과 함께 써서 이어짐
            if (co.length < 2) continue;
            var up = asc[b] != null && asc[a] != null ? Math.round(asc[b] - asc[a]) : null;
            var net = c.ele[a] != null && c.ele[b] != null ? c.ele[b] - c.ele[a] : null;
            out.push({ type: "Feature", geometry: { type: "LineString", coordinates: co }, properties: {
                color: SEG_COLORS[k % SEG_COLORS.length], seg: k, from: names[k], to: names[k + 1], d: Math.round(c.dist[a]), m: Math.round(c.dist[b] - c.dist[a]),
                ms: c.time && c.time[a] != null && c.time[b] != null && c.time[b] >= c.time[a] ? c.time[b] - c.time[a] : null,
                up: up, down: up != null && net != null ? Math.max(0, Math.round(up - net)) : null } });
        }
        return { type: "FeatureCollection", features: out };
    }

    /**
     * 순수 함수 - 공단 탐방로(/api/park trails - name "설악산 · 비선대 → 마등령", coords [[경도, 위도], …])의 처음 · 끝 → [{name, lat, lon}](구간 끊는 곳 - 갈림길, 2026-11-26 홍TV님).
     * 이름에 " → " 가 없는 탐방로는 뺌(어느 끝이 어디인지 모름). 같은 이름 · 같은 자리(50m 안)는 하나.
     * places(/api/park places - 탐방로 위 지점 이름 · 자리)가 끝에서 PLACE_END_M 안이면 그 이름으로 - 공단 탐방로 "소공원 → 희운각대피소" 는 끝이 실제로는
     * 무너미고개 갈림길(희운각대피소는 약 190m 남쪽)이라 "희운각대피소" 로 끊겼음(2026-11-26 홍TV님 "희운각은 안 들렸어", PC 가 운영 응답으로 확인).
     */
    var PLACE_END_M = 50;
    function trailEnds(trails, places) {
        var out = [], pl = (places || []).filter(function (p) { return p && p.name && isFinite(+p.lat) && isFinite(+p.lon); });
        function placeName(lat, lon, name) {
            var best = null, bd = PLACE_END_M;
            pl.forEach(function (p) { var d = distM(lat, lon, +p.lat, +p.lon); if (d <= bd) { bd = d; best = p.name; } });
            return best || name;
        }
        (trails || []).forEach(function (t) {
            var co = t && t.coords, nm = String((t && t.name) || "");
            var route = nm.indexOf(" · ") >= 0 ? nm.slice(nm.indexOf(" · ") + 3) : nm, ends = route.split(" → ");
            if (!co || co.length < 2 || ends.length !== 2 || !ends[0].trim() || !ends[1].trim()) return;
            [[ends[0].trim(), co[0]], [ends[1].trim(), co[co.length - 1]]].forEach(function (e) {
                var p = { name: e[0], lat: +e[1][1], lon: +e[1][0] };
                if (!isFinite(p.lat) || !isFinite(p.lon)) return;
                p.name = placeName(p.lat, p.lon, p.name);
                if (out.some(function (q) { return q.name === p.name && distM(q.lat, q.lon, p.lat, p.lon) < 50; })) return;
                out.push(p);
            });
        });
        return out;
    }
    /**
     * 순수 함수 - 선이 (lat, lon) 의 maxM 안을 지나는 때마다 가장 가까운 점 [{d: 출발부터 거리 m, off: 선까지 m}] - 선이 maxM 밖으로 나갔다 다시 오면 또 하나.
     * 한 번(또는 점이 띄엄띄엄해 점으로는 못 찾음)이면 snap 과 같은 자리(선분 위 가장 가까운 곳).
     */
    function passesNear(c, lat, lon, maxM) {
        var kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540, out = [], run = null;
        for (var i = 0; i < c.lat.length; i++) {
            var x = (c.lon[i] - lon) * kx, y = (c.lat[i] - lat) * ky, off = Math.sqrt(x * x + y * y);
            if (off <= maxM) { if (!run || off < run.off) run = { i: i, off: off }; continue; }
            if (run) { out.push(run); run = null; }
        }
        if (run) out.push(run);
        if (out.length < 2) { var q = snap(c, lat, lon); return q && q.off <= maxM ? [{ d: q.d, off: q.off }] : []; }   // 점이 띄엄띄엄해도 선분으로(예전과 같게)
        return out.map(function (r) { return { d: c.dist[r.i], off: r.off }; });
    }

    /**
     * 순수 함수 - 기록 선에서 maxM 안에 있는 곳(stops [{lat, lon, …}])을 기록 위 거리 차례로 [{s: 그곳, d: 출발부터 m}](2026-11-23 홍TV님 "대피소 사진을
     * 사용자가 찍은 사진과 위치로 비교해서 위치 선정" - 사진 카드 사이에 끼울 자리).
     */
    function stopsAlong(c, stops, maxM) {
        var out = [];
        (stops || []).forEach(function (s) {
            if (!s || typeof s.lat !== "number" || typeof s.lon !== "number") return;
            var q = snap(c, s.lat, s.lon);
            if (q && q.off <= maxM) out.push({ s: s, d: Math.round(q.d) });
        });
        return out.sort(function (a, b) { return a.d - b.d; });
    }

    /**
     * 순수 함수 - 기록이 어느 국립공원 안인가(2026-11-23 홍TV님 "지리산 안내도 코스들을 그려줘"): cands [{park, lat, lon}](공단 대피소의 공원 ·
     * 국립공원 이름과 같은 100대 명산 정상) 가운데 기록 선에서 maxM 안에 든 첫 공원 이름(PARKS 에 있는 것만), 없으면 null. 폰 안에서만 셈 - 서버로는 공원 이름만.
     */
    function recordPark(c, cands, maxM) {
        for (var i = 0; i < (cands || []).length; i++) {
            var p = cands[i];
            if (!p || PARKS.indexOf(p.park) < 0 || typeof p.lat !== "number" || typeof p.lon !== "number") continue;
            var q = snap(c, p.lat, p.lon);
            if (q && q.off <= maxM) return p.park;
        }
        return null;
    }

    /** 순수 함수 - 구간 한 줄 글 "4.24 km · 1시간 45분 · ↑520 ↓120 m"(없는 값 · 0 은 뺌). p = trackSegments 의 properties. */
    function segText(p) {
        // 걸린 시간은 "32분" · "4시간 19분"(2026-11-23 홍TV님 "0:32 는 뭐야?" - 시:분이 헷갈림)
        var mins = p.ms != null ? Math.round(p.ms / 60000) : null;
        var t = mins == null ? null : mins < 60 ? mins + tr("분", "m") : Math.floor(mins / 60) + tr("시간", "h") + (mins % 60 ? " " + mins % 60 + tr("분", "m") : "");
        var ud = [p.up ? "↑" + num(p.up) : null, p.down ? "↓" + num(p.down) : null].filter(Boolean).join(" ");   // 0 · 모름은 뺌
        ud = ud ? ud + " m" : null;
        return [km(p.m) + " km", t, ud].filter(Boolean).join(" · ");
    }

    /** 공단 대피소 · 한라산 대피소 · 100대 명산 정상 자료(famousMarks 의 바탕)를 한 번에 받음 - {gj, peaks, elev, shelters}, 하나라도 못 받으면 그 칸은 빈 것. */
    function famousFetch() {
        var j = function (u) { return fetch(u).then(function (r) { return r.ok ? r.json() : null; }, function () { return null; }); };
        // 한라산 대피소(data/halla-shelters.json - 제주도 관리라 공단 자료에 없음, 2026-11-23 홍TV님 "한라산은 별도로")는 지도 표시(gj)에만 - shelters(국립공원 찾기 후보)는 공단 것만
        return Promise.all([j("data/mountains100.json"), j("data/peak-elev.json"), j("data/knps-shelters.json"), j("data/halla-shelters.json")]).then(function (d) {
            var peaks = (d[0] && d[0].peaks) || [], elev = (d[1] && d[1].elev) || {}, shelters = (d[2] && d[2].shelters) || [], halla = (d[3] && d[3].shelters) || [];
            return { gj: famousMarks(peaks, elev, shelters.concat(halla)), peaks: peaks, elev: elev, shelters: shelters };
        });
    }

    /**
     * 순수 함수 - 멀리 봐도 늘 보일 표시(2026-11-22 홍TV님 "대피소는 처음부터 나오게 · 천왕봉 등 유명 봉우리 포함"): 국립공원 대피소(knps-shelters.json, 공단 공공데이터)와
     * 100대 명산 정상(mountains100.json 의 정상 자리 + peak-elev.json 공식 높이 - GPS 높이 height 는 쓰지 않음). 돌려줌 GeoJSON {features: [{properties: {kind: "hut" | "peak", name, label}}]}.
     */
    function famousMarks(peaks, elev, shelters) {
        var f = [];
        (shelters || []).forEach(function (s) {
            if (typeof s.lat === "number" && typeof s.lon === "number" && s.name) f.push({ type: "Feature", properties: { kind: "hut", name: s.name, label: s.name }, geometry: { type: "Point", coordinates: [s.lon, s.lat] } });
        });
        (peaks || []).forEach(function (p) {
            if (typeof p.lat !== "number" || typeof p.lon !== "number") return;
            var nm = p.summit || p.name, h = elev && elev[p.id];
            f.push({ type: "Feature", properties: { kind: "peak", name: nm, label: "▲ " + nm + (typeof h === "number" ? "\n" + h + "m" : "") }, geometry: { type: "Point", coordinates: [p.lon, p.lat] } });
        });
        return { type: "FeatureCollection", features: f };
    }

    /** 순수 함수 - 코스를 끝까지 갔다고 볼까(가장 멀리 간 곳이 코스 길이의 90% 넘음). */
    function isComplete(dMax, total) { return total > 0 && dMax >= total * 0.9; }

    /**
     * 순수 함수 - 묶음 하나의 진행: 자전거길은 인증센터 도장 수/센터 수, 숲길은 끝까지 간 코스 수/코스 수.
     * series: series.json 의 한 줄, stamps: {stampKey: …}, done: {코스ID: …}, peakStamps: {peakKey: …}(100대 명산 정상).
     */
    function seriesProgress(series, stamps, done, peakStamps) {
        if (Array.isArray(series.peaks)) {   // 100대 명산 - 정상 도장(rf-peaks)
            return { got: series.peaks.filter(function (p) { return peakStamps && peakStamps[peakKey(p)]; }).length, of: series.peaks.length };
        }
        if (series.centers) {
            var got = series.centers.filter(function (n) { return stampOf(stamps, n, series.aka && series.aka[n]); }).length;
            return { got: got, of: series.centers.length };
        }
        // 이름으로 찾는 길(코리아둘레길 - 두루누비 코스 번호에 길 번호가 없음)은 받아 온 코스 ID 목록(ids)으로 셈
        if (series.ids) {
            return { got: series.ids.filter(function (id) { return done && done[id]; }).length, of: series.ids.length };
        }
        var n = 0;
        Object.keys(done || {}).forEach(function (id) { if (id.indexOf(series.prefix) === 0) n++; });
        return { got: n, of: series.courses || 0 };
    }

    /**
     * 순수 함수 - 이름 검색 결과에서 그 길 코스만(이름이 길 이름으로 시작 - "해파랑길 1코스 · …"), "n코스" 번호 순.
     * 길 이름의 띄어쓰기는 무시("DMZ 평화의 길" · "DMZ평화의길"). 2026-10-11 코리아둘레길 완주.
     */
    /**
     * 순수 함수 - 코스 · 구간 번호("해파랑길 19-1코스 · …" → "19-1", "백두대간 46구간" → "46"). 없으면 null.
     * 이름 앞(" · " 앞)의 첫 번호 - 2026-10-12 PC: "서해랑길 64-3(지선3코스)" 가 괄호 안 3 으로 읽혀 3코스와 겹쳤음.
     */
    function courseNo(name) {
        var head = String(name || "").split(" · ")[0];
        if (!/코스|구간/.test(head)) return null;
        var m = /(\d+(?:-\d+)?)/.exec(head);
        return m ? m[1] : null;
    }

    function trailCourses(courses, name) {
        var key = String(name || "").replace(/\s+/g, "");
        // 원래 이름으로 봄(nameText 는 "[해파랑길] 1코스 · …" 로 바꿔 앞이 길 이름이 아님)
        // "19-1코스(우회로)" 는 19 와 20 사이(예전에는 뒤의 1 만 읽어 1코스 앞에 왔음 - 2026-10-12 PC)
        function no(c) { var n = courseNo(c.name); if (!n) return 1e9; var p = n.split("-"); return +p[0] + (p[1] ? +p[1] / 100 : 0); }
        return (courses || []).filter(function (c) { return String(c.name || "").replace(/\s+/g, "").indexOf(key) === 0; })
            .sort(function (a, b) { return no(a) - no(b) || (a.name < b.name ? -1 : 1); });
    }

    /**
     * 순수 함수 - 코스를 걷는 차례로: 이름 끝 "가-나"(지리산둘레길 "주천-운봉")를 from 부터 끝 → 다음 코스 처음으로 잇습니다.
     * 갈림(오미 → 방광 · 난동)에서는 그다음이 이어지는 쪽을 먼저. 잇지 못한 코스는 원래 순서로 뒤에.
     * 2026-10-11 PC: 지리산둘레길 21개가 가나다 순(가탄-송정 …)이었음 - 이름에 구간 번호가 없어서.
     */
    function chainOrder(courses, from) {
        var ends = function (c) { var m = /([가-힣]+)-([가-힣]+)\s*$/.exec((c && c.name) || ""); return m ? [m[1], m[2]] : null; };
        var left = courses.slice(), out = [], at = from;
        while (at) {
            var cands = left.filter(function (c) { var e = ends(c); return e && e[0] === at; });
            if (!cands.length) break;
            var next = cands.filter(function (c) {
                var to = ends(c)[1];
                return left.some(function (o) { var e = ends(o); return o !== c && e && e[0] === to; });
            })[0] || cands[0];
            out.push(next);
            left.splice(left.indexOf(next), 1);
            at = ends(next)[1];
        }
        return out.concat(left);
    }

    /**
     * 순수 함수 - 구간 코스를 땅 위 차례로: 앞 구간 끝(end_lat/lon)과 가장 가까운(nearM 안) 시작을 다음으로 잇습니다.
     * 맨 앞은 다른 구간 끝이 nearM 안에 없는 시작. 한 바퀴(맨 앞이 없음) · 잇지 못한 구간은 원래 순서로 뒤에.
     * 2026-10-11 PC: 동해안(강원) 5구간(고포 → 오분동)은 실제로 1구간 앞인데 맨 뒤에 보였음 - 끊긴 묶음이라 번호가 뒤.
     */
    function geoOrder(courses, nearM) {
        nearM = nearM || 10000;
        var ok = function (c) { return c && c.start_lat != null && c.end_lat != null; };
        var gap = function (a, b) { return distM(a.end_lat, a.end_lon, b.start_lat, b.start_lon); };
        var left = courses.slice(), out = [];
        var head = left.filter(function (c) {
            return ok(c) && !left.some(function (o) { return o !== c && ok(o) && gap(o, c) <= nearM; });
        })[0];
        for (var cur = head; cur; ) {
            out.push(cur);
            left.splice(left.indexOf(cur), 1);
            var best = null, bestD = nearM;
            left.forEach(function (o) { if (ok(o) && gap(cur, o) <= bestD) { bestD = gap(cur, o); best = o; } });
            cur = best;
        }
        return out.concat(left);
    }

    /** 국립공원 위험지역 · 조망점 종류 → 지도 아이콘. */
    var SPOT_ICONS = { danger: "⚠️", aid: "⛑️", heli: "🚁", ranger: "🏠", view: "🔭" };
    function spotIcon(kind) { return SPOT_ICONS[kind] || "•"; }

    /** 순수 함수 - 방위(도) → 8 방위 말(255 → 서남서가 아니라 "서"). 모르면 "". */
    function azWord(az) {
        if (az == null || isNaN(+az)) return "";
        if (LANG === "en") return ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"][Math.round(((+az % 360) + 360) % 360 / 45) % 8];
        return ["북", "북동", "동", "남동", "남", "남서", "서", "북서"][Math.round(((+az % 360) + 360) % 360 / 45) % 8];
    }

    /** 순수 함수 - 이름표 글: 위험 "낙석주의", 이름과 종류가 다르면 "미끄럼주의(추락주의)", 조망점 "제석봉 조망점 · 서쪽 0.7km". */
    function spotText(s) {
        if (!s) return "";
        if (LANG === "en") {
            if (s.kind === "danger") return enName(s.info && s.info !== "기타" && s.name.indexOf(s.info) < 0 ? s.name + "(" + s.info + ")" : s.name);
            if (s.kind === "view" && s.view_az != null) return enName(s.name) + " · to the " + azWord(s.view_az) + (s.view_m ? " " + km(+s.view_m) + " km" : "");
            return enName(s.name);
        }
        if (s.kind === "danger") return s.info && s.info !== "기타" && s.name.indexOf(s.info) < 0 ? s.name + "(" + s.info + ")" : s.name;
        if (s.kind === "view" && s.view_az != null) return s.name + " · " + azWord(s.view_az) + "쪽" + (s.view_m ? " " + km(+s.view_m) + "km" : "");
        return s.name;
    }

    /**
     * 순수 함수 - 아직 알리지 않은 위험지역 가운데 d 에서 앞 aheadM 안까지 온 것(이미 지난 것 포함, 걷기 시작한 fromD 앞은 뺌) 중 가장 앞의 것.
     * 없으면 null. done 은 알린 것(spotKey → true). 지난 것도 돌려주는 까닭: 시험 걷기처럼 빨리 가면 한 번 그릴 사이에 120m 를 넘어감
     * (2026-10-10 PC: 북한산 보문대피소 코스 위험 4곳 중 알림 2) - 부르는 쪽이 한참 지난 것은 말없이 넘깁니다.
     * 2026-10-10 홍TV님: 국립공원 위험지역(낙석주의 · 추락주의 …) 앞에서 알림.
     */
    function dangerAhead(c, d, aheadM, done, fromD) {
        return firstUndone(c, "danger", done, (fromD || 0) - 20, d + aheadM);
    }

    /** 순수 함수 - 아직 알리지 않은 조망점 가운데 d 앞뒤 40m 까지 온 것(지난 것 포함, fromD 앞은 뺌) 중 가장 앞의 것. 없으면 null. */
    function viewAt(c, d, done, fromD) {
        return firstUndone(c, "view", done, (fromD || 0) - 40, d + 40);
    }

    function firstUndone(c, kind, done, lo, hi) {
        var best = null;
        ((c && c.spots) || []).forEach(function (s) {
            if (s.dist_m == null) return;   // 이 길 위 자리를 모름(자른 코스 밖 - shiftSpots)
            var at = +s.dist_m;
            if (s.kind === kind && at >= lo && at <= hi && !done[spotKey(s)] && (!best || at < +best.dist_m)) best = s;
        });
        return best;
    }

    function spotKey(s) { return s.kind + "|" + s.lat + "|" + s.lon; }

    /**
     * 순수 함수 - 위험지역 · 조망점의 길 위 거리(dist_m)를 거꾸로 · 자른 · 이은 코스에 맞게 옮긴 새 배열(2026-11-16 점검 11차 A1).
     * 예전에는 원래 코스 거리 그대로라 왕복 하산길 · &rev=1 · 이은 ★ 대표 코스에서 낙석주의가 그 자리 234m 지나 울렸음(knps-150195 거꾸로).
     * f(거리) → 새 거리, 범위 [lo, hi] 밖이면 dist_m 을 null(알림에 안 씀, 자리 아이콘은 그대로).
     */
    function shiftSpots(spots, f, lo, hi) {
        return (spots || []).map(function (s) {
            var q = {};
            for (var k in s) if (Object.prototype.hasOwnProperty.call(s, k)) q[k] = s[k];
            if (s.dist_m == null) return q;
            var d = f(+s.dist_m);
            q.dist_m = d >= lo - 1 && d <= hi + 1 ? d : null;
            return q;
        });
    }

    /** 순수 함수 - 미리보기 정보 줄에 붙일 말: "⚠️ 위험 2곳 · 🔭 조망점 1곳". 없으면 "". */
    function spotSummary(spots) {
        var n = { danger: 0, view: 0 };
        (spots || []).forEach(function (s) { if (n[s.kind] != null) n[s.kind]++; });
        return [n.danger ? "⚠️ 위험 " + n.danger + "곳" : "", n.view ? "🔭 조망점 " + n.view + "곳" : ""].filter(Boolean).join(" · ");
    }

    /** 순수 함수 - (lat, lon) 에서 가장 가까운 kind(aid · heli · ranger) {spot, m}. 2km 넘으면 null. SOS 에 씁니다. */
    function nearSpot(c, kind, lat, lon) {
        var best = null;
        ((c && c.spots) || []).forEach(function (s) {
            if (s.kind !== kind) return;
            var m = distM(lat, lon, +s.lat, +s.lon);
            if (m <= 2000 && (!best || m < best.m)) best = { spot: s, m: m };
        });
        return best;
    }

    /** 들머리 · 날머리로 볼 이름(탐방지원센터 · 안내소 · 매표소 · 주차장 · 정류장 · 마을 · 입구 …). */
    var EXIT_NAME = /(탐방지원센터|탐방안내소|안내소|분소|매표소|공원지킴터|주차장|정류장|정류소|터미널|마을|입구|들머리|날머리)$/;

    /**
     * 순수 함수 - 가장 가까운 하산 지점 {name(모르면 null), kind("start" · "end" · "head" · "far"), m, line, back, lat, lon}. 없으면 null.
     * 2026-11-01 홍TV님 - 일몰 알림 · SOS 에 "가장 가까운 하산 지점 ○○ 1.2km".
     * 후보: 코스 처음 · 끝(봉우리 · 고개 이름이거나, 100m 넘게 오르는 코스에서 가장 높은 곳 30m 안이면 뺌 - 정상까지만 가는 코스의 끝은 내려가는 곳이 아님),
     *       코스 위 들머리 이름표(c.pois) · 공원지킴터(c.spots ranger), far(주변 코스 끝 [{name, lat, lon}] - 코스 선 밖이라 늘 직선).
     * here = {lat, lon, d}: d 가 있으면(코스 위) 코스 위 후보는 코스 따라 거리(line true, back = 되돌아가는 쪽), 없으면 모두 직선 거리.
     * 고를 때 직선 거리는 1.4배로 칩니다(산길은 직선보다 대개 그만큼 김 - 골짜기 건너 직선이 코스 길을 이기지 않게). m 은 그대로.
     */
    function nearestExit(c, here, far) {
        if (!c || !c.lat || !c.lat.length || !here) return null;
        var n = c.lat.length - 1, total = c.total || 0, cands = [];
        var eles = (c.ele || []).filter(function (e) { return e != null; });
        var top = eles.length ? Math.max.apply(null, eles) : null, climb = eles.length ? top - Math.min.apply(null, eles) >= 100 : false;
        var endName = function (d) {
            var q = (c.pois || []).filter(function (p) { return Math.abs(+p.dist_m - d) < 60 && !(+p.off_route_m >= 60); })[0];
            return q ? String(q.name) : null;
        };
        [[0, 0, "start"], [n, total, "end"]].forEach(function (e) {
            var nm = endName(e[1]), ele = c.ele ? c.ele[e[0]] : null;
            if (nm && isTopName(nm)) return;
            if (climb && ele != null && ele >= top - 30) return;
            cands.push({ name: nm, kind: e[2], lat: c.lat[e[0]], lon: c.lon[e[0]], d: e[1], off: 0 });
        });
        (c.pois || []).forEach(function (p) {
            if (EXIT_NAME.test(String(p.name || "").replace(/\s+/g, ""))) cands.push({ name: String(p.name), kind: "head", lat: +p.lat, lon: +p.lon, d: +p.dist_m, off: +p.off_route_m || 0 });
        });
        (c.spots || []).forEach(function (s) {
            if (s.kind === "ranger" && s.dist_m != null) cands.push({ name: s.name, kind: "head", lat: +s.lat, lon: +s.lon, d: +s.dist_m, off: +s.off_m || 0 });
        });
        (far || []).forEach(function (f) { if (f && f.name && !isTopName(f.name)) cands.push({ name: f.name, kind: "far", lat: +f.lat, lon: +f.lon, d: null, off: 0 }); });
        var best = null;
        cands.forEach(function (k) {
            var line = here.d != null && k.d != null, m = line ? Math.abs(k.d - here.d) + k.off : distM(here.lat, here.lon, k.lat, k.lon);
            var rank = line ? m : m * 1.4;
            if (!best || rank < best.rank) best = { name: k.name, kind: k.kind, m: m, line: line, back: line && k.d < here.d, lat: k.lat, lon: k.lon, rank: rank };
        });
        if (best) delete best.rank;
        return best;
    }

    /**
     * 순수 함수 - GPS 끊김 알림 차례(2026-11-01 홍TV님): "lost"(방금 끊김 - 띠 · 진동 한 번) · "back"(다시 잡힘) · ""(그대로).
     * wasLost 는 지금 끊김 띠를 띄우고 있는지, fixT 는 마지막으로 쓸 만한 위치를 받은 시각(아직 한 번도 못 받았으면 0 - 그때는 알리지 않음).
     */
    function gpsGap(wasLost, t, fixT, ms) {
        if (!fixT) return "";
        var lost = t - fixT >= ms;
        return lost && !wasLost ? "lost" : !lost && wasLost ? "back" : "";
    }

    /**
     * 순수 함수 - "내 기록" 하나(rec.track: [[위도, 경도, 시각, 고도|null], …], rec.notes) → 고도 그래프 · 지도에 그릴 코스 모양.
     * 점은 10m 보다 가까우면 솎고(끝점은 남김), 사진 · 메모는 가장 가까운 기록 점의 거리에 이름표로 둡니다.
     */
    /**
     * 순수 함수 - 기록 점에서 GPS 튐 빼기(2026-10-28 PC: 10-23 지리산 기록 카드에 긴 직선 왕복 - 튐 걸러내기 전에 저장된 옛 기록).
     * 앞 점에서 걸어서 못 가는 빠르기(걷기 10 · 자전거 25 m/s)로 100m 넘게 나갔다가 다시 앞 점 둘레로 돌아온 점(5개까지 이어진 것도)은 버림 - onFix 규칙과 같은 생각.
     * track: [[위도, 경도, ms, 고도], …].
     */
    function cleanTrack(tr, bike) {
        var lim = bike ? 25 : 10, out = [], i = 0;
        tr = tr || [];
        // 첫 점이 튐(폰이 옛 위치 · 기지국 위치를 먼저 줌, 2026-10-28 버그 점검) - 첫 점은 앞 점이 없어 아래에서 못 거름
        if (tr.length >= 3) {
            var d01 = distM(tr[0][0], tr[0][1], tr[1][0], tr[1][1]), d12 = distM(tr[1][0], tr[1][1], tr[2][0], tr[2][1]);
            if (d01 > 100 && d12 < d01 * 0.5 && d01 / Math.max(1, (tr[1][2] - tr[0][2]) / 1000) > lim) i = 1;
        }
        while (i < tr.length) {
            var a = out[out.length - 1], skip = 0;
            if (a) for (var k = 1; k <= 5 && i + k < tr.length; k++) {
                var f = tr[i], l = tr[i + k - 1], b = tr[i + k];
                var dOut = distM(a[0], a[1], f[0], f[1]), dBack = distM(l[0], l[1], b[0], b[1]), dAB = distM(a[0], a[1], b[0], b[1]);
                var vOut = dOut / Math.max(1, (f[2] - a[2]) / 1000), vBack = dBack / Math.max(1, (b[2] - l[2]) / 1000);
                // 오차 30m 넘는 점(p[4])이 혼자 100m 넘게 나갔다 돌아온 것도 - 걸을 만한 빠르기여도(2026-12-23 송산: 오차 100m 까지 받으며)
                var poor = true;
                for (var q = i; q < i + k; q++) if (!(tr[q][4] != null && tr[q][4] > REC_ACC)) poor = false;
                if (dOut > 100 && dBack > 100 && dAB < Math.min(dOut, dBack) * 0.5 && (vOut > lim || vBack > lim || poor)) { skip = k; break; }
            }
            if (skip) { i += skip; continue; }
            out.push(tr[i]);
            i++;
        }
        return smoothTrack(out, bike);
    }

    /**
     * 순수 함수 - 기록 점 다듬기(2026-12-23 홍TV님 "우리가 미리 할 수 있는 것을 업그레이드 하자" - 등산 시계처럼 점을 버리지 않고 흔들림만 매끄럽게).
     * 점마다 GPS 오차(p[4], m)를 믿음의 크기로 쓰는 칼만 다듬기(앞으로 한 번 · 뒤로 한 번): 오차가 작은 점은 거의 그대로, 큰 점은 앞뒤 점 쪽으로 당김.
     * 걸음 빠르기만큼(걷기 2 · 자전거 8 m/s) 움직일 수 있다고 봄. 1분 넘게 빈 곳(끊긴 구간)은 따로 다듬음.
     * 오차가 하나도 없는 기록(옛 기록 · 받은 GPX)은 그대로. 저장된 기록 · GPX 내보내기는 그대로이고 화면 · 거리 셈(cleanTrack)만 다듬은 점을 씀.
     */
    function smoothTrack(tr, bike) {
        if (!tr || tr.length < 3 || !tr.some(function (p) { return p[4] != null && isFinite(p[4]); })) return tr;
        var q = bike ? 8 : 2, lat0 = tr[0][0] * Math.PI / 180, mLat = 111320, mLon = 111320 * Math.cos(lat0);
        var out = tr.map(function (p) { return p.slice(); }), s = 0;
        function run(a, b) {   // tr[a..b] 한 덩이
            if (b - a < 2) return;
            var n = b - a + 1, xf = [], yf = [], pf = [], pp = [], i;
            for (i = 0; i < n; i++) {
                var p = tr[a + i], r = Math.max(5, p[4] != null && isFinite(p[4]) ? +p[4] : 10), R = r * r;
                var zx = (p[1] - tr[a][1]) * mLon, zy = (p[0] - tr[a][0]) * mLat;
                if (!i) { xf[0] = zx; yf[0] = zy; pf[0] = R; pp[0] = R; continue; }
                var dt = Math.max(1, (p[2] - tr[a + i - 1][2]) / 1000), Q = q * dt * q * dt;
                pp[i] = pf[i - 1] + Q;
                var k = pp[i] / (pp[i] + R);
                xf[i] = xf[i - 1] + k * (zx - xf[i - 1]); yf[i] = yf[i - 1] + k * (zy - yf[i - 1]); pf[i] = (1 - k) * pp[i];
            }
            var xs = xf.slice(), ys = yf.slice();
            for (i = n - 2; i >= 0; i--) {
                var g = pf[i] / pp[i + 1];
                xs[i] = xf[i] + g * (xs[i + 1] - xf[i]); ys[i] = yf[i] + g * (ys[i + 1] - yf[i]);
            }
            for (i = 0; i < n; i++) {
                out[a + i][0] = Math.round((tr[a][0] + ys[i] / mLat) * 1e6) / 1e6;
                out[a + i][1] = Math.round((tr[a][1] + xs[i] / mLon) * 1e6) / 1e6;
            }
        }
        for (var i = 1; i <= tr.length; i++) if (i === tr.length || !(typeof tr[i][2] === "number" && typeof tr[i - 1][2] === "number") || tr[i][2] - tr[i - 1][2] > 60000) { run(s, i - 1); s = i; }
        return out;
    }

    /**
     * 순수 함수 - 따라가기 기록(걸은 길)에 이 위치를 넣을까(2026-11-11 홍TV님 송산 덕기봉: GPS 를 잡기 전 어림 위치가 덕기봉 반대쪽 490m 까지
     * 길처럼 남았고, 59초에 425m 를 뛰어 긴 직선 - 1분이 안 돼 점선도 아니었음. src/test/resources/track/songsan-20261111.json).
     * last: 마지막 기록 점([위도, 경도, ms, …], 없으면 null), p: [위도, 경도, ms], acc: 오차 m(모르면 null), bike: 자전거, start: 따라가기를 켠 때(ms, 첫 점에만 씀).
     * - 첫 점은 오차 REC_ACC(30m) 안일 때만 - 따라가기를 켠 지 1분이 지났으면 50m 까지
     * - 그 뒤는 오차 REC_ACC_MAX(100m - 따라가기 화면과 같은 기준)까지(2026-12-23 홍TV님 송산 덕기봉: 숲 오르막에서 오차 30 ~ 50m 를 넘는 위치를 말없이 버려
     *   5분 동안 점이 없고 직선 두 개만 남았음 - src/test/resources/track/songsan-20261220.gpx). 단 오차가 30m 를 넘으면 오차보다 많이 움직였을 때만(1분 안 - 제자리 흔들림)
     * - 8m 안 · 1분 안이면 버림(배터리 · 저장 공간). 앞 점에서 걷기 5 · 자전거 25 m/s 넘게 뛰었으면 1분이 지날 때까지 기다림(그 뒤는 끊긴 구간 - 점선 · 거리 빼고)
     * → {take: 넣을까, walk: 걸은 거리에 더할 m(300m 넘게 뛰었고 걷기 3 · 자전거 25 m/s 를 넘으면 0), why: 안 넣은 까닭("acc" 오차 · "near" 가까움 · "jump" 뜀)}.
     * 화면의 내 위치 · 코스 이탈 안내는 이 규칙과 상관없이 onFix 가 그대로 씀.
     */
    var REC_ACC = 30, REC_ACC_LATE = 50, REC_ACC_MAX = 100, REC_WAIT_MS = 60000;
    function trackTake(last, p, acc, bike, start) {
        var no = function (why) { return { take: false, walk: 0, why: why }; };
        // 첫 점 - 30m 안, 따라가기를 켠 지(start) 1분이 지났으면 50m 까지(2026-11-12 점검: 숲 · 골짜기에서 내내 31 ~ 50m 면 기록이 아예 시작되지 않았음)
        if (!last) return acc == null || acc <= (start != null && p[2] - start >= REC_WAIT_MS ? REC_ACC_LATE : REC_ACC) ? { take: true, walk: 0 } : no("acc");
        var ms = p[2] - last[2], d = distM(last[0], last[1], p[0], p[1]), v = ms > 0 ? d / (ms / 1000) : Infinity;
        if (acc != null && acc > REC_ACC_MAX) return no("acc");
        if (ms < REC_WAIT_MS && acc != null && acc > REC_ACC && d < acc) return no("near");   // 오차가 클 때 제자리 흔들림
        if (ms < REC_WAIT_MS && d < 8) return no("near");
        if (ms < REC_WAIT_MS && v > (bike ? 25 : 5)) return no("jump");
        return { take: true, walk: d < 300 || v <= (bike ? 25 : 3) ? d : 0 };
    }

    /**
     * 순수 함수 - 기록 선을 지도용 GeoJSON 으로(2026-10-28 홍TV님 "지도도 점선으로"): 이어 걸은 곳은 properties.gap false(실선),
     * 위치가 끊긴 구간(rc.gap)은 gap true(점선 - 지도 층에서 거름). rc = recordCourse 결과.
     */
    function recordLines(rc) {
        var feats = [], run = [];
        function flush() { if (run.length > 1) feats.push({ type: "Feature", properties: { gap: false }, geometry: { type: "LineString", coordinates: run } }); run = []; }
        for (var i = 0; i < rc.lat.length; i++) {
            var pt = [rc.lon[i], rc.lat[i]];
            if (i && rc.gap && rc.gap[i]) {
                flush();
                feats.push({ type: "Feature", properties: { gap: true }, geometry: { type: "LineString", coordinates: [[rc.lon[i - 1], rc.lat[i - 1]], pt] } });
            }
            run.push(pt);
        }
        flush();
        return { type: "FeatureCollection", features: feats };
    }

    /**
     * 위치가 끊긴 구간(크롬 화면 꺼짐 등) - 이만큼 넘게 벌어지면 카드 · 지도에서 점선.
     * 2026-11-15 홍TV님 덕기봉 앱 기록(화면 끔): 6분 공백 뒤 218m 앞 한 점이 300m 가 안 돼 숲을 가로지르는 실선 → 100m. 쉬느라 서 있던 공백은 거의 안 움직여 실선 그대로.
     */
    var GAP_MS = 60000, GAP_M = 100;

    /**
     * 순수 함수 - 기록에서 위치가 끊긴 시간(분, 반올림) - recordCourse 의 점선과 같은 셈(튐을 거른 뒤 1분 넘게 비고 GAP_M 넘게 떨어진 구간).
     * 2026-11-15 덕기봉: 앱인데 배터리 "최적화" 라 화면을 끄자 안드로이드가 앱을 재워 6분 끊김 - 끝낼 때 이 값이 있으면 배터리 안내를 다시(hike.js batteryGuide).
     */
    function trackGapMin(track, bike) {
        var tr = cleanTrack(track, bike), ms = 0;
        for (var i = 1; i < tr.length; i++) {
            var dt = tr[i][2] - tr[i - 1][2];
            if (dt > GAP_MS && distM(tr[i - 1][0], tr[i - 1][1], tr[i][0], tr[i][1]) > GAP_M) ms += dt;
        }
        return Math.round(ms / 60000);
    }

    function recordCourse(rec) {
        var c = { id: "rec", course: { name: rec.name, kind: rec.kind }, lon: [], lat: [], ele: [], dist: [], time: [], gap: [], markers: [], pois: [], junctions: [] };
        var tr = cleanTrack(rec.track, rec.kind === "bike"), last = null, d = 0;
        tr.forEach(function (p, i) {
            var step = last ? distM(last[0], last[1], p[0], p[1]) : 0;
            if (last && step < GPX_SPACING_M && i < tr.length - 1) return;
            d += step;
            c.lat.push(+p[0]); c.lon.push(+p[1]); c.ele.push(p[3] == null ? null : +p[3]); c.dist.push(d);
            c.time.push(typeof p[2] === "number" ? p[2] : null);   // 속도 그래프(speedProfile)
            c.gap.push(!!(last && step > GAP_M && p[2] - last[2] > GAP_MS));   // 앞 점에서 여기까지가 끊긴 구간
            last = p;
        });
        c.total = d;
        c.asc = cumAscent(c.ele);
        (rec.notes || []).forEach(function (n) {
            var best = 0, bd = Infinity;
            for (var i = 0; i < c.lat.length; i++) {
                var x = distM(n.lat, n.lon, c.lat[i], c.lon[i]);
                if (x < bd) { bd = x; best = i; }
            }
            var nm = n.text ? n.text.replace(/\s+/g, " ").slice(0, 20) : "사진";
            c.pois.push({ name: (n.photo ? "📷 " : "📝 ") + nm, lat: n.lat, lon: n.lon, ele_m: n.ele, dist_m: c.dist[best] || 0, off_route_m: 0 });
        });
        return c;
    }

    /**
     * 순수 함수 - 기록의 이동 시간 · 휴식 시간 · 이동 중 평균 속도(2026-11-22 홍TV님 - 램블러 기록 요약을 보고). track [[위도, 경도, ms, …]].
     * 점 → 다음 점 사이마다 앞 점에서 MOVE_WINDOW_MS 뒤까지 · 뒤 점에서 MOVE_WINDOW_MS 앞부터(없으면 끝 점) 곧은 거리로 빠르기를 보고, 둘 다 MOVE_MIN_MS(m/s)
     * 넘을 때만 이동 - 쉬는 동안 GPS 가 몇 m 씩 튀어도 2분 사이 옮겨 간 거리는 작아 이동으로 세지 않고, 쉬기 바로 앞 · 뒤 사이도 쉼으로 남음. 시각이 없으면 null.
     * 돌려줌 {moveMs, restMs, moveM(이동 사이 거리 합), kmh(moveM / moveMs, 이동 시간이 없으면 null)}.
     */
    /**
     * 순수 함수 - 기록 그래프에 겹쳐 그릴 속도(km/h, 2026-11-22 홍TV님 - 램블러 그래프처럼 고도 + 속도). c = recordCourse.
     * 점마다 앞뒤 1분(SPEED_HALF_MS) 사이 거리 / 시간 - GPS 가 튀는 점 하나로 들쭉날쭉하지 않게. 시각이 없는 점은 null, 모두 없으면 null.
     */
    /**
     * 순수 함수 - 기록의 처음 · 끝을 m 만큼 잘라 냄(2026-11-22 홍TV님 - 영상 · 공개 기록에 집 · 주차한 곳이 나오지 않게). 길이를 따라 잰 거리.
     * 남는 것이 없으면(기록이 2m 보다 짧음) 빈 배열.
     */
    function trimEnds(track, m) {
        var tr = track || [], n = tr.length;
        if (n < 2 || !(m > 0)) return tr.slice();
        var cum = [0];
        for (var i = 1; i < n; i++) cum.push(cum[i - 1] + distM(tr[i - 1][0], tr[i - 1][1], tr[i][0], tr[i][1]));
        var total = cum[n - 1];
        if (total <= 2 * m) return [];
        return tr.filter(function (p, i) { return cum[i] >= m && cum[i] <= total - m; });
    }

    /**
     * 순수 함수 - 기록 → 사진 · 메모까지 든 GPX 1.1(2026-11-22 홍TV님 "GPX 파일 저장 - 사진, 메모 등 모든 정보를 저장해서 공유", 램블러 화면처럼 보이게).
     * 다른 앱은 선(trk) · 지점(wpt 이름 · 메모 · 시각)만 읽고, routefly 는 &lt;extensions&gt; 의 rf:photo(JPEG base64) · rf:record(요약)까지 읽어 내 기록으로 넣음(gpxRecord).
     * photos - {사진 열쇠: base64(앞의 data: 없이)}, 없는 사진은 빼고 메모만.
     */
    var RF_GPX_NS = "https://routefly.kr/gpx/1";
    /**
     * 🛩 3D 비행 영상 준비(2026-11-22 홍TV님 - 내 기록, 2026-11-23 홍TV님 - 코스 모음에서 연 GPX 파일도): 튐을 거르고 처음 · 끝 FLY_TRIM_M 을 늘 잘라(집 · 주차한 곳)
     * 이 기기 GPX(storeGpx)로 넣고, 3D 화면(app.js videoRecord)이 읽을 이름 · 사진 자리를 sessionStorage "rf-fly-rec" 에 둠.
     * 사진은 남은 구간의 것만(시각이 있으면 그 사이, 시각 없는 GPX 는 잘라 낸 처음 · 끝 점에서 FLY_TRIM_M 밖). 사진 그림은 3D 화면이 IndexedDB rf-photos 에서 읽음.
     * keepEnds - 공개 코스(코스 보기 ?c=, 2026-11-25 홍TV님 "이 화면에서는 모두 촬영")는 집 · 주차한 곳이 아니라 자르지 않음.
     * 시각 없는 GPX(코스 파일 - 📂 GPX 열기로 연 이은 코스 등)도 자르지 않음(2026-11-26).
     * 돌려줌 {secs, url, msg} - 영상 길이(약 250m 에 1초, 20 ~ 60초) · 3D 화면 주소 · 묻는 글. 남는 점이 2개보다 적으면 {short: 안내 글}.
     */
    var FLY_TRIM_M = 300;
    /**
     * 촬영을 시작한 기록 보기(trip.html - 📂 연 GPX · 코스 보기 · 내 기록 보기) 주소 - 3D 화면이 촬영 뒤 그리로 돌아가고 그 화면이 💾 저장(2026-11-25 홍TV님 "촬영이 끝나면 그냥 이 자리에").
     * trip.js 가 sessionStorage "rf-vid-back" 에 {u, t} 를 둠 - 15분 안 · trip.html 주소만, 아니면 null(따라가기 hike.html#vid 로).
     */
    function vidBackUrl() {
        try {
            var b = JSON.parse(sessionStorage.getItem("rf-vid-back") || "null");
            return b && Date.now() - b.t < 15 * 60000 && /^trip\.html(\?[^#]*)?(#open)?$/.test(String(b.u)) ? b.u : null;
        } catch (e) { return null; }
    }
    /**
     * 3D 화면이 만든 영상(IndexedDB rf-video "last") - 있으면 ask(글, 저장 단추 글, 저장 안 함 단추 글 → true/false) 뒤 저장을 골랐으면 이 기기에 저장하고 지움(따라가기 · 기록 보기가 같이 씀).
     * 앱은 갤러리(RfGallery - Movies/routefly), 옛 앱은 공유 창(Filesystem + Share), 브라우저는 내려받기. note(글) - 끝 알림.
     */
    function videoReady(en, ask, note) {
        if (!window.indexedDB) return;
        var r = indexedDB.open("rf-video", 1);
        r.onupgradeneeded = function () { r.result.createObjectStore("v"); };
        r.onsuccess = function () {
            var db = r.result, q;
            try { q = db.transaction("v", "readonly").objectStore("v").get("last"); } catch (e) { db.close(); return; }
            q.onsuccess = function () {
                var v = q.result;
                if (!v || !v.blob) { db.close(); return; }
                // 저장 · 저장 안 함을 고름(2026-11-26 홍TV님 "저장할 수도 있고 저장 안 할 수도 있고") - 어느 쪽이든 다시 묻지 않게 지움
                ask(en ? "🛩 The 3D flight video is ready." : "🛩 3D 비행 영상이 준비됐습니다.", en ? "💾 Save" : "💾 저장", en ? "Don't save" : "저장 안 함").then(function (yes) {
                    if (yes !== false) videoSave(v.blob, v.name, (v.title ? v.title + " - " : "") + "routefly", en, note);
                    try { db.transaction("v", "readwrite").objectStore("v").delete("last"); } catch (e) { /* 다음에 덮어씀 */ }
                });
            };
        };
    }
    /**
     * 순수 함수 - 3D 영상 오른쪽 아래 고도 그래프 점(2026-11-25 홍TV님 "고도도 같이 보이게, 위치 흘러가는 모습 그대로").
     * x = 거리 / 전체(0 ~ 1), y = (높이 - 최저) / (최고 - 최저)(0 아래 ~ 1 위). 높이 없는 점은 빼고, 많으면 n 점 안으로 고르게 골라 끝점은 늘 넣음.
     * 높이가 2점보다 적으면 null(그래프 안 그림).
     */
    function videoProfile(dist, ele, total, n) {
        var idx = [];
        for (var i = 0; i < dist.length; i++) if (ele[i] != null) idx.push(i);
        if (idx.length < 2 || !(total > 0)) return null;
        var step = Math.max(1, Math.ceil(idx.length / (n || 400))), pick = [];
        for (var j = 0; j < idx.length; j += step) pick.push(idx[j]);
        if (pick[pick.length - 1] !== idx[idx.length - 1]) pick.push(idx[idx.length - 1]);
        var min = Infinity, max = -Infinity;
        idx.forEach(function (k) { if (ele[k] < min) min = ele[k]; if (ele[k] > max) max = ele[k]; });
        var span = max - min || 1;
        return { min: min, max: max, pts: pick.map(function (k) { return [Math.round(dist[k] / total * 1000) / 1000, Math.round((ele[k] - min) / span * 1000) / 1000]; }) };
    }
    /**
     * 기록 · GPX 높이를 지형 자료 높이로(2026-11-25 홍TV님 "둘 다 해" - 폰 GPS 높이는 지구 타원체 기준이라 우리나라에서 약 25m 높음: 덕기봉 GPS 111m · 실제 약 85m).
     * 지도 음영 · 3D 와 같은 지형 그림(demUrl, Terrarium)을 확대 z(기본 14 - 약 10m 칸) 조각으로 받아 점마다 그 칸 값을 읽음(조각 번호 · 화소는 RFMap.tilePixel · terrariumEle).
     * 돌려줌 Promise(점마다 m 배열 | null) - 조각이 TERRAIN_MAX_TILES 보다 많거나 한 점이라도 못 읽으면 null(그때는 기록 높이 그대로). 서버로는 아무것도 보내지 않음.
     */
    var TERRAIN_MAX_TILES = 120;
    function terrainEles(lat, lon, demUrl, z) {
        var M = window.RFMap;
        z = z || 14;
        if (!M || !M.tilePixel || !M.terrariumEle || !demUrl || !lat || !lat.length || !window.Image || !window.document) return Promise.resolve(null);
        var tiles = {}, at = lat.map(function (la, i) {
            var t = M.tilePixel(lon[i], la, z), k = t.x + "/" + t.y;
            if (!tiles[k]) tiles[k] = { x: t.x, y: t.y, d: null };
            return { k: k, px: t.px, py: t.py };
        });
        var keys = Object.keys(tiles);
        if (keys.length > TERRAIN_MAX_TILES) return Promise.resolve(null);
        return Promise.all(keys.map(function (k) {
            var t = tiles[k], url = String(demUrl).replace("{z}", z).replace("{x}", t.x).replace("{y}", t.y);
            return new Promise(function (resolve) {
                var img = new window.Image();
                img.crossOrigin = "anonymous";
                img.onload = function () {
                    try {
                        var cv = window.document.createElement("canvas");
                        cv.width = img.width; cv.height = img.height;
                        var g = cv.getContext("2d");
                        g.drawImage(img, 0, 0);
                        t.d = g.getImageData(0, 0, img.width, img.height);
                    } catch (e) { /* 못 읽음 */ }
                    resolve();
                };
                img.onerror = function () { resolve(); };
                img.src = url;
            });
        })).then(function () {
            var out = at.map(function (a) {
                var d = tiles[a.k].d;
                if (!d) return null;
                var k = d.width / 256, i = (Math.floor(a.py * k) * d.width + Math.floor(a.px * k)) * 4, e = M.terrariumEle(d.data[i], d.data[i + 1], d.data[i + 2]);
                return e > -100 ? Math.round(e * 10) / 10 : null;
            });
            return out.some(function (e) { return e == null; }) ? null : out;
        });
    }
    /** 순수 함수 - 기록(track 점 [위도, 경도, 시각, 높이, …])의 높이만 eles 로 바꾼 새 기록(eleSrc "terrain"). eles 가 없거나 수가 다르면 그대로. */
    function withEles(rec, eles) {
        if (!rec || !eles || !rec.track || eles.length !== rec.track.length) return rec;
        var out = {};
        Object.keys(rec).forEach(function (k) { out[k] = rec[k]; });
        out.track = rec.track.map(function (p, i) { var q = p.slice(); q[3] = eles[i]; return q; });
        out.eleSrc = "terrain";
        return out;
    }
    function videoSave(blob, name, text, en, note) {
        var L = function (ko, e) { return en ? e : ko; }, CAP = window.Capacitor, nat = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
        var plug = function (n) {   // 원격 주소로 띄운 앱은 Capacitor.Plugins 에 바로 있음(hike.js plugin 과 같은 찾기)
            if (!nat) return null;
            if (CAP.Plugins && CAP.Plugins[n]) return CAP.Plugins[n];
            if (CAP.isPluginAvailable && !CAP.isPluginAvailable(n)) return null;
            return CAP.registerPlugin ? CAP.registerPlugin(n) : null;
        };
        var down = function () {
            var a = document.createElement("a");
            a.href = URL.createObjectURL(blob); a.download = name;
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000);
            note(L("💾 저장했습니다(다운로드 폴더): ", "💾 Saved (Downloads): ") + name);
        };
        var b64 = function () {
            return new Promise(function (resolve, reject) {
                var fr = new FileReader();
                fr.onload = function () { resolve(String(fr.result).split(",")[1]); };
                fr.onerror = reject;
                fr.readAsDataURL(blob);
            });
        };
        var share = function () {   // 옛 앱 - 공유 창으로
            var fs = plug("Filesystem"), sh = plug("Share");
            if (!fs || !sh) { down(); return; }
            b64().then(function (d) { return fs.writeFile({ path: name, data: d, directory: "CACHE" }); })
                .then(function (w) { return sh.share({ title: name, text: text || "", files: [w.uri], dialogTitle: L("보내기", "Send") }); })
                .catch(function () { /* 닫음 */ });
        };
        if (!nat) { down(); return; }
        var gal = plug("RfGallery");
        if (!gal) { share(); return; }
        var saved = function () { note(L("💾 갤러리 routefly 앨범에 저장했습니다.", "💾 Saved to the gallery (routefly album).")); };
        // 큰 영상은 나눠 보냄(점검 18차 A2 - 한 덩이 base64 는 앱 메모리가 넘쳐 꺼졌음). 옛 앱(mediaBegin 없음)은 VIDEO_ONE_MAX 까지만 한 덩이, 넘으면 공유 창
        if (gal.mediaBegin && /\.(webm|mp4)$/.test(name)) { videoParts(gal, blob, name).then(saved, share); return; }
        if (blob.size > VIDEO_ONE_MAX) { share(); return; }
        b64().then(function (d) { return gal.saveMedia({ data: d, name: name }); }).then(saved, share);
    }
    var VIDEO_ONE_MAX = 40 * 1024 * 1024, VIDEO_PART = 3 * 1024 * 1024;
    /** 영상 blob 을 VIDEO_PART 씩 base64 로 앱에 보냄(RfGallery mediaBegin · mediaPart · mediaEnd). 실패하면 쓰던 것을 지우고 reject. */
    function videoParts(gal, blob, name) {
        var part = function (from) {
            return new Promise(function (ok, no) {
                var fr = new FileReader();
                fr.onload = function () { ok(String(fr.result).replace(/^data:[^,]*,/, "")); };
                fr.onerror = no;
                fr.readAsDataURL(blob.slice(from, Math.min(blob.size, from + VIDEO_PART)));
            });
        };
        var next = function (from) {
            if (from >= blob.size) return gal.mediaEnd({ ok: true });
            return part(from).then(function (d) { return gal.mediaPart({ data: d }); }).then(function () { return next(from + VIDEO_PART); });
        };
        return Promise.resolve(gal.mediaBegin({ name: name })).then(function () { return next(0); })
            .catch(function (e) { try { gal.mediaEnd({ ok: false }); } catch (x) { /* 이미 지움 */ } throw e; });
    }
    /**
     * 순수 함수 - 3D 영상에 쓸 선: 걸은 기록은 처음 · 끝 FLY_TRIM_M 을 자름(집 · 주차한 곳). keepEnds 이거나 시각이 하나도 없는 GPX(코스 파일 - GPX 편집으로
     * 이어 올린 코스 · 코스 받기, 집 · 주차한 곳이 없음)는 그대로(2026-11-26 홍TV님 "내가 코스 연결해서 올린 것은 앞 뒤 300m 자르지 말고").
     */
    function flyTrack(all, keepEnds) {
        var timed = (all || []).some(function (p) { return typeof p[2] === "number"; });
        return keepEnds || !timed ? (all || []).slice() : trimEnds(all, FLY_TRIM_M);
    }
    function flyStart(rec, en, keepEnds) {
        var L = function (ko, e) { return en ? e : ko; }, name = String((en && rec.name != null ? enName(rec.name) : rec.name) || "");   // RF.nameIn 과 같은 이름
        var all = cleanTrack(rec.track, rec.kind === "bike"), tr = flyTrack(all, keepEnds);
        if (tr.length < 2) return { short: L("기록이 짧아(처음 · 끝 " + FLY_TRIM_M + "m 를 빼면 남는 것이 없음) 만들 수 없습니다.", "The record is too short (nothing left after trimming " + FLY_TRIM_M + " m at each end).") };
        var t0 = tr[0][2], t1 = tr[tr.length - 1][2], timed = typeof t0 === "number" && typeof t1 === "number";
        var notes = (rec.notes || []).filter(function (n) {
            if (n.lat == null || n.lon == null) return false;
            if (timed) return n.t >= t0 && n.t <= t1;
            return distM(n.lat, n.lon, all[0][0], all[0][1]) > FLY_TRIM_M && distM(n.lat, n.lon, all[all.length - 1][0], all[all.length - 1][1]) > FLY_TRIM_M;
        });
        var rc = recordCourse({ name: rec.name, kind: rec.kind, track: tr, notes: [] });
        var text = recordGpx({ name: rec.name, kind: rec.kind, start: rec.start, track: tr, notes: [] }, {}), id = gpxId(text);
        storeGpx(id, gpxToApi(text, name + ".gpx"));
        var d = new Date(typeof rec.start === "number" ? rec.start : Date.now()), p = function (n) { return (n < 10 ? "0" : "") + n; };
        sessionStorage.setItem("rf-fly-rec", JSON.stringify({ name: name, stamp: d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()),
            photos: notes.filter(function (n) { return n.photo; }).map(function (n) { return { lat: n.lat, lon: n.lon, photo: n.photo }; }) }));
        var secs = Math.max(20, Math.min(60, Math.round(rc.total / 250)));
        return { secs: secs, url: "index.html?video=1&rec=1&secs=" + secs + (en ? "&lang=en" : "") + "#c=" + encodeURIComponent(id),
            msg: L("3D 화면에서 " + secs + "초 동안 날며 영상을 만들고 이 화면으로 돌아옵니다. 화면을 켜 둔 채 기다려 주세요. 영상 모양은 지금 화면 모양 그대로입니다(폰을 세로로 들면 세로 영상, 넓은 화면은 세로(쇼츠) · 가로를 고름).",
                "The 3D screen flies for " + secs + " s while recording, then comes back to this screen. Keep the screen on. The video has the shape of your screen (hold the phone upright for a vertical video; on a wide screen you choose vertical (Shorts) or landscape).") };
    }

    /** 기록의 위치 셈 {fix: 받은 위치, poor: 오차 100m 넘어 안 씀, jump: 튐, acc · near: 기록에 안 넣음} - 숫자만, 없으면 null. */
    function dropClean(d) {
        if (!d || typeof d !== "object") return null;
        var o = {}, any = false;
        ["fix", "poor", "jump", "acc", "near"].forEach(function (k) { if (isFinite(d[k]) && d[k] !== null && +d[k] >= 0) { o[k] = Math.round(+d[k]); any = true; } });
        return any ? o : null;
    }

    function recordGpx(rec, photos) {
        var esc = function (x) { return String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); };
        var iso = function (t) { return new Date(t).toISOString(); };
        var tr = (rec.track || []).map(function (p) {
            return '<trkpt lat="' + p[0] + '" lon="' + p[1] + '">' + (p[3] != null ? "<ele>" + p[3] + "</ele>" : "") + (typeof p[2] === "number" ? "<time>" + iso(p[2]) + "</time>" : "")
                + (p[4] != null && isFinite(p[4]) || p[5] != null && isFinite(p[5]) ? "<extensions>" + (p[4] != null && isFinite(p[4]) ? "<rf:acc>" + Math.round(p[4]) + "</rf:acc>" : "")
                    + (p[5] != null && isFinite(p[5]) ? "<rf:hpa>" + Math.round(p[5] * 100) / 100 + "</rf:hpa>" : "") + "</extensions>" : "") + "</trkpt>";   // GPS 오차 m · 기압 hPa(2026-12-23 - 끊긴 까닭 · 높이를 GPX 로)
        }).join("\n");
        var wpts = (rec.notes || []).filter(function (n) { return n && isFinite(n.lat) && isFinite(n.lon); }).map(function (n) {
            var b64 = n.photo && photos && photos[n.photo], nm = n.text ? n.text.replace(/\s+/g, " ").slice(0, 30) : "사진";
            return '<wpt lat="' + n.lat + '" lon="' + n.lon + '">' + (n.ele != null ? "<ele>" + n.ele + "</ele>" : "") + (n.t ? "<time>" + iso(n.t) + "</time>" : "")
                + "<name>" + esc(nm) + "</name>" + (n.text ? "<desc>" + esc(n.text) + "</desc>" : "") + (n.photo ? "<type>photo</type>" : "")
                + (b64 ? "<extensions><rf:photo>" + String(b64).replace(/[^A-Za-z0-9+/=]/g, "") + "</rf:photo></extensions>" : "") + "</wpt>";
        }).join("\n");
        var sum = { kind: rec.kind || "hike", start: rec.start, end: rec.end, up: rec.up != null ? rec.up : null, kcal: rec.kcal != null ? rec.kcal : null, steps: rec.steps != null ? rec.steps : null, courseId: rec.courseId || null,
            via: rec.via === "app" || rec.via === "web" ? rec.via : null, saver: typeof rec.saver === "boolean" ? rec.saver : null,   // via · saver - 어디서 기록했나(2026-11-23)
            drop: dropClean(rec.drop), ele: /^baro-(dem|gps)$/.test(rec.ele || "") ? rec.ele : null,
            walked: isFinite(rec.walked) && rec.walked !== null ? Math.round(+rec.walked) : null, done: isFinite(rec.done) && rec.done !== null ? Math.round(+rec.done) : null };   // 걸은 거리 m(점검 18차 H2 - 다시 열면 0km 였음)   // ele - 높이를 기압으로 맞췄나(2026-12-23)   // 받은 위치 수 · 버린 수(2026-12-23 - 폰이 위치를 안 줬는지, 우리가 버렸는지)
        return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="routefly" xmlns="http://www.topografix.com/GPX/1/1" xmlns:rf="' + RF_GPX_NS + '">\n'
            + "<metadata><name>" + esc(rec.name || "") + "</name>" + (rec.start ? "<time>" + iso(rec.start) + "</time>" : "")
            + "<extensions><rf:record>" + esc(JSON.stringify(sum)) + "</rf:record></extensions></metadata>\n"
            + (wpts ? wpts + "\n" : "")
            + "<trk><name>" + esc(rec.name || "") + "</name><type>" + esc(rec.kind || "hike") + "</type><trkseg>\n" + tr + "\n</trkseg></trk>\n</gpx>\n";
    }

    /**
     * 순수 함수 - 지도 출처 글(ⓘ 의 "라벨: 출처 | …") → 짧은 한 줄 "출처 · 출처"(시험 걷기 녹화용, 2026-11-22 PC: 그대로 두면 네 줄로 꺾였음).
     * 라벨(위성사진: · 등산로: 등)과 안내 · MapLibre 링크 글만 빼고, 출처 이름(© OpenStreetMap contributors 등)은 모두 남김. 같은 것은 한 번.
     */
    function attrShort(text) {
        var out = [];
        String(text || "").split("|").forEach(function (p) {
            p = p.replace(/\s+/g, " ").trim().replace(/^[^:©]{1,24}:\s*/, "");
            if (p && !/^(안내|Info|MapLibre)$/.test(p) && out.indexOf(p) < 0) out.push(p);
        });
        return out.join(" · ");
    }

    /**
     * 순수 함수 - GPX 글 → 내 기록 하나(시각이 든 trkpt 가 2개 넘을 때만 - 걸은 기록, 코스 파일은 null). recordGpx 로 만든 것은 요약 · 사진까지.
     * 돌려줌 {rec: {name, kind, start, end, up, kcal, steps, courseId, track:[[위도, 경도, ms, 높이]], notes:[{t, lat, lon, ele, text, photo}]}, photos: {열쇠: base64}}.
     * 사진 열쇠는 사진 글의 지문으로 새로 만듦(같은 파일을 두 번 넣어도 같은 열쇠).
     * any - 기록 보기(trip.html)처럼 시각 없는 코스 GPX 도 받음(2026-11-22 홍TV님 "왜 안 열리지?"): 점 시각 null, 경로(rtept)도, 이름만 있는 지점은 그 이름을 메모로.
     * file - 파일 이름. GPX 안에 이름이 없으면(트랭글 등 - metadata · trk 에 name 없음) 이것에서 .gpx 를 뗀 것을 이름으로(2026-11-22 PC: 제목이 "GPX" 로만 보였음).
     */
    function gpxRecord(text, any, file) {
        text = String(text || "");
        var un = function (x) { return String(x).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#39;/g, "'").replace(/&amp;/g, "&"); };
        var tag = function (body, t) { var m = new RegExp("<" + t + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + t + ">").exec(body); return m ? m[1].trim() : null; };
        var attr = function (head, a) { var m = new RegExp("\\b" + a + "\\s*=\\s*[\"']([^\"']+)[\"']").exec(head); return m ? +m[1] : NaN; };
        var track = [], re = /<trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/trkpt>)/g, m;
        if (any && !/<trkpt\b/.test(text)) re = /<rtept\b([^>]*?)(?:\/>|>([\s\S]*?)<\/rtept>)/g;   // 경로(rte)만 있는 코스 파일
        while ((m = re.exec(text))) {
            var lat = attr(m[1], "lat"), lon = attr(m[1], "lon"), body = m[2] || "", tm = tag(body, "time"), el = tag(body, "ele"), t = tm ? Date.parse(tm) : NaN;
            if (!isFinite(lat) || !isFinite(lon) || (!isFinite(t) && !any)) continue;
            var ac = tag(body, "rf:acc"), hp = tag(body, "rf:hpa"), pt = [lat, lon, isFinite(t) ? t : null, el != null && isFinite(+el) ? +el : null];
            if (ac != null && isFinite(+ac) || hp != null && isFinite(+hp)) pt.push(ac != null && isFinite(+ac) ? +ac : null);
            if (hp != null && isFinite(+hp)) pt.push(+hp);
            track.push(pt);
        }
        if (track.length < 2) return null;
        var timed = track.filter(function (p) { return p[2] != null; });
        if (timed.length === track.length) track.sort(function (a, b) { return a[2] - b[2]; });   // 시각이 다 있을 때만 차례를 시각으로(코스 파일은 그대로)
        var meta = tag(text, "metadata") || "", sumText = tag(meta, "rf:record"), sum = {};
        try { sum = sumText ? JSON.parse(un(sumText)) || {} : {}; } catch (e) { sum = {}; }
        var name = un(tag(meta, "name") || tag(tag(text, "trk") || "", "name") || "") || String(file || "").replace(/\.gpx$/i, "").trim() || "GPX";
        var notes = [], photos = {}, wr = /<wpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/wpt>)/g;
        while ((m = wr.exec(text))) {
            var la = attr(m[1], "lat"), lo = attr(m[1], "lon"), b = m[2] || "";
            if (!isFinite(la) || !isFinite(lo)) continue;
            var wt = tag(b, "time"), we = tag(b, "ele"), desc = tag(b, "desc"), ph = tag(b, "rf:photo"), n = { t: wt ? Date.parse(wt) : null, lat: la, lon: lo, ele: we != null && isFinite(+we) ? Math.round(+we) : null, text: desc ? un(desc) : null, photo: null };
            if (n.t != null && !isFinite(n.t)) n.t = null;
            if (ph && /^[A-Za-z0-9+/=\s]+$/.test(ph)) {
                var h = 5381, c = ph.replace(/\s+/g, "");
                for (var i = 0; i < c.length; i += 7) h = ((h << 5) + h + c.charCodeAt(i)) | 0;
                n.photo = "g" + (h >>> 0).toString(36) + c.length.toString(36);
                photos[n.photo] = c;
            }
            if (!n.photo && !n.text && any && !/<type>photo<\/type>/.test(b)) { var wn = tag(b, "name"); if (wn) n.text = un(wn); }   // 코스 파일의 지점 이름(갈림길 · 정상 등)
            if (!n.photo && !n.text) continue;   // 이름만 있는 지점(출발 · 정상 표시 등)은 기록 메모가 아님
            if (n.t == null) n.t = track[0][2];
            notes.push(n);
        }
        if (timed.length === track.length) notes.sort(function (a, b) { return a.t - b.t; });
        var kind = /^(hike|walk|bike)$/.test(sum.kind) ? sum.kind : /^(hike|walk|bike)$/.test(tag(tag(text, "trk") || "", "type") || "") ? tag(tag(text, "trk"), "type") : "hike";
        var t0 = timed.length ? timed[0][2] : null, t1 = timed.length ? timed[timed.length - 1][2] : null;
        return { rec: { name: name, kind: kind, start: isFinite(sum.start) && sum.start !== null ? +sum.start : t0, end: isFinite(sum.end) && sum.end !== null ? +sum.end : t1,
                        up: isFinite(sum.up) && sum.up !== null ? +sum.up : null, kcal: isFinite(sum.kcal) && sum.kcal !== null ? +sum.kcal : null, steps: isFinite(sum.steps) && sum.steps !== null ? +sum.steps : null,
                        courseId: typeof sum.courseId === "string" ? sum.courseId : null, via: sum.via === "app" || sum.via === "web" ? sum.via : null,
                        saver: typeof sum.saver === "boolean" ? sum.saver : null, drop: dropClean(sum.drop), ele: /^baro-(dem|gps)$/.test(sum.ele || "") ? sum.ele : null,
                        walked: isFinite(sum.walked) && sum.walked !== null && +sum.walked > 0 ? Math.round(+sum.walked) : trackWalk(track), done: isFinite(sum.done) && sum.done !== null ? Math.round(+sum.done) : null,
                        track: track, notes: notes }, photos: photos };
    }

    /** 순수 함수 - 점 사이 거리 합(m, 반올림) - 요약에 걸은 거리가 없는 GPX(다른 앱 · 옛 판)용(점검 18차 H2). */
    function trackWalk(track) {
        var m = 0;
        for (var i = 1; i < (track || []).length; i++) m += distM(track[i - 1][0], track[i - 1][1], track[i][0], track[i][1]);
        return Math.round(m);
    }

    /**
     * 순수 함수 - 끝내지 못한 산행 저장분(rf-hike-<코스> · -track · -notes)을 내 기록 한 줄로(점검 19차 H1, 2026-12-26 홍TV님 "전부 고쳐" -
     * 배터리가 꺼져 끝내기를 못 누르면 하루 뒤 purgeOldHikes 가 걸은 길 · 사진 메모를 말없이 지웠음). 걸은 점이 2개 안 되거나 끝낸 산행(ended)이면 null.
     * 점 꼴 [위도, 경도, 시각, 높이, 오차, 기압] - 끝 시각은 마지막 점, 걸은 거리가 없으면 점 사이 거리. unfinished: true(내 기록 목록에 "끝내지 않음").
     */
    function orphanRecord(id, sv, track, notes) {
        if (!sv || sv.ended || !Array.isArray(track) || track.length < 2) return null;
        var last = track[track.length - 1], t0 = track[0][2];
        var rec = { courseId: id, name: typeof sv.name === "string" && sv.name ? sv.name : id, kind: /^(hike|walk|bike)$/.test(sv.kind || "") ? sv.kind : "hike",
                    start: +sv.start || t0, end: +last[2] || +sv.t || +sv.start || t0,
                    walked: +sv.walked > 0 ? Math.round(+sv.walked) : trackWalk(track), done: Math.round(+sv.d || 0), track: track, unfinished: true };
        if (Array.isArray(notes) && notes.length) rec.notes = notes;
        return rec;
    }

    var SPEED_HALF_MS = 60000;

    /**
     * 순수 함수 - 그래프에 그릴 속도 선을 거리 n 칸마다 평균으로(2026-11-22 홍TV님 - 12시간 기록에서 붉은 선이 톱니처럼 흔들려 읽기 어려웠음).
     * 돌려줌 [[칸 가운데 거리 비율 0 ~ 1, 평균 km/h]], 점이 없는 칸은 뺌. "최고" 숫자는 그래프가 원래 값(speedProfile)으로 따로 셈.
     */
    function speedBuckets(speed, dist, total, n) {
        var sum = [], cnt = [], out = [];
        if (!speed || !(total > 0) || !(n > 0)) return out;
        speed.forEach(function (v, k) {
            if (v == null || dist[k] == null) return;
            var b = Math.min(n - 1, Math.max(0, Math.floor(dist[k] / total * n)));
            sum[b] = (sum[b] || 0) + v; cnt[b] = (cnt[b] || 0) + 1;
        });
        for (var b = 0; b < n; b++) if (cnt[b]) out.push([(b + 0.5) / n, sum[b] / cnt[b]]);
        return out;
    }
    function speedProfile(c) {
        var t = c && c.time, n = t ? t.length : 0, out = [], a = 0, b = 0, any = false;
        for (var i = 0; i < n; i++) {
            if (t[i] == null) { out.push(null); continue; }
            while (a < i && (t[a] == null || t[i] - t[a] > SPEED_HALF_MS)) a++;
            if (b < i) b = i;
            while (b < n - 1 && t[b + 1] != null && t[b + 1] - t[i] <= SPEED_HALF_MS) b++;
            var dt = t[b] - t[a], v = dt > 0 ? (c.dist[b] - c.dist[a]) / dt * 3600 : null;
            if (v != null) any = true;
            out.push(v);
        }
        return any ? out : null;
    }

    var MOVE_WINDOW_MS = 120000, MOVE_MIN_MS = 0.2;   // 0.2 m/s = 시속 0.72km - 가파른 오르막을 천천히 오를 때도 이동으로, 2분에 24m 못 가면 쉼
    function moveStats(track) {
        var t = (track || []).filter(function (p) { return p && typeof p[2] === "number"; });
        if (t.length < 2) return null;
        var move = 0, rest = 0, dist = 0, j = 1, k = 0;
        function fast(a, b) { var w = t[b][2] - t[a][2]; return w > 0 && distM(t[a][0], t[a][1], t[b][0], t[b][1]) / (w / 1000) >= MOVE_MIN_MS; }
        for (var i = 0; i < t.length - 1; i++) {
            if (j <= i) j = i + 1;
            while (j < t.length - 1 && t[j][2] - t[i][2] < MOVE_WINDOW_MS) j++;   // 앞 점에서 2분 뒤
            while (k + 1 <= i && t[i + 1][2] - t[k + 1][2] >= MOVE_WINDOW_MS) k++;   // 뒤 점에서 2분 앞
            var dt = t[i + 1][2] - t[i][2];
            if (dt <= 0) continue;
            var going = fast(i, j) && fast(k, i + 1);
            if (going) { move += dt; dist += distM(t[i][0], t[i][1], t[i + 1][0], t[i + 1][1]); } else rest += dt;
        }
        return { moveMs: move, restMs: rest, moveM: dist, kmh: move > 0 ? dist / (move / 3600000) / 1000 : null };
    }

    /**
     * 2026-10-08 (홍TV님 - 다른 앱 · 친구가 준 GPX 를 열어 따라가기): GPX 글 → /api/course 와 같은 모양
     * {course: {name, kind}, points: [[경도, 위도, 고도|null, 누적 거리]], pois: [{seq, name, lat, lon, ele_m, dist_m}]}.
     * 규칙은 routefly-batch 의 GpxReader · CourseMath.thin 과 같습니다 - 이름공간은 보지 않고 태그 이름만, trk/trkseg/trkpt 를
     * 파일 순서대로 이어 붙이고 trk 가 없으면 rte/rtept, 위경도가 비었거나 범위 밖이거나 (0,0) 인 점은 버림, 이름 없는 wpt 는 버림,
     * 점은 10m 보다 가까우면 솎음(끝점은 남김). 경로 점이 2개보다 적으면 오류. 이름: metadata → trk → rte → 파일 이름.
     * DOMParser 는 외부 엔티티 · DTD 를 받아 오지 않습니다(남이 만든 파일이라).
     */
    var GPX_SPACING_M = 10;

    /**
     * 순수 함수 - 기록의 가장 높은 곳(2026-10-28 PC: 지리산 기록이 1,950m - 천왕봉 1,915m). GPS 높이는 앞뒤 5점 가운뎃값으로 튐을 누르고,
     * 그 자리가 100대 명산 정상(peaks: mountains100 의 {id, lat, lon}) 200m 안이면 공식 높이(elev: peak-elev.json 의 elev)로.
     * 가운뎃값은 HIGH_NEAR_M 안의 점끼리만(2026-11-25 홍TV님 "덕기봉 85m" - 점이 드문 기록의 마지막 정상 점 하나가 210m 앞의 낮은 점들과 묶여 48m 가 됐음).
     */
    var HIGH_NEAR_M = 150;   // 지리산 기록 튐(약 110m 간격 점)은 묶고, 덕기봉 210m 앞 정상 점은 따로
    function recordHighest(rc, peaks, elev) {
        var e = rc && rc.ele || [], best = null, at = -1;
        for (var i = 0; i < e.length; i++) {
            var w = [];
            for (var j = Math.max(0, i - 2); j <= Math.min(e.length - 1, i + 2); j++) {
                if (e[j] != null && (j === i || !rc.lat || distM(rc.lat[i], rc.lon[i], rc.lat[j], rc.lon[j]) <= HIGH_NEAR_M)) w.push(e[j]);
            }
            if (!w.length) continue;
            w.sort(function (x, y) { return x - y; });
            var m = w[Math.floor(w.length / 2)];
            if (best == null || m > best) { best = m; at = i; }
        }
        if (best == null) return null;
        var hit = null, hd = 200;
        (peaks || []).forEach(function (p) {
            var id = p.id || p.name, d = distM(rc.lat[at], rc.lon[at], p.lat, p.lon);
            if (elev && elev[id] != null && d <= hd) { hd = d; hit = +elev[id]; }
        });
        return Math.round(hit != null ? hit : best);
    }
    /** "내 기록" 에 남기지 않는 기준(2026-10-09 홍TV님): 걸은 거리 100m 미만 · 코스에서 3km 넘게 떨어진 곳에서만 움직임. */
    var RECORD_MIN_M = 100, RECORD_FAR_M = 3000;

    /**
     * 순수 함수 - 산행 기록을 남기지 않을지(true 면 남기지 않음).
     * walkedM: 걸은 거리(m), track: [[위도, 경도, …], …], c: 코스({lat[], lon[]}).
     * 시작을 눌러 보고 바로 끝낸 기록(0.01km)이나, 집 · 차 안처럼 코스와 먼 곳에서 누른 기록이 쌓이지 않게 합니다.
     */
    function recordSkip(walkedM, track, c) {
        if (!(walkedM >= RECORD_MIN_M)) return true;
        var n = c.lat.length, step = Math.max(1, Math.floor(n / 400)), tstep = Math.max(1, Math.floor(track.length / 200));
        for (var i = 0; i < track.length; i += tstep) {
            for (var j = 0; j < n; j += step) {
                if (distM(track[i][0], track[i][1], c.lat[j], c.lon[j]) <= RECORD_FAR_M) return false;
            }
            if (distM(track[i][0], track[i][1], c.lat[n - 1], c.lon[n - 1]) <= RECORD_FAR_M) return false;
        }
        return true;
    }

    /**
     * 불러온 GPX 를 이 기기에 둡니다(따라가기 · 코스 미리보기가 같이 씀). 코스 ID "gpx-<글자 지문>"(같은 파일은 같은 ID),
     * 최근 GPX_KEEP 개만. 서버에는 올리지 않습니다.
     */
    var GPX_PREFIX = "gpx-", GPX_LIST_KEY = "rf-gpx-list", GPX_KEEP = 10;
    function isGpxId(id) { return String(id).indexOf(GPX_PREFIX) === 0; }
    function gpxId(text) {
        var h = 5381;
        for (var i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
        return GPX_PREFIX + (h >>> 0).toString(36) + "-" + text.length.toString(36);
    }
    function storeGpx(id, api) {
        var list;
        try { list = JSON.parse(localStorage.getItem(GPX_LIST_KEY) || "[]"); } catch (e) { list = []; }
        list = [id].concat(list.filter(function (x) { return x !== id; }));
        list.slice(GPX_KEEP).forEach(function (old) { try { localStorage.removeItem("rf-" + old); } catch (e) { /* 무시 */ } });
        localStorage.setItem("rf-" + id, JSON.stringify(api));   // 공간이 모자라면 여기서 던집니다(부르는 쪽이 알림)
        localStorage.setItem(GPX_LIST_KEY, JSON.stringify(list.slice(0, GPX_KEEP)));
    }
    function storedGpx(id) {
        try {
            var j = JSON.parse(localStorage.getItem("rf-" + id) || "null");
            if (j) return Promise.resolve(j);
        } catch (e) { /* 아래로 */ }
        return Promise.reject(new Error("이 기기에 그 GPX 가 없습니다. 📂 GPX 열기로 다시 여세요."));
    }

    var GPX_JOIN_M = 60;   // 구간(trk · trkseg) 끝끼리 이 안이면 이어진 길

    /**
     * 순수 함수 - 여러 구간을 한 줄로. 가장 긴 구간에서 시작해 끝이 GPX_JOIN_M 안에 닿는 구간만(필요하면 뒤집어) 붙입니다.
     * 떨어진 구간(옆 가지 · 다른 날 기록)은 뺍니다 - 다 이으면 빈 곳이 곧은 선으로 지도에 그려지고 거리에도 들어갑니다
     * (komount 돌산 4: trk 3개, 빈 곳 241m · 1,396m - 배치는 1.75km, 다 이으면 3.67km).
     */
    function joinSegments(segs) {
        if (!segs.length) return [];
        var len = function (s) { var d = 0; for (var i = 1; i < s.length; i++) d += distM(s[i - 1][0], s[i - 1][1], s[i][0], s[i][1]); return d; };
        var rest = segs.slice().sort(function (a, b) { return len(b) - len(a); });
        var line = rest.shift().slice();
        for (;;) {
            var best = null;
            rest.forEach(function (s, k) {
                var h = line[0], t = line[line.length - 1], a = s[0], z = s[s.length - 1];
                [[distM(t[0], t[1], a[0], a[1]), "tail", false], [distM(t[0], t[1], z[0], z[1]), "tail", true],
                 [distM(h[0], h[1], z[0], z[1]), "head", false], [distM(h[0], h[1], a[0], a[1]), "head", true]].forEach(function (o) {
                    if (o[0] <= GPX_JOIN_M && (!best || o[0] < best.d)) best = { k: k, d: o[0], at: o[1], rev: o[2] };
                });
            });
            if (!best) break;
            var s = rest.splice(best.k, 1)[0].slice();
            if (best.rev) s.reverse();
            line = best.at === "tail" ? line.concat(s) : s.concat(line);
        }
        return line;
    }

    // 2026-10-09 점검: 남이 준 파일이라 크기 · 지점 수에 한도(지점마다 모든 점을 훑어서, 지점이 아주 많으면 화면이 멈춤)
    var GPX_MAX_CHARS = 30 * 1024 * 1024, GPX_MAX_WPT = 1000;
    function gpxToApi(text, fileName) {
        if (String(text || "").length > GPX_MAX_CHARS) throw new Error("GPX 파일이 너무 큽니다(30MB 까지).");
        var doc = new DOMParser().parseFromString(String(text || ""), "application/xml");
        var root = doc.documentElement;
        if (!root || (root.localName || root.nodeName) !== "gpx" || doc.getElementsByTagName("parsererror").length) {
            throw new Error("GPX 파일이 아닙니다.");
        }
        function kids(el, name) {
            var out = [];
            if (!el) return out;
            for (var n = el.firstElementChild; n; n = n.nextElementSibling) if ((n.localName || n.nodeName) === name) out.push(n);
            return out;
        }
        function first(el, name) { return kids(el, name)[0] || null; }
        function txt(el) { var t = el && el.textContent != null ? el.textContent.trim() : ""; return t === "" ? null : t; }
        function numOf(s) { var v = s == null || String(s).trim() === "" ? NaN : Number(s); return v; }
        function valid(lat, lon) { return isFinite(lat) && isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 && !(lat === 0 && lon === 0); }
        function point(el) {
            var lat = numOf(el.getAttribute("lat")), lon = numOf(el.getAttribute("lon")), e = numOf(txt(first(el, "ele")));
            return valid(lat, lon) ? [lat, lon, isFinite(e) ? e : null] : null;
        }
        var segs = [];
        kids(root, "trk").forEach(function (t) { kids(t, "trkseg").forEach(function (s) {
            var seg = [];
            kids(s, "trkpt").forEach(function (p) { var q = point(p); if (q) seg.push(q); });
            if (seg.length) segs.push(seg);
        }); });
        if (!segs.length) kids(root, "rte").forEach(function (r) {
            var seg = [];
            kids(r, "rtept").forEach(function (p) { var q = point(p); if (q) seg.push(q); });
            if (seg.length) segs.push(seg);
        });
        var raw = joinSegments(segs);
        if (raw.length < 2) throw new Error("GPX 에 경로 점이 2개보다 적습니다(trk · rte).");
        // 솎기 - CourseMath.thin 과 같은 규칙
        var pts = [raw[0]], kept = raw[0], last = raw.length - 1;
        for (var i = 1; i < last; i++) {
            if (distM(kept[0], kept[1], raw[i][0], raw[i][1]) >= GPX_SPACING_M) { pts.push(raw[i]); kept = raw[i]; }
        }
        if (pts.length > 1 && distM(kept[0], kept[1], raw[last][0], raw[last][1]) < GPX_SPACING_M / 2) pts[pts.length - 1] = raw[last];
        else pts.push(raw[last]);
        var points = [], d = 0;
        pts.forEach(function (p, k) {
            if (k) d += distM(pts[k - 1][0], pts[k - 1][1], p[0], p[1]);
            points.push([p[1], p[0], p[2] == null ? null : Math.round(p[2] * 10) / 10, Math.round(d)]);
        });
        var pois = [];
        kids(root, "wpt").slice(0, GPX_MAX_WPT).forEach(function (w) {
            var lat = numOf(w.getAttribute("lat")), lon = numOf(w.getAttribute("lon")), nm = txt(first(w, "name"));
            if (nm && nm.length > 80) nm = nm.slice(0, 80);
            if (!valid(lat, lon) || nm == null) return;
            var best = 0, bd = Infinity;
            points.forEach(function (p, k) { var x = distM(lat, lon, p[1], p[0]); if (x < bd) { bd = x; best = k; } });
            var e = numOf(txt(first(w, "ele")));
            pois.push({ name: nm, lat: lat, lon: lon, ele_m: isFinite(e) ? e : null, dist_m: points[best][3], off_route_m: Math.round(bd) });
        });
        pois.sort(function (a, b) { return a.dist_m - b.dist_m; });
        pois.forEach(function (p, k) { p.seq = k + 1; });
        var name = txt(first(first(root, "metadata"), "name")) || txt(first(first(root, "trk"), "name")) || txt(first(first(root, "rte"), "name"))
            || String(fileName || "GPX").replace(/\.gpx$/i, "");
        var type = (txt(first(first(root, "trk"), "type")) || "").toLowerCase();
        var kind = /bik|cycl|자전거|ride/.test(type) ? "bike" : /walk|걷기/.test(type) ? "walk" : "hike";
        // 요약 칸(서버 코스와 같은 이름) - 목록 · 코스 미리보기 거리 줄이 씁니다(없으면 "-km · 약 NaN분")
        var up = 0, down = 0, ref = null, lo = null, hi = null;
        points.forEach(function (p) {
            var e = p[2];
            if (e == null) return;
            lo = lo == null ? e : Math.min(lo, e);
            hi = hi == null ? e : Math.max(hi, e);
            // GPS 고도 흔들림은 3m 넘게 바뀔 때만 셉니다
            if (ref == null) ref = e;
            else if (e - ref >= 3) { up += e - ref; ref = e; }
            else if (ref - e >= 3) { down += ref - e; ref = e; }
        });
        var a = pts[0], z = pts[pts.length - 1];
        var course = { name: name, kind: kind, distance_m: points[points.length - 1][3], point_cnt: points.length,
                       ascent_m: hi == null ? null : Math.round(up), descent_m: hi == null ? null : Math.round(down),
                       ele_min_m: lo == null ? null : Math.round(lo), ele_max_m: hi == null ? null : Math.round(hi),
                       start_lat: a[0], start_lon: a[1], end_lat: z[0], end_lon: z[1] };
        return { course: course, points: points, pois: pois };
    }

    /**
     * 누적 오르막(m) - 남은 오르막을 빨리 구하려고 미리 셉니다. 배치(CourseMath.elevation, course.ascentThresholdM 5m)와 같게
     * 5m 넘게 바뀔 때만 셉니다 - 2026-10-12 PC: 노선 안내도 "오르막 1,012m"(DB) · 따라가기 "남은 오르막 1,191m"(잔 오르내림까지 더함)이 달랐음.
     */
    var ASCENT_STEP_M = 5;
    function cumAscent(ele) {
        var asc = [0], ref = null, up = 0;
        for (var i = 0; i < ele.length; i++) {
            var e = ele[i];
            if (e != null) {
                if (ref == null) ref = e;
                else if (e - ref >= ASCENT_STEP_M) { up += e - ref; ref = e; }
                else if (ref - e >= ASCENT_STEP_M) ref = e;
            }
            if (i > 0) asc.push(up);
        }
        return asc;
    }

    /**
     * 거리 재기(2026-11-22 홍TV님 - 램블러 플러스 전용 "직선거리 · 경로거리"): 지도에 찍은 점들(pts [{lat, lon}]) 사이를 stepM 마다 나눈 점(높이를 물을 자리).
     * 점은 많아도 maxN 개까지(stepM 을 늘림). 순수 함수.
     */
    function measureSamples(pts, stepM, maxN) {
        var total = 0, i;
        for (i = 1; i < pts.length; i++) total += distM(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
        if (maxN && total / stepM > maxN) stepM = total / maxN;
        var out = pts.length ? [{ lat: pts[0].lat, lon: pts[0].lon }] : [];
        for (i = 1; i < pts.length; i++) {
            var a = pts[i - 1], b = pts[i], d = distM(a.lat, a.lon, b.lat, b.lon), n = Math.max(1, Math.ceil(d / stepM));
            for (var k = 1; k <= n; k++) out.push({ lat: a.lat + (b.lat - a.lat) * k / n, lon: a.lon + (b.lon - a.lon) * k / n });
        }
        return out;
    }

    /**
     * 순수 함수 - 거리 재기 높이를 읽을 지형 타일 줌: 타일 한 칸(256px 의 한 점)이 나눈 점 간격(stepM)의 절반쯤 되는 가장 낮은 줌, maxZ 까지.
     * 긴 거리(나라 전체에서 200km)를 재도 타일 수백 장을 받지 않게(2026-11-22 화면 확인 - z12 타일을 점마다 받아 오르막이 한참 안 나왔음).
     */
    function measureZoom(stepM, lat, maxZ) {
        var px = 40075016.7 * Math.cos(lat * Math.PI / 180) / 256;   // 줌 0 의 한 점(m)
        var z = Math.ceil(Math.log(px / Math.max(1, stepM / 2)) / Math.LN2);
        return Math.max(0, Math.min(maxZ, z));
    }

    /**
     * 순수 함수 - 거리 재기 값: line 처음 → 끝 직선(m), path 찍은 차례대로 이은 거리(m), up 이은 길의 오르막(m - 나눈 점 높이 eles 로 cumAscent, 5m 넘게 바뀔 때만 -
     * 코스 오르막과 같은 셈. 높이를 하나도 모르면 null), down 내리막(같은 셈을 거꾸로).
     */
    function measureSum(pts, eles) {
        var path = 0, i;
        for (i = 1; i < pts.length; i++) path += distM(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
        var line = pts.length > 1 ? distM(pts[0].lat, pts[0].lon, pts[pts.length - 1].lat, pts[pts.length - 1].lon) : 0;
        var known = (eles || []).some(function (e) { return e != null; });
        var up = known ? cumAscent(eles)[eles.length - 1] : null, down = known ? cumAscent(eles.slice().reverse())[eles.length - 1] : null;
        return { line: line, path: path, up: up, down: down };
    }

    /** 순수 함수 - 코스 이름을 거꾸로: "송산 · 들머리 → 정상" → "송산 · 정상 → 들머리". 화살표가 없으면 "(거꾸로)" 를 붙입니다. */
    function reverseName(name) {
        name = name || "";
        var a = name.indexOf(" → ");
        // "무등산 · 가에서" ↔ "무등산 · 가까지"(이은 구간의 첫 · 끝 조각 이름 - 거꾸로 이어도 처음 · 끝 이름이 남게)
        var one = a < 0 && /^(.*?)(\S+?)(에서|까지)$/.exec(name);
        if (one) return one[1] + one[2] + (one[3] === "에서" ? "까지" : "에서");
        // 국가숲길 "지리산둘레길 가탄-송정" → "지리산둘레길 송정-가탄"(2026-10-12 PC: "(거꾸로)" 대신)
        var ab = a < 0 && /^(.*?)([가-힣]+)-([가-힣]+)(\s*\)?\s*)$/.exec(name);
        if (ab) return ab[1] + ab[3] + "-" + ab[2] + ab[4];
        // 2026-10-23 지리산: 두 번 뒤집으면 "(거꾸로) (거꾸로)" 가 붙었음 - 떼어 원래 이름으로
        if (a < 0) return / \(거꾸로\)$/.test(name) ? name.slice(0, -6) : name + " (거꾸로)";
        var dot = name.lastIndexOf(" · ", a);
        var head = dot >= 0 ? name.slice(0, dot + 3) : "";
        return head + name.slice(head.length).split(" → ").reverse().join(" → ");
    }

    /**
     * 코스를 거꾸로(끝 → 처음) - 올라가다 되돌아 내려올 때 그 길로 안내하려고. 이름표 · 갈림길 거리도 뒤집습니다.
     * c.rev 는 원래 방향인지(저장한 산행을 이어 갈 때 다시 뒤집으려고).
     */
    function reverseCourse(c) {
        // 위치표지 · 공식 정보는 자리(좌표)로 쓰므로 그대로, 위험지역 · 조망점은 길 위 거리를 뒤집음(shiftSpots - 알림이 그 거리로 울림)
        var T = c.total, r = { id: c.id, rev: !c.rev, markers: [], lon: c.lon.slice().reverse(), lat: c.lat.slice().reverse(),
                               ele: c.ele.slice().reverse(), total: T, signs: c.signs || [],
                               spots: shiftSpots(c.spots, function (d) { return T - d; }, 0, T), info: c.info || null, parts: c.parts };
        r.course = {};
        for (var k in c.course) if (Object.prototype.hasOwnProperty.call(c.course, k)) r.course[k] = c.course[k];
        r.course.name = reverseName(c.course.name);
        // 거꾸로 걸으면 오르막 ↔ 내리막, 처음 ↔ 끝(2026-11-03 코스 점검: 3D 시간 · 난이도가 원래 방향 값이었음). 내리막을 모르면 점으로 셈한 오르막
        r.asc = cumAscent(r.ele);
        var up = c.course.ascent_m;
        r.course.ascent_m = c.course.descent_m != null ? c.course.descent_m : Math.round(r.asc[r.asc.length - 1] || 0);
        r.course.descent_m = up;
        if (c.course.start_lat != null || c.course.end_lat != null) {
            r.course.start_lat = c.course.end_lat; r.course.start_lon = c.course.end_lon;
            r.course.end_lat = c.course.start_lat; r.course.end_lon = c.course.start_lon;
        }
        r.dist = c.dist.map(function (d) { return T - d; }).reverse();
        r.pois = c.pois.map(function (p) {
            var q = {};
            for (var k2 in p) if (Object.prototype.hasOwnProperty.call(p, k2)) q[k2] = p[k2];
            q.dist_m = T - (+p.dist_m);
            return q;
        }).sort(function (a, b) { return a.dist_m - b.dist_m; });
        r.junctions = (c.junctions || []).map(function (d) { return T - d; }).sort(function (a, b) { return a - b; });
        if (c.access) r.access = c.access.map(function (p) { var q = Object.assign({}, p); q.dist_m = T - (+p.dist_m); return q; });   // 길찾기 주차장 · 정류장(fromApi)
        return r;
    }

    /*
     * 여러 구간 이어 걷기(2026-10-12 홍TV님: 지리산둘레길 위태-하동호에 덕산-위태 · 하동호-삼화실을 이어서).
     * 이은 코스 ID 는 "구간ID,구간ID~,…"(~ 는 그 구간을 거꾸로). 한 구간이면 예전처럼 그 ID 하나.
     */

    /** 순수 함수 - [{id, rev}] → 이은 코스 ID. */
    function joinId(sel) {
        return (sel || []).map(function (s) { return s.id + (s.rev ? "~" : ""); }).join(",");
    }

    /**
     * 순수 함수 - 이은 코스 ID → [{id, rev, base, r0, r1, from, to}]. 이은 것도 자른 것도 아니면 null.
     * 구간 하나는 "코스ID" 또는 자른 구간 "코스ID@0.1234-0.5678:노고단고개>장터목"(코스 길이의 비율 · 끝 이름 - splitTrails),
     * 뒤의 ~ 는 거꾸로. 자른 구간은 base 코스를 받아 sliceCourse 로 자름.
     */
    function parseJoinId(id) {
        id = String(id || "");
        if (id.indexOf(",") < 0 && id.indexOf("@") < 0) return null;
        return id.split(",").filter(Boolean).map(function (s) {
            var rev = /~$/.test(s), one = rev ? s.slice(0, -1) : s;
            var m = /^([^@]+)@([0-9.]+)-([0-9.]+)(?::([^>]*)>(.*))?$/.exec(one);
            return m ? { id: one, rev: rev, base: m[1], r0: +m[2], r1: +m[3], from: m[4] || null, to: m[5] || null }
                : { id: one, rev: rev, base: one, r0: null, r1: null, from: null, to: null };
        });
    }

    /**
     * 순수 함수 - 탐방로를 다른 탐방로 끝이 닿는 곳(갈림길)에서 잘라 작은 구간으로(2026-10-12 홍TV님: 주능선 노고단고개 → 천왕봉 25km 를
     * 장터목 · 세석에서 갈라지는 탐방로와 이어 고를 수 있게). trails: [{id, name, coords, distance_m, ascent_m}], flips: routeFlips.
     * 끝에서 150m 안 · 갈림길끼리 150m 안은 자르지 않음. 자른 구간 id 는 "코스ID@비율-비율:처음>끝", 이름은 "무리 · 처음 → 끝", 오르막은 모름(null).
     */
    /**
     * 순수 함수 - 이 이름을 붙여도 되는 거리(m). 봉우리 · 정상은 한 점이라 120m, 그 밖(고개 · 대피소 · 마을)은 제한 없음(부르는 쪽 한도).
     * 2026-10-13 홍TV님: 정상 291m 아래(산림청 제석봉 코스 조각 끝)가 "천왕봉" 이 되어 깃발이 "도착 천왕봉" 이었음.
     */
    function peakNearM(name) {
        var n = String(name || "").replace(/\s+/g, "").replace(/\(.*\)$/, "");   // "남대봉 (망경봉)"
        if (/(전망대|쉼터)$/.test(n)) return Infinity;
        // 성문 · 바위문(통천문 · 개천문 · 대남문)도 한 점 - 지리산 정상 아래 갈림길이 263m 떨어진 "통천문" 이 됐음
        return /(봉|정상|오름|대)$/.test(n) ? 120 : /문$/.test(n) ? 150 : Infinity;
    }

    function splitTrails(trails, flips, nearM, poiNames) {
        // near 150m - 대피소가 능선에서 조금 떨어짐(음정 → 벽소령 끝 129m). MIN_M 300m - 짧은 조각은 처음 화면에서 10px 도 안 돼
        // 누를 수 없었음(2026-10-12 PC: 북한산 300m 안 34개) - 끝에서 · 갈림길끼리 이만큼 안은 자르지 않음
        // 갈림길끼리는 JOIN_M(100m) 안만 하나로 - 300m 로 합치면 북한산 대동문 · 보국문처럼 가까운 두 갈림길이 하나가 되어 길이 끊겼음(2026-10-12)
        var near = nearM == null ? 150 : nearM, MIN_M = 300, JOIN_M = 100, out = [];
        var ends = (trails || []).map(function (t) {
            var e = routeEnds(t.name), f = flips && flips[t.id];
            // 국립공원 "성판악 탐방로" · "관음사 탐방로" 는 들머리 이름(2026-10-12 홍TV님: 성판악탐방안내소 → … → 백록담)
            var head = !e.from && !e.to && /^(.+?)\s*탐방로$/.exec(nameParts(t.name).route);
            if (head) e = { from: head[1], to: null };
            return { a: t.coords[0], z: t.coords[t.coords.length - 1], an: f ? e.to : e.from, zn: f ? e.from : e.to };
        });
        (trails || []).forEach(function (t, ti) {
            var c = t.coords, cum = [0];
            for (var i = 1; i < c.length; i++) cum.push(cum[i - 1] + distM(c[i - 1][1], c[i - 1][0], c[i][1], c[i][0]));
            var total = cum[cum.length - 1], cuts = [];
            ends.forEach(function (u, ui) {
                if (ui === ti || trails[ui].id === t.id) return;
                [[u.a, u.an], [u.z, u.zn]].forEach(function (pn) {
                    var best = -1, bd = near;
                    for (var k = 0; k < c.length; k++) {
                        var d = distM(pn[0][1], pn[0][0], c[k][1], c[k][0]);
                        if (d < bd) { bd = d; best = k; }
                    }
                    if (best < 0 || cum[best] < MIN_M || cum[best] > total - MIN_M) return;
                    cuts.push({ k: best, name: pn[1] });
                });
            });
            cuts.sort(function (x, y) { return x.k - y.k; });
            var kept = [];
            cuts.forEach(function (x) {
                var prev = kept[kept.length - 1];
                if (prev && cum[x.k] - cum[prev.k] < JOIN_M) { if (!prev.name) prev.name = x.name; return; }
                kept.push(x);
            });
            if (!kept.length || !total || t.merged || t.nocut) { out.push(t); return; }   // 이은 구간(mergeBare)은 자르지 않음 - 따라가기가 자를 수 없음
            var e = ends[ti], g = nameParts(t.name).group || "", title = nameParts(t.name).route;
            // 갈림길 이름을 모르면("동엽령코스" · "성판악 탐방로" 처럼 이름에 출발 · 도착이 없는 탐방로 끝) 300m 안 다른 탐방로의 이름 있는 끝에서
            var named = function (k) {
                var best = null, bd = 300;
                ends.forEach(function (u) {
                    [[u.a, u.an], [u.z, u.zn]].forEach(function (pn) {
                        // "삼거리" · "갈림길" 은 어디인지 모름(2026-10-12 PC: 지리산 "대원교 → 삼거리")
                        if (!pn[1] || /^(삼거리|갈림길|사거리|정상)$/.test(pn[1])) return;
                        var d = distM(pn[0][1], pn[0][0], c[k][1], c[k][0]);
                        if (d < bd) { bd = d; best = d > peakNearM(pn[1]) ? null : pn[1]; }
                    });
                });
                return best;
            };
            // 그 탐방로 자신의 이름표(api/course 의 pois - 이름에 출발 · 도착이 없는 "종주코스" · "성판악 탐방로" 만 받아 옴, 2026-10-12 홍TV님:
            // 덕유산 종주코스 향적봉 · 중봉 · 백암봉 · 동엽령 …, 성판악 속밭대피소 · 진달래밭대피소 …) - 갈림길은 300m, 탐방로 끝은 700m 안
            var own = function (k, lim, end) {
                var pn = poiNames && poiNames[t.id];
                if (!pn || !pn.total) return null;
                var want = cum[k] / total * pn.total, best = null, bd = lim;
                (pn.pois || []).forEach(function (q) {
                    var nm = placeName(q.name);
                    // 탐방로 끝의 "정상" 은 그 산 정상("한라산동능정상" → 한라산 정상)
                    if (end && nm === "정상" && g) nm = g.replace(/^\S+\s+(?=\S+$)/, "") + " 정상";
                    if (!nm || /^(삼각점|정상|안부\s*\d*|갈림길|삼거리|사거리|헬기장|이정표)$/.test(nm)) return;
                    var d = Math.abs(+q.dist_m - want);
                    // 탐방로 끝에서 700m 까지는 봉우리 · 정상만(산 위 끝), 그 밖 이름은 200m 안(2026-10-13 PC: 북한산 "비매칭코스" 끝 229m 앞 청봉사가 끝 이름 · 들머리가 됐음)
                    if (end && d > 200 && !isTopName(nm) && !/(정상|오름|악)$/.test(nm)) return;
                    if (d < bd) { bd = d; best = nm; }
                });
                return best;
            };
            var bounds = [{ k: 0, name: e.an, end: true }].concat(kept, [{ k: c.length - 1, name: e.zn, end: true }]);
            bounds.forEach(function (x) { if (!x.name) x.name = x.end ? own(x.k, 700, true) || named(x.k) : named(x.k) || own(x.k, 300); });
            for (var b = 0; b < bounds.length - 1; b++) {
                var s0 = bounds[b], s1 = bounds[b + 1], r0 = cum[s0.k] / total, r1 = cum[s1.k] / total;
                var from = s0.name || "", to = s1.name || "";
                // 한쪽만 아는 갈림길(탐방로 끝이 아닌 자른 자리)은 "갈림길" - "월하탄 → 갈림길"
                // 모르는 갈림길은 "갈림길", 모르는 탐방로 끝은 원래 탐방로 이름("대청봉코스(백담) → 황장폭포") - 한 탐방로 안에서 이름 방식이
                // 섞이지 않게("(1/4)" 조각 이름은 뺐음, 2026-10-12 PC)
                // "낙타봉까지" · "선정암에서" · "장불재 부근" 같은 이름은 탐방로 이름으로 쓰지 않음("낙타봉까지 → 안양산" 이 됐음 - 2026-10-13 PC)
                var plain = /(에서|까지|부근)$/.test(title) ? null : title;
                if (!from) from = s0.end ? plain || "탐방로 끝" : "갈림길";
                if (!to) to = s1.end ? plain || "탐방로 끝" : "갈림길";
                out.push({ id: t.id + "@" + r0.toFixed(4) + "-" + r1.toFixed(4) + ":" + from + ">" + to, base: t.id,
                           name: (g ? g + " · " : "") + endsText(from, to), coords: c.slice(s0.k, s1.k + 1),
                           distance_m: Math.round((cum[s1.k] - cum[s0.k]) * (+t.distance_m || total) / total), ascent_m: null });
            }
        });
        return dedupeSegs(out);
    }

    /**
     * 순수 함수 - 같은 길이 여러 벌(산림청 코스는 같은 길을 지나는 코스가 많음 · 백무동 탐방로와 주능선의 장터목 → 천왕봉)이면 하나만.
     * 처음 · 끝이 서로 150m 안(같은 방향이든 거꾸로든)이고 길이가 25% 안이면 같은 것 - 먼저 나온 것(자르지 않은 것 먼저)을 남김.
     * 2026-10-12 PC: 겹친 선을 누르면 다른 것이 잡혔음.
     */
    function dedupeSegs(segs) {
        var keep = [], d = function (p, q) { return distM(p[1], p[0], q[1], q[0]); };
        segs.slice().sort(function (x, y) { return (x.base ? 1 : 0) - (y.base ? 1 : 0); }).forEach(function (s) {
            var a = s.coords[0], z = s.coords[s.coords.length - 1], L = +s.distance_m || 0;
            var same = keep.some(function (k) {
                var ka = k.coords[0], kz = k.coords[k.coords.length - 1], kl = +k.distance_m || 0;
                // 150m - 자른 자리가 탐방로마다 조금 다름(장터목 → 천왕봉 1,361m · 1,464m 가 하나로 안 됐음 - 2026-10-12 PC)
                var ends = (d(a, ka) < 150 && d(z, kz) < 150) || (d(a, kz) < 150 && d(z, ka) < 150);
                return ends && Math.abs(L - kl) <= 0.25 * Math.max(L, kl, 1);   // 25% - 같은 길 두 벌(설악산 중청봉 → 대청봉 550 · 436m)
            });
            if (!same) keep.push(s);
        });
        // 원래 차례대로(그리는 차례 · 테스트가 보는 차례)
        return segs.filter(function (s) { return keep.indexOf(s) >= 0; });
    }

    /**
     * 순수 함수 - 이름 없는 탐방로 조각(무등산 knps-pg… 103개가 모두 "무등산" - 2026-10-12 홍TV님: 무등산도 확인)을 갈림길 사이 한 구간으로 잇고
     * 이름을 붙입니다. 두 조각만 만나는 점(갈림길이 아님)은 지나서 이음. 끝 이름은 places(탐방 안내도 지명) 가운데 가까운 것
     * (갈림길 300m · 막다른 끝 600m), 없으면 "갈림길" · "탐방로 끝". 이은 구간 id 는 이은 코스 ID(첫 조각에 처음 이름, 끝 조각에 끝 이름 -
     * 따라가기 제목), 하나뿐이면 "코스ID@0.0000-1.0000:처음>끝". 이름 있는 탐방로는 그대로.
     */
    function mergeBare(trails, places) {
        var bare = [], out = [], d = function (p, q) { return distM(p[1], p[0], q[1], q[0]); };
        (trails || []).forEach(function (t) {
            // 이름이 산 이름뿐인 조각만(무등산 knps-pg "무등산") - "덕유산 · 종주코스" 같은 공식 탐방로까지 잇던 것(2026-10-12 PC)
            // 공단 2017 자료의 이름 없는 조각(knps-pg…)은 배치가 끝 이름을 붙여도("무등산 · 군왕봉까지") 조각이라 이어 붙임(2026-10-13 PC)
            var piece = /^knps-pg/.test(String(t.id));
            if ((String(t.name || "").indexOf(" · ") >= 0 && !piece) || !t.coords || t.coords.length < 2) out.push(t); else bare.push(t);
        });
        if (!bare.length) return out;
        var nodes = [], node = function (p) {
            for (var i = 0; i < nodes.length; i++) if (d(p, nodes[i].p) < 30) return i;
            nodes.push({ p: p, inc: [] });
            return nodes.length - 1;
        };
        bare.forEach(function (t, i) {
            t._a = node(t.coords[0]); t._z = node(t.coords[t.coords.length - 1]);
            nodes[t._a].inc.push(i); nodes[t._z].inc.push(i);
        });
        var nameAt = function (n) {
            var deg = nodes[n].inc.length, best = null, bd = Infinity;
            (places || []).forEach(function (pl) {
                var nm = placeName(pl.name);
                if (!nm || /^(삼각점|정상|갈림길|삼거리|사거리|헬기장|이정표)$/.test(nm)) return;
                var x = d([+pl.lon, +pl.lat], nodes[n].p);
                if (x < bd) { bd = x; best = nm; }
            });
            if (best && bd < (deg === 1 ? 600 : 300)) return best;
            // 가까이 없으면 1.5km 안 지명 쪽("큰암산 쪽 갈림길") - "갈림길 → 갈림길" 만으로는 어디인지 모름
            var kind = deg === 1 ? "끝" : "갈림길";
            return best && bd < 1500 ? best + " 쪽 " + kind : (deg === 1 ? "탐방로 끝" : "갈림길");
        };
        var used = {}, chains = [];
        var walk = function (n, i) {
            var parts = [], cur = n;
            while (i != null && !used[i]) {
                used[i] = true;
                var t = bare[i], rev = t._a !== cur;
                parts.push({ t: t, rev: rev });
                cur = rev ? t._a : t._z;
                var inc = nodes[cur].inc;
                i = inc.length === 2 ? (inc[0] === bare.indexOf(t) && inc[1] !== inc[0] ? inc[1] : inc[0]) : null;
            }
            chains.push({ parts: parts, a: n, z: cur });
        };
        nodes.forEach(function (nd, n) { if (nd.inc.length !== 2) nd.inc.forEach(function (i) { if (!used[i]) walk(n, i); }); });
        bare.forEach(function (t, i) { if (!used[i]) walk(t._a, i); });   // 갈림길 없는 고리
        chains.forEach(function (ch) {
            // 끝 이름: 그 조각 이름의 처음 · 끝(배치가 붙인 이름 - 무등산 · 군왕봉까지) 먼저, 없으면 지명
            var own = function (p, atStart) {
                var e = routeEnds(p.t.name);
                return atStart ? (p.rev ? e.to : e.from) : (p.rev ? e.from : e.to);
            };
            var fp = ch.parts[0], lp = ch.parts[ch.parts.length - 1];
            var A = own(fp, true) || nameAt(ch.a), B = own(lp, false) || nameAt(ch.z), g = nameParts(bare[0].name).group || bare[0].name, coords = [], L = 0;
            ch.parts.forEach(function (p) {
                var c = p.rev ? p.t.coords.slice().reverse() : p.t.coords;
                coords = coords.concat(coords.length ? c.slice(1) : c);
                L += +p.t.distance_m || 0;
            });
            var id;
            if (ch.parts.length === 1) {
                var one = ch.parts[0];
                id = one.t.id + "@0.0000-1.0000:" + (one.rev ? B + ">" + A : A + ">" + B);
                coords = one.t.coords;   // 하나면 원래 방향 그대로(이름도 그 방향으로)
                if (one.rev) { var x = A; A = B; B = x; }
            } else {
                // 이름은 그 조각 선이 그려진 방향으로 적음(선 처음 = 에서, 선 끝 = 까지) - 거꾸로 걷는 조각은 뒤집으면 맞게 바뀜
                id = joinId(ch.parts.map(function (p, k) {
                    var at = function (nm, walkStart) { return walkStart !== p.rev ? nm + ">" : ">" + nm; };
                    var lab = k === 0 ? "@0.0000-1.0000:" + at(A, true) : k === ch.parts.length - 1 ? "@0.0000-1.0000:" + at(B, false) : "";
                    return { id: p.t.id + lab, rev: p.rev };
                }));
            }
            out.push({ id: id, name: g + " · " + endsText(A, B), coords: coords, distance_m: Math.round(L), ascent_m: ch.parts.length === 1 ? ch.parts[0].t.ascent_m : null, merged: true });
        });
        bare.forEach(function (t) { delete t._a; delete t._z; });
        return out;
    }

    /**
     * 순수 함수 - 공단 탐방로(trails)에 빠진 길을 다른 자료 등산 코스(others - /api/park 의 others)로 메웁니다(2026-10-12 홍TV님:
     * 설악산 소공원 → 비선대 → 천불동이 공단 자료에 없어 원점회귀를 못 만듦, 지도가 비어 보임).
     * 다른 코스에서 공단 탐방로와 FAR_M 넘게 떨어진 점이 이어진 부분만 떼어(양 끝 한 점씩 붙여 공단 탐방로에 닿게), 양 끝이 공단 탐방로에 닿거나
     * 한 끝은 닿고 다른 끝이 들머리(heads · 코스 끝) 둘레면 씀. 300m 안은 뺌, 같은 자리 · 같은 길이는 하나(dedupeSegs).
     * → [{id: "다른코스ID@비율-비율:처음>끝", base, name: "공원 · 처음 → 끝", coords, distance_m, ascent_m: null, extra: true, nocut: true}]
     * 끝 이름은 places · heads 가운데 300m 안 가까운 것, 없으면 "갈림길"(코스 끝이면 그 코스 이름의 처음 · 끝).
     */
    function gapFill(trails, others, places, heads, park) {
        var FAR_M = 120, MIN_M = 300, d = function (p, q) { return distM(p[1], p[0], q[1], q[0]); };
        if (!others || !others.length || !trails || !trails.length) return [];
        var grid = {}, cell = function (p) { return Math.round(p[0] * 300) + "," + Math.round(p[1] * 300); };
        trails.forEach(function (t) { t.coords.forEach(function (p) { (grid[cell(p)] = grid[cell(p)] || []).push(p); }); });
        var nearKnps = function (p, lim) {
            var cx = Math.round(p[0] * 300), cy = Math.round(p[1] * 300);
            for (var dx = -2; dx <= 2; dx++) for (var dy = -2; dy <= 2; dy++) {
                var g = grid[(cx + dx) + "," + (cy + dy)];
                if (g) for (var i = 0; i < g.length; i++) if (d(p, g[i]) < lim) return true;
            }
            return false;
        };
        var knpsD = function (p) {   // 가까운 공단 탐방로 점까지(m) - 둘레 칸에 없으면 아주 큼
            var cx = Math.round(p[0] * 300), cy = Math.round(p[1] * 300), best = Infinity;
            for (var dx = -2; dx <= 2; dx++) for (var dy = -2; dy <= 2; dy++) {
                var g = grid[(cx + dx) + "," + (cy + dy)];
                if (g) for (var i = 0; i < g.length; i++) best = Math.min(best, d(p, g[i]));
            }
            return best;
        };
        // 점이 닿은 공단 탐방로와 그 탐방로 위 거리(처음부터 m) - 같은 탐방로 옆을 나란히 그린 선을 거르려고
        var tcum = trails.map(function (t) { var cu = [0]; for (var i = 1; i < t.coords.length; i++) cu.push(cu[i - 1] + d(t.coords[i - 1], t.coords[i])); return cu; });
        var onTrail = function (p) {
            var best = null, bd = 200;
            trails.forEach(function (t, ti) { t.coords.forEach(function (q, k) { var x = d(p, q); if (x < bd) { bd = x; best = { t: ti, at: tcum[ti][k] }; } }); });
            return best;
        };
        var named = (places || []).concat(heads || []);
        var nameAt = function (p) {
            var best = null, bd = 300;
            named.forEach(function (pl) {
                var nm = placeName(pl.name);
                if (!nm || /^(삼각점|정상|갈림길|삼거리|사거리|헬기장|이정표)$/.test(nm)) return;
                var x = d(p, [+pl.lon, +pl.lat]);
                // 가장 가까운 것이 먼 봉우리면 이름 없이(그 뒤 다른 이름을 붙이지 않음 - 치악산 남대봉 237m · 남대봉안전센터 239m)
                if (x < bd) { bd = x; best = x > peakNearM(nm) ? null : nm; }
            });
            return best;
        };
        var nearHead = function (p) { return (heads || []).some(function (h) { return d(p, [+h.lon, +h.lat]) < 500; }); };
        // 100대 명산 정상(/api/park 의 summit 이름표) - 정상까지 가는 짧은 막다른 길도 씀(2026-10-30 홍TV님: 북한산 위문 → 백운대 250m 가 300m 미만 · 막다른 길이라 빠졌음)
        var tops = (places || []).filter(function (p) { return p.summit; });
        var nearTop = function (p) { return tops.some(function (t) { return d(p, [+t.lon, +t.lat]) < 80; }); };
        var out = [];
        others.forEach(function (o) {
            var c = o.coords;
            if (!c || c.length < 3) return;
            var cum = [0];
            for (var i = 1; i < c.length; i++) cum.push(cum[i - 1] + d(c[i - 1], c[i]));
            var total = cum[cum.length - 1], far = c.map(function (p) { return !nearKnps(p, FAR_M); }), e = routeEnds(o.name), prevEnd = -1;
            for (var a = 0; a < c.length; a++) {
                if (!far[a]) continue;
                var b = a;
                while (b + 1 < c.length && far[b + 1]) b++;
                var i0 = Math.max(0, a - 1), i1 = Math.min(c.length - 1, b + 1);
                // 양 끝을 공단 탐방로에 가장 가까운 점까지 늘림(가까운 구간 안에서) - 120m 밖부터 그리면 공단 선이 끝나는 곳에서 틈이 보였음(2026-10-30 숨은벽)
                var nextFar = b + 1;
                while (nextFar < c.length && !far[nextFar]) nextFar++;
                // 25m 안에 닿으면 멈춤 · 최대 150m(그 너머는 공단 선과 나란한 길이라 덮지 않음)
                var a0 = i0, b1 = i1;
                for (var k0 = i0 - 1, best0 = knpsD(c[i0]); best0 > 25 && k0 > prevEnd && k0 >= 0 && cum[a0] - cum[k0] <= 150; k0--) { var x0 = knpsD(c[k0]); if (x0 < best0) { best0 = x0; i0 = k0; } }
                for (var k1 = i1 + 1, best1 = knpsD(c[i1]); best1 > 25 && k1 < nextFar && k1 < c.length && cum[k1] - cum[b1] <= 150; k1++) { var x1 = knpsD(c[k1]); if (x1 < best1) { best1 = x1; i1 = k1; } }
                prevEnd = b;
                var attA = a > 0, attB = b < c.length - 1;   // 앞 · 뒤 점이 공단 탐방로 둘레
                var headA = !attA && (nearHead(c[0]) || nearTop(c[0])), headB = !attB && (nearHead(c[c.length - 1]) || nearTop(c[c.length - 1]));
                var top = false;
                for (var k = i0; k <= i1 && !top; k++) top = nearTop(c[k]);
                a = b;
                if (!((attA && attB) || (attA && headB) || (attB && headA))) continue;
                if (cum[i1] - cum[i0] < (top ? 30 : MIN_M) || !total) continue;
                // 양 끝이 같은 공단 탐방로에 닿고 그 사이 공단 길이와 비슷하면(0.6 ~ 1.6배) 같은 길을 옆에 나란히 그린 것 - 뺌
                // (2026-10-13: 설악산 "대청봉 → 중청봉 → 대청봉" 같은 가짜 고리가 생겼음)
                var ta = onTrail(c[i0]), tb = onTrail(c[i1]);
                if (ta && tb && ta.t === tb.t && !top) {   // 정상으로 가는 막다른 길은 공단 선 끝 옆이라 나란해 보여도 씀(2026-10-30: 위문 → 백운대가 걸러졌음)
                    var along = Math.abs(tb.at - ta.at), run = cum[i1] - cum[i0];
                    if (along > 0.6 * run && along < 1.6 * run) continue;
                }
                var from = nameAt(c[i0]) || (i0 === 0 && e.from) || "갈림길", to = nameAt(c[i1]) || (i1 === c.length - 1 && e.to) || "갈림길";
                var r0 = cum[i0] / total, r1 = cum[i1] / total;
                out.push({ id: o.id + "@" + r0.toFixed(4) + "-" + r1.toFixed(4) + ":" + from + ">" + to, base: o.id,
                           name: (park ? park + " · " : "") + endsText(from, to), coords: c.slice(i0, i1 + 1),
                           distance_m: Math.round(cum[i1] - cum[i0]), ascent_m: null, extra: true, nocut: true });
            }
        });
        return dedupeSegs(out);
    }

    /** 순수 함수 - 고른 구간 안에 이은 구간(mergeBare)이 있으면 풀어서 코스 조각 차례로(거꾸로면 차례 · ~ 도 뒤집음). */
    function flattenSel(sel) {
        var out = [];
        (sel || []).forEach(function (s) {
            var parts = s.id.indexOf(",") >= 0 ? parseJoinId(s.id) : null;
            if (!parts) { out.push(s); return; }
            (s.rev ? reverseSel(parts) : parts).forEach(function (p) { out.push({ id: p.id, rev: p.rev }); });
        });
        return out;
    }

    /*
     * 산의 입산 · 통제 안내(data/park-notes.json - 2026-10-12 한라산: 하절기 4~9월 · 동절기 10~3월, 코스마다 통제 지점 · 시각).
     */

    /** 순수 함수 - 그날의 계절과 코스(이름들 가운데 match 가 맞는 것)의 통제 · 하산 시각. note 가 없으면 null. 달은 한국 날짜로(폰 시간대와 관계없이, 2026-11-02 홍TV님 점검). */
    function parkRules(note, names, date) {
        if (!note) return null;
        var m = new Date(date.getTime() + 9 * 3600000).getUTCMonth() + 1, season = null;
        Object.keys(note.seasons || {}).forEach(function (k) { if (note.seasons[k].indexOf(m) >= 0) season = k; });
        var c = (note.courses || []).filter(function (x) {
            var re = new RegExp(x.match);
            return (names || []).some(function (n) { return re.test(String(n || "")); });
        })[0] || null;
        var at = function (list) { return (list || []).map(function (g) { return { name: g.name, time: season ? g[season] : null }; }).filter(function (g) { return g.time; }); };
        return { season: season, open: note.open || null,
                 course: c ? { label: c.label, reserve: c.reserve || null, gates: at(c.gates), down: at(c.down) } : null };
    }

    /** 순수 함수 - parkRules → 한 줄("성판악(하절기): 성판악 입구 · 진달래밭통제소 12:30 입산 통제 · 동릉정상(백록담) 14:30 하산 · …"). */
    function rulesText(r) {
        if (!r || !r.course) return null;
        var c = r.course, parts = [];
        if (LANG === "en") {
            c.gates.forEach(function (g) { parts.push(enName(g.name) + " closes to climbers at " + g.time); });
            c.down.forEach(function (g) { parts.push("leave " + enName(g.name) + " by " + g.time); });
            if (r.open) parts.unshift("entry from " + r.open);
            return "Trail hours" + (r.season ? " (" + r.season.replace(/(\d+)월/g, "$1/").replace(/\s*~\s*/g, " - ") + ")" : "") + ": " + parts.join(" · ");
        }
        c.gates.forEach(function (g) { parts.push(g.name + " " + g.time + " 입산 통제"); });
        c.down.forEach(function (g) { parts.push(g.name + " " + g.time + " 하산"); });
        if (c.reserve) parts.push(c.reserve);
        if (r.open) parts.unshift("입산 " + r.open + "부터");
        return c.label + (r.season ? "(" + r.season + ")" : "") + ": " + parts.join(" · ");
    }

    /**
     * 순수 함수 - 지금(now) 알릴 통제 · 하산 시각: 60 · 30 · 10분 앞과 지난 때. said 에 이미 알린 열쇠가 있으면 빼고 [{key, text}].
     * 걷는 중에만 부름(따라가기). 시각은 그날 기준. 열쇠 앞에 한국 날짜("2026-10-12|in|…") - 여러 날 산행에서 이튿날 알림이 어제 알린 것으로 빠지지 않게(2026-11-02 홍TV님 점검).
     */
    function gateAlerts(r, now, said) {
        var out = [];
        if (!r || !r.course) return out;
        // 통제 · 하산 시각은 한국 시각 - 폰 시간대가 달라도(해외 폰 · 영어 손님) 한국 날짜의 그 시각으로(fireNote 와 같이, 2026-11-02 홍TV님 점검)
        var day0 = Math.floor((now + 9 * 3600000) / 86400000) * 86400000 - 9 * 3600000;
        var at = function (hm) { var p = String(hm).split(":"); return day0 + (+p[0]) * 3600000 + (+p[1]) * 60000; };
        var day = new Date(day0 + 9 * 3600000).toISOString().slice(0, 10);
        var check = function (g, kind) {
            var left = (at(g.time) - now) / 60000;
            [60, 30, 10].forEach(function (th) {
                var key = day + "|" + kind + "|" + g.name + "|" + th;
                if (left <= th && left > th - 10 && !(said && said[key]))
                    out.push({ key: key, text: LANG === "en" ? th + " minutes until " + (kind === "in" ? "the trail closes at " : "the latest descent time at ") + enName(g.name) + " (" + g.time + ")."
                        : g.name + (kind === "in" ? " 입산 통제" : " 하산 시각") + "까지 " + th + "분 남았습니다(" + g.time + ")." });
            });
            var key0 = day + "|" + kind + "|" + g.name + "|0";
            if (left <= 0 && left > -15 && !(said && said[key0]))
                out.push({ key: key0, text: LANG === "en" ? (kind === "in" ? "The trail at " + enName(g.name) + " closed at " + g.time + ". You cannot climb past it."
                    : "It is " + g.time + ", the latest descent time at " + enName(g.name) + ". Start heading down.") : g.name + (kind === "in" ? " 입산 통제 시각(" + g.time + ")이 지났습니다. 통제 지점을 지나 오를 수 없습니다."
                    : " 하산 시각(" + g.time + ")입니다. 내려가기 시작하세요.") });
        };
        r.course.gates.forEach(function (g) { check(g, "in"); });
        r.course.down.forEach(function (g) { check(g, "down"); });
        return out;
    }

    /** 순수 함수 - 처음 · 끝 이름 → "가 → 나"(같으면 "가 부근", 한쪽만이면 "가에서" · "나까지", 둘 다 없으면 ""). */
    function endsText(from, to) {
        // 같은 곳이면 "가 부근"(갈림길 · 끝처럼 어디인지 모르는 이름은 그대로 둘)
        if (LANG === "en") return from && to ? (from === to && !/(갈림길|끝)$/.test(from) ? "around " + from : from + " → " + to) : from ? "from " + from : to ? "to " + to : "";
        if (from && to) return from === to && !/(갈림길|끝)$/.test(from) ? from + " 부근" : from + " → " + to;
        if (from) return from + "에서";
        if (to) return to + "까지";
        return "";
    }

    /**
     * 순수 함수 - 코스의 r0 ~ r1(길이 비율) 부분만. 이름표 · 갈림길 · 위험지역은 그 안의 것만 거리를 당겨서(밖 위험지역은 dist_m null), 위치표지는 그대로(자리로 씀).
     * name 은 새 이름("지리산 · 노고단고개 → 장터목") - 끝 이름표는 endPois 가 이 이름으로.
     */
    function sliceCourse(c, r0, r1, name, id) {
        var d0 = Math.max(0, r0) * c.total, d1 = Math.min(1, r1) * c.total;
        // 끝은 d1 에 닿는 첫 점(점 바로 위에서 자르면 그 점까지)
        var i0 = indexAt(c, d0), j1 = indexAt(c, d1), i1 = Math.min(c.lon.length - 1, c.dist[j1] >= d1 - 0.5 ? j1 : j1 + 1), base = c.dist[i0];
        var s = { id: id || c.id, rev: false, markers: [], lon: c.lon.slice(i0, i1 + 1), lat: c.lat.slice(i0, i1 + 1), ele: c.ele.slice(i0, i1 + 1),
                  signs: c.signs || [], info: null };
        s.dist = c.dist.slice(i0, i1 + 1).map(function (d) { return d - base; });
        s.total = s.dist[s.dist.length - 1];
        s.spots = shiftSpots(c.spots, function (d) { return d - base; }, 0, s.total);
        s.pois = (c.pois || []).filter(function (p) { return !p.end && +p.dist_m >= base - 1 && +p.dist_m <= base + s.total + 1; }).map(function (p) {
            var q = {};
            for (var k in p) if (Object.prototype.hasOwnProperty.call(p, k)) q[k] = p[k];
            q.dist_m = +p.dist_m - base;
            return q;
        });
        s.junctions = (c.junctions || []).filter(function (d) { return d >= base && d <= base + s.total; }).map(function (d) { return d - base; });
        s.course = {};
        for (var k2 in c.course) if (Object.prototype.hasOwnProperty.call(c.course, k2)) s.course[k2] = c.course[k2];
        s.course.name = name || c.course.name;
        s.course.distance_m = Math.round(s.total);
        s.asc = cumAscent(s.ele);
        // 내리막 · 최고 · 최저 · 두 끝도 자른 구간 것으로(2026-11-03 코스 점검: 오르기만 하는 앞 절반에 코스 전체의 내리막 1,000m 가 남아 3D 시간 · 난이도가 틀렸음)
        var asc = s.asc[s.asc.length - 1] || 0, rg = eleRange(s);
        s.course.ascent_m = Math.round(asc);
        s.course.descent_m = descentOf(s, asc);
        s.course.ele_min_m = rg[0] == null ? null : Math.round(rg[0]);
        s.course.ele_max_m = rg[1] == null ? null : Math.round(rg[1]);
        s.course.start_lat = s.lat[0];
        s.course.start_lon = s.lon[0];
        s.course.end_lat = s.lat[s.lat.length - 1];
        s.course.end_lon = s.lon[s.lon.length - 1];
        endPois(s);
        // 길찾기 주차장 · 정류장(fromApi 의 c.access)도 같은 구간으로 - endPois 가 정리된 이름표로 덮은 뒤에(2026-11-12 점검: 자른 코스에서는 길 밖 "공영주차장" 이 빠졌음)
        if (c.access) s.access = c.access.filter(function (p) { return +p.dist_m >= base - 1 && +p.dist_m <= base + s.total + 1; }).map(function (p) {
            var q = Object.assign({}, p); q.dist_m = +p.dist_m - base; return q;
        });
        return s;
    }

    /**
     * 순수 함수 - 원점회귀 노선의 끝이 첫 구간 중간(들머리에서 조금 올라간 갈림길)에 닿으면, 첫 구간의 그 자리 → 들머리 부분을 거꾸로 더 붙임.
     * 2026-11-16 홍TV님: 지리산 중산리탐방지원센터 → 칼바위 … 위령비 → 법계교 원점회귀 - 법계교는 첫 구간 261m 자리라(splitTrails 는 끝 300m 안은
     * 자르지 않음) 따라가기 · GPX 편집 길이 법계교에서 끝나 출발 · 도착이 280m 어긋났음.
     * walk: [{id, rev}](걷는 차례), lines: {구간ID: [[경도, 위도]…]}, endName: 닿은 갈림길 이름(없으면 비움).
     * 돌려줌: 그대로이거나 끝에 {id: "코스ID@비율-비율:처음>끝", rev, m: 더한 길이} 하나를 더한 새 배열.
     */
    var LOOP_GAP_M = 30, LOOP_TOUCH_M = 50;
    function closeLoop(walk, lines, endName) {
        if (!walk || walk.length < 2) return walk;
        var f = walk[0], last = walk[walk.length - 1], L = lines[f.id], Z = lines[last.id];
        if (f.id.indexOf(",") >= 0) return walk;   // 이은 조각(무등산 mergeBare)은 비율이 앞 조각 것이 아님 - 붙이지 않음(점검 11차 A13)
        if (!L || L.length < 2 || !Z || !Z.length) return walk;
        var pts = f.rev ? L.slice().reverse() : L, end = last.rev ? Z[0] : Z[Z.length - 1], st = pts[0];
        if (distM(end[1], end[0], st[1], st[0]) < LOOP_GAP_M) return walk;
        var cum = [0], best = -1, bd = LOOP_TOUCH_M;
        for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + distM(pts[i - 1][1], pts[i - 1][0], pts[i][1], pts[i][0]));
        var total = cum[cum.length - 1];
        for (var k = 0; k < pts.length; k++) {
            var d = distM(end[1], end[0], pts[k][1], pts[k][0]);
            if (d < bd) { bd = d; best = k; }
        }
        if (best < 0 || !total || cum[best] < LOOP_GAP_M || cum[best] > total - LOOP_GAP_M) return walk;
        var m = /^([^@~]+)@([0-9.]+)-([0-9.]+)(?::([^>]*)>(.*))?$/.exec(f.id), base = m ? m[1] : f.id, r0 = m ? +m[2] : 0, r1 = m ? +m[3] : 1;
        var x = cum[best] / total * (r1 - r0), nm = String(endName || "").replace(/[>,@~:]/g, " ").trim();
        // 첫 구간을 앞으로 걸었으면 r0 → 갈림길 조각을 거꾸로(갈림길 → 들머리), 거꾸로 걸었으면 갈림길 → r1 조각을 앞으로
        var a = f.rev ? r1 - x : r0, b = f.rev ? r1 : r0 + x, headName = m ? (f.rev ? m[5] : m[4]) || "" : "";
        var id = base + "@" + a.toFixed(4) + "-" + b.toFixed(4) + ":" + (f.rev ? nm + ">" + headName : headName + ">" + nm);
        return walk.concat([{ id: id, rev: !f.rev, m: Math.round(cum[best]) }]);
    }

    /**
     * 순수 함수 - 안내도 · 노선 지도를 누른 자리에 선이 여럿 걸렸을 때 고를 것의 차례 번호(2026-11-16 홍TV님: 지리산 중산리 "고르는 순간 기존에 고른 코스가 사라져").
     * 누르는 칸이 굵어(22px) 갈림길 옆을 누르면 이미 고른 선도 함께 걸리는데, 예전에는 고른 선을 먼저 골라 빼 버렸음.
     * 이제는 누른 점에 가장 가까운 선들(가장 가까운 것 + TAP_TIE_PX 안)만 보고, 그 가운데 이어지는 선 먼저, 그다음 누른 점에 더 가까운 선(1px 단위),
     * 같은 자리에 겹친 선이면 고른 선(빼기) → 짧은 것.
     * cands: [{px: 누른 점과 선 사이 화면 거리, inSel, joins, len}]
     */
    var TAP_TIE_PX = 6;
    function tapPick(cands) {
        if (!cands.length) return -1;
        var min = Math.min.apply(null, cands.map(function (c) { return c.px; }));
        var key = function (c) { return [c.px > min + TAP_TIE_PX ? 1 : 0, c.joins && !c.inSel ? 0 : 1, Math.round(c.px), c.inSel ? 0 : 1, +c.len || 0]; };
        var less = function (a, b) { for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i]; return false; };
        var best = 0;
        cands.forEach(function (c, k) { if (less(key(c), key(cands[best]))) best = k; });
        return best;
    }

    /** 화면 점 pt({x, y})와 화면 좌표 꺾은선 xy([{x, y}…]) 사이 가장 짧은 거리(px) - tapPick 의 px. */
    function pxToLine(pt, xy) {
        var best = Infinity;
        for (var i = 0; i < xy.length; i++) {
            var a = xy[i], b = xy[i + 1] || a, dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
            var t = L ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / L)) : 0;
            best = Math.min(best, Math.hypot(pt.x - a.x - t * dx, pt.y - a.y - t * dy));
        }
        return best;
    }

    /**
     * 순수 함수 - 노선 안내도에서 구간을 누를 때 고른 구간(차례대로 [{id, rev}])을 바꿈. 한 번 누르면 고르고 다시 누르면 뺌.
     * 고른 것의 앞 끝 · 뒤 끝에 nearM 안으로 이어지는 구간이면 그쪽에 붙이고(방향은 이어지게), 이어지지 않으면 그 구간만 새로 고름.
     * 가운데 구간을 빼면 긴 쪽을 남김(건너뛴 구간 없이 늘 이어진 것만). lines: {코스ID: [[경도, 위도]…]}.
     */
    function chainPick(sel, id, lines, nearM) {
        var near = nearM == null ? 500 : nearM, l = lines && lines[id];
        sel = (sel || []).slice();
        var k = sel.map(function (s) { return s.id; }).indexOf(id);
        if (k >= 0) {
            if (k === 0) return sel.slice(1);
            if (k === sel.length - 1) return sel.slice(0, -1);
            return k >= sel.length - 1 - k ? sel.slice(0, k) : sel.slice(k + 1);
        }
        if (!l || l.length < 2) return sel;
        if (!sel.length) return [{ id: id, rev: false }];
        var endOf = function (s, last) { var q = lines[s.id]; return (!!s.rev !== last) ? q[q.length - 1] : q[0]; };
        var S = endOf(sel[0], false), E = endOf(sel[sel.length - 1], true), a = l[0], z = l[l.length - 1];
        var d = function (p, q) { return distM(p[1], p[0], q[1], q[0]); };
        if (d(a, E) < near) return sel.concat([{ id: id, rev: false }]);
        if (d(z, E) < near) return sel.concat([{ id: id, rev: true }]);
        if (d(z, S) < near) return [{ id: id, rev: false }].concat(sel);
        if (d(a, S) < near) return [{ id: id, rev: true }].concat(sel);
        return [{ id: id, rev: false }];   // 이어지지 않음 - 그 구간만 새로
    }

    /**
     * 순수 함수 - 고른 구간(차례대로)이 등산 코스 모양인가(2026-10-12 홍TV님: 칼바위를 두 번 지나며 오르내리는 코스는 없음 - 둘레길과 다름).
     * 지나는 갈림길(구간 사이 점)을 차례로 보고:
     *   path  - 같은 곳을 두 번 지나지 않음(한쪽에서 올라 다른 쪽으로)
     *   loop  - 끝이 처음 자리(원점회귀)
     *   lolli - 끝이 지나온 갈림길 k(들머리 → 갈림길 → 한 바퀴 → 갈림길 → 들머리: 중산리 → 칼바위 → 로터리 → 천왕봉 → 장터목 → 칼바위 → 중산리) -
     *           따라가기는 처음 k 구간을 거꾸로 붙여 들머리로 돌아옴
     *   bad   - 그 밖(같은 곳을 엉뚱하게 두 번)
     * → {type, k}. nearM 안이면 같은 곳.
     */
    /**
     * 순수 함수 - 이어 걷기 그림: 구간마다 걷는 방향 좌표 + 빈틈 점선. 다음 구간 시작이 갈림길을 지나쳐 그려진 자료면(지리산 벽소령 -
     * 연하천삼거리 선 끝이 대피소 남쪽 120m) 앞 구간 끝에서 가장 가까운 점까지 잘라 V 자로 내려갔다 오지 않게(2026-10-14 PC).
     * 앞 구간 끝이 지나쳐 그려진 것 · 둘 다 지나쳐 나란히 그려진 것도 같은 방법. 잘라도 더 가까워지지 않으면 그대로. → {lines: [[[lon,lat]…]…], gaps: [[a, b]…]}
     */
    function joinDraw(sel, lines, maxM) {
        var max = maxM == null ? 200 : maxM, segs = [];
        (sel || []).forEach(function (s) {
            var q = lines[s.id];
            if (q && q.length) segs.push(s.rev ? q.slice().reverse() : q.slice());
        });
        var gaps = [];
        var d = function (a, b) { return distM(a[1], a[0], b[1], b[0]); };
        for (var i = 0; i + 1 < segs.length; i++) {
            var A = segs[i], B = segs[i + 1], aEnd = A[A.length - 1], gap0 = d(aEnd, B[0]);
            // A 뒤쪽 절반 × B 앞쪽 절반에서 가장 가까운 두 점 - 둘 다 갈림길을 지나쳐 나란히 그려진 자료도(지리산 세석평전 - 2026-10-14 PC: 15m 간격으로 나란히)
            var ai = A.length - 1, bj = 0, best = gap0, k, m;
            for (k = Math.floor(A.length / 2); k < A.length; k++) {
                for (m = 0; m < Math.ceil(B.length / 2); m++) { var x = d(A[k], B[m]); if (x < best) { best = x; ai = k; bj = m; } }
            }
            if (best < gap0 - 10) { segs[i] = A = A.slice(0, ai + 1); segs[i + 1] = B = B.slice(bj); }
            var g = d(A[A.length - 1], B[0]);
            if (g > 3 && g <= max) gaps.push([A[A.length - 1], B[0]]);
        }
        return { lines: segs, gaps: gaps };
    }

    function chainShape(sel, lines, nearM) {
        var near = nearM == null ? 150 : nearM, pts = [];
        if (!sel || !sel.length) return { type: "path", k: -1 };
        var endOf = function (s, last) { var q = lines[s.id]; return (!!s.rev !== last) ? q[q.length - 1] : q[0]; };
        pts.push(endOf(sel[0], false));
        sel.forEach(function (s) { pts.push(endOf(s, true)); });
        var same = function (i, j) { return distM(pts[i][1], pts[i][0], pts[j][1], pts[j][0]) < near; };
        var n = pts.length - 1, reps = [];
        for (var i = 0; i <= n; i++) for (var j = i + 1; j <= n; j++) if (j - i >= 2 && same(i, j)) reps.push([i, j]);
        if (!reps.length) return { type: "path", k: -1 };
        if (reps.length === 1 && reps[0][1] === n) return reps[0][0] === 0 ? { type: "loop", k: 0 } : { type: "lolli", k: reps[0][0] };
        return { type: "bad", k: -1 };
    }

    /**
     * el 에 이름 글을 넣되 "탐방지원센터" · "탐방안내소" 는 작은 글씨로(2026-10-12 홍TV님: 중산리탐방지원센터 등 - 전체 동일).
     * 글은 textContent 로만(이름에 꺾쇠가 있어도 안전).
     */
    var SMALL_SUFFIX = /(탐방지원센터|탐방안내소)/;
    function nameNodes(el, text) {
        el.textContent = "";
        if (LANG === "en") text = enName(text);   // 따라가기 영어 - 한글 이름은 로마자(2026-10-17)
        String(text == null ? "" : text).split(SMALL_SUFFIX).forEach(function (part, i) {
            if (!part) return;
            if (i % 2) {
                var s = document.createElement("small");
                s.className = "rf-sfx";
                s.textContent = part;
                el.appendChild(s);
            } else el.appendChild(document.createTextNode(part));
        });
    }

    /**
     * 순수 함수 - 탐방로 이름의 처음 · 끝이 들머리 이름의 앞부분이고(중산리 ↔ 중산리탐방지원센터) 그 끝 500m 안에 그 들머리가 있으면 들머리 이름으로.
     * heads: [{name, lat, lon}](/api/park - 다른 자료 코스 이름에서 모은 탐방지원센터 · 탐방안내소). 2026-10-12 홍TV님.
     */
    function headAlias(trails, heads, nearM) {
        var near = nearM == null ? 500 : nearM;
        if (!heads || !heads.length) return trails;
        return (trails || []).map(function (t) {
            var e = routeEnds(t.name), names = {};
            [e.from, e.to].forEach(function (w) {
                // 폭포 · 봉우리 · 고개 · 절 같은 자연 · 지명은 그대로(2026-10-13 PC: 설악산 용소폭포가 용소폭포탐방지원센터로 바뀌었음)
                if (!w || SMALL_SUFFIX.test(w) || /(폭포|봉|산|대|령|재|고개|골|계곡|담|소|암|굴|바위)$/.test(w)) return;
                var key = w.replace(/\s+/g, "");
                [t.coords[0], t.coords[t.coords.length - 1]].forEach(function (p) {
                    heads.forEach(function (h) {
                        var hn = String(h.name || "");
                        if (names[w] || hn.replace(SMALL_SUFFIX, "") !== key) return;
                        if (distM(p[1], p[0], +h.lat, +h.lon) < near) names[w] = hn;
                    });
                });
            });
            if (!Object.keys(names).length) return t;
            var x = {};
            for (var k in t) if (Object.prototype.hasOwnProperty.call(t, k)) x[k] = t[k];
            x.name = aliasName(t.name, names);
            return x;
        });
    }

    /**
     * 순수 함수 - 고른 탐방로 묶음(차례 없음)을 실제로 걷는 순서로(2026-10-12 홍TV님: 중산리 → 칼바위 → 로터리 → 천왕봉 → 로터리 → 순두류 → 중산리 처럼
     * 정상은 올랐다 같은 길로 내려와 다른 길로 - 한 줄로 잇는 방식으로는 못 골랐음).
     *   - 출발: 들머리(heads 500m 안 막다른 끝), 없으면 처음 고른 탐방로의 막다른 끝, 없으면 그 처음
     *   - 막다른 끝 가운데 다른 들머리는 도착(한쪽으로 가는 코스), 들머리가 아닌 막다른 끝(정상 · 폭포 …)은 올랐다 같은 길로(두 번)
     *   - 그래도 갈림길에서 끝나면 출발까지 가장 짧은 길로 돌아옴(원점회귀)
     * ids: 고른 탐방로 ID, lines: {ID: 좌표}, opts: {heads, first(처음 고른 ID), nearM, start([경도, 위도] - 출발을 정할 때, 300m 안 끝)}.
     * → {ok, walk:[{id, rev}], loop, start:[경도, 위도], end:[경도, 위도]}. 이어지지 않으면 ok:false.
     */
    function planWalk(ids, lines, opts) {
        opts = opts || {};
        var near = opts.nearM == null ? 150 : opts.nearM, d = function (p, q) { return distM(p[1], p[0], q[1], q[0]); };
        ids = (ids || []).filter(function (id) { return lines[id] && lines[id].length > 1; });
        if (!ids.length) return { ok: false };
        var nodes = [], node = function (p) {
            for (var i = 0; i < nodes.length; i++) if (d(p, nodes[i]) < near) return i;
            nodes.push(p);
            return nodes.length - 1;
        };
        var E = ids.map(function (id) { var l = lines[id]; return { id: id, a: node(l[0]), b: node(l[l.length - 1]) }; });
        var adj = nodes.map(function () { return []; });
        E.forEach(function (e, i) { adj[e.a].push(i); adj[e.b].push(i); });
        // 이어져 있나
        var seen = { 0: true }, st = [0];
        while (st.length) adj[st.pop()].forEach(function (i) { [E[i].a, E[i].b].forEach(function (n) { if (!seen[n]) { seen[n] = true; st.push(n); } }); });
        if (Object.keys(seen).length !== nodes.length) return { ok: false, reason: "apart" };   // 아직 이어지지 않음
        var deg = adj.map(function (a) { return a.length; }), leaves = [];
        deg.forEach(function (g, n) { if (g === 1) leaves.push(n); });
        var isHead = function (n) { return (opts.heads || []).some(function (h) { return d(nodes[n], [+h.lon, +h.lat]) < 500; }); };
        var firstE = E.filter(function (e) { return e.id === opts.first; })[0] || E[0];
        // 들머리가 여럿이면 탐방지원센터에 가장 가까운 곳(중산리탐방지원센터 3m · 법계교 257m)
        var headD = function (n) { return Math.min.apply(null, (opts.heads || []).map(function (h) { return d(nodes[n], [+h.lon, +h.lat]); }).concat([Infinity])); };
        // 먼저 누른 탐방로 쪽 들머리가 출발(2026-10-13 홍TV님: 한계령을 먼저 누르고 남설악을 눌렀는데 남설악이 출발이 됐음)
        var s = [firstE.a, firstE.b].filter(function (n) { return deg[n] === 1 && isHead(n); })[0];
        if (s == null) s = leaves.filter(isHead).sort(function (x, y) { return headD(x) - headD(y); })[0];
        if (s == null) s = [firstE.a, firstE.b].filter(function (n) { return deg[n] === 1; })[0];
        if (s == null) s = firstE.a;
        // 출발을 정해 줌(원점회귀 예시의 들머리 - 고리 위 들머리는 막다른 끝이 아니라 첫 탐방로 끝이 출발이 됐음, 2026-10-13)
        if (opts.start) {
            var sd = 300;
            nodes.forEach(function (q, n) { var x = d(q, opts.start); if (x < sd) { sd = x; s = n; } });
        }
        var others = leaves.filter(function (n) { return n !== s; }), ends = others.filter(isHead);
        var end = ends.length ? ends[0] : null, spurs;
        // 들머리 자료가 없고 막다른 끝이 하나뿐인 그냥 길이면 거기가 도착
        if (end == null && others.length === 1 && E.length === nodes.length - 1) end = others[0];
        spurs = others.filter(function (n) { return n !== end; });
        // 막다른 갈래(올랐다 같은 길로 돌아올 곳)는 하나만 - 둘 이상이면 사이 탐방로가 빠진 것(2026-10-13 홍TV님: 설악산 무너미고개 · 양폭대피소
        // 사이가 빠졌는데 둘 다 되돌아오는 26km 원점회귀로 짰음). 아직 이어지지 않은 것으로 봄
        // 막다른 끝 자리(loose)도 줌 - "끝이 소공원 · 양폭대피소 · 무너미고개 세 곳으로 갈라져 있습니다"(2026-10-13 PC)
        if (spurs.length > 1) return { ok: false, reason: "apart", loose: leaves.map(function (n) { return nodes[n]; }) };
        var M = E.map(function (e) { return { id: e.id, a: e.a, b: e.b }; });   // 걷는 길(두 번 걷는 길은 두 벌)
        // 막다른 갈래는 막다른 끝에서 갈림길(세 갈래 이상)까지 전부 두 번(2026-10-13 PC: 천왕봉 370m 앞에서 잘려 "법계사 → 갈림길 → 천왕봉" 두 조각이면
        // 마지막 조각만 두 번이라 못 짰음)
        spurs.forEach(function (n) {
            var prevE = -1, cur = n;
            while (true) {
                var nxt = adj[cur].filter(function (i) { return i !== prevE; })[0];
                if (nxt == null) break;
                M.push({ id: E[nxt].id, a: E[nxt].a, b: E[nxt].b });
                cur = E[nxt].a === cur ? E[nxt].b : E[nxt].a;
                prevE = nxt;
                if (adj[cur].length !== 2 || cur === s || cur === end) break;
            }
        });
        var mdeg = nodes.map(function () { return 0; });
        M.forEach(function (e) { mdeg[e.a]++; mdeg[e.b]++; });
        var odd = mdeg.map(function (g, n) { return g % 2 ? n : -1; }).filter(function (n) { return n >= 0; });
        if (odd.length === 2 && odd.indexOf(s) >= 0) {
            var t = odd[0] === s ? odd[1] : odd[0];
            if (t !== end) {
                // 갈림길에서 끝남 - 출발까지 가장 짧은 길(고른 탐방로 안)을 한 번 더 걸어 돌아옴
                var dist = {}, prev = {}, q = [t];
                dist[t] = 0;
                while (q.length) {
                    q.sort(function (x, y) { return dist[x] - dist[y]; });
                    var u = q.shift();
                    adj[u].forEach(function (i) {
                        var v = E[i].a === u ? E[i].b : E[i].a, L = d(nodes[E[i].a], nodes[E[i].b]) + 1;
                        if (dist[v] == null || dist[u] + L < dist[v]) { dist[v] = dist[u] + L; prev[v] = i; q.push(v); }
                    });
                }
                for (var v = s; v !== t && prev[v] != null; v = E[prev[v]].a === v ? E[prev[v]].b : E[prev[v]].a)
                    M.push({ id: E[prev[v]].id, a: E[prev[v]].a, b: E[prev[v]].b });
                mdeg = nodes.map(function () { return 0; });
                M.forEach(function (e) { mdeg[e.a]++; mdeg[e.b]++; });
                odd = mdeg.map(function (g, n) { return g % 2 ? n : -1; }).filter(function (n) { return n >= 0; });
            }
        }
        if (!(odd.length === 0 || (odd.length === 2 && odd.indexOf(s) >= 0))) return { ok: false, reason: "shape" };
        // 한 붓 그리기(Hierholzer) - s 에서
        var madj = nodes.map(function () { return []; }), used = M.map(function () { return false; });
        M.forEach(function (e, i) { madj[e.a].push(i); madj[e.b].push(i); });
        var stack = [{ n: s, e: -1 }], path = [];
        while (stack.length) {
            var top = stack[stack.length - 1], nx = -1;
            while (madj[top.n].length) { var i2 = madj[top.n].pop(); if (!used[i2]) { nx = i2; break; } }
            if (nx < 0) { path.push(stack.pop()); continue; }
            used[nx] = true;
            stack.push({ n: M[nx].a === top.n ? M[nx].b : M[nx].a, e: nx, from: top.n });
        }
        path.reverse();
        var walk = path.filter(function (x) { return x.e >= 0; }).map(function (x) { return { id: M[x.e].id, rev: M[x.e].a !== x.from }; });
        if (walk.length !== M.length) return { ok: false, reason: "shape" };
        var last = path[path.length - 1].n;
        // 끝이 출발 600m 안이면 원점회귀(중산리탐방지원센터 ↔ 법계교 375m)
        // 한 구간이 정상을 지나 조금 되돌아 끝나는 것(지리산 "갈림길 → 천왕봉" 491m)은 원점회귀가 아님 - 2km 넘게 걸을 때만(2026-10-13 PC)
        var walkM = walk.reduce(function (m, x) { var l = lines[x.id]; for (var i = 1; i < l.length; i++) m += d(l[i - 1], l[i]); return m; }, 0);
        return { ok: true, walk: walk, loop: last === s || (d(nodes[last], nodes[s]) < 600 && walkM > 2000), start: nodes[s], end: nodes[last] };
    }

    /**
     * 순수 함수 - 탐방 안내도의 원점회귀 예시(2026-10-13 홍TV님: 모든 산에 원점회귀 코스 예시). 들머리에서 봉우리까지 가장 짧은 길로 오르고,
     * 그 길을 되도록 피한 다른 길로 내려오는 고리(올라간 길과 1km 넘게 · 30% 넘게 달라야). 고리가 없으면 같은 길 왕복.
     * 옅은 선(gapFill - 산림청 · 등산트레킹 자료)은 1.5km 안 짧은 이음만 - 한라산 남벽분기점 → 정상처럼 막힌 길이 섞였음.
     * segs: [{id, coords, distance_m, extra}], heads: [{name, lat, lon}](들머리 - 300m 안 구간 끝), peaks: [{name, lat, lon, ele_m}](150m 안 구간 끝),
     * opts: {max(3), minM(3000), maxM(20000), planHeads(planWalk 의 heads), block([[경도, 위도]] - 지나갈 수 없는 곳, park-notes 의 noPass)}.
     * → [{ids, walk, loop, head, peak, m, start}] - 높은 봉우리부터, 봉우리마다 하나, 앞 예시와 절반 넘게 같은 길이면 뺌.
     */
    function loopExamples(segs, heads, peaks, opts) {
        opts = opts || {};
        var max = opts.max || 3, minM = opts.minM || 3000, maxM = opts.maxM || 20000;
        var d = function (p, q) { return distM(p[1], p[0], q[1], q[0]); }, nodes = [], lines = {}, len = {};
        var node = function (p) {
            for (var i = 0; i < nodes.length; i++) if (d(p, nodes[i]) < 150) return i;
            nodes.push(p);
            return nodes.length - 1;
        };
        var E = [];
        (segs || []).forEach(function (s) {
            // 옅은 선은 1.5km 안 짧은 이음만(설악산 중청 → 대청봉 600m 는 공단 자료에 없음), 지나갈 수 없는 곳(opts.block - 한라산 남벽분기점) 둘레는 빼고
            if (!s.coords || s.coords.length < 2 || (s.extra && !(+s.distance_m <= 1500))) return;
            if (s.extra && (opts.block || []).some(function (b) { return d(s.coords[0], b) < 300 || d(s.coords[s.coords.length - 1], b) < 300; })) return;
            lines[s.id] = s.coords;
            len[s.id] = +s.distance_m || 1;
            E.push({ id: s.id, a: node(s.coords[0]), b: node(s.coords[s.coords.length - 1]), m: len[s.id] });
        });
        var adj = nodes.map(function () { return []; });
        E.forEach(function (e, i) { if (e.a !== e.b) { adj[e.a].push(i); adj[e.b].push(i); } });
        var nearest = function (p, lim) {
            var best = -1, bd = lim;
            nodes.forEach(function (q, n) { var x = d(p, q); if (x < bd) { bd = x; best = n; } });
            return best;
        };
        var path = function (from, to, cost) {
            var dist = nodes.map(function () { return Infinity; }), pe = nodes.map(function () { return -1; }), done = {}, q = [from];
            dist[from] = 0;
            while (q.length) {
                q.sort(function (x, y) { return dist[x] - dist[y]; });
                var u = q.shift();
                if (done[u]) continue;
                done[u] = true;
                if (u === to) break;
                adj[u].forEach(function (i) {
                    var v = E[i].a === u ? E[i].b : E[i].a, w = dist[u] + cost(i);
                    if (w < dist[v]) { dist[v] = w; pe[v] = i; q.push(v); }
                });
            }
            if (!isFinite(dist[to])) return null;
            var out = [], n = to;
            while (n !== from) { out.push(pe[n]); n = E[pe[n]].a === n ? E[pe[n]].b : E[pe[n]].a; }
            return out.reverse();
        };
        var H = (heads || []).map(function (h) { return { h: h, n: nearest([+h.lon, +h.lat], 300) }; }).filter(function (x) { return x.n >= 0; });
        var P = (peaks || []).filter(function (p) { return p.ele_m != null; }).slice().sort(function (x, y) { return +y.ele_m - +x.ele_m; })
            .map(function (p) { return { p: p, n: nearest([+p.lon, +p.lat], 150) }; }).filter(function (x) { return x.n >= 0; });
        var out = [], usedHead = {};
        P.forEach(function (pk) {
            // 이웃한 봉우리(1km - 도봉산 신선대 · 자운봉, 설악산 대청봉 · 중청봉)는 같은 산행이라 빼고
            if (out.length >= max) return;
            if (out.some(function (o) { return o.at !== pk.p && d([+o.at.lon, +o.at.lat], [+pk.p.lon, +pk.p.lat]) < 1000; })) return;
            var cands = [];
            H.forEach(function (hd) {
                if (hd.n === pk.n) return;
                var up = path(hd.n, pk.n, function (i) { return E[i].m; });
                if (!up) return;
                var upSet = {};
                up.forEach(function (i) { upSet[i] = true; });
                var upM = up.reduce(function (m, i) { return m + E[i].m; }, 0);
                var down = path(pk.n, hd.n, function (i) { return upSet[i] ? E[i].m * 5 : E[i].m; });
                var other = down ? down.filter(function (i) { return !upSet[i]; }) : [];
                var otherM = other.reduce(function (m, i) { return m + E[i].m; }, 0);
                var ids = (otherM >= 1000 && otherM >= 0.3 * upM ? up.concat(other) : up).map(function (i) { return E[i].id; })
                    .filter(function (id, k, a) { return a.indexOf(id) === k; });
                var loop = ids.length > up.length;
                var at0 = [+hd.h.lon, +hd.h.lat];
                var plan = planWalk(ids, lines, { heads: opts.planHeads || heads, first: ids[0], start: at0 });
                if (!plan.ok) return;
                if (loop && !plan.loop) return;
                // 왕복은 봉우리에서 돌아서야(지리산 범왕교 ↔ 반야봉이 쟁기소까지 가는 편도였음 - 2026-10-13 PC)
                if (!loop && d(plan.end, nodes[pk.n]) > 200) return;
                var walk = plan.walk;
                if (!loop) walk = walk.concat(reverseSel(walk));   // 같은 길 왕복
                var m = walk.reduce(function (t, x) { return t + len[x.id]; }, 0);
                if (m < minM || m > maxM) return;
                // "한라산동능정상" → "한라산 정상", "도봉산신선대" → "신선대"
                var pn = String(pk.p.name).replace(/^(\S+산)\S*정상$/, "$1 정상").replace(/^\S+산(?=\S*(봉|대)$)(?!$)/, "");
                cands.push({ ids: ids, walk: walk, loop: loop, head: hd.h.name, peak: pn || pk.p.name, m: m, at: pk.p, start: at0 });
            });
            // 고리가 왕복보다 먼저, 그다음 아직 안 쓴 들머리, 짧은 것
            cands = cands.filter(function (c) { return !usedHead[c.head]; });
            cands.sort(function (x, y) { return (y.loop - x.loop) || x.m - y.m; });
            // 앞 예시와 절반 넘게 같은 길(도봉산 신선대 · 자운봉, 설악산 중청봉 · 소청봉)은 빼고
            cands = cands.filter(function (c) {
                return !out.some(function (o) { return c.ids.filter(function (id) { return o.ids.indexOf(id) >= 0; }).length > 0.5 * Math.min(c.ids.length, o.ids.length); });
            });
            // 높은 봉우리는 다른 들머리로 한 번 더(설악산 대청봉 - 남설악 · 한계령)
            var per = 0;
            cands.forEach(function (c) {
                if (out.length >= max || usedHead[c.head] || per >= 2) return;
                if (out.some(function (o) { return o.ids.filter(function (id) { return c.ids.indexOf(id) >= 0; }).length > 0.5 * Math.min(c.ids.length, o.ids.length); })) return;
                out.push(c);
                usedHead[c.head] = true;
                per++;
            });
        });
        return out;
    }

    /**
     * 순수 함수 - 탐방로망의 들머리 · 날머리(2026-10-13 홍TV님: 모든 산에 표시). 구간 끝을 150m 로 묶은 자리마다:
     *   - 이름이 탐방지원센터 · 탐방안내소 · 분소 · 매표소 · 주차장이면 들머리(원효분소 · 화엄사탐방안내소 - 여러 탐방로가 만나도)
     *   - 거기 닿은 탐방로가 모두 거기서 시작하면 들머리(송추 → 사패능선 · 송추 → 오봉능선)
     *   - 막다른 끝이 탐방로의 끝(이름 "… → X" 의 X)이면 X 가 마을 · 입구 · 교 같은 곳일 때만(운봉아래 · 제방 · 숯가마터는 산 위 끝)
     *   - "관음사 탐방로" 처럼 이름에 출발 · 도착이 없으면 다른 탐방로가 덜 닿은 끝이 "관음사"
     *   - 다른 자료 코스가 마을 · 휴게소 · 주차장에서 시작하는 자리(300m - 성삼재휴게소)
     * 다른 탐방로 가운데를 지나는 자리는 빼고, 봉우리 · 폭포 같은 산 위 이름도 뺌. 이름은 그 자리의 탐방지원센터 이름 → 500m 안 heads → 탐방로 끝 이름.
     * 서버 heads 가운데 가까운 들머리가 없는 것도 넣음. 같은 이름 · 300m 안, "백무동" · "백무동탐방지원센터" 처럼 앞이 같은 이름(2km 안)은 하나.
     * 탐방로 옆 다른 자료 코스가 절 · 주차장에서 시작하는 곳(대원사석등 → 대원사), want(park-notes heads)에 적은 이름표(도선사)도.
     * segs: [{id, name, coords}], flips: routeFlips, others: [{name, coords}](다른 자료 코스), places: [{name, lat, lon}], want: [이름]. → [{name, lat, lon}].
     */
    function trailHeads(segs, heads, flips, others, places, want) {
        var near = 150, d = function (p, q) { return distM(p[1], p[0], q[1], q[0]); }, ends = [];
        var HEAD = /(탐방지원센터|탐방안내소|안내센터|분소|매표소|주차장|휴게소)$/;
        var ACCESS = /(마을|리|동|입구|재|령|고개|주차장|휴게소|매표소|분소|탐방지원센터|탐방안내소|교|IC|정류장|중|초|중학교|초등학교)$/;
        var HIGH = /(대피소|산장|봉|산|대|단|정상|오름|폭포|전망대|암|굴|바위|능선|고지|갈림길|탐방로 끝|쪽 끝|부근|분기점|코스\d*|탐방로\s*\d*|삼거리|사거리|경계|문)$/;
        var DEAD_HIGH = /(대피소|산장|봉|산|정상|오름|폭포|전망대|굴|바위|능선|고지|갈림길|끝|부근|분기점|삼거리|사거리|터|옛길|제방|소|담|탕|치|대|단|문|암|코스\d*|탐방로\s*\d*)$/;
        var JUNK = /(소리길|둘레길|옛길|대피소|산장|봉|산|정상|오름|폭포|능선|갈림길|쪽끝|탐방로끝|부근|분기점|삼거리|사거리|코스\d*|탐방로\d*|문|연결선|해안가|산행)$/;
        // "우이분소 밑" → 우이분소, "강북구 우이동" → 우이동(2026-10-13 홍TV님)
        var clean = function (n) { return String(n || "").replace(/\s*(밑|아래|뒤)$/, "").replace(/^[가-힣]{1,4}[구군시]\s+(?=[가-힣])/, "").trim(); };
        (segs || []).forEach(function (s) {
            if (!s.coords || s.coords.length < 2) return;
            var e = routeEnds(s.name), f = flips && flips[s.id];
            // "관음사 탐방로", 이름이 한 곳뿐인 탐방로("설악산 · 백담사")
            var rt = nameParts(s.name).route, title = !e.from && !e.to && !s.extra && (/^(.+?)\s*탐방로$/.exec(rt) || (/^[가-힣]{2,8}$/.test(rt) && !/(코스|탐방로)$/.test(rt) && !HIGH.test(rt) && !DEAD_HIGH.test(rt) ? [rt, rt] : null));
            ends.push({ p: s.coords[0], name: f ? e.to : e.from, from: !f, s: s, title: title && title[1], other: f ? e.from : e.to });
            ends.push({ p: s.coords[s.coords.length - 1], name: f ? e.from : e.to, from: !!f, s: s, title: title && title[1], other: f ? e.to : e.from });
        });
        // 끝 묶기
        var groups = [];
        ends.forEach(function (x) {
            var g = groups.filter(function (g) { return d(g[0].p, x.p) < near; })[0];
            if (g) g.push(x); else groups.push([x]);
        });
        var count = function (s, p) { return groups.filter(function (g) { return d(g[0].p, p) < near; })[0].length; };
        var otherStarts = (others || []).map(function (o) {
            var e = routeEnds(o.name);
            return o.coords && o.coords.length && e.from && ACCESS.test(e.from.replace(/\s+/g, "")) ? o.coords[0] : null;
        }).filter(Boolean);
        // 길이 닿는 곳(휴게소 · 주차장 · 마을 …)에서 시작하는 다른 자료 코스 - 고개가 들머리인지 볼 때(성삼재휴게소)
        var roadStarts = (others || []).map(function (o) {
            var e = routeEnds(o.name);
            return o.coords && o.coords.length && e.from && /(휴게소|주차장|마을|리|동|입구|정류장|탐방지원센터|탐방안내소|분소|매표소)$/.test(e.from.replace(/\s+/g, "")) ? o.coords[0] : null;
        }).filter(Boolean);
        var out = [];
        groups.forEach(function (g) {
            var p = g[0].p;
            // 다른 탐방로 가운데를 지나는 자리(자르지 않은 곳)는 들머리 아님
            // 같은 자리에서 나란히 시작하는 탐방로(300m 안 - 북한산 송추 → 사패능선 · 송추폭포입구 → 오봉능선)는 괜찮음
            var mid = (segs || []).some(function (s) {
                if (g.some(function (x) { return x.s === s; })) return false;
                var c = s.coords, cum = 0;
                for (var k = 1; k < c.length - 1; k++) {
                    cum += d(c[k - 1], c[k]);
                    if (d(p, c[k]) < 60 && cum > 300 && d(p, c[0]) > 300 && d(p, c[c.length - 1]) > 300) return true;
                }
                return false;
            });
            if (mid) return;
            var names = g.map(function (x) { return x.name; }).filter(Boolean);
            var own = names.filter(function (n) { return HEAD.test(n.replace(/\s+/g, "")); })[0];
            var server = (heads || []).filter(function (h) { return d(p, [+h.lon, +h.lat]) < 500; })
                .sort(function (x, y) { return d(p, [+x.lon, +x.lat]) - d(p, [+y.lon, +y.lat]); })[0];
            // 이름에 출발 · 도착이 없는 탐방로("관음사 탐방로")는 다른 탐방로가 덜 닿은 끝
            var title = g.filter(function (x) {
                if (!x.title) return false;
                var c = x.s.coords, other = x.p === c[0] ? c[c.length - 1] : c[0];
                return g.length <= count(x.s, other);
            })[0];
            // 옅은 선(다른 자료로 메운 길) 끝은 빼고 봄(북한산 송추 - "갈림길 → 갈림길" 옅은 선이 닿아 있었음)
            var own2 = g.filter(function (x) { return !x.s.extra; });
            var allFrom = own2.length > 0 && own2.every(function (x) { return x.from && x.name; });
            // 탐방로 끝이 막다른 곳이면 내려온 들머리(장수대 · 운봉아래 · 다불마을) - 산 위 이름 · 옛터 · 제방은 빼고
            // 출발이 산 위(봉 · 폭포 · 삼거리)면 끝은 아래, 출발이 마을 · 입구 · 절이면 끝은 산 위, 모르면 끝 이름으로
            var deadTo = false;
            if (g.length === 1 && !g[0].from && g[0].name) {
                var o = String(g[0].other || "").replace(/\s+/g, ""), nm0 = String(g[0].name).replace(/\s+/g, "");
                // 끝 이름이 마을 · 리면 늘(설악산 "곰배골입구 → 곰배령 → 강선리")
                deadTo = /(마을|리)$/.test(nm0) || (HIGH.test(o) ? !/(봉|산|정상|오름)$/.test(nm0) : ACCESS.test(o) || /(사|약수터)$/.test(o) ? false : !DEAD_HIGH.test(nm0));
            }
            // 다른 자료 코스가 시작하는 곳은 막다른 끝이거나 마을 · 입구 같은 이름일 때만(지리산 숯가마터 · 북한산 부왕동암문은 산 위)
            var started = (g.length === 1 && g[0].from || names.some(function (n) { return ACCESS.test(n.replace(/\s+/g, "")); }))
                && otherStarts.some(function (q) { return d(p, q) < 300; });
            if (!(own || allFrom || deadTo || title || server || started)) return;
            // 마을 · 입구 같은 이름 먼저("새재" 보다 "윗새재마을")
            var fromNames = g.filter(function (x) { return x.from && x.name && !HIGH.test(x.name); }).map(function (x) { return x.name; });
            var fromName = fromNames.filter(function (n) { return /(마을|리|동|입구|주차장)$/.test(n.replace(/\s+/g, "")); })[0] || fromNames[0];
            var name = own || (server && server.name) || (title && title.title) || fromName
                || names.filter(function (n) { return !HIGH.test(n); })[0];
            if (deadTo && !own && !server) name = g[0].name;
            var raw = String(name || "");   // "운봉아래" 는 산 아래(봉우리 이름 빼기는 원래 이름으로)
            name = clean(name);
            if (!name || (!own && !server && !title && !deadTo && (HIGH.test(name) || name === "삼거리"))) return;
            // 길 이름 · 갈림길 · 산 위 이름은 어느 쪽이든 빼고(포대능선 · 대성문 · "배나무등 쪽 끝" · 금수산코스 · 제3폭포)
            if (!own && !server && JUNK.test(raw.replace(/\s+/g, ""))) return;
            // 고개(재 · 령 · 고개 · 치)는 길이 닿는 곳만 - 다른 자료 코스가 거기서 시작할 때(성삼재 · 육십령), 능선 위 고개(덕유산 횡경재 · 주왕산 칼등고개)는 빼고
            if (!own && !server && /(재|령|고개|치)$/.test(name.replace(/\s+/g, "")) && !roadStarts.some(function (q) { return d(p, q) < 300; })) return;
            out.push({ name: name, lat: p[1], lon: p[0] });
        });
        // 탐방로에서 먼 서버 heads 도(다른 자료 코스 끝 - 지리산남부탐방안내소)
        (heads || []).forEach(function (h) { out.push({ name: String(h.name), lat: +h.lat, lon: +h.lon, server: true }); });
        // park-notes heads 에 적은 들머리(2026-10-13 홍TV님: 도선사 · 대원사 · 육십령 …) - 같은 이름 이름표, 다른 자료 코스 출발
        // ("대원사석등 → 써리봉" · "진고개정상휴게소 → 두로봉"), 그 낱말이 든 이름표 차례로 자리를 찾음. 적지 않은 절 · 주차장은 넣지 않음(북한산 54곳이 됐었음)
        var extra = [];
        (want || []).forEach(function (w) {
            var key0 = String(w).replace(/\s+/g, ""), hit = null;
            (places || []).forEach(function (q) { if (!hit && String(q.name || "").replace(/\s+/g, "") === key0) hit = [+q.lon, +q.lat]; });
            (others || []).forEach(function (o) {
                var f = String(routeEnds(o.name).from || "").replace(/\s+/g, "");
                if (!hit && o.coords && o.coords.length && f.indexOf(key0) >= 0) hit = o.coords[0];
            });
            // 낱말이 든 이름표는 마지막(지리산 "대원사집단시설지구주차장" 이름표가 중산리 자리에 있었음)
            (places || []).forEach(function (q) { if (!hit && String(q.name || "").replace(/\s+/g, "").indexOf(key0) >= 0) hit = [+q.lon, +q.lat]; });
            if (hit) extra.push({ name: String(w), lat: hit[1], lon: hit[0], want: true });
        });
        extra.sort(function (x, y) { return x.name.length - y.name.length; });   // "대원사" 가 "산청대원사" 보다 먼저
        out = out.concat(extra);
        var key = function (n) { return n.replace(/\s+/g, "").replace(/(탐방지원센터|탐방안내소|안내센터|분소|매표소)$/, "").replace(/산$/, ""); };
        // 탐방지원센터 · 탐방안내소 > 분소 > 매표소(옛 이름) > 그 밖
        var rank = function (n) { return /(탐방지원센터|탐방안내소)$/.test(n) ? 3 : /분소$/.test(n) ? 2 : /매표소$/.test(n) ? 1 : 0; };
        var kept = [];
        out.forEach(function (h) {
            var dup = kept.filter(function (o) {
                var x = d([o.lon, o.lat], [h.lon, h.lat]);
                // 절은 탐방지원센터 옆이어도 따로(백운대탐방지원센터 · 도선사) - 같은 자리(100m)만 하나
                var temple = /사$/.test(o.name) !== /사$/.test(h.name);
                // 탐방지원센터 600m 안 그냥 지명(오색약수터 · 남설악탐방지원센터)은 같은 들머리 - 절은 빼고
                if (!temple && Math.abs(rank(o.name) - rank(h.name)) === 3 && x < 600) return true;
                return o.name === h.name || x < (temple ? 100 : 300) || (key(o.name) === key(h.name) && x < 2000) || key(h.name).indexOf(key(o.name)) >= 0 && x < 1000;   // "산청대원사" · "우이동공영주차장" 은 "대원사" · "우이동" 옆이면 하나
            })[0];
            if (!dup) { kept.push(h); return; }
            // 같은 곳이면 탐방지원센터 이름을, 자리는 탐방로 위(서버 heads 는 다른 자료 코스 끝이라 조금 떨어짐)
            if (rank(h.name) > rank(dup.name) && key(dup.name) === key(h.name)) dup.name = h.name;
        });
        return kept.map(function (h) { return { name: h.name, lat: h.lat, lon: h.lon }; });
    }

    /**
     * 순수 함수 - 이름에 거쳐 가는 곳이 있는 탐방로("쟁기소 → 반야봉 → 삼도봉삼거리")의 선이 그 가운데서 시작 · 끝나면 이름을 거기까지로.
     * 2026-10-13 PC: 공단 선은 반야봉 → 삼도봉삼거리 970m 뿐인데 처음이 "쟁기소" 라 범왕교 ↔ 반야봉 왕복이 "쟁기소" 까지 가는 편도로 보였음.
     * 선 끝 200m 안의 places 이름이 거쳐 가는 곳이면 그 끝을 그 이름으로. → 바꾼 것만 새 객체.
     */
    function viaTrim(trails, places) {
        var d = function (p, q) { return distM(p[1], p[0], q[1], q[0]); };
        var at = {};
        (places || []).forEach(function (p) { var k = String(p.name || "").replace(/\s+/g, ""); (at[k] = at[k] || []).push([+p.lon, +p.lat]); });
        return (trails || []).map(function (t) {
            var np = nameParts(t.name), parts = String(np.route || "").split(" → ");
            if (parts.length < 3 || !t.coords || t.coords.length < 2) return t;
            var idx = function (p) {
                var best = -1, bd = 200;
                parts.forEach(function (w, i) { (at[w.replace(/\s+/g, "")] || []).forEach(function (q) { var x = d(p, q); if (x < bd) { bd = x; best = i; } }); });
                return best;
            };
            var a = idx(t.coords[0]), z = idx(t.coords[t.coords.length - 1]);
            var mid = function (i) { return i > 0 && i < parts.length - 1; };
            if (!mid(a) && !mid(z)) return t;
            // 거꾸로 그린 선이면 처음 쪽이 이름의 끝
            var lo, hi;
            if (a >= 0 && z >= 0) { lo = Math.min(a, z); hi = Math.max(a, z); }
            else if (a >= 0) { lo = a; hi = parts.length - 1; }
            else { lo = 0; hi = z; }
            if (hi - lo < 1) return t;
            var x = {};
            for (var k in t) if (Object.prototype.hasOwnProperty.call(t, k)) x[k] = t[k];
            x.name = (np.group ? np.group + " · " : "") + parts.slice(lo, hi + 1).join(" → ");
            return x;
        });
    }

    /**
     * 순수 함수 - "… · 새재 원점회귀" 의 들머리 이름을 바꿈("… · 윗새재마을 원점회귀"). 원점회귀 이름이 아니면 그대로,
     * back(제자리로 돌아오는 코스)이면 "설악산 2구간 이어 걷기" → "설악산 2구간 이어 걷기 · 남설악탐방지원센터 원점회귀".
     */
    function headLoopName(name, head, back) {
        var n = String(name || ""), i = n.lastIndexOf(" · ");
        if (!head || (!back && !/원점회귀$/.test(n))) return n;
        if (!/원점회귀$/.test(n) && !routeEnds(n).from) return n + " · " + head + " 원점회귀";
        return (i >= 0 ? n.slice(0, i + 3) : "") + head + " 원점회귀";
    }

    /**
     * 순수 함수 - park-notes 의 trails(공단 자료 이름이 틀리거나 비어 있는 탐방로 - "knps-4016": "백담사 → 소청봉")로 코스 이름을 바로잡음.
     * notes: park-notes.json 의 parks, id: 코스 ID("knps-4016-55eabbcc"). 없으면 그대로. 2026-10-13 홍TV님: "출발" · "도착" 보다 들머리 · 날머리 이름.
     */
    function noteTrailName(notes, id, name) {
        var out = name;
        Object.keys(notes || {}).forEach(function (park) {
            var tr = notes[park] && notes[park].trails;
            Object.keys(tr || {}).forEach(function (k) {
                // 코스 ID 그대로("kmp-2322010639-1") 또는 앞부분("knps-4016" → knps-4016-55eabbcc), 값에 " · " 가 있으면 이름 전체
                if (String(id) !== k && String(id).indexOf(k + "-") !== 0) return;
                out = tr[k].indexOf(" · ") >= 0 ? tr[k] : (nameParts(name).group || park) + " · " + tr[k];
            });
        });
        return out;
    }

    /**
     * 순수 함수 - 공단 공식 코스 이름(park-notes official, "knps-7013": "가야산1코스"). 배치가 이름을 들머리 → 목적지로 바꿔
     * "가야산1코스" 로는 찾을 수 없었음(2026-10-13 홍TV님). 키는 코스 ID 그대로나 앞부분. 없으면 "".
     */
    function officialName(notes, id) {
        var out = "";
        Object.keys(notes || {}).forEach(function (park) {
            var of = notes[park] && notes[park].official;
            Object.keys(of || {}).forEach(function (k) {
                if (String(id) === k || String(id).indexOf(k + "-") === 0) out = of[k];
            });
        });
        return out;
    }

    /**
     * 순수 함수 - 공단 코스의 교통(park-notes access): {car: "치인대형주차장 → 토신골탐방지원센터(도보)", url: 공단 교통편 안내} 또는 null.
     * 키는 코스 ID 그대로나 앞부분("knps-7013"), vcurs 는 공단 누리집 코스 번호("120700V002" - 앞 6자리가 공원 번호).
     * 2026-10-14 홍TV님: 가야산1코스 교통편 안내를 코스마다(먼저 가야산).
     */
    function courseAccess(notes, id) {
        var out = null, s = String(id || "");
        Object.keys(notes || {}).forEach(function (park) {
            var ac = notes[park] && notes[park].access;
            Object.keys(ac || {}).forEach(function (k) {
                if (s !== k && s.indexOf(k + "-") !== 0) return;
                var a = ac[k] || {}, v = /^(\d{6})V\d+$/.exec(a.vcurs || "");
                out = { car: a.car || "", url: v ? "https://www.knps.or.kr/front/portal/visit/visitCourseSubMain.do?parkId=" + v[1]
                    + "&vcursId=" + a.vcurs + "&parkNavGb=traffic&menuNo=7020084" : "" };   // traffic = 교통편 탭(guide 는 코스별난이도 탭 - 2026-10-14 PC)
            });
        });
        return out && (out.car || out.url) ? out : null;
    }

    /** 순수 함수 - 검색어(띄어쓰기 무시)가 든 공식 코스 이름 → [{park, key, name}]. 두 글자 미만이면 빈 목록. */
    function officialMatches(notes, q) {
        var n = String(q || "").replace(/\s+/g, "").toLowerCase(), out = [];
        if (n.length < 2) return out;
        Object.keys(notes || {}).forEach(function (park) {
            var of = notes[park] && notes[park].official;
            Object.keys(of || {}).forEach(function (k) {
                if (String(of[k]).replace(/\s+/g, "").toLowerCase().indexOf(n) >= 0) out.push({ park: park, key: k, name: of[k] });
            });
        });
        return out;
    }

    /**
     * 순수 함수 - 같은 자리(150m) 이름표 가운데 산 이름만 앞에 더 붙은 것("설악산 울산바위" · "울산바위")은 짧은 것 하나만.
     * 2026-10-13 PC: 설악산 탐방 안내도에 둘이 같은 자리에 겹쳐 보였음. places: [{name, lat, lon, ele_m}].
     */
    function dedupePlaceNames(places) {
        var key = function (n) { return String(n || "").replace(/\s+/g, ""); };
        return (places || []).filter(function (p, i, all) {
            var k = key(p.name);
            return !all.some(function (q, j) {
                var kq = key(q.name);
                return j !== i && kq.length < k.length && k.slice(-kq.length) === kq && /^[가-힣]{1,6}산$/.test(k.slice(0, k.length - kq.length))
                    && distM(+p.lat, +p.lon, +q.lat, +q.lon) < 150;
            });
        });
    }

    /** 순수 함수 - 이름의 길 부분에서 다른 이름으로("지리산 · 중산리 → 천왕봉" + {중산리: 중산리탐방지원센터}). names 가 없으면 그대로. */
    function aliasName(name, names) {
        if (!names) return name;
        var n = String(name || ""), i = n.indexOf(" · "), head = i > 0 ? n.slice(0, i + 3) : "", route = i > 0 ? n.slice(i + 3) : n;
        return head + route.split(" → ").map(function (x) { return Object.prototype.hasOwnProperty.call(names, x.trim()) ? names[x.trim()] : x; }).join(" → ");
    }

    /** 순수 함수 - 고른 구간을 반대 방향으로(차례도 거꾸로, 구간마다 ~ 도 바꿈). */
    function reverseSel(sel) {
        return (sel || []).slice().reverse().map(function (s) { return { id: s.id, rev: !s.rev }; });
    }

    /**
     * 순수 함수 - 이은 코스 ID(parseJoinId 조각들)와 조각마다 받은 /api/course 답 → 하나로 이은 코스(fromApi 모양). 따라가기 · fly(3D) 가 함께 씀
     * (2026-10-30 홍TV님 "fly(3D) 가 없는데 - 우리가 그 코스를 만들면 되잖아": 대표 코스 숨은벽 · 백운대(밤골)). 조각 하나(갈림길에서 자른 것)도.
     */
    function joinedCourse(id, parts, jsons) {
        var one = function (p, j) {
            var x = fromApi(p.base, j);
            if (x.lon.length < 2) throw new Error("코스 조각 " + p.base + " 의 선이 없습니다");   // 이을 수 없음(2026-10-30 점검: NaN 거리로 그렸음)
            if (p.r0 != null) {
                var g = nameParts(x.course.name).group;
                var label = endsText(p.from, p.to);   // 이은 구간의 첫 조각은 "가에서", 끝 조각은 "나까지"(mergeBare)
                x = sliceCourse(x, p.r0, p.r1, label ? (g || x.course.name) + " · " + label : x.course.name, p.id);
            }
            return x;
        };
        return parts.length === 1 ? one(parts[0], jsons[0])   // 자른 구간 하나 - 거꾸로는 &rev=1 로
            : joinCourses(jsons.map(function (j, i) { var x = one(parts[i], j); return parts[i].rev ? reverseCourse(x) : x; }), id);
    }

    /**
     * 순수 함수(j 를 고침) - /api/course 답 하나(이은 코스의 조각도)를 산 안내(park-notes parks)로 다듬음: 바로잡은 탐방로 이름(noteTrailName),
     * 산마다 다른 지명(설악산 신흥사 → 소공원 - 이름표는 처음 · 끝 300m 안 들머리 · 날머리 자리만). 따라가기 · 3D 가 같게(2026-10-30 점검). → j
     */
    function fixPart(notes, cid, j) {
        if (!j || !j.course) return j;
        j.course.name = noteTrailName(notes, cid, j.course.name);
        var pk = parkOf(j.course.name), nm = pk && notes && notes[pk] && notes[pk].names;
        if (nm) {
            j.course.name = aliasName(j.course.name, nm);
            var T = j.points && j.points.length ? +j.points[j.points.length - 1][3] : 0;
            (j.pois || []).forEach(function (q) {
                if (Object.prototype.hasOwnProperty.call(nm, q.name) && !(+q.off_route_m > 300) && (+q.dist_m < 300 || +q.dist_m > T - 300)) q.name = nm[q.name];
            });
        }
        return j;
    }

    /**
     * 순수 함수(c 를 고침) - 탐방 안내도 대표 코스의 들머리 이름(hn, &head=)을 이름 · 이름표에: 길 이름(tt, &title=)이 없고 원점회귀면 "… 들머리 원점회귀",
     * 처음 100m(원점회귀면 끝 100m 도) 안 이름표는 들머리 이름으로(돌아온 끝은 again), 처음 300m 안에 없으면 맨 앞에 넣음. 따라가기 · 3D 가 같게(2026-10-30).
     */
    function applyHead(c, hn, tt) {
        if (!hn || hn.length > 30 || !c || c.lon.length < 2) return c;
        var back = distM(c.lat[0], c.lon[0], c.lat[c.lat.length - 1], c.lon[c.lon.length - 1]) < 600, total = +c.total || 0;
        if (!tt && (back || /원점회귀$/.test(c.course.name))) c.course.name = headLoopName(c.course.name, hn, true);
        c.pois.forEach(function (q) {
            if (+q.off_route_m > 100) return;   // 길에서 떨어진 것(소공원 정류장 · 화장실)은 그대로
            if (+q.dist_m < 100) q.name = hn;
            else if (back && +q.dist_m > total - 100) { q.name = hn; q.again = true; }   // 돌아온 끝 이름표는 그래프에만
        });
        if (!c.pois.some(function (q) { return q.name === hn && +q.dist_m < 300; }))
            c.pois.unshift({ name: hn, lat: c.lat[0], lon: c.lon[0], ele_m: c.ele[0], dist_m: 0, off_route_m: 0, end: true });
        return c;
    }

    /**
     * 순수 함수 - 주소 hash 에서 이은 코스(대표 코스)의 이름 · 들머리 · 거꾸로(&title= · &head= · &rev=1) 부분만 "&…" 로. 없으면 "".
     * 찜 · 3D 공유 · 되돌아가기가 같은 이름으로 다시 열게(2026-10-30 점검: 찜에서 열면 "6구간 이어 걷기" 로 바뀌었음).
     */
    /**
     * 순수 함수 - 찜에 남길 이은 코스 주소 꼬리: joinHashExtra 에 &title= 이 없으면 지금 보이는 이름의 길(nameParts route)을 넣음
     * (2026-10-30 PC: 탐방 안내도 예시처럼 &head= 만 있는 주소로 찜하면 다시 열 때 "밤골입구 원점회귀" 로 바뀌었음).
     */
    function favJoinExtra(hash, name) {
        var x = joinHashExtra(hash), route = nameParts(name).route;
        if (!/&title=/.test(x) && route && route.length <= 60) x += "&title=" + encodeURIComponent(route);
        return x;
    }

    function joinHashExtra(hash) {
        var h = String(hash || ""), out = "";
        if (/[#&]rev=1(&|$)/.test(h)) out += "&rev=1";
        ["title", "head"].forEach(function (k) {
            var m = new RegExp("[#&](" + k + "=[^&]*)").exec(h);
            if (m && m[1].length <= 200) out += "&" + m[1];
        });
        return out;
    }

    /** 순수 함수 - 이은 코스 조각들의 서로 다른 코스 ID(같은 코스를 앞뒤로 쓰면 한 번만 받게 - 2026-10-30 점검: 밤골 8조각 · 4코스). */
    /**
     * 순수 함수 - 코스(fromApi · joinedCourse 꼴 {lat, lon, ele})를 GPX 편집의 길 점 [위도, 경도, 시각(없음), 높이]로. rev 면 거꾸로.
     * 안내도에서 이어 고른 길을 GPX 편집으로 가져와 새 코스로 만들 때(2026-11-16 홍TV님 "안내도에서 여러개를 이어서 … 코스를 만들려고").
     */
    function courseTrack(c, rev) {
        var out = [];
        for (var i = 0; c && c.lat && i < c.lat.length; i++) {
            var e = c.ele && typeof c.ele[i] === "number" && isFinite(c.ele[i]) ? Math.round(c.ele[i]) : null;
            out.push([c.lat[i], c.lon[i], null, e]);
        }
        return rev ? out.reverse() : out;
    }

    /** 순수 함수 - 기록 하나의 열쇠 "시작 시각|코스 ID" - 따라가기 내 기록 · 기록 보기 ?rec= · GPX 편집 #rec= 가 같이 씀(점검 14차 F2 - 같은 식 여러 벌). 없으면 "". */
    function recKey(r) { return r ? r.start + "|" + (r.courseId || "") : ""; }

    /** 이 기기의 내 기록 목록(따라가기가 쓰는 IndexedDB rf-records, 못 쓰는 기기는 localStorage rf-records) - 기록 보기 · GPX 편집이 같이 씀. 못 읽으면 []. */
    function myRecords() {
        var local = function () { try { var a = JSON.parse(localStorage.getItem("rf-records") || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
        return new Promise(function (resolve) {
            if (!global.indexedDB) { resolve(null); return; }
            var r = indexedDB.open("rf-records", 1);
            r.onupgradeneeded = function () { r.result.createObjectStore("r"); };   // 따라가기와 같은 모양(처음이면 빈 저장소)
            r.onerror = function () { resolve(null); };
            r.onsuccess = function () {
                var db = r.result;
                try {
                    var q = db.transaction("r", "readonly").objectStore("r").get("list");
                    q.onsuccess = function () { db.close(); resolve(Array.isArray(q.result) ? q.result : null); };
                    q.onerror = function () { db.close(); resolve(null); };
                } catch (e) { db.close(); resolve(null); }
            };
        }).then(function (list) {   // 따라가기가 IndexedDB 를 못 써 localStorage 에만 남긴 기록도 합침(따라가기 recordsReady 와 같게, 200개 - 점검 19차 H2)
            var ls = local();
            return list ? (ls.length ? mergeRecords(list, ls, 200) : list) : ls;
        });
    }

    /** 운영자 기기인가 - GET api/course-upload 의 owner(서버가 /stats 쿠키로 확인). 한 번만 묻고 기억(점검 14차 F2 - 화면마다 같은 물음 여섯 벌). root - 앞 경로("../" 등). */
    var ownerQ = null;
    var OWNER_HINT = "rf-own-hint";   // /stats 를 연 기기(stats.js) - 운영자인지 서버에 물어볼 만한 기기
    function ownerDevice(root) {
        // /stats 를 연 기기 표시(stats.js 가 남김, 비밀 아님)가 없으면 서버에 묻지 않음 - /m/ · 기록 보기를 연 손님 모두가 no-store 요청을 보냈음(점검 16차 K4).
        // 판정은 그대로 서버(rf-owner 쿠키는 HttpOnly 라 화면이 못 봄)
        var hint = false;
        try { hint = localStorage.getItem(OWNER_HINT) === "1"; } catch (e) { /* 저장소를 못 쓰면 손님 */ }
        if (!ownerQ && !hint) ownerQ = Promise.resolve(false);
        if (!ownerQ) ownerQ = fetch((root || "") + "api/course-upload", { headers: { Accept: "application/json" }, cache: "no-store" }).then(function (r) { return r.ok ? r.json() : {}; })
            .then(function (j) { return !!(j && j.owner); }).catch(function () { return false; });
        return ownerQ;
    }

    /**
     * 코스 하나를 받아 fromApi 꼴로(이은 코스 · 자른 구간이면 조각마다 받아 joinedCourse) - GPX 편집 · 코스 보기 · 코스 GPX 저장이 같이 씀
     * (점검 14차 A5, 2026-11-24: 코스 보기 · GPX 저장이 이은 ID 를 api/course 에 한 번에 물어 400 으로 실패했음). json(url) → Promise(JSON, 실패면 reject).
     */
    function courseFetch(id, json) {
        var parts = parseJoinId(id);
        if (!parts) return json("api/course?id=" + encodeURIComponent(id)).then(function (r) { return fromApi(id, r); });
        var bases = partBases(parts);
        return Promise.all(bases.map(function (b) { return json("api/course?id=" + encodeURIComponent(b)); }))
            .then(function (rs) { return joinedCourse(id, parts, partAnswers(parts, bases, rs)); });
    }
    function partBases(parts) {
        var out = [];
        (parts || []).forEach(function (p) { if (out.indexOf(p.base) < 0) out.push(p.base); });
        return out;
    }

    /** 순수 함수 - partBases 차례로 받은 답들 → 조각 차례 답(조각마다 따로 고치므로 복사). */
    function partAnswers(parts, bases, answers) {
        return parts.map(function (p) { return JSON.parse(JSON.stringify(answers[bases.indexOf(p.base)])); });
    }

    /** 순수 함수 - 코스(fromApi 모양) → /api/course 답 모양 {course, points, pois, info, spots, signs, ends}. 갈림길은 이름표로 되돌림. fly(3D) 가 이은 코스를 받는 길. */
    function toApi(c) {
        var pts = c.lon.map(function (lon, i) { return [lon, c.lat[i], c.ele[i], c.dist[i]]; });
        var at = function (d) {   // 그 거리의 점 자리
            var k = 0;
            while (k < c.dist.length - 1 && c.dist[k + 1] <= d) k++;
            return k;
        };
        var pois = (c.pois || []).slice().concat((c.junctions || []).map(function (d) { var k = at(d); return { name: JUNCTION, lat: c.lat[k], lon: c.lon[k], ele_m: c.ele[k], dist_m: d, off_route_m: 0 }; }));
        pois.sort(function (a, b) { return +a.dist_m - +b.dist_m; });
        return { course: c.course, points: pts, pois: pois, info: c.info || null, spots: c.spots || [], signs: c.signs || [], ends: c.ends || null };
    }

    /**
     * 순수 함수 - 코스 여러 개(이미 걷는 방향으로 돌린 것)를 하나로 잇습니다. 끝과 다음 처음이 떨어져 있으면 그 거리만큼 더함.
     * 이름은 "무리 N구간 · 처음 → 끝", 이름표 · 갈림길 · 위치표지 · 위험지역은 거리를 밀어 모두. id 는 이은 코스 ID, parts 는 [{id, rev}].
     */
    function joinCourses(list, id) {
        var c = { id: id, rev: false, markers: [], lon: [], lat: [], ele: [], dist: [], pois: [], junctions: [], signs: [], spots: [], info: null,
                  parts: parseJoinId(id) || [] };
        list.forEach(function (p, k) {
            var off = 0, skip = 0;
            if (c.lon.length) {
                var n = c.lon.length - 1, gap = distM(c.lat[n], c.lon[n], p.lat[0], p.lon[0]);
                off = c.dist[n] + gap;
                if (gap < 1) { skip = 1; off = c.dist[n]; }
            }
            for (var i = skip; i < p.lon.length; i++) {
                c.lon.push(p.lon[i]); c.lat.push(p.lat[i]); c.ele.push(p.ele[i]); c.dist.push(off + p.dist[i]);
            }
            (p.pois || []).forEach(function (q) {
                var r = {};
                for (var key in q) if (Object.prototype.hasOwnProperty.call(q, key)) r[key] = q[key];
                r.dist_m = off + (+q.dist_m);
                // 이은 곳의 끝 이름표는 하나만(앞 구간 도착 = 다음 구간 출발)
                // 이름표가 끝 이름이든 지점 이름표든(2026-10-12 PC: 원점회귀 그래프에 천왕봉이 바로 붙어 두 번)
                // 이은 곳 둘레 300m 안(2026-10-12 PC: 중산리 → 천왕봉 선은 천왕봉 이름표 123m 뒤에서 끝나고, 다음 구간 끝과도 115m 떨어짐)
                if (k > 0 && +q.dist_m < 150 && c.pois.some(function (o) { return o.name === q.name && Math.abs(+o.dist_m - r.dist_m) < 300; })) return;
                c.pois.push(r);
            });
            (p.junctions || []).forEach(function (d) { c.junctions.push(off + d); });
            c.signs = c.signs.concat(p.signs || []);
            c.spots = c.spots.concat(shiftSpots(p.spots, function (d) { return off + d; }, -Infinity, Infinity));
            if (k === 0 && p.access) c.access = p.access.map(function (q) { return Object.assign({}, q); });   // 길찾기는 들머리 쪽(첫 구간) 것만(2026-11-12 점검)
        });
        c.total = c.dist.length ? c.dist[c.dist.length - 1] : 0;
        c.asc = cumAscent(c.ele);
        var first = list[0].course || {}, last = list[list.length - 1].course || {}, g = nameParts(first.name).group;
        // 무리 이름: "지리산둘레길 가탄-송정" 처럼 · 가 없으면 끝의 "가-나" 를 뗀 것, "N구간 · N코스" 도 뗌
        g = String(g || String(first.name || "").replace(/\s*\(?[가-힣]+-[가-힣]+\)?\s*$/, "")).replace(/\s*\d+(?:-\d+)?\s*(?:구간|코스|\().*$/, "").trim();   // "64-3(지선3코스)" 도(routeGuides 와 같게)
        // 자전거길은 "인증센터" 를 뗌(제목이 길어 잘림 - 2026-10-12 PC)
        var short = function (x) { return x ? String(x).replace(/인증센터/g, "") : x; };
        var from = short(routeEnds(first.name).from), to = short(routeEnds(last.name).to);
        // "[백두대간 3구간]" 이 3구간째로 읽혀 헷갈림(2026-10-12 PC) - 번호가 있으면 "2~4구간", 없으면 "3구간 이어 걷기"
        var nos = list.map(function (p) { return courseNo(p.course && p.course.name); });
        var nums = nos.every(Boolean) ? nos.map(function (x) { return +String(x).split("-")[0]; }) : null;
        var unit = /코스/.test(String(first.name || "")) ? "코스" : "구간";
        var span = nums ? Math.min.apply(null, nums) + "~" + Math.max.apply(null, nums) + unit : list.length + "구간 이어 걷기";
        var asc = c.asc[c.asc.length - 1] || 0, down = descentOf(c, asc), rg = eleRange(c), lo = rg[0], hi = rg[1];
        // 처음 자리로 돌아오면 "중산리탐방지원센터 원점회귀"(2026-10-12 홍TV님 - 지리산 대표 원점회귀 코스)
        var back = c.lat.length > 1 && distM(c.lat[0], c.lon[0], c.lat[c.lat.length - 1], c.lon[c.lon.length - 1]) < 600;   // 끝이 출발 600m 안(중산리 ↔ 법계교 257m)
        var route = from && (from === to || back) ? from + " 원점회귀" : endsText(from, to);
        // 등산 조각이 하나라도 있으면 등산(2026-10-30 밤골 대표 코스: 매표소 → 효자길(둘레길 walk) 로 시작해 걷기가 됐음 - 난이도 · 시간이 빠짐)
        var kinds = list.map(function (p) { return p.course && p.course.kind; });
        c.course = { name: g + " " + span + (route ? " · " + route : ""), kind: kinds.indexOf("hike") >= 0 ? "hike" : kinds.indexOf("trek") >= 0 ? "trek" : first.kind,
                     distance_m: Math.round(c.total), ascent_m: Math.round(asc), descent_m: down,
                     ele_min_m: lo == null ? null : Math.round(lo), ele_max_m: hi == null ? null : Math.round(hi),
                     start_lat: c.lat[0], start_lon: c.lon[0], end_lat: c.lat[c.lat.length - 1], end_lon: c.lon[c.lon.length - 1] };
        return c;
    }

    /**
     * 순수 함수 - 코스(점 · 이름표)의 [가장 낮은, 가장 높은] 높이(m, 모르면 null). 이은 코스 · 자른 구간이 같이 씀.
     * 지나는 정상의 공식 높이(서버가 이름표에 ele_official 로 붙임)도 최고에 - 이은 코스는 선 높이만 봐서 백운대 836m 가 808m 로 보였음(2026-10-30 PC).
     */
    function eleRange(c) {
        var lo = null, hi = null;
        c.ele.forEach(function (e) { if (e != null) { lo = lo == null ? e : Math.min(lo, e); hi = hi == null ? e : Math.max(hi, e); } });
        (c.pois || []).forEach(function (q) { if (q.ele_official && q.ele_m != null && !(+q.off_route_m > 160)) hi = hi == null ? +q.ele_m : Math.max(hi, +q.ele_m); });
        return [lo, hi];
    }

    /**
     * 순수 함수 - 이은 코스 이름에 길 이름(#…&title=화엄사 → 노고단 → 천왕봉)을 붙임: "무리 · 길 이름"("N구간 이어 걷기" 는 뗌), 무리가 없으면 길 이름만.
     * 3D · 따라가기가 같이 씀(2026-11-03 코스 점검: 따라가기는 무리 이름이 없으면 오류로 코스를 못 열었음).
     */
    function titledName(name, title) {
        var g = nameParts(name).group;
        return (g || "").replace(/\s*\d+구간 이어 걷기$/, "") + (g ? " · " : "") + title;
    }

    /** 순수 함수 - 오르막 합(asc)과 두 끝 높이로 내리막(m). 끝 높이를 모르면 null. 이은 코스 · 자른 구간이 같이 씀. */
    function descentOf(c, asc) {
        var e0 = c.ele[0], e1 = c.ele[c.ele.length - 1];
        return e0 == null || e1 == null ? null : Math.max(0, Math.round(asc - (e1 - e0)));
    }

    function indexAt(c, d) {
        var dist = c.dist, lo = 0, hi = dist.length - 1;
        if (d <= 0) return 0;
        if (d >= c.total) return hi;
        while (hi - lo > 1) {
            var mid = (lo + hi) >> 1;
            if (dist[mid] <= d) lo = mid; else hi = mid;
        }
        return lo;
    }

    /** 진행 거리 d(m)의 위치 · 고도. 누적 거리 배열에서 이분 탐색 후 선형 보간. */
    function at(c, d) {
        var n = c.dist.length;
        if (d <= 0) return { lon: c.lon[0], lat: c.lat[0], ele: c.ele[0] };
        if (d >= c.total) return { lon: c.lon[n - 1], lat: c.lat[n - 1], ele: c.ele[n - 1] };
        var lo = indexAt(c, d), hi = lo + 1;
        var span = c.dist[hi] - c.dist[lo], t = span > 0 ? (d - c.dist[lo]) / span : 0;
        var e0 = c.ele[lo], e1 = c.ele[hi];
        return {
            lon: c.lon[lo] + (c.lon[hi] - c.lon[lo]) * t,
            lat: c.lat[lo] + (c.lat[hi] - c.lat[lo]) * t,
            ele: e0 == null || e1 == null ? null : e0 + (e1 - e0) * t
        };
    }

    /** 경사(%) - d 앞뒤 50m 고도 차. 고도를 모르면 null. */
    function grade(c, d) {
        var a = at(c, Math.max(0, d - 50)), b = at(c, Math.min(c.total, d + 50));
        var run = Math.min(c.total, d + 50) - Math.max(0, d - 50);
        if (a.ele == null || b.ele == null || run < 20) return null;
        return (b.ele - a.ele) / run * 100;
    }

    /** d 부터 끝까지 남은 오르막(m). */
    function ascentLeft(c, d) {
        var i = indexAt(c, d);
        return Math.max(0, c.asc[c.asc.length - 1] - c.asc[i]);
    }

    /**
     * 순수 함수 - 거리 재기 "코스 따라"(2026-11-22 홍TV님 "직선거리, 이은거리가 같네 … 1km마다 점이 있잖아"): 찍은 처음 · 끝 점(a, b {lat, lon})이
     * 코스 선에서 maxOff(m) 안이면 코스 위 두 자리 사이 거리(코스 1km 점과 같은 셈)와 그 방향 오르막 · 내리막(코스 고도, climbBetween). 멀면 null.
     */
    function courseBetween(c, a, b, maxOff) {
        if (!c || !c.lat || c.lat.length < 2) return null;
        var sa = snap(c, a.lat, a.lon), sb = snap(c, b.lat, b.lon);
        if (!(sa.off <= maxOff) || !(sb.off <= maxOff)) return null;
        var fwd = sb.d >= sa.d, cl = c.asc ? climbBetween(c, sa.d, sb.d) : null;
        return { m: Math.abs(sb.d - sa.d), up: cl ? (fwd ? cl.up : cl.down) : null, down: cl ? (fwd ? cl.down : cl.up) : null };
    }

    /** 순수 함수 - 코스 위 d0 → d1 사이에 오른 · 내려간 높이(m). 코스 고도로 셉니다(GPS 고도는 많이 흔들림). */
    function climbBetween(c, d0, d1) {
        var i0 = indexAt(c, Math.min(d0, d1)), i1 = indexAt(c, Math.max(d0, d1));
        var up = c.asc[i1] - c.asc[i0], e0 = c.ele ? c.ele[i0] : null, e1 = c.ele ? c.ele[i1] : null;
        var down = e0 == null || e1 == null ? 0 : Math.max(0, up - (e1 - e0));
        return { up: Math.max(0, up), down: down };
    }

    /**
     * 순수 함수 - 소모 칼로리(kcal) 추정. 몸무게 kg × (평지 거리 + 오른 높이 + 내려간 높이).
     *   걷기 · 등산: 0.7 kcal/kg/km, 오르막 0.0094 kcal/kg/m(몸을 1m 들어 올리는 일 ÷ 효율 25%), 내리막 그 1/3
     *   자전거: 0.25 kcal/kg/km(약 15km/h), 오르막은 같고 내리막은 0
     * 기기 만보계 · 심박 없이 거리 · 높이로만 셈하는 대략값입니다.
     */
    function kcal(kind, kg, distM, upM, downM) {
        var bike = kind === "bike";
        return Math.round(kg * ((bike ? 0.25 : 0.7) * distM / 1000 + 0.0094 * upM + (bike ? 0 : 0.0031) * downM));
    }

    /** 순수 함수 - 걸음 수 추정. 보폭 = 키 × 0.415(등산은 오르내림으로 10% 짧게). 자전거는 null. */
    function steps(kind, cm, distM) {
        if (kind === "bike") return null;
        var stride = cm / 100 * 0.415 * (kind === "walk" ? 1 : 0.9);
        return Math.round(distM / stride);
    }

    /** d 다음의 이름표(출발 자리 것은 빼고). 없으면 null. */
    /**
     * 경로 밖 이름표(들머리 가는 길의 주차장 · 버스 정류장 - routefly-batch 가 들머리 1km 안에서 넣음).
     * 지도에는 보이되 '다음 지점' · 음성 · 그래프 이름 · 비행 자막에는 쓰지 않습니다.
     */
    function isAccess(p) { return +p.off_route_m > (isTopName(p.name) ? 160 : 100); }

    /**
     * 봉우리 · 고개 이름인가 - 능선 길이 꼭대기를 비켜 가 경로에서 조금 멀어도(배치는 150m 까지 넣음) 경로 위 지점으로 봅니다.
     * 2026-10-10 PC: 상재봉 1코스 소지봉(경로에서 95m)이 지도 · 그래프에 안 보였음.
     */
    /**
     * 순수 함수 - 출발보다 100m 넘게 높은 곳에서 끝나는 코스(백담사 → 소청봉 같은 오르기만 하는 코스)인지. 높이(ele, null 섞임)를 모르면 false.
     * 도착 문자 "무사히 내려왔어요" 가 정상에서 어색함(2026-11-19 홍TV님) - 이런 코스는 "무사히 도착했어요".
     */
    function endsHigh(ele) {
        var e = (ele || []).filter(function (v) { return v != null; });
        return e.length > 1 && e[e.length - 1] - e[0] >= 100;
    }

    /**
     * 순수 함수 - 3D 화면 영상 모드(?video=1, 2026-11-20 홍TV님 "마무리에 3D 비행") 설정. 아니면 null.
     * sat=1 일 때만 위성사진(V-World 약관에 방송 · 복제는 사전 승낙 문구가 있어 기본은 지형만 - docs/youtube/v2/README.md),
     * secs - from ~ to 구간을 날아갈 초(3 ~ 120), from · to - 코스의 몇 분의 몇(0 ~ 1)부터 어디까지(잘못되면 처음부터 끝까지).
     */
    function videoOpts(search) {
        var q = String(search || "");
        if (!/[?&]video=1(&|$)/.test(q)) return null;
        function num(k) { var m = new RegExp("[?&]" + k + "=([0-9.]+)").exec(q), v = m ? parseFloat(m[1]) : NaN; return isFinite(v) ? v : null; }
        var from = Math.min(Math.max(num("from") || 0, 0), 1), to = num("to") == null ? 1 : Math.min(Math.max(num("to"), 0), 1), secs = num("secs");
        if (to <= from) { from = 0; to = 1; }
        // rec - 내 기록 3D 비행을 이 화면에서 영상 파일로 만듦(2026-11-22 홍TV님 - 유튜버용, app.js videoRecord)
        // tall - 세로(쇼츠 9:16)로 잘라 찍음(2027-01-02 발전 검토 다1 - 넓은 PC 화면에서도 쇼츠 모양)
        return { sat: /[?&]sat=1(&|$)/.test(q), secs: secs == null ? null : Math.min(Math.max(secs, 3), 120), from: from, to: to, rec: /[?&]rec=1(&|$)/.test(q), tall: /[?&]tall=1(&|$)/.test(q) };
    }

    /**
     * 순수 함수 - 3D 비행 영상 그림 크기(2027-01-02 다1). w · h - 지도 그림(픽셀), tall - 세로(쇼츠 9:16)로 가운데를 잘라 씀(화면이 이미 그보다 좁으면 그대로).
     * 돌려줌 {sx, sw, W, H} - 지도에서 가져올 가로 자리 · 폭, 영상 크기(긴 쪽 1920 까지 · 짝수).
     */
    function videoCrop(w, h, tall) {
        var sw = tall && w * 16 > h * 9 ? Math.round(h * 9 / 16) : w, sx = Math.round((w - sw) / 2), k = Math.min(1, 1920 / Math.max(sw, h));
        return { sx: sx, sw: sw, W: Math.round(sw * k / 2) * 2, H: Math.round(h * k / 2) * 2 };
    }

    /**
     * 순수 함수 - 영상을 찍는 동안 지도 그림의 픽셀 배율(PC-465: 세로 영상이 창 높이만큼만 나왔음 - 창 800 이면 450x800). cw · ch - 지도 칸 CSS 크기, dpr - 기기 배율.
     * 세로는 높이 1920, 가로는 긴 쪽 1920 이 되게 키움(기기 배율보다 작게는 안 함, 3 까지).
     */
    function videoPixelRatio(cw, ch, dpr, tall) {
        var d = dpr > 0 ? dpr : 1, need = tall ? 1920 / Math.max(1, ch) : 1920 / Math.max(1, cw, ch);
        return Math.min(3, Math.max(d, need));
    }

    /** 순수 함수 - 영상 주소를 세로(쇼츠)로: # 앞에 &tall=1. */
    function videoTallUrl(url) {
        var u = String(url || ""), i = u.indexOf("#");
        return i < 0 ? u + "&tall=1" : u.slice(0, i) + "&tall=1" + u.slice(i);
    }

    /**
     * 순수 함수 - 3D 비행 영상의 지점 자막(2027-01-02 다1 - 지나는 곳 이름이 영상에 없었음). 코스 지점(c.pois - 경로에서 먼 들머리 · 입구 isAccess 는 뺌)과
     * 100대 명산 정상(peaks [{name, lat, lon}] · elev {id 또는 이름: 공식 높이} - 코스 점에서 80m 안일 때만). 높이는 공식 값만(지점 ele_official · 명산 elev).
     * 돌려줌 [{d(코스 거리 m), text}] 거리 차례. 150m 안에 둘이면 명산을 남김, 같은 글은 한 번.
     */
    function videoCaps(c, peaks, elev, en) {
        var out = [], nm = function (x) { return en ? enName(x) : String(x); };
        ((c && c.pois) || []).forEach(function (p) {
            var n = String(p.name || "").trim();
            if (!n || p.dist_m == null || isAccess(p)) return;
            out.push({ d: +p.dist_m, text: nm(n) + (p.ele_official && p.ele_m != null ? " " + num(+p.ele_m) + " m" : ""), peak: false });
        });
        (peaks || []).forEach(function (pk) {
            var e = elev && elev[pk.id || pk.name], bi = -1, bd = 80;
            if (e == null || !c || !c.lat) return;
            for (var i = 0; i < c.lat.length; i++) { var x = distM(pk.lat, pk.lon, c.lat[i], c.lon[i]); if (x <= bd) { bd = x; bi = i; } }
            if (bi >= 0) out.push({ d: c.dist[bi], text: "▲ " + nm(pk.name) + " " + num(+e) + " m", peak: true });
        });
        out.sort(function (a, b) { return a.d - b.d; });
        var kept = [], seen = {};
        out.forEach(function (x) {
            if (seen[x.text]) return;
            var last = kept[kept.length - 1];
            if (last && x.d - last.d < 150) { if (x.peak && !last.peak) { delete seen[last.text]; kept[kept.length - 1] = x; seen[x.text] = 1; } return; }
            kept.push(x); seen[x.text] = 1;
        });
        return kept.map(function (x) { return { d: x.d, text: x.text }; });
    }

    function isTopName(name) { return /(봉|산|령|재|고개|峰|정상)(\s*\(.*\))?$/.test(String(name || "").trim()); }

    function nextPoi(c, d) {
        var best = null;
        c.pois.forEach(function (p) {
            if (isAccess(p)) return;
            var pd = +p.dist_m;
            if (pd > d + 15 && (best == null || pd < +best.dist_m)) best = p;
        });
        return best;
    }

    /**
     * 순수 함수 - GPX 글 → 길마다 {name, track:[[위도, 경도, 시각ms|null, 높이|null]]}(GPX 편집 studio.html, 2026-10-31 홍TV님).
     * trk 하나가 길 하나(조각 trkseg 는 이어 붙임), trk 가 없으면 rte. 점은 솎지 않음(편집용). 브라우저 없이도 돌게 정규식으로.
     */
    function gpxTracks(text) {
        var src = String(text || ""), out = [];
        if (src.length > GPX_MAX_CHARS) throw new Error("GPX 파일이 너무 큽니다(30MB 까지).");
        if (!/<gpx[\s>]/.test(src)) throw new Error("GPX 파일이 아닙니다.");
        var unesc = function (x) { return String(x).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim(); };
        function pts(block, tag) {
            var re = new RegExp("<" + tag + "\\b([^>]*?)(?:/>|>([\\s\\S]*?)</" + tag + ">)", "g"), m, a = [];
            while ((m = re.exec(block))) {
                var la = /\blat\s*=\s*["']([^"']+)["']/.exec(m[1]), lo = /\blon\s*=\s*["']([^"']+)["']/.exec(m[1]);
                var lat = la ? +la[1] : NaN, lon = lo ? +lo[1] : NaN;
                if (!isFinite(lat) || !isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180 || (lat === 0 && lon === 0)) continue;
                var body = m[2] || "", e = /<ele>\s*([^<]+)<\/ele>/.exec(body), t = /<time>\s*([^<]+)<\/time>/.exec(body);
                var ev = e ? +e[1] : NaN, tv = t ? Date.parse(t[1].trim()) : NaN;
                a.push([lat, lon, isFinite(tv) ? tv : null, isFinite(ev) ? ev : null]);
            }
            return a;
        }
        function nameOf(block) { var n = /<name>([\s\S]*?)<\/name>/.exec(block.replace(/<(trkseg|rtept|trkpt)\b[\s\S]*$/, "")); return n ? unesc(n[1]) : ""; }
        var re = /<trk\b[^>]*>([\s\S]*?)<\/trk>/g, m;
        while ((m = re.exec(src))) { var tr = pts(m[1], "trkpt"); if (tr.length >= 2) out.push({ name: nameOf(m[1]), track: tr }); }
        if (!out.length) { re = /<rte\b[^>]*>([\s\S]*?)<\/rte>/g; while ((m = re.exec(src))) { var rt = pts(m[1], "rtept"); if (rt.length >= 2) out.push({ name: nameOf(m[1]), track: rt }); } }
        if (!out.length) throw new Error("GPX 에 경로 점이 2개보다 적습니다(trk · rte).");
        var meta = /<metadata>[\s\S]*?<name>([\s\S]*?)<\/name>/.exec(src);
        out.forEach(function (x, i) { if (!x.name) x.name = (meta ? unesc(meta[1]) : "GPX") + (out.length > 1 ? " " + (i + 1) : ""); });
        return out;
    }

    /** 순수 함수 - 길 요약: 거리(m) · 오르막 · 내리막(10m 문턱, trackClimb) · 걸린 시간(ms, 시각이 있을 때) · 점 수. */
    function trackStats(track) {
        var t = track || [], d = 0;
        for (var i = 1; i < t.length; i++) d += distM(t[i - 1][0], t[i - 1][1], t[i][0], t[i][1]);
        var t0 = null, t1 = null;
        t.forEach(function (p) { if (p[2] != null) { if (t0 == null) t0 = p[2]; t1 = p[2]; } });
        return { dist: d, up: trackClimb(t), down: trackClimb(t.slice().reverse()), ms: t0 != null && t1 > t0 ? t1 - t0 : null, n: t.length,
            hasEle: t.some(function (p) { return p[3] != null; }) };
    }

    /** 순수 함수 - atM(m) 에서 둘로 나눔(나눈 점은 양쪽에 다). 한쪽이 점 2개가 안 되면 null. */
    function splitTrack(track, atM) {
        var t = track || [], d = 0, k = 0;
        for (var i = 1; i < t.length; i++) { d += distM(t[i - 1][0], t[i - 1][1], t[i][0], t[i][1]); if (d >= atM) { k = i; break; } }
        if (k < 1 || k > t.length - 2) return null;
        return [t.slice(0, k + 1), t.slice(k)];
    }

    /** 순수 함수 - 두 길 잇기(b 의 첫 점이 a 의 끝과 5m 안이면 겹친 점 하나 뺌). */
    function joinTracks(a, b) {
        var x = (a || []).slice(), y = b || [];
        if (x.length && y.length && distM(x[x.length - 1][0], x[x.length - 1][1], y[0][0], y[0][1]) < 5) y = y.slice(1);
        // 붙일 길의 시각이 앞 길 끝보다 이르면(다른 날 · 뒤집은 길) 그 시각은 비움 - GPX 시각이 뒤로 가지 않게(점검 11차 A15)
        var lastT = null;
        for (var i = x.length - 1; i >= 0 && lastT == null; i--) if (typeof x[i][2] === "number") lastT = x[i][2];
        var firstT = null;
        for (var k = 0; k < y.length && firstT == null; k++) if (typeof y[k][2] === "number") firstT = y[k][2];
        if (lastT != null && firstT != null && firstT < lastT) y = y.map(function (p) { return [p[0], p[1], null].concat(p.slice(3)); });
        return x.concat(y);
    }

    /**
     * 순수 함수 - 두 길을 어느 끝끼리 이을지(2026-11-16 홍TV님 "잇기가 되는 것이 있고 안 되는 것이 있어": 예전에는 고른 길 끝 → 붙일 길 처음만 재서
     * 방향이 반대인 길은 손으로 뒤집어야 했고, 붙일 길이 고른 길 앞에 닿으면 아예 못 이었음). 네 가지 끝 짝 가운데 가장 가까운 것.
     * 고른 길 a 의 방향은 그대로 두고 b 를 뒤집거나 앞에 붙임. 같은 거리면 아래 차례(뒤에 그대로가 먼저).
     * 돌려줌 {gap(m), how: "ab" 뒤에 · "ab~" 뒤집어 뒤에 · "ba" 앞에 · "b~a" 뒤집어 앞에, track: 이은 길}.
     */
    function joinPlan(a, b) {
        var A0 = a[0], A1 = a[a.length - 1], B0 = b[0], B1 = b[b.length - 1];
        var d = function (p, q) { return distM(p[0], p[1], q[0], q[1]); };
        var ps = [{ gap: d(A1, B0), how: "ab" }, { gap: d(A1, B1), how: "ab~" }, { gap: d(B1, A0), how: "ba" }, { gap: d(B0, A0), how: "b~a" }];
        var best = ps[0];
        for (var i = 1; i < ps.length; i++) if (ps[i].gap < best.gap) best = ps[i];
        var rb = best.how.indexOf("~") >= 0 ? reverseTrack(b) : b;
        best.track = best.how.charAt(0) === "a" ? joinTracks(a, rb) : joinTracks(rb, a);
        return best;
    }

    /**
     * 순수 함수 - 이웃 두 점 사이가 가장 먼 곳 {m, at(그 앞까지 거리 m)} - 곧은 선(산을 가로지르는 선)이 든 길을 코스로 만들지 않게(2026-11-16 홍TV님
     * "이런 코스는 만들면 안 돼잖아": 🔗 잇기가 2km 떨어진 두 끝을 곧은 선으로 이었음). track: [[위도, 경도, …]…]. 점이 둘 안 되면 {m: 0, at: 0}.
     */
    var JOIN_GAP_M = 200;
    /**
     * 순수 함수 - 점 줄이기(더글러스-퓨커, tolM 미터 안에서 모양이 같게 - 점검 11차 E6). 처음 · 끝은 늘 남기고 남긴 점의 시각 · 높이는 그대로.
     * 올리기 전 큰 GPX(점 몇 만 개)를 가볍게. track: [[위도, 경도, 시각, 높이]…].
     */
    function simplifyTrack(track, tolM) {
        var t = track || [], n = t.length;
        if (n < 3) return t.slice();
        var lat0 = t[0][0] * Math.PI / 180, kx = 111320 * Math.cos(lat0), ky = 110540;
        var xy = t.map(function (p) { return [p[1] * kx, p[0] * ky]; }), keep = new Array(n), stack = [[0, n - 1]];
        keep[0] = keep[n - 1] = true;
        while (stack.length) {
            var se = stack.pop(), a = se[0], b = se[1], ax = xy[a][0], ay = xy[a][1], dx = xy[b][0] - ax, dy = xy[b][1] - ay, L = dx * dx + dy * dy, far = -1, fd = tolM;
            for (var i = a + 1; i < b; i++) {
                var px = xy[i][0] - ax, py = xy[i][1] - ay, u = L ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0, d = Math.hypot(px - u * dx, py - u * dy);
                if (d > fd) { fd = d; far = i; }
            }
            if (far > 0) { keep[far] = true; stack.push([a, far], [far, b]); }
        }
        return t.filter(function (p, i) { return keep[i]; });
    }

    /**
     * 순수 함수 - 점 사이가 stepM 넘으면 사이에 점을 더 둠(높이 그래프가 맞게). 단 maxM(곧은 선 한도 JOIN_GAP_M) 넘는 사이는 그대로 -
     * 2026-11-22 점검: GPX 편집 "다 그림" 이 곧은 선 위에도 30m 마다 점을 채워 longestJump · 서버 CourseUploadServlet.check 가 그린 곧은 선을 못 잡았음.
     */
    function densify(track, stepM, maxM) {
        var t = track || [], out = t.length ? [t[0]] : [];
        for (var i = 1; i < t.length; i++) {
            var a = t[i - 1], b = t[i], d = distM(a[0], a[1], b[0], b[1]), k = d <= maxM ? Math.floor(d / stepM) : 0;
            for (var j = 1; j <= k; j++) out.push([a[0] + (b[0] - a[0]) * j / (k + 1), a[1] + (b[1] - a[1]) * j / (k + 1)]);
            out.push(b);
        }
        return out;
    }

    function longestJump(track) {
        var t = track || [], best = { m: 0, at: 0 }, d = 0;
        for (var i = 1; i < t.length; i++) {
            var g = distM(t[i - 1][0], t[i - 1][1], t[i][0], t[i][1]);
            if (g > best.m) best = { m: g, at: d };
            d += g;
        }
        return best;
    }

    /**
     * 순수 함수 - 길을 거꾸로(끝 → 처음). 시각은 걸린 시간 그대로 앞으로 가게 비춤(t0 + t1 - t) - 그대로 뒤집으면 GPX 시각이 줄어드는 차례가 되어
     * 다른 앱이 이상하게 읽고 "걸린 시간" 이 없어졌음(점검 11차 A15, 2026-11-16). 점: [위도, 경도, 시각, 높이].
     */
    function reverseTrack(track) {
        var t = (track || []).slice().reverse(), ts = t.map(function (p) { return p[2]; }).filter(function (v) { return typeof v === "number"; });
        if (!ts.length) return t;
        var sum = Math.min.apply(null, ts) + Math.max.apply(null, ts);
        return t.map(function (p) { return typeof p[2] === "number" ? [p[0], p[1], sum - p[2]].concat(p.slice(3)) : p; });
    }

    /**
     * 순수 함수 - GPX 편집 "⭕ 원점회귀로"(2026-11-16 홍TV님: 안내도에서 연 지리산 고리가 법계교에서 시작해 탐방지원센터에서 끝났음).
     * 출발 · 도착 한쪽이 지나온 길 위(touchM 안)에 있으면 그 사이를 같은 길로 한 번 더 걸어 출발 = 도착으로 만듦.
     * - 도착이 앞부분 길 위: 그 자리 → 출발을 거꾸로 뒤에 붙임(출발은 그대로)
     * - 출발이 뒷부분 길 위: 도착 → 그 자리를 거꾸로 앞에 붙임(도착이 새 출발 - 들머리에서 갈림길까지 올라갔다 고리를 돌고 내려옴)
     * 둘 다 되면 더하는 길이 짧은 쪽. 더한 점은 시각을 비움(같은 시각 두 번 없게). track: [[위도, 경도, 시각, 높이]…].
     * 돌려줌: {track, addM, at: "end"|"start"} · 이미 원점회귀면 {same: true} · 안 되면 {nearM: 지나온 길과 가장 가까운 거리}.
     */
    var LOOP_SAME_M = 30;
    function loopTrack(track, touchM) {
        var t = track || [], n = t.length, lim = touchM || 50;
        if (n < 3) return { nearM: Infinity };
        var s = t[0], e = t[n - 1];
        if (distM(s[0], s[1], e[0], e[1]) < LOOP_SAME_M) return { same: true };
        var cum = [0];
        for (var i = 1; i < n; i++) cum.push(cum[i - 1] + distM(t[i - 1][0], t[i - 1][1], t[i][0], t[i][1]));
        var total = cum[n - 1], nearE = { d: Infinity }, nearS = { d: Infinity };
        var bare = function (p) { return [p[0], p[1], null, p.length > 3 ? p[3] : null]; };
        // 도착이 지나온 길 위(출발에서 30m 넘게 간 곳) - 그 자리 j 에서 출발까지 거꾸로.
        // 도착 바로 앞(도착에서 touchM 안으로 이어진 끝 꼬리)만 빼고 찾음 - 예전에는 앞쪽 절반만 봐서 들머리 → 고리가 고리보다 길면 못 했음(점검 11차 A14)
        var tail = n - 1, head = 0;
        while (tail > 0 && distM(e[0], e[1], t[tail][0], t[tail][1]) < lim) tail--;
        while (head < n - 1 && distM(s[0], s[1], t[head][0], t[head][1]) < lim) head++;
        for (var j = 1; j <= tail; j++) {
            var dj = distM(e[0], e[1], t[j][0], t[j][1]);
            if (cum[j] >= LOOP_SAME_M && dj < nearE.d) nearE = { d: dj, k: j, addM: cum[j], at: "end" };
        }
        // 출발이 지나온 길 위(도착에서 30m 넘게 떨어진 곳, 출발 바로 뒤 머리는 빼고) - 도착에서 그 자리 k 까지 거꾸로 앞에
        for (var k = n - 2; k >= head && k > 0; k--) {
            var dk = distM(s[0], s[1], t[k][0], t[k][1]), back = total - cum[k];
            if (back >= LOOP_SAME_M && dk < nearS.d) nearS = { d: dk, k: k, addM: back, at: "start" };
        }
        // 각 쪽에서 가장 가까운 점(갈림길 자리)으로 - 둘 다 닿으면 더하는 길이 짧은 쪽
        var ok = [nearE, nearS].filter(function (x) { return x.d < lim; }).sort(function (a, b) { return a.addM - b.addM; }), best = ok[0];
        if (!best) return { nearM: Math.round(Math.min(nearE.d, nearS.d)) };
        var out = best.at === "end" ? t.concat(t.slice(0, best.k).reverse().map(bare))
            : t.slice(best.k + 1).reverse().map(bare).concat(t);
        return { track: out, addM: Math.round(best.addM), at: best.at };
    }

    /** 순수 함수 - 가운데(d0 ~ d1 m)를 뺀 앞 · 뒤 두 토막(GPX 편집 "가운데 지우기", 2026-10-31). 한쪽이 점 2개 안 되면 그 토막은 빈 배열. */
    function cutMiddle(track, d0, d1) {
        var t = track || [], d = 0, a = [], b = [];
        for (var i = 0; i < t.length; i++) {
            if (i) d += distM(t[i - 1][0], t[i - 1][1], t[i][0], t[i][1]);
            if (d <= d0) a.push(t[i]); else if (d >= d1) b.push(t[i]);
        }
        return { a: a.length > 1 ? a : [], b: b.length > 1 ? b : [] };
    }

    /**
     * 순수 함수 - routefly 코스 선(/api/trails: [{id, coords:[[경도, 위도]…]}]) → osmRoute 가 읽는 모양(node · way).
     * 선끼리 joinM(기본 15m) 안에 닿는 점은 이어 줌(갈림길 - 코스마다 점이 따로라). 0.0002° 칸으로 가까운 점만 견줌.
     * 2026-10-31 PC: 공용 Overpass 가 PC 에서도 시간 초과 · 429 - 우리 서버 코스 선으로 먼저 길 찾기.
     */
    function trailsToElements(trails, joinM) {
        var lim = joinM || 15, out = [], id = 1, grid = {}, cell = 0.0002;
        (trails || []).forEach(function (t, k) {
            var ids = [];
            (t.coords || []).forEach(function (c) {
                var n = { type: "node", id: id++, lat: +c[1], lon: +c[0], t: k };
                out.push(n);
                ids.push(n.id);
                var g = Math.floor(n.lat / cell) + ":" + Math.floor(n.lon / cell);
                (grid[g] = grid[g] || []).push(n);
            });
            if (ids.length > 1) out.push({ type: "way", id: "t" + k, nodes: ids, tags: { highway: "path" } });
        });
        var r = Math.ceil(lim / 20) + 1;
        out.forEach(function (n) {
            if (n.type !== "node") return;
            var gy = Math.floor(n.lat / cell), gx = Math.floor(n.lon / cell);
            for (var dy = -r; dy <= r; dy++) for (var dx = -r; dx <= r; dx++) {
                (grid[(gy + dy) + ":" + (gx + dx)] || []).forEach(function (m) {
                    if (m.t !== n.t && m.id > n.id && distM(n.lat, n.lon, m.lat, m.lon) <= lim) out.push({ type: "way", id: "j" + n.id + "_" + m.id, nodes: [n.id, m.id], tags: { highway: "path" } });
                });
            }
        });
        return out;
    }

    /**
     * 순수 함수 - 받은 GPX 가 이미 있는 코스인지(2026-11-01 홍TV님 "없는 코스면 점검해서 올림"): track([위도, 경도, …] 점들) 가운데
     * routefly 코스 선(/api/trails: [{coords:[[경도, 위도]…]}]) 어느 마디에서 m(기본 30m) 안에 있는 점의 몫(0~1). 점이 없으면 0.
     * 마디는 0.002° 칸에 나눠 두고 그 점 칸과 둘레 칸의 마디만 견줌.
     */
    function overlapShare(track, trails, m) {
        var lim = m || 30, cell = 0.002, grid = {}, pts = (track || []).filter(function (p) { return p && isFinite(p[0]) && isFinite(p[1]); });
        if (!pts.length) return 0;
        (trails || []).forEach(function (t) {
            var c = t && t.coords || [];
            for (var i = 1; i < c.length; i++) {
                var a = c[i - 1], b = c[i], seg = [+a[1], +a[0], +b[1], +b[0]];
                var y0 = Math.floor(Math.min(seg[0], seg[2]) / cell), y1 = Math.floor(Math.max(seg[0], seg[2]) / cell);
                var x0 = Math.floor(Math.min(seg[1], seg[3]) / cell), x1 = Math.floor(Math.max(seg[1], seg[3]) / cell);
                if ((y1 - y0 + 1) * (x1 - x0 + 1) > 400) continue;   // 이상하게 긴 마디(자료 오류)는 뺌
                for (var y = y0; y <= y1; y++) for (var x = x0; x <= x1; x++) (grid[y + ":" + x] = grid[y + ":" + x] || []).push(seg);
            }
        });
        var hit = 0;
        pts.forEach(function (p) {
            var ky = 110540, kx = 111320 * Math.cos(p[0] * Math.PI / 180), gy = Math.floor(p[0] / cell), gx = Math.floor(p[1] / cell), near = false;
            for (var dy = -1; dy <= 1 && !near; dy++) for (var dx = -1; dx <= 1 && !near; dx++) {
                (grid[(gy + dy) + ":" + (gx + dx)] || []).some(function (s) {
                    var ax = (s[1] - p[1]) * kx, ay = (s[0] - p[0]) * ky, bx = (s[3] - p[1]) * kx, by = (s[2] - p[0]) * ky, vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
                    var u = l2 ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / l2)) : 0;
                    near = Math.hypot(ax + u * vx, ay + u * vy) <= lim;
                    return near;
                });
            }
            if (near) hit++;
        });
        return hit / pts.length;
    }

    /**
     * 순수 함수 - 남에게서 받은 GPX 점검(2026-11-22 홍TV님 - 폰 · 시계로 만든 GPX 를 주고받음). track [[위도, 경도], …], trails = /api/trails 의 [{id, name, coords:[[경도, 위도]]}].
     * jumps: 이웃 점 사이가 JOIN_GAP_M 넘는 곧은 선 수 · longest(m) - 손으로 그린 길이나 GPS 가 끊긴 곳.
     * same: 서로 80% 넘게 겹치고(GPX 점의 80% 가 그 코스 30m 안 · 그 코스 점의 80% 가 GPX 30m 안) 길이도 비슷한(짧은 쪽이 긴 쪽의 80% 넘게 - 코스 선은 점 간격이
     * 고르지 않아 점 몫만으로는 훨씬 긴 코스도 같다고 볼 수 있음) routefly 코스 가운데 가장 많이 겹치는 것 {id, name, share} 또는 null.
     */
    var SAME_SHARE = 0.8;
    function gpxCheck(track, trails) {
        var t = track || [], jumps = 0, longest = 0, best = null, len = 0;
        for (var i = 1; i < t.length; i++) {
            var g = distM(t[i - 1][0], t[i - 1][1], t[i][0], t[i][1]);
            len += g;
            if (g > JOIN_GAP_M) jumps++;
            if (g > longest) longest = g;
        }
        var line = [{ coords: t.map(function (p) { return [p[1], p[0]]; }) }];
        (trails || []).forEach(function (tr) {
            if (!tr || !tr.coords || tr.coords.length < 2) return;
            var tl = 0;
            for (var k = 1; k < tr.coords.length; k++) tl += distM(tr.coords[k - 1][1], tr.coords[k - 1][0], tr.coords[k][1], tr.coords[k][0]);
            if (Math.min(tl, len) < SAME_SHARE * Math.max(tl, len)) return;
            var a = overlapShare(t, [tr]);
            if (a < SAME_SHARE) return;
            var b = overlapShare(tr.coords.map(function (p) { return [p[1], p[0]]; }), line), s = Math.min(a, b);
            if (b >= SAME_SHARE && (!best || s > best.share)) best = { id: tr.id, name: tr.name, share: s };
        });
        return { jumps: jumps, longest: longest, same: best };
    }

    /** 걸을 수 있는 OSM 길 종류(GPX 편집 길 그리기 - Overpass 질의 · 길 찾기, tools/park-gaps 와 같은 범위). */
    var WALK_WAYS = "path|footway|steps|track|bridleway|pedestrian|cycleway|residential|unclassified|service|living_street|tertiary";

    /**
     * 순수 함수 - Overpass 답(elements: way{nodes, tags} · node{id, lat, lon})에서 from → to([위도, 경도]) 가장 짧은 걷는 길(GPX 편집 3단계, 2026-10-31 홍TV님).
     * 출입금지(access · foot = no · private)는 뺌. 처음 · 끝은 snapM(기본 200m) 안의 가장 가까운 길 점에 붙임. 다익스트라(이진 힙).
     * → {pts:[[위도, 경도]…], dist(m, 붙는 거리 포함), snap:[처음 m, 끝 m]} 또는 {error}.
     */
    function osmRoute(elements, from, to, snapM) {
        var lim = snapM || 200, nodes = {}, adj = {};
        (elements || []).forEach(function (e) { if (e.type === "node") nodes[e.id] = [e.lat, e.lon]; });
        (elements || []).forEach(function (w) {
            if (w.type !== "way" || !w.nodes || w.nodes.length < 2) return;
            var g = w.tags || {};
            if (/^(no|private)$/.test(String(g.access || g.foot || ""))) return;
            for (var i = 1; i < w.nodes.length; i++) {
                var a = w.nodes[i - 1], b = w.nodes[i];
                if (!nodes[a] || !nodes[b]) continue;
                var m = distM(nodes[a][0], nodes[a][1], nodes[b][0], nodes[b][1]);
                (adj[a] = adj[a] || []).push([b, m]);
                (adj[b] = adj[b] || []).push([a, m]);
            }
        });
        var ids = Object.keys(adj);
        if (!ids.length) return { error: "둘레에 걷는 길이 없습니다." };
        var near = function (p) { var best = null, bd = Infinity; ids.forEach(function (id) { var x = distM(p[0], p[1], nodes[id][0], nodes[id][1]); if (x < bd) { bd = x; best = id; } }); return [best, bd]; };
        var s = near(from), t = near(to);
        if (s[1] > lim || t[1] > lim) return { error: "찍은 자리 " + lim + "m 안에 길이 없습니다(" + Math.round(Math.max(s[1], t[1])) + "m)." };
        var dist = {}, prev = {}, heap = [[0, s[0]]];
        dist[s[0]] = 0;
        var pushH = function (x) { heap.push(x); var i = heap.length - 1; while (i) { var p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; var tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp; i = p; } };
        var popH = function () {
            var top = heap[0], last = heap.pop();
            if (heap.length) { heap[0] = last; var i = 0; for (;;) { var l = 2 * i + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; var tmp = heap[m]; heap[m] = heap[i]; heap[i] = tmp; i = m; } }
            return top;
        };
        while (heap.length) {
            var cu = popH(), u = cu[1];
            if (cu[0] > dist[u]) continue;
            if (u === t[0]) break;
            adj[u].forEach(function (e) {
                var v = String(e[0]), nd = dist[u] + e[1];
                if (dist[v] === undefined || nd < dist[v]) { dist[v] = nd; prev[v] = u; pushH([nd, v]); }
            });
        }
        if (dist[t[0]] === undefined) return { error: "두 점을 잇는 길이 없습니다." };
        var seq = [t[0]];
        while (seq[0] !== s[0]) seq.unshift(prev[seq[0]]);
        return { pts: seq.map(function (id) { return [nodes[id][0], nodes[id][1]]; }), dist: dist[t[0]] + s[1] + t[1], snap: [Math.round(s[1]), Math.round(t[1])] };
    }

    /** 순수 함수 - 길 → GPX 1.1 글(이름 · 종류 · 점마다 높이 · 시각이 있으면). */
    /**
     * 순수 함수 - 올릴 코스 이름 "북한산 숨은벽 · 밤골 → 백운대 → 우이동"(2026-11-01 홍TV님 "[산 · 코스 이름] 들머리 - 정상 - 날머리").
     * 묶음(산 · 코스 이름)과 길(들머리 → 정상 → 날머리)은 " · " 하나로, 길은 " → " 로 - 목록 · 따라가기가 이 꼴로 들머리 · 날머리를 읽음(nameParts · routeEnds).
     * 칸 안의 " · " · "→" · 괄호는 지움. 빈 칸은 뺌, 길이 없으면 묶음만. 보낸 사람(만든 이)은 이름에 넣지 않고 코스 화면에 따로 한 줄(2026-11-01 홍TV님 "이름은 깨끗하게").
     */
    function courseName(o) {
        function f(x) { return String(x || "").replace(/\s*(·|→)\s*/g, " ").replace(/[()]/g, "").replace(/\s+/g, " ").trim(); }
        o = o || {};
        var head = [f(o.mountain), f(o.title)].filter(Boolean).join(" ");
        var route = [f(o.start), f(o.top), f(o.end)].filter(Boolean).join(" → ");
        return head && route ? head + " · " + route : head || route;
    }

    /**
     * 순수 함수 - 코스 ID → 출처 {kind:"source", text, en, checked:false}(서버 CourseSource.of 와 같은 앞부분 - 2026-11-01 홍TV님).
     * 서버 답의 course.source 가 먼저이고, 이것은 그 칸이 없을 때(받아 둔 옛 코스 · 내 GPX)만. 이은 코스는 첫 구간 것. 올린 코스(u-)는 만든 이를 몰라 null, 모르는 앞부분도 null.
     */
    function courseSource(id) {
        var parts = parseJoinId(id), base = parts && parts.length ? parts[0].base : String(id || "");
        var P = [["knps-", "국립공원공단", "Korea National Park Service"], ["frst-", "산림청", "Korea Forest Service"],
                 ["drnb-", "한국관광공사 두루누비", "Korea Tourism Organization Durunubi"],
                 ["kmp-", "한국등산·트레킹지원센터", "Korea Hiking & Trekking Support Center"], ["kmf-", "한국등산·트레킹지원센터", "Korea Hiking & Trekking Support Center"],
                 ["osm", "OpenStreetMap", "OpenStreetMap"]];
        if (isGpxId(base)) return { kind: "source", text: "내 GPX", en: "My GPX", checked: false };
        for (var i = 0; i < P.length; i++) if (base.indexOf(P[i][0]) === 0) return { kind: "source", text: P[i][1], en: P[i][2], checked: false };
        return null;
    }

    /**
     * 순수 함수 - 코스 GPX 를 누구나 💾 저장해도 되는가(2026-11-24 홍TV님 "너가 보기에 다운받을 수 있는 것만. 걸리는 것은 못 받게").
     * 되는 것: 공공데이터포털 "이용허락범위 제한 없음" 을 확인한 자료 - 국립공원공단(knps- · frst-9000NN 선형시설) · 산림청 등산로(frst-) ·
     *   한국등산·트레킹지원센터(kmp- · kmf-)(routefly-batch docs/public-gpx-sources.md), OpenStreetMap(osm…, ODbL - 출처 표시하면 됨),
     *   routefly 가 직접 만든 코스(u- 인데 만든 이가 "routefly" - 홍TV님).
     * 안 되는 것: 두루누비(drnb- - API 이용 조건 미확인, 누리집 GPX 는 공공누리 4유형 변경금지 · 상업 금지), 다른 사람이 보낸 코스(u- + 만든 이 이름 - 동의는 "공개 코스" 까지), 내 GPX · 모르는 것.
     * src - 서버가 준 course.source(CourseSource, 없으면 null). 이은 코스(쉼표 · @)는 조각 모두 되어야 함.
     */
    function courseGpxFree(id, src) {
        var parts = parseJoinId(id), ids = parts && parts.length ? parts.map(function (p) { return p.base; }) : [String(id || "")];
        return ids.every(function (b) {
            if (b.indexOf("u-") === 0) return !parts && !!src && src.kind === "maker" && src.text === "routefly" && !src.checked && !src.partner;   // 보낸 사람 이름이 routefly 여도 남의 코스(checked)는 아님(점검 14차 B4)
            return /^(knps-|frst-|kmp-|kmf-|osm)/.test(b);
        });
    }
    /** 순수 함수 - 💾 코스 GPX 에 넣는 출처 한 줄(코스 출처 + 지명 · 이름의 OpenStreetMap ODbL). */
    function courseGpxCredit(id, src, en) {
        var s = src || courseSource(id), who = s ? (s.kind === "maker" && s.from ? s.from : en ? s.en || s.text : s.text) : "";   // 올린 코스에 길 출처가 있으면 그것(2026-12-04)
        var osm = "© OpenStreetMap contributors (ODbL)";
        if (!who || /^OpenStreetMap$/.test(who)) return (en ? "Source: " : "출처: ") + osm + " · routefly";
        return (en ? "Source: " : "출처: ") + who + (s.kind === "maker" ? "" : en ? " (public data)" : " (공공데이터)") + (en ? " · names: " : " · 지명: ") + osm + (who === "routefly" ? "" : " · routefly");
    }

    /** 순수 함수 - 출처 · 만든 이 글(CourseSource.line 과 같음): "출처: 국립공원공단" · "만든 이: 시험대장 (routefly 점검)" · 제휴는 "[제휴]". 없으면 "". */
    function sourceText(s, en) {
        if (!s || !s.text) return "";
        var t = (en && s.en) || s.text;
        if (s.kind !== "maker") return (en ? "Source: " : "출처: ") + t;
        return (en ? "Made by: " : "만든 이: ") + t + (s.partner ? (en ? " [Partner]" : " [제휴]") : s.checked ? (en ? " (checked by routefly)" : " (routefly 점검)") : "")
            + (s.from ? (en ? " · Route data: " : " · 길: ") + s.from : "");   // 길 출처(2026-12-04 홍TV님 - 공공 코스를 이어 올린 코스, CourseSource.line 과 같음)
    }

    /**
     * 순수 함수 - GPX 파일의 길 출처(2026-12-04 홍TV님 "어느 코스의 GPX 를 열어 이었는지 기억했다가 올릴 때") - 💾 코스 GPX 머리 <metadata><desc> 의 courseGpxCredit 글에서
     * "출처: 한국등산·트레킹지원센터 (공공데이터) · 지명: …" → "한국등산·트레킹지원센터", OpenStreetMap 글은 "OpenStreetMap". routefly 만 · 내 GPX · 출처 없는 파일은 "".
     */
    function gpxSource(text) {
        var m = /<metadata>[\s\S]*?<desc>([\s\S]*?)<\/desc>[\s\S]*?<\/metadata>/.exec(String(text || ""));
        if (!m) return "";
        var d = m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&amp;/g, "&").trim();
        // 출처가 둘(잇기 "A · B" - GPX 편집 💾 도 남김, 2026-12-04)이어도 " · 지명:" · 끝의 " · routefly" 앞까지 모두
        var w = /^(?:출처|Source):\s*(.+?)(?:\s*\((?:공공데이터|public data)\))?(?: · (?:지명|names):| · routefly$|$)/.exec(d);
        if (!w) return "";
        var out = [];
        w[1].split(" · ").forEach(function (x) {
            x = x.trim();
            if (/OpenStreetMap/.test(x)) x = "OpenStreetMap";
            if (x && x !== "routefly" && x !== "내 GPX" && x !== "My GPX" && out.indexOf(x) < 0) out.push(x);
        });
        return out.join(" · ").slice(0, 40);
    }
    /** 순수 함수 - 길 출처 둘을 합침(🔗 잇기 - 같은 이름은 한 번, " · " 로 이음, 40자까지). */
    function mergeSource(a, b) {
        var out = [];
        [a, b].forEach(function (x) { String(x || "").split(" · ").forEach(function (y) { y = y.trim(); if (y && out.indexOf(y) < 0) out.push(y); }); });
        return out.join(" · ").slice(0, 40);
    }

    function trackGpx(name, kind, track, opt) {
        var esc = function (x) { return String(x).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); };
        var t = track || [], first = t[0] && t[0][2], wpts = "", meta = "";
        // 💾 저장 파일에는 출발 · 정상(가장 높은 점) · 도착 표시와 만든 때(점검 11차 E6, 2026-11-16 홍TV님 "전부 작업해") - 올리기 · 보내기는 점만(서버가 trkpt 만 읽음)
        if (opt && opt.wpt && t.length > 1) {
            var hi = -1;
            t.forEach(function (p, i) { if (p[3] != null && (hi < 0 || p[3] > t[hi][3])) hi = i; });
            var w = function (p, nm) { return '<wpt lat="' + p[0] + '" lon="' + p[1] + '">' + (p[3] != null ? "<ele>" + Math.round(p[3] * 10) / 10 + "</ele>" : "") + "<name>" + esc(nm) + "</name></wpt>\n"; };
            wpts = w(t[0], opt.en ? "Start" : "출발") + (hi > 0 && hi < t.length - 1 ? w(t[hi], opt.en ? "Highest point" : "가장 높은 곳") : "") + w(t[t.length - 1], opt.en ? "Finish" : "도착");
            meta = "<metadata><name>" + esc(name || "GPX") + "</name>" + (opt.credit ? "<desc>" + esc(opt.credit) + "</desc>" : "") + (typeof first === "number" ? "<time>" + new Date(first).toISOString() + "</time>" : "") + "</metadata>\n";
        }
        return '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="routefly studio" xmlns="http://www.topografix.com/GPX/1/1">\n' + meta + wpts
            + "<trk><name>" + esc(name || "GPX") + "</name>" + (kind ? "<type>" + esc(kind) + "</type>" : "") + "<trkseg>\n"
            + (track || []).map(function (p) {
                return '<trkpt lat="' + p[0] + '" lon="' + p[1] + '">' + (p[3] != null ? "<ele>" + Math.round(p[3] * 10) / 10 + "</ele>" : "")
                    + (p[2] != null ? "<time>" + new Date(p[2]).toISOString() + "</time>" : "") + "</trkpt>";
            }).join("\n") + "\n</trkseg></trk>\n</gpx>\n";
    }

    /**
     * 📮 routefly 에 코스 보내기 - 따라가기 내 기록(hike.js)과 GPX 편집(studio.js, 2026-11-02 홍TV님 "GPX 편집을 누구나 - 올리기 대신 보내기")이 같이 씀.
     * 서버(CourseSubmitServlet)가 받는 한도: 본문 3MB(CourseUploadServlet.MAX_BODY) · 점 10~5만 개 · 이름 2~60자 - 보내기 전에 여기서 먼저 알려 줌(서버도 다시 봄).
     * 동의 글에 "내가 직접 걸은 기록" 을 넣음(2026-11-02 홍TV님) - 서버의 agree:true 뜻은 그대로.
     */
    var SUBMIT_MAX_BODY = 3 * 1024 * 1024, SUBMIT_MAX_POINTS = 50000, SUBMIT_SENDER_KEY = "rf-submit-sender";
    function submitAgree() {
        return tr("내가 직접 걸은 기록입니다(다른 앱 · 사이트에서 받은 남의 기록은 보내지 마세요). 위 내용을 읽었고 보내는 데 동의합니다",
            "This is a track I walked myself (please do not send other people's tracks taken from other apps or sites). I have read the above and agree to send it");
    }
    /** 순수 함수 - 보낼 본문(시각은 빼고 선 모양 · 높이만, agree:true). */
    function submitBody(name, sender, kind, note, track) {
        return { name: name, sender: sender, kind: kind, note: note, agree: true,
            gpx: trackGpx(name, kind, (track || []).map(function (p) { return [p[0], p[1], null, p[3]]; })) };
    }
    /** 순수 함수 - 보내기 전 점검: 보내도 되면 null, 아니면 까닭(서버 한도와 같음). bodyLen = JSON 본문 글자 수. */
    function submitProblem(name, track, bodyLen) {
        var n = (track || []).length;
        if (String(name || "").trim().length < 2 || String(name).trim().length > 60) return tr("코스 이름을 2~60자로 적어 주세요.", "Please enter a course name (2-60 characters).");
        if (n < 10) return tr("기록 점이 너무 적습니다(10개 넘게).", "Too few points (needs more than 10).");
        if (n > SUBMIT_MAX_POINTS) return tr("기록 점이 너무 많습니다(5만 개까지) - 길을 나눠 보내 주세요.", "Too many points (up to 50,000) - please split the track.");
        if (bodyLen > SUBMIT_MAX_BODY) return tr("GPX 가 너무 큽니다(3MB 까지) - 길을 나눠 보내 주세요.", "The GPX is too big (up to 3 MB) - please split the track.");
        return null;
    }
    /** 순수 함수 - JSON 이 아닌 실패 응답(nginx · 요청 제한 등)의 말. */
    function submitFail(status) {
        if (status === 429) return tr("요청이 너무 잦습니다. 잠시 뒤(오늘 더 못 보내면 내일) 다시 보내 주세요.", "Too many requests. Please try again later (or tomorrow).");
        if (status === 413) return tr("GPX 가 너무 큽니다 - 길을 나눠 보내 주세요.", "The GPX is too big - please split the track.");
        return tr("보내지 못했습니다(HTTP " + status + "). 잠시 뒤 다시 보내 주세요.", "Could not send (HTTP " + status + "). Please try again later.");
    }
    /**
     * 보내기 창 - o = {name, kind, track, sent(알림 글)}. 앞 · 뒤 자르기는 GPX 편집의 ✂ 도구로 먼저(2026-11-24 - 따라가기 내 기록의 등록 요청은 GPX 편집으로 옮김).
     * 보내도 화면의 기록 · 편집 중인 길은 그대로(창만 닫힘). 보낸 사람 이름은 이 기기에 기억(rf-submit-sender).
     */
    function submitSheet(o) {
        var track = o.track || [], sender = "";
        try { sender = localStorage.getItem(SUBMIT_SENDER_KEY) || ""; } catch (e) { /* 처음 */ }
        var wrap = document.createElement("div");
        wrap.setAttribute("role", "dialog");
        wrap.setAttribute("aria-label", tr("코스로 보내기", "Send as a course"));
        wrap.style.cssText = "position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;padding:12px";
        var box = document.createElement("div");
        box.style.cssText = "background:#1b2430;color:#e9eef4;border-radius:14px;padding:14px;width:min(440px,100%);max-height:96vh;overflow:auto;font-size:15px";
        var ls = "display:block;margin-top:10px", is = "display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:9px;border-radius:8px;border:1px solid #3a4655;background:#0f1720;color:#e9eef4;font-size:15px";
        box.innerHTML = '<b style="font-size:17px">' + tr("📮 routefly 에 코스로 보내기", "📮 Send to routefly as a course") + '</b>'
            + '<label style="' + ls + '">' + tr("코스 이름", "Course name") + '<input type="text" class="nm" maxlength="60" style="' + is + '"></label>'
            + '<label style="' + ls + '">' + tr("보내는 사람 이름(올리면 코스 화면에 \"만든 이\" 로 보임 · 비우면 익명)", "Your name (shown as \"Made by\" on the course screens if published · leave empty to stay anonymous)") + '<input type="text" class="sd" maxlength="20" style="' + is + '"></label>'
            + '<label style="' + ls + '">' + tr("종류", "Type") + '<select class="kd" style="' + is + '"><option value="hike">' + tr("⛰️ 등산", "⛰️ Hiking") + '</option><option value="walk">' + tr("🚶 걷기", "🚶 Walking") + '</option><option value="bike">' + tr("🚴 자전거", "🚴 Cycling") + '</option></select></label>'
            + '<label style="' + ls + '">' + tr("메모(골라서 - 들머리 · 주차 등)", "Note (optional - trailhead, parking, etc.)") + '<textarea class="nt" maxlength="200" rows="2" style="' + is + '"></textarea></label>'
            + '<p class="tip" style="margin:10px 0 6px">' + tr("길 모양 · 코스 이름 · 보낸 사람 이름을 routefly 가 점검해 공개 코스로 올릴 수 있습니다(메모는 운영자 점검에만 씀). 시각 · 사진 · 사진 메모는 보내지 않습니다. 집 근처 출발 · 도착 부분은 먼저 자르세요.",
                "routefly may review the line, course name and your name and publish them as a public course (the note is only for our review). Times, photos and photo notes are not sent. Trim the start and end near your home first.")
            + ' <a href="' + tr("privacy.html", "privacy-en.html") + '#course-submit" target="_blank" rel="noopener" style="color:#38d9ea">' + tr("개인정보처리방침", "Privacy policy") + '</a></p>'
            + '<p style="margin:0"><span class="km tip"></span></p>'
            + '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:10px"><input type="checkbox" class="ag" style="margin-top:3px"><span class="agt"></span></label>'
            + '<p class="er" role="alert" style="color:#ff8787;margin:8px 0 0"></p>'
            + '<p style="display:flex;gap:8px;margin:12px 0 0"><button type="button" class="no" style="flex:1">' + tr("취소", "Cancel") + '</button><button type="button" class="go main" style="flex:1">' + tr("보내기", "Send") + '</button></p>';
        box.querySelector(".agt").textContent = submitAgree();
        box.querySelector(".nm").value = String(o.name || "").slice(0, 60);
        box.querySelector(".sd").value = sender;
        box.querySelector(".kd").value = /^(hike|walk|bike)$/.test(o.kind) ? o.kind : "hike";
        wrap.appendChild(box);
        document.body.appendChild(wrap);
        function close() { wrap.remove(); }
        box.querySelector(".km").textContent = km(trackStats(track).dist) + " km";
        box.querySelector(".no").onclick = close;
        wrap.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
        var go = box.querySelector(".go"), er = box.querySelector(".er");   // 알림(toast)은 이 창 아래에 깔려 창 안에 씀
        go.onclick = function () {
            var name = box.querySelector(".nm").value.trim(), kind = box.querySelector(".kd").value;
            sender = box.querySelector(".sd").value.trim();
            var body = JSON.stringify(submitBody(name, sender, kind, box.querySelector(".nt").value.trim(), track));
            var why = submitProblem(name, track, body.length);
            if (why) { er.textContent = why; return; }
            if (!box.querySelector(".ag").checked) { er.textContent = tr("안내를 읽고 동의에 체크해 주세요.", "Please read the notice and tick the box."); return; }
            er.textContent = "";
            try { if (sender) localStorage.setItem(SUBMIT_SENDER_KEY, sender); else localStorage.removeItem(SUBMIT_SENDER_KEY); } catch (e) { /* 이번만 */ }
            go.disabled = true;
            fetch("api/course-submit", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body: body })
                .then(function (res) { return res.json().catch(function () { return { success: false, message: submitFail(res.status) }; }); })
                .then(function (j) {
                    if (!j || j.success === false) throw new Error(j && j.message || "?");
                    close();
                    if (o.sent) o.sent(tr("보냈습니다 - 점검 뒤 코스 목록에 올라갑니다(이미 있는 코스면 올리지 않을 수 있습니다)", "Sent - after review it will appear in the course list (we may skip it if the trail already exists)"));
                })
                .catch(function (e) { go.disabled = false; er.textContent = tr("보내지 못했습니다: ", "Could not send: ") + (e && e.message || e); });
        };
        box.querySelector(".nm").focus();
    }

    /**
     * 순수 함수 - 기록 점들의 앞 · 뒤를 자름(코스로 올리기 전, 2026-10-31 홍TV님 "앱 안에서 자르는 기능 - 관리자만").
     * cut0 · cut1 = 앞 · 뒤에서 뺄 거리(m). 남는 점 · 남는 길이 · 자른 자리(앞 · 뒤 점 번호). 남는 점이 2개 안 되면 track 은 빈 배열.
     */
    function trimTrack(track, cut0, cut1) {
        var t = track || [], cum = [0];
        for (var i = 1; i < t.length; i++) cum.push(cum[i - 1] + distM(t[i - 1][0], t[i - 1][1], t[i][0], t[i][1]));
        var total = cum.length ? cum[cum.length - 1] : 0, a = 0, b = t.length - 1;
        while (a < t.length && cum[a] < (cut0 || 0)) a++;
        while (b >= 0 && total - cum[b] < (cut1 || 0)) b--;
        var ok = b - a >= 1;
        return { track: ok ? t.slice(a, b + 1) : [], from: a, to: b, total: total, kept: ok ? cum[b] - cum[a] : 0 };
    }

    /**
     * 순수 함수 - 기록 점 [위도, 경도, 시각, 높이] 가운데 높이가 없는 점은 코스의 지형 높이로(코스에서 maxOff m 안일 때만).
     * 2026-10-31 홍TV님 gpx.studio: 시험 걷기 · 높이를 안 주는 폰의 GPX 를 열면 높이 그래프가 0 이었음(화면엔 오른 높이 178m). 새 배열 - 원래 기록은 그대로.
     */
    /**
     * 순수 함수 - 기압 높이(2026-12-23 홍TV님 "기압계도 진행해" - 등산 시계처럼): 기록 점의 기압 p[5](hPa, 앱 기압계)를 높이로 바꿔 p[3] 에.
     * 기압 높이는 오르내림(모양)은 정확하지만 날씨로 통째로 흘러가서, 코스 30m 안 점의 지형 높이(코스 ele)와 견준 차이를 앞뒤 10분 가운데값으로 맞춤(가민의 "GPS 로 맞춤" 과 같은 생각 -
     * GPS 높이는 우리나라에서 약 25m 높게 나와 코스 지형 높이를 먼저 씀). 코스 가까운 점이 3개 안 되면 GPS 높이(p[3])로 맞춤. 그것도 없으면 그대로.
     * 맞출 점이 없는 때(코스 밖 오래)는 가장 가까운 때의 차이를 씀. 기압이 없는 점은 그대로.
     * → {track: 새 배열(넣은 점은 그대로), src: "dem" 코스 지형 · "gps" · null 안 바꿈}.
     */
    var BARO_WIN_MS = 600000;
    function baroAlt(hpa) { return 44330.8 * (1 - Math.pow(hpa / 1013.25, 0.190263)); }   // 표준 대기 기압 높이(m)
    function baroEle(c, track, maxOff) {
        track = track || [];
        var lim = maxOff == null ? 30 : maxOff, idx = [], prev = null, i;
        for (i = 0; i < track.length; i++) { var h = track[i][5]; if (h != null && isFinite(h) && h > 300 && h < 1100 && typeof track[i][2] === "number") idx.push(i); }
        if (idx.length < 3) return { track: track, src: null };
        var pa = idx.map(function (j) { return baroAlt(track[j][5]); }), ref = [], src = "dem", n = 0;
        idx.forEach(function (j, k) {
            var e = null;
            if (c && c.dist && c.ele) { var sn = snap(c, track[j][0], track[j][1], prev); prev = sn.d; if (sn.off <= lim) e = at(c, sn.d).ele; }
            ref.push(e != null && isFinite(e) ? e - pa[k] : null);
            if (e != null) n++;
        });
        if (n < 3) {
            src = "gps"; n = 0;
            ref = idx.map(function (j, k) { var g = track[j][3]; if (g != null && isFinite(g)) { n++; return g - pa[k]; } return null; });
            if (n < 3) return { track: track, src: null };
        }
        var out = track.map(function (p) { return p.slice(); }), lo = 0, hi = 0;
        idx.forEach(function (j, k) {
            var t = track[j][2];
            while (lo < idx.length && track[idx[lo]][2] < t - BARO_WIN_MS) lo++;
            while (hi < idx.length && track[idx[hi]][2] <= t + BARO_WIN_MS) hi++;
            var w = [];
            for (var q = lo; q < hi; q++) if (ref[q] != null) w.push(ref[q]);
            if (!w.length) {   // 앞뒤 10분에 맞출 점이 없음 - 가장 가까운 때의 것
                var best = null, bd = Infinity;
                for (q = 0; q < idx.length; q++) if (ref[q] != null && Math.abs(track[idx[q]][2] - t) < bd) { bd = Math.abs(track[idx[q]][2] - t); best = ref[q]; }
                w = [best];
            }
            w.sort(function (a, b) { return a - b; });
            var off = w.length % 2 ? w[(w.length - 1) / 2] : (w[w.length / 2 - 1] + w[w.length / 2]) / 2;
            out[j][3] = Math.round(pa[k] + off);
        });
        // 기압이 없는 점(기압계가 잠깐 늦음)은 앞뒤 기압 점 사이를 시각으로 이어 줌 - 2분 안일 때만(점검 18차 H3: GPS 높이가 섞여 그래프가 톱니였음)
        for (var a = 0; a + 1 < idx.length; a++) {
            var j0 = idx[a], j1 = idx[a + 1], t0 = track[j0][2], t1 = track[j1][2];
            if (j1 - j0 < 2 || !(t1 > t0) || t1 - t0 > 120000) continue;
            for (var m = j0 + 1; m < j1; m++) {
                var tm = track[m][2];
                if (typeof tm !== "number") continue;
                out[m][3] = Math.round(out[j0][3] + (out[j1][3] - out[j0][3]) * (tm - t0) / (t1 - t0));
            }
        }
        return { track: out, src: src };
    }

    function fillTrackEle(c, track, maxOff) {
        var lim = maxOff == null ? 100 : maxOff, prev = null;
        return (track || []).map(function (p) {
            if (!c || !c.dist || p[3] != null) return p;
            var s = snap(c, p[0], p[1], prev);
            prev = s.d;
            var e = s.off <= lim ? at(c, s.d).ele : null;
            if (e == null) return p;
            var q = p.slice();   // 오차 p[4] · 기압 p[5] 는 그대로(점검 18차 H1 - 전에는 4칸으로 잘려 GPX 의 rf:acc · rf:hpa 가 빠졌음)
            q[3] = Math.round(e);
            return q;
        });
    }

    /**
     * GPS 위치 → 코스 위 진행 거리 d 와 코스에서 벗어난 거리 off(m).
     * 같은 길을 오가거나 도는 코스에서 엉뚱한 쪽에 붙지 않게, 지난 자리(prevD) 앞뒤 800m 를 먼저 보고
     * 거기서 멀면(80m 넘게) 전체에서 다시 찾습니다.
     */
    function snap(c, lat, lon, prevD) {
        var kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110540;
        function search(i0, i1) {
            var best = { d: 0, off: Infinity }, cands = [];
            for (var i = Math.max(0, i0); i < Math.min(c.lon.length - 1, i1); i++) {
                var ax = (c.lon[i] - lon) * kx, ay = (c.lat[i] - lat) * ky;
                var bx = (c.lon[i + 1] - lon) * kx, by = (c.lat[i + 1] - lat) * ky;
                var dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
                var t = len2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2)) : 0;
                var px = ax + dx * t, py = ay + dy * t, off = Math.sqrt(px * px + py * py);
                var cand = { d: c.dist[i] + (c.dist[i + 1] - c.dist[i]) * t, off: off };
                if (off < best.off) best = cand;
                if (prevD != null) cands.push(cand);
            }
            // 같은 길을 갔다가 되돌아오는 코스(갔던 길로 내려옴)에서는 두 자리가 똑같이 가깝습니다 - 지난 자리에 가까운 쪽으로
            // (먼저 지나간 자리에 붙으면 진행 거리가 뒤로 튀어 "되돌아감" 으로 잘못 봅니다)
            if (prevD != null) {
                var minOff = best.off;
                cands.forEach(function (q) {
                    if (q.off <= minOff + 10 && Math.abs(q.d - prevD) < Math.abs(best.d - prevD)) best = q;
                });
            }
            return best;
        }
        if (prevD != null && isFinite(prevD)) {
            var near = search(indexAt(c, prevD - 800), indexAt(c, prevD + 800) + 1);
            if (near.off <= 80) return near;
            var all = search(0, c.lon.length);
            return all.off + 30 < near.off ? all : near;
        }
        return search(0, c.lon.length);
    }

    /** 코스 길이에 맞는 km 표시 간격(1 · 2 · 5 · 10 · 20 · 50km) - 표시가 20개 안쪽이 되게. */
    function kmStep(total) {
        var steps = [1000, 2000, 5000, 10000, 20000, 50000];
        for (var i = 0; i < steps.length; i++) if (total / steps[i] <= 20) return steps[i];
        return 100000;
    }

    /** 순수 함수 - 지점 이름으로 아이콘(이름표 종류는 표에 없어 이름 끝말로 봅니다). */
    /**
     * 이름표 그림. Windows 10 글꼴에도 있는 이모지만 씁니다(🪨 · 🛖 · 🛕 처럼 최근 이모지는 빈칸으로 보임).
     * 걷기길 · 자전거길 지명(해수욕장 · 공원 · 역 · 항 · 다리 · 인증센터)도.
     */
    var UNIV = /^(서울|부산|대구|인천|광주|대전|울산|강원|충북|충남|전북|전남|경북|경남|제주|목포|순천|군산|창원|안동|공주|전주|청주|춘천|원주|강릉|포항|진주|여수|목원|한밭|부경|경상|경기|한림|동아|조선|영남|계명|인하|아주|한남|배재|우석|원광|호남|동신|초당|세한|한서|선문|호서|상지|가톨릭관동)대$/;
    function poiIcon(name) {
        var n = (name || "").replace(/\(.*\)$/, "").trim();
        if (/인증센터/.test(n)) return "🚲";
        if (/(지원센터|안내소|안내센터|분소|매표소|사무소)/.test(name)) return "ℹ️";
        if (/주차장/.test(n)) return "🅿️";
        if (/(정류장|정류소)$/.test(n)) return "🚏";
        if (/케이블카/.test(n)) return "🚡";
        if (/(대피소|산장|쉼터|휴게소)/.test(n)) return "🏠";
        if (/(해수욕장|해변|해안)/.test(n)) return "🏖️";
        if (/(등대|항|포구|선착장|부두)$/.test(n)) return "⚓";
        if (/(역|터미널)$/.test(n)) return "🚉";
        // 학교("…학교" 가 다리 "교" 로 보이지 않게 먼저) - "목포대" 처럼 도시 이름 + 대는 대학(2026-10-13 홍TV님: 서해랑길 20코스 목포대가 바위 🗻). 비선대 · 문장대 같은 바위는 그대로
        if (/(대학교|대학|학교|초교|중교|고교|캠퍼스)$/.test(n) || UNIV.test(n)) return "🏫";
        if (/(대교|다리|교)$/.test(n)) return "🌉";
        if (/(공원|수목원|광장)$/.test(n) || /공원/.test(n)) return "🌳";
        if (/시장$/.test(n)) return "🛒";
        if (/(호|저수지|댐|보)$/.test(n)) return "💧";
        if (/폭포/.test(n)) return "💧";
        if (/(굴|동굴)$/.test(n)) return "🕳️";
        if (/(사|암)$/.test(n)) return "🏯";
        if (/(령|재|고개|치|목)$/.test(n)) return "🚩";
        if (/(봉|산|정상|峰)$/.test(n) || /정상/.test(n)) return "⛰️";
        if (/전망대$/.test(n)) return "🔭";
        if (/(대|바위)$/.test(n)) return "🗻";
        return "📍";
    }

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    /** 순수 함수 - 갈림길 d 에서 코스가 꺾는 쪽(앞뒤 40m 방향 차이). "오른쪽 길" · "왼쪽 길" · "직진". */
    function turnWord(c, d) {
        var a = at(c, Math.max(0, d - 40)), m = at(c, d), b = at(c, Math.min(c.total, d + 40));
        var b1 = bearingOf(a.lat, a.lon, m.lat, m.lon), b2 = bearingOf(m.lat, m.lon, b.lat, b.lon);
        var diff = ((b2 - b1 + 540) % 360) - 180;
        if (LANG === "en") return Math.abs(diff) < 25 ? "go straight" : (Math.abs(diff) < 60 ? "bear " : "turn ") + (diff > 0 ? "right" : "left");
        if (Math.abs(diff) < 25) return "직진";
        return (Math.abs(diff) < 60 ? "살짝 " : "") + (diff > 0 ? "오른쪽 길" : "왼쪽 길");
    }

    function bearingOf(lat1, lon1, lat2, lon2) {
        var r = Math.PI / 180, y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);
        var x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r);
        return (Math.atan2(y, x) / r + 360) % 360;
    }

    /**
     * 순수 함수 - 위경도 → UTM-K(EPSG:5179, GRS80 · 중앙경선 127.5° · 원점 38° · 축척 0.9996 · 1,000,000 / 2,000,000).
     * 국가지점번호를 셈하려고 씁니다(WGS84 와 GRS80 차이는 무시해도 되는 수준).
     */
    function utmk(lat, lon) {
        var a = 6378137, f = 1 / 298.257222101, e2 = 2 * f - f * f, ep2 = e2 / (1 - e2), k0 = 0.9996;
        var r = Math.PI / 180, phi = lat * r, lam = lon * r, phi0 = 38 * r, lam0 = 127.5 * r;
        function M(p) {
            var e4 = e2 * e2, e6 = e4 * e2;
            return a * ((1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * p - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * Math.sin(2 * p)
                + (15 * e4 / 256 + 45 * e6 / 1024) * Math.sin(4 * p) - (35 * e6 / 3072) * Math.sin(6 * p));
        }
        var N = a / Math.sqrt(1 - e2 * Math.sin(phi) * Math.sin(phi)), T = Math.tan(phi) * Math.tan(phi);
        var C = ep2 * Math.cos(phi) * Math.cos(phi), A = (lam - lam0) * Math.cos(phi);
        var x = 1000000 + k0 * N * (A + (1 - T + C) * Math.pow(A, 3) / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * Math.pow(A, 5) / 120);
        var y = 2000000 + k0 * (M(phi) - M(phi0) + N * Math.tan(phi) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * Math.pow(A, 4) / 24
            + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * Math.pow(A, 6) / 720));
        return { x: x, y: y };
    }

    /**
     * 순수 함수 - 국가지점번호(예: "다사 5371 5148"). 구조대가 쓰는 전국 10m 격자 주소 - 산의 위치표지판에 적힌 번호와 같은 체계.
     * 글자는 100km 칸(가~아), 숫자는 그 안의 동 · 북 거리를 10m 단위로. 범위 밖이면 null.
     */
    function nationalPoint(lat, lon) {
        var p = utmk(lat, lon), L = "가나다라마바사아";
        var ix = Math.floor(p.x / 100000) - 7, iy = Math.floor(p.y / 100000) - 13;
        if (ix < 0 || ix > 7 || iy < 0 || iy > 7) return null;
        var pad = function (v) { v = String(Math.floor(v)); while (v.length < 4) v = "0" + v; return v; };
        return L.charAt(ix) + L.charAt(iy) + " " + pad((p.x % 100000) / 10) + " " + pad((p.y % 100000) / 10);
    }

    /** 순수 함수 - 그날 해 지는 시각(ms, 그 위치 기준). 극지방처럼 해가 안 지면 null. (Almanac for Computers 공식) */
    function sunset(dateMs, lat, lon) { return sunTime(dateMs, lat, lon, false); }
    /** 순수 함수 - 그 날 해 뜨는 시각(산 소개 페이지, 2026-10-14). 계산은 sunset 과 같음. */
    function sunrise(dateMs, lat, lon) { return sunTime(dateMs, lat, lon, true); }

    function sunTime(dateMs, lat, lon, rise) {
        // 그 자리의 날짜로(경도로 어림한 현지 시각) - UTC 날짜를 쓰면 한국 아침 9시 전은 전날 일몰이 나왔음(2026-10-14 PC: 08:00 출발에 일몰 경고)
        var r = Math.PI / 180, d = new Date(dateMs + lon / 15 * 3600000);
        var start = Date.UTC(d.getUTCFullYear(), 0, 0), N = Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - start) / 86400000);
        var lngHour = lon / 15, t = N + ((rise ? 6 : 18) - lngHour) / 24;
        var Mn = 0.9856 * t - 3.289;
        var L = (Mn + 1.916 * Math.sin(Mn * r) + 0.020 * Math.sin(2 * Mn * r) + 282.634 + 360) % 360;
        var RA = (Math.atan(0.91764 * Math.tan(L * r)) / r + 360) % 360;
        RA = (RA + (Math.floor(L / 90) * 90 - Math.floor(RA / 90) * 90)) / 15;
        var sinDec = 0.39782 * Math.sin(L * r), cosDec = Math.cos(Math.asin(sinDec));
        var cosH = (Math.cos(90.833 * r) - sinDec * Math.sin(lat * r)) / (cosDec * Math.cos(lat * r));
        if (cosH > 1 || cosH < -1) return null;
        var H = (rise ? 360 - Math.acos(cosH) / r : Math.acos(cosH) / r) / 15;
        var UT = ((H + RA - 0.06571 * t - 6.622 - lngHour) % 24 + 24) % 24;
        var day = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()), out = day + UT * 3600000;
        // UT 는 0~24시라 해 뜨는 시각(한국 아침 = 전날 UTC 저녁)은 하루 뒤로 나옴 - 현지 날짜가 그 날이 되게 맞춤
        var local = Math.floor((out + lngHour * 3600000 - day) / 86400000);
        return out - local * 86400000;
    }

    /**
     * 종류별 이름 · 표준 빠르기 - 예상 시간에 씁니다. 등산 · 장거리(hike · trek)는 국립공원공단 기준 1km 에 34분(쉬는 시간 포함, 오르막 · 내리막 따로 더하지 않음 -
     * 2026-11-04 홍TV님 "공단과 동일하게 해. 산에서 휴식 시간도 산행이라고 봐야지": 공단 공식 시간 560개가 경사와 상관없이 1km 중앙 34분, MountainServlet.MIN_PER_KM).
     * 걷기(해안길 · 도로 둘레길 - 공단 자료 밖)는 예전처럼 시속 4km + 오르막 600m/h + 내리막 300m 에 10분(CoursePageServlet.WALK_RULE).
     */
    var KINDS = {
        hike: { label: "등산", kmh: 60 / 34, climb: 0, down: 0, icon: "⛰️", act: "산행", sos: "등산 중", simKmh: 3.5, svg: "hiker" },
        walk: { label: "걷기", kmh: 4, climb: 600, down: 1800, icon: "🚶", act: "걷기", sos: "걷기 중", simKmh: 4, svg: "walker" },
        bike: { label: "자전거", kmh: 15, climb: 0, down: 0, icon: "🚴", act: "라이딩", sos: "자전거 타던 중", simKmh: 15, svg: "cyclist" },
        // 2026-10-10: 등산 · 걷기가 애매한 코스(선자령순환등산로 등) - 두 탭 모두에 나오고, 따라가기는 등산과 같은 말 · 속도
        trek: { label: "등산 · 걷기", kmh: 60 / 34, climb: 0, down: 0, icon: "🥾", act: "산행", sos: "산행 중", simKmh: 3.5, svg: "hiker" }
    };

    var KINDS_EN = { hike: { label: "Hiking", act: "Hike", sos: "hiking" }, walk: { label: "Walking", act: "Walk", sos: "walking" },
                     bike: { label: "Cycling", act: "Ride", sos: "cycling" }, trek: { label: "Hiking · Walking", act: "Hike", sos: "hiking" } };

    /** 종류별 사람 그림(흰색, 24×24) - 비행 화면의 현재 위치 배지. 등산은 스틱 든 등산객, 걷기는 걷는 사람, 자전거는 자전거 탄 사람. */
    var PERSON = {
        hiker: '<g fill="#fff"><circle cx="13" cy="4" r="2.2"/>'
            + '<path d="M11.2 7.6l-2.6 1.6-1 4 1.6.4.8-3 1.2-.6-1 5.2-2.4 5.6 1.8.8 2.4-5.4 1.8 2v5h1.9v-5.8l-2.2-2.6.6-3 1 1.6 2.6.6.4-1.7-2-.5-1.6-2.8c-.5-.8-1.5-1.2-2.4-.9z"/>'
            + '<path d="M18.6 9.2l-1 .2 1.2 13.4h.9z"/></g>',
        walker: '<g fill="#fff"><circle cx="13" cy="4" r="2.2"/>'
            + '<path d="M11.2 7.6l-2.6 1.6-1 4 1.6.4.8-3 1.2-.6-1 5.2-2.4 5.6 1.8.8 2.4-5.4 1.8 2v5h1.9v-5.8l-2.2-2.6.6-3 1 1.6 2.6.6.4-1.7-2-.5-1.6-2.8c-.5-.8-1.5-1.2-2.4-.9z"/></g>',
        cyclist: '<g fill="none" stroke="#fff" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
            + '<circle cx="5.5" cy="17" r="3.6"/><circle cx="18.5" cy="17" r="3.6"/>'
            + '<path d="M5.5 17l4-7h6l3 7M9.5 10l3.5 7h-7.5M15.5 10l-1-2.5h-2"/>'
            + '<path d="M12.5 13.5l-2.3-4.2 3.6-2.2 2.4 3.3h2.3" stroke-width="2"/></g>'
            + '<circle cx="16.2" cy="4" r="2.1" fill="#fff"/>'
    };
    function personSvg(kind, size) {
        var s = size || 18;
        return '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" aria-hidden="true">' + PERSON[kindOf(kind).svg] + '</svg>';
    }
    function kindOf(k) { return KINDS[k] || KINDS.hike; }

    /** 순수 함수 - 표준 소요 시간(ms). */
    /**
     * 기록 공유 카드의 선 - 위도 · 경도를 w × h 칸 안에 가로세로 비율을 지켜 가운데로(위도에 따른 경도 줄어듦 반영, 북쪽이 위).
     * 점이 없으면 빈 목록. 2026-10-14 홍TV님.
     */
    function fitPath(lat, lon, w, h, pad) {
        var n = Math.min(lat.length, lon.length);
        if (!n) return [];
        var la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
        for (var i = 0; i < n; i++) { la0 = Math.min(la0, lat[i]); la1 = Math.max(la1, lat[i]); lo0 = Math.min(lo0, lon[i]); lo1 = Math.max(lo1, lon[i]); }
        var kx = Math.cos((la0 + la1) / 2 * Math.PI / 180), gw = (lo1 - lo0) * kx, gh = la1 - la0;
        var s = Math.min((w - 2 * pad) / (gw || 1e-9), (h - 2 * pad) / (gh || 1e-9));
        if (!isFinite(s) || (!gw && !gh)) s = 0;
        var ox = (w - gw * s) / 2, oy = (h - gh * s) / 2, out = [];
        for (var j = 0; j < n; j++) out.push([ox + (lon[j] - lo0) * kx * s, oy + (la1 - lat[j]) * s]);
        return out;
    }

    /**
     * 글자 크기(2026-10-14 홍TV님: 핸드폰에서 글씨가 작음) - 100 → 120 → 140%, 이 기기에 저장(rf-text).
     * 지도 · 그래프는 그대로 두고 글 칸(안내 칸 · 아래 창 · 목록 · 안내 화면)만 CSS zoom 으로 키웁니다(<html class="rfz"> + --rfz).
     */
    var TEXT_KEY = "rf-text", TEXT_STEPS = [1, 1.2, 1.4];
    function textScale() {
        try { var v = +localStorage.getItem(TEXT_KEY); return TEXT_STEPS.indexOf(v) >= 0 ? v : 1; } catch (e) { return 1; }
    }
    function applyTextScale(v) {
        if (!global.document || !document.documentElement) return;
        document.documentElement.style.setProperty("--rfz", String(v));
        document.documentElement.classList.toggle("rfz", v !== 1);
        // 단추 글은 짧게(가 · 가+ · 가++) - "가 140%" 는 위 줄 제목을 밀어 잘랐음(2026-10-14 PC: 다도해해상 탐방 안내도). 몇 %인지는 title 로
        var enPage = document.documentElement.lang === "en";   // /en/m/ 은 setLang 을 안 불러도 영어(2026-10-18 PC: "가/가++" 로 보였음)
        var t = textLabel(v, enPage || LANG === "en"), tip = enPage ? "Text size " + Math.round(v * 100) + "% - tap for 100 → 120 → 140%"   // 영어 산 페이지(2026-10-15 PC)
            : "글자 크기 " + Math.round(v * 100) + "% - 누를 때마다 100 → 120 → 140%";
        Array.prototype.forEach.call(document.querySelectorAll(".rfTextBtn"), function (b) { b.textContent = t; b.title = tip; b.setAttribute("aria-label", tip); });   // 화면 읽기 프로그램에도 지금 크기(2026-10-29 점검)
        // 화면마다 크기를 다시 맞출 수 있게 알림(2026-10-18 PC: 별거 별거 카카오 창 - 단추 클릭은 stopPropagation 이라 document click 으로는 못 받음)
        try { if (global.dispatchEvent && typeof Event === "function") global.dispatchEvent(new Event("rf-textscale")); } catch (e) { /* 옛 브라우저 */ }
    }
    /** 순수 함수 - 단추 글(100% 가 · 120% 가+ · 140% 가++). en - 영어 화면(없으면 지금 말). */
    function textLabel(v, en) { var a = (en === undefined ? LANG === "en" : en) ? "A" : "가"; return v >= 1.4 ? a + "++" : v >= 1.2 ? a + "+" : a; }
    /** 순수 함수 - 다음 글자 크기(140% 다음은 100%). */
    function nextTextScale(v) { return TEXT_STEPS[(TEXT_STEPS.indexOf(v) + 1) % TEXT_STEPS.length]; }
    /**
     * 다크 · 밝은 모드(2026-11-21 홍TV님 "드론플라이 처럼") - <html data-theme> 를 js/rf-theme.js 가 그리기 전에 붙이고, 이 단추가 바꿔 기억(rf-theme).
     * 기본은 다크. 단추는 지금 모드의 반대를 보임(다크일 때 ☀️ = 밝은 모드로).
     */
    var THEME_KEY = "rf-theme";
    /** 순수 함수 - 다음 모드(light ↔ dark, 모르는 값은 다크로 보고 light). */
    function nextTheme(t) { return t === "light" ? "dark" : "light"; }
    function paintThemeBtns() {
        var light = document.documentElement.getAttribute("data-theme") === "light", en = document.documentElement.lang === "en" || LANG === "en";
        var name = light ? (en ? "Dark mode" : "다크 모드로") : (en ? "Light mode" : "밝은 모드로");
        Array.prototype.forEach.call(document.querySelectorAll(".rfThemeBtn"), function (b) { b.textContent = light ? "🌙" : "☀️"; b.title = name; b.setAttribute("aria-label", name); });
        var meta = document.querySelector("meta[name=theme-color]");
        if (meta) meta.setAttribute("content", light ? "#eef2f6" : "#11161d");
    }
    /** ☀️ · 🌙 단추 - 누르면 모드를 바꾸고 이 기기에 기억. */
    function themeButton() {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "rfThemeBtn";
        b.addEventListener("click", function (e) {
            e.preventDefault();
            var n = nextTheme(document.documentElement.getAttribute("data-theme"));
            document.documentElement.setAttribute("data-theme", n);
            try { localStorage.setItem(THEME_KEY, n); } catch (err) { /* 이번만 */ }
            paintThemeBtns();
        });
        setTimeout(paintThemeBtns, 0);   // 화면에 붙인 뒤 글 · 이름을 칠함
        return b;
    }
    /** "가+" 단추 - 누를 때마다 다음 크기. 모든 화면이 같은 설정을 씁니다. */
    function textButton() {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "rfTextBtn";
        b.title = tr("글자 크기(누를 때마다 100 → 120 → 140%)", "Text size (100 → 120 → 140% each tap)");
        b.setAttribute("aria-label", tr("글자 크기", "Text size"));
        b.addEventListener("click", function (e) {
            e.preventDefault();
            e.stopPropagation();
            var n = nextTextScale(textScale());
            try { localStorage.setItem(TEXT_KEY, String(n)); } catch (err) { /* 이번 화면만 */ }
            applyTextScale(n);
        });
        setTimeout(function () { applyTextScale(textScale()); }, 0);
        return b;
    }
    if (global.document && document.documentElement) applyTextScale(textScale());
    // 안드로이드는 크롬의 "routefly 설치"(웹 앱) 권유를 띄우지 않음(2026-10-21 PC: 홍TV님이 설치해 원래 앱과 아이콘이 둘이 됨 -
    // 웹 앱은 화면을 끄면 위치가 멈춰 산악회 방 · 따라가기는 routefly 앱이 맞음). PC 등 다른 기기는 그대로. 크롬 메뉴의 "앱 설치"는 남음
    if (global.addEventListener && global.navigator && /Android/i.test(navigator.userAgent || "") && !global.Capacitor)
        global.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); });

    /** 귀가 확인 시각 - 표준 시간의 1.5배, 적어도 1시간 더(2026-10-14). 지나도록 못 끝내면 따라가기가 알림. */
    function lateAt(startMs, planMs) {
        return startMs + Math.max(planMs * 1.5, planMs + 3600000);
    }

    /** 순수 함수 - 표준 소요 시간(ms): 거리 ÷ 빠르기 + 오르막 ÷ climb + 내리막 ÷ down(KINDS). descM 이 없으면 내리막 0. */
    function standardMs(kind, distM, ascM, descM) {
        var k = kindOf(kind);
        return (distM / 1000 / k.kmh + (k.climb ? (+ascM || 0) / k.climb : 0) + (k.down ? (+descM || 0) / k.down : 0)) * 3600000;
    }
    /** 순수 함수 - 코스 위 d0 → d1 표준 소요 시간(ms) - 그 사이 오르막 · 내리막(climbBetween)을 함께(2026-11-03 홍TV님). */
    function legMs(c, d0, d1) {
        var cl = climbBetween(c, d0, d1);
        return standardMs(c.course && c.course.kind, Math.abs(d1 - d0), cl.up, cl.down);
    }

    /**
     * 순수 함수 - fly(3D) 일정: 출발 시각(ms)에 떠나면 이름표마다 닿는 시각(표준 소요 시간 - 거리 · 오른 높이). 2026-10-14 홍TV님.
     * c: fromApi 결과(dist · asc · pois · total). → {rows:[{name, d, ele, at}], end}
     */
    function scheduleRows(c, startMs, kind) {
        var t = function (d) { var cl = climbBetween(c, 0, d); return startMs + standardMs(kind, d, cl.up, cl.down); };
        var rows = (c.pois || []).filter(function (p) { return p.dist_m != null && +p.dist_m > 50 && +p.dist_m < c.total - 50; })
            .map(function (p) { return { name: p.name, d: +p.dist_m, ele: p.ele_m == null ? null : +p.ele_m, at: t(+p.dist_m) }; });
        return { rows: rows, end: t(c.total) };
    }

    /** 순수 함수 - 기상청 하늘(sky 1 · 3 · 4) · 강수 형태(pty 0 ~ 4) → "☀️ 맑음" 같은 말. */
    function weatherWord(sky, pty) {
        var p = { 1: "🌧 비", 2: "🌨 비/눈", 3: "❄️ 눈", 4: "🌦 소나기" }[+pty];
        if (p) return p;
        return { 1: "☀️ 맑음", 3: "⛅ 구름많음", 4: "☁️ 흐림" }[+sky] || "-";
    }

    // ── 기상청 날씨누리처럼 시간별 가로 표(2026-10-30 홍TV님 "참고해" - 날씨누리 동네예보 화면) ──
    var DIR16 = ["북", "북북동", "북동", "동북동", "동", "동남동", "남동", "남남동", "남", "남남서", "남서", "서남서", "서", "서북서", "북서", "북북서"];
    var DIR16_EN = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
    /** 순수 함수 - 강수량 글("강수없음" · "1mm 미만" · "1.0mm" · "30.0~50.0mm") → 칸 글. */
    function pcpText(p, en) {
        var t = String(p == null ? "" : p).trim();
        if (!t || /없음/.test(t) || t === "0") return "-";
        if (/미만/.test(t)) return en ? "<1mm" : "1mm 미만";
        return t.replace(/\.0(?=mm|~)/g, "");
    }
    /**
     * 순수 함수 - 그 날(day "2026-10-30")의 시간별 칸 [{h, icon, word, tmp, pop, pcp, wsd, reh, arrow, dir}] - 날씨누리 표의 한 열씩.
     * arrow 는 바람이 불어 가는 쪽 화살표(VEC 는 불어오는 쪽), dir 은 "북서" 처럼 불어오는 쪽 이름(…풍).
     * max 가 있으면 그 날 첫 시각부터 다음 날로 이어 max 칸까지(2026-11-21 홍TV님 "23시로 끊어지잖아" - 오늘 밤 산행 · 새벽 출발도 보이게),
     * 다음 날 칸은 nd(그 날짜의 일, 예 "22")가 붙음.
     */
    function wxCols(hours, day, en, max) {
        var arrows = ["↓", "↙", "←", "↖", "↑", "↗", "→", "↘"];
        var list = (hours || []).filter(function (h) { return max ? String(h.t).slice(0, 10) >= day : String(h.t).slice(0, 10) === day; });
        if (max) list = list.slice(0, max);
        return list.map(function (h) {
            var w = weatherWord(h.sky, h.pty), sp = w.indexOf(" "), v = h.vec != null && isFinite(h.vec) ? ((+h.vec % 360) + 360) % 360 : null;
            var word = sp > 0 ? w.slice(sp + 1) : w;
            if (en) word = { "맑음": "Clear", "구름많음": "Mostly cloudy", "흐림": "Overcast", "비": "Rain", "비/눈": "Rain/snow", "눈": "Snow", "소나기": "Showers" }[word] || word;
            return { h: String(h.t).slice(11, 13), nd: String(h.t).slice(0, 10) !== day ? String(+String(h.t).slice(8, 10)) : null, icon: sp > 0 ? w.slice(0, sp) : w, word: word, tmp: h.tmp, pop: h.pop, pcp: pcpText(h.pcp, en), wsd: h.wsd, reh: h.reh,
                arrow: v == null ? "" : arrows[Math.round(v / 45) % 8], dir: v == null ? "" : (en ? DIR16_EN : DIR16)[Math.round(v / 22.5) % 16] };
        });
    }
    /** 시간별 가로 표(옆으로 밀어 봄). cols - wxCols. 표 하나를 돌려줌. */
    function wxTable(cols, en) {
        var t = function (ko, e) { return en ? e : ko; };
        var wrap = document.createElement("div"), tb = document.createElement("table");
        wrap.className = "wxt";
        wrap.setAttribute("tabindex", "0");   // 키보드로도 옆으로
        wrap.setAttribute("role", "region");
        wrap.setAttribute("aria-label", t("시간별 날씨 - 옆으로 밀어 보기", "Hourly weather - scroll sideways"));
        var rows = [[t("시각", "Time"), function (c) { return (c.nd && (c.h === "00" || c === cols[0]) ? c.nd + t("일 ", "th ") : "") + c.h + t("시", ""); }],   // 다음 날로 넘어가는 칸에 날짜 [t("날씨", "Sky"), function (c) { return c.icon; }, function (c) { return c.word; }],
            [t("기온", "Temp"), function (c) { return c.tmp != null ? c.tmp + "°" : "-"; }], [t("강수확률", "Rain %"), function (c) { return c.pop != null ? c.pop + "%" : "-"; }],
            [t("강수량", "Rain"), function (c) { return c.pcp; }], [t("바람", "Wind"), function (c) { return (c.arrow ? c.arrow + " " : "") + (c.wsd != null ? c.wsd : "-"); },
                function (c) { return (c.dir ? c.dir + t("풍 ", " wind ") : "") + (c.wsd != null ? c.wsd + "m/s" : ""); }],
            [t("습도", "Humidity"), function (c) { return c.reh != null ? c.reh + "%" : "-"; }]];
        rows.forEach(function (r, i) {
            var tr = document.createElement("tr"), th = document.createElement("th");
            th.scope = "row";
            th.textContent = r[0] + (i === 5 ? " m/s" : "");
            tr.appendChild(th);
            cols.forEach(function (c) {
                var td = document.createElement(i ? "td" : "th");
                if (!i) td.scope = "col";
                td.textContent = r[1](c);
                if (r[2]) { td.title = r[2](c); td.setAttribute("aria-label", r[2](c)); }
                if (c.nd && c.h === "00") td.classList.add("nd");   // 날이 바뀌는 칸 - 왼쪽 선
                if (i === 3 && c.pop >= 60) td.classList.add("wet");
                if (i === 5 && c.wsd >= 9) td.classList.add("windy");   // 9m/s 넘으면 능선은 더 셈
                tr.appendChild(td);
            });
            tb.appendChild(tr);
        });
        wrap.appendChild(tb);
        // PC: 마우스 휠(위아래)을 옆으로 밀기로 · 마우스로 끌어 밀기(2026-10-30 홍TV님 "pc에서 좌우 스크롤이 움직이지 않아"). 끝에 닿으면 휠은 화면 스크롤 그대로
        wrap.addEventListener("wheel", function (e) {
            if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
            var max = wrap.scrollWidth - wrap.clientWidth;
            if (max <= 0 || (e.deltaY < 0 && wrap.scrollLeft <= 0) || (e.deltaY > 0 && wrap.scrollLeft >= max - 1)) return;
            wrap.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 16 : 1);
            e.preventDefault();
        }, { passive: false });
        var drag = null;
        wrap.addEventListener("pointerdown", function (e) { if (e.pointerType === "mouse" && e.button === 0) { drag = { x: e.clientX, l: wrap.scrollLeft }; wrap.classList.add("drag"); } });
        wrap.addEventListener("pointermove", function (e) { if (drag) { wrap.scrollLeft = drag.l - (e.clientX - drag.x); e.preventDefault(); } });
        var stop = function () { drag = null; wrap.classList.remove("drag"); };
        wrap.addEventListener("pointerup", stop);
        wrap.addEventListener("pointerleave", stop);
        wrap.addEventListener("keydown", function (e) {   // 키보드 ← →
            if (e.key === "ArrowRight" || e.key === "ArrowLeft") { wrap.scrollLeft += (e.key === "ArrowRight" ? 1 : -1) * 80; e.preventDefault(); }
        });
        return wrap;
    }
    /** 순수 함수 - 기상청 날씨누리 동네예보 주소. region {code, name}(api/wx 의 행정동)이 없으면 날씨누리 첫 화면. */
    function kmaLink(region, lat, lon) {
        if (!region || !/^\d{10}$/.test(String(region.code)) || !isFinite(lat) || !isFinite(lon)) return "https://www.weather.go.kr/w/index.do";
        var la = (+lat).toFixed(4), lo = (+lon).toFixed(4);
        return "https://www.weather.go.kr/w/index.do#dong/" + region.code + "/" + la + "/" + lo + "/" + encodeURIComponent(String(region.name || ""))
            + "/LOC/" + encodeURIComponent("위경도(" + (+lat).toFixed(2) + "," + (+lon).toFixed(2) + ")").replace(/%2C/g, ",");   // 날씨누리 주소처럼 쉼표는 그대로
    }

    /** 순수 함수 - 들머리 기온으로 정상 기온 추정(100m 오를 때마다 0.65℃ 낮게). 높이를 모르면 null. */
    function summitTemp(tmp, startEle, topEle) {
        if (tmp == null || startEle == null || topEle == null) return null;
        return Math.round((tmp - 0.0065 * (topEle - startEle)) * 10) / 10;
    }

    /**
     * 순수 함수 - 체감온도(℃, 기상청 겨울철 식: 기온 10℃ 이하 · 바람 1.3m/s 이상일 때만, 아니면 null). 정상 기온 + 들머리 바람으로 어림.
     * 2026-10-16 홍TV님(추가 기능 6번 강풍) - 산 위는 바람에 체감이 크게 떨어짐.
     */
    function windChill(tmp, wsd) {
        if (tmp == null || wsd == null || tmp > 10 || wsd < 1.3) return null;
        var v = Math.pow(wsd * 3.6, 0.16);
        return Math.round(13.12 + 0.6215 * tmp - 11.37 * v + 0.3965 * tmp * v);
    }

    /**
     * 순수 함수 - 날마다 가장 센 바람(단기예보 wsd, 매시간)으로 경고 줄. 7m/s 넘으면 "바람 강함", 10m/s 넘으면 "강풍".
     * 능선 · 정상은 격자 바람(땅 위 10m)보다 셈. where - 격자 자리 말("들머리" · "정상 둘레"). 몇 시인지도 적음 -
     * 2026-10-16 PC: 산 페이지는 3시간 줄만 보여 줄의 최댓값(7.2)과 경고(20시 8.3)가 안 맞아 보였음. [{day, wsd, hour, text}] - 없으면 빈 배열.
     */
    function windNote(hours, today, where) {
        var max = {};
        (hours || []).forEach(function (h) {
            var d = String(h.t || "").slice(0, 10), w = h.wsd == null ? null : +h.wsd;
            if (d && w != null && isFinite(w) && (max[d] == null || w > max[d].w)) max[d] = { w: w, hour: +String(h.t).slice(11, 13) };
        });
        return Object.keys(max).sort().filter(function (d) { return max[d].w >= 7; }).map(function (d) {
            var w = max[d].w, at = dayLabel(d, today) + " " + max[d].hour + "시 무렵 " + (where || "들머리") + " " + w + "m/s";
            return { day: d, wsd: w, hour: max[d].hour, text: w >= 10
                ? "⚠ 강풍 - " + at + ". 능선 · 정상은 더 세서 몸을 가누기 어렵습니다. 암릉 · 능선 산행은 미루는 것을 생각하세요."
                : "⚠ 바람 강함 - " + at + ", 능선은 더 셉니다. 바람막이 · 모자 끈을 챙기고 암릉에서는 조심하세요." };
        });
    }

    // ------------------------------------------------------------------ ① 고도 그래프

    var PW = 1000, PH = 100;

    /**
     * box 안에 고도 그래프를 그립니다. 지나온 부분은 하늘색, 지점은 빨간 점 + 비스듬한 이름, 아래에 km 눈금.
     * 돌려주는 값: {set(d)} - 지금 위치를 옮깁니다. opts.onSeek(d) 가 있으면 누른 자리로.
     */
    /**
     * 그래프 이름표의 기울어진 글자 상자(네 모서리, 화면 px). CSS 와 같게: 보통은 왼쪽 아래를 축으로 -38°,
     * 끝 이름(.end)은 오른쪽 아래를 축으로 +38°, 둘 다 translate(±2px, -8px).
     */
    function labelRect(x, yTop, w, h, end) {
        var cs = Math.cos(38 * Math.PI / 180), sn = Math.sin(38 * Math.PI / 180);
        var ax = end ? x - 2 : x + 2, ay = yTop + h - 8;
        var u = end ? [-cs, -sn] : [cs, -sn], v = end ? [sn, -cs] : [-sn, -cs];
        var pad = 2;   // 글자 그림자만큼
        ax -= u[0] * pad; ay -= u[1] * pad;
        w += pad * 2;
        return [[ax, ay], [ax + u[0] * w, ay + u[1] * w], [ax + u[0] * w + v[0] * h, ay + u[1] * w + v[1] * h], [ax + v[0] * h, ay + v[1] * h]];
    }

    /** 순수 함수 - 눕힌 이름(.rf-plabel.flat - 점 아래 4px, 끝 이름은 점 왼쪽으로)의 네 꼭짓점. */
    function flatRect(x, y, w, h, end) {
        var l = end ? x - 4 - w : x + 4, t = y + 4;
        return [[l, t], [l + w, t], [l + w, t + h], [l, t + h]];
    }

    /** 순수 함수 - 점 위에 눕힌 출발 이름(.rf-plabel.flat.up - 점 오른쪽 위 9px)의 네 꼭짓점. */
    function flatUpRect(x, y, w, h) {
        var l = x + 9, t = y - 9 - h;
        return [[l, t], [l + w, t], [l + w, t + h], [l, t + h]];
    }

    /** 순수 함수 - 볼록 사각형 둘이 겹치는가(분리축). */
    function rectsOverlap(a, b) {
        var axes = [a, b].reduce(function (acc, r) {
            for (var i = 0; i < 2; i++) acc.push([r[i + 1][1] - r[i][1], r[i][0] - r[i + 1][0]]);
            return acc;
        }, []);
        return axes.every(function (ax) {
            var pa = a.map(function (p) { return p[0] * ax[0] + p[1] * ax[1]; }), pb = b.map(function (p) { return p[0] * ax[0] + p[1] * ax[1]; });
            return Math.max.apply(null, pa) > Math.min.apply(null, pb) && Math.max.apply(null, pb) > Math.min.apply(null, pa);
        });
    }

    var SPEED_BUCKETS = 100;   // 그래프 폭을 100칸으로 - 35km 면 칸마다 350m, 5km 면 50m
    function profile(box, c, opts) {
        opts = opts || {};
        box.textContent = "";
        box.classList.add("rf-profile");
        var eles = c.ele.filter(function (e) { return e != null; });
        if (eles.length < 2) {
            box.appendChild(el("div", "rf-cap rf-empty", tr("고도 자료가 없는 코스입니다 - 거리만 표시합니다.", "No elevation data for this trail - distance only.")));
            return { set: function () {} };
        }
        var min = Math.min.apply(null, eles), max = Math.max.apply(null, eles);
        var pad = Math.max((max - min) * 0.12, 5);
        var lo = min - pad, hi = max + pad * (opts.labels === false ? 1 : 3.2);   // 위쪽은 지점 이름 자리
        function y(e) { return (1 - (e - lo) / (hi - lo)) * PH; }
        var pts = [];
        for (var i = 0; i < c.dist.length; i++) {
            if (c.ele[i] == null) continue;
            pts.push((c.dist[i] / c.total * PW).toFixed(1) + "," + y(c.ele[i]).toFixed(1));
        }
        var uid = "rf" + Math.random().toString(36).slice(2, 8);
        var svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "0 0 " + PW + " " + PH);
        svg.setAttribute("preserveAspectRatio", "none");
        svg.innerHTML =
            '<defs><linearGradient id="' + uid + 'g" x1="0" y1="0" x2="0" y2="1">'
            + '<stop offset="0" stop-color="' + LINE_COLOR + '" stop-opacity="0.55"/>'
            + '<stop offset="1" stop-color="' + LINE_COLOR + '" stop-opacity="0.06"/></linearGradient>'
            + '<clipPath id="' + uid + 'c"><rect class="done" x="0" y="0" width="0" height="' + PH + '"/></clipPath></defs>'
            + '<polygon points="0,' + PH + ' ' + pts.join(" ") + ' ' + PW + ',' + PH + '" fill="rgba(255,255,255,0.10)"/>'
            + '<polyline points="' + pts.join(" ") + '" fill="none" stroke="rgba(255,255,255,0.5)" stroke-width="1.5" vector-effect="non-scaling-stroke"/>'
            + '<g clip-path="url(#' + uid + 'c)"><polygon points="0,' + PH + ' ' + pts.join(" ") + ' ' + PW + ',' + PH + '" fill="url(#' + uid + 'g)"/>'
            + '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + LINE_COLOR + '" stroke-width="2.5" vector-effect="non-scaling-stroke"/></g>'
            + '<line class="cursor" x1="0" x2="0" y1="0" y2="' + PH + '" stroke="rgba(255,255,255,0.8)" stroke-width="1" vector-effect="non-scaling-stroke"/>';
        // 속도(opts.speed = speedProfile, 내 기록 그래프만) - 붉은 가는 선, 높이와 따로 0 ~ 최고 속도로(2026-11-22 홍TV님 - 램블러 그래프처럼)
        var spd = (opts.speed || []).filter(function (v) { return v != null; }), smax = spd.length ? Math.max.apply(null, spd) : 0;
        if (smax > 0 && c.total > 0) {
            var sp = [];
            speedBuckets(opts.speed, c.dist, c.total, SPEED_BUCKETS).forEach(function (q) { sp.push((q[0] * PW).toFixed(1) + "," + ((1 - q[1] / (smax * 1.15)) * PH).toFixed(1)); });
            var pl = document.createElementNS(NS, "polyline");
            pl.setAttribute("points", sp.join(" "));
            pl.setAttribute("fill", "none");
            pl.setAttribute("stroke", "#ff6b6b");
            pl.setAttribute("stroke-width", "1.5");
            pl.setAttribute("vector-effect", "non-scaling-stroke");
            pl.setAttribute("class", "speed");
            svg.insertBefore(pl, svg.querySelector(".cursor"));
        }
        // 자료가 끊긴 구간(opts.gaps = courseGaps) - 그래프에 붉은 띠(2026-10-30 홍TV님 "추천한 것 작업해줘")
        (opts.gaps || []).forEach(function (g) {
            if (!(c.total > 0) || g.at == null) return;
            var r = document.createElementNS(NS, "rect");
            r.setAttribute("x", (g.at / c.total * PW).toFixed(1));
            r.setAttribute("width", Math.max(2, g.m / c.total * PW).toFixed(1));
            r.setAttribute("y", "0");
            r.setAttribute("height", String(PH));
            r.setAttribute("fill", "rgba(255,90,60,0.32)");
            r.setAttribute("class", "gap");
            svg.insertBefore(r, svg.querySelector(".cursor"));
        });
        box.appendChild(svg);

        // km 눈금(아래)
        var step = kmStep(c.total), bw = box.clientWidth || 300;
        for (var m = step; m < c.total - Math.max(step * 0.3, c.total * 0.07) && (c.total - m) / c.total * bw > 64; m += step) {   // 끝의 총 거리(10.45km)와 겹치지 않게
            var t = el("div", "rf-tick", String(Math.round(m / 1000)));
            t.style.left = (m / c.total * 100) + "%";
            box.appendChild(t);
        }
        // 지점 - 빨간 점 + 비스듬한 이름(영상처럼). 이름끼리 실제로 겹치면(기울어진 글자 상자로 셈) 뒤의 것을 뺍니다.
        // 오르막이 이어지면 다음 이름이 앞 이름 위로 올라가 겹치므로 가로 간격만으로는 모자랍니다(지리산 그래프).
        if (opts.labels !== false) {
            var bw = box.clientWidth, bh = box.clientHeight, placed = [], lastX = -1;
            var list = c.pois.filter(function (p) { return !isAccess(p); }).map(function (p) {
                var pd = Math.max(0, Math.min(c.total, +p.dist_m));
                return { p: p, d: pd, a: at(c, pd) };
            }).filter(function (q) { return q.a.ele != null; });
            list.forEach(function (q) {
                var dot = el("div", "rf-pdot");
                dot.style.left = (q.d / c.total * 100) + "%";
                dot.style.top = (y(q.a.ele) / PH * 100) + "%";
                box.appendChild(dot);
            });
            // 이름을 놓는 차례: 출발 · 도착 → 가장 높은 곳 → 나머지는 거리 순
            var top = list.reduce(function (m, q) { return m == null || q.a.ele > m.a.ele ? q : m; }, null);
            // 코스 이름에 든 지점(구기분소 → 대남문 → 구기분소 의 대남문)도 정상처럼 먼저 - 반환점에 옆 봉우리 "잠룡봉" 만 남았었음(2026-10-13 PC)
            var titled = nameParts(c.course && c.course.name).route.split(" → ").map(function (x) { return x.trim(); });
            // 이름 앞이 같아도(제목 "노고단" ↔ 이름표 "노고단고개" - 화대종주, 2026-10-13 PC)
            var inTitle = function (n) { return titled.some(function (t) { return t.length >= 2 && (n === t || n.indexOf(t) === 0); }); };
            // 이름 없는 고갯마루("안부") 같은 흔한 이름은 맨 나중에 - 자리가 남을 때만(2026-10-13 홍TV님: 화대종주 안부1 은 돼지령 → 임걸령 사이 안부)
            var plain = function (n) { return /^(안부|갈림길|삼거리)$/.test(n); };
            var rank = function (q) { return q.d < 60 || q.d > c.total - 60 ? 0 : q === top || inTitle(q.p.name) ? 1 : plain(q.p.name) ? 3 : 2; };
            // 같은 자리면 출발 · 도착 이름표(end) 먼저 - 순환 코스 끝이 옆 지명 "루암리" 로 남았었음(2026-10-13 PC)
            list.slice().sort(function (u, v) { return rank(u) - rank(v) || (v.p.end ? 1 : 0) - (u.p.end ? 1 : 0) || u.d - v.d; }).forEach(function (q) {
                var xp = q.d / c.total * 100;
                if (!bw && lastX >= 0 && Math.abs(xp - lastX) < 6) return;   // 크기를 모를 때(숨은 화면)는 예전처럼 간격으로
                var nm = q.p.name.replace(/\(.*\)$/, "").trim() || q.p.name;
                if (LANG === "en") { nm = enName(nm.replace(/(탐방지원센터|탐방안내소)$/, "") || nm); if (nm.length > 13) nm = nm.slice(0, 12) + "…"; }
                // 길면 탐방지원센터 · 탐방안내소는 떼고("관음사지구탐방지…" 로 잘렸음 - 2026-10-13 PC), 그래도 길면 말줄임
                if (nm.length > 9) nm = nm.replace(/(탐방지원센터|탐방안내소)$/, "") || nm;
                if (nm.length > 9) nm = nm.slice(0, 8) + "…";   // 비스듬한 이름이 길면 그래프 위 칸까지 올라감(전체 이름은 지도 · '다음' 줄에)
                var lb = el("div", "rf-plabel" + (rank(q) < 2 ? " key" : ""), nm);   // key - 출발 · 도착 · 정상(좁은 화면에서도 남김)
                nameNodes(lb, nm);   // 탐방지원센터는 작은 글씨
                lb.title = q.p.name;
                var end = xp > 72;   // 오른쪽 끝 이름은 왼쪽 위로 기울여 잘리지 않게
                if (end) {
                    lb.classList.add("end");
                    lb.style.right = (100 - xp) + "%";
                } else {
                    lb.style.left = xp + "%";
                }
                lb.style.top = (y(q.a.ele) / PH * 100) + "%";
                box.appendChild(lb);
                if (bw) {
                    // 비스듬한 이름이 그래프 위로 삐져나가면(정상이 끝에 있는 짧은 코스 - 위 줄 단추와 겹침) 점 아래에 눕혀 씀
                    // (2026-10-12 홍TV님: 공주향교뒷산 "공주향교뒷산 정상" 이 미리보기 단추 줄까지 올라감)
                    var px = xp / 100 * bw, py = y(q.a.ele) / PH * bh;
                    // 출발 이름은 지금 자리 동그라미(.rf-me, 지름 15px) 오른쪽에서 시작(22px)(2026-10-13 홍TV님: 한계령탐방지원센터의 "한" 이 가렸음)
                    var first = q.d < 60 && !end;
                    if (first) lb.classList.add("first");
                    var r = labelRect(first ? px + 20 : px, py, lb.offsetWidth, lb.offsetHeight, end);
                    if (Math.min(r[0][1], r[1][1], r[2][1], r[3][1]) < -2) {
                        lb.classList.add("flat");
                        r = flatRect(px, py, lb.offsetWidth, lb.offsetHeight, end);
                        // 출발 이름은 지금 자리 동그라미(.rf-me)에 첫 글자가 가렸음 - 점 위로 눕혀 씀(2026-10-13 홍TV님: 한계령탐방지원센터의 "한")
                        if (first) {
                            var ru = flatUpRect(px, py, lb.offsetWidth, lb.offsetHeight);
                            if (ru[0][1] >= -2) { lb.classList.add("up"); r = ru; }
                            else lb.classList.add("past");   // 위로도 넘치면 동그라미 오른쪽으로 비켜
                        }
                    }
                    if (placed.some(function (o) { return rectsOverlap(o, r); })) { box.removeChild(lb); return; }
                    placed.push(r);
                }
                lastX = xp;
            });
        }
        // 최고 - 서버가 정상을 지나는 코스는 공식 높이로 바꿔 보냄(course.ele_max_m, 2026-10-16 PC: 그래프만 선 고도 1,700m 였음). 선보다 낮으면 선 값
        // opts.top - 부르는 쪽이 정한 값(기록 보기: "가장 높은 곳" 과 같은 recordHighest, 2026-11-25 홍TV님 "일치해야지" - 화대종주 그래프 1,897 · 요약 1,915)
        var top = opts.top != null ? opts.top : c.course && c.course.ele_max_m != null && +c.course.ele_max_m >= max ? +c.course.ele_max_m : max;
        var capMax = el("div", "rf-cap", tr("최고 ", "top ") + num(top) + "m"); capMax.style.cssText = "left:3px;top:0"; box.appendChild(capMax);
        var capTot = el("div", "rf-cap", km(c.total) + "km"); capTot.style.cssText = "right:3px;bottom:1px"; box.appendChild(capTot);
        if (smax > 0 && c.total > 0) {
            var capSpd = el("div", "rf-cap", tr("빨강 속도 · 최고 ", "red speed · max ") + num(smax, 1) + "km/h");
            capSpd.style.cssText = "right:3px;top:0;color:#ff8787"; box.appendChild(capSpd);
        }
        var me = el("div", "rf-me");
        box.appendChild(me);

        var cursor = svg.querySelector(".cursor"), done = svg.querySelector(".done");
        if (opts.onSeek) {
            box.style.cursor = "pointer";
            box.onclick = function (ev) {
                var r = box.getBoundingClientRect();
                opts.onSeek(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) * c.total);
            };
        }
        return {
            set: function (d) {
                var x = Math.max(0, Math.min(PW, d / c.total * PW));   // 처음 · 끝을 넘지 않게(2026-11-23 PC: 3D 영상에서 막대 너비가 -0.1 로 경고)
                cursor.setAttribute("x1", x.toFixed(1));
                cursor.setAttribute("x2", x.toFixed(1));
                done.setAttribute("width", x.toFixed(1));
                var p = at(c, d);
                me.style.left = (d / c.total * 100) + "%";
                me.style.top = p.ele == null ? "50%" : (y(p.ele) / PH * 100) + "%";
            }
        };
    }

    // ------------------------------------------------------------------ ③ 작은 평면 지도

    /**
     * box 안에 북쪽이 위인 평면 지도(SVG). 코스 선 · km 번호(동그라미) · 지점(빨간 점) · 출/도 · 지금 위치.
     * 돌려주는 값: {set(d)}.
     */
    function miniMap(box, c) {
        box.textContent = "";
        box.classList.add("rf-mini");
        var lat0 = c.lat.reduce(function (a, b) { return a + b; }, 0) / c.lat.length;
        var kx = Math.cos(lat0 * Math.PI / 180);
        var xs = c.lon.map(function (v) { return v * kx; }), ys = c.lat.map(function (v) { return -v; });
        var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
        var w = Math.max(maxX - minX, 1e-6), h = Math.max(maxY - minY, 1e-6), S = 100 / Math.max(w, h);
        function X(lon) { return (lon * kx - minX) * S + (100 - w * S) / 2; }
        function Y(lat) { return (-lat - minY) * S + (100 - h * S) / 2; }
        var d = c.lon.map(function (lon, i) { return (i ? "L" : "M") + X(lon).toFixed(2) + " " + Y(c.lat[i]).toFixed(2); }).join("");
        var svg = document.createElementNS(NS, "svg");
        svg.setAttribute("viewBox", "-12 -12 124 124");
        svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
        var html = '<path d="' + d + '" fill="none" stroke="rgba(0,0,0,0.55)" stroke-width="4.2" stroke-linejoin="round" stroke-linecap="round"/>'
            + '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'
            + '<path class="done" d="' + d + '" pathLength="1000" fill="none" stroke="' + LINE_COLOR + '" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="0 1000"/>';
        var step = kmStep(c.total);
        for (var m = step; m < c.total - step * 0.3; m += step) {
            var p = at(c, m);
            html += '<g transform="translate(' + X(p.lon).toFixed(2) + ' ' + Y(p.lat).toFixed(2) + ')"><circle r="4.6" fill="rgba(0,0,0,0.6)" stroke="#fff" stroke-width="0.9"/>'
                + '<text y="1.9" text-anchor="middle" font-size="5.4" font-weight="bold" fill="#fff">' + Math.round(m / 1000) + '</text></g>';
        }
        c.pois.forEach(function (q) {
            html += '<circle cx="' + X(+q.lon).toFixed(2) + '" cy="' + Y(+q.lat).toFixed(2) + '" r="1.8" fill="#ff4d4f" stroke="#fff" stroke-width="0.6"/>';
        });
        var n = c.lon.length - 1;
        html += '<text x="' + X(c.lon[0]).toFixed(2) + '" y="' + (Y(c.lat[0]) + 9).toFixed(2) + '" text-anchor="middle" font-size="6" font-weight="bold" fill="#fff" stroke="#000" stroke-width="0.4" paint-order="stroke">출</text>'
            + '<text x="' + X(c.lon[n]).toFixed(2) + '" y="' + (Y(c.lat[n]) - 5).toFixed(2) + '" text-anchor="middle" font-size="6" font-weight="bold" fill="#fff" stroke="#000" stroke-width="0.4" paint-order="stroke">도</text>'
            + '<g transform="translate(106 -4)"><path d="M0 -6 L3 2 L0 0.5 L-3 2 Z" fill="#ff4d4f" stroke="#fff" stroke-width="0.5"/>'
            + '<text y="9" text-anchor="middle" font-size="5.5" font-weight="bold" fill="#fff">N</text></g>'
            + '<circle class="me" r="3.4" cx="-50" cy="-50" fill="' + LINE_COLOR + '" stroke="#fff" stroke-width="1.2"/>';
        svg.innerHTML = html;
        box.appendChild(svg);
        var done = svg.querySelector(".done"), me = svg.querySelector(".me");
        return {
            set: function (dd) {
                var f = Math.max(0, Math.min(1, dd / c.total)) * 1000;
                done.setAttribute("stroke-dasharray", f.toFixed(1) + " 1000");
                var p = at(c, dd);
                me.setAttribute("cx", X(p.lon).toFixed(2));
                me.setAttribute("cy", Y(p.lat).toFixed(2));
            }
        };
    }

    /**
     * 순수 함수 - 챙길 것(2026-10-15 홍TV님). month 1~12, ascentM 오르막(m), kind hike · walk · bike.
     * key 는 PartnersServlet.GEAR 와 같음(쿠팡 파트너스 링크를 설정에 넣으면 그 물건 옆에 링크).
     */
    function gearList(month, ascentM, kind) {
        var winter = month >= 11 || month <= 3, cold = month >= 10 || month <= 4, sunny = month >= 4 && month <= 9, hike = kind === "hike", out = [];
        out.push({ key: "water", label: "물 · 간식", why: "1시간에 물 500ml 남짓" });
        out.push({ key: "rain", label: "우비 · 바람막이", why: "산 위는 날씨가 빨리 바뀝니다" });
        if (kind !== "bike") out.push({ key: "headlamp", label: "헤드랜턴", why: "늦어지면 산은 해 지기 전에 어두워집니다" });
        out.push({ key: "battery", label: "보조배터리", why: "GPS · 119 신고용" });
        // 2026-10-15 홍TV님: 등산화 · 가방 · 구급약(늘), 모자 · 선크림(4~9월), 보온병 · 핫팩(11~3월), 무릎 보호대(오르막이 클 때)
        out.push({ key: "firstaid", label: "구급약 · 밴드", why: "물집 · 까진 곳 · 벌레 물림" });
        if (kind !== "bike") out.push({ key: "shoes", label: hike ? "등산화" : "걷기 편한 신발", why: hike ? "미끄럼을 막고 발목을 받쳐 줌" : "오래 걸어도 발이 편하게" });
        out.push({ key: "pack", label: hike ? "등산 가방" : "가벼운 배낭", why: "두 손을 비워 두면 넘어질 때 안전합니다" });
        if (hike && ascentM >= 500) out.push({ key: "stick", label: "등산 스틱", why: "오르막 " + num(ascentM) + "m - 무릎 부담을 덜어 줌" });
        if (hike && ascentM >= 800) out.push({ key: "knee", label: "무릎 보호대", why: "긴 내리막에서 무릎을 받쳐 줌" });
        if (sunny) out.push({ key: "sun", label: "모자 · 선크림", why: "능선 · 정상은 햇볕을 가릴 곳이 없습니다" });
        if (winter) out.push({ key: "warm", label: "보온병 · 핫팩", why: "쉴 때 몸이 빨리 식습니다" });
        if (hike && winter) out.push({ key: "crampon", label: "아이젠", why: "겨울 · 이른 봄 응달은 얼어 있습니다" });
        if (cold) out.push({ key: "glove", label: "장갑", why: "아침 · 정상은 쌀쌀합니다" });
        return out;
    }

    /** 순수 함수 - api/air 의 미세먼지 예보(에어코리아, 오늘 · 내일 · 모레) 가운데 그 날 → "미세먼지 보통 · 초미세먼지 좋음(경남 예보)". 없으면 "". 2026-10-15 */
    function airForecastText(a, date) {
        var f = a && a.forecast && a.forecast[date];
        if (!f || (!f.pm10 && !f.pm25)) return "";
        return [f.pm10 ? "미세먼지 " + f.pm10 : "", f.pm25 ? "초미세먼지 " + f.pm25 : ""].filter(Boolean).join(" · ") + "(" + a.region + " 예보)";
    }

    /** 순수 함수 - "최저 7℃ / 최고 19℃", 한쪽만 있으면 그것만("최저 11℃"), 둘 다 없으면 "". 2026-10-15 PC: 낮 자료가 없는 날 "최고 -" */
    function tempRange(tmn, tmx) {
        return [tmn != null ? "최저 " + tmn + "℃" : "", tmx != null ? "최고 " + tmx + "℃" : ""].filter(Boolean).join(" / ");
    }

    /** 순수 함수 - 중기예보 하루(api/mid days 의 값) → ["오전 맑음 · 비 20%", "오후 구름많음 · 비 30%"](하루 한 값이면 한 줄). */
    function midLines(d) {
        if (!d) return [];
        var half = function (n, w, p) { return (n ? n + " " : "") + (w || "-") + (p != null ? " · 비 " + p + "%" : ""); };
        if (d.wfAm === d.wfPm && d.popAm === d.popPm) return [half("", d.wfAm, d.popAm)];
        return [half("오전", d.wfAm, d.popAm), half("오후", d.wfPm, d.popPm)];
    }

    /**
     * 순수 함수 - 산행 계획 문자(2026-10-15 홍TV님: 출발 전 가족에게). startMs · endMs 는 출발 · 하산 예정(ms), clock 은 시각 글로 바꾸는 함수.
     */
    function planText(name, distM, ascM, startMs, endMs, url, clock, sunsetMs) {
        if (LANG === "en") {
            var en = ["[routefly hike plan] " + enName(name),
                "Distance " + num(distM / 1000, 1) + " km" + (ascM ? " · climb " + num(ascM) + " m" : ""),
                "Start " + clock(startMs) + " → back down by about " + clock(endMs) + " (standard pace)"];
            if (sunsetMs && endMs > sunsetMs) en.push("⚠ Planned finish is after sunset (" + clock(sunsetMs) + ") - bring a headlamp and start down early.");
            en.push("If I am very late and cannot be reached, call 119 (Korea emergency) and tell them this trail.");
            if (url) en.push(url);
            return en.join("\n");
        }
        var lines = ["[routefly 산행 계획] " + name,
            "거리 " + num(distM / 1000, 1) + "km" + (ascM ? " · 오르막 " + num(ascM) + "m" : ""),
            "출발 " + clock(startMs) + " → 하산 예정 " + clock(endMs) + "(표준 시간으로 어림)"];
        // 하산 예정이 일몰 뒤면 한 줄(2026-10-15 PC: 저녁에 누르면 22:10 하산 예정)
        if (sunsetMs && endMs > sunsetMs) lines.push("⚠ 하산 예정이 일몰(" + clock(sunsetMs) + ") 뒤 - 헤드랜턴을 챙기고 일찍 내려오세요.");
        lines = lines.concat([
            "예정보다 많이 늦고 연락이 안 되면 119 에 이 코스를 알려 주세요."]);
        if (url) lines.push(url);
        return lines.join("\n");
    }

    /**
     * 순수 함수 - 인증센터 지도 점(2026-10-15 PC: 지도 88곳 · 카드 85곳 어긋남) - series.json 의 센터(공식 이름 · 다른 이름 aka)마다
     * api/group centers 에서 같은 이름(stampKey 같거나 서로 품음)의 자리를 찾음. 자리를 못 찾은 센터는 뺌. → [{name, lat, lon}]
     */
    function centerPoints(names, aka, apiCenters) {
        var api = (apiCenters || []).filter(function (c) { return isFinite(+c.lat) && isFinite(+c.lon); })
            .map(function (c) { return { k: stampKey(c.name), lat: +c.lat, lon: +c.lon }; });
        var out = [];
        (names || []).forEach(function (n) {
            var ks = [n].concat((aka && aka[n]) || []).map(stampKey).filter(Boolean), hit = null;
            ks.some(function (k) { hit = api.filter(function (a) { return a.k === k; })[0] || null; return hit; });
            if (!hit) ks.some(function (k) { hit = api.filter(function (a) { return a.k.indexOf(k) >= 0 || k.indexOf(a.k) >= 0; })[0] || null; return hit; });
            if (hit) out.push({ name: n, lat: hit.lat, lon: hit.lon });
        });
        return out;
    }

    /** 쉬운 코스 거르기(2026-10-15 홍TV님) - {key, label, ms}, ms 0 은 모두. */
    var EASY = [{ key: "", label: "모두", ms: 0 }, { key: "2h", label: "2시간 이내", ms: 2 * 3600000 }, { key: "4h", label: "4시간 이내", ms: 4 * 3600000 }];
    /** 순수 함수 - 그 거르기에 드는 코스인가(표준 소요 시간). key 가 없거나 모르면 모두 듦. */
    function easyOk(key, kind, distM, ascM, descM) {
        var e = EASY.filter(function (x) { return x.key === key; })[0];
        return !e || !e.ms || standardMs(kind || "hike", +distM || 0, +ascM || 0, +descM || 0) <= e.ms;
    }

    /**
     * 순수 함수 - 점 지도(다녀온 산 - 2026-10-15 홍TV님): [{lat, lon, …}] → 같은 차례 [x, y](w × h 안, pad 여백). 경도는 cos(위도)로 줄여 모양을 맞춤.
     */
    function dotMap(points, w, h, pad) {
        if (!points.length) return [];
        var la0 = Infinity, la1 = -Infinity, lo0 = Infinity, lo1 = -Infinity;
        points.forEach(function (p) { la0 = Math.min(la0, p.lat); la1 = Math.max(la1, p.lat); lo0 = Math.min(lo0, p.lon); lo1 = Math.max(lo1, p.lon); });
        var k = Math.cos((la0 + la1) / 2 * Math.PI / 180), sx = (lo1 - lo0) * k || 1e-6, sy = (la1 - la0) || 1e-6;
        var s = Math.min((w - 2 * pad) / sx, (h - 2 * pad) / sy), ox = (w - sx * s) / 2, oy = (h - sy * s) / 2;
        return points.map(function (p) { return [ox + (p.lon - lo0) * k * s, oy + (la1 - p.lat) * s]; });
    }

    // ── ⛑️ 오늘의 산행 안전(api/safety - SafetyServlet) - 별거 별거 · 산 페이지 · 따라가기가 함께 씀(2026-10-18 홍TV님) ──
    var UV_WORD = [[2, "낮음", "Low"], [5, "보통", "Moderate"], [7, "높음", "High"], [10, "매우 높음", "Very high"], [99, "위험", "Extreme"]];
    var WARN_EN = { "강풍": "Strong wind", "호우": "Heavy rain", "한파": "Cold wave", "건조": "Dry air", "폭풍해일": "Storm surge", "풍랑": "High seas", "태풍": "Typhoon", "대설": "Heavy snow", "황사": "Yellow dust", "폭염": "Heat wave" };
    var WARN_URL = "https://www.weather.go.kr/w/special-report/overall.do";   // 기상청 날씨누리 특보 현황(지도 · 지역)
    var FIRE_WORD = [["낮음", "Low"], ["다소 높음", "Moderate"], ["높음", "High"], ["매우 높음", "Very high"]];
    /** 순수 함수 - 특보 이름(영어 화면은 "강풍주의보" → "Strong wind advisory", 모르는 것은 그대로). */
    function warnName(t, en) {
        if (!en) return t;
        var m = /^(.+?)(주의보|경보)$/.exec(t || "");
        return m && WARN_EN[m[1]] ? WARN_EN[m[1]] + (m[2] === "경보" ? " warning" : " advisory") : t;
    }
    function uvWord(v, en) { for (var i = 0; i < UV_WORD.length; i++) if (v <= UV_WORD[i][0]) return en ? UV_WORD[i][2] : UV_WORD[i][1]; return ""; }
    /**
     * 순수 함수 - api/safety 응답 → 줄 [{icon, label, val, cls("bad" · "mid" · "")}]: 특보(내 시도 것은 빨강, 전국은 한 줄) · 산불위험 · 자외선.
     * 자외선은 발표 시각(date "yyyyMMddHH" KST) + h 시간. 저녁(오늘 남은 자외선이 없음)이면 내일 가장 높을 때(2026-10-18 PC).
     */
    function safetyRows(j, now, en) {
        var out = [], t = function (ko, e) { return en ? e : ko; };
        if (!j) return out;
        if (!j.unavailable && j.warn && j.warn.lines) {
            var mine = j.warn.lines.filter(function (l) { return l.mine; }), all = j.warn.lines.map(function (l) { return warnName(l.type, en); });
            var shortSido = function (s) {   // SafetyServlet.shortSido 와 같은 줄임("전남광주통합특별시" → 전남)
                var m = /^(전라남|전남|전라북|전북|충청남|충남|충청북|충북|경상남|경남|경상북|경북)/.exec(s = String(s || ""));
                return m ? m[1].charAt(0) + (m[1].length > 2 ? m[1].charAt(2) : m[1].charAt(1)) : s.slice(0, 2);
            };
            var sidos = !en && j.sidos && j.sidos.length > 1 ? j.sidos.map(shortSido) : null;   // 여러 시 · 도에 걸친 산(들머리 시도까지) - 어느 시 · 도 특보인지 적음(홍TV님 "⛑ 칸에도 전남 · 전북 적어줘", 영어는 한글 이름을 빼고 전처럼)
            if (mine.length) mine.forEach(function (l) { out.push({ icon: "⚠", label: warnName(l.type, en), val: sidos && l.where && l.where.length ? l.where.join(" · ") + " 발효 중" : t("내 지역 발효 중", "in effect here"), cls: "bad", alert: true }); });
            else if (j.sidos_partial || !j.sido) out.push({ icon: "❔", label: t("기상특보", "Weather warnings"), val: !j.sido ? t("지금 확인하지 못함 - 기상청 특보 화면에서 확인", "Could not be checked just now - see the KMA warning map") : t("확인한 시 · 도에는 없음 - 들머리 일부 시 · 도는 확인하지 못함", "None in the provinces checked - some trailhead provinces could not be checked"), cls: "", href: WARN_URL });   // 못 물은 시도가 있으면 "없음" 이라 하지 않음(PC-360)
            else out.push({ icon: "✅", label: t("기상특보", "Weather warnings"), val: sidos ? sidos.join(" · ") + "에 발효 중인 특보 없음" : t("발효 중인 특보 없음", "None in effect"), cls: "" });   // "내 지역 없음" 은 비가 안 온다는 뜻으로 읽혔음(2026-11-14 홍TV님)
            if (all.length) out.push({ icon: "🗺", label: t("전국 특보", "Nationwide"), val: all.join(" · "), cls: "", href: WARN_URL });   // 누르면 기상청 특보 화면(지역은 늘어놓지 않음, 2026-11-20 홍TV님)
        }
        var rr = rainRow(j.rain, en);   // 🌧 레이더 비구름(2026-11-14 홍TV님) - 특보 다음
        if (rr) out.push(rr);
        if (j.unavailable) return out;   // 공공데이터 키가 없어도 레이더(API허브 키)는 보임
        if (j.fire) {
            var lv = Math.max(0, Math.min(3, j.fire.level || 0));
            out.push({ icon: "🔥", label: t("산불위험", "Wildfire risk"), val: FIRE_WORD[lv][en ? 1 : 0] + (j.fire.meanavg != null ? " (" + Math.round(j.fire.meanavg) + ")" : ""),
                cls: lv >= 2 ? "bad" : lv === 1 ? "mid" : "", alert: lv >= 2 });
        }
        if (j.uv && j.uv.hours && j.uv.hours.length && /^\d{10}$/.test(j.uv.date || "")) {
            var d = j.uv.date, base = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10)) - 9 * 3600000, cur = null, max = null;
            var todayKST = new Date(now + 9 * 3600000).toISOString().slice(0, 10), tomKST = new Date(now + 33 * 3600000).toISOString().slice(0, 10), tmax = null, restToday = false;
            j.uv.hours.forEach(function (p) {
                var at = base + p.h * 3600000, day = new Date(at + 9 * 3600000).toISOString().slice(0, 10);
                if (at <= now) cur = p.v;
                if (day === todayKST) { max = Math.max(max == null ? 0 : max, p.v); if (at > now && p.v > 0) restToday = true; }
                if (day === tomKST) tmax = Math.max(tmax == null ? 0 : tmax, p.v);
            });
            var tomorrow = !restToday && (cur == null || cur === 0) && tmax != null && new Date(now + 9 * 3600000).getUTCHours() >= 15;
            if (tomorrow) out.push({ icon: "☀", label: t("자외선(내일 가장 높을 때)", "UV (tomorrow's peak)"), val: tmax + " " + uvWord(tmax, en), cls: tmax >= 8 ? "bad" : tmax >= 6 ? "mid" : "" });
            else if (max != null) out.push({ icon: "☀", label: t("자외선(오늘 가장 높을 때)", "UV (today's peak)"), val: max + " " + uvWord(max, en) + (cur != null ? t(" · 지금 ", " · now ") + cur : ""),
                cls: max >= 8 ? "bad" : max >= 6 ? "mid" : "", alert: max >= 8 && restToday });
        }
        return out;
    }
    var RAIN_DIR_EN = { "북": "N", "북동": "NE", "동": "E", "남동": "SE", "남": "S", "남서": "SW", "서": "W", "북서": "NW" };
    /** 순수 함수 - 비의 세기 말(기상청 강수강도: 약한 비 3mm/h 미만 · 보통 비 3 ~ 15 · 강한 비 15 이상). */
    function rainWord(mmh, en) { return mmh >= 15 ? (en ? "heavy rain" : "강한 비") : mmh >= 3 ? (en ? "moderate rain" : "보통 비") : (en ? "light rain" : "약한 비"); }
    /**
     * 순수 함수 - api/safety 의 rain(Radar - 기상청 레이더 AWS 지점값, 15km 안) → 줄 하나. 비 오는 곳이 있으면 알림(따라가기), 강한 비면 빨강. 모르면(rain 없음) null.
     * 지점 값이라 "비구름이 없다" 가 아니라 "둘레 관측 지점에 비가 없다" - 시각을 함께 보임.
     */
    function rainRow(r, en) {
        if (!r || !r.tm) return null;
        var label = en ? "Rain radar (within 15 km)" : "레이더 비구름(15km 안)";
        if (!r.count || !r.rain || !r.rain.length) return { icon: "☁", label: label, val: en ? "No rain · as of " + r.tm : "비 없음 · " + r.tm + " 기준", cls: "" };
        var n = r.rain[0], where = n.dir ? (en ? (RAIN_DIR_EN[n.dir] || n.dir) + " " : n.dir + "쪽 ") + n.km + "km" : (en ? "right here" : "바로 이 근처");
        return { icon: "🌧", label: label, cls: r.max >= 15 ? "bad" : "mid", alert: true, wide: true,   // 값이 길어 이름 아래 한 줄로(2026-11-14 홍TV님 폰: 좁은 칸에 6줄로 접힘)
            val: en ? r.count + " spots · nearest " + where + " · strongest " + rainWord(r.max, true) + " (" + r.max + " mm/h) · as of " + r.tm
                : r.count + "곳 · 가까운 곳 " + where + " · 가장 센 곳 " + rainWord(r.max, false) + "(시간당 " + r.max + "mm) · " + r.tm + " 기준" };
    }
    /** 비의 세기 단계(0 약한 · 1 보통 · 2 강한 - rainWord 와 같은 기상청 강수강도). */
    function rainLevel(mmh) { return mmh >= 15 ? 2 : mmh >= 3 ? 1 : 0; }
    /**
     * 순수 함수 - 걷는 중 비구름 알림(2026-11-14 홍TV님 "작업해줘"): 앞서 본 것(prev)과 지금(cur - /api/rain 의 rain)을 견줘 새로 알릴 때만 {text, voice}, 아니면 null.
     * 알릴 때: 둘레에 비가 새로 생김 · 더 센 단계가 됨 · 가까운 비가 처음 5km 안으로 들어옴. 비가 그친 것은 알리지 않음(조용히).
     */
    function rainNews(prev, cur, en) {
        if (!cur || !cur.tm || !cur.count || !cur.rain || !cur.rain.length) return null;
        var n = cur.rain[0], wasWet = !!(prev && prev.count && prev.rain && prev.rain.length);
        var lv = rainLevel(cur.max), close = n.km <= 5;
        if (wasWet && lv <= rainLevel(prev.max) && !(close && prev.rain[0].km > 5)) return null;
        var row = rainRow(cur, en);
        var where = n.dir ? (en ? (RAIN_DIR_EN[n.dir] || n.dir) + " " + n.km + " km" : n.dir + "쪽 " + n.km + "킬로미터") : (en ? "right around you" : "바로 이 근처");
        return { text: row.icon + " " + row.label + " - " + row.val + (en ? ". Get your rain gear ready and check the way down." : ". 비옷을 준비하고 하산 길을 확인하세요."),
            voice: en ? "Rain on the radar nearby, nearest " + where + ". Get your rain gear ready."
                : "주변에 비구름이 있습니다. 가까운 곳 " + where + ", " + rainWord(cur.max, false) + "입니다. 비옷을 준비하세요.",
            strong: lv >= 1 };
    }
    /** 순수 함수 - 따라가기에서 알릴 것만 한 줄로(내 지역 특보 · 산불위험 높음 이상 · 오늘 남은 시간 자외선 8 이상). 없으면 "". */
    function safetyAlert(j, now, en) {
        var a = safetyRows(j, now, en).filter(function (r) { return r.alert; });
        if (!a.length) return "";
        return "⛑️ " + (en ? "Hiking safety today: " : "오늘의 산행 안전: ") + a.map(function (r) { return r.label + (r.icon === "⚠" ? "" : " " + r.val); }).join(" · ");
    }
    /**
     * api/safety 응답을 목록으로(ul - 줄, er - 가까운 응급실 ul, 없으면 null). erMax - 응급실 몇 곳(없으면 모두). 받은 줄 수를 돌려줌.
     * 응급실 이름은 카카오맵 검색, 전화는 tel: 링크.
     */
    function safetyRender(ul, er, j, en, erMax) {
        ul.innerHTML = "";
        var rows = safetyRows(j, Date.now(), en);
        rows.forEach(function (r) {
            var li = document.createElement("li"), sp = document.createElement("span"), b = document.createElement("b");
            sp.textContent = r.icon + " " + r.label;
            if (r.href) { var ln = document.createElement("a"); ln.href = r.href; ln.target = "_blank"; ln.rel = "noopener"; ln.textContent = r.val + " ↗"; ln.style.color = "var(--sky)"; b.appendChild(ln); }
            else b.textContent = r.val;
            if (r.cls || r.wide) li.className = ((r.cls || "") + (r.wide ? " wide" : "")).trim();
            li.appendChild(sp); li.appendChild(b);
            ul.appendChild(li);
        });
        if (!rows.length) {
            var li0 = document.createElement("li"), s0 = document.createElement("span"), b0 = document.createElement("b");
            s0.textContent = "ℹ " + (en ? "Safety info" : "안전 정보"); b0.textContent = en ? "Not available" : "받지 못했습니다";
            li0.appendChild(s0); li0.appendChild(b0); ul.appendChild(li0);
        }
        if (er) {
            er.innerHTML = "";
            ((j && j.er) || []).slice(0, erMax || 99).forEach(function (h) {
                var li = document.createElement("li"), sp = document.createElement("span"), b = document.createElement("b"), a = document.createElement("a");
                a.href = "https://map.kakao.com/link/search/" + encodeURIComponent(h.addr || h.name); a.target = "_blank"; a.rel = "noopener";
                a.textContent = h.name; a.style.color = "var(--sky)";
                sp.appendChild(a);
                var sm = document.createElement("small"); sm.style.display = "block"; sm.textContent = (h.km != null ? h.km + "km · " : "") + (en ? erKindEn(h.kind) : h.kind || "");
                sp.appendChild(sm);
                if (h.tel) { var t = document.createElement("a"); t.href = "tel:" + h.tel.replace(/[^0-9]/g, ""); t.textContent = "📞 " + h.tel; t.style.color = "var(--tx)"; b.appendChild(t); }
                li.appendChild(sp); li.appendChild(b);
                er.appendChild(li);
            });
        }
        return rows.length;
    }

    /**
     * 순수 함수 - 산불조심기간(산림보호법 - 봄 2/1 ~ 5/15, 가을 11/1 ~ 12/15, 한국 날짜)이면 안내 글, 아니면 "". 2026-10-15 홍TV님.
     * 통제 구간 자료가 아니라 기간 안내 - 현지 · 공원 누리집 확인을 권함.
     */
    function fireNote(ms) {
        var d = new Date(ms + 9 * 3600000), md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
        var season = md >= 201 && md <= 515 ? "봄철" : md >= 1101 && md <= 1215 ? "가을철" : "";
        if (LANG === "en") return season ? "🔥 " + (season === "봄철" ? "Spring" : "Autumn") + " wildfire season - some trails are closed and fire or smoking on the mountain is banned. Check local signs and the park website." : "";
        return season ? "🔥 " + season + " 산불조심기간 - 일부 탐방로는 입산이 통제되고 산에서 불 · 담배는 금지입니다. 현지 안내판 · 공원 누리집을 확인하세요." : "";
    }

    /**
     * 순수 함수 - 국립공원 통제 안내를 붙일 공원 이름(2026-11-12 점검: "광양 가야산 · …" 처럼 이름만 같은 산에도 가야산 국립공원 통제가 떴음).
     * 공원 이름으로 시작하는 코스(park - RF.parkOf)는 그대로, 산 이름으로만 맞으면(mnt - RF.mountainOf, "[합천 가야산] …" 꼴)
     * 코스 시작이 그 산(data/mountains100.json 의 정상 자리) 15km 안일 때만. 없으면 null.
     */
    function closeName(park, mnt, peaks, lat, lon) {
        if (park) return park;
        if (!mnt || lat == null || lon == null) return null;
        var p = (peaks || []).filter(function (x) { return x && x.id === mnt; })[0];
        return p && distM(+lat, +lon, p.lat, p.lon) <= 15000 ? mnt : null;
    }

    /**
     * 순수 함수 - 국립공원 산불예방 통제 안내(data/knps-close.json - tools/knps-close/build.py, 2026-11-10 홍TV님 "작업해"). 그 공원 그 계절(통제이력의 달 안)이 아니면 null.
     * 구간은 "해마다 통제되어 온"(공단 통제이력의 가장 최근 해 반복통제) - 오늘 상태가 아니라서 오늘 상황은 공단 통제정보 링크로(공단 robots.txt 가 긁기를 막음).
     * {text, link, url} - 사무소가 하나면 그 세부 화면, 여럿(지리산 등)이면 목록. en - 영어(구간 이름은 빼고). max - 구간을 몇 개까지(없으면 모두, 넘으면 "외 N곳").
     */
    function parkClose(data, park, ms, en, max) {
        var e = data && data.parks && data.parks[park];
        if (!e) return null;
        var m = new Date(ms + 9 * 3600000).getUTCMonth() + 1, season = null;
        ["봄철", "가을철"].forEach(function (k) { if (e[k] && m >= e[k].from && m <= e[k].to) season = k; });
        if (!season) return null;
        var c = e[season], segs = c.segs.map(function (x) { return x[0] + " ~ " + x[1]; });
        if (max && segs.length > max) segs = segs.slice(0, max).concat(["외 " + (c.segs.length - max) + "곳"]);
        var url = e.offices && e.offices.length === 1 ? data.detail + e.offices[0][1] : data.list;
        if (en) return { text: "⚠ Wildfire-season closures: some trails in this park have been closed in this season every year (KNPS records). ", link: "Check today's status (KNPS) ›", url: url };
        return { text: "⚠ " + park + " " + season + " 산불예방 통제 - 해마다 이때 통제되어 온 구간(국립공원공단 " + c.year + "년 기록): " + segs.join(" · ") + ". ",
                 link: "오늘 통제 상황 보기(국립공원공단) ›", url: url };
    }

    /** 순수 함수 - 코스에서 가장 높은 점(정상)까지 표준 소요 시간(ms). 고도가 없으면 끝까지. */
    function msToTop(c) {
        var i = -1, top = -Infinity;
        (c.ele || []).forEach(function (e, k) { if (e != null && e > top) { top = e; i = k; } });
        if (i < 0) i = c.lat.length - 1;
        return c.asc ? legMs(c, 0, c.dist[i]) : standardMs(c.course && c.course.kind, c.dist[i], 0);
    }

    /** 순수 함수 - 일출을 정상에서 보려면 들머리 출발 시각(ms): 일출 - 오름 시간 - 여유(분, 기본 15). */
    function sunriseStart(sunriseMs, upMs, marginMin) {
        return sunriseMs - upMs - (marginMin == null ? 15 : marginMin) * 60000;
    }

    /**
     * 산행 결산(2026-10-15 홍TV님) - 기록(최근 30개, 걸은 길 포함)과 따로, 끝낸 산행마다 요약 한 줄을 오래 남김(localStorage "rf-log").
     * 순수 함수 - 기록 → 요약 {start, end, walked, up, courseId, name, kind}.
     */
    /** 순수 함수 - 기록의 거리: 걸은 거리와 코스 진행 가운데 큰 값(2026-10-28 - 화면이 꺼져 짧게 남은 옛 기록, 카드 · 목록 · 합계가 같은 값). */
    function recDist(r) { return Math.max(+(r && r.walked) || 0, +(r && r.done) || 0); }

    /**
     * 순수 함수 - 기록 요약 줄 [[이름, 값]](2026-11-23 홍TV님 "GPX 열기 화면에 두 번째 정보" - 내 기록 📈 창에 있던 것을 기록 보기 trip.html 로 옮김).
     * 날짜 · 시각은 한국 시간, 이동 · 휴식 · 평균 속도는 moveStats, 가장 높은 곳은 recordHighest(100대 명산 정상 근처면 공식 높이). en - 영어 이름.
     */
    function recordSummary(rec, peaks, elev, en) {
        var L = function (ko, e) { return en ? e : ko; };
        var hms = function (ms) {
            var s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = s % 60;
            return h + ":" + (m < 10 ? "0" : "") + m + ":" + (x < 10 ? "0" : "") + x;
        };
        var rc = recordCourse(rec), out = [], has = function (v) { return v != null && isFinite(v); };
        if (has(rec.start)) {
            var d = new Date(rec.start + 9 * 3600000);
            out.push([L("날짜", "Date"), d.getUTCFullYear() + "." + (d.getUTCMonth() + 1) + "." + d.getUTCDate() + " "
                + (d.getUTCHours() < 10 ? "0" : "") + d.getUTCHours() + ":" + (d.getUTCMinutes() < 10 ? "0" : "") + d.getUTCMinutes()]);
        }
        out.push([L("거리", "Distance"), km(recDist(rec) || rc.total) + " km"]);
        if (has(rec.start) && has(rec.end) && rec.end > rec.start) out.push([L("걸린 시간", "Time"), hms(rec.end - rec.start)]);
        var mv = rec.track && rec.track.length ? moveStats(cleanTrack(rec.track, rec.kind === "bike")) : null;
        if (mv && mv.moveMs > 0) out.push([L("이동 시간", "Moving time"), hms(mv.moveMs)], [L("휴식 시간", "Rest time"), hms(mv.restMs)],
            [L("평균 속도(이동 중)", "Avg speed (moving)"), num(mv.kmh, 1) + " km/h"]);
        // 오른 높이 - 기록 값, 없으면(다른 앱 GPX 파일) 점 높이로 센 오르막(2026-11-23 PC: 파일로 열면 줄이 없었음)
        var up = has(rec.up) ? rec.up : rc.asc && rc.asc.length ? rc.asc[rc.asc.length - 1] : null;
        if (has(up)) out.push([L("오른 높이", "Climb"), num(up) + " m"]);
        if (rc.ele.some(function (e) { return e != null; })) out.push([L("가장 높은 곳", "Highest"), num(recordHighest(rc, peaks, elev)) + " m"]);
        if (has(rec.kcal)) out.push([L("칼로리(추정)", "Calories (est.)"), num(rec.kcal) + " kcal"]);
        return out;
    }
    function logEntry(r) {
        return { start: r.start, end: r.end, walked: Math.round(recDist(r)), up: r.up != null ? Math.round(+r.up) : null,
                 courseId: r.courseId || null, name: r.name || "", kind: r.kind || "hike" };
    }
    /** 순수 함수 - 요약 합치기(같은 시작 · 코스는 하나), 시작 차례. */
    function mergeLog(log, add) {
        var seen = {}, out = [];
        (log || []).concat(add || []).forEach(function (e) {
            if (!e || typeof e.start !== "number") return;
            var k = recKey(e);
            if (seen[k]) { var o = seen[k]; if ((+e.walked || 0) > (+o.walked || 0)) o.walked = e.walked; return; }   // 같은 산행 - 거리는 큰 값(옛 요약을 고침)
            seen[k] = e;
            out.push(e);
        });
        return out.sort(function (a, b) { return a.start - b.start; });
    }

    /** 순수 함수 - 요약에서 그 산행(같은 시작 · 코스) 빼기(2026-10-28 홍TV님 "바꿔" - 직접 지운 기록은 결산에서도 뺌). */
    function dropLog(log, r) {
        var k = r && recKey(r);
        return (log || []).filter(function (e) { return !(e && recKey(e) === k); });
    }

    /**
     * 순수 함수 - 결산 표. kind: "month"(그 해 1~12월) · "quarter"(1~4분기) · "ytd"(1월 1일 ~ 지금 누적) · "year"(해마다).
     * log: 요약들, peaks: rf-peaks {peakKey: {t}} - 그 기간에 처음 찍은 100대 명산 수. 한국 시각으로 나눔.
     * → [{label, from, to, n, walked, up, ms, courses, peaks}] (기간 차례)
     */
    function periodStats(log, peaks, kind, year, nowMs) {
        var K = 9 * 3600000, yOf = function (ms) { return new Date(ms + K).getUTCFullYear(); };
        var at = function (y, m) { return Date.UTC(y, m, 1) - K; };   // 그 달 1일 0시(한국)
        var ranges = [];
        var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], en = LANG === "en";
        if (kind === "month") for (var m = 0; m < 12; m++) ranges.push([en ? MON[m] + " " + year : year + "년 " + (m + 1) + "월", at(year, m), at(year, m + 1)]);
        else if (kind === "quarter") for (var q = 0; q < 4; q++) ranges.push([en ? "Q" + (q + 1) + " " + year : year + "년 " + (q + 1) + "분기", at(year, q * 3), at(year, q * 3 + 3)]);
        else if (kind === "ytd") ranges.push([en ? "Jan " + year + " - now" : year + "년 1월 ~ 지금", at(year, 0), Math.min(at(year + 1, 0), nowMs + 1)]);
        else {
            var ys = {};
            (log || []).forEach(function (e) { ys[yOf(e.start)] = 1; });
            Object.keys(peaks || {}).forEach(function (k) { if (peaks[k] && peaks[k].t) ys[yOf(peaks[k].t)] = 1; });
            Object.keys(ys).map(Number).sort().forEach(function (y) { ranges.push([en ? String(y) : y + "년", at(y, 0), at(y + 1, 0)]); });
        }
        return ranges.map(function (r) {
            var o = { label: r[0], from: r[1], to: r[2], n: 0, walked: 0, up: 0, ms: 0, courses: 0, peaks: 0 }, seen = {};
            (log || []).forEach(function (e) {
                if (e.start < r[1] || e.start >= r[2]) return;
                o.n++; o.walked += +e.walked || 0; o.up += +e.up || 0;
                if (e.end > e.start) o.ms += e.end - e.start;
                var k = e.courseId || e.name;
                if (k && !seen[k]) { seen[k] = 1; o.courses++; }
            });
            Object.keys(peaks || {}).forEach(function (k) { var t = peaks[k] && peaks[k].t; if (t >= r[1] && t < r[2]) o.peaks++; });
            return o;
        });
    }

    /** 순수 함수 - 날짜 이름표 "내일 10/16(금)". today 는 "2026-10-15". */
    function dayLabel(date, today) {
        var d = Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)), t = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10));
        var n = Math.round((d - t) / 86400000), w = "일월화수목금토".charAt(new Date(d).getUTCDay());
        return (["오늘", "내일", "모레", "글피"][n] || "") + (n >= 0 && n <= 3 ? " " : "") + (+date.slice(5, 7)) + "/" + (+date.slice(8, 10)) + "(" + w + ")";
    }

    /** 접는 칸(details.kind · details.group)은 하나를 펴면 같은 줄의 나머지는 접힘(2026-10-15 홍TV님) - name 속성이 없는 브라우저 · 나중에 붙인 칸까지. */
    /**
     * 코스 모음(/m/ · /en/m/)의 접는 칸(등산 · 걷기 · 자전거 · 100대 명산 …) 펼침을 이 탭에 기억했다가 다시 오면 그대로(2026-11-24 홍TV님
     * "검색해서 들어간 것이면 돌아와도 그대로. 100대 명산을 펼쳐서 링크 타고 들어갔으면 돌아와도 펼쳐져 있는 상태로" - 전에는 산 페이지 ‹ 코스 모음 이 늘 100대 명산을 펼쳤음).
     * 산 페이지(/m/산)의 접는 칸(코스 n개 · 자주 묻는 질문 등 name="msec")도(2026-11-25 PC: 코스 29개를 펴고 코스로 갔다 ‹ 지리산 으로 오면 닫혀 있었음 - bfcache 없을 때).
     * 칸은 제목 글(.ft)로 알아봄. 주소에 ?open= 이 있으면(옛 링크 · 가파른 산 순위) 그 뜻대로 두고 되살리지 않음. #글 이 있으면 보던 자리만 되살리지 않음(2027-01-02). 보던 자리(스크롤 rf-fold-y:)도 같이. key - 화면마다(주소 경로).
     */
    function foldMemory(doc, key) {
        var sel = "details.fold[name=\"kind\"], details.fold[name=\"group\"], details.fold[name=\"msec\"]", k = "rf-fold:" + key, store = global.sessionStorage;
        var title = function (d) { var t = d.querySelector("summary .ft"); return t ? t.textContent.trim() : ""; };
        var saved = null;
        try { saved = JSON.parse(store.getItem(k) || "null"); } catch (e) { /* 처음 · 막힘 */ }
        var fresh = !/[?&]open=/.test((doc.location && doc.location.search) || "");
        // 아래 탭 "코스 찾기" · 로고로 왔으면(js/nav.js 가 rf-fold-home 을 적음) 처음 열린 화면처럼 - 펼친 칸 · 보던 자리를 되살리지 않고 지움(2026-12-07 홍TV님)
        try { if (store.getItem("rf-fold-home") === "1") { store.removeItem("rf-fold-home"); store.removeItem(k); store.removeItem("rf-fold-y:" + key); store.removeItem("rf-fold-a:" + key); saved = null; fresh = false; } } catch (e) { /* 막힘 - 예전처럼 */ }
        if (Array.isArray(saved) && fresh)
            Array.prototype.forEach.call(doc.querySelectorAll(sel), function (d) { var on = saved.indexOf(title(d)) >= 0; if (d.open !== on) d.open = on; });
        // 보던 자리(세로 스크롤)도(2026-11-24 홍TV님 "보던 자리까지 되돌리기 해줘") - 떠날 때 적고, 칸을 되살린 뒤 그 자리로. 뒤에 붙는 칸(최근 본 산 · 주말 날씨)으로 밀리지 않게 다 읽은 뒤 한 번 더
        var yk = "rf-fold-y:" + key, y = null;
        try { y = parseInt(store.getItem(yk), 10); } catch (e) { /* 처음 · 막힘 */ }
        // 주소에 #글(⛑ 오늘 이 산 안전 → #now 등)이 있으면 그 칸으로 - 보던 자리는 되살리지 않고 펼친 칸만(PC-460: 이미 본 산 페이지는 ⛑ 를 눌러도 전에 보던 자리로 갔음)
        // 단 뒤로 가기로 돌아온 것이면(3D · 따라가기 ‹ - 가파른 산 순위에서 #trails 로 들어온 산 페이지, PC-471) 보던 자리로 - 링크를 눌러 새로 온 것만 그 칸으로
        var back = false;
        try { var nv = global.performance && global.performance.getEntriesByType && global.performance.getEntriesByType("navigation")[0]; back = !!nv && nv.type === "back_forward"; } catch (e) { /* 모르면 예전처럼 */ }
        if (/^#./.test((doc.location && doc.location.hash) || "") && !back) y = null;
        // 보던 줄 잡기(PC-470): 산 페이지는 보일 때 받는 칸(날씨 표 · 안전 칸)이 돌아온 화면에서 아직 비어 위쪽이 480px 짧았음 - 같은 y 로 가면 보던 코스가 화면 위로 지나감.
        // 떠날 때 화면 맨 위에 걸친 코스 줄(.cs li[data-id]) · 칸(section[id])과 그 화면 안 자리를 적고, 돌아오면 그 줄이 같은 자리에 오게 y 를 셈(위 칸이 늦게 차도 fix 가 다시 맞춤). 못 찾으면 예전처럼 y
        var ak = "rf-fold-a:" + key, anc = null;
        try { anc = JSON.parse(store.getItem(ak) || "null"); } catch (e) { /* 처음 · 막힘 */ }
        var anchors = function () { try { return Array.prototype.slice.call(doc.querySelectorAll(".cs li[data-id], section[id]")).filter(function (el) { return el && el.getBoundingClientRect; }); } catch (e) { return []; } };
        var anchorId = function (el) { return el.getAttribute && el.getAttribute("data-id") != null ? "c:" + el.getAttribute("data-id") : "s:" + el.id; };
        var want = function () {
            if (!anc || !anc.id) return y;
            var el = anchors().filter(function (x) { return anchorId(x) === anc.id; })[0], r = el && el.getBoundingClientRect();
            return r && r.height > 0 ? Math.max(0, Math.round((global.scrollY || 0) + r.top - (anc.off || 0))) : y;
        };
        if (fresh && y > 0 && global.scrollTo) {
            // 위쪽에 늦게 붙는 칸(앱 받기 · 산불 안내 · 최근 본 산)이 생기면 브라우저가 화면을 스스로 내려(스크롤 앵커링) 자리가 밀렸음(2026-11-24 PC: 폰 1186 → 1519, 영어 467 → 525).
            // 되살리는 동안(약 2.5초)만 앵커링을 끄고 몇 번 다시 맞춤 - 손님이 손대면(누름 · 휠 · 키) 바로 그만
            var root = doc.documentElement, stop = false, fix = function () { var t = want(); if (!stop && Math.abs((global.scrollY || 0) - t) > 2) global.scrollTo(0, t); };
            if (root && root.style) root.style.overflowAnchor = "none";
            global.scrollTo(0, want());
            if (global.addEventListener) {
                ["wheel", "touchstart", "keydown", "mousedown"].forEach(function (n) { global.addEventListener(n, function () { stop = true; }, { once: true, passive: true }); });
                global.addEventListener("load", fix);
            }
            if (global.setTimeout) {
                [300, 1000, 2000].forEach(function (ms) { global.setTimeout(fix, ms); });
                global.setTimeout(function () { if (root && root.style) root.style.overflowAnchor = ""; }, 2500);
            }
        }
        if (global.addEventListener) global.addEventListener("pagehide", function () {
            try {
                store.setItem(yk, String(Math.round(global.scrollY || 0)));
                // 화면에 보이는 것 가운데 코스 줄이 먼저(늦게 차는 칸 자체는 높이가 바뀜), 없으면 화면 안에서 시작하는 칸, 그것도 없으면 걸친 칸
                var H = global.innerHeight || 800, vis = anchors().filter(function (el) { var r = el.getBoundingClientRect(); return r.height > 0 && r.bottom > 0 && r.top < H; });
                var top = vis.filter(function (el) { return anchorId(el).charAt(0) === "c"; })[0] || vis.filter(function (el) { return el.getBoundingClientRect().top >= 0; })[0] || vis[0], tr = top && top.getBoundingClientRect();
                if (top && (global.scrollY || 0) > 0) store.setItem(ak, JSON.stringify({ id: anchorId(top), off: Math.round(tr.top) })); else if (store.removeItem) store.removeItem(ak);
            } catch (e) { /* 이번만 */ }
        });
        doc.addEventListener("toggle", function (e) {
            if (!e.target || !e.target.matches || !e.target.matches(sel)) return;
            var open = [];
            Array.prototype.forEach.call(doc.querySelectorAll(sel), function (d) { if (d.open) open.push(title(d)); });
            try { store.setItem(k, JSON.stringify(open)); } catch (err) { /* 이번만 */ }
        }, true);
    }

    function foldOne(doc) {
        // 서버가 처음부터 펴서 그린 칸(근처 숙소 찾기 등)의 첫 toggle 은 손님이 연 것이 아님 - 앱 웹뷰는 이 신호가 늦게 와서(foldMemory 가 되살린 뒤)
        // 되살린 "등산" 칸을 다시 접었음(2026-12-07 PC 가 앱에서 잼: 22ms 등산 펼침 → 43ms 숙소 칸 첫 toggle → 등산 접힘). 그 첫 신호 하나는 건너뜀
        var initial = [];
        try { initial = Array.prototype.slice.call(doc.querySelectorAll("details[open]")); } catch (err) { /* 고르기를 못 하면 예전처럼 */ }
        doc.addEventListener("toggle", function (e) {
            var d = e.target, i = initial.indexOf(d);
            if (i >= 0) { initial.splice(i, 1); return; }
            if (!d || d.tagName !== "DETAILS" || !d.open) return;
            var cls = d.classList.contains("kind") ? "kind" : d.classList.contains("group") ? "group" : d.classList.contains("sec") ? "sec" : null;   // sec - 산 페이지 칸(코스 · 문답 · 안전 팁 …, 2026-11-20 - name="msec" 를 모르는 옛 브라우저도)
            if (!cls) return;
            // 처음부터 펴 둔 /m/ 근처 숙소 찾기(data-keep)만 같이 접지 않음 - 나중에 붙인 주말 칸(name 없음)은 그대로 접음(2026-10-30 점검)
            // 펼친 칸을 품은 바깥 칸은 접지 않음(2026-11-27 홍TV님 "두 개를 각각 클릭했더니 닫혀버려" - 등산 칸 안 🧗 가파른 산 순위(group) 속 두 표(group)를 펴면 바깥 순위 칸이 접혔음)
            Array.prototype.forEach.call(doc.querySelectorAll("details." + cls + "[open]:not([data-keep])"), function (o) { if (o !== d && !(o.contains && o.contains(d))) o.open = false; });
        }, true);
        // "코스 n개 바로 보기 ↓"(#trails) 처럼 접는 칸으로 가는 링크 - 접혀 있으면 펴고 감(2026-11-20)
        doc.addEventListener("click", function (e) {
            var a = e.target && e.target.closest ? e.target.closest("a[href^='#']") : null, t = a && doc.getElementById(a.getAttribute("href").slice(1));
            var d = t && t.querySelector("details.sec");
            if (d && !d.open) d.open = true;
        });
        // 주소에 #trails 가 붙어 들어와도(공유 · 뒤로 가기) 접힌 그 칸을 펴고 그 자리로(2026-11-20 - 코스 칸도 처음에는 접어 둠)
        var h = doc.location && doc.location.hash, t = h && h.length > 1 ? doc.getElementById(h.slice(1)) : null, d = t && t.querySelector("details.sec");
        if (d && !d.open) { d.open = true; if (t.scrollIntoView) t.scrollIntoView(); }
    }

    /**
     * 순수 함수 - 주말 날씨 한 줄(api/weekend 의 구역 하나) "☀️ 주말 토 맑음 · 일 흐리고 비 60%". 비 확률은 30% 넘을 때만. 구역이 없으면 "".
     * 좋은 날(good)이 하루라도 있으면 ☀️, 아니면 🌧.
     */
    function weekendText(w, code) {
        var r = w && code && (w.regions || []).filter(function (x) { return x.code === code; })[0];
        if (!r) return "";
        var good = false, parts = (w.dates || []).map(function (d) {
            var x = r.days && r.days[d];
            if (!x) return "";
            if (x.good) good = true;
            if (LANG === "en") return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(d + "T00:00:00Z").getUTCDay()] + " " + weekendWordEn(x.word) + (x.pop > 30 ? " " + x.pop + "%" : "");
            return "일월화수목금토".charAt(new Date(d + "T00:00:00Z").getUTCDay()) + " " + x.word + (x.pop > 30 ? " " + x.pop + "%" : "");
        }).filter(Boolean);
        return parts.length ? (good ? "☀️" : "🌧") + (LANG === "en" ? " Weekend " : " 주말 ") + parts.join(" · ") : "";
    }

    /**
     * 순수 함수 - 코스 d 지점이 공식 높이 지점(서버 Peaks 가 ele_official 로 표시한 정상 - 100대 명산)에서 50m 안이면 그 높이, 아니면 null.
     * 2026-10-16 홍TV님: 대청봉에 도착했는데 "해발 1,700m"(코스 지형 높이) - 정상에서는 1,708m 로.
     */
    function officialEleAt(c, d) {
        var hit = null;
        ((c && c.pois) || []).forEach(function (q) { if (q.ele_official && q.ele_m != null && Math.abs(+q.dist_m - d) <= 50) hit = +q.ele_m; });
        return hit;
    }

    // ------------------------------------------------------------------ 로마자(Roman.java 를 옮김 - 영어 화면의 지점 이름, 2026-10-16)
    var RO_INI = ["g", "kk", "n", "d", "tt", "r", "m", "b", "pp", "s", "ss", "", "j", "jj", "ch", "k", "t", "p", "h"];
    var RO_VOW = ["a", "ae", "ya", "yae", "eo", "e", "yeo", "ye", "o", "wa", "wae", "oe", "yo", "u", "wo", "we", "wi", "yu", "eu", "ui", "i"];
    var RO_FS = [0, 1, 1, 1, 2, 2, 2, 3, 4, 1, 5, 4, 4, 4, 6, 4, 5, 6, 6, 3, 3, 7, 3, 3, 1, 3, 6, 3];
    var RO_LINK = ["", "g", "kk", "ks", "n", "nj", "n", "d", "r", "lg", "lm", "lb", "ls", "lt", "lp", "r", "m", "b", "ps", "s", "ss", "ng", "j", "ch", "k", "t", "p", ""];
    var RO_SND = ["", "k", "n", "t", "l", "m", "p", "ng"];
    function roNasal(s) { return s === 1 ? 7 : s === 3 ? 2 : s === 6 ? 5 : s; }
    function roFirst(link) { return { k: 1, n: 4, l: 8 }[link.charAt(0)] || 17; }
    function roWord(w) {
        var ini = [], vow = [], fin = [], b = "", carry = null, len = w.length;
        for (var k = 0; k < len; k++) { var code = w.charCodeAt(k) - 0xAC00; ini.push(Math.floor(code / 588)); vow.push(Math.floor(code % 588 / 28)); fin.push(code % 28); }
        for (k = 0; k < len; k++) {
            b += (carry != null ? carry : RO_INI[ini[k]]) + RO_VOW[vow[k]];
            carry = null;
            if (!fin[k]) continue;
            if (k === len - 1) { b += RO_SND[RO_FS[fin[k]]]; continue; }
            var next = ini[k + 1], snd = RO_FS[fin[k]];
            if (k === len - 2 && w.charAt(k + 1) === "리") { b += RO_SND[snd] + "-"; continue; }
            if (next === 11) {
                var link = RO_LINK[fin[k]];
                if (fin[k] === 21) b += "ng";
                else if (link.length === 2 && ["kk", "ss", "ng", "ch"].indexOf(link) < 0) { b += RO_SND[RO_FS[roFirst(link)]]; carry = link.slice(1); }
                else carry = link;
                continue;
            }
            if (snd === 4 && (next === 5 || next === 2)) { b += "l"; carry = "l"; }
            else if (snd === 2 && next === 5) { b += "l"; carry = "l"; }
            else if (next === 5) { b += RO_SND[roNasal(snd)]; carry = "n"; }
            else if (next === 2 || next === 6) b += RO_SND[roNasal(snd)];
            else b += RO_SND[snd];
        }
        return b;
    }
    /** 순수 함수 - 한글 로마자(국어의 로마자 표기법 - Roman.of 와 같은 결과). "설악산" → "Seoraksan". */
    function roman(s) {
        s = String(s == null ? "" : s);
        return s.replace(/[가-힣]+/g, function (w, i) {
            var r = roWord(w), prev = i > 0 ? s.charAt(i - 1) : "";
            return (/[A-Za-z]/.test(prev) ? " " : "") + (/\d/.test(prev) ? r : r.charAt(0).toUpperCase() + r.slice(1));
        });
    }
    /** 영어로 옮길 낱말(MountainEn.WORDS 와 같은 목록 · 차례 - MountainEnTest 가 봄, 2026-11-07) - 나머지는 로마자. */
    var EN_WORDS = [["남동쪽", "southeast"], ["남서쪽", "southwest"], ["북동쪽", "northeast"], ["북서쪽", "northwest"],
        ["동쪽", "east"], ["서쪽", "west"], ["남쪽", "south"], ["북쪽", "north"], ["들머리", "trailhead"], ["날머리", "trail end"],   // 2026-10-18 PC: 남동쪽 들머리
        ["국립공원", "National Park"], ["국림공원", "National Park"], ["화장실", "restroom"], ["탐방지원센터", "visitor center"], ["탐방안내소", "visitor center"], ["공원지킴터", "ranger post"], ["매표소", "ticket booth"], ["주차장", "parking"],
        ["대피소", "shelter"], ["휴게소", "rest area"], ["삼거리", "junction"], ["사거리", "crossroads"], ["갈림길", "junction"], ["탐방로", "trail"], ["등산로", "trail"],
        ["입구", "entrance"], ["정상", "summit"], ["코스", "course"], ["구간", "section"], ["순환", "loop"], ["왕복", "round trip"], ["분소", "office"],
        // 따라가기 영어(2026-10-17) - 위험지역 · 시설 이름
        ["급경사", "steep slope"], ["낙석", "falling rocks"], ["추락", "fall"], ["미끄럼", "slippery"], ["실족", "slip"], ["주의", "caution"], ["위험", "danger"],
        ["조망점", "viewpoint"], ["전망대", "observatory"], ["약수터", "spring"], ["샘터", "spring"], ["쉼터", "rest spot"], ["헬기장", "helipad"],
        ["구급함", "first-aid box"], ["정류장", "bus stop"],
        ["자전거길", " bike path"], ["관광안내소", " tourist info center"], ["해수욕장", " beach"], ["계곡", " valley"], ["아래", " below"]];
    /** 순수 함수 - 지점 · 코스 이름 영어로(MountainEn.courseName 과 같음). "수렴동대피소" → "Suryeomdong shelter". */
    function enName(ko) {
        // 붙어 쓴 산 이름 + 봉우리 · 고개 · 절은 띄움("설악산대청봉" → "Seoraksan Daecheongbong", MountainEn.courseName 과 같음)
        var s = String(ko == null ? "" : ko).replace(/([가-힣]+산)([가-힣]{1,4}(?:봉|대|령|재|사|암|폭포|계곡))(?![가-힣])/g, "$1 $2");
        s = s.replace(/(^|\s)위(?=\s|\d|$)/g, "$1above");   // 따로 쓴 '위'만("갈림길 위 250m") - 위봉 · 위례 같은 이름은 그대로(2026-10-17 PC)
        EN_WORDS.forEach(function (w) { s = s.split(w[0]).join(" " + w[1] + " "); });
        return roman(s).replace(/([a-z])(\d)/g, "$1 $2").replace(/\s+/g, " ").replace(/ ([)\],])/g, "$1").replace(/([(\[]) /g, "$1").trim();
    }

    // ------------------------------------------------------------------ 난이도 · 안내판 고도 그래프(2026-10-15 홍TV님 - 국립공원 탐방로 안내판처럼)

    /** 5단계 - 색은 공단 탐방로 안내판 범례(매우쉬움 연두 · 쉬움 초록 · 보통 주황 · 어려움 자주 · 매우어려움 검정)에 맞춤. MountainServlet.LEVELS 와 같음. */
    // 영어는 한국어 단계 그대로(2026-11-02 홍TV님 점검: 쉬움이 "Moderate" 로 한 칸씩 밀려 보였음)
    var LEVELS = [{ ko: "매우 쉬움", en: "Very easy", color: "#a3c93a" }, { ko: "쉬움", en: "Easy", color: "#3fae5c" }, { ko: "보통", en: "Moderate", color: "#e8822a" },
                  { ko: "어려움", en: "Hard", color: "#a23a6b" }, { ko: "매우 어려움", en: "Very hard", color: "#3a3f46" }];
    /** 구간 경사(%) 단계 경계 - 안내판 구간 색 · 음성. 코스 난이도는 시간 · 오르막 총량(HOUR_STEPS · ASC_STEPS). MountainServlet 과 같은 값. */
    var SLOPE_STEPS = [5, 10, 18, 28], HOUR_STEPS = [1.5, 3, 5, 8], ASC_STEPS = [300, 700, 1100, 1500], STEEP_STEPS = [20, 28, 36, 46];
    function stepOf(v, steps) { var i = 0; while (i < steps.length && v >= steps[i]) i++; return i; }

    /**
     * 순수 함수 - 등산 코스 난이도 0~4(routefly 기준 - 공단 공식 등급이 아님). 표준 시간(4km/h + 오르막 600m/h) · 오르막 총량 ·
     * 가장 가파른 1km 경사(steep %, 오르막 · 내리막 - 서버 Steep 이 목록에 steep_pct 로 줌, 없으면 뺌) 가운데 높은 단계.
     * 코스가 길어지거나 오르막이 늘면 절대 내려가지 않음 - 2026-10-16 홍TV님: 예전 기준(전체 평균 경사)은 남설악 → 대청봉(4.7km · 1,273m)이 어려움인데
     * 대청봉 → 가라피로 이어 내려가는 10.5km · 1,480m 코스가 평균 경사가 묽어져 보통이었음. 가파른 구간은 📈 고도 · 📋 안내판의 구간 경사로 봄.
     */
    function difficulty(distM, ascM, steep) {
        distM = +distM || 0;
        ascM = +ascM || 0;
        if (distM <= 0) return null;
        var base = Math.max(stepOf(distM / 1000 / 4 + ascM / 600, HOUR_STEPS), stepOf(ascM, ASC_STEPS));
        // 가파름은 한 단계까지 올림(2026-10-16 PC: 문턱 12 · 18 · 25 · 32% 로는 설악산 57 중 47 이 매우 어려움 - 산길은 1km 30 ~ 40% 가 흔함).
        // 다만 가장 가파른 1km 가 36% 이상이면 짧아도 적어도 어려움(2026-10-18 홍TV님: 내장사 → 신선봉 2.2km · 41% 가 보통) - MountainServlet.difficulty 와 같음
        if (steep == null || !isFinite(+steep)) return base;
        var s = stepOf(+steep, STEEP_STEPS);
        return Math.max(base, Math.min(s, s >= 3 ? Math.max(base + 1, 3) : base + 1));
    }

    /** 순수 함수 - 가장 가파른 1km 구간 경사(%, 오르막 · 내리막) - Steep.steepest 와 같음. 1km 보다 짧으면 처음 ~ 끝, 300m 보다 짧거나 고도가 없으면 null. */
    function steepest(dist, ele) {
        var p = [];
        for (var i = 0; i < (dist || []).length; i++) if (ele[i] != null) p.push([+dist[i], +ele[i]]);
        if (p.length < 2) return null;
        var total = p[p.length - 1][0] - p[0][0], best = 0;
        if (total < 300) return null;
        if (total < 1000) best = Math.abs(p[p.length - 1][1] - p[0][1]) / total * 100;
        else for (var a = 0, b = 0; a < p.length; a++) {
            if (b < a) b = a;
            while (b < p.length && p[b][0] - p[a][0] < 1000) b++;
            if (b >= p.length) break;
            best = Math.max(best, Math.abs(p[b][1] - p[a][1]) / (p[b][0] - p[a][0]) * 100);
        }
        return Math.round(best * 10) / 10;
    }

    /** 난이도 표(i.lv) - 거리가 없으면 null. MountainServlet.levelChip 과 같은 모양. */
    function levelChip(distM, ascM, en, steep, info) {
        // 공단 공식 난이도가 있으면 그것 하나만(2026-11-03 홍TV님 점검: 한 코스에 "매우 쉬움" 칩과 공단 "보통(2.57)" 이 함께 나와 헷갈렸음)
        var off = info && info.level != null ? String(info.level).trim() : "";
        if (off) {
            var k = officialLevel(off), o = el("i", "lv" + (k != null ? " lv" + k : ""), en ? "Park service: " + (k != null ? LEVELS[k].en + off.replace(/^[^(]*/, " ").replace(/^ $/, "") : off) : "공단 " + off);
            o.title = en ? "Official difficulty (Korea National Park Service)" : "국립공원공단 공식 난이도";
            return o;
        }
        var lv = difficulty(distM, ascM, steep);
        if (lv == null) return null;
        var i = el("i", "lv lv" + lv, en ? LEVELS[lv].en : LEVELS[lv].ko);
        i.title = en ? "Difficulty (routefly estimate from time and total ascent)" : "난이도(걸리는 시간 · 오르막 총량으로 어림 - 공단 공식 등급 아님)";
        return i;
    }

    /**
     * MapLibre 지도 단추 글(확대 · 축소 · 북쪽 · 출처 · 내 위치) - 한국어 화면은 한국어(2026-11-03 홍TV님 점검: 한국어 화면에 "Zoom in" 이 나왔음).
     * 영어 화면은 undefined(MapLibre 기본 영어). new maplibregl.Map({ locale: RF.mapLocale() }).
     */
    function mapLocale() {
        if (LANG === "en") return undefined;
        return { "AttributionControl.ToggleAttribution": "출처 보기 · 접기", "AttributionControl.MapFeedback": "지도 의견",
                 "FullscreenControl.Enter": "전체 화면", "FullscreenControl.Exit": "전체 화면 끝내기",
                 "GeolocateControl.FindMyLocation": "내 위치 찾기", "GeolocateControl.LocationNotAvailable": "위치를 알 수 없음",
                 "LogoControl.Title": "MapLibre 로고", "Marker.Title": "지도 표시",   // 이름을 안 붙인 표시는 "Map marker" 대신
                 "NavigationControl.ResetBearing": "끌면 지도 돌리기, 누르면 북쪽을 위로",
                 "NavigationControl.ZoomIn": "확대", "NavigationControl.ZoomOut": "축소",
                 "TerrainControl.Enable": "지형 켜기", "TerrainControl.Disable": "지형 끄기" };
    }

    /** 응급실 종류(국립중앙의료원 dutyDivName) 영어 - 모르는 말은 그대로(2026-11-03 홍TV님 점검: 영어 화면에 "종합병원" 이 그대로). */
    var ER_KIND_EN = { "상급종합병원": "Tertiary hospital", "종합병원": "General hospital", "병원": "Hospital", "의원": "Clinic", "한방병원": "Korean medicine hospital",
                       "요양병원": "Long-term care hospital", "보건소": "Public health center", "보건지소": "Public health branch", "보건진료소": "Rural health post" };
    function erKindEn(kind) { var k = String(kind == null ? "" : kind).trim(); return ER_KIND_EN[k] || k; }

    /** 순수 함수 - 공단 난이도 글("보통(2.57)" · "매우 어려움") → LEVELS 차례(0 ~ 4). 모르는 말이면 null. MountainServlet.officialLevel 과 같음. */
    function officialLevel(text) {
        // 띄어쓰기는 모두 빼고 견줌 - 공단은 "매우어려움" 으로 보냄(점검 11차 A8, MountainServlet.officialLevel 과 같게)
        var t = String(text == null ? "" : text).replace(/\(.*$/, "").replace(/\s+/g, "");
        for (var i = 0; i < LEVELS.length; i++) if (t === LEVELS[i].ko.replace(/ /g, "")) return i;
        return null;
    }

    /**
     * 순수 함수 - 코스(c - dist · ele 배열)의 d0 ~ d1 구간 평균 경사(%)와 단계(안내판 색과 같은 SLOPE_STEPS). 고도가 없으면 null.
     * 따라가기 음성 "다음 소청까지 1.3킬로미터, 오르막 250미터, 어려움 구간입니다(경사 19퍼센트)"(2026-10-16 홍TV님).
     */
    function slopeBetween(c, d0, d1) {
        if (!c || !c.dist || !c.ele || !(d1 > d0)) return null;
        function at(d) {
            for (var i = 1; i < c.dist.length; i++) if (c.dist[i] >= d) {
                var a = c.ele[i - 1], b = c.ele[i];
                if (a == null || b == null) return a != null ? a : b;
                var f = c.dist[i] > c.dist[i - 1] ? (d - c.dist[i - 1]) / (c.dist[i] - c.dist[i - 1]) : 0;
                return a + (b - a) * f;
            }
            return c.ele[c.ele.length - 1];
        }
        var e0 = at(d0), e1 = at(d1);
        if (e0 == null || e1 == null) return null;
        var pct = Math.round(Math.abs(e1 - e0) / (d1 - d0) * 1000) / 10;
        return { pct: pct, lv: stepOf(pct, SLOPE_STEPS), up: e1 >= e0 };
    }

    /**
     * 순수 함수 - 안내판 구간: 지점(pois - 이름 · dist_m)마다 끊어 구간별 거리 · 고도 · 경사(%) · 단계. points 는 api/course 의 [경도, 위도, 고도, 누적 거리].
     * 올라가는 쪽으로(첫 고도가 끝보다 높으면 뒤집음 - 안내판처럼 들머리에서 정상으로). keepDir 이면 뒤집지 않음(따라가기 - 걷는 쪽이 오른쪽,
     * 2026-10-16 PC: 내려가는 코스에서 현위치가 오른쪽에서 왼쪽으로 움직이고 km 가 걷는 거리와 반대였음). 지점이 없으면 거리를 다섯 토막.
     * → {total, up, flip, cuts:[{d, name}], segs:[{d0, d1, e0, e1, pct, lv}], line:[[d, e]]}
     */
    function boardSegments(points, pois, startName, endName, keepDir) {
        var line = (points || []).filter(function (p) { return p[2] != null; }).map(function (p) { return [+p[3], +p[2]]; });
        if (line.length < 2) return null;
        var total = line[line.length - 1][0], flip = !keepDir && line[0][1] > line[line.length - 1][1];
        if (flip) line = line.map(function (p) { return [total - p[0], p[1]]; }).reverse();
        var cuts = [{ d: 0, name: flip ? endName : startName }];
        (pois || []).forEach(function (q) {
            if (q.dist_m == null || !q.name) return;
            var d = flip ? total - q.dist_m : +q.dist_m;
            if (d > total * 0.03 && d < total * 0.97 && cuts.every(function (c) { return Math.abs(c.d - d) > total * 0.04; })) cuts.push({ d: d, name: String(q.name) });
        });
        if (cuts.length < 3) for (var k = 1; k < 5; k++) if (cuts.every(function (c) { return Math.abs(c.d - total * k / 5) > total * 0.04; })) cuts.push({ d: total * k / 5, name: "" });
        cuts.push({ d: total, name: flip ? startName : endName });
        cuts.sort(function (a, b) { return a.d - b.d; });
        function eleAt(d) {
            for (var i = 1; i < line.length; i++) if (line[i][0] >= d) {
                var a = line[i - 1], b = line[i], f = b[0] > a[0] ? (d - a[0]) / (b[0] - a[0]) : 0;
                return a[1] + (b[1] - a[1]) * f;
            }
            return line[line.length - 1][1];
        }
        var up = 0;
        for (var j = 1; j < line.length; j++) if (line[j][1] > line[j - 1][1]) up += line[j][1] - line[j - 1][1];
        var segs = [];
        for (var c = 1; c < cuts.length; c++) {
            var d0 = cuts[c - 1].d, d1 = cuts[c].d, e0 = eleAt(d0), e1 = eleAt(d1), pct = d1 > d0 ? Math.round(Math.abs(e1 - e0) / (d1 - d0) * 1000) / 10 : 0;
            segs.push({ d0: d0, d1: d1, e0: e0, e1: e1, pct: pct, lv: stepOf(pct, SLOPE_STEPS) });
        }
        return { total: total, up: Math.round(up), flip: flip, cuts: cuts, segs: segs, line: line };
    }

    /**
     * 순수 함수 - 현위치(따라가기 - 2026-10-16 홍TV님): 코스 처음부터 걸은 거리 d(m) → 안내판 위 자리와 다음 지점.
     * 안내판이 뒤집혀 있으면(내려가는 코스) 걷는 쪽이 왼쪽. → {d(안내판 거리), e(고도), pct(지금 구간 경사), next:{name, m(남은 거리)} 또는 null}
     */
    function boardHere(b, d) {
        if (!b) return null;
        var hd = Math.max(0, Math.min(b.total, b.flip ? b.total - d : d)), e = b.line[0][1];
        for (var i = 1; i < b.line.length; i++) if (b.line[i][0] >= hd) {
            var a = b.line[i - 1], c = b.line[i], f = c[0] > a[0] ? (hd - a[0]) / (c[0] - a[0]) : 0;
            e = a[1] + (c[1] - a[1]) * f;
            break;
        }
        var seg = b.segs.filter(function (s) { return hd >= s.d0 && hd <= s.d1; })[0] || b.segs[b.segs.length - 1];
        var named = b.cuts.filter(function (c) { return c.name && (b.flip ? c.d < hd - 10 : c.d > hd + 10); });
        var nx = b.flip ? named[named.length - 1] : named[0];
        return { d: hd, e: e, pct: seg.pct, lv: seg.lv, next: nx ? { name: nx.name, m: Math.round(Math.abs(nx.d - hd)) } : null };
    }

    /** 안내판 세로 과장 - 가로 1m 에 세로 3m(실제 비율이면 산이 납작해 보임). 모든 코스 같게. */
    var BOARD_EXAG = 3, BOARD_MAX_H = 320;   // 260 이면 1,300m 넘게 오르는 코스가 0.87 배로 눌렸음(PC)   // 그 비율로 이 높이(px)를 넘는 코스만 이 높이에 맞춤

    /** 안내판 고도 그래프 - box 에 그림. b = boardSegments(…), en - 영어 글, here - 걸은 거리(m, 따라가기 현위치 - 없으면 안 그림). */
    function boardProfile(box, b, en, here) {
        box.textContent = "";
        if (!b) { box.appendChild(el("p", "dim", en ? "No elevation data for this trail." : "고도 자료가 없는 코스입니다.")); return; }
        // 그림 폭 = 실제 칸 폭(글자가 줄지 않게 - 640 으로 그려 줄였더니 핸드폰에서 7px 로 작았음)
        var W = Math.max(300, Math.round((box.clientWidth || 360) - 4)), L = 8, R = 8, T = 62;
        var es = b.line.map(function (p) { return p[1]; }), lo = Math.min.apply(null, es), hi = Math.max.apply(null, es), pad = Math.max((hi - lo) * 0.08, 10);
        lo -= pad; hi += pad;
        function x(d) { return L + d / b.total * (W - L - R); }
        // 세로는 모든 코스 같은 비율(가로 1m 당 세로 BOARD_EXAG m) - 칸에 꽉 차게 늘리면 오르내림이 작은 곰배령이 가파르게, 1,300m 를 오르는
        // 남설악 → 대청봉이 완만하게 보였음(2026-10-16 홍TV님). 가파른 코스는 칸도 높게(BOARD_MAX_H 까지)
        var plotH = Math.min(BOARD_MAX_H, Math.max(24, (hi - lo) * (W - L - R) / b.total * BOARD_EXAG)), B = T + plotH, H = B + 44;   // 가파르면 칸도 높게
        function y(e) { return B - (e - lo) / (hi - lo) * plotH; }
        var svg = document.createElementNS(NS, "svg"), html = "";
        svg.setAttribute("viewBox", "0 0 " + W + " " + H);
        svg.setAttribute("class", "rf-board");
        svg.setAttribute("role", "img");
        b.segs.forEach(function (sg) {
            var pts = b.line.filter(function (p) { return p[0] >= sg.d0 && p[0] <= sg.d1; }).map(function (p) { return x(p[0]).toFixed(1) + "," + y(p[1]).toFixed(1); });
            pts.unshift(x(sg.d0).toFixed(1) + "," + y(sg.e0).toFixed(1));
            pts.push(x(sg.d1).toFixed(1) + "," + y(sg.e1).toFixed(1));
            var c = LEVELS[sg.lv].color;
            html += '<polygon points="' + x(sg.d0).toFixed(1) + "," + B + " " + pts.join(" ") + " " + x(sg.d1).toFixed(1) + "," + B + '" fill="' + c + '" fill-opacity="0.28"/>'
                + '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + c + '" stroke-width="4" stroke-linejoin="round"' + (sg.lv === 4 ? ' class="lv4"' : "") + "/>";
            var mx = x((sg.d0 + sg.d1) / 2);
            // % 글자 - 선 아래에 자리가 있으면 아래 바닥 쪽, 없으면(평평한 낮은 구간) 선 위에(2026-10-16 PC: 곰배령 11.8% 가 선에 겹쳤음)
            var yMid = y((sg.e0 + sg.e1) / 2), py = B - yMid > 22 ? B - 6 : yMid - 7;
            if (x(sg.d1) - x(sg.d0) > 38) html += '<text x="' + mx.toFixed(1) + '" y="' + py.toFixed(1) + '" class="pct">' + sg.pct + "%</text>";
        });
        var rowEnd = [-1e9, -1e9], lastKm = -1e9;   // 이름 두 줄 - 줄마다 마지막 이름의 오른쪽 끝(겹치면 다른 줄, 둘 다 겹치면 뺌)
        var label = function (n) { return en ? enName(n) : String(n); };   // 영어 화면은 지점 이름도 영어 · 로마자(2026-10-16 PC)
        var textW = function (t) { var w = 6; for (var q = 0; q < t.length; q++) w += t.charCodeAt(q) >= 0x1100 ? 14 : 7.5; return w; };
        var endName = b.cuts[b.cuts.length - 1].name, endLeft = x(b.total) - (endName ? textW(label(endName)) : 0);   // 끝(정상) 이름은 첫 줄 맨 오른쪽에 늘 둠
        b.cuts.forEach(function (c, i) {
            var cx = x(c.d), cy = y(i === 0 ? b.segs[0].e0 : b.segs[i - 1].e1);
            html += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4.5" class="pt"/>';
            if (c.name) {
                var nm = label(c.name), last = i === b.cuts.length - 1, tw = textW(nm), anchor = i === 0 ? "start" : last ? "end" : "middle";
                var left = anchor === "start" ? cx : anchor === "end" ? cx - tw : cx - tw / 2;
                var row = last ? 0 : left > rowEnd[0] && left + tw < endLeft ? 0 : left > rowEnd[1] ? 1 : -1;
                if (row >= 0) {
                    var ty = row ? 44 : 22;
                    html += '<line x1="' + cx.toFixed(1) + '" x2="' + cx.toFixed(1) + '" y1="' + (ty + 5) + '" y2="' + (cy - 6).toFixed(1) + '" class="lead"/>'
                        + '<text x="' + cx.toFixed(1) + '" y="' + ty + '" text-anchor="' + anchor + '" class="nm">' + String(nm).replace(/[&<>"]/g, function (ch) { return "&#" + ch.charCodeAt(0) + ";"; }) + "</text>";
                    rowEnd[row] = left + tw;
                }
            }
            if (cx - lastKm > 50 && (i === b.cuts.length - 1 || x(b.total) - cx > 64)) {
                html += '<text x="' + cx.toFixed(1) + '" y="' + (H - 18) + '" text-anchor="' + (i === 0 ? "start" : i === b.cuts.length - 1 ? "end" : "middle") + '" class="km">'
                    + (Math.round(c.d / 100) / 10) + "km</text>";
                lastKm = cx;
            }
        });
        html += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + B + '" y2="' + B + '" class="base"/>';
        var hp = here != null ? boardHere(b, here) : null;
        if (hp) {   // 🔴 현위치 - 안내판의 "현위치(You are here)" 처럼
            var hx = x(hp.d), hy = y(hp.e), ha = hx < 50 ? "start" : hx > W - 50 ? "end" : "middle";
            html += '<line x1="' + hx.toFixed(1) + '" x2="' + hx.toFixed(1) + '" y1="' + (hy + 8).toFixed(1) + '" y2="' + B + '" class="here"/>'
                + '<circle cx="' + hx.toFixed(1) + '" cy="' + hy.toFixed(1) + '" r="7" class="here"/>'
                + '<text x="' + hx.toFixed(1) + '" y="' + (hy - 13).toFixed(1) + '" text-anchor="' + ha + '" class="hereT">' + (en ? "You are here" : "현위치") + "</text>";
        }
        svg.innerHTML = html;
        box.appendChild(svg);
        var legend = el("div", "rf-legend");
        LEVELS.forEach(function (lv) { var i = el("i", null, en ? lv.en : lv.ko); i.style.setProperty("--c", lv.color); legend.appendChild(i); });
        box.appendChild(legend);
        if (hp && hp.next) box.appendChild(el("p", "hereNext", (en ? "Next: " + enName(hp.next.name) + " in " : "다음 " + hp.next.name + "까지 ")
            + (hp.next.m >= 1000 ? (Math.round(hp.next.m / 100) / 10) + "km" : hp.next.m + "m") + (en ? " · slope " : " · 지금 구간 경사 ") + hp.pct + "% (" + (en ? LEVELS[hp.lv].en : LEVELS[hp.lv].ko) + ")"));
        box.appendChild(el("p", "dim", en ? "Colors show the slope of each section (between named points); % is the average slope. Elevation from GPS/terrain data - for reference."
            : "색은 구간(이름 있는 지점 사이) 경사, % 는 그 구간 평균 경사입니다. 고도는 GPS · 지형 자료라 참고용입니다."));
    }

    /** 순수 함수 - 코스 이름에서 들머리 · 날머리("설악산 · 백담사 → 대청봉" → ["백담사", "대청봉"]). 못 나누면 null. */
    function nameEnds(name) {
        var tail = String(name || "").split(" · ").pop(), parts = tail.split(/\s*(?:→|->|~| - )\s*/).filter(Boolean);
        return parts.length >= 2 ? [parts[0], parts[parts.length - 1]] : null;
    }

    /** 산 페이지 코스마다 "📈 고도" - 누르면 그 코스 자료(api/course)를 받아 안내판 그래프를 펼침. rel - 앱 뿌리 상대 주소, en - 영어. */
    function boardButtons(rel, en) {
        Array.prototype.forEach.call(document.querySelectorAll(".cs li[data-id]"), function (li) {
            var go = li.querySelector(".go .mo") || li.querySelector(".go");   // 산 페이지는 "더 보기" 안(2026-11-21 줄 정리)
            if (!go) return;
            var btn = el("button", "boardBtn", en ? "📈 Elevation" : "📈 고도"), box = el("div", "board rfBoardBox"), loaded = false;
            btn.type = "button";
            box.hidden = true;
            btn.addEventListener("click", function () {
                box.hidden = !box.hidden;
                btn.classList.toggle("on", !box.hidden);
                if (box.hidden || loaded) return;
                loaded = true;
                box.textContent = en ? "Loading…" : "불러오는 중…";
                fetch(rel + "/api/course?id=" + encodeURIComponent(li.getAttribute("data-id"))).then(function (r) { return r.json(); }).then(function (j) {
                    var ends = nameEnds(li.getAttribute("data-name")) || [(j.ends && j.ends.start) || (en ? "Start" : "출발"), (j.ends && j.ends.end) || (en ? "End" : "도착")];
                    boardProfile(box, boardSegments(j.points, j.pois, ends[0], ends[1]), en);
                }).catch(function () { loaded = false; box.textContent = en ? "Could not load the trail." : "코스를 받지 못했습니다."; });
            });
            go.insertBefore(btn, go.firstChild);
            li.appendChild(box);
        });
    }

    // ------------------------------------------------------------------ 🕘 최근 본 산 · ⚖️ 코스 견주기(2026-10-16 홍TV님)

    /** 순수 함수 - 최근 본 목록에 넣기(같은 주소는 앞으로, 많으면 뒤를 버림). list - [{href, name, t}]. */
    function recentAdd(list, item, max) {
        var out = [item].concat((list || []).filter(function (x) { return x && x.href !== item.href; }));
        return out.slice(0, max || 8);
    }

    /** 최근 본 산 - 이 기기 localStorage(key). add 가 있으면 넣고 저장. → 목록. */
    function recentPages(key, add) {
        var list = [];
        try { list = JSON.parse(localStorage.getItem(key) || "[]") || []; } catch (e) { /* 빈 것 */ }
        if (add) {
            list = recentAdd(list, add, 8);
            try { localStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* 이번만 */ }
        }
        return list;
    }

    /**
     * 산 페이지면 최근 본 산에 넣고, 목록(/m/ · /en/m/ - #near 가 있는 화면)이면 "🕘 최근 본 산" 접는 칸을 그림.
     * T - {key, title, sub(n)}. 이름은 h1 의 첫 글(작은 글씨 · 난이도 표는 빼고).
     */
    function recentFold(T) {
        var near = document.getElementById("near"), h1 = document.querySelector("h1"), seg = location.pathname.split("/").pop();
        if (document.querySelector("#wx") && h1 && seg) {
            var nm = (h1.firstChild && h1.firstChild.nodeType === 3 ? h1.firstChild.nodeValue : h1.textContent).trim().replace(T.strip, "").trim();
            recentPages(T.key, { href: seg, name: nm, t: Date.now() });
            return;
        }
        if (!near) return;
        var list = recentPages(T.key);
        if (!list.length) return;
        var sec = el("section"), det = el("details", "fold kind"), sum = el("summary"), body = el("div", "fb"), ul = el("ul", "ms");
        sec.id = "recent";
        det.setAttribute("name", "kind");
        sum.appendChild(el("span", "ft", T.title));
        sum.appendChild(el("span", "fs", T.sub(list)));
        sum.appendChild(el("span", "fa", "▾"));
        list.forEach(function (x) {
            var li = el("li"), a = el("a", null, x.name);
            a.href = x.href;
            li.appendChild(a);
            ul.appendChild(li);
        });
        body.appendChild(ul);
        det.appendChild(sum);
        det.appendChild(body);
        sec.appendChild(det);
        near.parentNode.insertBefore(sec, near.nextSibling);
    }

    /** 순수 함수 - 견주기 표의 줄들. a · b = {name, dist, asc}. → [[항목, a 값, b 값], …] (en - 영어). */
    function compareRows(a, b, en) {
        var row = function (o) {
            var lv = difficulty(o.dist, o.asc, o.steep), ms = standardMs("hike", o.dist, o.asc || 0, o.desc || 0);
            return [(o.dist / 1000).toFixed(2) + " km", o.asc != null ? Math.round(o.asc).toLocaleString("en-US") + " m" : "-",
                    en ? (function (m) { return (m >= 60 ? Math.floor(m / 60) + " h " : "") + m % 60 + " min"; })(Math.round(ms / 60000)) : hm(ms), lv == null ? "-" : en ? LEVELS[lv].en : LEVELS[lv].ko,
                    // 각도 · 경사 · 가파른 1km - 가파른 산 순위 · 산 페이지 코스 줄과 같은 기준(SteepRank.slopeText, 2026-10-18 홍TV님 "통일"): 1km 이상 · 오르막 있는 코스만
                    o.dist >= 1000 && o.asc > 0 ? (Math.atan(o.asc / o.dist) * 180 / Math.PI).toFixed(1) + "°" : "-",
                    o.dist >= 1000 && o.asc > 0 ? (o.asc / o.dist * 100).toFixed(1) + "%" : "-",
                    o.steep != null ? (+o.steep).toFixed(1) + "%" : "-"];
        };
        var ra = row(a), rb = row(b), names = en ? ["Distance", "Ascent", "Time (one way)", "Difficulty", "Angle", "Grade", "Steepest 1 km"] : ["거리", "오르막", "예상 시간(편도)", "난이도", "각도", "경사", "가파른 1km"];
        return names.map(function (n, i) { return [n, ra[i], rb[i]]; });
    }

    /** 산 페이지 코스마다 "⚖️" - 두 개를 고르면 목록 위에 표 + 안내판 그래프 둘. rel - 앱 뿌리, en - 영어. */
    function compareButtons(rel, en) {
        var list = document.querySelector(".cs");
        if (!list || list.querySelectorAll("li[data-id]").length < 2) return;
        var picked = [], panel = el("div", "cmp");
        panel.hidden = true;
        list.parentNode.insertBefore(panel, list);
        function info(li) {
            var asc = li.getAttribute("data-asc"), st = li.getAttribute("data-steep");
            return { id: li.getAttribute("data-id"), name: li.getAttribute("data-name"), dist: +li.getAttribute("data-dist"), asc: asc != null ? +asc : null,
                     desc: +li.getAttribute("data-desc") || 0, steep: st != null ? +st : null, li: li };
        }
        function draw() {
            Array.prototype.forEach.call(list.querySelectorAll(".cmpBtn"), function (b) { var on = picked.indexOf(b._li) >= 0; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
            panel.textContent = "";
            if (picked.length < 2) {
                panel.hidden = picked.length === 0;
                if (picked.length === 1) panel.appendChild(el("p", "dim", en ? "⚖️ Pick one more trail to compare." : "⚖️ 견줄 코스를 하나 더 고르세요."));
                return;
            }
            panel.hidden = false;
            var a = info(picked[0]), b = info(picked[1]), nm = function (x) { return en ? enName(x.name) : x.name; };
            var head = el("div", "cmpHead", en ? "⚖️ Compare trails" : "⚖️ 코스 견주기"), close = el("button", "cmpClose", "✕");
            close.type = "button";
            close.setAttribute("aria-label", en ? "Close" : "닫기");
            close.addEventListener("click", function () { picked = []; draw(); });
            head.appendChild(close);
            panel.appendChild(head);
            var t = el("table", "cmpT"), tr = el("tr");
            tr.appendChild(el("th"));
            tr.appendChild(el("th", "a", "A " + nm(a)));
            tr.appendChild(el("th", "b", "B " + nm(b)));
            t.appendChild(tr);
            compareRows(a, b, en).forEach(function (r) {
                var row = el("tr");
                row.appendChild(el("th", null, r[0]));
                row.appendChild(el("td", null, r[1]));
                row.appendChild(el("td", null, r[2]));
                t.appendChild(row);
            });
            panel.appendChild(t);
            [a, b].forEach(function (x, i) {
                var cap = el("div", "cmpCap", (i ? "B " : "A ") + nm(x)), box = el("div", "rfBoardBox");
                box.textContent = en ? "Loading…" : "불러오는 중…";
                panel.appendChild(cap);
                panel.appendChild(box);
                fetch(rel + "/api/course?id=" + encodeURIComponent(x.id)).then(function (r) { return r.json(); }).then(function (j) {
                    var ends = nameEnds(x.name) || [(j.ends && j.ends.start) || (en ? "Start" : "출발"), (j.ends && j.ends.end) || (en ? "End" : "도착")];
                    boardProfile(box, boardSegments(j.points, j.pois, ends[0], ends[1]), en);
                }).catch(function () { box.textContent = en ? "Could not load the trail." : "코스를 받지 못했습니다."; });
            });
            panel.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        Array.prototype.forEach.call(list.querySelectorAll("li[data-id]"), function (li) {
            var go = li.querySelector(".go .mo") || li.querySelector(".go");   // 산 페이지는 "더 보기" 안(2026-11-21 줄 정리)
            if (!go) return;
            var b = el("button", "cmpBtn", en ? "⚖️ Compare" : "⚖️ 견주기");
            b.type = "button";
            b._li = li;
            b.addEventListener("click", function () {
                var i = picked.indexOf(li);
                if (i >= 0) picked.splice(i, 1);
                else { picked.push(li); if (picked.length > 2) picked.shift(); }   // 셋째를 고르면 가장 먼저 고른 것이 빠짐
                draw();
            });
            go.appendChild(b);
        });
    }

    /**
     * 산 페이지 오프라인 저장(2026-10-15 홍TV님 - 산에서는 신호가 약함). 페이지 · css · js · 날씨 응답 · 코스 자료(따라가기가 쓰는 api/course)를
     * 서비스 워커의 지우지 않는 캐시(rf-offline-v1 - sw.js OFFLINE)에 담습니다. 서비스 워커가 없으면 등록부터(../sw.js - 앱 뿌리 범위).
     * urls - 담을 주소(상대 주소 가능). → Promise(담은 수). 캐시를 못 쓰는 브라우저면 거부.
     */
    function saveOffline(urls, swUrl) {
        if (!window.caches || !navigator.serviceWorker || !window.isSecureContext) return Promise.reject(new Error("no-cache"));
        var reg = navigator.serviceWorker.controller ? Promise.resolve() : navigator.serviceWorker.register(swUrl).then(function () { return null; }, function () { return null; });
        return reg.then(function () { return caches.open("rf-offline-v1"); }).then(function (c) {
            return Promise.all(urls.map(function (u) {
                var abs = new URL(u, location.href).href.split("#")[0];
                return fetch(abs, { cache: "no-cache" }).then(function (r) { return r.ok ? c.put(abs, r).then(function () { return 1; }) : 0; }, function () { return 0; });
            }));
        }).then(function (n) { return n.reduce(function (a, b) { return a + b; }, 0); });
    }

    /**
     * 산 페이지의 "📥 신호 없을 때 보기" 칸(한국어 · 영어 산 페이지). T - 글(title · btn · again · saving · fail · tip · done(시각)),
     * rel - 앱 뿌리 상대 주소(".." · "../.."), script - 이 페이지 스크립트 이름(mountain.js · mountain-en.js). 코스 목록 · 날씨 칸이 없으면 안 그림.
     */
    function offlineBox(T, rel, script) {
        var anchor = document.getElementById("wx");
        if (!anchor || !window.caches) return;
        var sec = document.createElement("section"), h = document.createElement("h2"), b = document.createElement("button"), p = document.createElement("p"), key = location.pathname;
        var when = function (t) { var d = new Date(t); return (d.getMonth() + 1) + "/" + d.getDate() + " " + d.getHours() + ":" + String(d.getMinutes()).padStart(2, "0"); };
        var saved = savedPages()[key];
        sec.className = "offline";
        h.textContent = T.title;
        b.type = "button";
        b.textContent = saved ? T.again : T.btn;
        p.className = "dim";
        p.textContent = saved ? T.done(when(saved)) : T.tip;
        b.addEventListener("click", function () {
            var q = "?lat=" + (+anchor.getAttribute("data-lat")).toFixed(4) + "&lon=" + (+anchor.getAttribute("data-lon")).toFixed(4);
            var urls = [location.href, rel + "/css/course-kit.css", rel + "/css/mountain.css", rel + "/js/kit-m.js", rel + "/js/" + script, rel + "/js/mountain-both.js", rel + "/img/logo-dark.svg",
                rel + "/api/wx" + q, rel + "/api/partners", rel + "/hike.html" + (script === "mountain-en.js" ? "?lang=en" : "")];
            Array.prototype.forEach.call(document.querySelectorAll(".cs li[data-id]"), function (li) { urls.push(rel + "/api/course?id=" + encodeURIComponent(li.getAttribute("data-id"))); });
            b.disabled = true;
            p.textContent = T.saving;
            saveOffline(urls, rel + "/sw.js").then(function (n) {
                if (!n) throw new Error("none");
                savedPages(key);
                b.textContent = T.again;
                p.textContent = T.done(when(Date.now()));
            }).catch(function () { p.textContent = T.fail; }).then(function () { b.disabled = false; });
        });
        sec.appendChild(h);
        sec.appendChild(b);
        sec.appendChild(p);
        var before = document.querySelector(".faq");
        if (before) before.parentNode.insertBefore(sec, before);
        else anchor.parentNode.appendChild(sec);
    }

    /** 오프라인 저장한 산 페이지 {주소: 저장 시각} - 이 기기 localStorage "rf-offline-m". */
    function savedPages(set) {
        var all = {};
        try { all = JSON.parse(localStorage.getItem("rf-offline-m") || "{}") || {}; } catch (e) { /* 빈 것 */ }
        if (set) { all[set] = Date.now(); try { localStorage.setItem("rf-offline-m", JSON.stringify(all)); } catch (e) { /* 이번만 */ } }
        return all;
    }

    /**
     * 순수 함수 - 100대 명산 배지(2026-10-15 홍TV님): 10 · 30 · 50 · 70곳과 완등(정상 자료가 있는 산 모두).
     * peaks - mountains100.json 의 peaks, peakStamps - rf-peaks {peakKey: {t}}. → [{n, label, t(그 수에 닿은 날, 아직이면 null)}]
     */
    function peakMilestones(peaks, peakStamps) {
        var ts = (peaks || []).map(function (p) { var s = peakStamps && peakStamps[peakKey(p)]; return s && s.t ? +s.t : null; })
            .filter(function (t) { return t != null; }).sort(function (a, b) { return a - b; });
        var all = (peaks || []).length, steps = [10, 30, 50, 70].filter(function (n) { return n < all; });
        return steps.map(function (n) { return { n: n, label: n + "곳", t: ts.length >= n ? ts[n - 1] : null }; })
            .concat(all ? [{ n: all, label: "완등", t: ts.length >= all ? ts[all - 1] : null }] : []);
    }

    /** 순수 함수 - 기상청 중기예보 날씨 말 → 영어(영어 산 페이지). "구름많고 비" → "⛅ Mostly cloudy, rain". 모르는 말은 그대로. */
    function wfEn(w) {
        if (!w) return "";
        var sky = { "맑음": "☀️ Clear", "구름많음": "⛅ Mostly cloudy", "흐림": "☁️ Overcast" }, m = /^(구름많고|흐리고) ?(.+)$/.exec(w);
        if (sky[w]) return sky[w];
        if (!m) return w;
        var rain = { "비": "rain", "눈": "snow", "비/눈": "rain/snow", "눈/비": "snow/rain", "소나기": "showers" }[m[2]];
        return rain ? (m[1] === "흐리고" ? "☁️ Overcast, " : "⛅ Mostly cloudy, ") + rain : w;
    }

    /** 순수 함수 - 이번 주말 날씨(api/weekend)의 중기예보 권역 이름 → 영어(영어 코스 모음 /en/m/ - 2026-10-17). 모르는 이름은 로마자. */
    var REGION_EN = { "서울 · 인천 · 경기": "Seoul · Incheon · Gyeonggi", "강원 영서": "Gangwon (inland)", "강원 영동": "Gangwon (east coast)",
        "대전 · 세종 · 충남": "Daejeon · Sejong · Chungnam", "충북": "Chungbuk", "광주 · 전남": "Gwangju · Jeonnam", "전북": "Jeonbuk",
        "대구 · 경북": "Daegu · Gyeongbuk", "부산 · 울산 · 경남": "Busan · Ulsan · Gyeongnam", "제주": "Jeju" };
    function regionEn(name) { return REGION_EN[name] || roman(name); }

    /** 순수 함수 - 이번 주말 날씨 말(단기 "맑음" · "비", 중기 "구름많고 비", 오전 → 오후 "맑음 → 흐림") → 영어. */
    function weekendWordEn(word) {
        var one = { "맑음": "☀️ Clear", "구름많음": "⛅ Mostly cloudy", "흐림": "☁️ Overcast", "비": "🌧 Rain", "눈": "❄️ Snow" };
        return String(word || "").split(" → ").map(function (w) { return one[w] || wfEn(w); }).join(" → ");
    }

    /** 쿠팡 파트너스 링크를 보일 때 함께 붙이는 문구(공정거래위원회 추천 · 보증 심사지침 - 경제적 이해관계 표시). */
    var COUPANG_NOTE = "이 안내는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";

    /** 순수 함수 - api/air 응답 → "미세먼지 보통(42) · 초미세먼지 좋음(14) - 가야면 측정소 14시". 못 받았으면 "". 2026-10-15 */
    function airText(a) {
        if (!a || a.unavailable || (a.pm10 == null && a.pm25 == null)) return "";
        var parts = [];
        if (a.pm10 != null) parts.push("미세먼지 " + a.pm10Word + "(" + a.pm10 + ")");
        if (a.pm25 != null) parts.push("초미세먼지 " + a.pm25Word + "(" + a.pm25 + ")");
        var hh = /\d{4}-\d\d-\d\d (\d\d):/.exec(a.time || "");
        return parts.join(" · ") + " - " + a.station + " 측정소" + (hh ? " " + (+hh[1]) + "시" : "") + (a.dist_km != null ? "(" + a.dist_km + "km)" : "");
    }

    // ------------------------------------------------------------------ 찜 · 통계 · 백업(2026-10-15 홍TV님)

    /** 찜한 코스 - 이 기기 localStorage "rf-fav" [{id, name, kind, dist, asc, t}], 새로 찜한 것이 앞. */
    var FAV_KEY = "rf-fav", FAV_MAX = 50;
    function favList() {
        try { var l = JSON.parse(localStorage.getItem(FAV_KEY) || "[]"); return Array.isArray(l) ? l : []; } catch (e) { return []; }
    }
    /** 순수 함수 - 찜했는가. */
    function isFav(list, id) { return (list || []).some(function (f) { return f && f.id === id; }); }
    /** 순수 함수 - 찜했으면 빼고, 아니면 맨 앞에 넣음(FAV_MAX 개까지). */
    function favToggle(list, item) {
        list = (list || []).filter(function (f) { return f && f.id; });
        if (isFav(list, item.id)) return list.filter(function (f) { return f.id !== item.id; });
        return [item].concat(list).slice(0, FAV_MAX);
    }
    /**
     * ☆ 찜 단추 - getItem() 이 {id, name, kind, dist, asc} 를 돌려주면(없으면 null - 단추가 안 보임) 누를 때마다 넣고 뺍니다.
     * 돌려준 단추의 refresh() 로 코스가 바뀐 뒤 모양을 다시 맞춥니다.
     */
    function favButton(getItem) {
        var b = document.createElement("button");
        b.type = "button";
        b.className = "rfFavBtn";
        function paint() {
            var it = getItem(), on = !!it && isFav(favList(), it.id);
            b.hidden = !it;
            b.textContent = on ? "★" : "☆";
            b.classList.toggle("on", on);
            b.title = on ? tr("찜 풀기", "Remove from favorites") : tr("찜하기 - 따라가기 첫 화면 '☆ 찜' 에 모아 둡니다(이 기기에만)", "Add to favorites - listed on the first screen (this phone only)");
            b.setAttribute("aria-label", on ? tr("찜 풀기", "Remove from favorites") : tr("찜하기", "Add to favorites"));
            b.setAttribute("aria-pressed", on ? "true" : "false");
        }
        b.addEventListener("click", function (e) {
            e.preventDefault();
            e.stopPropagation();
            var it = getItem();
            if (!it) return;
            it.t = Date.now();
            try { localStorage.setItem(FAV_KEY, JSON.stringify(favToggle(favList(), it))); } catch (err) { /* 저장 공간 */ }
            paint();
        });
        b.refresh = paint;
        paint();
        return b;
    }

    /**
     * 순수 함수 - 내 기록 통계. year 가 있으면 그 해(한국 시각)만. 코스 수는 같은 코스를 한 번으로.
     * → {n, walked(m), up(m), ms, courses}
     */
    function recordStats(list, year) {
        var out = { n: 0, walked: 0, up: 0, ms: 0, courses: 0 }, seen = {};
        (list || []).forEach(function (r) {
            if (!r || !r.start) return;
            if (year != null && new Date(r.start + 9 * 3600000).getUTCFullYear() !== year) return;
            out.n++;
            out.walked += recDist(r);
            out.up += +r.up || 0;
            if (r.end > r.start) out.ms += r.end - r.start;
            var k = r.courseId || r.name;
            if (k && !seen[k]) { seen[k] = 1; out.courses++; }
        });
        return out;
    }

    /** 백업에 함께 담는 이 기기 저장값(도장 · 완주 · 정상 · 찜 · 몸무게). 기록 · 사진은 IndexedDB 라 따로. */
    var BACKUP_KEYS = ["rf-stamps", "rf-done", "rf-peaks", "rf-fav", "rf-body", "rf-log", "rf-npstamps"];   // rf-npstamps: 국립공원 스탬프투어 인증지 다녀감(2026-10-28)   // rf-log: 결산용 산행 요약(2026-10-15)

    /** 순수 함수 - 백업 파일 내용인지. 맞으면 "", 아니면 까닭. */
    function backupCheck(o) {
        if (!o || typeof o !== "object" || o.app !== "routefly") return "routefly 백업 파일이 아닙니다.";
        if (o.v !== 1) return "이 앱보다 새 백업 파일입니다. 앱을 새로 고친 뒤 다시 여세요.";
        if (!Array.isArray(o.records)) return "백업 파일이 깨졌습니다.";
        return "";
    }

    /** 순수 함수 - 기록 합치기: 같은 시작 시각 · 코스는 하나로(지금 것을 남김), 최근 것부터 max 개. */
    function mergeRecords(cur, add, max) {
        var seen = {}, out = [];
        (cur || []).concat(add || []).forEach(function (r) {
            if (!r || typeof r.start !== "number" || !Array.isArray(r.track)) return;
            var k = recKey(r);
            if (seen[k]) return;
            seen[k] = 1;
            out.push(r);
        });
        out.sort(function (a, b) { return b.start - a.start; });
        return out.slice(0, max);
    }

    /** 순수 함수 - mergeRecords(cur, add, max) 뒤에 빠지는 지금 기록(cur)의 수(점검 19차 H3 - 백업 합치기 창이 "지우지 않습니다" 라고만 했음). */
    function mergeLost(cur, add, max) {
        var kept = {};
        mergeRecords(cur, add, max).forEach(function (r) { kept[recKey(r)] = 1; });
        return (cur || []).filter(function (r) { return r && typeof r.start === "number" && Array.isArray(r.track) && !kept[recKey(r)]; }).length;
    }

    /** 순수 함수 - 도장 · 완주 같은 {열쇠: 값} 합치기(지금 있는 것은 그대로, 없는 열쇠만 더함). 찜 · 몸무게 같은 배열 · 값은 지금 것이 없을 때만. */
    function mergeStore(cur, add) {
        if (add == null) return cur;
        if (cur == null) return add;
        if (Array.isArray(cur) && Array.isArray(add)) {
            var ids = {};
            cur.forEach(function (f) { if (f && f.id) ids[f.id] = 1; });
            return cur.concat(add.filter(function (f) { return f && f.id && !ids[f.id]; }));
        }
        if (typeof cur === "object" && typeof add === "object" && !Array.isArray(cur) && !Array.isArray(add) && !("kg" in cur)) {
            var m = {};
            Object.keys(add).forEach(function (k) { m[k] = add[k]; });
            Object.keys(cur).forEach(function (k) { m[k] = cur[k]; });
            return m;
        }
        return cur;
    }

    /**
     * 순수 함수 - 트립닷컴 제휴 링크(설정 partner.trip.url)를 들머리 근처 숙소 검색으로(2026-10-28 홍TV님 "들머리 근처 숙소가 나와야").
     * PC 가 kr.trip.com 에서 확인한 꼴: /hotels/list?cityId=0&searchType=LM&searchWord=이름&searchValue=13|0*13*위도|경도|이름|0|1
     * (cityId 가 없으면 0개, lat · lon 쿼리는 무시됨). 제휴 꼬리(Allianceid · SID · trip_sub1 · curr · locale 등)는 그대로 붙임.
     * listFilters=17~5*17*5(직선거리 가까운 순 - 붙이면 둘레 숙소만 남음, 2026-10-28 PC)는 뺌(2026-11-04 홍TV님: 월출산 홍계골처럼 공원 안쪽 끝은
     * 둘레에 숙소가 없어 빈 결과 - 빼니 "월출산" 근처 숙소가 나옴).
     * trip.com 주소가 아니면 null. name 은 숙소 카드의 "{이름}에서 직선 거리" 에 나옴.
     */
    /**
     * 산악회 방 알림(2026-10-28 홍TV님 - 인솔자도 혼자 산행하느라 화면을 못 봄). 순수 함수: 방 화면(view) s · 이미 울린 것 fired({키: true}) →
     * {msgs: 새로 울릴 글, fired: 새 fired}. 풀린 것(SOS 해제 · 소식 옴)은 지워 다시 울릴 수 있게.
     * 인솔자(사무실 자리 빼고): 🆘 SOS · 📵 앱 회원 소식 없음 10분 → 30분(전화) → 🚨 60분(마지막 위치)(산행 시작 10분 뒤부터, 폰 없는 명단 빼고) · ⏰ 하산 마감 60 · 30분 전 미하산 인원.
     * 회원: ⏰ 하산 마감 60 · 30분 전(하산 탑승 · 안 탐이면 없음).
     */
    function partyAlerts(s, fired) {
        var out = [], now = s && s.now || 0, f = {}, old = fired || {};
        if (!s || !s.role) return { msgs: out, fired: old };
        function hm(ms) { var d = new Date(ms + 9 * 3600000); return ("0" + d.getUTCHours()).slice(-2) + ":" + ("0" + d.getUTCMinutes()).slice(-2); }
        function hit(k, msg) { f[k] = true; if (!old[k]) out.push(msg); }
        var en = LANG === "en";
        if (s.role === "lead" && !s.officeMe) {
            var groups = {};   // 하산 마감마다(하산 탑승지 시각 · 없으면 방 하산 마감) 아직 안 탄 사람 수
            (s.members || []).forEach(function (m) {
                // SOS 는 취소 · 하산 탑승 회원 것도 울림(2026-11-03 홍TV님 - 서버는 받는데 인솔자 알림이 없었음). 명단에 없는 SOS 는 따로 표시.
                // 보조 인솔자(role lead)의 SOS 도 - 2026-11-22 산악회 점검: 회원만 보는 줄 앞에 있어 보조 인솔자 SOS 는 폰 알림 · 진동 · 음성이 없었음(방 화면 sosAlert 만). 내 SOS 는 빼고
                if (m.sos && m.id !== s.me) hit("sos" + m.id, (en ? "🆘 SOS - " + m.nick : "🆘 SOS - " + m.nick + " 님") + (m.role !== "hiker" ? (en ? " (leader)" : " (인솔자)") : m.cancelled ? (en ? " (not on bus)" : " (안 탐)") : m.sosOdd ? (en ? " (not on the roster)" : " (명단에 없는 참가자)") : ""));
                if (m.role !== "hiker") return;
                if (m.cancelled || m.aboard) return;
                var at = m.pickup && s.pickupAt && s.pickupAt[m.pickup] || s.endAt;
                if (at) { var gk = m.pickup && s.pickupAt && s.pickupAt[m.pickup] ? m.pickup : ""; groups[gk] = groups[gk] || { at: at, n: 0 }; groups[gk].n++; }
                // 🐢 하산이 늦을 회원(2026-11-11) - 코스 도착 예상(+버스까지)이 그 회원 하산 탑승 시각보다 늦음. 30분 더 늦어질 때마다 다시
                // 한 번 울린 단계는 탈 때까지 기억(2026-11-12 점검: 예상이 기준 근처에서 오르내리면 5 → 0 → 7 처럼 다시 울렸음) - 더 늦어질 때만 다시
                Object.keys(old).forEach(function (k) { if (k.indexOf("late" + m.id + "_") === 0) f[k] = true; });
                var lb = m.late > 0 ? Math.floor(m.late / 30) : -1;
                for (var lk = 0; lk < lb; lk++) f["late" + m.id + "_" + lk] = true;
                if (m.late > 0 && s.departed) hit("late" + m.id + "_" + lb, en ? "🐢 " + m.nick + " may be about " + m.late + " min late for the bus (ETA " + hm(m.arr) + ")"
                    : "🐢 " + m.nick + " 님 하산 탑승보다 약 " + m.late + "분 늦을 예상(도착 예상 " + hm(m.arr) + ")");
                if (m.app && !m.listed && s.departedAt && !m.sos) {
                    var a = m.seen != null ? m.seen : m.ago, eff = Math.min(a == null ? Infinity : a, (now - s.departedAt) / 1000);
                    // 단계 경보(2026-11-11 홍TV님 - 무박 새벽 산행): 10분 📵 → 30분 📵 전화 → 60분 🚨 마지막 위치. 늦게 처음 보면 가장 높은 단계 하나만
                    if (eff > 600) {
                        var qs = eff > 3600 ? 60 : eff > 1800 ? 30 : 10, bt = m.batt != null ? (en ? " (last battery " + m.batt + "%)" : "(마지막 배터리 " + m.batt + "%)") : "";
                        [10, 30].forEach(function (w) { if (w < qs) f[w === 10 ? "quiet" + m.id : "quiet" + w + "_" + m.id] = true; });   // 낮은 단계는 울린 셈
                        if (qs === 10) hit("quiet" + m.id, en ? "📵 No update from " + m.nick + " for over 10 min" : "📵 " + m.nick + " 님 10분 넘게 소식 없음");
                        else if (qs === 30) hit("quiet30_" + m.id, en ? "📵 No update from " + m.nick + " for over 30 min - please call" + bt : "📵 " + m.nick + " 님 30분 넘게 소식 없음 - 전화해 보세요" + bt);
                        else hit("quiet60_" + m.id, en ? "🚨 No update from " + m.nick + " for over 1 hour - check the last position (tap the row for the trail)" + bt
                            : "🚨 " + m.nick + " 님 1시간 넘게 소식 없음 - 마지막 위치를 확인하세요(회원 줄을 누르면 지나온 길)" + bt);
                    }
                }
            });
            Object.keys(groups).forEach(function (gk) {   // 하산 탑승지마다(2026-10-28 홍TV님 일정표 - 설악동 17:00 · 남교리 17:35)
                var g = groups[gk], left = Math.ceil((g.at - now) / 60000);   // 실제 남은 분
                [60, 30].forEach(function (w) {
                    if (s.departed && now >= g.at - w * 60000 && now < g.at && !(w === 60 && left <= 30))   // 30분 안에 처음 보면 30분 것 하나만
                        hit("end" + w + gk, en ? "⏰ " + (gk ? gk + " pickup " : "Back-down deadline ") + hm(g.at) + " (" + left + " min left) - " + g.n + " not back yet"
                            : "⏰ " + (gk ? gk + " 하산 탑승 " : "하산 마감 ") + hm(g.at) + " (" + left + "분 남음) - 아직 " + g.n + "명 하산 전");
                });
            });
        } else if (s.role === "hiker") {
            // 하차 안내(인솔자 "⬇ 한계령 도착") - 버스 안 회원
            if (s.arrive && !s.aboard && !s.cancelled) hit("arr" + s.arrive.at, en ? "⬇ We're at " + s.arrive.drop + ". If you get off here, tap \"I'm getting off here\"." : "⬇ 지금 " + s.arrive.drop + "입니다. 여기서 내리시면 \"여기서 내려요\"를 눌러 주세요.");
            var mine = s.myEndAt || s.endAt, pk = s.pickup && s.pickupAt && s.pickupAt[s.pickup] ? s.pickup : "";   // 내 하산 탑승지 시각(없으면 방 하산 마감)
            // 🐢 지금 속도로는 하산 탑승에 늦음(2026-11-11) - 내 줄(members 의 나)의 late. 30분 더 늦어질 때마다 다시
            var me = (s.members || []).filter(function (x) { return x.id === s.me; })[0];
            if (!s.aboard && !s.cancelled) Object.keys(old).forEach(function (k) { if (/^mylate\d+$/.test(k)) f[k] = true; });   // 울린 단계는 탈 때까지 기억(위 인솔자 것과 같게)
            var mb = me && me.late > 0 ? Math.floor(me.late / 30) : -1;
            for (var mk = 0; mk < mb; mk++) f["mylate" + mk] = true;
            if (me && me.late > 0 && s.departed && !s.aboard && !s.cancelled)
                hit("mylate" + mb, en ? "🐢 At this pace you may be about " + me.late + " min late for the bus (ETA " + hm(me.arr) + "). Hurry or tell the leader."
                    : "🐢 지금 속도로는 하산 탑승에 약 " + me.late + "분 늦습니다(도착 예상 " + hm(me.arr) + "). 서두르거나 인솔자에게 알려 주세요.");
            if (s.departed && mine && !s.aboard && !s.cancelled) {
                var mleft = Math.ceil((mine - now) / 60000);
                [60, 30].forEach(function (w) {
                    if (now >= mine - w * 60000 && now < mine && !(w === 60 && mleft <= 30))
                        hit("mine" + w + "_" + mine, en ? "⏰ " + (pk ? pk + " pickup " : "Back-down deadline ") + hm(mine) + " - " + mleft + " min left. Please head back to the bus."
                            : "⏰ " + (pk ? pk + " 하산 탑승 " : "하산 마감 ") + hm(mine) + " - " + mleft + "분 남았습니다. " + (pk ? "하산 탑승지(" + pk + ")로 내려와 주세요." : "버스로 내려와 주세요."));
                });
            }
        }
        return { msgs: out, fired: f };
    }

    /**
     * 순수 함수 - 예약 명단 읽기(2026-10-28 홍TV님 "예약 명단을 TXT나 엑셀 등 문서로 업로드 돼?"). 붙여 넣은 글 · TXT · CSV(엑셀) 모두.
     * 표(탭 · 쉼표 칸)면 머리 줄(이름 · 좌석 · 호차)로, 없으면 칸 모양으로 이름 · 좌석 칸을 찾고 나머지 칸(전화번호 · 탑승지 · 금액 등)은 버림.
     * 전화번호는 서버로 보내지 않음. → {people: [{name, bus, seat}], phones: 버린 전화번호 수, dropped: [버린 칸 이름]}
     * 화면은 people 을 /roster rows 로 그대로 보냄(이름 · 호차 · 좌석 따로).
     */
    var PHONE_RE = /^(\+?82[-\s]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}$|^0\d{1,2}[-\s.]\d{3,4}[-\s.]\d{4}$/;
    var SEAT_RE = /^(?:(\d{1,2})\s*[-호차]+\s*)?(\d{1,3})\s*번?$/;
    /** 머리 줄 낱말(2026-10-28 버그 점검: "이름 좌석" · "고객명" · "예약자 이름" 이 회원으로 들어갔음) - 칸 이름은 낱말이 들어 있으면. */
    var HEAD_WORD = /^(이름|성명|성함|회원명?|예약자(명)?|참가자(명)?|고객명?|좌석(번호)?|자리(번호)?|호차|버스|차량|연락처|전화(번호)?|휴대폰|핸드폰|탑승지|순번|번호|no\.?|name|seat|bus|phone|tel)$/i;
    function rosterName(t) {
        var n = String(t == null ? "" : t).replace(/[\s"'`]/g, "").slice(0, 12);
        return n && !/^\d+$/.test(n) && !PHONE_RE.test(String(t).trim()) && /[가-힣A-Za-z]/.test(n) ? n : "";
    }
    function csvCells(line, sep) {
        if (sep === "\t") return line.split("\t");
        var out = [], cur = "", q = false;
        for (var i = 0; i < line.length; i++) {
            var c = line.charAt(i);
            if (q) { if (c === "\"" && line.charAt(i + 1) === "\"") { cur += "\""; i++; } else if (c === "\"") q = false; else cur += c; }
            else if (c === "\"") q = true;
            else if (c === sep) { out.push(cur); cur = ""; }
            else cur += c;
        }
        out.push(cur);
        return out;
    }
    function rosterRead(text) {
        text = String(text || "").replace(/^﻿/, "").replace(/\r\n?/g, "\n");
        var lines = text.split("\n").filter(function (l) { return l.trim(); });
        var sep = lines.some(function (l) { return l.indexOf("\t") >= 0; }) ? "\t"
            : lines.length >= 2 && lines.filter(function (l) { return l.indexOf(",") >= 0; }).length >= lines.length * 0.8 && lines.every(function (l) { return !/[가-힣]+\s*\d{1,3}\s*,\s*[가-힣]+\s*\d{1,3}/.test(l); }) ? "," : null;
        var people = [], phones = 0, dropped = [];
        if (!sep) {   // 자유 글 "일식이 5 이식이 6 삼식이 · 홍길동 2호차 15번" - 전화번호 · 머리 낱말(이름 · 좌석 등)은 버림
            var toks = text.replace(/(\+?82[-\s]?)?0?1[016789][-\s.]?\d{3,4}[-\s.]?\d{4}/g, function () { phones++; return " "; })
                .replace(/(\d{1,2})\s*호차\s*(\d{1,3})\s*번?/g, "$1-$2").split(/[\s,·;/]+/).filter(Boolean);
            var seatTok = /^(?:(\d{1,2})-)?(\d{1,3})번?$/;
            toks.forEach(function (t, i) {
                if (HEAD_WORD.test(t)) { if (dropped.indexOf(t) < 0) dropped.push(t); return; }
                var bo = /^(\d{1,2})호차$/.exec(t), last = people[people.length - 1];
                if (bo) { if (last && last.seat == null) last.bus = +bo[1]; return; }
                var mm = seatTok.exec(t);
                if (mm) {   // 앞 이름의 좌석("N호차" 뒤면 그 호차 그대로)
                    if (last && last.seat == null) { if (mm[1]) last.bus = +mm[1]; last.seat = +mm[2]; }
                    return;
                }
                // "김철수2 5" - 뒤에 좌석 낱말이 따로 오면 이름 끝 숫자는 이름(2026-10-28 버그 점검)
                var nm = seatTok.test(toks[i + 1] || "") ? null : /^(.*?\D)((?:\d{1,2}-)?\d{1,3})번?$/.exec(t), name = rosterName(nm ? nm[1] : t);
                if (!name) return;
                var e = { name: name, bus: 1, seat: null };
                if (nm) { var bm = /^(?:(\d{1,2})-)?(\d{1,3})$/.exec(nm[2]); if (bm) { e.bus = bm[1] ? +bm[1] : 1; e.seat = +bm[2]; } }
                people.push(e);
            });
            return { people: people, phones: phones, dropped: dropped };
        }
        var rows = lines.map(function (l) { return csvCells(l, sep).map(function (c) { return c.trim(); }); });
        var width = Math.max.apply(null, rows.map(function (r) { return r.length; }));
        var head = rows[0], col = { name: -1, seat: -1, bus: -1 };
        head.forEach(function (h, i) {
            var k = h.replace(/\s/g, "").toLowerCase();
            if (col.name < 0 && /이름|성명|성함|회원|예약자|참가자|고객|name/.test(k) && !/연락|전화|번호$/.test(k)) col.name = i;
            else if (col.seat < 0 && /좌석|자리|seat/.test(k)) col.seat = i;
            else if (col.bus < 0 && /호차|버스|bus/.test(k) && !/번호|plate/.test(k)) col.bus = i;
        });
        var hasHead = col.name >= 0;
        var body = hasHead ? rows.slice(1) : rows;
        if (!hasHead) {   // 머리 줄이 없음 - 칸 모양으로: 이름 칸 = 이름 같은 값이 가장 많은 칸, 좌석 칸 = 숫자 칸
            var best = -1, bestN = 0, seatBest = -1;
            for (var c = 0; c < width; c++) {
                var nN = 0, sN = 0, filled = 0;
                body.forEach(function (r) { var v = (r[c] || "").replace(/\s/g, ""); if (v) filled++; if (rosterName(v) && !SEAT_RE.test(v) && !/^\d{1,2}월\d{1,2}일$/.test(v)) nN++; if (/^(?:\d{1,2}-)?\d{1,3}번?$|^\d{1,2}월\d{1,2}일$|^\d{1,2}\/\d{1,2}$/.test(v)) sN++; });
                if (nN > bestN) { best = c; bestN = nN; }
                // 좌석 칸 - 채운 칸이 거의 다 번호이고 절반 넘게 채움. 여럿이면 오른쪽(앞의 "순번" 칸보다 좌석이 뒤에 옴, 빈 좌석이 있어도)
                if (sN && sN >= filled * 0.8 && sN >= body.length * 0.5) seatBest = c;
            }
            col.name = best;
            col.seat = seatBest === best ? -1 : seatBest;
        }
        if (col.name < 0) return { people: [], phones: 0, dropped: [] };
        for (var i = 0; i < width; i++) if (i !== col.name && i !== col.seat && i !== col.bus) dropped.push(hasHead && head[i] ? head[i] : (i + 1) + "번째 칸");
        body.forEach(function (r) {
            r.forEach(function (v) { if (PHONE_RE.test(v)) phones++; });
            var name = rosterName(r[col.name]);
            if (!name) return;
            var e = { name: name, bus: 1, seat: null }, sv = col.seat >= 0 ? (r[col.seat] || "").replace(/\s/g, "") : "";
            // 엑셀이 "2-15" 를 날짜로 바꿈(2026-10-28 PC: 칸에 "2월 15일" · "2/15" · "02-15") - 좌석 칸에서는 2호차 15번
            sv = sv.replace(/^(?:\d{4}[-./년])?(\d{1,2})월(\d{1,2})일$/, "$1-$2").replace(/^(?:\d{4}[-./])?(\d{1,2})[/.](\d{1,2})\.?$/, "$1-$2").replace(/^0(\d)-/, "$1-");
            var sm = /^(?:(\d{1,2})-)?(\d{1,3})번?$/.exec(sv);
            if (sm) { e.seat = +sm[2]; if (sm[1]) e.bus = +sm[1]; }
            if (col.bus >= 0) { var bm = /(\d{1,2})/.exec(r[col.bus] || ""); if (bm) e.bus = +bm[1]; }
            people.push(e);
        });
        return { people: people, phones: phones, dropped: dropped };
    }

    /**
     * 순수 함수 - 산행을 마친 화면의 "다음은?" 줄(2026-10-28 홍TV님 추천 - 수익: 끝난 때가 가장 반가운 때, 안전 화면에는 광고 없이).
     * p - api/partners, end - {lat, lon, name: "설악산 오색"(날머리)}. → {links: [{text, href, sponsored, app}], affiliate}.
     * 맛집은 카카오맵 검색(제휴 아님), 숙소는 트립닷컴(날머리 좌표 검색) · 아고다({lat}{lon}). 쿠팡 · 다음 산 고르기는 뺌(2026-11-22 홍TV님 "맛집, 근처 숙소, 후원하기 빼고 모두 삭제").
     */
    /** 순수 함수 - 카카오 행정동 이름 "인천광역시 영종구 영종동" → 넓은 이름 "인천 영종구"(시 · 도 줄임 + 시 · 군 · 구). 모르면 "". */
    function areaWide(area) {
        var w = String(area || "").replace(/\s+/g, " ").trim().split(" ");
        if (w.length < 2) return "";
        var top = w[0].replace(/(특별자치시|특별자치도|특별시|광역시)$/, "");
        return (top + " " + w[1]).slice(0, 30);
    }

    function afterHikeLinks(p, end, en) {
        var T = function (ko, e) { return en ? e : ko; }, out = [], af = false;
        p = p || {};
        end = end || {};
        var name = String(end.name || "").replace(/\s+/g, " ").trim().slice(0, 30), ok = isFinite(end.lat) && isFinite(end.lon) && end.lat !== null && end.lon !== null;
        // 검색어는 그 동네(행정동 - end.area, 2026-11-22 홍TV님 "덕기봉 맛집인데 전북이 나오네": 봉우리 이름만으로는 카카오가 다른 지방 가게를 냄). 동네를 모르면 이름
        // app - 카카오맵 앱을 끝 지점 둘레 "맛집" 검색으로(2026-11-22 홍TV님 "송산 바로 옆 영종 하늘도시가 하나도 안 보이네" - 글자 검색은 둘레를 중심으로 찾지 않음).
        //       화면이 앱을 먼저 열어 보고, 안 열리면 href(웹 글자 검색)로. 좌표는 서버로 가지 않고 폰의 카카오맵 앱에만 감
        // 차례는 🏨 숙소 → 🍜 맛집(2026-11-22 홍TV님 "근처 숙소, 덕기봉 맛집, TV 맛집 순으로" - 📺 TV 맛집은 화면이 맨 뒤에 붙임)
        // 트립닷컴 검색어는 넓게 시 · 군 · 구(2026-11-22 홍TV님 "크게 봐서 영종도, 인천 영종구로 조회하지" - 봉우리 이름으로는 숙소가 안 나왔음), 동네를 모르면 이름
        var trip = p.trip && ok ? tripLink(p.trip, end.lat, end.lon, areaWide(end.area) || name) : null;
        if (trip) { out.push({ text: T("🏨 근처 숙소(트립닷컴)", "🏨 Stays nearby (Trip.com)"), href: trip, sponsored: true }); af = true; }
        else if (p.agoda && ok && /\{lat\}/.test(p.agoda)) {
            out.push({ text: T("🏨 근처 숙소(아고다)", "🏨 Stays nearby (Agoda)"), href: p.agoda.replace(/\{lat\}/g, (+end.lat).toFixed(5)).replace(/\{lon\}/g, (+end.lon).toFixed(5)), sponsored: true });
            af = true;
        }
        if (name) out.push({ text: T("🍜 " + name + " 맛집", "🍜 Food near " + enName(name)), href: "https://map.kakao.com/link/search/" + encodeURIComponent((end.area ? String(end.area).replace(/\s+/g, " ").trim().slice(0, 40) : name) + " 맛집"), sponsored: false,
            app: ok ? "kakaomap://search?q=" + encodeURIComponent("맛집") + "&p=" + (+end.lat).toFixed(6) + "," + (+end.lon).toFixed(6) : null });
        return { links: out, affiliate: af };
    }

    /**
     * 순수 함수 - 인솔자 "지금 할 일"(2026-10-28 홍TV님 추천 2 - 단계마다 할 일만). s - 인솔자 view.
     * → {phase: "before" · "hiking" · "after", steps: [{done, text, act}]} (act - 누르면 할 단추 id: departBtn · endBtn · arrive · list).
     */
    function leadSteps(s, en) {
        var T = function (ko, e) { return en ? e : ko; };
        var hk = (s.members || []).filter(function (m) { return m.role === "hiker" && !m.cancelled; });
        var nh = hk.length, boarded = hk.filter(function (m) { return m.boarded; }).length, aboard = hk.filter(function (m) { return m.aboard; });
        var over = s.endAt && s.now > s.endAt, steps = [];
        if (!s.departed) {
            steps.push({ done: nh > 0, text: nh > 0 ? T("회원 참가 " + nh + "명", nh + " members joined") : T("안내 글 · QR 로 회원 참가받기", "Invite members (text · QR)"), act: nh > 0 ? "" : "copyBtn" });
            steps.push({ done: nh > 0 && boarded >= nh, text: T("출발 탑승 확인 " + boarded + " / " + nh + (nh > boarded ? (s.seats ? " - 좌석표에서 탄 사람 누르기" : " - 명단에서 탄 사람 누르기") : ""), "Boarding " + boarded + " / " + nh + (nh > boarded ? (s.seats ? " - tap who's on in the seat map" : " - tap who's on in the list") : "")), act: nh > boarded ? (s.seats ? "seatSec" : "list") : "" });   // 좌석 없는 방은 좌석표가 숨음(2026-10-28 점검)
            steps.push({ done: false, text: T("들머리에 도착하면 산행 시작", "At the trailhead, start the hike"), act: s.role === "lead" && !over ? "departBtn" : "" });
            return { phase: "before", steps: steps };
        }
        var sos = hk.filter(function (m) { return m.sos && !m.aboard; }), left = hk.filter(function (m) { return !m.aboard; });
        var done = nh > 0 && left.length === 0;
        if (!done && !over) {
            steps.push({ done: !sos.length, text: sos.length ? T("🆘 SOS " + sos.length + "명 - 바로 연락", "🆘 SOS: " + sos.length + " - call now") : T("SOS 없음", "No SOS"), act: sos.length ? "list" : "" });
            if ((s.drops || []).length) steps.push({ done: false, text: T("하차 지점에 서면 \"⬇ 도착\" 누르기", "At each drop-off, tap \"⬇ Arrived\""), act: "arriveRow" });
            steps.push({ done: false, text: T("하산 탑승 " + aboard.length + " / " + nh + (left.length && left.length <= 5 ? " · 남은 사람 " + left.map(function (m) { return m.nick; }).join(", ") : ""),
                "Back on bus " + aboard.length + " / " + nh + (left.length && left.length <= 5 ? " · still out: " + left.map(function (m) { return m.nick; }).join(", ") : "")), act: "list" });
            return { phase: "hiking", steps: steps };
        }
        steps.push({ done: done, text: done ? T("모두 하산 탑승 " + nh + "명", "All " + nh + " back on the bus") : T("하산 미확인 " + left.length + "명 - 전화로 확인", left.length + " not confirmed down - call them"), act: done ? "" : "list" });
        steps.push({ done: false, text: T("출발하면 방 끝내기(모두의 위치를 지움)", "When you leave, end the room (deletes locations)"), act: s.chief ? "endBtn" : "" });
        return { phase: "after", steps: steps };
    }

    /**
     * 순수 함수 - 회원 "내 탑승 카드"(2026-10-28 홍TV님 추천 2): 큰 글씨 한 장 - 기사님 · 인솔자에게 보여 줌. s - 회원 view. → 줄 배열.
     */
    function boardingCard(s, en) {
        var T = function (ko, e) { return en ? e : ko; };
        var hm = function (ms) { var d = new Date(ms + 9 * 3600000); return ("0" + d.getUTCHours()).slice(-2) + ":" + ("0" + d.getUTCMinutes()).slice(-2); };
        var out = ["🎫 " + (s.name || "") + (s.nick ? " · " + s.nick : "")], plate = (s.plates || [])[(s.bus || 1) - 1];
        if (s.buses > 1 || plate) out.push("🚌 " + (s.buses > 1 ? T(s.bus + "호차", "Bus " + s.bus) + (plate ? " · " : "") : "") + (plate || ""));
        if (s.seat) out.push("💺 " + T(s.seat + "번", "Seat " + s.seat));
        if (s.stop) { var i = (s.stops || []).indexOf(s.stop), t = i >= 0 && s.stopTimes ? s.stopTimes[i] : ""; out.push("🚏 " + s.stop + (t ? " " + t : "")); }
        if (s.drop) out.push("⬇ " + (s.drop === "버스 대기" ? T("버스 대기", "Staying on bus") : s.drop + T(" 하차", " drop-off")));
        var pk = s.pickup && s.pickupAt && s.pickupAt[s.pickup];
        if (pk) out.push(T("🚌 하산 탑승 ", "🚌 Pickup ") + s.pickup + " " + hm(pk));
        else if (s.endAt) out.push(T("⏰ 하산 마감 ", "⏰ Back by ") + hm(s.endAt));
        if (s.homeAt) out.push(T("🏠 출발지 도착 예정 ", "🏠 Back home ") + hm(s.homeAt));
        if (s.leaderPhone) out.push(T("📞 인솔자 ", "📞 Leader ") + s.leaderPhone);
        return out;
    }

    /**
     * 국립공원 스탬프투어 인증지(2026-10-28 홍TV님, data/np-stamps.json - 국립공원공단 공식 목록). 순수 함수.
     * npStampKey - 다녀감 저장 키. npStampsOn - 코스 선에서 maxM 안의 인증지 [{s, off(m), at(점 번호)}], 코스 차례대로.
     * npStampsDue - 지금 자리에서 radiusM 안이고 아직 안 다녀간 인증지.
     */
    function npStampKey(s) { return String(s.park || "") + "|" + String(s.name || "").replace(/\s+/g, ""); }
    function npStampsOn(stamps, c, maxM) {
        var out = [];
        if (!c || !c.lat || !c.lat.length) return out;
        (stamps || []).forEach(function (s) {
            if (typeof s.lat !== "number" || typeof s.lon !== "number") return;
            var best = Infinity, at = -1;
            for (var i = 0; i < c.lat.length; i++) { var d = distM(s.lat, s.lon, c.lat[i], c.lon[i]); if (d < best) { best = d; at = i; } }
            if (best <= (maxM || 300)) out.push({ s: s, off: Math.round(best), at: at });
        });
        return out.sort(function (a, b) { return a.at - b.at; });
    }
    function npStampsDue(stamps, lat, lon, have, radiusM) {
        return (stamps || []).filter(function (s) { return typeof s.lat === "number" && typeof s.lon === "number" && !(have || {})[npStampKey(s)] && distM(s.lat, s.lon, lat, lon) <= radiusM; });
    }

    /**
     * 순수 함수 - 작은 지도(지도 조각 그림을 이어 붙임 - 지도 라이브러리 없이): 가운데 c{lat,lon} 와 점들이 w × h 안에 다 들어가는 가장 큰 줌(6~16).
     * → {z, tiles:[{x, y, left, top}], pins:[[left, top]…], at:[left, top]} (조각은 256px, 왼쪽 위 기준 px).
     */
    function stayTiles(c, points, w, h) {
        var all = [c].concat(points || []).filter(function (p) { return p && isFinite(p.lat) && isFinite(p.lon); });
        if (!all.length || !(w > 0) || !(h > 0)) return null;
        function px(p, z) {
            var n = 256 * Math.pow(2, z), s = Math.sin(p.lat * Math.PI / 180);
            return [(p.lon + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
        }
        var z = 16, pad = 18;
        for (; z > 6; z--) {
            var xs = all.map(function (p) { return px(p, z); });
            var dx = Math.max.apply(null, xs.map(function (q) { return q[0]; })) - Math.min.apply(null, xs.map(function (q) { return q[0]; }));
            var dy = Math.max.apply(null, xs.map(function (q) { return q[1]; })) - Math.min.apply(null, xs.map(function (q) { return q[1]; }));
            if (dx <= w - 2 * pad && dy <= h - 2 * pad) break;
        }
        var ps = all.map(function (p) { return px(p, z); });
        var cx = (Math.max.apply(null, ps.map(function (q) { return q[0]; })) + Math.min.apply(null, ps.map(function (q) { return q[0]; }))) / 2;
        var cy = (Math.max.apply(null, ps.map(function (q) { return q[1]; })) + Math.min.apply(null, ps.map(function (q) { return q[1]; }))) / 2;
        var x0 = cx - w / 2, y0 = cy - h / 2, tiles = [];
        for (var ty = Math.floor(y0 / 256); ty * 256 < y0 + h; ty++)
            for (var tx = Math.floor(x0 / 256); tx * 256 < x0 + w; tx++) tiles.push({ x: tx, y: ty, left: Math.round(tx * 256 - x0), top: Math.round(ty * 256 - y0) });
        var at = function (q) { return [Math.round(q[0] - x0), Math.round(q[1] - y0)]; };
        return { z: z, tiles: tiles, at: at(ps[0]), pins: ps.slice(1).map(at) };
    }

    /**
     * 순수 함수 - 코스 선에서 점 사이가 minM(기본 250m) 넘게 뛰는 곳(자료가 끊긴 구간) [{at(누적 m), m}] - 따라가기가 알림(2026-10-30 홍TV님 "끊어짐 없이"
     * - 코스 점검(tools/course-audit) 에서 공단 공식 선도 2곳: 설악산 양폭대피소 → 무너미고개 344m · 지리산 추성동 → 천왕봉 315m). c: {lon, lat, dist}.
     */
    function courseGaps(c, minM) {
        var lim = minM || 250, out = [];
        for (var i = 1; c && c.lat && i < c.lat.length; i++) {
            var m = distM(c.lat[i - 1], c.lon[i - 1], c.lat[i], c.lon[i]);
            if (m > lim) out.push({ at: c.dist ? Math.round(+c.dist[i - 1]) : null, m: Math.round(m) });
        }
        return out;
    }

    /**
     * 순수 함수 - 탐방 안내도 대표 코스 가운데 목록에도 둘 것(park-notes best 의 list - 이은 코스라 DB 에 없음, 2026-10-30 홍TV님 "일반 코스에도")을
     * 따라가기 검색 줄 꼴로. q 가 그 산 이름이거나 코스 이름 · 이름표에 들면. → [{course_id(이은 ID), name, kind, distance_m, ascent_m, ele_max_m, steep_pct, title, head}]
     * steep_pct(가장 가파른 1km) 가 있어야 목록 난이도가 따라가기 화면과 같음(2026-10-30 홍TV님 "맞춰줘" - 보통 ↔ 어려움).
     */
    function listBest(notes, q) {
        var k = String(q || "").replace(/\s+/g, ""), out = [];
        if (k.length < 2) return out;
        Object.keys(notes || {}).forEach(function (pk) {
            (notes[pk] && notes[pk].best || []).forEach(function (b) {
                if (!b || !b.list || !b.course || !b.name) return;
                var hay = (pk + b.name + (b.label || "")).replace(/\s+/g, "");
                if (hay.indexOf(k) < 0 && k.indexOf(pk.replace(/\s+/g, "")) !== 0) return;
                out.push({ course_id: b.course, name: pk + " · " + b.name, kind: b.list.kind || "hike", distance_m: b.list.distance_m, ascent_m: b.list.ascent_m,
                    ele_max_m: b.list.ele_max_m, steep_pct: b.list.steep_pct != null ? b.list.steep_pct : null, title: b.name, head: routeEnds(pk + " · " + b.name).from || null, best: b.label || null });
            });
        });
        return out;
    }

    /**
     * 순수 함수 - 100대 명산 이름으로 찾으면 그 정상까지 가는 코스를 먼저(2026-10-30 홍TV님: 북한산을 찾으면 백운대 코스 43개가 공단 짧은 구간 120개 뒤에 있었음).
     * 가장 높은 곳이 정상 GPS 높이(약 25m 높음) - 60m 넘는 코스, 그다음 이름에 정상 이름(산 이름을 뗀 "백운대" - 붙여 쓴 "북한산백운대" 도)이 든 코스.
     * 같은 쪽 안에서는 원래 차례. peaks - mountains100.json 의 peaks. 명산 이름이 아니면 그대로.
     */
    function summitFirst(rows, q, peaks, nameOf) {   // nameOf - 화면에 보일 이름(park-notes 로 바로잡은 탐방로 이름 - 공단 "→ 백운대" 가 실제로는 인수대피소까지)
        var k = String(q || "").replace(/\s+/g, "");
        var pk = (peaks || []).filter(function (p) { var id = String(p.id || p.name || "").replace(/\(.*\)$/, ""); return id && (k === id || k === String(p.id)); })[0];
        if (!pk || !rows || rows.length < 2) return rows;
        var base = String(pk.id || pk.name).replace(/\(.*\)$/, ""), sm = String(pk.summit || "").replace(/\s+/g, "");
        var core = sm.indexOf(base) === 0 && sm.length - base.length >= 2 ? sm.slice(base.length) : sm !== base ? sm : "";
        // 높이로 정상에 닿는 코스 먼저, 이름만 정상인 것(공단 "→ 백운대" 선이 위문 · 숨은벽에서 끝남 - 최고 494 · 594m)은 그다음
        var tier = function (r) {
            if (pk.height != null && r.ele_max_m != null && +r.ele_max_m >= +pk.height - 60) return 0;
            // 이름의 지점 하나가 정상 이름 그대로일 때만("백운대" · "북한산(백운대)" · "북한산 백운대") - "백운대탐방지원센터" 는 아님
            var n = String(nameOf ? nameOf(r) : r.name || ""), at = n.indexOf(" · "), spots = (at >= 0 ? n.slice(at + 3) : n).split(" → ").concat(at >= 0 ? [n.slice(0, at)] : []);
            return core && spots.some(function (w) {
                var x = w.replace(/\s+/g, "");
                return x === core || x === base + core || x === base + "(" + core + ")" || new RegExp("(^|[^가-힣])" + core + "$").test(x);
            }) ? 1 : 2;
        };
        var out = [[], [], []];
        rows.forEach(function (r) { out[tier(r)].push(r); });
        return out[0].concat(out[1], out[2]);
    }

    /** 순수 함수 - 숙소 종류(카카오 분류 "호텔" · "여관,모텔" · "콘도,리조트" …) → 영어 화면 말. 모르면 Lodging. */
    function stayKindEn(k) {
        var t = String(k || "");
        var m = [[/호텔/, "Hotel"], [/모텔|여관|여인숙/, "Motel"], [/리조트|콘도/, "Resort"], [/게스트하우스|호스텔/, "Guesthouse"], [/펜션/, "Pension"],
            [/민박/, "Homestay"], [/한옥/, "Hanok stay"], [/캠핑|야영|글램핑/, "Campground"], [/휴양림/, "Forest lodge"]].filter(function (x) { return x[0].test(t); })[0];
        return m ? m[1] : "Lodging";
    }
    /** 순수 함수 - 숙소 이름 · 좌표 → 카카오맵 자리 링크(좌표가 우리나라 밖이거나 없으면 null). 이름의 쉼표 · / 는 링크를 끊어 빈칸으로. */
    function stayMapLink(name, lat, lon) {
        var a = +lat, o = +lon;
        if (!isFinite(a) || !isFinite(o) || a < 33 || a > 39 || o < 124 || o > 132) return null;
        var nm = String(name || "").replace(/[,/?#&]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "숙소";
        return "https://map.kakao.com/link/map/" + encodeURIComponent(nm) + "," + a.toFixed(6) + "," + o.toFixed(6);
    }

    /**
     * 트립닷컴 도시 번호(cityId) - 0 이면 "숙소 검색 결과 0개"(2026-11-22 PC 확인). 숙소는 검색 좌표(searchValue) 둘레로 찾고, cityId 는 0 만 아니면 되며
     * 화면 제목만 그 도시 이름(속초 번호 + 인제 좌표 → 인제 숙소 · 인천 번호 + 가야산 좌표 → 가야산 둘레 숙소). 그래서 표에서 가장 가까운 도시 번호를 씀.
     * 값은 PC 가 트립닷컴 검색창(getHotelKeywords)에서 받은 응답 원문 그대로(지어내지 않음). 단양은 응답에 중국 단양만 있어 뺌.
     */
    var TRIP_CITIES = [   // [cityId, 이름, 위도, 경도] - src/test/resources/trip/keywords-<이름>.json 의 대한민국 도시(CT) 항목 그대로(course-kit.test.js 가 맞춰 봄)
        [61325, "강릉", 37.751853, 128.8760574],
        [3675, "경주", 35.8561719, 129.2247477],
        [88099, "공주", 36.4465346, 127.1191534],
        [90736, "광주", 37.4171413, 127.2561413],
        [738, "전남광주", 35.1595454, 126.8526012],
        [7730, "구례", 35.2024947, 127.4626534],
        [61500, "남원시", 35.416357, 127.3904877],
        [1287, "대구", 35.8714354, 128.601445],
        [61292, "대전", 36.3504119, 127.3845475],
        [3986, "목포", 34.8118351, 126.3921664],
        [79252, "무주군", 36.0068191, 127.6607805],
        [61491, "문경시", 36.586148, 128.1867972],
        [61229, "보은군", 36.4894573, 127.7294827],
        [253, "부산", 35.114979, 129.041549],
        [61615, "산청군", 35.4155885, 127.8734981],
        [35796, "서귀포", 33.2541205, 126.560076],
        [274, "서울", 37.566535, 126.9779692],
        [79257, "성주군", 35.9190079, 128.2829738],
        [35793, "속초", 38.2070148, 128.5918488],
        [5980, "수원", 37.2635727, 127.0286009],
        [61663, "순천시", 34.950637, 127.4872135],
        [61163, "안동시", 36.5683543, 128.729357],
        [6430, "양양", 38.0753925, 128.6188503],
        [4016, "여수", 34.7603737, 127.6622221],
        [61750, "영암군", 34.8001685, 126.6967918],
        [78906, "영월군", 37.183637, 128.4617535],
        [79258, "영주시", 36.8056858, 128.6240551],
        [3368, "울산", 35.5383773, 129.3113596],
        [72358, "원주", 37.3422186, 127.9201621],
        [72359, "인제군", 38.0694675, 128.1706991],
        [410, "인천", 37.4562557, 126.7052062],
        [128265, "장성군", 35.3018333, 126.7848541],
        [61380, "전주", 35.8242238, 127.1479532],
        [61379, "정선군", 37.3807549, 128.6609505],
        [90541, "정읍시", 35.5698855, 126.8558955],
        [737, "제주시", 33.4996213, 126.5311884],
        [6908, "진주", 35.1799817, 128.1076213],
        [79255, "청송군", 36.4359045, 129.0571077],
        [35788, "춘천", 37.8813153, 127.7299707],
        [4120, "충주", 36.9910113, 127.9259497],
        [61671, "태백시", 37.1640654, 128.9855649],
        [72366, "통영", 34.8544227, 128.433182],
        [35792, "평창", 37.370474, 128.3899769],
        [3369, "포항", 36.0190178, 129.3434808],
        [77790, "합천군", 35.5665758, 128.1657995]
    ];

    /** 순수 함수 - 좌표에서 가장 가까운 트립닷컴 도시 번호(좌표가 이상하면 0). */
    function tripCityId(lat, lon) {
        var best = 0, bd = Infinity;
        if (!isFinite(+lat) || !isFinite(+lon)) return 0;
        TRIP_CITIES.forEach(function (c) {
            var d = distM(+lat, +lon, c[2], c[3]);
            if (d < bd) { bd = d; best = c[0]; }
        });
        return best;
    }

    function tripLink(base, lat, lon, name) {
        var m = /^https:\/\/((?:[a-z0-9-]+\.)*trip\.com)(?=[\/?#]|$)/i.exec(String(base || ""));
        if (!m || !isFinite(lat) || !isFinite(lon)) return null;
        var qi = base.indexOf("?"), q = qi < 0 ? "" : base.slice(qi + 1).split("#")[0];
        var keep = q.split("&").filter(function (kv) {
            var k = kv.split("=")[0];
            return k && !/^(cityId|city|cityName|provinceId|countryId|districtId|optionId|destName|searchType|searchWord|searchValue|searchCoordinate|lat|lon|checkIn|checkOut|checkin|checkout|listFilters)$/i.test(k);
        });
        var nm = String(name || "").replace(/[|*&#?=]/g, " ").replace(/\s+/g, " ").trim().slice(0, 30) || "들머리";
        var la = (+lat).toFixed(6), lo = (+lon).toFixed(6);
        return "https://" + m[1].toLowerCase() + "/hotels/list?" + ["cityId=" + tripCityId(lat, lon), "searchType=LM", "searchWord=" + encodeURIComponent(nm),
            "searchValue=" + encodeURIComponent("13|0*13*" + la + "|" + lo + "|" + nm + "|0|1")].concat(keep).join("&");
    }

    /** 순수 함수 - 기록들에 든 사진 열쇠. */
    function photoIds(records) {
        var ids = [];
        (records || []).forEach(function (r) {
            (r && r.notes || []).forEach(function (n) { if (n && n.photo && ids.indexOf(n.photo) < 0) ids.push(n.photo); });
        });
        return ids;
    }

    /**
     * 순수 함수 - 출발 전 점검 줄(2026-11-01 홍TV님). o: {saved - 이 코스 오프라인 저장, battery - 0~1(모르면 null), charging,
     * eta - 예상 도착 ms, sunset - 일몰 ms, safety - 오늘의 산행 안전 한 줄(RF.safetyAlert - 알릴 것 없으면 "", 못 받았으면 null)}.
     * 줄마다 {k, ok, text}. 오프라인 저장 줄은 늘, 배터리 · 일몰 · 안전은 아는 것만. 예상 도착이 해 지기 30분 전보다 늦으면 주의.
     */
    function startChecks(o) {
        var en = LANG === "en", out = [];
        function hhmm(ms) { var d = new Date(ms + 9 * 3600000); return ("0" + d.getUTCHours()).slice(-2) + ":" + ("0" + d.getUTCMinutes()).slice(-2); }
        out.push(o.saved ? { k: "save", ok: true, text: en ? "Map saved for offline use" : "오프라인 지도 저장됨" }
            : { k: "save", ok: false, text: en ? "Map not saved for offline use - it may not show without signal" : "오프라인 지도를 저장하지 않았습니다 - 통신이 끊기면 지도가 안 보일 수 있습니다" });
        if (o.battery != null && isFinite(o.battery)) {
            var pct = (en ? "Battery " : "배터리 ") + Math.round(o.battery * 100) + "%";
            out.push(o.battery < 0.5 && !o.charging ? { k: "battery", ok: false, text: pct + (en ? " - charge it or bring a power bank" : " - 충전하거나 보조 배터리를 챙기세요") }
                : { k: "battery", ok: true, text: pct + (o.charging ? (en ? " (charging)" : " (충전 중)") : "") });
        }
        if (o.eta && o.sunset) {
            var late = o.eta > o.sunset - 1800000;
            out.push({ k: "sun", ok: !late, text: (en ? "Expected finish " : "예상 도착 ") + hhmm(o.eta) + (en ? " · sunset " : " · 일몰 ") + hhmm(o.sunset)
                + (late ? (en ? " - later than 30 min before sunset. Start earlier or pick a shorter trail" : " - 해 지기 30분 전보다 늦습니다. 일찍 출발하거나 짧은 코스를 생각하세요") : "") });
        }
        if (o.safety != null) out.push(o.safety ? { k: "safety", ok: false, text: String(o.safety).replace(/^⛑️\s*/, "") }
            : { k: "safety", ok: true, text: en ? "No weather warning, wildfire or UV alert today" : "오늘 특보 · 산불위험 · 자외선 알림 없음" });
        return out;
    }

    /**
     * 순수 함수 - 백업 알림을 띄울지(2026-11-01 홍TV님 - 기록은 이 폰에만 있음). ends - 끝낸 산행들의 끝 시각(결산 rf-log),
     * last - 마지막 백업 시각(없으면 0), nag - 지난 알림 {at, n, off}(n - 그때 백업 뒤 산행 수, off - "나중에" 를 누름), now.
     * 백업 뒤 산행이 3번 이상이고, 이번 백업 뒤 알림이 없었거나 7일 지났을 때(나중에를 눌렀으면 그 뒤 3번 더 다녀왔을 때) 그 산행 수, 아니면 0.
     */
    function backupNag(ends, last, nag, now) {
        last = +last || 0;
        var n = (ends || []).filter(function (t) { return +t > last; }).length;
        if (n < 3) return 0;
        if (nag && +nag.at > last && (nag.off ? n < (+nag.n || 0) + 3 : now - nag.at < 7 * 86400000)) return 0;
        return n;
    }

    /** 순수 함수 - 기록 자랑 글과 링크 자리(2026-11-01). 서버 코스 기록은 코스 소개 페이지 "c/<코스>", 내 GPX · 이은 코스는 첫 화면(""). name - 화면 이름. */
    function bragShare(rec, name) {
        var en = LANG === "en", id = String(rec && rec.courseId || "");
        return { text: (en ? "Did " + name + " with routefly" : "routefly 로 " + name + " 다녀왔어요") + " · " + num(recDist(rec) / 1000, 1) + "km · " + hm((rec.end || 0) - (rec.start || 0)),
                 path: id && !isGpxId(id) && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) ? "c/" + id : "" };
    }

    global.RF = {
        LINE_COLOR: LINE_COLOR, num: num, km: km, hm: hm, notifyDeploy: notifyDeploy, searchPlaceholder: searchPlaceholder, fromApi: fromApi, gpxToApi: gpxToApi, recordCourse: recordCourse, trimEnds: trimEnds, trailEnds: trailEnds, recordGpx: recordGpx, flyTrack: flyTrack, flyStart: flyStart, FLY_TRIM_M: FLY_TRIM_M, vidBackUrl: vidBackUrl, videoReady: videoReady, videoProfile: videoProfile, terrainEles: terrainEles, withEles: withEles, gpxRecord: gpxRecord, attrShort: attrShort, isGpxId: isGpxId, gpxId: gpxId, storeGpx: storeGpx, storedGpx: storedGpx, isAccess: isAccess, isTopName: isTopName, endsHigh: endsHigh, videoOpts: videoOpts, videoCrop: videoCrop, videoPixelRatio: videoPixelRatio, videoTallUrl: videoTallUrl, videoCaps: videoCaps, reverseCourse: reverseCourse, reverseName: reverseName, cleanName: cleanName, nameParts: nameParts, infoText: infoText, nearSign: nearSign, signText: signText, nearToilets: nearToilets, toiletText: toiletText, spotIcon: spotIcon, PARKS: PARKS, parkOf: parkOf, mountainOf: mountainOf, regionNames: regionNames, stampKey: stampKey, summitName: summitName, shelterOf: shelterOf, guideMaps: guideMaps, routeGuides: routeGuides, baseStyle: baseStyle, stampOf: stampOf, safeDecode: safeDecode, urlQuery: urlQuery, peakHref: peakHref, mountainQuery: mountainQuery, whenSeen: whenSeen, nearName: nearName, keyTap: keyTap, canonicalHref: canonicalHref, tmapHref: tmapHref, csvRows: csvRows, mergeRows: mergeRows, backupDue: backupDue, saveCsvFile: saveCsvFile, readCsvFile: readCsvFile, tmapLinks: tmapLinks, setCanonical: setCanonical, snapOut: snapOut, gridCells: gridCells, stampsDue: stampsDue, peakKey: peakKey, peaksDue: peaksDue, peakGapM: peakGapM, peakCourses: peakCourses, isClosedTrail: isClosedTrail, isHiddenCourse: isHiddenCourse, centerCourses: centerCourses, isComplete: isComplete, seriesProgress: seriesProgress, trailCourses: trailCourses, chainOrder: chainOrder, geoOrder: geoOrder, azWord: azWord, spotText: spotText, dangerAhead: dangerAhead, viewAt: viewAt, spotKey: spotKey, spotSummary: spotSummary, nearSpot: nearSpot, nearestExit: nearestExit, gpsGap: gpsGap, flightMs: flightMs, videoRelief: videoRelief, summitIndex: summitIndex, showName: showName, nameText: nameText, dedupePois: dedupePois, at: at, grade: grade, ascentLeft: ascentLeft,
        nextPoi: nextPoi, snap: snap, indexAt: indexAt, fillTrackEle: fillTrackEle, trimTrack: trimTrack, gpxTracks: gpxTracks, trackStats: trackStats, splitTrack: splitTrack, joinTracks: joinTracks, joinPlan: joinPlan, trackGpx: trackGpx, courseFetch: courseFetch, recKey: recKey, myRecords: myRecords, ownerDevice: ownerDevice, courseGpxFree: courseGpxFree, courseGpxCredit: courseGpxCredit, gpxSource: gpxSource, mergeSource: mergeSource, submitAgree: submitAgree, submitBody: submitBody, submitProblem: submitProblem, submitFail: submitFail, submitSheet: submitSheet, courseName: courseName, courseSource: courseSource, sourceText: sourceText, cutMiddle: cutMiddle, osmRoute: osmRoute, WALK_WAYS: WALK_WAYS, trailsToElements: trailsToElements, overlapShare: overlapShare, gpxCheck: gpxCheck, turnWord: turnWord, bearingOf: bearingOf, utmk: utmk, nationalPoint: nationalPoint,
        sunset: sunset, sunrise: sunrise, KINDS: KINDS, kindOf: kindOf, personSvg: personSvg, groupPois: groupPois, declutter: declutter, courseNo: courseNo, cumAscent: cumAscent, moveStats: moveStats, speedProfile: speedProfile, speedBuckets: speedBuckets, famousMarks: famousMarks, famousFetch: famousFetch, trackSegments: trackSegments, stopsAlong: stopsAlong, recordPark: recordPark, segText: segText, SEG_COLORS: SEG_COLORS, measureSamples: measureSamples, measureZoom: measureZoom, courseBetween: courseBetween, measureSum: measureSum, routeEnds: routeEnds, routeFlips: routeFlips, joinId: joinId, parseJoinId: parseJoinId, splitTrails: splitTrails, sliceCourse: sliceCourse, titledName: titledName, endsText: endsText, dedupeSegs: dedupeSegs, mergeBare: mergeBare, gapFill: gapFill, flattenSel: flattenSel, chainShape: chainShape, planWalk: planWalk, trailHeads: trailHeads, viaTrim: viaTrim, noteTrailName: noteTrailName, officialName: officialName, courseAccess: courseAccess, officialMatches: officialMatches, dedupePlaceNames: dedupePlaceNames, spotsByZoom: spotsByZoom, headLoopName: headLoopName, loopExamples: loopExamples, aliasName: aliasName, nameNodes: nameNodes, headAlias: headAlias, parkRules: parkRules, rulesText: rulesText, gateAlerts: gateAlerts, chainPick: chainPick, tapPick: tapPick, closeLoop: closeLoop, loopTrack: loopTrack, reverseTrack: reverseTrack, longestJump: longestJump, densify: densify, simplifyTrack: simplifyTrack, JOIN_GAP_M: JOIN_GAP_M, pxToLine: pxToLine, reverseSel: reverseSel, joinCourses: joinCourses, routePlaces: routePlaces, placeName: placeName, peakNearM: peakNearM, climbBetween: climbBetween, kcal: kcal, steps: steps, standardMs: standardMs, legMs: legMs, lateAt: lateAt, joinDraw: joinDraw, nextTextScale: nextTextScale, textLabel: textLabel, textButton: textButton, nextTheme: nextTheme, themeButton: themeButton, fitPath: fitPath, scheduleRows: scheduleRows, weatherWord: weatherWord, wxCols: wxCols, wxTable: wxTable, kmaLink: kmaLink, pcpText: pcpText, summitTemp: summitTemp, distM: distM, recordSkip: recordSkip, kmStep: kmStep, poiIcon: poiIcon, profile: profile, miniMap: miniMap,
        nameIn: function (s) { return LANG === "en" && s != null ? enName(s) : s; },
        cellCenter: cellCenter, warnName: warnName, safetyRows: safetyRows, safetyAlert: safetyAlert, safetyRender: safetyRender, rainNews: rainNews,
        setLang: setLang, isEn: isEn, tr: tr, pageLang: pageLang, applyEn: applyEn,
        favList: favList, isFav: isFav, favToggle: favToggle, favButton: favButton, recordStats: recordStats, BACKUP_KEYS: BACKUP_KEYS, backupCheck: backupCheck, mergeRecords: mergeRecords, mergeLost: mergeLost, mergeStore: mergeStore, photoIds: photoIds, cleanTrack: cleanTrack, trackTake: trackTake, dropClean: dropClean, orphanRecord: orphanRecord, smoothTrack: smoothTrack, baroEle: baroEle, recDist: recDist, recordSummary: recordSummary, dropLog: dropLog, recordLines: recordLines, trackGapMin: trackGapMin, recordHighest: recordHighest, partyAlerts: partyAlerts, afterHikeLinks: afterHikeLinks, areaWide: areaWide, tripCityId: tripCityId, TRIP_CITIES: TRIP_CITIES, rosterRead: rosterRead, leadSteps: leadSteps, boardingCard: boardingCard, npStampKey: npStampKey, npStampsOn: npStampsOn, npStampsDue: npStampsDue, tripLink: tripLink, airText: airText, gearList: gearList, COUPANG_NOTE: COUPANG_NOTE, airForecastText: airForecastText, dayLabel: dayLabel, midLines: midLines, tempRange: tempRange, planText: planText, centerPoints: centerPoints, fireNote: fireNote, parkClose: parkClose, closeName: closeName, msToTop: msToTop, sunriseStart: sunriseStart, logEntry: logEntry, mergeLog: mergeLog, periodStats: periodStats, EASY: EASY, easyOk: easyOk, dotMap: dotMap,  foldOne: foldOne, foldMemory: foldMemory, wfEn: wfEn, regionEn: regionEn, weekendWordEn: weekendWordEn, peakMilestones: peakMilestones, saveOffline: saveOffline, offlineBox: offlineBox, LEVELS: LEVELS, difficulty: difficulty, boardSegments: boardSegments, boardProfile: boardProfile, nameEnds: nameEnds, boardButtons: boardButtons, levelChip: levelChip, officialLevel: officialLevel, erKindEn: erKindEn, mapLocale: mapLocale, roman: roman, enName: enName, weekendText: weekendText, boardHere: boardHere, slopeBetween: slopeBetween, recentAdd: recentAdd, recentFold: recentFold, compareRows: compareRows, compareButtons: compareButtons, steepest: steepest, officialEleAt: officialEleAt, stampRadius: stampRadius, stillCheck: stillCheck, windChill: windChill, windNote: windNote, paceProfile: paceProfile, paceAt: paceAt, paceDistAt: paceDistAt, paceText: paceText, fortune: fortune, fortuneDay: fortuneDay, supportLine: supportLine, featuredCard: featuredCard, featuredPick: featuredPick, socarLine: socarLine, esimLine: esimLine, stayLinks: stayLinks, stayMapLink: stayMapLink, stayKindEn: stayKindEn, summitFirst: summitFirst, listBest: listBest, courseGaps: courseGaps, gapLines: gapLines, shownGaps: shownGaps, infoPartial: infoPartial, joinedCourse: joinedCourse, toApi: toApi, partBases: partBases, courseTrack: courseTrack, fixPart: fixPart, applyHead: applyHead, joinHashExtra: joinHashExtra, favJoinExtra: favJoinExtra, partAnswers: partAnswers, stayTiles: stayTiles, staySearch: staySearch, stayWord: stayWord, nearCity: nearCity, dayKey: dayKey, anbuPlan: anbuPlan, anbuText: anbuText, anbuSms: anbuSms, telClean: telClean, telFormat: telFormat, UNITS: UNITS, unitConv: unitConv, unitFmt: unitFmt, dayNo: dayNo, ageInfo: ageInfo, dDay: dDay, dateAdd: dateAdd, dateDiff: dateDiff, pctCalc: pctCalc, dutchPay: dutchPay, textCount: textCount, smsKind: smsKind, compassHeading: compassHeading, SOS_PATTERN: SOS_PATTERN, fxConv: fxConv, toLunar: toLunar, fromLunar: fromLunar, nextLunarBirthday: nextLunarBirthday, leapMonth: leapMonth, moonPhase: moonPhase, MOON_NAMES: MOON_NAMES, interestCalc: interestCalc, vatCalc: vatCalc, bmiInfo: bmiInfo, discomfort: discomfort, nameRoman: nameRoman, tzOffsetMin: tzOffsetMin, ladderMake: ladderMake, ladderTrace: ladderTrace, holidayRuns: holidayRuns, calcEval: calcEval, mobileOnlyUrl: mobileOnlyUrl, summitCard: summitCard, trackClimb: trackClimb,
        startChecks: startChecks, backupNag: backupNag, bragShare: bragShare
    };
})(window);
