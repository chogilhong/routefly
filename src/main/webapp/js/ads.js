/*
 * 구글 애드센스(2026-10-28 홍TV님) - 산 · 코스 소개 페이지에 서버가 광고 칸(.adBox, 설정이 있을 때만)을 넣었을 때만 애드센스를 부름.
 * 정적 화면(도구 tools.html 맨 아래 · 도장 series.html 목록 아래, 2026-11-01 홍TV님)은 빈 자리(.adSpot data-where)만 두고, api/ad 로 설정을 받아 칸을 만듦.
 * PC 양옆 광고(.adRail, 2026-11-24 홍TV님 "pc 에서만 사이드에 광고 - 앱(폰)에서는 광고를 붙히지 않고")는 화면이 1200px 넘을 때만 - 아니면 자리를 지움.
 * 앱(Capacitor 웹뷰) 안에서는 광고 칸을 모두 지움(애드센스는 웹용 - 앱 광고는 정책이 다름). 따라가기는 첫 화면(코스 목록 #pick) 양옆 자리만 - 코스를 연 지도 · SOS · 산악회 방에는 칸이 없음.
 * 애드센스 "자동 광고" 는 쓰지 않음(2026-11-24 홍TV님 "우리가 필요한 위치에 넣을거야") - 켜면 이 스크립트가 남은 따라가기 지도 위에도 광고가 뜰 수 있음.
 * 한 화면에 광고 칸과 양옆 자리가 함께 있으면 이 파일이 두 번 붙을 수 있어 한 번만 돎.
 */
