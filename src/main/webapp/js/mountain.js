/*
 * 산 소개 페이지(/m/가야산 - MountainServlet) - 오늘 날씨(api/weather, 정상 좌표의 기상청 격자)와 일출 · 일몰(course-kit.js).
 * 2026-10-14 홍TV님. 코스 목록은 서버가 HTML 로 그립니다.
 */
(function () {
    // 🧗 가장 가파른 코스 표시 · ⛑️ 안전 칸 · 🕒 지금 칸 새 글은 js/mountain-both.js(한 · 영 한 벌, 2027-01-02 마4)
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
    // 🌤 날씨 칸(날짜 고르기 · 시간마다 표 · 중기예보 · 미세먼지)은 js/mountain-both.js(한 · 영 한 벌, 2027-01-02 마4 2단계)
})();
