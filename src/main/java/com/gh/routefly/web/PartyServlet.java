package com.gh.routefly.web;

import java.io.BufferedReader;
import java.io.IOException;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 산악회 방 API(Party - 2026-10-20 홍TV님). 열쇠(token)는 주소가 아니라 본문으로(접속 기록에 남지 않게), 응답은 저장하지 않음(no-store).
 * <pre>
 * GET  /api/party/status                                  {enabled, app} - app: 앱을 플레이스토어에 올렸으면(app.released=true) 회원을 앱으로
 * POST /api/party/create {name, departAt, endAt, leaderName, leaderPhone, buses, seats, plates, stops}  인솔자 → 방 + 열쇠(buses 차량 수 · seats 한 대 좌석 · plates 호차별 차량번호)
 * POST /api/party/info   {code}                            참가 전 방 소개(이름 · 출발 · 인솔자 · 인원 · 좌석 수 · 탑승지 · 찬 좌석)
 * POST /api/party/join   {code, nick, role, bus, seat, stop, agree} 방 코드 → 회원(hiker), 공동 인솔자 코드 → 인솔자(lead) · 열쇠(role 은 코드가 정함) - agree(위치 제공 동의)가 true 여야
 * POST /api/party/loc    {token, lat, lon, acc, batt, sos, eta?, endLat?, endLon?} 내 위치(출발할 때부터 받음, eta · end - 따라가기 코스의 도착 예상 · 코스 끝, 2026-11-11. 남은 m(left)는 아무도 안 읽어 2026-11-12 뺌) → 방 화면
 * POST /api/party/ping   {token, batt, sos}               위치를 못 잡을 때 - 폰은 켜짐 · 배터리 · SOS(위치 없이)
 * POST /api/party/view   {token}                           방 화면
 * POST /api/party/board  {token}                           회원 - 이미 참가한 폰으로 버스 QR · NFC 를 찍음 = 출발 탑승
 * POST /api/party/say    {token, text}                     회원 - 인솔자에게 한 줄(80자, 1분에 한 번, 메모리에만)
 * POST /api/party/aboard {token, on, apart}                회원 - 하산 탑승(apart = 따로 귀가)
 * POST /api/party/seat   {token, id?, bus, seat, stop}          자리 · 탑승지 - 회원은 자기 것, 인솔자는 id 로 아무나
 * POST /api/party/mark   {token, bus, seat, on} · {token, id, what: boarded|aboard|apart, on} 인솔자 - 출발 탑승 · 하산 탑승 · 따로 귀가 체크
 * POST /api/party/depart {token}                           인솔자 - 출발(안 탄 사람 취소)
 * POST /api/party/notice {token, text} · /bus {token, bus, lat, lon} · /plate {token, bus, plate}  (인솔자)
 * POST /api/party/kick   {token, id}                       인솔자 - 회원 내보내기(그 폰은 410 "내보냈습니다")
 * POST /api/party/leave  {token} · /end {token, cancel, why, force}  나가기 · (주 인솔자 · 사무실) 방 끝내기 · 산행 취소 - SOS 중이면 막음, 하산 미확인이 있으면 force 없이는 막음
 * POST /api/party/leadcode {token} · /mecode {token} · /link {token, office}  주 인솔자 - 보조 인솔자 코드 바꾸기 · 내 폰 코드 · 회사 연결
 * POST /api/party/drop   {token, id?, drop}                하차 지점(2026-10-28) - 나, 인솔자는 id 로 아무나("버스 대기" 도)
 * POST /api/party/pickup {token, id?, pickup}            하산 탑승지(곳마다 출발 시각 - 하산 마감 알림이 이 시각으로). 방 만들 때 pickups · home(도착 예정(출발지로 돌아오는 시각 - 서울만이 아님))
 * POST /api/party/arrive {token, drop, lat, lon} · /alight {token, yes}  인솔자 - 하차 지점 도착 · 회원 - 여기서 내려요(위치로도 확인)
 * POST /api/party/office-edit {token, on}               사무실 자리 - 고치기 켜기(30분) · 끄기. 꺼져 있으면 OFFICE_EDIT 주소를 막음(2026-11-02 홍TV님)
 * POST /api/party/office/create {name} → {code, key}   회사 사무실 만들기(비밀 링크 = key)
 * POST /api/party/office/rooms {key} · /office/enter {key, code} · /office/detach {key, code}  사무실 - 방 목록(숫자) · 방 열기(인솔자 화면) · 방 빼기
 * POST /api/party/office/newkey {key} → {key} · /office/delete {key, name}  사무실 링크 바꾸기 · 사무실 없애기(회사 이름을 한 번 더)
 * POST /api/party/office/newcode {key} → {code}         회사 코드 바꾸기(이미 올라온 방은 그대로)
 * POST /api/party/office/rename {key, name} → {name}    회사 이름 바꾸기(올라온 방의 이름도 함께, 2026-10-29)
 * POST /api/party/office/bundle/new {keys:[…]} → {bundle} · /office/bundle {bundle} → {offices:[{key, name, code}]}
 *      · /office/bundle/add {bundle, key} · /office/bundle/remove {bundle, key} · /office/bundle/newkey {bundle} → {bundle}   내 사무실 묶음(2026-10-30)
 *      - 묶음 만들기 · 넣기 · 빼기 · 바꾸기는 운영자 기기(/stats 쿠키)만. /office/me → {owner} 로 화면이 단추를 보일지 정함
 * </pre>
 * 끝난 방 열쇠로 오면 410 + 까닭. 설정 party.enabled=true 가 아니면 status 말고는 404.
 */