(function () {
    if (window.__rfAds) return;
    window.__rfAds = true;
    // api 주소는 이 파일 자리 기준 - 산 페이지(/m/)처럼 한 단 아래 화면에서도 같은 /api/ad 로(상대 주소 "api/ad" 는 /m/api/ad 가 됨)
    var me = document.currentScript && document.currentScript.src, root = me ? me.replace(/js\/ads\.js(?:[?#].*)?$/, "") : "";
    function each(list, f) { Array.prototype.forEach.call(list, f); }
    function drop(list) { each(list, function (b) { if (b.parentNode) b.parentNode.removeChild(b); }); }
    var loaded = false;
    /** 애드센스 스크립트는 한 번만 붙이고, 칸(ins)마다 한 번씩 채워 달라고 함. */
    function load(client, boxes) {
        if (!/^ca-pub-\d{10,20}$/.test(client || "")) return;
        if (!loaded) {
            loaded = true;
            var s = document.createElement("script");
            s.async = true;
            s.crossOrigin = "anonymous";
            s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(client);
            s.onerror = function () { each(document.querySelectorAll(".adBox"), function (b) { b.style.display = "none"; }); };   // 광고 차단기 · 막힘 - 빈 칸 숨김
            document.head.appendChild(s);
        }
        each(boxes, function (b) {
            var ins = b.querySelector("ins.adsbygoogle");
            if (!ins || ins.getAttribute("data-rf-push")) return;
            ins.setAttribute("data-rf-push", "1");
            try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { /* 이번만 */ }
        });
    }
    var boxes = document.querySelectorAll(".adBox"), spots = document.querySelectorAll(".adSpot[data-where]");
    if (window.Capacitor) { drop(boxes); drop(spots); return; }
    var wide = !!(window.matchMedia && window.matchMedia("(min-width: 1200px)").matches);
    var rails = Array.prototype.filter.call(spots, function (s) { return s.classList.contains("adRail"); });
    if (!wide) drop(rails);
    // 양옆 자리 모양은 여기서 한 벌(2026-11-24 홍TV님 "넣을 만한 곳에는 전부" - 도장 · 별거별거 · tidefly · dronefly 처럼 course-kit.css 를 안 받는 화면도 같은 모양):
    // 가운데 글(760px 까지) 밖 빈 자리에 160 × 600 세로로 고정. 1200px 아래 · 앱은 위에서 지움
    // top 130px - 공통 메뉴 줄(61) + 화면 위 줄(61) 아래(2026-12-06 홍TV님 "이게 맞아?" - 90px 이라 광고 머리가 위 줄에 걸쳤음)
    else rails.forEach(function (s) { s.style.cssText = "position:fixed;top:130px;width:160px;min-height:600px;z-index:11;" + (s.classList.contains("left") ? "left" : "right") + ":calc(50% - 570px)"; });
    spots = Array.prototype.filter.call(spots, function (s) { return s.parentNode; });
    if (boxes.length) { var ins0 = boxes[0].querySelector("ins.adsbygoogle"); load(ins0 && ins0.getAttribute("data-ad-client"), boxes); }
    var en = document.documentElement.lang === "en";
    /**
     * 화면이 나중에 만든 광고 자리(기록 보기 trip.html 오른쪽 칸 - 기록 · 코스를 열 때마다 칸을 새로 그림, 2026-11-24 홍TV님 "trip 에 넣어줘")를 채움.
     * .adWide 는 PC 넓은 화면(1200px 넘음)만 - 폰 · 앱은 지움(폰은 오른쪽 칸이 지도 밑 목록이 됨).
     */
    window.rfAdSpots = function (els) {
        var list = Array.prototype.filter.call(els || [], function (s) { return s && s.getAttribute && s.getAttribute("data-where"); });
        if (window.Capacitor || !wide) { drop(list.filter(function (s) { return window.Capacitor || s.classList.contains("adWide"); })); list = list.filter(function (s) { return s.parentNode && !s.classList.contains("adWide"); }); }
        if (list.length && window.fetch) fill(list);
    };
    if (!spots.length || !window.fetch) return;
    function makeBox(spot, a) {
        var rail = spot.classList.contains("adRail");
        var box = document.createElement("aside"), note = document.createElement("p"), ins = document.createElement("ins");
        box.className = "adBox";
        box.setAttribute("aria-label", en ? "Ad" : "광고");
        box.style.cssText = rail ? "margin:0;border:0;padding:0" : "margin:18px 0 8px";
        note.className = "adNote";
        note.textContent = en ? "Ad" : "광고";
        note.style.cssText = "margin:0 0 4px;font-size:12px;color:var(--dim,#6b7684)";
        ins.className = "adsbygoogle";
        ins.style.display = "block";
        ins.setAttribute("data-ad-client", a.client);
        ins.setAttribute("data-ad-slot", a.slot);
        ins.setAttribute("data-ad-format", rail ? "vertical" : "auto");   // 양옆은 세로 광고
        if (!rail) ins.setAttribute("data-full-width-responsive", "true");
        box.appendChild(note);
        box.appendChild(ins);
        spot.appendChild(box);
        return box;
    }
    /** 자리가 보일 때 한 번 f - 숨은 동안 시계로 계속 확인하지 않음(점검 14차 D6: 따라가기 지도를 쓰는 내내 2초마다 돌았음). IntersectionObserver 가 없으면 보일 때만. */
    /**
     * 왼쪽 자리에 쿠팡 파트너스 추천 상품(오른쪽은 2026-12-02 부터 비움)(api/partners featured - 서버가 쿠팡 주소인지 봄)을 세로 카드로(점검 14차 E2, 2026-11-24 홍TV님 "우리가 필요한 위치에 넣을거야").
     * 자리마다 다른 상품, "광고 · 쿠팡 파트너스" 표시와 공정위 문구를 카드 안에. 상품이 없으면 자리를 지움. 애드센스 설정이 생기면 그쪽이 먼저(위).
     */
    var LAW_KO = "이 안내는 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";   // course-kit COUPANG_NOTE 와 같은 글(공정위 추천 · 보증 심사지침)
    var LAW_EN = "As part of Coupang Partners, routefly receives a commission from this.";
    /**
     * 오른쪽 자리에 routefly 소개 영상 - 애드센스가 없을 때 비워 두던 자리(2026-12-22 홍TV님 "pc 로 열면 오른쪽 화면에 자동으로 틀어주던가" → "왼쪽에 쿠팡 광고 잇는 곳에는 오른쪽에는 모두 넣어").
     * 브라우저가 소리 있는 자동 재생을 막아 소리 없이(mute) 되풀이, 소리는 영상의 소리 단추로. 움직임 줄이기 설정이면 저절로 틀지 않음.
     * 개인정보 보호 강화 모드(youtube-nocookie.com) - 개인정보처리방침 10번에 적음.
     */
    var VIDEO = "m8H_qN4twAg";   // routefly 광고 쇼츠(MountainServlet.AD_VIDEO 와 같은 값)
    function videoRail(spot) {
        var id = VIDEO;
        var still = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
        whenShown(spot, function () {
            var box = document.createElement("aside"), note = document.createElement("p"), f = document.createElement("iframe");
            box.className = "adBox";
            box.setAttribute("aria-label", en ? "routefly video" : "routefly 소개 영상");
            box.style.cssText = "margin:0;border:0;padding:0";
            note.className = "adNote";
            note.textContent = en ? "▶ routefly in 1 minute" : "▶ routefly 1분 소개";
            note.style.cssText = "margin:0 0 4px;font-size:12px;color:var(--dim,#6b7684)";
            f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=" + (still ? 0 : 1) + "&mute=1&loop=1&playlist=" + id + "&playsinline=1&rel=0" + (en ? "&cc_load_policy=1&cc_lang_pref=en" : "");   // 영어 화면은 영어 자막을 켜서
            f.title = en ? "routefly video" : "routefly 소개 영상";
            f.width = "160"; f.height = "284";
            f.setAttribute("allow", "autoplay; encrypted-media; picture-in-picture; fullscreen");
            f.setAttribute("allowfullscreen", "");
            f.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
            f.style.cssText = "display:block;width:160px;height:284px;border:0;border-radius:10px;background:#000";
            box.appendChild(note); box.appendChild(f);
            spot.appendChild(box);
            // 자리가 숨으면(창을 좁힘 · 따라가기에서 코스를 엶) 영상을 멈춤 - 안 보이는 데서 계속 받고 돌았음(점검 18차 W5), 다시 보이면 이어 틂
            var src = f.src;
            if (window.IntersectionObserver) new IntersectionObserver(function (es) {
                var on = es.some(function (e) { return e.isIntersecting; }) && spot.offsetWidth > 0;
                if (!on && f.getAttribute("src")) f.removeAttribute("src");
                else if (on && !f.getAttribute("src")) f.src = src;
            }).observe(spot);
        });
    }
    function coupangRails(spots) {
        // 오른쪽 자리는 쿠팡을 넣지 않고 빈 채로 둠(2026-12-02 홍TV님 "왼쪽은 놔 두고 오른쪽만" 쿠팡 사진을 뺌) - 자리는 지우지 않아 애드센스 설정이 생기면 fill 이 채움
        function right(s) { return s.classList.contains("adRail") && s.classList.contains("right"); }
        // 그 빈 오른쪽 자리에 우리 소개 영상 - 왼쪽에 쿠팡 카드가 실제로 나올 때만(점검 18차 W3, 홍TV님 "왼쪽에 쿠팡 광고 잇는 곳에는 오른쪽에는 모두 넣어")
        var rights = spots.filter(right);
        spots = spots.filter(function (s) { return !right(s); });
        if (!spots.length) return;
        // 산 · 코스 페이지가 이미 받은 것이 있으면 그것(window.rfPartnersP - 같은 화면에서 두 번 나가던 것, 점검 15차 D8)
        (window.rfPartnersP || (window.rfPartnersP = fetch(root + "api/partners").then(function (r) { return r.ok ? r.json() : {}; }))).then(function (p) {
            var list = (Array.isArray(p && p.featured) ? p.featured : p && p.featured ? [p.featured] : []).filter(function (f) {
                return f && f.name && /^https:\/\/(link\.coupang\.com|coupa\.ng)\//.test(f.href || "") && /^https:\/\//.test(f.img || "");
            });
            if (!list.length) { drop(spots); return; }
            rights.forEach(videoRail);
            var start = Math.floor(Math.random() * list.length);
            spots.forEach(function (spot, i) {
                var f = list[(start + i) % list.length];
                whenShown(spot, function () {
                    var box = document.createElement("aside"), note = document.createElement("p"), a = document.createElement("a"), img = document.createElement("img"), cap = document.createElement("span"), law = document.createElement("p");
                    box.className = "adBox";
                    box.setAttribute("aria-label", en ? "Ad" : "광고");
                    box.style.cssText = "margin:0;border:0;padding:0";
                    note.className = "adNote";
                    note.textContent = en ? "Ad · Coupang Partners" : "광고 · 쿠팡 파트너스";
                    note.style.cssText = "margin:0 0 4px;font-size:12px;color:var(--dim,#6b7684)";
                    a.href = f.href; a.target = "_blank"; a.rel = "noopener sponsored";
                    a.setAttribute("aria-label", f.name + (en ? " (opens in a new tab)" : " (새 창)"));
                    // 누름 수를 자리별로(2026-11-24 홍TV님 - /stats "광고 카드 누름"): 서버가 이 화면 주소로 자리 이름만 셈, 누른 사람 정보는 보내지 않음
                    a.addEventListener("click", function () { try { if (navigator.sendBeacon) navigator.sendBeacon(root + "api/adclick"); } catch (e) { /* 못 세도 그만 */ } });
                    a.style.cssText = "display:block;text-decoration:none;color:inherit;line-height:0;border-radius:10px;overflow:hidden;background:#fff";
                    img.src = f.img; img.alt = ""; img.loading = "lazy";   // 이름은 아래 글 · 링크 이름에 - 화면 읽기가 두 번 읽지 않게(점검 16차 K15)
                    img.style.cssText = "display:block;width:160px;max-width:100%;height:auto";
                    cap.textContent = f.name;
                    cap.style.cssText = "display:block;padding:6px 6px 8px;line-height:1.4;font-size:12.5px;color:#1b2430;word-break:keep-all;overflow-wrap:anywhere";
                    law.textContent = LAW_KO + (en ? " " + LAW_EN : "");   // 영어 화면은 한국어 문구 뒤에 영어(점검 15차 C7 - 한국어만 나왔음)
                    law.style.cssText = "margin:4px 0 0;font-size:11px;line-height:1.4;color:var(--dim,#6b7684)";
                    a.appendChild(img); a.appendChild(cap);
                    box.appendChild(note); box.appendChild(a); box.appendChild(law);
                    spot.appendChild(box);
                });
            });
        }).catch(function () { window.rfPartnersP = null; drop(spots); });   // 실패한 약속을 남기지 않음 - 다음 화면 조각이 다시 받게(점검 18차 W4)
    }
    function whenShown(el, f) {
        if (el.offsetWidth > 0) { f(); return; }
        if (!window.IntersectionObserver) return;
        var io = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting || el.offsetWidth > 0; })) { io.disconnect(); f(); } });
        io.observe(el);
    }
    fill(spots);
    /** 자리들을 data-where 마다 묶어 api/ad 로 설정을 받아 채움(애드센스 설정이 없으면 side 는 쿠팡 추천 상품, 그 밖은 지움). */
    function fill(list) {
    var byWhere = {};
    list.forEach(function (s) { var w = s.getAttribute("data-where"); (byWhere[w] = byWhere[w] || []).push(s); });
    Object.keys(byWhere).forEach(function (where) {
        fetch(root + "api/ad?where=" + encodeURIComponent(where)).then(function (r) { return r.ok ? r.json() : {}; }).then(function (a) {
            if (!a || !/^ca-pub-\d{10,20}$/.test(a.client || "") || !/^\d{6,12}$/.test(a.slot || "")) {
                if (where === "side") { coupangRails(byWhere[where]); return; }   // 애드센스 승인 전 · 설정 없음 - 양옆은 쿠팡 추천 상품으로(점검 14차 E2)
                drop(byWhere[where]); return;
            }
            // 숨은 자리(따라가기에 코스를 연 채로 들어와 목록이 안 보일 때)는 보일 때 채움 - 애드센스는 폭이 0 인 칸을 못 채움
            byWhere[where].forEach(function (spot) { whenShown(spot, function () { load(a.client, [makeBox(spot, a)]); }); });
        }).catch(function () { /* 광고 없이 */ });
    });
    }
})();
