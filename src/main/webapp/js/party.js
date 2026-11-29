/*
 * 산악회 방 화면(party.html - 2026-10-20 홍TV님). 서버는 PartyServlet · 위치 보내기는 party-kit.js(RFParty).
 * 흐름: 인솔자가 산행 전에 방을 만들고 참가 링크(카톡 · 문자) → 회원 참가(좌석 · 탑승지) → 출발 날 버스 안 QR · NFC 로 출발 탑승 → 인솔자 "출발"(안 탄 사람은 빠짐)
 * → 산행 중 인솔자(공동 인솔자 포함)가 회원 위치 · SOS · 배터리 · 머문 시간을 봄(회원 화면은 지도 없이 - 따라가기 지도로 걸음, 2026-10-24 홍TV님) → "하산 탑승" → 나가기(산 모음 /m/ 로). 인원이 모자라면 인솔자 "산행 취소".
 * 위치: 출발 뒤 이 화면이 열린 동안 watchPosition → 30초마다(RFParty.fix, 서버는 내 탑승지 출발 시각부터 받음 - 2026-11-02 부터 그 전 · 하산 탑승 뒤에는 GPS 를 켜지 않음, watchSync). 인솔자 화면은 15초마다 새로 받음. 운전자 역할은 없음(2026-10-27 홍TV님 - 기사님에게 안전 책임이 가지 않게).
 */
