package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonObject;

/** 점검 15 · 16차 남은 서버 작업(2026-11-29 홍TV님 "2단계 해, 나머지 작업 다 해") - 단계마다 메서드 하나. */
public class Checkup16ServerTest {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    private static final String WEB = "src/main/java/com/gh/routefly/web/";
    private static final long H = PartyTest.H, T0 = PartyTest.T0;

    private static JsonObject room(Party p, long departAt, long now) {
        return PartyTest.call(p, "/create", "{\"name\":\"시험산\",\"departAt\":" + departAt + ",\"endAt\":" + (departAt + 10 * H) + ",\"leaderName\":\"시험대장\",\"seats\":28}", now);
    }

    @Test
    public void 단계2_보안_한도() throws Exception {
        // H1 IPv4 도 주소마다 하루 몫(하루 상한의 1/50, 적어도 한 시간 상한)
        long t = java.time.ZonedDateTime.of(2026, 11, 29, 1, 0, 0, 0, WeatherServlet.KST).toInstant().toEpochMilli();
        OutQuota q = new OutQuota("시험", 3, 500);
        assertEquals(10, q.ip4Day());
        int ok = 0;
        for (int hr = 0; hr < 8; hr++) for (int i = 0; i < 3; i++) if (q.allow("203.0.113.5", t + hr * 3_600_000L + i)) ok++;
        assertEquals("한 시간 3번씩 여러 시간이어도 하루 10번", 10, ok);
        assertTrue("다른 IPv4 는 따로", q.allow("203.0.113.6", t));
        assertEquals("적어도 한 시간 상한", 60, new OutQuota("x", 60, 1000).ip4Day());
        String oq = read(WEB + "OutQuota.java");
        assertTrue("하루 몫(/48)을 주소 칸 만들기보다 먼저", oq.indexOf("if (n != null && n[0] == d && n[1] >= share) return false;") < oq.indexOf("ips.computeIfAbsent(g"));
        // H8 넘침 물통 - IPv4 는 /16, /48 하나가 차지하는 물통 수 상한
        assertEquals("overflow:203.0.0.0/16", RateLimiter.overflowKey("203.0.113.5"));
        RateLimiter r = new RateLimiter(1, 0);
        for (int i = 0; i < RateLimiter.PER48_MAX; i++) assertTrue(r.allow("2001:db8:9:" + Integer.toHexString(i) + "::1", 1000));
        assertTrue("상한을 넘은 /64 는 그 /48 넘침 물통(첫 번)", r.allow("2001:db8:9:ffff::1", 1000));
        assertFalse("같은 /48 의 또 다른 /64 도 같은 넘침 물통", r.allow("2001:db8:9:fffe::1", 1000));
        assertTrue("다른 /48 · IPv4 는 그대로", r.allow("2001:db8:a:1::1", 1000) && r.allow("198.51.100.1", 1000));
        // H5 · G6 의견 /48, H6 옮기기 올리는 양 /48
        assertTrue(read(WEB + "FeedbackServlet.java").contains("String ip = CourseSubmitServlet.quotaKey(SecurityFilter.clientIp("));
        String x = read(WEB + "XferServlet.java");
        assertTrue(x.contains("PUT_UNITS.take(openKey, now)") && !x.contains("PUT_UNITS.take(ip, now)") && !x.contains("PUT_UNITS.over(ip, now)"));
        // H7 받은 코스 수는 .json 만
        Path dir = Files.createTempDirectory("submit16");
        Files.writeString(dir.resolve("s-1.gpx"), "g");
        Files.writeString(dir.resolve("s-1.json"), "{}");
        Files.writeString(dir.resolve(".s-2.json.tmp"), "x");
        assertEquals(1, CourseSubmitServlet.count(dir.toFile()));
        // H2 아무도 든 적 없는 출발 전 빈 방 - 출발이 7일 넘게 남았으면 만든 뒤 48시간, 아니면 출발 2시간 뒤에 정리(회원이 있으면 그대로)
        Party p = new Party();
        long far = T0 + 20 * 24 * H;
        String empty = room(p, far, T0).get("code").getAsString();
        JsonObject kept = room(p, far, T0);
        PartyTest.call(p, "/join", "{\"code\":\"" + kept.get("code").getAsString() + "\",\"nick\":\"철수\",\"agree\":true}", T0);
        String soon = PartyTest.j(PartyTest.create(p, T0)).get("code").getAsString();   // 사흘 뒤 출발 - 회원은 버스 QR 로 출발 직전에 들 수 있음
        p.sweep(T0 + Party.EMPTY_ROOM_MS - 1, true);
        assertEquals(3, p.size());
        p.sweep(T0 + Party.EMPTY_ROOM_MS + 1, true);
        assertEquals("출발이 먼 빈 방만 정리", 2, p.size());
        try { PartyTest.call(p, "/info", "{\"code\":\"" + empty + "\"}", T0 + Party.EMPTY_ROOM_MS + 2); fail("빈 방은 끝남"); }
        catch (RuntimeException e) { assertTrue(e.getMessage(), e.getMessage().contains("참가한 회원이 없어")); }
        p.sweep(PartyTest.DEPART + Party.EMPTY_LATE_MS - 1, true);
        assertEquals("출발 2시간까지는 그대로", 2, p.size());
        p.sweep(PartyTest.DEPART + Party.EMPTY_LATE_MS + 1, true);
        assertEquals("출발 2시간이 지나도 아무도 없으면 정리", 1, p.size());
        try { PartyTest.call(p, "/info", "{\"code\":\"" + soon + "\"}", PartyTest.DEPART + Party.EMPTY_LATE_MS + 2); fail("빈 방은 끝남"); }
        catch (RuntimeException e) { assertTrue(e.getMessage(), e.getMessage().contains("참가한 회원이 없어")); }
        // H2 방이 이어지지 않은 사무실은 만든 뒤 30일
        PartyOffice po = new PartyOffice(null);
        po.create("빈사무실", "EMPTY1", T0);
        PartyOffice.Office used = po.create("쓰는사무실", "USED11", T0);
        po.markLinked(used);
        po.sweepIdle(T0 + PartyOffice.UNUSED_MS - 1, java.util.Set.of());
        assertTrue(po.has("EMPTY1"));
        po.sweepIdle(T0 + PartyOffice.UNUSED_MS + 1, java.util.Set.of());
        assertFalse("30일 동안 방이 안 이어진 사무실은 지움", po.has("EMPTY1"));
        assertTrue("방이 이어진 적 있는 사무실은 1년 규칙 그대로", po.has("USED11"));
        assertTrue("방을 이으면 표시", read(WEB + "Party.java").contains("offices.markLinked(o);"));
        // H12 출발 전 명단 이름으로 들어온 폰도 인솔자 화면에 "본인 확인"
        Party p2 = new Party();
        JsonObject room = PartyTest.j(PartyTest.create(p2, T0));
        String lead = room.get("token").getAsString();
        PartyTest.call(p2, "/roster", "{\"token\":\"" + lead + "\",\"text\":\"박영희 7\"}", T0);
        PartyTest.call(p2, "/join", "{\"code\":\"" + room.get("code").getAsString() + "\",\"nick\":\"박영희\",\"agree\":true}", T0 + 60_000);
        PartyTest.call(p2, "/join", "{\"code\":\"" + room.get("code").getAsString() + "\",\"nick\":\"새손님\",\"agree\":true}", T0 + 60_000);
        JsonObject v = PartyTest.call(p2, "/view", PartyTest.tok(lead), T0 + 120_000);
        assertEquals(T0 + 60_000, PartyTest.member(v, "박영희").get("claimAt").getAsLong());
        assertFalse("명단에 없던 사람은 표시 없음", PartyTest.member(v, "새손님").has("claimAt"));
        assertTrue(read("src/main/webapp/js/party.js").contains("(!m.lateAt && m.claimAt ? \"<br><small style=\\\"color:var(--dim)\\\">\" + T(\"📋 명단 이름으로 들어옴 - 본인 확인\""));
        // B5 열쇠는 POST 칸으로 한 번
        assertTrue(StatsServlet.loginHtml().contains("<form method=\"post\" action=\"stats\">") && StatsServlet.loginHtml().contains("type=\"password\" name=\"key\""));
        assertTrue(read(WEB + "StatsServlet.java").contains("protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {\n        show(req, resp);"));
        // B6 site.baseUrl 이 비면 Host 를 받는 목록과 견줌(SecurityTest 본문에도)
        assertEquals("https://routefly.kr/routefly", ShareServlet.baseUrl(null, ShareServlet.DEFAULT_HOSTS, "http", "attacker.example", 443, "/routefly", "https"));
        assertTrue(read("src/main/resources/config.properties.example").contains("#site.hosts="));
        // B7 slashFix 열린 넘기기
        assertNull(MountainServlet.slashFix("/x/", "//evil.example/../m/x/", null));
        assertNull(MountainServlet.slashFix("/x/", "//evil.example/m/x/", null));
        assertNull(MountainServlet.slashFix("/x/", "/routefly/m/../m/x/", null));
        assertNull(MountainServlet.slashFix("/x/", "/routefly/m/%2e%2e/x/", null));
        assertEquals("/routefly/m/x", MountainServlet.slashFix("/x/", "/routefly/m/x/", null));
    }
}
