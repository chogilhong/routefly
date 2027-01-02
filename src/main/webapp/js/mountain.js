/*
 * 산 소개 페이지(/m/가야산 - MountainServlet) - 오늘 날씨(api/weather, 정상 좌표의 기상청 격자)와 일출 · 일몰(course-kit.js).
 * 2026-10-14 홍TV님. 코스 목록은 서버가 HTML 로 그립니다.
 */
(function () {
    // 🧗 가파른 산 순위에서 왔으면(?from=steep1 · steep2) "‹ 코스 모음" 이 그 표를 펼친 순위로(2026-10-18 홍TV님: 100대 명산 목록으로 갔음)
    var fromSteep = /[?&]from=(steep[12])(?:&|$)/.exec(location.search), crumbA = document.querySelector(".crumb > a");
    if (fromSteep && crumbA) crumbA.href = "../m/?open=" + fromSteep[1] + "#steep";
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
            stTag.textContent = "🧗 가장 가파른 코스";
            var stB = stLi.querySelector("b");
            if (stB) stB.appendChild(stTag);
        }
    }
    if (window.RF && window.RF.tmapLinks) window.RF.tmapLinks(document, navigator.userAgent);   // 코스 줄 🚗 티맵 - 휴대폰만(2026-11-09)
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
            if (d && d.hit) location.href = base + "tidefly.html?lang=ko&q=" + encodeURIComponent(d.q); else go();
        })).catch(once(go));
    });
    // 💬 물어보기(코스 모음 /m/, 2027-01-01 홍TV님 "2로 하자") - /api/ask(McpServlet · Ask)가 낱말로 AI 창구 도구를 골라 답 글. 글은 textContent 로, 주소만 링크로
    var ask = document.getElementById("ask"), askF = ask && ask.querySelector("form"), askOut = document.getElementById("askOut");
    if (ask && askF && askOut && window.fetch) {
        ask.hidden = false;
        // 펴고 접기(2027-01-01 홍TV님) - 접어 두면 다음에도 접힌 채로(이 기기 안에서만)
        var askFold = ask.querySelector("details");
        try { if (askFold && localStorage.getItem("rf-ask-fold") === "0") askFold.open = false; } catch (e) { /* 막힘 - 펴 둔 채로 */ }
        if (askFold) askFold.addEventListener("toggle", function () { try { localStorage.setItem("rf-ask-fold", askFold.open ? "1" : "0"); } catch (e) { /* 이번만 */ } });
        var askBase = mSearch ? mSearch.action.replace(/hike\.html.*$/, "") : "../";
        // 링크는 보이는 글만 한글로(…/m/설악산, PC-376 홍TV님), href 는 그대로
        var show = function (text) {
            askOut.textContent = "";
            askOut.classList.remove("scOut");
            String(text).split(/(https?:\/\/[^\s)]+)/).forEach(function (part, i) {
                if (i % 2) { var a = document.createElement("a"); a.href = part; a.textContent = part; try { a.textContent = decodeURI(part); } catch (e) { /* 깨진 주소 - 그대로 */ } if (part.indexOf(location.host) < 0) { a.target = "_blank"; a.rel = "noopener"; } askOut.appendChild(a); }
                else askOut.appendChild(document.createTextNode(part));
            });
            askOut.hidden = false;
        };
        var askGo = function (q) {
            q = String(q || "").trim();
            if (!q) return;
            show("답을 찾는 중입니다…");
            var slow = setTimeout(function () { show("답을 찾는 중입니다… 여러 곳의 예보를 모으는 질문(주말 날씨 좋은 산 등)은 처음에 10초 넘게 걸릴 수 있습니다."); }, 3000);   // PC-359: 주말 첫 답 12.5초
            fetch(askBase + "api/ask?q=" + encodeURIComponent(q)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
                clearTimeout(slow);
                // 산행 안전은 카드로(2027-01-02 홍TV님 "세 곳 한꺼번에" - js/safe-card.js, AI 창구 카드 · 산 페이지 🕒 칸과 같은 모양)
                var card = j && j.ok && j.tool === "hiking_safety" && window.RFSafeCard ? RFSafeCard.build(j.text, { gearKey: "ask-" + (String(j.text).split("\n").filter(function (l) { return / 둘레 오늘의 산행 안전/.test(l); })[0] || "").split(" 둘레")[0] }) : null;
                if (card) {
                    askOut.textContent = "";
                    askOut.classList.add("scOut");
                    if (card.title) askOut.appendChild(Object.assign(document.createElement("b"), { className: "scTitle", textContent: "⛑ " + card.title.replace(" 둘레 오늘의 산행 안전", " 오늘의 산행 안전") }));
                    askOut.appendChild(card.el);
                    if (card.page) { var go = document.createElement("a"); go.className = "scGo"; go.href = card.page; try { go.textContent = "⛰️ " + decodeURI(card.page).split("/").pop() + " 산 페이지 ›"; } catch (e) { go.textContent = "⛰️ 산 페이지 ›"; } askOut.appendChild(go); }
                    askOut.hidden = false;
                    return;
                }
                show(j && j.text ? j.text : "지금은 답을 받지 못했습니다. 잠시 뒤 다시 물어 주세요.");
            }).catch(function () { clearTimeout(slow); show("지금은 답을 받지 못했습니다(연결). 잠시 뒤 다시 물어 주세요."); });
        };
        askF.addEventListener("submit", function (e) { e.preventDefault(); askGo(askF.elements.q.value); });
        [].forEach.call(ask.querySelectorAll(".askQ"), function (b) {
            b.addEventListener("click", function () { askF.elements.q.value = b.textContent; askGo(b.textContent); });
        });
    }
    // fly(3D) · 따라가기로 갈 때 적어 둠 - 그 화면의 ‹ 뒤로가 새로 고친 뒤에도 history.back() 으로 이 화면 · 스크롤 자리로(2026-10-14 PC)
    document.addEventListener("click", function (e) {
        var a = e.target.closest && e.target.closest(".go a");
        if (a && !a.classList.contains("way")) try { sessionStorage.setItem("rf-fly-back", "1"); } catch (err) { /* 그때는 새로 엶 */ }
    });
    // 쉬운 코스 거르기(2026-10-15 홍TV님) - 코스가 넷 이상이면 "모두 · 2시간 이내 · 4시간 이내"
    var csList = document.querySelector(".cs");
    if (csList && window.RF && csList.children.length >= 4) {
        var chips = document.createElement("div");
        chips.className = "days easy";
        var apply = function (key) {
            var n = 0;
            Array.prototype.forEach.call(csList.children, function (li) {
                var ok = window.RF.easyOk(key, "hike", li.getAttribute("data-dist"), li.getAttribute("data-asc"), li.getAttribute("data-desc"));
                li.hidden = !ok;
                if (ok) n++;
            });
            Array.prototype.forEach.call(chips.children, function (b) { var on = b.getAttribute("data-k") === key; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
            none.hidden = n > 0;
        };
        window.RF.EASY.forEach(function (e) {
            var b = document.createElement("button");
            b.type = "button";
            b.textContent = e.label;
            b.setAttribute("data-k", e.key);
            b.addEventListener("click", function () { apply(e.key); });
            chips.appendChild(b);
        });
        var none = document.createElement("p");
        none.className = "dim";
        none.textContent = "이 시간 안에 걸을 수 있는 코스가 없습니다. \"모두\" 를 눌러 보세요.";
        csList.parentNode.insertBefore(chips, csList);
        csList.parentNode.insertBefore(none, csList.nextSibling);
        apply("");
    }
    // 산불조심기간(봄 2/1 ~ 5/15 · 가을 11/1 ~ 12/15) 안내 - 제목 아래(2026-10-15 홍TV님)
    // 2026-11-02 홍TV님 속도 점검: 이제 서버가 html 에 넣음(MountainServlet.withFire - 늦게 넣어 아래 칸이 밀리던 것). 이미 있으면 그대로
    var lead = document.querySelector(".lead"), fire = window.RF && window.RF.fireNote(Date.now());
    var fireP = document.querySelector(".fire");
    if (fireP && window.RF && !fire) fireP.parentNode.removeChild(fireP);   // 받아 둔 옛 화면(신호 없을 때 보기)이 기간이 지났으면 뺌
    if (lead && fire && !fireP) { var fp = document.createElement("p"); fp.className = "fire"; fp.textContent = fire; lead.parentNode.insertBefore(fp, lead.nextSibling); }
    // 국립공원 산이면 그 계절 산불예방 통제 구간 + 공단 통제정보 링크(data/knps-close.json - 2026-11-10 홍TV님 "작업해").
    // 공원 산만 서버가 제목에 data-park 를 넣음(점검 16차 K5 - 전에는 공원 아닌 산 · 코스 모음도 이 파일을 받은 뒤에야 공원인지 봤음)
    var h1 = document.querySelector("h1[data-park]"), pkName = h1 && h1.getAttribute("data-park");
    if (lead && pkName && window.RF && window.RF.parkClose) fetch("../data/knps-close.json").then(function (r) { return r.json(); }).then(function (d) {
        var pc = window.RF.parkClose(d, pkName, Date.now(), false);
        if (!pc) return;
        var p = document.createElement("p"), a = document.createElement("a"), after = document.querySelector(".fire") || lead;
        p.className = "fire close";
        p.textContent = pc.text;
        a.href = pc.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = pc.link;
        p.appendChild(a);
        after.parentNode.insertBefore(p, after.nextSibling);
    }).catch(function () { /* 안내 없이 */ });
    // 🌄 일출 산행 - 코스마다 "내일 일출(6:39)을 정상에서 보려면 들머리 출발 약 4:20"(표준 소요 시간, 15분 여유). 정상 좌표로 일출
    var wxs = document.getElementById("wx");
    if (wxs && window.RF && csList) {
        var la = +wxs.getAttribute("data-lat"), lo = +wxs.getAttribute("data-lon"), tmr = Date.now() + 86400000, rise = window.RF.sunrise(tmr, la, lo);
        var hhmm = function (ms) { var d = new Date(ms + 9 * 3600000); return d.getUTCHours() + ":" + String(d.getUTCMinutes()).padStart(2, "0"); };
        if (rise) Array.prototype.forEach.call(csList.children, function (li) {
            var span = li.querySelector("span");
            if (!span) return;
            // 국립공원 공식 시간(data-min)이 있으면 그것, 없으면 공단 기준 어림(2026-11-04 홍TV님)
            var up = li.getAttribute("data-min") ? +li.getAttribute("data-min") * 60000 : window.RF.standardMs("hike", +li.getAttribute("data-dist") || 0, +li.getAttribute("data-asc") || 0, +li.getAttribute("data-desc") || 0);
            var s = document.createElement("small");
            s.className = "sunrise";
            s.textContent = "🌄 내일 일출(" + hhmm(rise) + ") 보려면 들머리 " + hhmm(window.RF.sunriseStart(rise, up)) + " 출발";
            span.parentNode.insertBefore(s, span.nextSibling);
        });
    }
    // 📍 내 근처 100대 명산(2026-10-15 홍TV님) - 위치는 이 핸드폰 안에서만 견줌(서버로 보내지 않음)
    var nearFold = document.getElementById("nearFold"), nearList = document.getElementById("nearList"), nearDone = false;   // 펴면 찾음(2026-10-16 - 접는 칸)
    if (nearFold && nearList && window.RF) nearFold.addEventListener("toggle", function () {
        if (!nearFold.open || nearDone) return;
        nearDone = true;
        if (!navigator.geolocation || !window.isSecureContext) { nearList.textContent = "위치는 https 주소에서만 쓸 수 있습니다."; nearDone = false; return; }
        nearList.textContent = "현재 위치를 찾는 중…";
        navigator.geolocation.getCurrentPosition(function (pos) {
            fetch("../data/mountains100.json").then(function (r) { return r.json(); }).then(function (j) {
                var me = pos.coords, list = (j.peaks || []).map(function (k) { return { k: k, d: window.RF.distM(me.latitude, me.longitude, k.lat, k.lon) }; })
                    .sort(function (a, b) { return a.d - b.d; }).slice(0, 8);
                nearList.textContent = "";
                var ul = document.createElement("ul");
                ul.className = "ms";
                list.forEach(function (x) {
                    var li = document.createElement("li"), a = document.createElement("a"), sm = document.createElement("small");
                    a.href = encodeURIComponent(x.k.id || x.k.name);
                    a.textContent = (x.k.id || x.k.name) + " ";
                    sm.textContent = Math.round(x.d / 1000) + "km";
                    a.appendChild(sm);
                    li.appendChild(a);
                    ul.appendChild(li);
                });
                nearList.appendChild(ul);
            }).catch(function () { nearDone = false; nearList.textContent = "산 목록을 받지 못했습니다."; });
        }, function () { nearDone = false; nearList.textContent = "위치를 받지 못했습니다(핸드폰 위치 · 권한을 확인하세요)."; }, { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 });
    });

    // 제휴 · 후원 링크(api/partners) - 한 번만 받아 ☕ 후원 줄과 🎒 추천 상품(쿠팡)이 함께 씀
    var partnersP = window.rfPartnersP || (window.rfPartnersP = fetch("../api/partners").then(function (r) { return r.json(); }));   // 한 화면에서 한 번 - PC 양옆 쿠팡 카드(ads.js)도 이 약속을 씀(window.rfPartnersP, 점검 15차 D8)
    // window.RF 로 - 이 함수 아래쪽(날씨 칸)에 var RF 가 있어 여기서 RF 는 아직 undefined(2026-10-29 PC: 이 줄에서 멈춰 /m/ 스크립트가 모두 섰음)
    if (window.RF && window.RF.staySearch) window.RF.staySearch(document.getElementById("ssForm"), document.getElementById("ssOut"), partnersP, "../", false);   // 🏨 근처 숙소 찾기(/m/, 2026-10-29)
    partnersP.then(function (p) {
        if (!window.RF) return;
        window.RF.supportLine(document.getElementById("support"), p.donate, "☕ routefly 후원하기 ›", p.donateEn);
        if (window.RF.socarLine) window.RF.socarLine(document.getElementById("socar"), p.socar, navigator.userAgent);   // 🚗 쏘카(휴대폰만, 2026-11-03)
    }).catch(function () { /* 링크 없이 */ });
    // ☀️ 이번 주말 날씨 좋은 산(코스 모음 /m/ - 2026-10-15 홍TV님): 권역마다 토 · 일 낮 날씨, 좋은 권역의 100대 명산
    var wk = document.getElementById("weekend");
    if (wk && window.RF) fetch("../api/weekend").then(function (r) { return r.json(); }).then(function (w) {
        if (w.unavailable || !(w.regions || []).length) return;
        // 접고 펴는 칸(2026-10-15 홍TV님) - 코스 모음의 등산 · 걷기 · 자전거 칸과 같은 모양, 처음엔 접힘. 접힌 줄에 날마다 좋은 권역 수
        var today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
        var det = document.createElement("details"), sum = document.createElement("summary"), ft = document.createElement("span"), fs = document.createElement("span"), fa = document.createElement("span");
        det.className = "fold kind";
        ft.className = "ft"; ft.textContent = "☀️ 이번 주말 날씨 좋은 곳";
        fs.className = "fs";
        fs.textContent = w.dates.map(function (d) {
            return "일월화수목금토".charAt(new Date(d + "T00:00:00Z").getUTCDay()) + " " + w.regions.filter(function (r) { return r.days[d] && r.days[d].good; }).length + "권역";
        }).join(" · ");
        fa.className = "fa"; fa.textContent = "▾";
        sum.appendChild(ft); sum.appendChild(fs); sum.appendChild(fa);
        det.appendChild(sum);
        var body = document.createElement("div");
        body.className = "fb";
        det.appendChild(body);
        wk.appendChild(det);
        wk = body;
        w.dates.forEach(function (d) {
            var good = w.regions.filter(function (r) { return r.days[d] && r.days[d].good; });
            var p = document.createElement("p"), b = document.createElement("b");
            b.textContent = window.RF.dayLabel(d, today).replace(/^(오늘|내일|모레|글피) /, "$1 · ");
            p.className = "wday";
            p.appendChild(b);
            p.appendChild(document.createTextNode(good.length ? " 맑거나 구름 조금 · 비 걱정 적은 곳 " + good.length + "권역" : " 날씨 좋은 권역이 없습니다 - 비 · 흐림 예보"));
            wk.appendChild(p);
            good.forEach(function (r) {
                var row = document.createElement("div"), nm = document.createElement("div"), ul = document.createElement("ul");
                row.className = "wreg";
                nm.textContent = r.name + " · " + r.days[d].word + " · 비 " + r.days[d].pop + "%";
                ul.className = "ms";
                r.peaks.slice(0, 8).forEach(function (id) {
                    var li = document.createElement("li"), a = document.createElement("a");
                    a.href = encodeURIComponent(id);
                    a.textContent = id;
                    li.appendChild(a);
                    ul.appendChild(li);
                });
                if (r.peaks.length > 8) { var more = document.createElement("li"); more.className = "dim"; more.textContent = "외 " + (r.peaks.length - 8) + "곳"; ul.appendChild(more); }
                row.appendChild(nm);
                row.appendChild(ul);
                wk.appendChild(row);
            });
        });
        var note = document.createElement("p");
        note.className = "dim";
        note.textContent = "기상청 단기 · 중기예보의 권역 날씨(낮 06 ~ 18시)입니다. 산 위 날씨는 다를 수 있으니 산 페이지의 날짜별 예보를 함께 보세요.";
        wk.appendChild(note);
        document.getElementById("weekend").hidden = false;
    }).catch(function () { /* 없이 */ });
    // 위 줄(제목 · ☀ · 가 · EN)은 서버가 .rfBar 로 그리고 js/nav.js 가 단추를 붙임(2026-12-06 - 코스 모음 · 산 페이지 · 코스 페이지 한 벌)
    if (window.RF) window.RF.foldOne(document);   // 하나를 펴면 나머지는 접힘(주말 칸 · 등산 · 걷기 · 자전거)
    if (window.RF) window.RF.foldMemory(document, location.pathname);   // 펼친 칸을 기억했다가 산 페이지에서 돌아오면 그대로(2026-11-24 홍TV님)
    // ☆ 찜(2026-10-15) - 코스마다. 따라가기 첫 화면에 모아 보임(이 기기 rf-fav)
    if (window.RF) Array.prototype.forEach.call(document.querySelectorAll(".cs li[data-id]"), function (li) {
        var go = li.querySelector(".go");
        if (!go) return;
        go.insertBefore(window.RF.favButton(function () {
            var asc = li.getAttribute("data-asc");
            var st = li.getAttribute("data-steep");
            return { id: li.getAttribute("data-id"), name: li.getAttribute("data-name"), kind: "hike", dist: +li.getAttribute("data-dist"), asc: asc != null ? +asc : null, steep: st != null ? +st : null };
        }), go.firstChild);
    });
    // 🎒 추천 상품(2026-11-03 홍TV님 - 물 · 우비 · 헤드랜턴 … 챙길 것 목록은 빼고 "챙길 것" 이름도 바꿈) - 쿠팡 파트너스 상품 하나(그림)만.
    // 설정(partner.coupang.featured)이 없으면 칸도 없음. 산 페이지는 날씨 칸 아래, 목록(/m/)은 접는 칸. 준비물 체크는 🧰 도구(tools.js)에 그대로
    // 제목에 "광고", 쿠팡 파트너스 문구는 상품 앞에(2026-11-12 점검 - 공정위 추천 · 보증 심사지침: 처음에 · 가까이, /m/ 접는 칸은 펼쳐야 보였음)
    var GEAR_TITLE = "🎒 추천 상품 · 광고";
    function featBox(box, f) {
        var feat = window.RF.featuredCard && window.RF.featuredCard(f);
        if (!feat) return false;
        var n = document.createElement("p");
        n.className = "dim";
        n.textContent = window.RF.COUPANG_NOTE;
        box.appendChild(n);
        box.appendChild(feat);
        return true;
    }
    var wx0 = document.getElementById("wx"), gi = document.getElementById("gearIdx");
    if ((wx0 || gi) && window.RF) partnersP.then(function (p) {
        var pick = window.RF.featuredPick && window.RF.featuredPick(p.featured);   // 여러 개 가운데 하나(열 때마다 다름)
        if (wx0) {
            var gs = document.createElement("section"), gh = document.createElement("h2");
            gh.textContent = GEAR_TITLE;
            gs.appendChild(gh);
            if (featBox(gs, pick)) wx0.parentNode.insertBefore(gs, wx0.nextSibling);
        }
        if (gi) {
            var det = document.createElement("details"), sum = document.createElement("summary"), fb = document.createElement("div");
            det.className = "fold kind";
            det.setAttribute("name", "kind");
            var ft = document.createElement("span"), fs = document.createElement("span"), fa = document.createElement("span");
            ft.className = "ft"; ft.textContent = GEAR_TITLE;
            fs.className = "fs";
            fs.textContent = pick && pick.name ? pick.name : "";
            fa.className = "fa"; fa.textContent = "▾";
            sum.appendChild(ft); sum.appendChild(fs); sum.appendChild(fa);
            fb.className = "fb";
            if (!featBox(fb, pick)) return;
            det.appendChild(sum);
            det.appendChild(fb);
            gi.appendChild(det);
            gi.hidden = false;
        }
    }).catch(function () { /* 칸 없이 */ });
    if (window.RF) window.RF.boardButtons("..", false);   // 📈 고도 - 공단 안내판처럼 구간별 경사(2026-10-15 홍TV님)
    if (window.RF) window.RF.compareButtons("..", false);   // ⚖️ 견주기 - 두 코스 나란히(2026-10-16 홍TV님)
    // 🕘 최근 본 산(2026-10-16 홍TV님) - 산 페이지면 넣고, 목록(/m/)이면 접는 칸. 이 핸드폰에만
    if (window.RF) window.RF.recentFold({ key: "rf-recent-m", title: "🕘 최근 본 산", strip: / 등산코스$/, sub: function (l) { return l.slice(0, 3).map(function (x) { return x.name; }).join(" · ") + (l.length > 3 ? " 외 " + (l.length - 3) + "곳" : ""); } });
    // 📥 오프라인 저장(2026-10-15 홍TV님) - 이 페이지 · 날씨 · 코스 자료를 핸드폰에. 지도 사진은 따라가기의 "오프라인 저장"
    if (window.RF) window.RF.offlineBox({ title: "신호 없을 때 보기", btn: "이 산 저장", again: "다시 저장(새 날씨로)", saving: "저장하는 중…",
        fail: "이 브라우저에서는 저장할 수 없습니다(https 주소의 크롬 · 삼성 인터넷에서 됩니다).", tip: "산에 가기 전에 눌러 두세요. 이 페이지 · 날씨와 이 산의 코스 " + document.querySelectorAll(".cs li[data-id]").length + "개(선)가 모두 이 핸드폰에 저장됩니다. 지도 사진은 따라가기에서 코스마다 📥 저장. 저장은 저장한 곳(크롬 · 삼성 인터넷 · routefly 앱)마다 따로라, 산에서도 같은 곳으로 여세요.",
        done: function (t) { return "✓ " + t + " 저장됨 - 신호가 없어도 이 페이지와 저장할 때의 날씨, 코스 따라가기(선 · GPS)가 열립니다. 지도 사진까지는 따라가기에서 코스를 연 뒤 오프라인 저장을 누르세요."; } },
        "..", "mountain.js");
    var box = document.getElementById("wx"), out = document.getElementById("wxBody");
    if (!box || !out || !window.RF) return;
    var lat = +box.getAttribute("data-lat"), lon = +box.getAttribute("data-lon"), RF = window.RF;
    // ⛑️ 오늘의 산행 안전(api/safety - 2026-10-18 홍TV님) - 정상 자리로. 화면에 보일 때 한 번 받음(검색 로봇 · 위에서 나간 사람은 안 부름)
    (function () {
        var sec = document.getElementById("safe"), ul = document.getElementById("sfList"), er = document.getElementById("sfEr");
        if (!sec || !ul || !window.RF.safetyRender) return;
        var go = function () {
            fetch("../api/safety?lat=" + lat.toFixed(4) + "&lon=" + lon.toFixed(4) + (box.getAttribute("data-m") ? "&m=" + encodeURIComponent(box.getAttribute("data-m")) : "")).then(function (r) { return r.json(); }).then(function (j) {
                if (!j || j.unavailable && !j.rain) { sec.hidden = true; return; }   // 공공 키가 없어도 레이더 비(rain)가 있으면 보임(점검 10차 A12 - 세 화면 같게)
                window.RF.safetyRender(ul, er, j, false, 3);
                if (!er.children.length) er.previousElementSibling.hidden = true;
            }).catch(function () { ul.innerHTML = ""; var li = document.createElement("li"); li.textContent = "안전 정보를 지금 받지 못했습니다."; ul.appendChild(li); });
        };
        window.RF.whenSeen(sec, go);
    })();
    function clock(ms) { var d = new Date(ms + 9 * 3600000); return d.getUTCHours() + ":" + String(d.getUTCMinutes()).padStart(2, "0"); }
    // 날짜 고르기(2026-10-15 홍TV님: 며칠 뒤 산행 날의 날씨 · 미세먼지) - 기상청 단기예보가 주는 날(오늘 ~ 글피)만큼 칸.
    // 그 날을 누르면 일출 · 일몰 · 최저 · 최고 · 3시간마다 날씨, 미세먼지는 오늘은 지금 값 · 내일 · 모레는 에어코리아 예보
    function sunLine(dayMs) {
        var rise = RF.sunrise(dayMs, lat, lon), set = RF.sunset(dayMs, lat, lon);
        return "🌅 일출 " + (rise ? clock(rise) : "-") + " · 🌇 일몰 " + (set ? clock(set) : "-");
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
    show([sunLine(Date.now()), "날씨를 받는 중…"]);   // 다른 칸과 같은 말(~를 받는 중… · ~를 받지 못했습니다, 2026-11-21 "고급지게" 6번)
    // 날짜 줄은 서버가 자리를 미리 둠(2026-11-02 홍TV님 점검: 늦게 끼워 넣어 아래가 밀렸음 - 폰 CLS 0.098). 옛 화면이면 만들어 넣음
    var tabs = out.parentNode.querySelector(".days");
    if (!tabs) {
        tabs = document.createElement("div");
        tabs.className = "days";
        tabs.setAttribute("role", "group");
        tabs.setAttribute("aria-label", "날짜 고르기");
        out.parentNode.insertBefore(tabs, out);
    }
    // 오늘은 단추, 나머지 날은 고르는 칸(2026-10-15 홍TV님: 단추 11개가 세 줄을 차지했음)
    var todayBtn = document.createElement("button"), pick = document.createElement("select");
    todayBtn.type = "button";
    todayBtn.addEventListener("click", function () { picked = today; draw(); });
    pick.setAttribute("aria-label", "다른 날 고르기");
    var hint = document.createElement("option");
    hint.value = "";
    hint.textContent = "다른 날";   // 고르는 칸 제 화살표가 있어 ▾ 는 뺌(2026-10-15 PC: 두 개로 보일 수 있음)
    pick.appendChild(hint);
    pick.addEventListener("change", function () { if (pick.value) { picked = pick.value; draw(); } });
    tabs.appendChild(todayBtn);
    tabs.appendChild(pick);
    var airBox = document.createElement("p");
    airBox.className = "dim";
    box.appendChild(airBox);
    var air = null, wx = null, mid = null, today = null, picked = null;
    function draw() {
        if (!wx) return;
        var day = picked || today, dayMs = Date.parse(day + "T12:00:00+09:00"), mm = wx.days && wx.days[day], lines = [sunLine(dayMs)];
        var md = mid && mid.days && mid.days[day];
        if (md && !wx.hours.some(function (h) { return h.t.slice(0, 10) === day; })) {   // 단기예보 뒤(4~10일) - 기상청 중기예보
            if (RF.tempRange(md.tmn, md.tmx)) lines.push(RF.tempRange(md.tmn, md.tmx));
            RF.midLines(md).forEach(function (l) { lines.push(l); });
            lines.push("기상청 중기예보(" + mid.tmFc + " 발표) · " + mid.region + " 권역 · 기온은 " + mid.city + " 기준 - 산 위는 이보다 춥고 바람이 셉니다. 날이 가까워지면 3시간마다 예보로 바뀝니다.");
            show(lines);
            kmaA();
            airBox.textContent = "😷 이 날 미세먼지 예보는 아직 없습니다(에어코리아 예보는 모레까지).";
            airBox.hidden = false;
            markTabs(day);
            return;
        }
        if (mm && RF.tempRange(mm.tmn, mm.tmx)) lines.push(RF.tempRange(mm.tmn, mm.tmx));
        var hours = wx.hours.filter(function (h) { return h.t.slice(0, 10) === day; });
        var winds = RF.windNote(hours, today, "정상 둘레");
        var lastH = hours.length ? +hours[hours.length - 1].t.slice(11, 13) : 23;
        winds.forEach(function (n) { lines.push(n.text); });   // 강풍(2026-10-16 홍TV님) - 정상 둘레 격자라 정상 바람에 가까움
        show(lines);
        // 시간마다 가로 표 - 기상청 날씨누리 동네예보처럼(2026-10-30 홍TV님 "참고해", 예전엔 3시간마다 글 줄)
        if (hours.length) out.appendChild(RF.wxTable(RF.wxCols(wx.hours, day, false, 24), false));   // 24시간 - 자정을 넘어 이어서(2026-11-21 홍TV님)
        var src = document.createElement("div");
        src.className = "dim";
        src.textContent = "기상청 단기예보(" + wx.base + " 발표) · 정상 둘레 5km 격자 - 정상은 이보다 춥고 바람이 셀 수 있습니다."
            + (lastH < 21 ? " 이 날은 " + lastH + "시까지만 나왔습니다(다음 발표에 이어짐)." : "");
        out.appendChild(src);
        kmaA();
        var t = day === today ? RF.airText(air) : RF.airForecastText(air, day);
        airBox.textContent = t ? "😷 " + t + " · 에어코리아" : day === today ? "" : "😷 이 날 미세먼지 예보는 아직 없습니다(에어코리아 예보는 모레까지).";
        airBox.hidden = !airBox.textContent;
        markTabs(day);
    }
    var region = null;   // api/wx 의 행정동 - 기상청 날씨누리 동네예보 링크(2026-10-30)
    function kmaA() {
        var a = document.createElement("a");
        a.className = "kma";
        a.href = RF.kmaLink(region, lat, lon);
        a.target = "_blank";
        a.rel = "noopener";
        a.textContent = "기상청 날씨누리에서 자세히 ›";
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
        if (d === today) { todayBtn.setAttribute("data-day", d); todayBtn.textContent = RF.dayLabel(d, today); return; }
        if (pick.querySelector('[value="' + d + '"]')) return;
        var o = document.createElement("option");
        o.value = d;
        o.textContent = RF.dayLabel(d, today);
        pick.appendChild(o);
    }
    function addMidTabs() {   // 단기예보 다음 날부터 10일 뒤까지(2026-10-15 홍TV님)
        if (!wx || !mid || !mid.days) return;
        var last = pick.options.length > 1 ? pick.options[pick.options.length - 1].value : today;
        Object.keys(mid.days).sort().forEach(function (d) { if (d > last) addTab(d); });
    }
    // 단기 · 중기예보 · 미세먼지를 한 요청으로(api/wx, 2026-10-28 속도 - 예전엔 셋)
    // 날씨 칸이 보일 때 물음(안전 칸과 같게, 점검 15차 D7 - JS 를 돌리는 검색 로봇 · 위에서 나간 손님까지 단기 · 중기 · 대기를 물었음)
    var wxAll = new Promise(function (ok) { window.RF.whenSeen(box, ok); }).then(function () {
        return fetch("../api/wx?lat=" + lat.toFixed(4) + "&lon=" + lon.toFixed(4)).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
    });
    wxAll.then(function (x) { return x.mid; }).then(function (m) {
        if (m.unavailable) return;
        mid = m;
        addMidTabs();
    }).catch(function () { /* 4일 뒤부터는 없이 */ });
    wxAll.then(function (x) { if (x.air) { air = x.air; draw(); } }).catch(function () { /* 미세먼지 없이 */ });
    wxAll.then(function (x) { region = x.region || null; return x.weather || { unavailable: true }; }).then(function (w) {
        if (w.unavailable || !(w.hours || []).length) { show([sunLine(Date.now()), "날씨를 지금 받지 못했습니다."]); return; }
        wx = w;
        today = w.hours[0].t.slice(0, 10);
        var days = [];
        w.hours.forEach(function (h) { var d = h.t.slice(0, 10); if (days.indexOf(d) < 0) days.push(d); });
        days.forEach(addTab);   // 단기예보가 주는 날 모두(17시 발표면 나흘 뒤 일부까지 - 2026-10-15 PC: 10/19 단추가 빠졌음)
        addMidTabs();
        draw();
    }).catch(function () { show([sunLine(Date.now()), "날씨를 지금 받지 못했습니다."]); });
})();
// 🕒 지금 칸 - 화면이 보이는 동안 5분마다 새 글(2027-01-01 홍TV님 "권하는대로 하자" - 웹소켓 대신, 창이 숨어 있으면 묻지 않음). 서버 글(NowServlet · NowBlock)을 그대로 바꿔 끼움
(function () {
    var wxSec = document.getElementById("wx"), key = decodeURIComponent(location.pathname.split("/").pop() || "");
    if (!wxSec || !key || !window.fetch) return;
    var EVERY = 5 * 60000, last = Date.now();
    // 🎒 갖고 갈 것 체크 - 이 기기 안에만, 그날만(js/safe-card.js keepGear - 5분마다 새 글이 와도 그대로)
    function gear() { var g = document.querySelector("#now .scGear"); if (g && window.RFSafeCard) RFSafeCard.keepGear(g, key); }
    gear();
    function pull() {
        if (document.hidden || Date.now() - last < EVERY) return;
        last = Date.now();
        fetch("../api/now?m=" + encodeURIComponent(key)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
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