(function () {
    "use strict";
    var $ = function (id) { return document.getElementById(id); };
    var q = new URLSearchParams(location.search);
    var OLD_S = 600;        // 10분 넘게 소식이 없으면 주황
    // 영어 화면 - 주소에 ?lang=en 이 있을 때만(2026-10-22: 기억해 둔 rf-lang 으로 정하면 한국어 링크로 와도 영어로 열렸음).
    // 영어 산 페이지(/en/m/)에서 왔으면 돌아갈 곳도 영어로(2026-10-21 홍TV님 "en/m 에서 갔더니 한글이고 돌아와도 한글")
    var EN = /[?&]lang=en\b/.test(location.search);
    /** 지금 말로 고르기 - T("출발", "Depart"). */
    function T(ko, en) { return EN ? en : ko; }
    if (EN && window.RF && RF.setLang) RF.setLang("en");   // course-kit 글(지도 출처 "Terrain:" 등)도 영어
    var EXIT = EN ? "en/m/" : "m/";        // 나가기 · 방 끝 뒤 갈 곳(2026-10-20 홍TV님 - 산 모음)
    if (EN) {   // 다른 코드가 화면 글을 읽고 쓰기 전에 data-en 으로 바꿔 둠
        document.documentElement.lang = "en";
        document.title = "routefly Hiking club room";
        if (window.RF && RF.applyEn) RF.applyEn(document);
        $("back").href = EXIT;
        $("back").textContent = "‹ Trails";   // 코스 모음(m/) - 영어 목록 제목 "Hiking · Walking · Cycling", 다른 화면의 "‹ Trails" 와 같게(2026-11-02 점검)
        if ($("fbLink")) { $("fbLink").href = "feedback.html?from=/party.html&lang=en"; $("fbLink").textContent = "📮 Feedback (English OK)"; }
    }
    var OFFICE_HOME = EN ? "party-office.html?lang=en" : "party-office.html";   // 사무실 화면(열쇠는 그 탭 · 기기에 남아 있어 # 없이 열림)
    // 사무실에서 연 방이면 위쪽 "뒤로" 는 사무실 화면으로(2026-11-02 홍TV님) - 방 자리는 그대로 두고 돌아감
    // 앞이 사무실이면 되돌아가고(방 기록을 빼서 사무실 ‹ 뒤로 가 방으로 돌아오지 않게), 아니면 이 방 기록을 사무실로 바꿈(쌓지 않음) - 아래 "‹ 사무실 화면으로" 도 같음
    function toOffice(e) {
        e.preventDefault();
        if (RFParty.officeNav("room", document.referrer, location.origin, history.length) === "back") history.back();
        else location.replace(OFFICE_HOME);
    }
    if ((RFParty.get() || {}).office) {
        $("back").href = OFFICE_HOME;
        $("back").textContent = T("‹ 사무실", "‹ Office");
        $("back").addEventListener("click", toOffice);
    } else {
        // 따라가기 · 3D 등 우리 화면에서 열었으면 "‹ 뒤로" 로 그 화면으로(2026-11-03 홍TV님 - "‹ 코스 모음" 이 나왔음)
        var FROM_KEY = "rf-party-from", BACK_KEY = "rf-party-from-back", saved = null, prevBack = null;
        try { saved = sessionStorage.getItem(FROM_KEY); prevBack = sessionStorage.getItem(BACK_KEY); } catch (e) {}
        var from = RFParty.roomFrom(document.referrer, location.origin, saved);
        var backOk = RFParty.roomBackOk(document.referrer, from, saved, prevBack);
        try {
            if (from) { sessionStorage.setItem(FROM_KEY, from); sessionStorage.setItem(BACK_KEY, backOk ? "1" : "0"); }
            else { sessionStorage.removeItem(FROM_KEY); sessionStorage.removeItem(BACK_KEY); }
        } catch (e) {}
        if (from) {
            $("back").href = from;
            $("back").textContent = T("‹ 뒤로", "‹ Back");   // 이름은 늘 "‹ 뒤로" - 연 화면(따라가기 등)으로(2026-11-03 홍TV님)
            $("back").addEventListener("click", function (e) {   // 바로 앞이 그 화면이면 되돌아가 기록을 쌓지 않음(따라가기 화면 자리 그대로)
                if (backOk && history.length > 1) { e.preventDefault(); history.back(); }
            });
        }
    }
    if ($("officeBack")) $("officeBack").querySelector("a").addEventListener("click", toOffice);
    /** 서버 · 오류 글(한국어)을 영어로 - 영어 화면만. 모르는 글은 한국어 그대로 + " (Korean message)". */
    var EN_MSG = [
        [/^이미 끝난 방입니다 - ([\s\S]*)$/, function (x, why) { return "This room has already ended - " + enMsg(why); }],
        [/방 코드를 찾지 못했습니다/, "Room code not found. Please check it with your leader."],
        [/회사 이름이 바뀌었습니다/, "The company name changed. Open this room again from the office screen."],
        [/사무실 링크가 바뀌었습니다/, "The office link changed. Enter with the new office link and open this room again."],
        [/(\d+)번은 인솔자 자리입니다/, "Seat $1 is the leader's seat. Please choose another seat."],
        [/방이 끝났거나 열쇠가 맞지 않습니다/, "This room has ended, or this phone's key no longer matches."],
        [/인원이 다 찼습니다\((\d+)명\)/, "This room is full ($1 people)."],
        [/(?:(\d+)호차 )?(\d+)번 자리는 이미 다른 분이 골랐습니다/, function (x, b, n) { return (b ? "Bus " + b + " seat " : "Seat ") + n + " is already taken. Please check your seat number."; }],
        [/(?:(\d+)호차 )?(\d+)번 자리는 이미 참가했습니다/, function (x, b, n) { return (b ? "Bus " + b + " seat " : "Seat ") + n + " already has a member."; }],
        [/(?:(\d+)호차 )?(\d+)번 자리에 참가한 사람이 없습니다/, function (x, b, n) { return "No one has joined " + (b ? "bus " + b + " seat " : "seat ") + n + "."; }],
        [/동의/, "You need to agree to share your location to join."],
        [/버스 탑승 QR 은 출발 1시간 전부터/, "The bus boarding QR works from 1 hour before departure. Scan it again on the bus."],   // 2026-11-22
        [/출발 때 탑승하지 않아/, "You weren't on the bus at departure, so you were dropped from this hike. Please contact your leader."],
        [/이미 출발한 방이라/, "This room has already departed, so you can't join. Please contact your leader."],
        [/인솔자만 지나온 길/, "Only leaders can see trails."],
        [/사무실은 보기만 합니다/, "The office is view-only. Tap ✏️ Turn on editing first."],   // 2026-11-02 홍TV님
        [/사무실 자리만 씁니다/, "Only the office seat can use this."],
        [/사무실 자리는 하산 탑승이 없습니다/, "The office seat has no return boarding."],
        [/인솔자만 좌석표/, "Only leaders can edit the seat map."],
        [/인솔자만 차량번호/, "Only leaders can set the plate number."],
        [/인솔자만 버스 자리/, "Only leaders can set where the bus is."],
        [/다른 사람은 인솔자만/, "Only leaders can change other members."],
        [/인솔자만 공지/, "Only the leader can post notices."],
        [/인솔자만 내보낼/, "Only the leader can remove members."],
        [/인솔자만 방을 끝낼/, "Only the leader can end the room."],
        [/인솔자만 출발/, "Only the leader can depart."],
        [/인솔자만/, "Only leaders can do this."],
        [/인솔자는 내보낼 수 없습니다/, "The leader can't be removed."],
        [/인솔자는 "방 끝내기"/, "The leader closes the room with \"End room\"."],
        [/하루에 만들 수 있는 방 수/, "You've reached today's limit for new rooms. Please try again tomorrow."],
        [/지금은 방을 더 만들 수 없습니다/, "Can't make more rooms right now. Please try again shortly."],
        [/방 코드를 너무 많이 틀렸습니다/, "Too many wrong room codes. Please try again in 10 minutes."],
        [/참가를 너무 많이/, "Too many joins from one place. Please try again in 1 hour."],
        [/산행 이름을 적어/, "Please enter a hike name."],
        [/회사 이름을 적어/, "Please enter the company name."],
        [/이름을 적어/, "Please enter your name."],
        [/명단에 "(.+)" 이\(가\) (\d+)명 있습니다/, "There are $2 people named \"$1\" on the list. Please also choose your seat number."],
        [/명단을 읽지 못했습니다/, "Couldn't read the list. Type names (and seat numbers), e.g. \"Kim 5 Lee 6\"."],
        [/^(.+): (\d+)호차 (\d+)번이 명단에 두 번/, "$1: bus $2 seat $3 appears twice in the list."],
        [/^(.+): (\d+)번이 명단에 두 번/, "$1: seat $2 appears twice in the list."],
        [/출발은 오늘부터 30일/, "Departure must be within 30 days from today."],
        [/하산 마감은 출발보다 뒤/, "The descent deadline must be after departure."],
        [/하산 마감은 지금부터 35일/, "The descent deadline must be within 35 days from now."],
        [/5일 안으로/, "The descent deadline must be within 5 days of departure (up to 4 days)."],
        [/좌석 번호는 1 ~ (\d+)/, "Seat number must be 1 to $1."],
        [/좌석 수는 0 ~ (\d+)/, "Seats must be 0 to $1."],
        [/차량은 1 ~ (\d+)/, "Buses must be 1 to $1."],
        [/호차는 1 ~ (\d+)/, "Bus number must be 1 to $1."],
        [/차량번호는/, "Write the plate number in numbers and Korean letters (e.g. 12가 3456)."],
        [/위치가 올바르지 않습니다/, "Invalid location."],
        [/시각이 올바르지 않습니다/, "Invalid time."],
        [/인솔자가 이 방에서 내보냈습니다/, "The leader removed you from this room. If this is a mistake, contact your leader."],
        [/인솔자가 산행을 취소했습니다/, "The leader cancelled the hike."],
        [/인솔자가 방을 끝냈습니다/, "The leader ended the room. Thanks for hiking!"],
        [/산행 시간이 지나 방이 끝났습니다/, "The hike time is over, so the room has ended."],
        [/준비 중/, "Hiking club rooms are not open yet."],
        [/(\d+)번은 인솔자 자리입니다/, "Seat $1 is a leader's seat. Please choose another seat."],
        [/인솔자는 내보낼 수 없습니다/, "Leaders can't be removed (other leaders can leave on their own)."],
        [/출발한 뒤에는 자리를 인솔자가/, "After departure, the leader moves seats on the seat map."],
        [/자리는 산행 회원만/, "Only hiking members pick seats."],
        [/산행 회원만/, "Only hiking members can use this."],
        [/이미 나간 사람입니다/, "That person has already left."],
        [/그 회원을 찾지 못했습니다/, "Member not found."],
        [/없는 좌석입니다/, "No such seat."],
        [/탑승지를 골라/, "Please choose a pickup point."],
        [/역할을 골라/, "Please choose a role."],
        [/요청을 읽지 못했습니다/, "Couldn't read the request."],
        [/모르는 표시입니다/, "Unknown mark."],
        [/없는 주소입니다/, "Unknown address."],
        [/방이 끝났습니다/, "The room has ended."],
        // 2026-11-22 산악회 점검 - 영어가 없어 "(Korean message)" 로 나오던 글
        [/1분 뒤에 다시 보내/, "Please wait 1 minute before sending again."],
        [/SOS 를 켠 회원이 있어 방을 끝낼 수 없습니다/, "A member has SOS on, so the room can't end. Find that member or confirm they're back on the bus first."],
        [/보낼 말을 적어/, "Please write a message."],
        [/보조 인솔자 자리가 다 찼습니다\(차량 (\d+)대/, "All assistant leader spots are taken (one per bus - $1). Please check with the main leader."],
        [/사무실 자리는 보기만 합니다/, "The office seat is view-only."],
        [/이 방은 (\d+)명까지입니다/, "This room holds up to $1 people."],
        [/이미 산행을 시작했습니다/, "The hike has already started."],
        [/인솔자 연락처를 적어/, "Please enter the leader's phone number (members call it from the mountain)."],
        [/인솔자 자신은 내보낼 수 없습니다/, "You can't remove yourself."],
        [/내보낸 기기라 2시간/, "The leader removed this device, so it can't rejoin for 2 hours. If this is a mistake, contact your leader."],
        [/인솔자는 "공지"/, "Leaders send messages with \"Notice\"."],
        [/주 인솔자가 없는 방입니다/, "This room has no main leader."],
        [/지금은 하차 안내가 없습니다/, "There is no drop-off notice right now."],
        [/하차 지점을 골라/, "Please choose a drop-off point."],
        [/회사 사무실은 내보낼 수 없습니다/, "The company office can't be removed."],
        [/방은 주 인솔자\(또는 회사 사무실\)만 끝냅니다/, "Only the main leader (or the company office) can end the room."],
        [/회사 코드를 찾지 못했습니다/, "Company code not found. Please check it with the company."],
        [/이 회사의 방이 아(?:니거나|닙니다)/, "This room isn't this company's, or it has already ended."],
        [/^오류 (\d+)$/, "Error $1"]
    ];
    function enMsg(m) {
        if (!EN || m == null) return m;
        var t = String(m);
        if (!/[가-힣]/.test(t)) return t;   // 이미 영어(브라우저 오류 글 등)
        for (var i = 0; i < EN_MSG.length; i++) {
            var mm = t.match(EN_MSG[i][0]), e = EN_MSG[i][1];
            if (mm) return typeof e === "function" ? e.apply(null, mm) : e.replace(/\$(\d)/g, function (x, k) { return mm[+k] || ""; });
        }
        return t + " (Korean message)";
    }
    var DAYS = T(["일", "월", "화", "수", "목", "금", "토"], ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]);
    var map = null, marks = {}, state = null, watch = null, pollTimer = null, aliveTimer = null, lastPos = null;

    /** 지금 위치로 fn(lat, lon, acc) - 2분 안에 받은 위치가 있으면 바로, 없으면 새로 받음. */
    function here(fn) {
        if (lastPos && Date.now() - lastPos.t < 120000) { fn(lastPos.lat, lastPos.lon, lastPos.acc); return; }
        if (!navigator.geolocation) { roomMsg(T("이 기기는 위치를 쓸 수 없습니다.", "This device can't use location.")); return; }
        navigator.geolocation.getCurrentPosition(function (pos) { fn(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy); },
            function () { roomMsg(T("위치를 받지 못했습니다. 위치 권한을 켜 주세요.", "Couldn't get your location. Please allow location access.")); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    }

    function esc(s) {
        return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]; });
    }
    function msg(t) { $("msg").textContent = t || ""; }
    function roomMsg(t) { $("roomMsg").textContent = t || ""; }
    function show(id) { ["closed", "start", "room"].forEach(function (x) { $(x).hidden = x !== id; }); }
    function agoText(s) {
        if (s == null) return T("아직 없음", "none yet");
        if (s < 60) return T("방금", "just now");
        if (s < 3600) return Math.floor(s / 60) + T("분 전", " min ago");
        return Math.floor(s / 3600) + T("시간 ", "h ") + Math.floor(s % 3600 / 60) + T("분 전", " min ago");
    }
    function two(n) { return ("0" + n).slice(-2); }
    function clock(ms) { var d = new Date(ms + 9 * 3600000); return two(d.getUTCHours()) + ":" + two(d.getUTCMinutes()); }   // 한국 시간(출발 · 하산 시각은 한국 시간으로 정함 - 2026-11-02 홍TV님 점검)
    /** "10/23(금) 23:20" · 영어 "Fri 10/23 23:20" */
    function when(ms) { var d = new Date(ms + 9 * 3600000); return EN ? DAYS[d.getUTCDay()] + " " + (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + " " + clock(ms) : (d.getUTCMonth() + 1) + "/" + d.getUTCDate() + "(" + DAYS[d.getUTCDay()] + ") " + clock(ms); }   // 한국 날짜
    function left(ms, now) {
        var m = Math.round((ms - now) / 60000), a = Math.abs(m);
        var t = (a >= 1440 ? Math.floor(a / 1440) + T("일 ", "d ") : "") + (a >= 60 ? Math.floor(a % 1440 / 60) + T("시간 ", "h ") : "") + (a % 60) + T("분", " min");
        return m >= 0 ? t + T(" 남음", " left") : "<span style=\"color:var(--red)\">" + t + T(" 지남", " overdue") + "</span>";
    }
    /** 하산 마감이 지난 방 - 언제 저절로 끝나는지. */
    function overText(s) {
        return "<span style=\"color:var(--red)\">" + T("하산 마감(" + when(s.endAt) + ")이 지났습니다", "Descent deadline (" + when(s.endAt) + ") has passed") + "</span>"
            + (s.closesAt ? " · " + T(when(s.closesAt) + "에 방이 저절로 끝나고 위치가 지워집니다", "the room closes and locations are deleted at " + when(s.closesAt)) : "")
            + (s.keptFor === "sos" ? T(" (🆘 SOS 가 켜져 있어 하산 마감 24시간 뒤까지 남김)", " (🆘 SOS is on, so it stays until 24 hours after the deadline)")
                : s.keptFor === "notDown" ? T(" (⚠ 하산 확인이 안 된 회원이 있어 하산 마감 24시간 뒤까지 남김 - 모두 확인하면 6시간 뒤)", " (⚠ Some members aren't confirmed down, so it stays until 24 hours after the deadline - 6 hours once everyone is confirmed)") : "");   // 서버 keptFor(2026-11-02 홍TV님 점검)
    }
    /** 호차 - 차가 한 대면 빈 글(단풍철 여러 대 - 2026-10-20 홍TV님). */
    function busLabel(s, bus) { return s && s.buses > 1 ? T(bus + "호차 ", "Bus " + bus + " ") : ""; }
    /** "2호차 21번" · 영어 "Bus 2 seat 21" / "Seat 21". */
    function seatName(s, bus, seat) { return T(busLabel(s, bus) + seat + "번", (busLabel(s, bus) ? busLabel(s, bus) + "seat " : "Seat ") + seat); }
    function seatText(s, m) { return m.seat ? (s.buses > 1 ? m.bus + "-" : "") + m.seat : "-"; }
    /** 차량번호 - "2호차 경기71바5678" 들(없으면 빈 글). */
    function plateOf(s, bus) { return (s.plates || [])[bus - 1] || ""; }
    function platesText(s) {
        var out = [];
        for (var b = 1; b <= (s.buses || 1); b++) if (plateOf(s, b)) out.push(busLabel(s, b) + plateOf(s, b));
        return out.join(" · ");
    }
    function tel(phone) { return phone ? " <a class=\"tel\" href=\"tel:" + esc(phone.replace(/[^0-9+]/g, "")) + "\">☎ " + esc(phone) + "</a>" : ""; }
    /** 인원 - "산행 12명" */
    function headcount(s) {
        return T("산행 <b>" + s.hikers + "</b>명", "Hikers <b>" + s.hikers + "</b>");
    }
    /** 방 소개 카드(참가 전 · 방 위 칸이 같이 씀). */
    function aboutHtml(s) {
        var lines = ["<b>" + esc(s.name) + "</b> · " + T("방 코드", "Room code") + " <b id=\"code\">" + esc(s.code) + "</b>"];
        if (s.departAt) lines.push("🚌 " + T("출발", "Departs") + " <b>" + when(s.departAt) + "</b>" + (s.endAt ? " · " + T("하산 마감", "Descent deadline") + " <b>" + when(s.endAt) + "</b>" : ""));
        if (s.leaderName || s.leaderPhone) lines.push("🧭 " + T("인솔자", "Leader") + " <b>" + esc(s.leaderName || "") + "</b>" + tel(s.leaderPhone));
        if (platesText(s)) lines.push("🚌 " + T("차량", "Bus") + " <b>" + esc(platesText(s)) + "</b>");
        lines.push(headcount(s) + (s.buses > 1 ? T(" · 차 " + s.buses + "대", " · " + s.buses + " buses") : "") + ((s.stops || []).length ? T(" · 탑승지 ", " · Pickup: ") + s.stops.map(function (x) { return esc(stopLabel(s, x)); }).join(" · ") : ""));
        return lines.join("<br>");
    }

    // ------------------------------------------------------------------ 처음 화면

    /**
     * 안드로이드 브라우저(특히 카톡 · 네이버 · 밴드 안 브라우저 - 앱 링크가 안 걸림)로 참가 링크를 열었으면 "routefly 앱으로 열기" 단추.
     * intent: 주소 - 앱이 있으면 앱(MainActivity.openLink), 없으면 S.browser_fallback_url 로 이 화면에 그대로(&web=1 - 단추 숨김). 2026-10-20 PC 제안.
     */
    // 앱을 플레이스토어에 올리기 전에는 크롬, 올린 뒤에는 앱으로(2026-10-24 홍TV님) - 서버 설정 app.released=true 일 때만 "앱으로" 단추
    var appReleased = false;
    // 앱 받는 곳 - js/app-store.js 한 곳(2026-11-10 원스토어 출시, 플레이스토어에 올리면 거기만 바꿈)
    var STORE_URL = window.RFAppStore.url;
    function canAppOpen() { return appReleased && /Android/i.test(navigator.userAgent) && !window.Capacitor && q.get("web") !== "1" && location.hostname === "routefly.kr"; }
    /** intent: 주소 - token 이 있으면 앱에 넘겨(S.rf_token → MainActivity 가 #t= 로) 같은 사람으로 이어 감(다시 참가하면 명단에 두 번). */
    function appIntent(code, token) {
        var back = STORE_URL;   // 앱이 없으면 설치 화면으로(원스토어)
        return "intent://" + location.host + location.pathname + "?c=" + encodeURIComponent(code) + "#Intent;scheme=https;package=kr.routefly.app;"
            + (token ? "S.rf_token=" + encodeURIComponent(token) + ";" : "") + "S.browser_fallback_url=" + encodeURIComponent(back) + ";end";
    }
    // 앱으로 열기 · 옮기기를 누른 뒤 이 브라우저(카톡) 화면 안내(2026-10-20 홍TV님 - 카톡과 앱에 같은 화면이 둘 떠 헷갈림).
    // 앱이 없으면 S.browser_fallback_url(&web=1)로 이 화면이 다시 열리므로 그대로 쓰면 됨
    $("appOpenBtn").addEventListener("click", function () {
        $("appOpen").querySelector("p").textContent = T("📱 앱이 열렸으면 앱에서 참가하세요. 이 카톡 화면은 닫으셔도 됩니다. (앱이 없으면 아래에서 그대로 참가)", "📱 If the app opened, join there. You can close this KakaoTalk screen. (No app? Just join below.)");
    });
    function appOpen() {
        if (!canAppOpen()) return;
        $("appOpenBtn").href = appIntent(q.get("c"), null);
        $("appStore").href = STORE_URL;
        $("appOpen").hidden = false;
    }
    /** 앱이 #t=열쇠 로 열렸으면 그 사람으로 이어 받음(MainActivity.openLink) - 주소에서 바로 지움. */
    function takeToken() {
        var m = /^#t=([A-Za-z0-9_-]{16,64})$/.exec(location.hash || "");
        if (!m) return null;
        try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* 그대로 */ }
        // 앱 안에서만 받고, 누구로 이어지는지 묻고 받음(2026-10-21 점검 - 남의 열쇠를 실은 링크로 내 위치가 엉뚱한 방에 가지 않게)
        if (!window.Capacitor) return null;
        return RFParty.post("view", { token: m[1] }).then(function (j) {
            var cur = RFParty.get();
            return ask(T("카톡 등에서 참가한 산악회 방을 이 앱으로 이어 갈까요?\n방: ", "Continue in this app the hiking club room you joined in KakaoTalk etc.?\nRoom: ") + j.name + T("\n별명: ", "\nNickname: ") + j.nick
                + (cur && cur.code !== j.code ? T("\n(지금 이 앱의 다른 방 \"" + (cur.name || cur.code) + "\" 대신)", "\n(instead of the other room \"" + (cur.name || cur.code) + "\" in this app)") : ""), { ok: T("이어 가기", "Continue") }).then(function (ok) {
                if (!ok) throw new Error(T("앱으로 옮기기를 그만두었습니다.", "Stopped moving to the app."));
                RFParty.set({ code: j.code, token: m[1], role: j.role, name: j.name });
                return j;
            });
        });
    }

    // 공동 인솔자(회사 관계자 · 다른 버스 인솔자 - 공동 인솔자 코드) · 링크 없이 코드만 받은 회원 - 아래 한 줄로 참가 칸을 엶(2026-10-26 홍TV님 - 그냥 열면 방 만들기만)
    $("joinShow").addEventListener("click", function (e) {
        e.preventDefault();
        $("joinShowRow").hidden = true;
        $("mkSec").hidden = $("officeGo").hidden = true;   // 참가할 사람에게는 참가 칸만(링크로 온 회원과 같게) - 방 만들기는 위 한 줄로(2026-10-26 PC)
        $("mkShowRow").hidden = false;
        $("joinSec").hidden = false;
        $("joinSec").scrollIntoView({ behavior: "smooth", block: "start" });
        $("joinCode").focus();
    });
    // "인솔자이신가요? 방 만들기" - 첫 화면으로(방 만들기 + 맨 위 "공동 인솔자 · 방 코드로 참가", 참가 칸은 숨김 - 2026-10-27 홍TV님)
    $("mkShow").addEventListener("click", function (e) {
        e.preventDefault();
        $("mkShowRow").hidden = true;
        $("joinSec").hidden = true;
        $("joinShowRow").hidden = false;
        $("mkSec").hidden = $("officeGo").hidden = false;
        window.scrollTo(0, 0);
    });

    function start() {
        fetch("api/party/status", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (s) {
            if (!s.enabled) { show("closed"); return; }
            appReleased = !!s.app;
            var taken = takeToken();
            if (taken) { taken.then(function (j) { enterRoom(j); }).catch(function (e) { msg(enMsg(e.message)); if (RFParty.get()) enterRoom(); else show("start"); }); return; }
            var cur = RFParty.get(), want = (q.get("c") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
            if (cur && (want.length === 6 || want.length === 10) && cur.code && want !== cur.code) {   // 다른 방 참가 링크(2026-10-21 PC: 예전 시험 방이 그대로 열렸음)
                if (cur.role === "lead") {
                    say(T("인솔자로 있는 방(" + cur.code + ")이 있습니다. 링크의 방(" + want + ")에 참가하려면 지금 방에서 \"방 끝내기\"를 한 뒤 링크를 다시 누르세요.",
                        "You are the leader of room " + cur.code + ". To join room " + want + " from the link, tap \"End room\" in your current room first, then open the link again."));
                    enterRoom();
                    return;
                }
                ask(T("다른 방(" + want + ") 참가 링크입니다.\n지금 방(" + (cur.name || cur.code) + ")에서 나가고 그 방으로 갈까요?",
                    "This link is for another room (" + want + ").\nLeave your current room (" + (cur.name || cur.code) + ") and go there?"), { ok: T("그 방으로", "Go there"), cancel: T("지금 방에 있기", "Stay here") }).then(function (ok) {
                    // 지금 방 나가기는 서버가 받았거나 방이 끝났을 때만(2026-11-22 산악회 점검 - 연결이 없으면 폰만 잊고 서버는 위치를 계속 보였음)
                    if (ok) RFParty.post("leave", { token: cur.token }).then(function () { RFParty.clear(); start(); }, function (e) {
                        if (e && (e.ended || e.status === 410)) { RFParty.clear(); start(); }
                        else say(T("연결이 안 돼 지금 방에서 나가지 못했습니다. 신호가 잡히면 링크를 다시 눌러 주세요.", "No connection - could not leave your current room. Open the link again when you have signal.")).then(enterRoom);
                    });
                    else enterRoom();
                });
                return;
            }
            // 이미 참가한 폰으로 버스 안 QR · NFC(&on=1)를 찍음 - 출발 탑승(2026-10-27 홍TV님 - "버스 탔어요" 단추 대신)
            // 출발 1시간 전 전이면 서버가 막음 - 그 글을 알림(2026-11-22 홍TV님). 방이 끝났으면 방 화면이 알림
            if (cur && cur.role !== "lead" && q.get("on") === "1") { RFParty.post("board", { token: cur.token }).then(enterRoom, function (er) { (er && !er.ended && /1시간 전부터/.test(er.message || "") ? say(enMsg(er.message)) : Promise.resolve()).then(enterRoom); }); return; }
            if (cur) { enterRoom(); return; }
            show("start");
            if (q.get("c")) { appOpen(); $("mkSec").hidden = $("officeGo").hidden = true; $("mkShowRow").hidden = false; $("joinSec").hidden = false; $("joinShowRow").hidden = true; }
            if (q.get("c")) { $("joinCode").value = q.get("c").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10); loadInfo(); }
            try { $("joinNick").value = localStorage.getItem("rf-party-nick") || ""; } catch (e) { /* 없음 */ }
            var t = new Date(Date.now() + 86400000);   // 출발 날짜 - 내일로 두고 고치게
            $("mkDate").value = dayText(t);
        }).catch(function () {
            // 산속 · 약한 신호 - 이미 들어간 방이 있으면 그 방 화면으로(저절로 다시 받음). 2026-10-22 점검: "서비스 닫힘" 처럼 보였음
            if (RFParty.get()) { enterRoom(); netBad(); return; }
            show("closed"); $("closed").querySelector("p").textContent = T("서버에 닿지 않습니다. 인터넷 연결을 확인해 주세요.", "Can't reach the server. Please check your internet connection.");
        });
    }

    /** 방 코드 6글자를 적으면 방 소개 · 좌석 · 탑승지(이미 찬 자리는 고를 수 없게). */
    var infoFor = null;
    function loadInfo() {
        var code = $("joinCode").value.trim().toUpperCase();
        if ((code.length !== 6 && code.length !== 10) || code === infoFor) return;   // 회원 방 코드 6글자 · 보조 인솔자 코드 10글자(2026-10-28)
        infoFor = code;
        RFParty.post("info", { code: code }).then(function (j) {
            if ($("joinCode").value.trim().toUpperCase() !== code) return;   // 그 사이 코드를 고침 - 늦게 온 옛 답은 버림
            joinErr("");
            $("joinCard").hidden = false;
            $("joinCard").innerHTML = aboutHtml(j);
            joinInfo = j;
            $("joinSeatBox").hidden = !(j.seats > 0 || (j.stops || []).length || j.buses > 1);
            busOptions($("joinBus"), j.buses, 1);
            $("joinBusBox").hidden = !(j.buses > 1);
            seatOptions($("joinSeat"), seatsOf(j, 1), j.taken, null, T("고르기", "Choose"), 1, j.booked);
            stopOptions($("joinStop"), j.stops, null, T("고르기", "Choose"), j);
            dropOptions($("joinDrop"), j.drops, null);
            pickOptions($("joinPickup"), j, null);
            $("joinPickupBox").hidden = !(j.pickups || []).length || !!j.leadInvite;
            $("joinDropBox").hidden = !(j.drops || []).length || !!j.leadInvite;
            roleChanged();   // 역할은 코드가 정함 - 공동 인솔자 코드면 인솔자, 방 코드면 산행(2026-10-27)
            if (j.meInvite) $("joinNick").value = j.leaderName || T("인솔자", "Leader");   // 주 인솔자 내 폰 - 같은 사람(이 기기에 남은 옛 이름 대신, 10-28 PC)
            if (j.departed && !j.leadInvite) joinErr(T("이미 출발한 방이라 산행 회원은 새로 참가할 수 없습니다. 인솔자에게 연락해 주세요.", "This room has already departed, so new hikers can't join. Please contact your leader."));
        }).catch(function (e) { if ($("joinCode").value.trim().toUpperCase() !== code) return; infoFor = null; $("joinCard").hidden = true; $("joinSeatBox").hidden = true; joinErr(enMsg(e.message), $("joinCode")); });
    }
    $("joinCode").addEventListener("input", loadInfo);
    var joinInfo = null;
    $("joinBus").addEventListener("change", function () { if (joinInfo) seatOptions($("joinSeat"), seatsOf(joinInfo, +$("joinBus").value), joinInfo.taken, null, T("고르기", "Choose"), +$("joinBus").value, joinInfo.booked); });
    /** 공동 인솔자는 좌석 · 탑승지 없음. */
    function roleChanged() {
        var drv = !!(joinInfo && joinInfo.leadInvite);
        $("joinSeat").parentNode.hidden = drv || !(joinInfo && seatsOf(joinInfo, +$("joinBus").value || 1) > 0);
        $("joinStop").parentNode.hidden = drv || !(joinInfo && (joinInfo.stops || []).length);
    }

    /** 참가하기 안내 - 단추 바로 밑(아래 msg 는 방 만들기 밑이라 화면 밖이었음 - 2026-10-20 홍TV님 "코드 없이 누르면 안 움직임"). el - 빨간 테두리 · 그 칸으로. */
    function joinErr(t, el) {
        $("joinMsg").textContent = t || "";
        Array.prototype.forEach.call(document.querySelectorAll("#joinBox .bad"), function (x) { x.classList.remove("bad"); });
        if (el) { el.classList.add("bad"); el.focus(); el.scrollIntoView({ block: "center", behavior: "smooth" }); }
    }
    $("joinBtn").addEventListener("click", function () {
        var code = $("joinCode").value.trim().toUpperCase(), nick = $("joinNick").value.trim();
        var role = joinInfo && joinInfo.leadInvite ? "lead" : "hiker";   // 서버가 코드로 다시 정함
        if (code.length !== 6 && code.length !== 10) { joinErr(T("방 코드 6글자를 적어 주세요(보조 인솔자는 10글자). 인솔자가 보낸 카톡 · 문자의 링크를 누르면 저절로 채워집니다.", "Please enter the 6-letter room code (assistant leaders: 10). Opening the link your leader sent (KakaoTalk · text) fills it in."), $("joinCode")); return; }
        if (!nick) { joinErr(T("이름을 적어 주세요.", "Please enter your name."), $("joinNick")); return; }
        if (!$("joinAgree").checked) { joinErr(T("위치 제공에 동의해야 참가할 수 있습니다(위 네모 칸 체크).", "You need to agree to share your location to join (tick the box above)."), $("joinAgree").parentNode); return; }
        joinErr("");
        var seatOn = !$("joinSeatBox").hidden && !$("joinSeat").parentNode.hidden, stopOn = !$("joinSeatBox").hidden && !$("joinStop").parentNode.hidden;
        var seat = seatOn && $("joinSeat").value ? +$("joinSeat").value : null, stop = stopOn && $("joinStop").value ? $("joinStop").value : null;
        $("joinBtn").disabled = true;
        var bus = !$("joinBusBox").hidden ? +$("joinBus").value : 1;
        RFParty.post("join", { code: code, nick: nick, role: role, bus: bus, seat: role === "hiker" ? seat : null, stop: role === "hiker" ? stop : null, drop: $("joinDropBox").hidden ? null : $("joinDrop").value, pickup: $("joinPickupBox").hidden ? null : $("joinPickup").value, onBus: q.get("on") === "1", agree: true }).then(function (j) {
            try { localStorage.setItem("rf-party-nick", nick); } catch (e) { /* 이번만 */ }
            RFParty.set({ code: j.code, token: j.token, role: j.role, name: j.name });
            (j.boardEarly ? say(enMsg(j.boardEarly)) : Promise.resolve()).then(function () { enterRoom(j); });   // 출발 1시간 전 전에 찍은 버스 QR - 참가만 됨
        }).catch(function (e) { joinErr(enMsg(e.message)); }).finally(function () { $("joinBtn").disabled = false; });
    });

    /** 차량 수만큼 호차마다 좌석 수 · 차량번호 칸(2026-10-27 홍TV님 - 1호차 45인승 · 2호차 28인승처럼 차마다 다름). */
    function plateInputs() {
        var n = Math.max(1, Math.min(8, +$("mkBuses").value || 1)), box = $("mkPlates");
        var keepP = Array.prototype.map.call(box.querySelectorAll(".mkPlate"), function (x) { return x.value; });
        var keepS = Array.prototype.map.call(box.querySelectorAll(".mkSeat"), function (x) { return x.value; });
        var h = "";
        for (var b = 1; b <= n; b++) {
            var bn = n > 1 ? T(b + "호차 ", "Bus " + b + " ") : "";
            h += "<div><label for=\"mkSeat" + b + "\">" + bn + T("좌석", "seats") + "</label><input id=\"mkSeat" + b + "\" class=\"mkSeat\" type=\"number\" min=\"0\" max=\"60\" inputmode=\"numeric\" value=\""
                + esc(keepS[b - 1] != null ? keepS[b - 1] : keepS.length ? keepS[keepS.length - 1] : "28") + "\"></div>"
                + "<div><label for=\"mkPlate" + b + "\">" + bn + T("차량번호", "plate") + "</label><input id=\"mkPlate" + b + "\" class=\"mkPlate\" type=\"text\" maxlength=\"12\" placeholder=\""
                + T("예: 12가3456", "e.g. 12가3456") + "\" value=\"" + esc(keepP[b - 1] || "") + "\"></div>";
        }
        box.innerHTML = h;
    }
    $("mkBuses").addEventListener("input", plateInputs);
    plateInputs();

    /** 날짜 · 시각 숫자 칸(폰 달력 · 시계 창 대신) - 칸을 떠나면 "10/22(목)" · "07:00" 으로 바꿔 보여 줌. */
    function dayText(d) { return (d.getMonth() + 1) + "/" + d.getDate() + T("", " ") + "(" + DAYS[d.getDay()] + ")"; }   // 영어 "10/22 (Thu)" - parseDay 가 ( ) 를 떼고 읽음
    function timeText(hm) { return two(hm[0]) + ":" + two(hm[1]); }
    /** 틀린 칸 바로 밑에 빨간 안내(2026-10-20 PC: 아래 msg 는 화면 밖이라 안 보였음). text 가 없으면 지움. */
    function fieldErr(input, text) {
        var row = input.closest(".two") || input, box = row.nextElementSibling;
        if (!box || !box.classList.contains("fieldMsg")) { box = document.createElement("div"); box.className = "fieldMsg"; row.parentNode.insertBefore(box, row.nextSibling); }
        var prev = input.getAttribute("data-err");
        if (!text && prev && $("msg").textContent === prev) msg("");
        input.classList.toggle("bad", !!text);
        input.setAttribute("data-err", text || "");
        var all = row.querySelectorAll ? Array.prototype.map.call(row.querySelectorAll("[data-err]"), function (x) { return x.getAttribute("data-err"); }).filter(Boolean) : [];
        box.textContent = all.length ? all.join(" ") : (text || "");
        if (text) msg(text);
        return false;
    }
    var DAY_ERR = T("출발 날짜를 숫자로 적어 주세요(예: 10월 22일 → 1022).", "Enter the departure date as numbers (e.g. Oct 22 → 1022)."),
        // 시각 안내는 한 꼴 "예: 07:00"(0700 도 받음 - 2026-11-03 홍TV님 점검: 0700 과 23:20 이 섞여 있었음)
        TIME_ERR = { mkTime: T("출발 시각을 적어 주세요(예: 07:00).", "Enter the departure time (e.g. 07:00)."),
            mkEnd: T("하산 마감 시각을 적어 주세요(예: 16:00).", "Enter the descent deadline (e.g. 16:00).") };
    $("mkDate").addEventListener("blur", function () { restoreOnBlur(this); var d = RFParty.parseDay(this.value, Date.now()); if (d) this.value = dayText(d); fieldErr(this, d || !this.value.trim() ? "" : DAY_ERR); });
    // 누르면 칸을 비우고 이전 값은 흐린 글씨로(2026-10-20): 글자를 골라 두면 폰이 "잘라내기 · 복사 · 붙여넣기" 를 띄웠고,
    // 숫자만 남기면(1021) 새로 친 숫자가 뒤에 붙어 10211022 가 됐음. 아무것도 안 치고 나가면 이전 값으로 돌아감(blur)
    function digitsOnFocus() {
        if (!this.getAttribute("data-ph")) this.setAttribute("data-ph", this.placeholder);
        if (this.value.trim()) { this.setAttribute("data-prev", this.value); this.placeholder = this.value; this.value = ""; }
    }
    function restoreOnBlur(input) {
        if (!input.value.trim() && input.getAttribute("data-prev")) input.value = input.getAttribute("data-prev");
        input.removeAttribute("data-prev");
        if (input.getAttribute("data-ph")) input.placeholder = input.getAttribute("data-ph");
    }
    $("mkDate").addEventListener("focus", digitsOnFocus);
    $("mkPhone").addEventListener("blur", function () { this.value = RFParty.dashes(this.value); });   // 01000000000 → 010-0000-0000(2026-10-21 홍TV님)
    $("mkNights").addEventListener("change", function () { $("mkEndLabel").textContent = +this.value ? T("하산 마감(마지막 날)", "Descent deadline (last day)") : T("하산 마감", "Descent deadline"); });
    ["mkTime", "mkEnd"].forEach(function (id) {
        $(id).addEventListener("blur", function () { restoreOnBlur(this); var hm = RFParty.parseTime(this.value); if (hm) this.value = timeText(hm); fieldErr(this, hm || !this.value.trim() ? "" : TIME_ERR[id]); });
        $(id).addEventListener("focus", digitsOnFocus);
    });

    /**
     * 한국 시간 [년, 월, 일] + days 일의 [시, 분] → ms(2026-11-03 홍TV님 점검: 폰 시간대로 셈해 해외 · 시간대가 다른 폰에서 만든 방의 출발 · 하산 마감이
     * 화면(한국 시간 clock · when)과 어긋났음).
     */
    function kstAt(dp, days, hm) { return Date.UTC(+dp[0], +dp[1] - 1, +dp[2] + days, +hm[0], +hm[1]) - 9 * 3600000; }

    $("mkBtn").addEventListener("click", function () {
        var name = $("mkName").value.trim();
        if (!name) { msg(T("산행 이름을 적어 주세요.", "Please enter a hike name.")); return; }
        if (!/\d{3,}/.test($("mkPhone").value)) { fieldErr($("mkPhone"), T("인솔자 연락처를 적어 주세요(회원이 산에서 인솔자에게 전화할 때 씁니다).", "Please enter the leader's phone (members call it from the mountain).")); $("mkPhone").focus(); return; }
        var day = RFParty.parseDay($("mkDate").value, Date.now()), tp = RFParty.parseTime($("mkTime").value);
        if (!day) { fieldErr($("mkDate"), DAY_ERR); $("mkDate").focus(); return; }
        if (!tp) { fieldErr($("mkTime"), TIME_ERR.mkTime); $("mkTime").focus(); return; }
        var dp = [day.getFullYear(), day.getMonth() + 1, day.getDate()];
        var depart = kstAt(dp, 0, tp), endAt = 0;
        var nights = +$("mkNights").value || 0;   // 1박 2일 · 2박 3일 · 3박 4일(2026-10-21 홍TV님 - 지리산 · 설악산 종주)
        if (nights && !$("mkEnd").value.trim()) { fieldErr($("mkEnd"), T("여러 날 산행은 마지막 날 하산 마감 시각을 적어 주세요(예: 16:00).", "For a multi-day hike, enter the descent deadline on the last day (e.g. 16:00).")); $("mkEnd").focus(); return; }
        if ($("mkEnd").value.trim()) {   // 하산 마감 - 당일은 출발 날 그 시각(출발보다 이르면 다음 날 - 무박), 여러 날은 출발 날 + n 일 그 시각
            var ep = RFParty.parseTime($("mkEnd").value);
            if (!ep) { fieldErr($("mkEnd"), TIME_ERR.mkEnd); $("mkEnd").focus(); return; }
            endAt = kstAt(dp, nights, ep);
            if (endAt <= depart) endAt += 86400000;
        }
        var seatsIn = Array.prototype.map.call(document.querySelectorAll("#mkPlates .mkSeat"), function (x) { return Math.max(0, Math.min(60, +x.value || 0)); });
        $("mkBtn").disabled = true;
        RFParty.post("create", { name: name, departAt: depart, endAt: endAt, 
            leaderName: $("mkLead").value.trim(), leaderPhone: RFParty.dashes($("mkPhone").value), office: $("mkOffice").value.trim().toUpperCase(),
            plates: Array.prototype.map.call(document.querySelectorAll("#mkPlates .mkPlate"), function (x) { return x.value.trim(); }),
            busSeats: seatsIn, seats: Math.max.apply(null, seatsIn.concat([0])),
            buses: Math.max(1, Math.min(8, +$("mkBuses").value || 1)), stops: $("mkStops").value, drops: $("mkDrops").value, pickups: $("mkPickups").value, home: $("mkHome").value }).then(function (j) {
            RFParty.set({ code: j.code, token: j.token, role: "lead", name: j.name });
            enterRoom(j);
            roomMsg(T("방을 만들었습니다. 아래 참가 링크를 예약한 회원에게 카톡 · 문자로 보내세요.", "Room created. Send the join link below to your members by KakaoTalk or text."));
        }).catch(function (e) { msg(enMsg(e.message)); }).finally(function () { $("mkBtn").disabled = false; });
    });

    // ------------------------------------------------------------------ 방 화면

    // 큰 글씨 확인 창(rf-dialog.js, 2026-10-28 접근성 - 인솔자는 버스 · 산에서 서서 누름). 없으면 브라우저 창
    var D = window.RFDialog;
    function say(t) { if (D) return D.alert(t); alert(t); return Promise.resolve(); }
    function ask(t, o) { return D ? D.confirm(t, o) : Promise.resolve(confirm(t)); }
    function askText(t, v, o) { return D ? D.prompt(t, v, o) : Promise.resolve(prompt(t, v)); }
    function isStaff() { var p = RFParty.get() || {}; return p.role === "lead"; }

    /** 회원(산행)은 방 화면 없이 따라가기로(2026-10-24 홍TV님 - 인솔자 위주, 회원은 따라가기 지도만). 방 화면은 인솔자(공동 인솔자 포함)만. */
    var HIKE = "hike.html" + (EN ? "?lang=en" : "");
    function enterRoom(first) {
        if (!isStaff()) { location.replace(HIKE); return; }
        show("room");
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();   // 자판 닫기
        window.scrollTo(0, 0);   // 방 만들기 · 참가 뒤 맨 위(방 소개 · 참가 링크)부터(2026-10-20 홍TV님)
        var p = RFParty.get(), staff = isStaff();
        $("title").textContent = "🧑‍🤝‍🧑 " + (p.name || T("산악회 방", "Hiking club room"));
        $("staffBox").hidden = !staff;
        $("leadRow").hidden = p.role !== "lead";
        if (p.role === "lead") $("inviteUrl").value = inviteUrl();
        if (first && first.leadCode) $("leadCode").textContent = first.leadCode;
        $("noticeRow").hidden = p.role !== "lead";
        $("rosterBox").hidden = p.role !== "lead";
        $("endBtn").hidden = true;   // 주 인솔자만 - render 에서(2026-10-28)
        $("leaveBtn").hidden = p.role === "lead";
        startMap();
        if (first) render(first); else refresh();
        clearInterval(pollTimer);
        pollTimer = setInterval(refresh, staff ? 15000 : 30000);
        // 위치가 45초 넘게 안 오면 "폰은 켜짐" 만이라도(2026-10-20 PC: 폰 위치를 끄면 앱 위치 콜백이 아예 안 불려 ping 도 안 갔음).
        // 화면이 꺼지면 웹뷰 타이머가 느려질 수 있으나(1분에 한 번쯤) 알림창 위치 서비스가 앱을 살려 두는 동안은 돎
        clearInterval(aliveTimer);
        aliveTimer = setInterval(function () {
            if (!state || state.cancelled || state.aboard || state.officeMe) return;
            if (lastPos && Date.now() - lastPos.t < 45000) return;
            var pr = RFParty.ping();
            if (pr) pr.then(render).catch(fail);
        }, 60000);
    }

    /**
     * 방 화면의 위치 받기(watchPosition) - 서버가 위치를 받는 때만(locOn - 내 탑승지 출발 시각 · 탄 때 · 산행 시작부터, 하산 탑승 · 취소 전, 사무실 자리 아님 · 앱 백그라운드 위치가 안 돌 때).
     * 2026-11-02 홍TV님 점검: 방 화면이 열린 동안 늘 GPS 를 켜 출발 전 대기 · 하산 뒤에도 배터리를 썼음(party-bar 의 wantWatch 와 같은 조건).
     * 출발 전 버스 위치 정하기 등은 here() 가 한 번만 받음.
     */
    function watchWant(s) { return !!(s && s.locOn === true && !s.cancelled && !s.aboard && !s.officeMe && !bgOn); }
    function watchSync(s) {
        if (!navigator.geolocation) return;
        if (!watchWant(s)) { if (watch != null) { navigator.geolocation.clearWatch(watch); watch = null; } return; }
        if (watch != null) return;
        watch = navigator.geolocation.watchPosition(function (pos) {
            if (bgOn) return;   // 앱 - 화면 꺼도 도는 위치(BackgroundGeolocation)가 보냄, 두 번 보내지 않음(2026-10-22 점검)
            lastPos = { lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy, t: Date.now() };
            var r = RFParty.fix(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy);
            if (r) r.then(render).catch(fail);
        }, function () { roomMsg(T("위치를 받지 못하고 있습니다 - 위치 권한을 켜 주세요.", "Not getting your location - please allow location access.")); }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
    }

    function refresh() {
        var p = RFParty.get();
        if (!p) { location.href = EXIT; return; }
        if (Date.now() - lastOk < (isStaff() ? 14000 : 10000)) return;   // 방금 위치 · 켜짐의 답으로 받았음 - 같은 것을 또 받지 않음(2026-10-22 점검: 회원 1분에 4번)
        if (p.office && Date.now() - lastOk < (document.hidden ? 60000 : 28000)) return;   // 사무실 자리 - 위치를 보내지 않고 사무실 화면이 SOS 를 모아 봄: 보일 때 30초 · 숨었을 때 1분(2026-10-29 점검: 숨은 탭마다 15초)
        if (document.hidden && !isStaff()) return;   // 회원 - 화면을 안 볼 때는 방 새로 받기를 쉼(위치 · 켜짐을 보낼 때 답으로 공지가 옴). 인솔자는 SOS 를 놓치지 않게 그대로
        // 판번호(rev)가 같으면 서버가 {same} 만 보냄(15차 D1 - 바뀐 것이 없어도 방 전체 약 14KB 를 15 · 30초마다 받았음) - 지난 답에 흐른 초만 더해 다시 그림
        var had = state && state.code === p.code && state.rev;
        RFParty.post("view", had ? { token: p.token, rev: state.rev } : { token: p.token }).then(function (j) {
            render(j && j.same ? (state && state.rev === j.rev ? ticked(state, j.now) : null) : j);
            if (j && j.same && !(state && state.rev === j.rev)) { state.rev = null; refresh(); }   // 그사이 다른 답이 왔으면 다시 통째로
        }).catch(fail);
    }
    /** 지난 방 답(s)을 지금(now, 서버 ms)으로 - 회원 ago · seen(초)에 흐른 초를 더함(서버 rev 가 빼는 칸 - PartyServlet.TICKING). 순수 함수. */
    function ticked(s, now) {
        var c = JSON.parse(JSON.stringify(s)), d = Math.round((now - s.now) / 1000);
        c.now = now;
        (c.members || []).forEach(function (m) { if (m.ago != null) m.ago += d; if (m.seen != null) m.seen += d; });
        return c;
    }
    document.addEventListener("visibilitychange", function () { if (!document.hidden && state && !leaving) refresh(); });   // 다시 보면 바로 새로

    /** 나가기 - 위치를 멈추고 산 모음으로. */
    // ------------------------------------------------------------------ 앱 - 화면을 꺼도 위치(2026-10-20 홍TV님 "앱을 설치하면 문제 없는 거네")
    /**
     * routefly 안드로이드 앱(app/ - Capacitor)으로 열었을 때만. 출발할 때부터 하산 탑승 · 취소 · 방 끝까지 BackgroundGeolocation 으로
     * 화면을 꺼도 30초마다 위치를 보냄(알림창에 "routefly - 산악회 방"). 브라우저는 그대로 watchPosition(화면이 켜져 있을 때만).
     */
    var CAP = window.Capacitor, NATIVE = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
    var BG = NATIVE ? (CAP.registerPlugin ? CAP.registerPlugin("BackgroundGeolocation") : (CAP.Plugins && CAP.Plugins.BackgroundGeolocation) || null) : null;
    var bgOn = false, bgId = null, bgGen = 0;
    // 앱 바로가기(MainActivity)가 화면을 바꾸기 전에 물음 - 위치를 보내는 중이면 바꾸지 않음(점검 13차 7)
    window.rfBusy = function () { return bgOn || watch != null; };
    RFParty.bgStopAll(BG);   // 화면이 막 열림 - 전 화면 · 죽은 앱이 남긴 감시 · 알림을 끔(점검 12차 A6, 따라가기와 같이 rf-bg-watch)
    // 앱이 직접 1분마다 "폰은 켜짐"(app RfAlivePlugin - 화면이 꺼지면 이 화면의 타이머가 멈춰서, 2026-10-21 PC). 옛 설치본엔 없음(null)
    var ALIVE = NATIVE ? (CAP.Plugins && CAP.Plugins.RfAlive) || null : null;
    function aliveStart() {
        var p = RFParty.get();
        if (!ALIVE || !p) return;
        Promise.resolve(ALIVE.start({ url: new URL("api/party/ping", location.href).href, token: p.token })).catch(function () { /* 이번만 */ });
    }
    function aliveStop() { if (ALIVE) Promise.resolve(ALIVE.stop()).catch(function () { /* 이미 멈춤 */ }); }
    function bgWant(s) { return !!(BG && s && !s.cancelled && !s.aboard && !s.officeMe && s.locOn !== false); }   // 회사 사무실 자리는 위치 없음(2026-10-28 버그 점검)
    function bgStop() {
        aliveStop();
        bgOn = false; bgGen++;
        if (bgId != null) { Promise.resolve(BG.removeWatcher({ id: bgId })).catch(function () { /* 이미 멈춤 */ }); bgId = null; }
        RFParty.bgSave([]);
    }
    function bgSync(s) {
        var want = bgWant(s);
        if (!want) { if (bgOn) bgStop(); return; }
        if (bgOn) return;
        bgOn = true;
        aliveStart();
        var gen = ++bgGen;
        Promise.resolve(BG.addWatcher({ backgroundTitle: T("routefly - 산악회 방", "routefly - Hiking club room"),
            backgroundMessage: T("화면을 꺼도 산악회 인솔자에게 위치를 제공합니다(목적: 산행 안전 확인, 하산 탑승하면 멈춤).", "Shares your location with the club leader even with the screen off (purpose: hiking safety; stops once you're back on the bus)."),
            requestPermissions: true, stale: false, distanceFilter: 0 }, function (loc, err) {   // 0 - 멈춰 있어도 와야 쉼 · 부상 때 "소식 없음" 이 안 됨, 30초 거르기는 party-kit(2026-10-20 PC: 20 이면 멈춘 폰은 안 보냈음)
            if (err || !loc) { var pr = RFParty.ping(); if (pr) pr.then(render).catch(fail); return; }   // 권한 없음 · GPS 를 못 잡음 - 폰은 켜짐 · 배터리만(2026-10-20 PC)
            lastPos = { lat: loc.latitude, lon: loc.longitude, acc: loc.accuracy, t: Date.now() };
            var r = RFParty.fix(loc.latitude, loc.longitude, loc.accuracy);
            if (r) r.then(render).catch(fail);
        })).then(function (id) {
            if (bgOn && gen === bgGen) { bgId = id; RFParty.bgSave([id]); }
            else Promise.resolve(BG.removeWatcher({ id: id })).catch(function () { /* 이미 멈춤 */ });   // 그 사이 멈췄으면
        }).catch(function () { bgOn = false; });
    }
    window.addEventListener("pagehide", function () { if (bgOn) bgStop(); });   // 따라가기 등 다른 화면으로 가면 그쪽이 맡음(알림이 남지 않게)

    function exit(text) {
        leaving = true;
        bgStop();
        clearInterval(pollTimer); clearInterval(aliveTimer);
        if (watch != null) navigator.geolocation.clearWatch(watch);
        var office = (RFParty.get() || {}).office || !!(state && state.officeMe);   // 끝난 답이 오면 party-kit 이 먼저 지워 get() 이 비어 있음 - 받아 둔 방 화면으로도(2026-10-29 점검)
        RFParty.clear();
        (text ? say(text) : Promise.resolve()).then(function () { if (office) location.replace(OFFICE_HOME); else location.href = EXIT; });   // 사무실은 방 기록을 남기지 않음   // 회사 사무실은 사무실 화면으로
    }

    var leaving = false;   // 나가는 중 - 늦게 온 답(지운 열쇠)의 오류를 띄우지 않음(2026-10-20 PC)
    function fail(e) {
        if (leaving) return;
        // 사무실 자리는 위치를 보내지 않으므로 "위치는 더 보내지 않습니다" 를 붙이지 않음(이름 · 링크 바꾸기로 빠졌을 때 - 방은 그대로, 2026-10-29 점검)
        if (e && e.ended) { exit((e.message ? enMsg(e.message) : T("방이 끝났습니다.", "The room has ended.")) + ((RFParty.get() || {}).office || (state && state.officeMe) ? "" : T(" 위치는 더 보내지 않습니다.", " Your location is no longer sent."))); return; }
        netBad();
    }
    /** 연결 줄(위쪽) - 마지막으로 받은 때와 함께, 다음에 받으면 저절로 사라짐(2026-10-22 점검: 맨 아래 roomMsg 에 "Failed to fetch" 가 나왔음). */
    var lastOk = 0;
    function netBad() {
        var ago = lastOk ? Math.max(0, Math.round((Date.now() - lastOk) / 60000)) : null;
        $("net").textContent = T("📶 연결이 약합니다", "📶 Weak connection") + (ago == null ? "" : ago < 1 ? T(" · 방금 받은 정보", " · info from just now") : T(" · " + ago + "분 전 정보", " · info from " + ago + " min ago"))
            + T(" - 저절로 다시 합니다.", " - retrying automatically.");
        $("net").hidden = false;
    }
    /** 누른 단추가 실패 - 방이 끝났으면 닫고, 아니면 까닭(저절로 다시 하지 않으니 다시 누르라고). */
    function actFail(e) {
        if (leaving) return;
        if (e && e.ended) { fail(e); return; }
        var t = e && e.message || String(e);
        roomMsg((/fetch|network|abort/i.test(t) ? T("연결이 안 됩니다", "No connection") : enMsg(t)) + T(" - 다시 눌러 주세요.", " - please tap again."));
    }
    /** 나가기 · 끝내기 · 취소 - 서버가 받았거나 방이 이미 끝났을 때만 화면을 닫음(연결이 안 되면 방에 남아 있으니 다시 누르게). */
    function quit(path, body, text) {
        RFParty.post(path, body).then(function () { exit(text); }).catch(function (e) { if (e && (e.ended || e.status === 410)) exit(text); else actFail(e); });
    }

    function render(s) {
        if (!s) return;
        if (state && s.code === state.code && s.now && state.now && s.now < state.now) return;   // 늦게 온 옛 답이 새 화면을 덮지 않게(2026-11-01 점검: 꺼진 SOS 가 다시 보이고 다시 울렸음)
        state = s;
        lastOk = Date.now();
        $("net").hidden = true;
        var p = RFParty.get() || {}, staff = s.role === "lead";
        var bar = [aboutHtml(s)];
        $("bar").innerHTML = bar.join("<br>");
        // 차량번호 고치기(당일 차가 바뀔 때) - 아래 따로 있던 칸은 뺌(2026-10-27 홍TV님 "이미 있는데 그걸 이용해서 회원에게 보여주면 되지")
        if (staff) $("bar").insertAdjacentHTML("beforeend", "<br><button type=\"button\" class=\"undo\" id=\"plateEdit\">" + T(platesText(s) ? "✏️ 차량번호 고치기" : "✏️ 차량번호 적기", platesText(s) ? "✏️ Edit plate number" : "✏️ Add plate number") + "</button>");
        if (s.notice) {
            $("notice").style.display = "block";
            $("notice").textContent = "📢 " + s.notice + " (" + clock(s.noticeAt) + ")";
            if (p.noticeAt !== s.noticeAt) { p.noticeAt = s.noticeAt; RFParty.set(p); }
        }
        var over = s.endAt && s.now > s.endAt;   // 하산 마감이 지남 - 방은 closesAt 에 저절로 끝남
        if (staff) {
            $("departRow").hidden = s.role !== "lead" || s.departed || over;
            var nh = s.hikers;
            $("departBtn").textContent = T("🥾 산행 시작", "🥾 Start the hike");   // 탑승지마다 누르지 않음(2026-10-27 홍TV님 - 버스는 정각에 떠남)
            $("phase").innerHTML = over ? overText(s) + (s.departed ? T(" · 하산 탑승 <b>", " · Back on bus <b>") + (s.aboardCount || 0) + "</b> / " + nh : "") + (s.role === "lead" ? T(" - 산행이 끝났으면 아래 \"방 끝내기\"", " - if the hike is over, tap \"End room\" below") : "")
                : !s.departed && busNow(s) ? busNow(s)
                    + T(" · 출발 탑승 ", " · Boarded ") + (s.members || []).filter(function (m) { return m.role === "hiker" && m.boarded; }).length + " / " + nh
                : !s.departed && s.departAt && s.now > s.departAt ? "<span style=\"color:var(--red)\">" + T("출발 시각(" + clock(s.departAt) + ")이 지났습니다", "Departure time (" + clock(s.departAt) + ") has passed") + "</span>"
                    + (s.role === "lead" ? T(" - 들머리에 도착하면 아래 \"산행 시작\"을 눌러 주세요", " - tap \"Start the hike\" below at the trailhead") : "")
                    + T(" · 출발 탑승 ", " · Boarded ") + (s.members || []).filter(function (m) { return m.role === "hiker" && m.boarded; }).length + " / " + nh
                : s.departed ? T("🥾 산행 중 · 하산 탑승 <b>", "🥾 Hiking · Back on bus <b>") + (s.aboardCount || 0) + "</b> / " + nh + (s.apartCount ? T(" (따로 귀가 " + s.apartCount + ")", " (" + s.apartCount + " going home separately)") : "") + (s.endAt ? T(" · 하산 마감 ", " · Descent deadline: ") + left(s.endAt, s.now) : "")
                + (nh > 0 && s.aboardCount >= nh ? " <span class=\"ok\">" + T("모두 탔습니다", "Everyone is on the bus") + (s.role === "lead" ? T(" - 방을 끝내세요", " - you can end the room") : "") + "</span>" : notDown(s))
                : s.departAt ? T("출발까지 ", "Departure: ") + left(s.departAt, s.now) + T(" · 출발 탑승 ", " · Boarded ") + (s.members || []).filter(function (m) { return m.role === "hiker" && m.boarded; }).length + " / " + nh : "";
            steps(s);
            list(s);
            seatMap(s);
            busTip();
        }
        drawMap(s);
        if (BG) bgSync(s);
        watchSync(s);
        // 주 인솔자(방 만든 사람) · 보조 인솔자(차량 수만큼, 2026-10-28 홍TV님). 코드 · 내 폰 · 코드 바꾸기 · 방 끝내기는 주 인솔자만
        var nAssist = (s.members || []).filter(function (m) { return m.role === "lead" && !m.chief && !m.office; }).length + (s.role === "lead" && !s.chief && !s.officeMe ? 1 : 0);   // 사무실 자리는 빼고(서버 assistants() 와 같게, 10-28 PC)
        if (s.leadCode && s.chief) { $("leadCode").textContent = s.leadCode; $("assistCount").textContent = T("(보조 " + nAssist + " / " + s.assistMax + "명)", "(assistants " + nAssist + " / " + s.assistMax + ")"); }
        $("leadCodeRow").hidden = $("myPhoneRow").hidden = !(s.leadCode && s.chief);
        $("endBtn").hidden = $("cancelTripBtn").hidden = !(s.chief || s.officeMe);   // 방 끝내기 · 산행 취소 - 주 인솔자 · 회사 사무실
        $("leaveBtn").hidden = !!s.chief || !!s.officeMe;   // 보조 인솔자는 언제든 "방 나가기"
        // 회사 사무실(2026-10-28): 연결돼 있으면 알림, 아니면 주 인솔자가 회사 코드로 올림
        $("officeRow").hidden = !s.office && !s.officeWait;
        if (s.office) $("officeRow").textContent = T("🏢 " + s.office + " 사무실이 이 방을 함께 봅니다(회원 화면에도 표시).", "🏢 " + s.office + " office watches this room too (shown to members).");
        else if (s.officeWait) $("officeRow").textContent = T("🏢 " + s.officeWait + " 사무실 승인 기다리는 중 - 사무실 화면에서 \"승인\" 을 누르면 함께 봅니다.", "🏢 Waiting for " + s.officeWait + " office to approve - it watches once approved.");   // 2026-10-28 승인
        $("officeLinkRow").hidden = !!s.office || !!s.officeWait || !s.chief;
        $("officeBack").hidden = !s.officeMe;
        officeBar(s);   // 사무실 보기 · 고치기(2026-11-02 홍TV님)
        $("alertRow").hidden = !!s.officeMe || (window.Notification && Notification.permission === "granted" && !NATIVE);   // 인솔자 폰 알림(2026-10-28)
        // 내 하차 지점(인솔자도 원하는 곳에서 내려 산행 · 버스 대기, 2026-10-28 홍TV님) - 회사 사무실에 보임
        $("myDropRow").hidden = !(s.drops || []).length || !!s.officeMe;
        $("arriveBox").hidden = !(s.drops || []).length || !!s.officeMe;
        if (!$("arriveBox").hidden) {
            $("arriveRow").innerHTML = s.drops.map(function (d) { return "<button type=\"button\" data-arrive=\"" + esc(d) + "\">" + T("⬇ " + esc(d) + " 도착", "⬇ At " + esc(d)) + "</button>"; }).join("");
            $("arriveLog").innerHTML = (s.arrivals || []).map(function (a) { return "⬇ " + esc(a.drop) + " " + clock(a.at) + T(" 도착 · 내림 ", " · off ") + a.off + T("명", ""); }).join(" / ");
        }
        if (!$("myDropRow").hidden && document.activeElement !== $("myDrop")) dropOptions($("myDrop"), s.drops, s.drop || null);
    }

    /** 인솔자 - 아직 하산 탑승 안 한 사람(2026-10-22 점검: 숫자만 있어 누가 남았는지 명단을 훑어야 했음). 8명까지 이름. */
    function notDown(s) {
        var rest = (s.members || []).filter(function (m) { return m.role === "hiker" && !m.cancelled && !m.aboard && m.id !== s.me; });
        if (!rest.length) return "";
        return "<br>" + T("🥾 아직 하산 안 함 <b>" + rest.length + "</b>명: ", "🥾 Not back yet <b>" + rest.length + "</b>: ")
            + rest.slice(0, 8).map(function (m) { return esc(m.nick) + (m.seat ? "(" + seatText(s, m) + ")" : ""); }).join(", ") + (rest.length > 8 ? T(" 외 " + (rest.length - 8) + "명", " and " + (rest.length - 8) + " more") : "");
    }

    // ------------------------------------------------------------------ 인솔자 목록

    var sosSeen = {};
    /** 새로 SOS 를 켠 사람이 있으면 떨고 읽어 줌. */
    // SOS 알림은 인솔자가 "✓ 확인" 을 누를 때까지 SOS_REPEAT_MS 마다 다시 떨림 · 말함(점검 11차 E8, 2026-11-16 홍TV님 "전부 작업해" - 한 번만 울려 주머니 속에서 놓쳤을 수 있음)
    var SOS_REPEAT_MS = 45000;
    function sosAlert(s) {
        var now = {}, bar = [], t = Date.now();
        (s.members || []).forEach(function (m) {
            if (!m.sos || m.id === s.me) return;
            var seen = now[m.id] = sosSeen[m.id] || { t: 0, ack: false };
            var who = m.nick + (m.seat ? "(" + seatName(s, m.bus, m.seat) + ")" : "") + (m.cancelled ? T(" - 안 탄 회원", " - not on bus") : m.sosOdd ? T(" - 명단에 없는 참가자", " - not on the roster") : "");   // 2026-11-03 홍TV님 - 가짜 SOS 일 수 있음
            // 위쪽 빨간 줄 - SOS 가 켜진 동안 늘(2026-10-22 점검: 맨 아래 글로만 나와 안 보였음). 누르면 지도 · 지나온 길
            bar.push("🆘 " + esc(who) + " <button type=\"button\" data-sos=\"" + m.id + "\">" + T("🗺 지도 · 지나온 길", "🗺 Map · trail") + "</button>"
                + (seen.ack ? "" : " <button type=\"button\" data-sack=\"" + m.id + "\">" + T("✓ 확인(알림 멈춤)", "✓ Got it (stop alert)") + "</button>"));
            if (seen.ack || t - seen.t < SOS_REPEAT_MS) return;
            seen.t = t;
            if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400]);
            try { var u = new SpeechSynthesisUtterance(T(who + " 님이 에스오에스를 보냈습니다", who + " sent an SOS")); if (EN) u.lang = "en-US"; speechSynthesis.speak(u); } catch (e) { /* 없음 */ }
        });
        sosSeen = now;
        $("sosBar").innerHTML = bar.length ? "SOS " + bar.length + T("명", "") + "<br>" + bar.join("<br>") : "";
        $("sosBar").hidden = !bar.length;
    }
    /**
     * 인솔자 처음 안내(2026-11-02 홍TV님 "다른 곳에 온보딩 할 곳 있으면 추가해주고") - 방에 처음 들어온 인솔자에게 이 기기에서 한 번 네 장(js/onboard.js).
     * SOS 가 켜져 있으면 띄우지 않고(다음 새로 고침에), 띄운 동안 SOS 가 들어오면 바로 치움(다시 보지 않기는 남기지 않음). 회사 사무실 자리는 빼고.
     * 회원은 방 화면 없이 따라가기로 가고(enterRoom), 따라가기도 산악회 회원에게는 소개를 띄우지 않음(2026-10-24 - "버스 탔어요" 를 가렸음).
     */
    var guide = null;
    function leadGuide(s) {
        var sos = !$("sosBar").hidden;
        if (guide) { if (sos) guide.hide(); return; }
        if (sos || s.role !== "lead" || s.officeMe || !window.RFOnboard) return;
        guide = RFOnboard.start({ key: "rf-party-lead-onboard-v1", cards: leadCards() });
        guide.auto();
    }
    /** 인솔자 안내 네 장 [한국어, 영어]. ( ) 로 감싼 문단은 흐린 글. */
    function leadCards() {
        return [
            { icon: "🧑‍🤝‍🧑", title: ["산악회 방 - 인솔자 화면", "Hiking club room - leader screen"], body: [
                ["회원을 부르고, 출발 날 탑승을 확인하고, 산행 중 <b>회원 위치 · SOS</b> 를 보는 화면입니다.",
                    "(회원은 이 화면 대신 따라가기 지도로 걷고, 다른 회원의 위치는 보지 않습니다.)"],
                ["Invite members, check who boarded on the day, and see <b>members' locations and SOS</b> during the hike.",
                    "(Members walk with the trail guide map instead of this screen, and don't see each other's locations.)"]] },
            { icon: "📋", title: ["회원 부르기", "Invite members"], body: [
                ["<b>📋 안내 글 복사</b>로 카톡 · 문자에 붙이거나 <b>📱 회원 방 코드 QR</b>을 보여 주세요. 회원이 링크로 들어와 이름 · 좌석 · 탑승지를 남깁니다.",
                    "예약 명단을 붙여 넣어 두면, 같은 이름으로 들어온 회원이 그 자리가 됩니다."],
                ["Paste the text from <b>📋 Copy invite text</b> into KakaoTalk or a text message, or show the <b>📱 Member room code QR</b>. Members open the link and leave their name, seat and pickup stop.",
                    "If you paste your booking list, members who join with the same name take that place."]] },
            { icon: "🚌", title: ["출발 날", "On the day"], body: [
                ["회원이 버스 안 QR · NFC 를 찍으면 <b>출발 탑승</b>이 됩니다. 핸드폰 없는 분은 좌석표에서 직접 체크하세요.",
                    "들머리에 도착하면 <b>🥾 산행 시작</b> - 그때 <b>안 탐</b>인 사람은 산행에서 빠집니다."],
                ["Members who scan the bus QR · NFC become <b>Boarded</b>. Check people without a phone yourself on the seat map.",
                    "At the trailhead tap <b>🥾 Start the hike</b> - anyone still <b>Not on bus</b> is left out of the hike."]] },
            { icon: "🆘", title: ["산행 중", "During the hike"], body: [
                ["SOS 를 켠 회원은 <b>맨 위 빨간 줄</b>에 뜨고 폰이 떨며 읽어 줍니다. 앱 회원이 10분 넘게 소식이 없으면 주황색이 됩니다.",
                    "<b>🔔 폰 알림 켜기</b>를 눌러 두세요. 산행이 끝나면 주 인솔자가 <b>방 끝내기</b> - 모두의 위치를 지웁니다."],
                ["A member who turns on SOS appears in the <b>red bar at the top</b>, and your phone vibrates and reads it out. App members with no update for over 10 minutes turn orange.",
                    "Tap <b>🔔 Turn on phone alerts</b>. When the hike is over, the leader taps <b>End room</b> - it deletes everyone's location."]] }
        ];
    }
    /** 회원 → 인솔자 한 줄(2026-10-27 홍TV님) - 새로 오면 떨림 · 읽어 줌, 위쪽 줄에 최근 것(6시간 안, 셋까지). 처음 그릴 때 이미 있던 것은 읽지 않음. */
    var msgSeen = null;
    function msgAlert(s) {
        // 출발 뒤 명단 이름으로 들어온 폰(서버 lateAt - 회원 한 줄과 따로, 2026-10-28 보안 점검)도 같은 칸에 알림
        var LATE = T("📱 출발 뒤 명단 이름으로 핸드폰이 들어왔습니다 - 본인이 맞는지 확인해 주세요(아니면 내보내기)", "📱 A phone joined under this roster name after departure - check it's really them (or remove)");
        var ms = (s.members || []).filter(function (m) { return m.msg && m.id !== s.me && s.now - m.msgAt < 6 * 3600000; })
            .concat((s.members || []).filter(function (m) { return m.lateAt && s.now - m.lateAt < 6 * 3600000; }).map(function (m) { return { id: "L" + m.id, nick: m.nick, seat: m.seat, bus: m.bus, msg: LATE, msgAt: m.lateAt }; }))
            .sort(function (a, b) { return b.msgAt - a.msgAt; });
        // 사무실이 고친 것(2026-11-02 홍TV님) - 최근 6시간, 셋까지 따로(회원 한 줄을 밀어내지 않게). 사무실 자리 자신에게는 울리지 않음
        // 알림 열쇠는 시각 · 무엇 · 대상(2026-11-02 홍TV님 점검) - 차례 번호로 하면 서버가 오래된 줄을 덜어 낼 때 번호가 밀려 지난 셋을 다시 울렸음
        var os = (s.officeLog || []).filter(function (x) { return s.now - x.at < 6 * 3600000; }).map(function (x) { return { id: "O" + x.at + "_" + x.what + "_" + (x.arg == null ? "" : x.arg), nick: s.office || T("사무실", "Office"), msg: officeLogText(x), msgAt: x.at, quiet: !!s.officeMe }; }).reverse().slice(0, 3);
        var first = msgSeen === null, seen = msgSeen || {};
        ms.concat(os).forEach(function (m) {
            if (first || m.quiet || seen[m.id] === m.msgAt) return;
            var who = m.nick + (m.seat ? "(" + seatName(s, m.bus, m.seat) + ")" : "");
            if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
            try { var u = new SpeechSynthesisUtterance(T(who + " 님: " + m.msg, who + ": " + m.msg)); if (EN) u.lang = "en-US"; speechSynthesis.speak(u); } catch (e) { /* 없음 */ }
        });
        msgSeen = {};
        ms.concat(os).forEach(function (m) { msgSeen[m.id] = m.msgAt; });
        $("msgBar").innerHTML = ms.slice(0, 3).map(function (m) {
            return "💬 <b>" + esc(m.nick) + "</b>" + (m.seat ? " (" + esc(seatName(s, m.bus, m.seat)) + ")" : "") + ": " + esc(m.msg) + " <small>" + clock(m.msgAt) + "</small>";
        }).concat(os.map(function (m) { return esc(m.msg) + " <small>" + clock(m.msgAt) + "</small>"; })).join("<br>");
        $("msgBar").hidden = !ms.length && !os.length;
    }
    /** 사무실이 고친 것 한 줄(서버 Party.officeDid 의 what · arg) - "🏢 사무실이 차량번호를 바꿨습니다(2호차)". */
    function officeLogText(x) {
        var a = x.arg == null ? "" : String(x.arg);
        switch (x.what) {
            case "plate": return T("🏢 사무실이 차량번호를 바꿨습니다(" + a + "호차)", "🏢 The office changed the plate number (bus " + a + ")");
            case "roster": return T("🏢 사무실이 예약 명단에 " + a + "명을 넣었습니다", "🏢 The office added " + a + " to the booking list");
            case "board": return T("🏢 사무실이 " + a + " 님을 출발 탑승으로 체크했습니다", "🏢 The office marked " + a + " as boarded");
            case "boardOff": return T("🏢 사무실이 " + a + " 님의 출발 탑승을 풀었습니다", "🏢 The office unmarked " + a + " as boarded");
            case "aboard": return T("🏢 사무실이 " + a + " 님을 하산 탑승으로 체크했습니다", "🏢 The office marked " + a + " as back on the bus");
            case "aboardOff": return T("🏢 사무실이 " + a + " 님의 하산 탑승을 되돌렸습니다", "🏢 The office undid " + a + "'s return boarding");
            case "apart": return T("🏢 사무실이 " + a + " 님을 따로 귀가로 체크했습니다", "🏢 The office marked " + a + " as going home separately");
            case "bus": return T("🏢 사무실이 버스 위치를 정했습니다(" + a + "호차)", "🏢 The office set the bus location (bus " + a + ")");
            case "notice": return T("🏢 사무실이 공지를 보냈습니다", "🏢 The office sent a notice");
            case "kick": return T("🏢 사무실이 " + a + " 님을 내보냈습니다", "🏢 The office removed " + a);
            case "depart": return T("🏢 사무실이 산행을 시작했습니다(안 탐 " + a + "명)", "🏢 The office started the hike (" + a + " not on bus)");
            case "drop": return T("🏢 사무실이 " + a + " 님의 하차 지점을 바꿨습니다", "🏢 The office changed " + a + "'s drop-off");
            case "pickup": return T("🏢 사무실이 " + a + " 님의 하산 탑승지를 바꿨습니다", "🏢 The office changed " + a + "'s return pickup");
            case "seat": return T("🏢 사무실이 " + a + " 님의 자리 · 탑승지를 바꿨습니다", "🏢 The office changed " + a + "'s seat · stop");
            default: return T("🏢 사무실이 방을 고쳤습니다", "🏢 The office changed the room");
        }
    }
    /** 사무실 자리 - 고치기를 안 켜서 보기만인가(2026-11-02 홍TV님). 서버도 막지만 화면에서 먼저 단추를 막음. */
    function officeLocked(s) { return !!(s && s.officeMe && !s.officeEdit); }
    /** 사무실 보기일 때 막는 단추 · 고르기(방을 바꾸는 것). 지도 · 지나온 길 · 안내 글 복사 · QR 은 그대로. */
    var OFFICE_EDIT_SEL = "#plateEdit, #rosterBtn, #rosterFileBtn, #departBtn, #cancelTripBtn, #endBtn, #busBtn, #noticeBtn, #actBoard, #actMove, #actKick, #actStop,"
        + " [data-kick], [data-aboard], [data-apart], [data-board], [data-undo], [data-step=departBtn], [data-step=endBtn], select[data-drop], select[data-pick]";
    /** 사무실 보기 띠 · 고치기 단추 · 막은 단추 모양. render 가 부름. */
    function officeBar(s) {
        var lock = officeLocked(s);
        $("officeEdit").hidden = !s.officeMe;
        $("room").classList.toggle("officeRO", lock);
        if (!s.officeMe) return;
        $("officeEditText").textContent = lock ? T("🏢 사무실 보기 - 고치려면 ✏️ 고치기 켜기", "🏢 Office view - tap ✏️ Turn on editing to make changes")
            : T("✏️ 사무실 고치기 켜짐 - " + clock(s.officeEditUntil) + " 까지(그 뒤 저절로 보기). 고친 것은 인솔자 화면에 남습니다.", "✏️ Office editing on until " + clock(s.officeEditUntil) + " (then view-only again). Changes show on the leader's screen.");
        $("officeEditBtn").textContent = lock ? T("✏️ 고치기 켜기", "✏️ Turn on editing") : T("고치기 끄기", "Turn off editing");
        $("rosterBox").hidden = lock;   // 보기일 때는 넣는 칸을 숨김
        $("noticeRow").hidden = lock;
        Array.prototype.forEach.call(document.querySelectorAll("#room select[data-drop], #room select[data-pick], #actStop"), function (x) { x.disabled = lock; });
    }
    $("officeEditBtn").addEventListener("click", function () {
        if (!state || !state.officeMe) return;
        var on = officeLocked(state);
        (on ? ask(T("고치기를 켤까요?\n30분 동안 차량번호 · 명단 · 탑승 체크 · 공지 · 방 끝내기 등을 할 수 있습니다. 고친 것은 인솔자 화면에 \"🏢 사무실이 …\" 로 남습니다.",
            "Turn on editing?\nFor 30 minutes you can change plates, the list, boarding checks, notices, end the room, etc. Every change shows on the leader's screen as \"🏢 The office …\"."), { ok: T("✏️ 고치기 켜기", "✏️ Turn on editing") }) : Promise.resolve(true)).then(function (ok) {
            if (!ok) return;
            RFParty.post("office-edit", { token: RFParty.get().token, on: on }).then(function (j) { render(j); roomMsg(on ? T("✏️ 고치기를 켰습니다(30분).", "✏️ Editing is on (30 min).") : T("고치기를 껐습니다 - 보기만 합니다.", "Editing is off - view only.")); }).catch(actFail);
        });
    });
    // 보기일 때 막은 단추를 누르면 - 아무것도 보내지 않고 띠로 안내(서버도 막음)
    $("room").addEventListener("click", function (e) {
        if (!officeLocked(state) || !e.target.closest || !e.target.closest(OFFICE_EDIT_SEL)) return;
        e.preventDefault();
        e.stopPropagation();
        roomMsg(T("🏢 사무실은 보기만 합니다 - 위쪽 \"✏️ 고치기 켜기\"를 먼저 눌러 주세요.", "🏢 The office is view-only - tap \"✏️ Turn on editing\" at the top first."));
        toEditBtn();
    }, true);
    /** ✏️ 고치기 켜기 단추로 - 보이게 옮기고 자리(포커스)도(2026-11-02 홍TV님 점검: 안내 글만 보고 단추를 못 찾았음). 아래 안내 글을 눌러도. */
    function toEditBtn() {
        $("officeEdit").scrollIntoView({ behavior: "smooth", block: "center" });
        try { $("officeEditBtn").focus({ preventScroll: true }); } catch (e) { $("officeEditBtn").focus(); }
    }
    $("roomMsg").addEventListener("click", function () { if (officeLocked(state)) toEditBtn(); });
    $("sosBar").addEventListener("click", function (e) {
        var ack = e.target.closest("[data-sack]");
        if (ack) {   // 확인 - 이 기기에서 그 SOS 알림 되풀이를 멈춤(빨간 줄은 SOS 가 꺼질 때까지 그대로)
            var id = ack.getAttribute("data-sack");
            if (sosSeen[id]) sosSeen[id].ack = true;
            ack.remove();
            return;
        }
        var b = e.target.closest("[data-sos]");
        if (!b || !state || !isStaff()) return;   // 회원 화면에는 지도가 없음 - 이름만
        var m = (state.members || []).filter(function (x) { return String(x.id) === b.getAttribute("data-sos"); })[0];
        if (!m) return;
        if (m.lat != null && map) map.easeTo({ center: [m.lon, m.lat], zoom: Math.max(map.getZoom(), 15) });
        if (trailFor !== m.id) showTrail(m);
        window.scrollTo({ top: $("mapBox").offsetTop - 120, behavior: "smooth" });
    });

    /** SOS → 10분 넘게 소식 없음 → 오래 그 자리 → 나머지, 하산 탑승 · 취소는 아래. */
    /** 소식 칸 - 폰이 살아 있다고 알린 것(seen)이 위치보다 1분 넘게 새로우면 "폰 방금 · 위치 4분 전"(2026-10-20 PC: 화면 끈 실내는 GPS 를 못 잡음). */
    function newsText(m) {
        var t = newsText0(m);
        // 웹 회원 - 화면을 끄면 멈춤(경고 아님, 2026-10-28 홍TV님 "크롬 안에 있는 웹도 보내나?")
        if (!m.app && !m.listed && m.role === "hiker") { var a = m.seen != null ? m.seen : m.ago; if (a == null || a > OLD_S) t += T(" <small>🌐 웹 - 화면 끄면 멈춤</small>", " <small>🌐 web - stops when screen off</small>"); }
        return t;
    }
    function newsText0(m) {
        if (m.seen != null && (m.ago == null || m.ago - m.seen > 60)) return T("📵 폰 ", "📵 Phone ") + agoText(m.seen) + T(" · 위치 ", " · location ") + (m.ago == null ? T("없음", "none") : agoText(m.ago));
        return agoText(m.ago);
    }
    /** 소식 끊김 - 폰 소식(seen)이 있으면 그것으로(위치를 못 잡아도 폰이 살아 있으면 "소식 없음" 아님). */
    // 2026-10-28: 앱 회원만(웹은 화면을 끄면 멈춰 늘 주황이 됨) · 폰 없는 명단 회원 빼고 · 산행 시작 10분 뒤부터(사무실 화면과 같게)
    function silent(m) {
        if (!m.app || m.listed) return false;
        var a = m.seen != null ? m.seen : m.ago, since = state && state.departedAt ? (state.now - state.departedAt) / 1000 : Infinity;
        return Math.min(a == null ? Infinity : a, since) > OLD_S;
    }
    function list(s) {
        sosAlert(s);
        leadGuide(s);
        trailTick(s);
        msgAlert(s);
        var rows = (s.members || []).filter(function (m) { return m.id !== s.me; });
        rows.sort(function (a, b) { var ka = rank(a), kb = rank(b); return ka !== kb ? ka - kb : (b.stillMin || 0) - (a.stillMin || 0); });
        var dc = dropCounts(s);
        $("listTitle").innerHTML = T("👥 회원 ", "👥 Members ") + rows.filter(function (m) { return !m.cancelled; }).length + T("명", "") + (rows.some(function (m) { return m.cancelled; }) ? T(" · 안 탐 ", " · not on bus ") + rows.filter(function (m) { return m.cancelled; }).length : "")
            + (dc ? " <small style=\"font-weight:normal;color:var(--dim)\">⬇ " + dc + "</small>" : "")   // 하차 지점마다 몇 명
            + (pickCounts(s) ? " <small style=\"font-weight:normal;color:var(--dim)\">🚌 " + pickCounts(s) + "</small>" : "");   // 하산 탑승지마다 탄 사람
        if (document.activeElement && document.activeElement.classList && (document.activeElement.classList.contains("dropSel") || document.activeElement.classList.contains("pickSel"))) return;   // 하차 지점을 고르는 중 - 새로 그리면 닫힘
        $("list").innerHTML = rows.map(function (m) {
            var cls = m.sos ? "sos" : m.cancelled ? "aboard" : m.aboard ? "aboard" : (s.departed && silent(m)) ? "old" : "";   // SOS 가 먼저 - 안 탐 회원의 SOS 도(2026-11-02 점검)
            var st = m.sos ? "🆘 SOS" + (m.cancelled ? T(" (안 탐)", " (not on bus)") : m.sosOdd ? T(" (명단에 없는 참가자)", " (not on the roster)") : "") : m.cancelled ? T("안 탐", "Not on bus") : m.aboard ? (m.apart ? T("🚶 따로 귀가", "🚶 Home separately") : T("🚌 하산 탑승", "🚌 Back on bus")) : m.role === "lead" ? (m.office ? T("🏢 사무실", "🏢 Office") : m.chief ? T("주 인솔자", "Leader") : T("보조 인솔자", "Assistant"))
                : s.departed ? T("🥾 산행 중", "🥾 Hiking") : m.boarded ? T("✅ 탐", "✅ On bus") : T("안 탐", "Not on bus");
            if (m.listed) st = T("📋 핸드폰 없음 · ", "📋 No phone · ") + st;   // 명단에만 - 인솔자가 눈으로 확인하고 눌러 체크(2026-10-24 홍TV님)
            if (m.role === "hiker" && !m.cancelled && s.departed)   // 하산 - 인솔자가 체크(핸드폰 없는 · 못 누른 회원, 따로 귀가는 2026-10-27)
                st += m.aboard ? " <button type=\"button\" class=\"undo\" data-aboard=\"" + m.id + "\" data-on=\"0\">" + T("↩ 되돌리기", "↩ Undo") + "</button>"
                    : " <button type=\"button\" class=\"undo\" data-aboard=\"" + m.id + "\" data-on=\"1\">" + T("🚌 하산 탐", "🚌 Back") + "</button>"
                        + " <button type=\"button\" class=\"undo\" data-apart=\"" + m.id + "\">" + T("🚶 따로 귀가", "🚶 Home sep.") + "</button>";
            else if (m.listed && !s.departed)
                st += " <button type=\"button\" class=\"undo\" data-board=\"" + m.id + "\" data-on=\"" + (m.boarded ? 0 : 1) + "\">" + (m.boarded ? T("↩ 안 탐", "↩ Not on") : T("✅ 탔음", "✅ On bus")) + "</button>";
            var dsel = (s.drops || []).length && m.role === "hiker" && !m.cancelled ? "<br><select class=\"dropSel\" data-drop=\"" + m.id + "\"" + (officeLocked(s) ? " disabled" : "") + " aria-label=\"" + T("하차 지점", "Drop-off") + "\">" + ["", ].concat(s.drops, ["버스 대기"]).map(function (x) { return "<option value=\"" + esc(x) + "\"" + ((m.drop || "") === x ? " selected" : "") + ">" + (x ? "⬇ " + esc(x === "버스 대기" ? T("버스 대기", "Stay on bus") : x) : T("⬇ 하차 미정", "⬇ unset")) + "</option>"; }).join("") + "</select>" : (m.drop ? "<br><small>⬇ " + esc(m.drop) + "</small>" : "");
            if ((s.pickups || []).length && m.role === "hiker" && !m.cancelled)   // 하산 탑승지(2026-10-28)
                dsel += "<br><select class=\"pickSel\" data-pick=\"" + m.id + "\"" + (officeLocked(s) ? " disabled" : "") + " aria-label=\"" + T("하산 탑승지", "Return pickup") + "\">" + [""].concat(s.pickups).map(function (x) {
                    var i = s.pickups.indexOf(x), t = i >= 0 ? (s.pickupTimes || [])[i] : "";
                    return "<option value=\"" + esc(x) + "\"" + ((m.pickup || "") === x ? " selected" : "") + ">" + (x ? "🚌 " + esc(x) + (t ? " " + esc(t) : "") : T("🚌 하산 탑승 미정", "🚌 pickup unset")) + "</option>"; }).join("") + "</select>";
            if (m.dropHow) dsel += " <small>" + (m.dropHow === "me" ? T("✓ 여기서 내림", "✓ got off") : m.dropHow === "auto" ? T("📍 위치로 확인", "📍 by location") : m.dropHow === "edit" ? T("✏️ 회원이 바꿈", "✏️ changed by member") : T("✓ 인솔자", "✓ leader")) + "</small>";
            if (m.dropPlan) dsel += " <small>" + T("(계획: ", "(planned: ") + esc(m.dropPlan) + ")</small>";
            var via = m.role === "hiker" && !m.listed && (m.app || m.ago != null || m.seen != null) ? (m.app ? " <small title=\"" + T("앱 - 화면을 꺼도 보냄", "app - sends with screen off") + "\">📱</small>" : " <small title=\"" + T("웹 - 화면을 끄면 멈춤", "web - stops when screen off") + "\">🌐</small>") : "";
            return "<tr class=\"" + cls + "\" data-id=\"" + m.id + "\"><td>" + (m.role === "lead" ? "-" : seatText(s, m)) + "</td><td>" + esc(m.nick) + via
                + dsel + (m.msg ? "<br><small>💬 " + esc(m.msg) + " (" + clock(m.msgAt) + ")</small>" : "")
                + (m.arr && !m.aboard && !m.cancelled ? "<br><small style=\"color:" + (m.late > 0 ? "#ff8787" : "var(--dim)") + "\">⏱ " + T("하산 예상 ", "ETA ") + clock(m.arr)
                    + (m.late > 0 ? T(" · ⚠ 하산 탑승에 약 " + m.late + "분 늦을 듯", " · ⚠ ~" + m.late + " min late for the bus") : "") + "</small>" : "")   // 하산 예상(따라가기 코스로, 2026-11-11)
                + (m.lateAt ? "<br><small style=\"color:#ffd43b\">" + T("📱 출발 뒤 들어옴 - 본인 확인", "📱 Joined after departure - check") + " (" + clock(m.lateAt) + ")</small>" : "")
                // 출발 전 명단 이름으로 들어온 폰도(점검 16차 H12 - 방 코드를 맞힌 다른 폰이 이름만 대고 가로챌 수 있음)
                + (!m.lateAt && m.claimAt ? "<br><small style=\"color:var(--dim)\">" + T("📋 명단 이름으로 들어옴 - 본인 확인", "📋 Joined under a roster name - check") + " (" + clock(m.claimAt) + ")</small>" : "")
                + (m.cancelled && m.role === "hiker" ? " <button type=\"button\" class=\"undo\" data-undo=\"" + m.id + "\" title=\"" + T("늦게 온 회원", "Late member") + "\">" + T("✅ 탔음", "✅ On bus") + "</button>" : "") + "</td><td>" + (m.aboard ? "-" : newsText(m)) + "</td><td>"
                + (m.stillMin != null && m.ago != null ? m.stillMin + T("분", " min") : "-") + "</td><td>" + (m.batt != null ? m.batt + "%" : "-") + "</td><td>" + st
                + (s.role === "lead" && (m.role !== "lead" || (s.chief && !m.chief && !m.office)) ? " <button type=\"button\" class=\"kick\" data-kick=\"" + m.id + "\" title=\"" + T("방에서 내보내기", "Remove from room") + "\" aria-label=\"" + T(esc(m.nick) + " 내보내기", "Remove " + esc(m.nick)) + "\">✕</button>" : "") + "</td></tr>";
        }).join("") || "<tr><td colspan=\"6\">" + T("아직 참가한 회원이 없습니다. 참가 안내를 보내 주세요.", "No members have joined yet. Send the invite.") + "</td></tr>";
        function rank(m) { return m.sos ? 0 : m.cancelled ? 6 : m.aboard ? 5 : (s.departed && silent(m)) ? 1 : (m.late > 0 || (m.stillMin || 0) >= 15) ? 2 : 3; }   // 하산 늦을 회원도 위로(2026-11-11)
    }

    /** 인솔자 "지금 할 일" - 단계(출발 전 · 산행 중 · 하산)마다 할 일만(2026-10-28 홍TV님 추천 2). 사무실 자리는 안 보임. */
    function steps(s) {
        var box = $("steps");
        if (!window.RF || !RF.leadSteps || s.officeMe) { box.hidden = true; return; }
        var st = RF.leadSteps(s, EN), go = { departBtn: T("시작", "Start"), endBtn: T("끝내기", "End"), copyBtn: T("안내 글", "Invite") };
        box.innerHTML = st.steps.map(function (x) {
            return "<li class=\"" + (x.done ? "done" : "") + "\"><span class=\"ck\" aria-hidden=\"true\">" + (x.done ? "✅" : "⬜") + "</span><span class=\"tx\">" + esc(x.text) + "</span>"
                + (x.act ? "<button type=\"button\" data-step=\"" + x.act + "\">" + (go[x.act] || T("보기", "Show")) + "</button>" : "") + "</li>";
        }).join("");
        box.hidden = false;
    }
    $("steps").addEventListener("click", function (e) {
        var b = e.target.closest("[data-step]");
        if (!b) return;
        var id = b.getAttribute("data-step"), el = $(id);
        if (!el) return;
        if (id === "departBtn" || id === "endBtn") { el.click(); return; }   // 바로 그 일(확인 창이 뜸)
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        if (el.focus) el.focus({ preventScroll: true });
    });

    /** 인솔자 - 회원 내보내기(2026-10-20 홍TV님 - 모르는 사람이 들어왔을 때). */
    function kick(m) {
        if (!m) return;
        ask(m.role === "lead" ? T(m.nick + " 님을 보조 인솔자에서 내보낼까요?\n그 폰에서 인솔자 화면이 닫힙니다. 코드가 샜다면 \"보조 인솔자 코드 바꾸기\"도 눌러 주세요.", "Remove " + m.nick + " as assistant leader?\nTheir leader screen closes. If the code leaked, also tap \"Change code\".")
            : T(m.nick + " 님을 방에서 내보낼까요?\n그 폰의 산악회 방이 닫히고 위치도 지워집니다.", "Remove " + m.nick + " from the room?\nThe room closes on their phone and their location is deleted."), { ok: T("내보내기", "Remove"), danger: true }).then(function (ok) {
        if (!ok) return;
        var p = RFParty.get();
        RFParty.post("kick", { token: p.token, id: m.id }).then(function (j) { pick(null); render(j); roomMsg(T(m.nick + " 님을 내보냈습니다.", "Removed " + m.nick + ".")); })
            .catch(function (er) { er.ended ? fail(er) : roomMsg(enMsg(er.message)); });
        });
    }
    $("list").addEventListener("click", function (e) {   // 줄을 누르면 지도에서 그 사람
        if (e.target.closest("select")) return;   // 하차 지점 고르기
        var k = e.target.closest("[data-kick]");
        if (k && state) { kick((state.members || []).filter(function (x) { return String(x.id) === k.getAttribute("data-kick"); })[0]); return; }
        var ap = e.target.closest("[data-apart]");
        if (ap && state) {   // 따로 귀가(버스 안 탐) - 하산 인원에 들어감
            RFParty.post("mark", { token: RFParty.get().token, id: +ap.getAttribute("data-apart"), what: "apart", on: true }).then(render).catch(actFail);
            return;
        }
        var bt = e.target.closest("[data-board],[data-aboard]");
        if (bt && state) {   // 인솔자가 탑승 · 하산 탑승 체크
            var ab = bt.hasAttribute("data-aboard");
            RFParty.post("mark", { token: RFParty.get().token, id: +bt.getAttribute(ab ? "data-aboard" : "data-board"), what: ab ? "aboard" : "boarded", on: bt.getAttribute("data-on") === "1" }).then(render).catch(actFail);
            return;
        }
        var u = e.target.closest("[data-undo]");
        if (u && state) {   // 취소된 회원(늦게 옴) - 자리가 다른 분에게 갔으면 자리 없이 되돌림(좌석표에서 다시 정함)
            RFParty.post("mark", { token: RFParty.get().token, id: +u.getAttribute("data-undo"), what: "boarded", on: true }).then(function (j) { render(j); roomMsg(T("탔음으로 바꿨습니다. 자리가 비어 있으면 좌석표에서 정해 주세요.", "Marked on the bus. If they have no seat, set one on the seat map.")); }).catch(actFail);
            return;
        }
        var tr = e.target.closest("tr[data-id]");
        if (!tr || !state) return;
        var m = (state.members || []).filter(function (x) { return String(x.id) === tr.getAttribute("data-id"); })[0];
        if (m && m.lat != null && map) { map.easeTo({ center: [m.lon, m.lat], zoom: Math.max(map.getZoom(), 15) }); window.scrollTo({ top: $("mapBox").offsetTop - (isStaff() ? 120 : 70), behavior: "smooth" }); }   // 인솔자 - 지도 위 안내 띠까지 보이게
        if (m && isStaff()) showTrail(m);
    });

    /** 인솔자 - 명단에서 누른 회원의 최근 2시간 지나온 길(조난 대비, 2026-10-21 홍TV님). 같은 줄을 다시 누르면 지움. */
    var trailFor = null, trailData = { type: "FeatureCollection", features: [] };
    /** 지도가 아직 안 떴으면(산속 · 느린 망) 받아 두었다가 뜬 뒤 그림(2026-10-21 PC: 소스가 없으면 아무 반응이 없었음). */
    function setTrail(fc) {
        trailData = fc;
        var src = map && map.getSource("trail");
        if (src) src.setData(fc);
    }
    function mapMsg(t) { $("mapMsg").textContent = t || ""; $("mapMsg").hidden = !t; }
    var trailAt = 0;
    function showTrail(m) {
        if (trailFor === m.id) { trailFor = null; setTrail({ type: "FeatureCollection", features: [] }); mapMsg(""); return; }
        trailFor = m.id;
        drawTrail(m);
    }
    /** 보고 있는 회원의 길을 1분마다 새로(2026-10-27 홍TV님 "그 사람이 걷는 코스를 보여 줄 수 있을까" - 한 번 그리고 멈춰 있었음). render 가 부름. */
    function trailTick(s) {
        if (trailFor == null || Date.now() - trailAt < 60000) return;
        var m = (s.members || []).filter(function (x) { return x.id === trailFor; })[0];
        if (m) drawTrail(m, true);
    }
    function drawTrail(m, quiet) {
        trailAt = Date.now();
        RFParty.post("trail", { token: RFParty.get().token, id: m.id }).then(function (j) {
            if (trailFor !== m.id) return;
            var line = (j.path || []).map(function (q) { return [q[1], q[0]]; });
            if (m.lat != null) line.push([m.lon, m.lat]);
            setTrail({ type: "FeatureCollection", features: line.length > 1 ? [{ type: "Feature", geometry: { type: "LineString", coordinates: line }, properties: {} }] : [] });
            var wait = !(map && map.getSource("trail")) ? T(" 지도를 불러오는 중이라 뜨면 바로 그립니다.", " The map is still loading; the trail appears once it's ready.") : "";
            if (!quiet) mapMsg(line.length > 1 ? "🧭 " + T(m.nick + " 님이 최근 2시간 지나온 길(주황 선) - 같은 줄 · 단추를 다시 누르면 지웁니다.", m.nick + "'s trail over the last 2 hours (orange line) - tap the same row or button again to clear.") + wait
                : "🧭 " + T(m.nick + " 님의 지나온 길이 아직 없습니다(출발 뒤 걸은 길부터 남김).", "No trail for " + m.nick + " yet (recorded from departure)."));
        }).catch(actFail);
    }

    // ------------------------------------------------------------------ 좌석 고르기 · 좌석표

    /** 좌석 고르기 - taken 은 호차 × 100 + 좌석(그 호차의 찬 자리만 막음). */
    /** 그 호차 좌석 수(2026-10-27 - 호차마다 다름, 없으면 seats). */
    function seatsOf(s, bus) { var a = s && s.busSeats, v = a && a[(bus || 1) - 1]; return v != null ? v : (s && s.seats) || 0; }
    /** booked - 인솔자 명단에만 있는 자리: 고를 수 있게 "(명단)" (같은 이름이 둘이면 자기 좌석으로 고름, 2026-10-26 PC). */
    function seatOptions(sel, seats, taken, cur, none, bus, booked) {
        var t = {}, bk = {}, b = bus || 1;
        (taken || []).forEach(function (n) { t[n] = 1; });
        (booked || []).forEach(function (n) { bk[n] = 1; });
        var o = ["<option value=\"\">" + (none || T("없음", "None")) + "</option>"];
        for (var i = 1; i <= seats; i++) {
            var x = t[b * 100 + i];
            o.push("<option value=\"" + i + "\"" + (x ? " disabled" : "") + (i === cur ? " selected" : "") + ">" + i + (x ? T(" (참가함)", " (taken)") : bk[b * 100 + i] ? T(" (명단)", " (listed)") : "") + "</option>");
        }
        sel.innerHTML = o.join("");
        sel.parentNode.hidden = !(seats > 0);
    }
    function busOptions(sel, buses, cur) {
        var o = [];
        for (var i = 1; i <= (buses || 1); i++) o.push("<option value=\"" + i + "\"" + (i === cur ? " selected" : "") + ">" + T(i + "호차", "Bus " + i) + "</option>");
        sel.innerHTML = o.join("");
    }
    /** 탑승지 이름 + 출발 시각(있으면) - "양재 17:20"(2026-10-27 홍TV님 - 탑승지마다 정각 출발). */
    function stopLabel(s, name) {
        var i = (s && s.stops || []).indexOf(name), t = i >= 0 && s.stopTimes ? s.stopTimes[i] : "";
        return name + (t ? " " + t : "");
    }
    /** 하차 지점 고르기 - 목록 + "버스 대기"(2026-10-28 홍TV님 - 몸이 안 좋으면 버스에서 쉼). */
    function dropOptions(sel, drops, cur) {
        var list = (drops || []).concat(["버스 대기"]);
        sel.innerHTML = "<option value=\"\">" + T("아직 모름", "Not sure yet") + "</option>" + list.map(function (x) { return "<option value=\"" + esc(x) + "\"" + (x === cur ? " selected" : "") + ">" + esc(x === "버스 대기" ? T("🚌 버스 대기", "🚌 Stay on bus") : x) + "</option>"; }).join("");
    }
    /** 하산 탑승지 고르기 - "설악동C지구 17:00"(2026-10-28 홍TV님 일정표). */
    function pickOptions(sel, s, cur) {
        sel.innerHTML = "<option value=\"\">" + T("아직 모름", "Not sure yet") + "</option>" + (s.pickups || []).map(function (x, i) {
            var t = (s.pickupTimes || [])[i];
            return "<option value=\"" + esc(x) + "\"" + (x === cur ? " selected" : "") + ">" + esc(x) + (t ? " " + esc(t) : "") + "</option>"; }).join("");
    }
    /** 하산 탑승지마다 "🚌 설악동 17:00 탐 2/5". */
    function pickCounts(s) {
        if (!(s.pickups || []).length) return "";
        return s.pickups.map(function (x, i) {
            var all = 0, on = 0;
            (s.members || []).forEach(function (m) { if (m.role === "hiker" && !m.cancelled && m.pickup === x) { all++; if (m.aboard) on++; } });
            return all ? esc(x) + " " + esc((s.pickupTimes || [])[i] || "") + T(" 탐 ", " on ") + on + "/" + all : "";   // 시각도 esc(2026-11-01 점검)
        }).filter(Boolean).join(" · ");
    }
    /** 하차 지점마다 몇 명 - "한계령 12 · 오색 8 · 미정 3". */
    function dropCounts(s) {
        if (!(s.drops || []).length) return "";
        var c = {}, order = (s.drops || []).concat(["버스 대기", ""]);
        (s.members || []).forEach(function (m) { if (m.role === "hiker" && !m.cancelled) { var k = m.drop || ""; c[k] = (c[k] || 0) + 1; } });
        return order.filter(function (k) { return c[k]; }).map(function (k) { return (k === "버스 대기" ? T("버스 대기", "Stay on bus") : k ? esc(k) : T("미정", "unset")) + " " + c[k]; }).join(" · ");   // 영어 화면 "버스 대기"(2026-11-22 점검)
    }
    function stopOptions(sel, stops, cur, none, s) {
        sel.innerHTML = "<option value=\"\">" + (none || T("없음", "None")) + "</option>" + (stops || []).map(function (x) { return "<option value=\"" + esc(x) + "\"" + (x === cur ? " selected" : "") + ">" + esc(stopLabel(s, x)) + "</option>"; }).join("");
        sel.parentNode.hidden = !(stops || []).length;
    }
    /** 좌석 자리 - 앞(운전석)이 왼쪽, 위 줄 3 · 6 · 9 …, 통로, 아래 2 · 5 · 8 … / 1 · 4 · 7 …. 28석 우등처럼 3 으로 나눠 1 남으면 맨 뒤 4자리. */
    /**
     * 좌석 자리 - 세로(2026-10-24 홍TV님 "좌-우 대신 상-하"): 앞(운전석 · 앞문)이 위, 버스 안에서 앞을 보고 선 모습 그대로.
     * 칸 1 · 2 = 운전석 쪽(1 · 4 · 7 … 창가, 2 · 5 · 8 … 통로 옆), 칸 3 = 통로, 칸 4 = 앞문 쪽(3 · 6 · 9 …). 번호 매기는 방식은 그대로.
     * 28석 우등처럼 3 으로 나눠 1 남으면 맨 뒤 줄 4자리(통로 칸까지). 돌려줌: {row(1 = 운전석 줄), col(1 ~ 4)}.
     * 30석 넘는 일반 대형(45인승 등, 2026-10-24 홍TV님 "좌우 2열 2-2 배열")은 seatPos22.
     */
    function seatPos(k, n) {
        if (wide(n)) return seatPos22(k, n);
        var line = Math.floor((k - 1) / 3), p = (k - 1) % 3, col = p === 0 ? 1 : p === 1 ? 2 : 4;
        if (n % 3 === 1 && n > 3) {
            var last = Math.floor((n - 2) / 3);
            if (k === n) return { row: last + 2, col: 4 };
            if (k === n - 1) return { row: last + 2, col: 3 };
        }
        return { row: line + 2, col: col };
    }
    /** 2-2 배열인가(30석 넘음 - 41 · 45인승 일반 대형). 우등(28석 안팎)은 2-1. */
    function wide(n) { return n > 30; }
    /** 2-2 배열: 한 줄에 1 · 2(운전석 쪽) | 통로 | 3 · 4(앞문 쪽). 4 로 나눠 1 남으면(41 · 45석) 맨 뒤 줄 5자리(통로 칸까지). 칸 1 · 2 · 통로 3 · 4 · 5. */
    function seatPos22(k, n) {
        if (n % 4 === 1 && k > n - 5) return { row: Math.floor((n - 5) / 4) + 2, col: k - (n - 5) };
        var line = Math.floor((k - 1) / 4), p = (k - 1) % 4;
        return { row: line + 2, col: p < 2 ? p + 1 : p + 2 };
    }

    var picked = null, moving = false, curBus = 1;   // curBus - 좌석표에서 보는 호차
    function seatMap(s) {
        $("seatSec").hidden = !(s.seats > 0);
        if (!(s.seats > 0)) return;
        if (curBus > (s.buses || 1)) curBus = 1;
        $("busTabs").hidden = !(s.buses > 1);
        if (s.buses > 1) {
            var tabs = [];
            for (var b = 1; b <= s.buses; b++) {
                var on = (s.members || []).filter(function (m) { return m.bus === b && m.seat && !m.cancelled; });
                var sos = on.some(function (m) { return m.sos; });
                tabs.push("<button type=\"button\" data-bus=\"" + b + "\" class=\"" + (b === curBus ? "on" : "") + "\">" + (sos ? "🆘 " : "") + T(b + "호차 ", "Bus " + b + ": ") + on.length + "</button>");
            }
            $("busTabs").innerHTML = tabs.join("");
        }
        var by = {}, cells = [], n = seatsOf(s, curBus);
        (s.members || []).forEach(function (m) { if (m.seat && m.bus === curBus && (!by[m.seat] || by[m.seat].cancelled)) by[m.seat] = m; });
        for (var k = 1; k <= n; k++) {
            var at = seatPos(k, n), m = by[k], cls = "s", label = "";
            if (m) {
                cls += m.sos ? " sos" : m.cancelled ? " join" : m.aboard ? " back" : m.boarded ? " board" : " join";   // join = 안 탐(2026-10-27 홍TV님 - 예약 · 인솔 · 참가 표시는 없앰, 출발 탑승이면 됨)
                if (s.departed && !m.cancelled && !m.sos && !m.aboard && silent(m)) cls += " old";
                label = "<small>" + esc(m.nick) + "</small>";
                if (m.id === picked) cls += " pick";
            }
            cells.push("<div class=\"" + cls + "\" data-seat=\"" + k + "\" style=\"grid-column:" + at.col + ";grid-row:" + at.row + "\""
                + (m ? " title=\"" + esc(m.nick + (m.stop ? " · " + m.stop : "")) + "\"" : "") + ">" + k + label + "</div>");
        }
        cells.push("<div class=\"s drv\" style=\"grid-column:1;grid-row:1\" title=\"" + T("운전석", "Driver's seat") + "\"><small>" + T("운전", "Driver") + "</small></div>");   // 🛞 은 PC 글꼴에서 □ 로 보였음
        cells.push("<div class=\"s drv door\" style=\"grid-column:" + (wide(n) ? 5 : 4) + ";grid-row:1\"><small>" + T("앞문", "Door") + "</small></div>");
        if (!n) cells = ["<p class=\"tip\" style=\"grid-column:1 / -1\">" + T("이 차는 좌석표가 없습니다(자리를 안 정함) - 회원 목록에서 보세요.", "This bus has no seat map (free seating) - see the member list.") + "</p>"];
        $("seatMap").style.gridTemplateColumns = wide(n) ? "minmax(0, 1fr) minmax(0, 1fr) minmax(20px, .7fr) minmax(0, 1fr) minmax(0, 1fr)" : "";   // 2-2 는 다섯 칸, 2-1 은 CSS 네 칸
        $("seatMap").innerHTML = cells.join("");
        var seated = (s.members || []).filter(function (m) { return m.seat && !m.cancelled && m.bus === curBus; });
        $("seatSum").textContent = busLabel(s, curBus) + T("명단 ", "Listed ") + seated.length + T(" · 출발 탑승 ", " · Boarded ")
            + seated.filter(function (m) { return m.boarded; }).length + T(" · 하산 탑승 ", " · Back on bus ") + seated.filter(function (m) { return m.aboard; }).length;
        // 탑승지별 인원(2026-10-27 홍TV님 "사당 2명, 양재 1명, 복정 1명") - 회원이 참가할 때 고른 탑승지, 고르지 않은 사람은 "탑승지 모름"
        var hk = (s.members || []).filter(function (m) { return m.role === "hiker" && !m.cancelled; });
        var none = hk.filter(function (m) { return !m.stop || (s.stops || []).indexOf(m.stop) < 0; }).length;
        $("stopSum").innerHTML = (s.stops || []).length ? (s.stops || []).map(function (t) {
            return "<b>" + esc(t) + "</b> " + hk.filter(function (m) { return m.stop === t; }).length + T("명", "");
        }).join(" · ") + (none ? T(" · 탑승지 모름 ", " · stop unknown ") + none + T("명", "") : "") + (s.buses > 1 ? T(" (모든 호차)", " (all buses)") : "") : "";
    }

    $("busTabs").addEventListener("click", function (e) {
        var b = e.target.closest("[data-bus]");
        if (!b || !state) return;
        curBus = +b.getAttribute("data-bus");
        pick(null);
        seatMap(state);
        busTip();
    });
    function memberAt(k) {
        var all = state ? (state.members || []).filter(function (x) { return x.seat === k && x.bus === curBus; }) : [];
        return all.filter(function (x) { return !x.cancelled; })[0] || all[0];
    }
    function pickedMember() { return state && (state.members || []).filter(function (x) { return x.id === picked; })[0]; }
    function pick(m) {
        picked = m ? m.id : null;
        moving = false;
        $("seatMap").classList.remove("moving");
        $("seatAct").hidden = !m;
        if (!m) return;
        $("seatActName").innerHTML = "<b>" + seatName(state, m.bus, m.seat) + " " + esc(m.nick) + "</b>" + (m.stop ? " · " + esc(m.stop) : "") + " · " + (m.cancelled ? T("안 탐", "Not on bus") : agoText(m.ago));
        $("actBoard").textContent = m.cancelled ? T("✅ 출발 탑승", "✅ Boarded") : m.boarded ? T("출발 탑승 취소", "Undo boarding") : T("✅ 출발 탑승", "✅ Boarded");
        stopOptions($("actStop"), state.stops, m.stop, null, state);
        $("actStopBox").hidden = !(state.stops || []).length;
        $("actKick").hidden = state.role !== "lead";
    }
    $("seatMap").addEventListener("click", function (e) {
        var el = e.target.closest("[data-seat]");
        if (!el || !state) return;
        var k = +el.getAttribute("data-seat"), p = RFParty.get(), m = memberAt(k);
        if (moving) {
            var who = pickedMember();
            if (!who || (m && m.id === who.id)) { pick(null); seatMap(state); roomMsg(""); return; }
            if (m && !m.cancelled) { roomMsg(T(busLabel(state, curBus) + k + "번 자리에는 " + m.nick + " 님이 있습니다. 빈자리를 누르세요.", seatName(state, curBus, k) + " is taken by " + m.nick + ". Tap an empty seat.")); return; }
            RFParty.post("seat", { token: p.token, id: who.id, bus: curBus, seat: k, stop: who.stop || null }).then(function (j) { pick(null); render(j); roomMsg(T(who.nick + " 님을 " + busLabel(state, curBus) + k + "번으로 옮겼습니다.", "Moved " + who.nick + " to " + seatName(state, curBus, k) + ".")); })
                .catch(function (er) { roomMsg(enMsg(er.message)); });
            return;
        }
        if (m) { pick(m); seatMap(state); return; }
        pick(null);   // 빈자리 - 할 일 없음(2026-10-27 홍TV님 - 예약 · 인솔 표시는 없앰)
        seatMap(state);
    });
    $("actKick").addEventListener("click", function () { kick(pickedMember()); });
    $("actBoard").addEventListener("click", function () {
        var m = pickedMember(), p = RFParty.get();
        if (!m) return;
        RFParty.post("mark", m.cancelled ? { token: p.token, id: m.id, what: "boarded", on: true } : { token: p.token, bus: m.bus, seat: m.seat, on: !m.boarded }).then(function (j) { render(j); pick(pickedMember()); }).catch(function (er) { roomMsg(enMsg(er.message)); });
    });
    $("actMove").addEventListener("click", function () {
        if (!pickedMember()) return;
        moving = true;
        $("seatMap").classList.add("moving");
        roomMsg(T("옮길 빈자리를 누르세요. (그만두려면 같은 자리를 다시 누르세요)", "Tap an empty seat to move to. (Tap the same seat again to stop)"));
    });
    $("actMap").addEventListener("click", function () {
        var m = pickedMember();
        if (m && m.lat != null && map) { map.easeTo({ center: [m.lon, m.lat], zoom: Math.max(map.getZoom(), 15) }); window.scrollTo({ top: $("mapBox").offsetTop - 70, behavior: "smooth" }); }
        else roomMsg(T("아직 위치가 없습니다.", "No location yet."));
    });
    $("actTrail").addEventListener("click", function () {   // 좌석표 메뉴에서도(2026-10-21 PC: 자리를 누르면 메뉴만 나와 헷갈렸음)
        var m = pickedMember();
        if (!m) return;
        if (m.lat != null && map) map.easeTo({ center: [m.lon, m.lat], zoom: Math.max(map.getZoom(), 14) });
        showTrail(m);
        window.scrollTo({ top: $("mapBox").offsetTop - 120, behavior: "smooth" });   // 지도 위 안내 띠(mapMsg)까지 보이게 - 숨어 있으면 offsetTop 이 0
    });
    $("actStop").addEventListener("change", function () {
        var m = pickedMember(), p = RFParty.get();
        if (!m) return;
        RFParty.post("seat", { token: p.token, id: m.id, bus: m.bus, seat: m.seat, stop: $("actStop").value || null }).then(function (j) { render(j); pick(pickedMember()); }).catch(function (er) { roomMsg(enMsg(er.message)); });
    });

    // ------------------------------------------------------------------ 지도

    /** MapLibre 를 그때 받음(한 번만, 못 받으면 다음에 다시) - 대기실 · 방 만들기에서는 받지 않음(2026-11-03 홍TV님 점검 P4). */
    var MAPLIBRE_JS = "vendor/maplibre-gl-5.24.0/maplibre-gl.js", maplibreP = null;
    function loadMaplibre() {
        if (window.maplibregl) return Promise.resolve();
        return maplibreP || (maplibreP = new Promise(function (ok, no) {
            var s = document.createElement("script");
            s.src = MAPLIBRE_JS;
            s.onload = ok;
            s.onerror = function () { maplibreP = null; no(new Error("maplibre")); };
            document.head.appendChild(s);
        }));
    }

    var mapStarting = false;
    function startMap() {
        if (map || mapStarting) return;
        mapStarting = true;
        Promise.all([loadMaplibre(), fetch("api/map-config").then(function (r) { return r.json(); }).catch(function () { return {}; })]).then(function (r) {
            var c = r[1];
            var cfg = { demUrl: c.demUrl || "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png", vworldKey: c.vworldKey || null };
            map = new maplibregl.Map({ container: "map", style: RF.baseStyle(cfg), center: [127.8, 36.3], zoom: 6, locale: RF.mapLocale(),
                attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false });
            map.touchZoomRotate.disableRotation();
            map.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
            map.addControl(new maplibregl.ScaleControl({ maxWidth: 90 }), "bottom-left");
            map.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true }), "bottom-right");
            map.once("load", function () {
                map.addSource("trail", { type: "geojson", data: trailData });   // 회원 지나온 길(인솔자)
                map.addLayer({ id: "trail", type: "line", source: "trail", paint: { "line-color": "#ff922b", "line-width": 4, "line-opacity": 0.85 }, layout: { "line-cap": "round", "line-join": "round" } });
                if (state) drawMap(state, true);
            });
        }).catch(function () { /* 지도 없이(목록 · 좌석표는 그대로) - 다음에 방을 열 때 다시 */ }).then(function () { mapStarting = false; });
    }

    var fitted = false;
    function drawMap(s, force) {
        if (!map || !map.loaded()) return;
        var seen = {}, pts = [];
        function put(key, lon, lat, cls, label) {
            seen[key] = 1;
            pts.push([lon, lat]);
            var mk = marks[key];
            if (!mk) {
                var el = document.createElement("div");
                el.innerHTML = "<div class=\"d\"></div><div class=\"l\"></div>";
                mk = marks[key] = new maplibregl.Marker({ element: el, anchor: "top", offset: [0, -9] }).setLngLat([lon, lat]).addTo(map);
            }
            mk.setLngLat([lon, lat]);
            mk.getElement().className = "pm " + cls;
            mk.getElement().querySelector(".l").textContent = label;
            if (cls.indexOf("bus") >= 0) mk.getElement().querySelector(".d").textContent = "🚌";
        }
        (s.members || []).forEach(function (m) {
            if (m.lat == null || m.cancelled && !m.sos) return;   // 취소 회원도 SOS 면 자리를 보임(2026-11-03 홍TV님)
            var cls = m.sos ? "sos" : m.aboard ? "aboard" : m.role === "lead" ? "lead" : (m.ago > OLD_S ? "old" : "");
            put("m" + m.id, m.lon, m.lat, cls, (m.id === s.me ? T("나", "Me") : m.nick) + (m.ago > OLD_S ? " · " + agoText(m.ago) : ""));
        });
        var meShown = (s.members || []).some(function (m) { return m.id === s.me && m.lat != null; });
        if (!meShown && lastPos) put("me", lastPos.lon, lastPos.lat, "lead", T("나", "Me"));   // 출발 전(서버가 아직 안 받음)에도 내 위치는 보이게
        (s.busPins || []).forEach(function (b) { put("bus" + b.bus, b.lon, b.lat, "bus", s.buses > 1 ? T(b.bus + "호차", "Bus " + b.bus) : T("버스", "Bus")); });
        Object.keys(marks).forEach(function (k) { if (!seen[k]) { marks[k].remove(); delete marks[k]; } });
        if ((!fitted || force) && pts.length) {
            fitted = true;
            if (pts.length === 1) map.jumpTo({ center: pts[0], zoom: 14 });
            else {
                var b = new maplibregl.LngLatBounds(pts[0], pts[0]);
                pts.forEach(function (x) { b.extend(x); });
                map.fitBounds(b, { padding: 50, maxZoom: 15, duration: 0 });
            }
        }
    }

    // ------------------------------------------------------------------ 단추

    /** 참가 링크 · 안내 글(카톡 · 문자). */
    function inviteUrl() { var p = RFParty.get() || {}; return location.origin + location.pathname + "?c=" + p.code + (EN ? "&lang=en" : ""); }   // 영어 화면에서 보낸 링크는 영어로
    function inviteText() {
        var p = RFParty.get() || {}, s = state || {};
        return "[" + (s.name || p.name || T("산악회", "Hiking club")) + T("] routefly 산악회 방\n", "] routefly hiking club room\n")
            + (s.departAt ? T("출발 ", "Departs ") + when(s.departAt) + "\n" : "")
            + (platesText(s) ? T("차량 ", "Bus ") + platesText(s) + "\n" : "")
            + ((s.stops || []).length ? T("탑승지 ", "Pickup ") + s.stops.map(function (x) { return stopLabel(s, x); }).join(" · ") + (s.stopTimes ? T(" (정각에 출발합니다 - 미리 와 계세요)", " (the bus leaves on time - please be there early)") : "") + "\n" : "")
            + (s.leaderName || s.leaderPhone ? T("인솔자 ", "Leader ") + (s.leaderName || "") + (s.leaderPhone ? " " + s.leaderPhone : "") + "\n" : "")
            + T("방 코드 ", "Room code ") + p.code + T(" - 아래 링크로 들어와 예약한 이름만 넣으면 됩니다. 산행 날 따라가기 화면을 켜 두면 인솔자에게 위치가 갑니다.\n", " - open the link below and enter the name you booked with. On the day, keep the trail guide open so your leader can see where you are.\n") + inviteUrl();
    }
    function inviteMsg(t) { $("inviteMsg").textContent = t; }
    /** 안내 글 복사 단추 바로 아래(2026-10-27 홍TV님). "복사했습니다" 는 10초 뒤 지움(2026-11-02 홍TV님) - 못 했을 때 안내는 그대로 둠(할 일이 남음). */
    function copyMsg(t, stay) {
        var n = $("copyMsg");
        n.textContent = t;
        clearTimeout(n.rfTimer);
        if (!stay) n.rfTimer = setTimeout(function () { n.textContent = ""; }, 10000);
    }
    /** 안내 글 복사 - 한 길로만(2026-10-20 홍TV님 "복사하면 문구가 두 번": 복사 + 확인 창이 겹칠 수 있던 것을 없앰). */
    function copyInvite() {
        var text = inviteText();
        function old() {   // 클립보드 API 가 없거나 막힌 브라우저 · 앱 - 숨은 칸에 넣고 복사
            var ta = document.createElement("textarea");
            ta.value = text; ta.setAttribute("readonly", ""); ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;";
            document.body.appendChild(ta); ta.select();
            var ok = false;
            try { ok = document.execCommand("copy"); } catch (e) { /* 못 함 */ }
            document.body.removeChild(ta);
            copyMsg(ok ? T("✅ 복사했습니다. 카톡 · 문자 창에 길게 눌러 붙여 넣으세요.", "✅ Copied. Long-press in a KakaoTalk or text message to paste.") : T("복사하지 못했습니다. 위 링크 칸을 길게 눌러 복사해 주세요.", "Couldn't copy. Long-press the link box above to copy it."), !ok);
        }
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { copyMsg(T("✅ 복사했습니다. 카톡 · 문자 창에 길게 눌러 붙여 넣으세요.", "✅ Copied. Long-press in a KakaoTalk or text message to paste.")); }, old);
        else old();
    }
    /** 현장 참가 QR - 참가 링크를 크게(화면 밝기 그대로 비추면 됨). qrcode-generator(MIT) 가 없으면 코드만. 방마다 QR 하나(2026-10-27 홍TV님 - 탑승지 고르기 뺌). */
    /** QR 창 - url 을 QR 로, 위 · 아래 글과 코드. 회원 참가 QR · 내 핸드폰에서도 보기(공동 인솔자 코드)가 같이 씀. */
    function showQr(url, head, codeLabel, code, tip) {
        $("qrHead").textContent = head;
        $("qrCodeLabel").textContent = codeLabel;
        $("qrCode").textContent = code || "";
        $("qrTip").textContent = tip;
        $("qrImg").innerHTML = "";
        RFParty.qrLib().then(function (qr) {   // QR 스크립트는 처음 쓸 때 받음(2026-11-02 홍TV님 속도 점검)
            if (!qr) return;
            var q = qr(0, "M");   // 0 - 크기 저절로, M - 15% 가려져도 읽힘
            q.addData(url);
            q.make();
            $("qrImg").innerHTML = q.createSvgTag({ cellSize: 6, margin: 4, scalable: true });
        });
        $("qrBox").hidden = false;
    }
    $("qrBtn").addEventListener("click", function () {
        var p = RFParty.get() || {};
        // &on=1 - 버스에서 찍는 QR: 출발 1시간 전부터면 들어오면서 탑승까지(2026-10-24 홍TV님)
        showQr(inviteUrl() + "&on=1", T("📱 폰 카메라로 비추면 참가 화면이 열립니다", "📱 Point a phone camera here to open the join screen"), T("방 코드", "Room code"), p.code,
            T("카메라가 안 되면 routefly.kr 에서 산악회 방 → 참가하기 → 이 코드를 치세요.", "Camera not working? On routefly.kr go to Hiking club room → Join → type this code."));
    });
    // 내 핸드폰에서도 보기(2026-10-27 홍TV님 - PC 에서 방을 만들면 핸드폰은 인솔자 열쇠가 없음): 공동 인솔자 코드가 채워진 참가 화면 QR
    // 주 인솔자 내 폰: 10분 · 한 번 쓰는 코드로 같은 사람(보조 자리를 쓰지 않음, 2026-10-28)
    var MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
    $("myPhoneBtn").addEventListener("click", function () {
        var p = RFParty.get();
        if (!p) return;
        RFParty.post("mecode", { token: p.token }).then(function (j) {
            showQr(location.origin + location.pathname + "?c=" + encodeURIComponent(j.code) + (EN ? "&lang=en" : ""),
                // 다른 기기에서도 보기(2026-10-28 홍TV님): PC → 내 폰, 폰 → 다른 폰 · 태블릿(배터리가 떨어질 때 넘기기)
                MOBILE ? T("📱 다른 폰 · 태블릿 카메라로 찍으세요 - 그 기기에도 이 주 인솔자 화면이 열립니다(이 폰으로는 못 찍음)", "📱 Scan with another phone or tablet - this leader screen opens there too (this phone can't scan itself)")
                    : T("📱 내 핸드폰 카메라로 찍으세요 - 핸드폰에도 이 주 인솔자 화면이 열립니다", "📱 Scan with your phone - this leader screen opens there too"),
                T("다른 기기 코드", "Device code"), j.code,
                T(j.min + "분 안에 한 번만 쓸 수 있습니다. 다른 사람에게 보여 주지 마세요.", "Works once within " + j.min + " min. Don't show it to anyone else."));
        }).catch(function (e) { roomMsg(enMsg(e.message)); });
    });
    $("assistQrBtn").addEventListener("click", function () {
        var code = $("leadCode").textContent;
        if (!code) return;
        showQr(location.origin + location.pathname + "?c=" + encodeURIComponent(code) + (EN ? "&lang=en" : ""),
            T("📱 보조 인솔자 핸드폰 카메라로 찍으세요 - 이름을 넣으면 보조 인솔자로 들어옵니다", "📱 Assistant leader scans this - enters a name and joins as assistant"),
            T("보조 인솔자 코드", "Assistant leader code"), code,
            T("이 QR 은 보조 인솔자용입니다. 회원에게 보여 주지 마세요(회원에게는 \"회원 방 코드 QR\").", "For assistant leaders only - don't show it to members (use \"Member room code QR\" for them)."));
    });
    $("newCodeBtn").addEventListener("click", function () {
        var p = RFParty.get();
        if (!p) return;
        ask(T("보조 인솔자 코드를 새로 바꿀까요?\n옛 코드로는 더 들어올 수 없습니다. 이미 들어온 보조 인솔자는 그대로입니다(필요하면 명단에서 ✕).", "Change the assistant leader code?\nThe old code stops working. Assistants already in stay (remove with ✕ if needed).")).then(function (ok) {
            if (!ok) return;
            RFParty.post("leadcode", { token: p.token }).then(function (j) { $("leadCode").textContent = j.leadCode; roomMsg(T("새 보조 인솔자 코드: ", "New assistant code: ") + j.leadCode); }).catch(function (e) { roomMsg(enMsg(e.message)); });
        });
    });
    $("qrClose").addEventListener("click", function () { $("qrBox").hidden = true; });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("qrBox").hidden) $("qrBox").hidden = true; });   // Esc 로 닫기(2026-10-28 접근성)
    $("qrBox").addEventListener("click", function (e) { if (e.target === this) this.hidden = true; });

    /**
     * NFC 스티커에 참가 링크 쓰기(2026-10-20 홍TV님 - 쓰고 안 쓰고는 인솔자가 고름). 안드로이드 크롬은 Web NFC, routefly 앱은 RfNfc(앱 웹뷰에는 Web NFC 가 없음, 2026-10-27).
     * 스티커(NTAG213/215 등)를 버스 문 · 명찰에 붙여 두면 회원은 폰을 대기만 하면 참가 화면이 열림(안드로이드 · 아이폰 XS 이후 읽기). 산행마다 다시 씀.
     */
    var nfcStop = null;
    var NFC = NATIVE ? (CAP.Plugins && CAP.Plugins.RfNfc) || null : null;   // 옛 설치본엔 없음(null)
    // 앱 웹뷰에도 NDEFReader 이름은 있지만 쓰면 NotAllowedError(10-27 폰 시험) - 앱이면 RfNfc 를 먼저 씀
    if (!NFC && "NDEFReader" in window) $("nfcRow").hidden = false;
    else if (NFC) Promise.resolve(NFC.status()).then(function (r) { if (r && r.supported) $("nfcRow").hidden = false; }).catch(function () { /* 없음 */ });
    var NFC_IDLE = function () { return T("📶 NFC 스티커에 쓰기 (대기만 하면 참가)", "📶 Write to NFC sticker (tap a phone to join)"); };
    function nfcErr(code) {
        return code === "cancelled" || code === "AbortError" || code === "timeout" ? T("NFC 쓰기를 그만두었습니다.", "Stopped writing NFC.")
            : code === "off" ? T("NFC 가 꺼져 있습니다. 폰 설정에서 NFC 를 켜고 다시 눌러 주세요.", "NFC is off. Turn on NFC in phone settings and try again.")
            : code === "NotAllowedError" ? T("NFC 권한이 없습니다. 폰 설정에서 NFC 를 켜고, 크롬의 NFC 허용을 눌러 주세요.", "No NFC permission. Turn on NFC in phone settings and allow NFC in Chrome.")
            : code === "NotSupportedError" || code === "unsupported" ? T("이 폰은 NFC 쓰기가 안 됩니다.", "This phone can't write NFC.")
            : code === "readonly" ? T("잠긴 스티커라 쓸 수 없습니다. 새 스티커를 써 주세요.", "This sticker is locked. Use a new one.")
            : code === "small" ? T("스티커 용량이 작습니다. NTAG213 이상을 써 주세요.", "The sticker is too small. Use NTAG213 or larger.")
            : T("쓰지 못했습니다. 스티커를 떼었다가 다시 대 보세요(잠긴 스티커는 안 됨).", "Couldn't write. Move the phone away and try again (locked stickers won't work).");
    }
    $("nfcBtn").addEventListener("click", function () {
        if (nfcStop) { nfcStop(); return; }
        var url = inviteUrl() + "&on=1", btn = this, timer;   // 버스에 붙이는 스티커 - 탑승까지
        btn.textContent = T("📶 스티커에 폰 뒷면을 대세요… (누르면 그만)", "📶 Hold the back of your phone to the sticker… (tap to stop)");
        inviteMsg(T("NFC 를 켜 두고, 스티커에 폰 뒷면(카메라 아래쯤)을 1~2초 대세요.", "Turn NFC on and hold the back of your phone (below the camera) to the sticker for 1-2 seconds."));
        function done(t) { clearTimeout(timer); nfcStop = null; btn.textContent = NFC_IDLE(); inviteMsg(t); }
        var OK = T("✅ 스티커에 썼습니다. 회원이 폰을 대면 이 방 참가 화면이 열립니다.", "✅ Written. When members tap their phone on it, this room's join page opens.");
        if (NFC) {   // 앱 - 30초는 앱이 셈
            nfcStop = function () { Promise.resolve(NFC.cancel()).catch(function () { /* 이미 끝 */ }); };
            Promise.resolve(NFC.write({ url: url })).then(function () { done(OK); }, function (e) { done(nfcErr(e && (e.code || e.message))); });
            return;
        }
        var ctl = new AbortController();
        nfcStop = function () { ctl.abort(); };
        timer = setTimeout(function () { ctl.abort(); }, 30000);
        new NDEFReader().write({ records: [{ recordType: "url", data: url }] }, { signal: ctl.signal, overwrite: true })
            .then(function () { done(OK); }, function (e) { done(nfcErr(e && e.name)); });
    });

    $("copyBtn").addEventListener("click", copyInvite);
    $("inviteUrl").addEventListener("focus", function () { this.select(); });


    /** 차량번호 · 버스 자리를 고칠 호차 - 좌석표 탭. */
    function busTip() {
        if (!state) return;
        // 하산 뒤 버스 찾기(2026-10-27 홍TV님 "이게 뭐야?") - 버스가 선 곳에서 누르면 회원 따라가기에 "🚌 우리 버스"(카카오맵)
        // 위 설명은 party.html 에 - 여기는 호차와 지금 알린 자리가 있는지만(2026-10-27 홍TV님 - 버스 위치 알리기를 따로 묶음)
        var pin = (state.busPins || []).some(function (b) { return b.bus === curBus; });
        $("busTip").textContent = (state.buses > 1 ? T("좌석표에서 고른 " + curBus + "호차의 위치입니다. ", "This is for bus " + curBus + " (chosen on the seat map). ") : "")
            + (pin ? T("✅ 알린 자리가 있습니다(지도의 🚌).", "✅ A bus location is set (🚌 on the map).") : T("아직 알린 자리가 없습니다.", "No bus location set yet."));
    }
    /** 차량번호 고치기 - 호차마다 물음(빈칸이면 지움). 회원 따라가기 줄 · 안내 글에 바로 나감. */
    $("bar").addEventListener("click", function (e) {
        if (!e.target.closest("#plateEdit") || !state) return;
        var p = RFParty.get(), n = state.buses || 1, jobs = [];
        function askBus(b) {   // 호차마다 차례로(취소하면 거기까지)
            if (b > n) return Promise.resolve();
            return askText(T((n > 1 ? b + "호차 " : "") + "차량번호 (예: 서울70사1234, 지우려면 빈칸)", (n > 1 ? "Bus " + b + " p" : "P") + "late number (e.g. 서울70사1234, empty to clear)"), plateOf(state, b)).then(function (v) {
                if (v == null) return;
                if (v.trim() !== plateOf(state, b)) jobs.push({ bus: b, plate: v.trim() });
                return askBus(b + 1);
            });
        }
        askBus(1).then(function () { return jobs.reduce(function (pr, x) { return pr.then(function () { return RFParty.post("plate", { token: p.token, bus: x.bus, plate: x.plate }); }); }, Promise.resolve(null)); })
            .then(function (j) { if (j) { render(j); roomMsg(T("차량번호를 고쳤습니다. 회원 화면에 바로 나갑니다.", "Plate number updated. Members see it right away.")); } })
            .catch(function (er) { er.ended ? fail(er) : roomMsg(enMsg(er.message)); });
    });

    $("busBtn").addEventListener("click", function () {
        var p = RFParty.get();
        here(function (lat, lon) { RFParty.post("bus", { token: p.token, bus: curBus, lat: +lat.toFixed(6), lon: +lon.toFixed(6) }).then(function (j) { render(j); roomMsg(T("📍 " + (state.buses > 1 ? curBus + "호차 " : "") + "버스 위치를 지금 내 자리로 정했습니다. 회원 화면에 \"🚌 우리 버스\" 가 나갑니다.", "📍 Bus" + (state.buses > 1 ? " " + curBus : "") + " location set to where you are. Members now see \"🚌 Our bus\".")); }).catch(actFail); });
    });

    // 예약 명단 넣기(2026-10-24 홍TV님) - 이름 · 좌석만, 회원이 같은 이름으로 들어오면 그 사람
    // 2026-10-28 홍TV님 "TXT나 엑셀 등 문서로 업로드 돼?" - 엑셀 표 붙여 넣기 · TXT · CSV 파일. 이 기기에서 읽어 이름 · 좌석만(RF.rosterRead),
    // 미리 보여 주고 40명씩 나눠 보냄(서버 본문 4KB). 전화번호 · 다른 칸은 서버로 가지 않음
    function rosterSubmit(text) {
        var r = RF.rosterRead(text), ppl = r.people;
        if (!ppl.length) { roomMsg(T("명단에서 이름을 찾지 못했습니다. \"홍길동 5 김철수 6\" 처럼, 또는 첫 줄에 \"이름 · 좌석\" 칸 이름이 있는 표로 넣어 주세요.", "No names found. Use \"Kim 5 Lee 6\" or a table whose first row has \"이름\" (name) and \"좌석\" (seat).")); return; }
        var show = ppl.slice(0, 8).map(function (x) { return x.name + (x.seat ? " " + (x.bus > 1 ? x.bus + "-" : "") + x.seat + T("번", "") : x.bus > 1 ? T(" " + x.bus + "호차", " bus " + x.bus) : ""); }).join(", ") + (ppl.length > 8 ? " …" : "");   // 좌석 없이 호차만도(10-28 PC)
        var noSeat = ppl.filter(function (x) { return !x.seat; }).length;
        var note = (r.phones ? T("\n📵 전화번호 " + r.phones + "개는 넣지 않습니다.", "\n📵 " + r.phones + " phone numbers are left out.") : "")
            + (r.dropped.length ? T("\n넣지 않는 칸: " + r.dropped.slice(0, 5).join(", "), "\nColumns left out: " + r.dropped.slice(0, 5).join(", ")) : "")
            + (noSeat ? T("\n좌석 없음 " + noSeat + "명.", "\n" + noSeat + " without a seat.") : "")
            + (state && (state.count || 0) + ppl.length > 300 ? T("\n⚠ 방은 300명까지입니다(지금 " + state.count + "명) - 이미 있는 사람을 빼고도 넘으면 넣지 못합니다.", "\n⚠ A room holds 300 (now " + state.count + ").") : "");
        ask(T("명단 " + ppl.length + "명을 넣을까요?\n", "Add " + ppl.length + " people to the list?\n") + show + note, { ok: T("명단에 넣기", "Add") }).then(function (ok) {
            if (!ok) return;
            // 이름 · 호차 · 좌석을 따로, 한 번에(2026-10-28 버그 점검 - 글로 다시 읽으면 "김철수2" · "2호차 15번" 이 틀렸고, 40명씩 나누면 한도 · 중복 판단이 어긋났음)
            return RFParty.post("roster", { token: RFParty.get().token, rows: ppl.slice(0, 300).map(function (x) { return { name: x.name, bus: x.bus, seat: x.seat }; }) }).then(function (j) {
                render(j);
                $("rosterText").value = "";
                roomMsg(T("명단에 " + j.added + "명을 넣었습니다" + (j.added < ppl.length ? "(이미 있는 " + (ppl.length - j.added) + "명은 건너뜀)" : "") + ". 좌석표 · 회원 목록에 \"핸드폰 없음\" 으로 보이고, 링크 · QR 로 같은 이름을 넣으면 그 사람이 됩니다.",
                    "Added " + j.added + " to the list" + (j.added < ppl.length ? " (" + (ppl.length - j.added) + " already there)" : "") + ". They show as \"No phone\" until they open the link · QR and enter the same name."));
            }).catch(actFail);
        });
    }
    $("rosterBtn").addEventListener("click", function () {
        var text = $("rosterText").value.trim();
        if (!text) { roomMsg(T("명단을 붙여 넣어 주세요.", "Paste the list first.")); return; }
        rosterSubmit(text);
    });
    $("rosterFileBtn").addEventListener("click", function () { $("rosterFile").value = ""; $("rosterFile").click(); });
    $("rosterFile").addEventListener("change", function () {
        var f = this.files && this.files[0];
        if (!f) return;
        if (/\.xlsx?$/i.test(f.name)) { roomMsg(T("엑셀 파일(.xlsx)은 바로 못 읽습니다. 엑셀에서 \"다른 이름으로 저장 → CSV\" 로 저장하거나, 표를 복사해 위 칸에 붙여 넣어 주세요.", "Can't read .xlsx directly. In Excel use Save As → CSV, or copy the table and paste it above.")); return; }
        if (f.size > 1024 * 1024) { roomMsg(T("파일이 너무 큽니다(1MB 까지).", "File too large (1 MB max).")); return; }
        f.arrayBuffer().then(function (buf) {
            var text, u = new Uint8Array(buf);
            if (u[0] === 0xFF && u[1] === 0xFE) text = new TextDecoder("utf-16le").decode(buf);   // 엑셀 "유니코드 텍스트(*.txt)"(2026-10-28 버그 점검)
            else if (u[0] === 0xFE && u[1] === 0xFF) text = new TextDecoder("utf-16be").decode(buf);
            else {
                try { text = new TextDecoder("utf-8", { fatal: true }).decode(buf); }
                catch (e) { text = new TextDecoder("euc-kr").decode(buf); }   // 한국어 엑셀의 "CSV(쉼표로 분리)" 는 EUC-KR
            }
            rosterSubmit(text);
        }).catch(function () { roomMsg(T("파일을 읽지 못했습니다.", "Could not read the file.")); });
    });
    $("noticeBtn").addEventListener("click", function () {
        var p = RFParty.get(), t = $("noticeText").value.trim();
        if (!t) return;
        RFParty.post("notice", { token: p.token, text: t }).then(function (j) { $("noticeText").value = ""; render(j); }).catch(actFail);
    });

    /** 탑승지 출발 시각(ms) - 방 출발 날의 HH:MM, 방 출발 앞뒤 12시간 안으로(서버 Party.stopAt 과 같음). 없으면 0. */
    function stopAtMs(s, i) {
        var t = s.stopTimes && s.stopTimes[i];
        if (!t || !s.departAt) return 0;
        var hm = t.split(":");
        // 한국 시각 기준 - 브라우저 시간대와 관계없이(+9시간)
        var k = new Date(s.departAt + 9 * 3600000);
        var base = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate(), +hm[0], +hm[1]) - 9 * 3600000;
        return base > s.departAt + 12 * 3600000 ? base - 86400000 : base < s.departAt - 12 * 3600000 ? base + 86400000 : base;   // 앞뒤 12시간 안으로
    }
    /** 버스가 어디쯤인지 - 탑승지 시각으로 저절로(2026-10-27 홍TV님 - 버스는 정각에 떠나 인솔자가 탑승지마다 누르지 않음). 시각이 없으면 "". */
    function busNow(s) {
        var st = s.stops || [], left = [], next = null;
        for (var i = 0; i < st.length; i++) {
            var at = stopAtMs(s, i);
            if (!at) return "";
            if (s.now >= at) left.push(st[i] + " " + s.stopTimes[i]); else if (!next) next = st[i] + " " + s.stopTimes[i];
        }
        if (!left.length) return "";
        return T("🚌 " + esc(left.join(" · ")) + " 출발함" + (next ? " · 다음 <b>" + esc(next) + "</b>" : " · 들머리로 가는 중"),
            "🚌 Left " + esc(left.join(" · ")) + (next ? " · next <b>" + esc(next) + "</b>" : " · heading to the trailhead"));
    }
    $("departBtn").addEventListener("click", function () {   // 산행 시작(2026-10-27 홍TV님) - 들머리에서 한 번, 그때까지 안 탄 사람은 안 탐
        var p = RFParty.get(), not = (state.members || []).filter(function (m) { return m.role === "hiker" && !m.boarded && !m.cancelled; });
        var names = not.map(function (m) { return (m.seat ? seatName(state, m.bus, m.seat) + " " : "") + m.nick; }).join(", ");
        ask(T("산행을 시작할까요?", "Start the hike?") + (not.length ? T("\n안 탄 " + not.length + "명(산행에서 빠짐): " + names + "\n(늦게 오면 좌석표에서 \"출발 탑승\"을 누르면 됩니다)",
            "\n" + not.length + " not on the bus (left out of the hike): " + names + "\n(If they come late, tap \"Boarded\" on the seat map)") : T("\n모두 탔습니다.", "\nEveryone is on the bus.")), { ok: T("🥾 산행 시작", "🥾 Start") }).then(function (ok) {
            if (!ok) return;
            RFParty.post("depart", { token: p.token }).then(function (j) { render(j); roomMsg(T("🥾 산행 시작! ", "🥾 Hike started! ") + (j.cancelledNow ? T("안 탐 " + j.cancelledNow + "명.", j.cancelledNow + " not on the bus.") : "")); }).catch(actFail);
        });
    });

    $("cancelTripBtn").addEventListener("click", function () {
        var p = RFParty.get();
        ask(T("산행을 취소할까요? 모든 회원 화면에 \"산행이 취소되었습니다\"가 뜨고 방이 닫힙니다. 되돌릴 수 없습니다.", "Cancel the hike? Every member sees \"The hike was cancelled\" and the room closes. This can't be undone."), { ok: T("산행 취소", "Cancel hike"), cancel: T("그대로 둠", "Keep"), danger: true }).then(officeSure).then(function (ok) {
            if (!ok) return;
            // 사유 창의 "취소 안 함"(2026-11-02 홍TV님 - 화살표 없이) · Esc 는 산행 취소를 멈춤(2026-10-28 PC: 큰 창의 "취소" 가 그만두기로 읽혀 사유 없이 취소됐음). 사유는 비워도 됨
            return askText(T("취소 사유(회사 화면에 남음, 예: 태풍 · 인원 미달)\n비워 두고 \"산행 취소하기\"를 눌러도 됩니다.", "Reason (kept on the office screen, e.g. typhoon)\nYou may leave it empty."), "",
                    { ok: T("산행 취소하기", "Cancel the hike"), cancel: T("취소 안 함", "Don't cancel"), danger: true }).then(function (why) {
                if (why == null) { roomMsg(T("산행 취소를 멈췄습니다. 방은 그대로입니다.", "Stopped - the room stays as it is.")); return; }
                endRoom({ token: p.token, cancel: true, why: why.slice(0, 60) });
            });
        });
    });

    $("leaveBtn").addEventListener("click", function () {
        ask(T("방을 나갈까요? 내 위치 보내기를 멈추고, 방에서 내 정보가 지워집니다.", "Leave the room? Your location stops being sent and your info is removed from the room."), { ok: T("나가기", "Leave"), danger: true }).then(function (ok) {
            if (!ok) return;
            quit("leave", { token: RFParty.get().token });
        });
    });

    $("endBtn").addEventListener("click", function () {
        ask(T("방을 끝낼까요? 산행이 끝난 것으로 모두의 위치가 지워지고 다시 열 수 없습니다.", "End the room? The hike is treated as finished, everyone's location is deleted, and it can't be reopened."), { ok: T("방 끝내기", "End room"), danger: true }).then(officeSure).then(function (ok) {
            if (ok) endRoom({ token: RFParty.get().token });
        });
    });
    /** 사무실이 방 끝내기 · 산행 취소 - 한 번 더(2026-11-02 홍TV님: 인솔자와 연락이 안 될 때만 쓰게). 인솔자 · 회원 자리는 그대로 ok. */
    function officeSure(ok) {
        if (!ok || !state || !state.officeMe) return ok;
        return ask(T("🏢 사무실에서 이 방을 닫습니다.\n인솔자와 모든 회원 화면에서 방이 끝나고(\"회사 사무실이 방을 끝냈습니다\" · 산행 취소), 되돌릴 수 없습니다.\n인솔자와 연락이 안 될 때만 써 주세요. 정말 닫을까요?",
            "🏢 The office is closing this room.\nThe leader and every member will see the room end (\"The office ended the room\" · hike cancelled), and it can't be undone.\nUse this only when you can't reach the leader. Really close it?"), { ok: T("사무실에서 닫기", "Close from the office"), cancel: T("그대로 둠", "Keep"), danger: true });
    }
    /**
     * 방 끝내기 · 산행 취소(2026-10-28): SOS 중이면 서버가 막음. 하산 확인이 안 된 회원이 있으면 한 번 더 묻고 force 로 다시 -
     * 그러면 회사 화면에 "하산 미확인 n명으로 끝냄" 이 남음.
     */
    function endRoom(body) {
        RFParty.post("end", body).then(function () { exit(); }).catch(function (e) {
            if (e && (e.ended || e.status === 410)) { exit(); return; }
            if (e && /^아직 하산 확인이/.test(e.message || "") && !body.force) {
                ask(e.message + T("\n\n그래도 끝낼까요? 회사 화면에 \"하산 미확인\"으로 남습니다.", "\n\nEnd anyway? It stays as \"not confirmed down\" on the office screen."), { ok: T("그래도 끝내기", "End anyway"), danger: true }).then(function (ok) { if (ok) { body.force = true; endRoom(body); } });
                return;
            }
            actFail(e);
        });
    }
    RFParty.ownSos = true;   // 이 화면은 SOS 를 따로 읽음
    $("alertBtn").addEventListener("click", function () {
        RFParty.alertsOn().then(function (ok) {
            roomMsg(ok ? T("🔔 폰 알림을 켰습니다. SOS · 앱 회원 10분 소식 없음 · 하산 마감 1시간 · 30분 전에 진동 · 소리 · 알림으로 알려 드립니다(따라가기 화면에서도).", "🔔 Alerts on: SOS, app members silent 10+ min, and 60/30 min before the deadline (also on the trail guide).")
                : T("🔔 알림 권한을 받지 못했습니다. 화면이 켜져 있을 때는 진동 · 소리로 알려 드립니다(폰 설정에서 알림을 허용해 주세요).", "🔔 No notification permission. While the screen is on you still get vibration and sound (allow notifications in phone settings)."));
            if (navigator.vibrate) navigator.vibrate(200);
        });
    });
    $("myDrop").addEventListener("change", function () {
        RFParty.post("drop", { token: RFParty.get().token, drop: this.value }).then(function (j) { render(j); roomMsg(T("⬇ 내 하차 지점을 바꿨습니다.", "⬇ Your drop-off is updated.")); }).catch(actFail);
    });
    $("list").addEventListener("change", function (e) {   // 명단 - 회원 하차 지점(버스 안에서 정하는 경우가 많음)
        var sel = e.target.closest && e.target.closest("select[data-drop]");
        if (!sel) return;
        sel.blur();   // 고른 뒤 포커스가 남으면 명단이 멈춤(10-28 PC)
        RFParty.post("drop", { token: RFParty.get().token, id: +sel.getAttribute("data-drop"), drop: sel.value }).then(render).catch(actFail);
    });
    $("list").addEventListener("change", function (e) {   // 명단 - 하산 탑승지
        var sel = e.target.closest && e.target.closest("select[data-pick]");
        if (!sel) return;
        sel.blur();
        RFParty.post("pickup", { token: RFParty.get().token, id: +sel.getAttribute("data-pick"), pickup: sel.value }).then(render).catch(actFail);
    });
    // 하차 지점 도착(2026-10-28 홍TV님 "소공원 골랐다가 한계령에서 갑자기 생각을 바꿔 내리는 경우도") - 버스 안 회원 폰에 "여기서 내리세요?"
    $("arriveRow").addEventListener("click", function (e) {
        var b = e.target.closest("[data-arrive]");
        if (!b) return;
        var d = b.getAttribute("data-arrive");
        ask(T(d + " 도착 - 버스 안 회원 폰에 \"지금 " + d + "입니다, 여기서 내리세요?\"를 15분 동안 띄울까요?\n(지금 내 위치를 하차 자리로 남겨, 앱 회원은 위치로도 내린 곳을 확인합니다)", "Arrived at " + d + " - show members on the bus \"Get off here?\" for 15 min?\n(Your current location is saved as the drop-off spot)"), { ok: T("⬇ 도착 알리기", "⬇ Announce") }).then(function (ok) {
        if (!ok) return;
        var at = lastPos && Date.now() - lastPos.t < 5 * 60000 ? lastPos : null;
        RFParty.post("arrive", { token: RFParty.get().token, drop: d, lat: at ? at.lat : null, lon: at ? at.lon : null }).then(function (j) { render(j); roomMsg(T("⬇ " + d + " 도착을 알렸습니다.", "⬇ Arrival at " + d + " announced.") + (at ? "" : T(" (내 위치가 없어 위치 확인은 안 됨)", " (no location - auto check off)"))); }).catch(actFail);
        });
    });
    $("officeLinkBtn").addEventListener("click", function () {
        var c = $("officeCode").value.trim().toUpperCase();
        if (c.length !== 6) { roomMsg(T("회사 코드 6글자를 넣어 주세요.", "Enter the 6-letter company code.")); return; }
        RFParty.post("link", { token: RFParty.get().token, office: c }).then(function (j) { render(j); roomMsg(T("🏢 회사 사무실에 올렸습니다.", "🏢 Linked to the company office.")); }).catch(actFail);
    });

    start();
    if (window.RF && RF.notifyDeploy) RF.notifyDeploy(["party.html", "js/party.js", "js/party-kit.js", "js/kit-party.js"], function () { return true; });   // 새 버전 띠(2026-10-20)
})();