@WebServlet(urlPatterns = {"/api/party/*"})
public class PartyServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;

    static boolean enabled() {
        return "true".equalsIgnoreCase(RouteflyConfig.get("party.enabled"));
    }

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if (!"/status".equals(req.getPathInfo())) { Json.fail(resp, 404, "없는 주소입니다."); return; }
        JsonObject o = new JsonObject();
        o.addProperty("success", true);
        o.addProperty("enabled", enabled());
        o.addProperty("app", "true".equalsIgnoreCase(RouteflyConfig.get("app.released")));
        Json.write(resp, 200, o, false);
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if (!enabled()) { Json.fail(resp, 404, "산악회 방은 준비 중입니다."); return; }
        // JSON 으로 보낸 것만(다른 누리집이 손님 브라우저로 몰래 보내는 text/plain 글을 막음 - 점검)
        String ct = req.getContentType();
        if (ct == null || !ct.toLowerCase().startsWith("application/json")) { Json.fail(resp, 415, "요청을 읽지 못했습니다."); return; }
        // IPv6 는 /64 로 묶음(점검: 주소마다 따로 세어 한 사람이 주소를 바꿔 가며 방 2000개를 채울 수 있었음)
        String path = req.getPathInfo(), ip = RateLimiter.group(SecurityFilter.clientIp(req.getRemoteAddr(), req.getHeader("CF-Connecting-IP"), req.getHeader("X-Forwarded-For")));
        long now = System.currentTimeMillis();
        // 운영자 기기인가(2026-10-30 홍TV님 "묶음 · 사무실 여럿은 나만") - 화면이 묶음 단추 · 사무실 하나 더 만들기를 보일지
        if ("/office/me".equals(path)) { JsonObject o = ok(); o.addProperty("owner", owner(req)); Json.write(resp, 200, o, false); return; }
        // 묶음 만들기 · 넣기 · 빼기 · 링크 바꾸기는 운영자 기기만(묶음 읽기 /office/bundle 은 묶음 열쇠로)
        if (ownerOnly(path) && !owner(req)) { Json.fail(resp, 403, "관리자 기기에서만 쓸 수 있습니다."); return; }
        // 회사 코드도 쳐 보기 막기(2026-10-28 보안 점검: /create · /link 의 회사 코드는 세지 않았음)
        boolean lookup = "/info".equals(path) || "/join".equals(path) || "/create".equals(path) || "/link".equals(path)
                || (path != null && path.startsWith("/office/") && !"/office/create".equals(path));
        String missKey = missKey(ip);
        // 틀린 횟수도 먼저 자리 잡기 - 맞으면 돌려줌(2026-11-22 점검: over 로 보고 틀린 뒤 take 하면 한꺼번에 보낸 요청이 모두 쳐 보기를 했음)
        if (lookup && !MISSES.take(missKey, now)) { Json.fail(resp, 429, "방 코드를 너무 많이 틀렸습니다. 10분 뒤 다시 해 주세요."); return; }
        boolean missed = false;
        // 만들기 한도는 먼저 셈(자리 잡기) - 실패하면 돌려줌(2026-10-29 보안 점검: over 로 보고 끝난 뒤 take 하면 한꺼번에 보낸 요청이 모두 지나갔음)
        // 만들기 · 사무실 한도는 /48 로 셈(2026-11-01 점검: /64 마다 따로 세어 /56 하나로 서버 전체 하루 한도를 다 쓸 수 있었음)
        String makeKey = missKey;
        boolean create = "/create".equals(path) && !owner(req);
        if (create && !reserve(CREATES, makeKey, CREATES_ALL, now)) { if (lookup) MISSES.give(missKey, now); Json.fail(resp, 429, "하루에 만들 수 있는 방 수를 넘었습니다. 내일 다시 해 주세요."); return; }
        if ("/office/rename".equals(path) && !RENAMES.take(makeKey, now)) { if (lookup) MISSES.give(missKey, now); Json.fail(resp, 429, "이름을 너무 자주 바꿨습니다. 1시간 뒤 다시 해 주세요."); return; }   // 2026-10-29 보안 점검 - 바꿀 때마다 파일 둘을 다시 씀. /48 로 셈(2026-11-22 점검: /64 를 바꿔 가며 한도를 피할 수 있었음)
        // 참가도 먼저 자리 잡기 - 실패하면 돌려줌(2026-11-01 점검: over 로 보고 끝난 뒤 take 하면 한꺼번에 보낸 요청이 모두 지나갔음)
        boolean join = "/join".equals(path);
        if (join && !JOINS.take(ip, now)) { if (lookup) MISSES.give(missKey, now); Json.fail(resp, 429, "한 곳에서 참가를 너무 많이 했습니다. 1시간 뒤 다시 해 주세요."); return; }
        boolean office = "/office/create".equals(path) && !owner(req);
        if (office && !reserve(OFFICES, makeKey, OFFICES_ALL, now)) { Json.fail(resp, 429, "하루에 만들 수 있는 사무실 수를 넘었습니다. 내일 다시 해 주세요."); return; }
        boolean ok = false;
        JsonObject in;
        try {
            in = body(req, "/roster".equals(path) ? 32_768 : 4096);   // 명단은 300줄을 한 번에(2026-10-28 - 40명씩 나눠 보내다 한도 · 중복 판단이 어긋났음)
        } catch (Exception e) {
            if (create) { CREATES.give(makeKey, now); CREATES_ALL.give("*", now); }
            if (office) { OFFICES.give(makeKey, now); OFFICES_ALL.give("*", now); }
            if (join) JOINS.give(ip, now);
            if (lookup) MISSES.give(missKey, now);
            Json.fail(resp, 400, "요청을 읽지 못했습니다.");
            return;
        }
        in.remove("_net");   // 서버가 넣는 칸 - 보낸 값은 버림
        if (join && ip.indexOf(':') >= 0) in.addProperty("_net", ip);   // IPv6 /64 만(IPv4 는 버스 와이파이 · 통신사 NAT 로 여럿이 같은 주소)
        try {
            JsonObject out = handle(Party.STORE, path, in, now);
            ok = true;   // 만든 것만 셈(점검: 날짜를 틀린 것도 세어 하루 막혔음) - 실패하면 아래 finally 가 돌려줌
            Json.write(resp, 200, out, false);
        } catch (Party.Ended e) {
            Json.fail(resp, 410, e.getMessage());
        } catch (IllegalArgumentException | IllegalStateException e) {
            if (lookup && e.getMessage() != null && e.getMessage().contains("찾지 못했습니다")) missed = true;   // 없는 코드 - 하나씩 쳐 보기 막기
            Json.fail(resp, 400, userMsg(e));
        } catch (SecurityException e) {
            if (lookup && path.startsWith("/office/")) missed = true;   // 틀린 사무실 링크 - 하나씩 쳐 보기 막기
            Json.fail(resp, 403, e.getMessage());
        } catch (RuntimeException e) {   // 칸 꼴이 틀림(Gson 등) - 내부 글은 내보내지 않음
            Json.fail(resp, 400, "요청을 읽지 못했습니다.");
        } finally {
            if (!ok && create) { CREATES.give(makeKey, now); CREATES_ALL.give("*", now); }
            if (!ok && office) { OFFICES.give(makeKey, now); OFFICES_ALL.give("*", now); }
            if (!ok && join) JOINS.give(ip, now);
            if (lookup && !missed) MISSES.give(missKey, now);   // 틀린 것만 남김
        }
    }

    /** IP 한도와 서버 전체 한도에 한 번씩 자리 잡기 - 둘 다 될 때만 true(하나만 되면 돌려줌). */
    static boolean reserve(Quota one, String ip, Quota all, long now) {
        if (!one.take(ip, now)) return false;
        if (all.take("*", now)) return true;
        one.give(ip, now);
        return false;
    }

    /** 방 만들기: IP(IPv6 는 /48) 마다 하루 5개(한 사람이 2000개를 채워 아무도 못 만들게 하는 것을 막음 - 점검). */
    static final Quota CREATES = new Quota(5, 24 * 3600_000L);
    /** 방 만들기 - 서버 전체 하루 300개(주소를 바꿔 가며 채우기 막기, 2026-10-22 점검). 운영자는 빼고 셈. */
    static final Quota CREATES_ALL = new Quota(300, 24 * 3600_000L);
    /**
     * 참가 - 한 곳(IP · IPv6 /64)에서 1시간에 120번. 처음엔 15번이었으나 출발하는 버스 안에서 인솔자가 "지금 등록하세요" 하면
     * 버스 와이파이 · 통신사 공유 주소 하나로 수십 명이 한꺼번에 들어옴(2026-10-22 홍TV님 "풀어줘") - 버스 두 대(120석)도 막히지 않게.
     * 프로그램으로 300명을 채우는 것만 늦춤(방 한도 MAX_MEMBERS 300).
     */
    static final Quota JOINS = new Quota(120, 3600_000L);
    /** 회사 이름 바꾸기 - IP 마다 1시간에 10번. */
    static final Quota RENAMES = new Quota(10, 3600_000L);
    /** 회사 사무실 만들기 - IP(IPv6 는 /48) 마다 하루 3곳. */
    static final Quota OFFICES = new Quota(3, 24 * 3600_000L);

    /** 순수 함수 - 운영자 기기만 부를 수 있는 주소(묶음 만들기 · 넣기 · 빼기 · 링크 바꾸기, 2026-10-30). */
    static boolean ownerOnly(String path) {
        return path != null && path.startsWith("/office/bundle/");
    }

    /** 운영자 기기(/stats 를 연 브라우저 · 앱 - 쿠키 값이 통계 열쇠에서 만든 값과 맞을 때)는 방 만들기 하루 제한을 받지 않음(2026-10-21 PC: 시험하다 막힘). */
    static boolean owner(HttpServletRequest req) {
        String key = RouteflyConfig.get("stats.key");
        if (key == null || key.length() < 12 || req.getCookies() == null) return false;
        String want = StatsServlet.ownerToken(key);
        for (jakarta.servlet.http.Cookie c : req.getCookies())
            if (StatsServlet.OWNER_COOKIE.equals(c.getName()) && java.security.MessageDigest.isEqual(want.getBytes(java.nio.charset.StandardCharsets.UTF_8), c.getValue().getBytes(java.nio.charset.StandardCharsets.UTF_8))) return true;
        return false;
    }
    /** 회사 사무실 만들기 - 서버 전체 하루 30곳(주소를 바꿔 가며 500곳을 채우기 막기, 2026-10-28 보안 점검). 운영자는 빼고 셈. */
    static final Quota OFFICES_ALL = new Quota(30, 24 * 3600_000L);

    /**
     * 틀린 코드 세는 묶음 - IPv6 는 /48 로 더 넓게(2026-10-28 보안 점검: 한 집이 받는 /56 · /48 안에서 /64 를 바꿔 가며 쳐 볼 수 있었음).
     * 방 · 사무실 만들기 한도와 공유 링크 열기(XferServlet)도 이렇게 묶음(2026-11-01 점검). 참가 한도는 그대로 /64(버스 안 여럿이 한꺼번에).
     */
    static String missKey(String ip) {
        if (ip == null || !ip.endsWith(":/64")) return ip;
        String[] h = ip.split(":");
        return h.length >= 3 ? h[0] + ":" + h[1] + ":" + h[2] + "::/48" : ip;
    }

    /** 없는 방 코드: IP 마다 10분에 20번(코드를 하나씩 쳐 보기 막기 - 점검). */
    static final Quota MISSES = new Quota(20, 600_000L);

    /** IP 마다 기간 안 횟수(메모리, 1만 곳까지 - 넘으면 오래된 것부터 버림). */
    static final class Quota {
        private final int max;
        private final long window;
        private final java.util.LinkedHashMap<String, java.util.ArrayDeque<Long>> hits = new java.util.LinkedHashMap<>(16, 0.75f, true) {
            private static final long serialVersionUID = 1L;
            @Override protected boolean removeEldestEntry(java.util.Map.Entry<String, java.util.ArrayDeque<Long>> e) { return size() > 10_000; }
        };
        Quota(int max, long window) { this.max = max; this.window = window; }

        /** add - 없으면 만듦(셀 때만). 보기 · 돌려주기는 만들지 않음(2026-11-01 점검: 보기만 해도 칸이 생겨 1만 곳이 차면 센 것이 밀려났음). */
        private java.util.ArrayDeque<Long> of(String ip, long now, boolean add) {
            String k = ip == null ? "" : ip;
            java.util.ArrayDeque<Long> q = add ? hits.computeIfAbsent(k, x -> new java.util.ArrayDeque<>()) : hits.get(k);
            if (q != null) while (!q.isEmpty() && now - q.peekFirst() > window) q.pollFirst();
            return q;
        }
        /** 이미 다 썼나(세지 않음). */
        synchronized boolean over(String ip, long now) {
            java.util.ArrayDeque<Long> q = of(ip, now, false);
            return q != null && q.size() >= max;
        }
        /** 자리 잡은 것을 돌려줌(가장 나중 것 하나). */
        synchronized void give(String ip, long now) {
            java.util.ArrayDeque<Long> q = of(ip, now, false);
            if (q != null && !q.isEmpty()) q.pollLast();
        }
        /** 한 번 셈 - 다 썼으면 false(세지 않음). */
        synchronized boolean take(String ip, long now) {
            java.util.ArrayDeque<Long> q = of(ip, now, true);
            if (q.size() >= max) return false;
            q.addLast(now);
            return true;
        }
    }

    /** 본문 JSON(max 글자까지 - 보통 4KB, 명단 32KB). */
    private static JsonObject body(HttpServletRequest req, int max) throws IOException {
        StringBuilder sb = new StringBuilder();
        char[] buf = new char[1024];
        BufferedReader r = req.getReader();
        for (int n; (n = r.read(buf)) > 0;) {
            sb.append(buf, 0, n);
            if (sb.length() > max) throw new IOException("too large");
        }
        return JsonParser.parseString(sb.toString()).getAsJsonObject();
    }

    /**
     * 순수 함수 - 400 답에 보낼 글: 우리가 던진 한국어 글만 그대로, Gson · 숫자 읽기 같은 안쪽 글("Not a JSON Object" · "For input string")은
     * "요청을 읽지 못했습니다."(점검 18차 S5 - CLAUDE.md "오류 응답에 내부 사정을 넣지 않음").
     */
    static String userMsg(RuntimeException e) {
        String m = e == null ? null : e.getMessage();
        return m != null && !(e instanceof NumberFormatException) && !(e instanceof com.google.gson.JsonParseException) && m.codePoints().anyMatch(c -> c >= 0xAC00 && c <= 0xD7A3)
                ? m : "요청을 읽지 못했습니다.";
    }

    /** 처리(시험이 store · 시각을 넣음). 잘못된 값 → IllegalArgumentException, 권한 없음 → SecurityException, 끝난 방 → Party.Ended. */
    static JsonObject handle(Party p, String path, JsonObject in, long now) {
        if ("/create".equals(path)) {
            String oc = str(in, "office");   // 회사 코드(있으면) - 틀리면 방을 만들기 전에 알림
            if (oc != null && oc.isBlank()) oc = null;
            if (oc != null && p.offices.byCode(oc) == null) throw new IllegalArgumentException("회사 코드를 찾지 못했습니다. 회사에 다시 확인해 주세요.");
            Party.Member lead = p.create(str(in, "name"), lng(in, "departAt"), lng(in, "endAt"), Math.max(1, (int) lng(in, "buses")), (int) lng(in, "seats"), ints(in, "busSeats"),
                    Party.stops(str(in, "stops")), str(in, "leaderName"), str(in, "leaderPhone"), strs(in, "plates"), now);
            try {   // 뒤 단계가 실패하면 방을 지움(점검 11차 B1 - 방은 남고 횟수만 돌려받던 틈)
                p.stopTimes(lead, Party.stopTimes(str(in, "stops")));   // 탑승지마다 출발 시각(2026-10-27)
                if (str(in, "drops") != null) p.drops(lead, Party.stops(str(in, "drops")));   // 하차 지점(2026-10-28)
                if (str(in, "pickups") != null || str(in, "home") != null) p.pickups(lead, str(in, "pickups"), str(in, "home"));   // 하산 탑승지 · 도착 예정
                if (str(in, "drop") != null && !str(in, "drop").isBlank()) p.drop(lead, null, str(in, "drop"));   // 인솔자 내 하차 지점
                if (oc != null) p.linkOffice(lead, oc, now);
            } catch (RuntimeException e) {
                p.undoCreate(lead);
                throw e;
            }
            return withToken(p.view(lead, now), lead);
        }
        if ("/info".equals(path)) return p.info(str(in, "code"), now);
        if ("/office/create".equals(path)) {
            String[] o = p.createOffice(str(in, "name"), now);
            JsonObject out = ok();
            out.addProperty("code", o[0]); out.addProperty("key", o[1]); out.addProperty("name", o[2]);
            return out;
        }
        if ("/office/rooms".equals(path)) return sameOr(p.officeRooms(str(in, "key"), now, str(in, "endedSig")), str(in, "rev"), now);   // 판번호가 같으면 짧게(15차 D12)
        if ("/office/enter".equals(path)) { Party.Member om = p.officeEnter(str(in, "key"), str(in, "code"), now); return withToken(p.view(om, now), om); }
        if ("/office/detach".equals(path)) { p.officeDetach(str(in, "key"), str(in, "code"), now); return ok(); }
        if ("/office/approve".equals(path)) { p.officeApprove(str(in, "key"), str(in, "code")); return ok(); }   // 승인 기다리는 방 승인(2026-10-28)
        if ("/office/newcode".equals(path)) { JsonObject o = ok(); o.addProperty("code", p.officeNewCode(str(in, "key"))); return o; }
        if ("/office/newkey".equals(path)) { JsonObject o = ok(); o.addProperty("key", p.officeNewKey(str(in, "key"), now)); return o; }
        if ("/office/rename".equals(path)) { JsonObject o = ok(); o.addProperty("name", p.officeRename(str(in, "key"), str(in, "name"), now)); return o; }
        if ("/office/delete".equals(path)) { p.officeDelete(str(in, "key"), str(in, "name"), now); return ok(); }
        // 내 사무실 묶음(2026-10-30) - PC · 폰 · 직원 기기가 같은 사무실 목록
        if ("/office/bundle/new".equals(path)) {
            java.util.List<String> ks = new java.util.ArrayList<>();
            if (in.has("keys") && in.get("keys").isJsonArray()) for (com.google.gson.JsonElement e : in.getAsJsonArray("keys")) if (ks.size() < 20) ks.add(e.getAsString());
            JsonObject o = ok(); o.addProperty("bundle", p.officeBundleNew(ks, now)); return o;
        }
        if ("/office/bundle".equals(path)) return p.officeBundle(str(in, "bundle"), now);
        if ("/office/bundle/add".equals(path)) { p.officeBundleAdd(str(in, "bundle"), str(in, "key")); return ok(); }
        if ("/office/bundle/remove".equals(path)) { p.officeBundleRemove(str(in, "bundle"), str(in, "key")); return ok(); }
        if ("/office/bundle/newkey".equals(path)) { JsonObject o = ok(); o.addProperty("bundle", p.officeBundleNewKey(str(in, "bundle"))); return o; }
        if ("/join".equals(path)) {
            if (!bool(in, "agree")) throw new IllegalArgumentException("위치 제공에 동의해야 참가할 수 있습니다.");
            boolean dropIn = str(in, "drop") != null && !str(in, "drop").isBlank();
            if (dropIn) p.checkDrop(str(in, "code"), str(in, "drop"), now);   // 틀린 하차 지점이면 들어가기 전에 막음
            boolean pickIn = str(in, "pickup") != null && !str(in, "pickup").isBlank();
            if (pickIn) p.checkPickup(str(in, "code"), str(in, "pickup"), now);
            p.checkKicked(str(in, "code"), str(in, "_net"), now);   // 내보낸 기기(IPv6 /64)는 2시간(점검 11차 E8)
            Party.Member m = p.join(str(in, "code"), str(in, "nick"), str(in, "role"), integer(in, "bus"), integer(in, "seat"), str(in, "stop"), bool(in, "onBus"), now);
            p.net(m, str(in, "_net"));
            if (str(in, "drop") != null && !str(in, "drop").isBlank()) p.drop(m, null, str(in, "drop"));   // 하차 지점(2026-10-28)
            if (pickIn) p.pickup(m, null, str(in, "pickup"));   // 하산 탑승지
            JsonObject jo = withToken(p.view(m, now), m);
            if (bool(in, "onBus") && "hiker".equals(m.role) && !m.boarded && !m.cancelled && !m.room.departed) jo.addProperty("boardEarly", Party.BOARD_EARLY);   // 출발 1시간 전 전에 찍은 버스 QR - 참가만 됨(화면이 알림)
            return jo;
        }
        Party.Member m = p.who(str(in, "token"), now);
        if (m == null) throw new IllegalArgumentException("방이 끝났거나 열쇠가 맞지 않습니다.");
        boolean lead = "lead".equals(m.role), staff = m.staff();
        boolean on = bool(in, "on");
        // 사무실 자리는 처음에 보기만(2026-11-02 홍TV님) - "✏️ 고치기 켜기" 뒤에만 고침. 고친 것은 인솔자 화면에 남음(Party.officeDid)
        if (m.office && OFFICE_EDIT.contains(path) && !p.officeEditing(m, now)) throw new SecurityException("사무실은 보기만 합니다. ✏️ 고치기 켜기를 먼저 누르세요.");
        if (m.office && "/aboard".equals(path)) throw new SecurityException("사무실 자리는 하산 탑승이 없습니다.");   // 하산 인원에 사무실이 들어가지 않게
        // 출발 탑승 · 하차 답도 회원 자기 것이라 사무실 자리에는 없음(2026-11-02 보안 점검: 보기만 하는 자리가 보낼 수 있었음). SOS 는 Party.ping · loc 가 버림
        if (m.office && ("/board".equals(path) || "/alight".equals(path))) throw new SecurityException("사무실 자리는 보기만 합니다.");
        JsonObject out;
        switch (path == null ? "" : path) {
            case "/loc" -> {
                p.via(m, bool(in, "app"));   // 앱 · 웹(2026-10-28)
                boolean kept = p.loc(m, num(in, "lat"), num(in, "lon"), num(in, "acc"), num(in, "batt") == null ? null : num(in, "batt").intValue(),
                        bool(in, "sos"), now);
                // 하산 예상(2026-11-11) - 따라가기 코스의 도착 예상 · 남은 거리 · 코스 끝. 없으면 지움(코스 없이 걷거나 웹 방 화면)
                p.eta(m, num(in, "eta") == null ? null : num(in, "eta").longValue(), num(in, "endLat"), num(in, "endLon"), now);
                out = p.view(m, now);
                out.addProperty("locKept", kept);   // false - 출발 전이라 버림
                out.addProperty("sosKept", !bool(in, "sos") || m.sos);   // false - 보낸 SOS 를 받지 않음(사무실 자리) - 화면이 알림(2026-11-02)
                return out;
            }
            case "/view" -> { return sameOr(p.view(m, now), str(in, "rev"), now); }   // 판번호가 같으면 짧게(15차 D1)
            case "/trail" -> { return p.trail(m, (int) lng(in, "id"), now); }
            case "/ping" -> { p.via(m, bool(in, "app") || !in.has("sos")); boolean sosKept = p.ping(m, num(in, "batt") == null ? null : num(in, "batt").intValue(), in.has("sos") ? bool(in, "sos") : null, now);
                if (!in.has("sos")) return ok();
                out = p.view(m, now);
                out.addProperty("sosKept", sosKept);   // false - 보낸 SOS 를 받지 않음(사무실 자리, 2026-11-02)
                return out; }   // sos 가 없으면(앱 RfAlive) 그대로 - 앱으로 셈. 앱은 답을 읽지 않으니 방 전체 대신 ok 만(2026-10-28 속도 점검: 1시간 60번 × 14KB 버림)
            case "/board" -> p.board(m, now);
            case "/aboard" -> p.aboard(m, on, bool(in, "apart"));   // apart - 따로 귀가
            case "/seat" -> { p.seat(m, integer(in, "id"), integer(in, "bus"), integer(in, "seat"), str(in, "stop")); p.officeDid(m, "seat", p.nickOf(m, integer(in, "id"), null, null), now); }
            case "/mark" -> {
                if (!staff) throw new SecurityException("인솔자만 좌석표를 고칠 수 있습니다.");
                String what = str(in, "what");
                if (integer(in, "id") != null && ("aboard".equals(what) || "apart".equals(what))) p.aboardById(m, integer(in, "id"), on, "apart".equals(what));
                else if (integer(in, "id") != null) p.boardById(m, integer(in, "id"), on, now);   // 명단에서 사람으로(핸드폰 없는 · 자리 없는 회원)
                else p.mark(m, integer(in, "bus"), (int) lng(in, "seat"), on, now);
                p.officeDid(m, "apart".equals(what) && on ? "apart" : ("aboard".equals(what) || "apart".equals(what) ? "aboard" : "board") + (on ? "" : "Off"),
                        p.nickOf(m, integer(in, "id"), integer(in, "bus"), integer(in, "id") == null ? (int) lng(in, "seat") : null), now);
            }
            case "/depart" -> {
                if (!lead) throw new SecurityException("인솔자만 출발할 수 있습니다.");
                int n = p.depart(m, now);
                p.officeDid(m, "depart", String.valueOf(n), now);
                out = p.view(m, now);
                out.addProperty("cancelledNow", n);
                return out;
            }
            case "/roster" -> {
                if (!lead) throw new SecurityException("인솔자만 명단을 넣을 수 있습니다.");
                int n = in.has("rows") && in.get("rows").isJsonArray() ? p.rosterRows(m, in.getAsJsonArray("rows"), now) : p.roster(m, str(in, "text"), now);
                p.officeDid(m, "roster", String.valueOf(n), now);
                out = p.view(m, now);
                out.addProperty("added", n);
                return out;
            }
            case "/say" -> p.say(m, str(in, "text"), now);   // 회원 → 인솔자 한 줄(2026-10-27)
            case "/notice" -> { if (!lead) throw new SecurityException("인솔자만 공지할 수 있습니다."); p.notice(m, str(in, "text"), now); p.officeDid(m, "notice", null, now); }
            case "/bus" -> { if (!staff) throw new SecurityException("인솔자만 버스 자리를 정할 수 있습니다."); p.bus(m, integer(in, "bus"), num(in, "lat"), num(in, "lon")); p.officeDid(m, "bus", String.valueOf(integer(in, "bus") == null ? 1 : integer(in, "bus")), now); }
            case "/plate" -> { if (!staff) throw new SecurityException("인솔자만 차량번호를 적을 수 있습니다."); p.plate(m, integer(in, "bus"), str(in, "plate")); p.officeDid(m, "plate", String.valueOf(integer(in, "bus") == null ? 1 : integer(in, "bus")), now); }
            case "/kick" -> {
                if (!lead) throw new SecurityException("인솔자만 내보낼 수 있습니다.");
                String who = p.nickOf(m, (int) lng(in, "id"), null, null);   // 내보내기 전에
                p.kick(m, (int) lng(in, "id"), now);
                p.officeDid(m, "kick", who, now);
            }
            case "/office-edit" -> p.officeEdit(m, on, now);   // 사무실 자리 - 고치기 켜기 · 끄기(다른 자리는 403)
            case "/leave" -> { p.leave(m, now); return ok(); }
            case "/leadcode" -> { JsonObject o = ok(); o.addProperty("leadCode", p.newLeadCode(m, now)); return o; }
            case "/mecode" -> { JsonObject o = ok(); o.addProperty("code", p.meCode(m, now)); o.addProperty("min", Party.ME_CODE_MS / 60_000); return o; }
            case "/end" -> { if (!lead) throw new SecurityException("인솔자만 방을 끝낼 수 있습니다."); p.end(m, bool(in, "cancel"), str(in, "why"), bool(in, "force"), now); return ok(); }
            case "/link" -> { p.linkOffice(m, str(in, "office"), now); }
            case "/drop" -> { p.drop(m, integer(in, "id"), str(in, "drop")); p.officeDid(m, "drop", p.nickOf(m, integer(in, "id"), null, null), now); }   // 하차 지점 - 나 · 인솔자는 아무나
            case "/pickup" -> { p.pickup(m, integer(in, "id"), str(in, "pickup")); p.officeDid(m, "pickup", p.nickOf(m, integer(in, "id"), null, null), now); }   // 하산 탑승지 - 나 · 인솔자는 아무나
            case "/arrive" -> p.arrive(m, str(in, "drop"), num(in, "lat"), num(in, "lon"), now);   // 인솔자 - 하차 지점 도착(회원 폰에 "여기서 내리세요?")
            case "/alight" -> p.alight(m, bool(in, "yes"), now);   // 회원 - 여기서 내려요 · 아니요
            default -> throw new IllegalArgumentException("없는 주소입니다.");
        }
        return p.view(m, now);
    }

    /** 흘러가는 시각 칸 - 판번호에서 뺌(화면이 지난 답에 지난 초를 더해 씀). */
    static final java.util.Set<String> TICKING = java.util.Set.of("now", "ago", "seen", "lastAgo");

    /**
     * 순수 함수 - 방 · 사무실 화면 판번호(15차 D1 · D12): 답에서 흘러가는 시각(now · 회원 ago · seen · 방 lastAgo)을 뺀 글의 해시.
     * 사람 · 위치 · SOS · 공지 등 다른 것이 바뀌면 달라짐(분 단위 stillMin 도 그대로 넣어 1분마다는 새로 받음).
     */
    static String rev(JsonObject out) {
        return Json.etag(untick(out).toString());
    }

    private static com.google.gson.JsonElement untick(com.google.gson.JsonElement e) {
        if (e.isJsonArray()) {
            com.google.gson.JsonArray a = new com.google.gson.JsonArray();
            for (com.google.gson.JsonElement x : e.getAsJsonArray()) a.add(untick(x));
            return a;
        }
        if (!e.isJsonObject()) return e;
        JsonObject o = new JsonObject();
        for (var x : e.getAsJsonObject().entrySet()) if (!TICKING.contains(x.getKey())) o.add(x.getKey(), untick(x.getValue()));
        return o;
    }

    /** 화면이 보낸 판번호(had)가 지금과 같으면 {success, same, now, rev} 만(방 45명 약 14KB → 수십 바이트), 아니면 답에 rev 를 붙여 그대로. */
    static JsonObject sameOr(JsonObject out, String had, long now) {
        String rev = rev(out);
        if (rev.equals(had)) {
            JsonObject s = ok();
            s.addProperty("same", true);
            s.addProperty("now", now);
            s.addProperty("rev", rev);
            return s;
        }
        out.addProperty("rev", rev);
        return out;
    }

    /** 사무실 자리가 고치기를 켜야 하는 주소(2026-11-02 홍TV님) - 방을 바꾸는 것. 보기(/view · /trail · /ping)는 그대로, 주 인솔자만 쓰는 것 · /arrive 는 원래 막힘. */
    static final java.util.Set<String> OFFICE_EDIT = java.util.Set.of("/plate", "/roster", "/mark", "/bus", "/notice", "/kick", "/depart", "/end", "/drop", "/pickup", "/seat");

    private static JsonObject withToken(JsonObject o, Party.Member m) {
        o.addProperty("token", m.token);
        return o;
    }

    private static JsonObject ok() {
        JsonObject o = new JsonObject();
        o.addProperty("success", true);
        return o;
    }

    /** 참 · 거짓 칸 - 다른 꼴(객체 · 글)이면 거짓(Gson 예외 글이 그대로 나가지 않게 - 점검). */
    private static boolean bool(JsonObject in, String k) {
        JsonElement e = in.get(k);
        return e != null && e.isJsonPrimitive() && e.getAsJsonPrimitive().isBoolean() && e.getAsBoolean();
    }

    private static String str(JsonObject in, String k) {
        JsonElement e = in.get(k);
        return e == null || e.isJsonNull() || !e.isJsonPrimitive() ? null : e.getAsString();
    }

    /** 글 배열(8개까지) - 배열이 아니면 null. */
    /** 호차마다 좌석 수 - 숫자가 아니면 null(그 호차는 seats). */
    private static java.util.List<Integer> ints(JsonObject in, String k) {
        JsonElement e = in.get(k);
        if (e == null || !e.isJsonArray()) return null;
        java.util.List<Integer> out = new java.util.ArrayList<>();
        for (JsonElement x : e.getAsJsonArray()) {
            if (out.size() >= Party.MAX_BUSES) break;
            Integer v = null;
            try { if (x.isJsonPrimitive()) v = x.getAsInt(); } catch (NumberFormatException ex) { /* 숫자 아님 */ }
            out.add(v);
        }
        return out;
    }

    private static java.util.List<String> strs(JsonObject in, String k) {
        JsonElement e = in.get(k);
        if (e == null || !e.isJsonArray()) return null;
        java.util.List<String> out = new java.util.ArrayList<>();
        for (JsonElement x : e.getAsJsonArray()) {
            if (out.size() >= Party.MAX_BUSES) break;
            out.add(x.isJsonPrimitive() ? x.getAsString() : null);
        }
        return out;
    }

    private static Double num(JsonObject in, String k) {
        JsonElement e = in.get(k);
        if (e == null || e.isJsonNull() || !e.isJsonPrimitive() || !e.getAsJsonPrimitive().isNumber()) return null;
        double v = e.getAsDouble();
        return Double.isFinite(v) ? v : null;
    }

    private static Integer integer(JsonObject in, String k) {
        Double d = num(in, k);
        return d == null ? null : d.intValue();
    }

    private static long lng(JsonObject in, String k) {
        Double d = num(in, k);
        return d == null ? 0 : d.longValue();
    }
}