// 글자 크기 "가+" - 위 줄 오른쪽(다른 화면과 같은 설정) · 그 옆 한/EN 단추(2026-10-22 - 같은 주소에 lang=en · lang=ko)
(function () {
    var top = document.getElementById("top");
    if (!top) return;
    if (window.RF && RF.themeButton) top.appendChild(RF.themeButton());   // ☀️ · 🌙(2026-11-21)
    if (window.RF && RF.textButton) top.appendChild(RF.textButton());
    var en = /[?&]lang=en\b/.test(location.search), b = document.createElement("button");
    b.type = "button";
    b.id = "langBtn";
    b.textContent = en ? "한" : "EN";
    b.title = en ? "한국어로 보기" : "View in English";
    b.setAttribute("aria-label", b.title);
    b.setAttribute("lang", en ? "ko" : "en");
    // .rfTextBtn 모양(그 클래스는 글자 크기 단추가 글을 바꿔 쓰므로 안 씀)
    b.style.cssText = "flex:0 0 auto;min-width:44px;height:34px;padding:0 8px;border-radius:17px;border:1px solid var(--ln);"
        + "background:transparent;color:var(--tx);font:bold 13px Arial,'Malgun Gothic',sans-serif;cursor:pointer;white-space:nowrap";
    b.addEventListener("click", function () {
        var u = new URLSearchParams(location.search);   // c= · s= 등은 그대로
        u.set("lang", en ? "ko" : "en");
        location.replace(location.pathname + "?" + u.toString() + location.hash);   // 기록을 쌓지 않음 - ‹ 뒤로 가 한 번에 연 화면으로(2026-11-03 PC 확인)
    });
    top.appendChild(b);
})();
