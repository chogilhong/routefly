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

    private static com.google.gson.JsonArray peaks100() throws Exception {
        return com.google.gson.JsonParser.parseString(read("src/main/webapp/data/mountains100.json")).getAsJsonObject().getAsJsonArray("peaks");
    }

    private static JsonObject j(String s) {
        return com.google.gson.JsonParser.parseString(s).getAsJsonObject();
    }

    @Test
    public void 단계3_서버_버그() throws Exception {
        com.google.gson.JsonArray hundred = peaks100();
        com.google.gson.JsonArray all = MountainServlet.plusMore(hundred, com.google.gson.JsonParser.parseString("[{\"id\":\"청계산\",\"summit\":\"매봉\",\"lat\":37.43,\"lon\":127.05}]").getAsJsonArray());
        JsonObject cg = MountainServlet.find(all, "청계산"), gaya = MountainServlet.find(all, "가야산");
        // G1 이름난 산은 English 링크 · hreflang en 없음(영어 페이지는 100대만)
        String more = MountainServlet.page(cg, java.util.List.of(), java.util.List.of(), null, "https://r.kr", 11);
        assertFalse(more.contains("hreflang=\"en\""));
        assertTrue(MountainServlet.page(gaya, java.util.List.of(), java.util.List.of(), null, "https://r.kr", 11).contains("hreflang=\"en\""));
        // K10 코스 0개 · 없는 산 - 검색어를 넘김 · 비슷한 산
        assertTrue(more.contains("/hike.html?lang=ko&amp;q=%EC%B2%AD%EA%B3%84%EC%82%B0\">따라가기에서 청계산 찾아보기</a>"));
        String nf = MountainServlet.notFoundPage("가야", all, "https://r.kr");
        assertTrue(nf.contains("routefly 산 목록(100대 명산 · 이름난 산)에 없는 산입니다") && nf.contains("&amp;q=%EA%B0%80%EC%95%BC\">따라가기에서 가야 찾기</a>"));
        assertTrue("혹시 이 산", nf.contains("혹시 이 산인가요? <a href=\"../m/%EA%B0%80%EC%95%BC%EC%82%B0\">가야산</a>"));
        assertTrue("오타 한 글자", MountainServlet.similar(all, "설학산", 3).stream().anyMatch(o -> "설악산".equals(o.get("id").getAsString())));
        assertTrue("동떨어진 이름은 없음", MountainServlet.similar(all, "아무개봉우리", 3).isEmpty());
        // K11 가까운 이름난 산(한국어만) - 100대와 따로 칸
        JsonObject gwanak = MountainServlet.find(all, "관악산");
        java.util.List<Object[]> nb = MountainServlet.nearbyBoth(all, gwanak);
        assertTrue(nb.stream().anyMatch(o -> MountainServlet.isMore((JsonObject) o[0])));
        String gw = MountainServlet.page(gwanak, java.util.List.of(), nb, null, "https://r.kr", 11);
        assertTrue(gw.contains("<h2>가까운 이름난 산</h2>") && gw.contains("<h2>가까운 100대 명산</h2>") && gw.contains(">청계산 <small>"));
        // A3 이름난 산 공유 그림 영어 글
        assertTrue(OgServlet.english(cg)[1].startsWith("Famous mountain in Korea"));
        assertTrue(OgServlet.english(gaya)[1].startsWith("Korea's 100 Famous Mountains"));
        // A10 영어 안전 칸에 레이더
        assertTrue(MountainEn.page(gaya, java.util.List.of(), java.util.List.of(), null, "").contains("radar rain (stations within 15 km, every 10 min)"));
        // G2 정상에서 시작하게 적힌 코스는 /c/ 도 들머리부터 - 산 페이지와 같은 upward
        assertArrayEquals(new double[] {0, 300, 1000}, CoursePageServlet.reverseDist(new double[] {0, 700, 1000}), 1e-9);
        com.google.gson.JsonArray rp = CoursePageServlet.reversePois(com.google.gson.JsonParser.parseString("[{\"name\":\"정상\",\"dist_m\":0},{\"name\":\"샘\",\"dist_m\":400}]").getAsJsonArray(), 1000);
        assertEquals("샘", rp.get(0).getAsJsonObject().get("name").getAsString());
        assertEquals(600, rp.get(0).getAsJsonObject().get("dist_m").getAsInt());
        assertEquals(1000, rp.get(1).getAsJsonObject().get("dist_m").getAsInt());
        String cp = read(WEB + "CoursePageServlet.java");
        assertTrue(cp.contains("course = MountainServlet.upward(List.of(course), peak).get(0);") && cp.contains("append(MountainServlet.revArg(c)).append(m).append(\"\\\" data-use=\\\"c-follow\\\">🥾 이 코스 따라가기</a>\")"));
        JsonObject up = MountainServlet.upward(java.util.List.of(j("{\"name\":\"가야산 · 정상 → 해인사\",\"ascent_m\":50,\"descent_m\":700,\"start_lat\":" + gaya.get("lat") + ",\"start_lon\":" + gaya.get("lon")
                + ",\"end_lat\":" + (gaya.get("lat").getAsDouble() - 0.03) + ",\"end_lon\":" + gaya.get("lon") + "}")), gaya).get(0);
        assertEquals("가야산 · 해인사 → 정상", up.get("name").getAsString());
        assertEquals(700, up.get("ascent_m").getAsInt());
        JsonObject cpc = up.deepCopy();
        cpc.addProperty("course_id", "frst-1-a");
        cpc.addProperty("kind", "hike");
        cpc.addProperty("distance_m", 4000);
        assertTrue("따라가기는 들머리부터", CoursePageServlet.page(cpc, null, null, null, null, new com.google.gson.JsonArray(), true, "", java.util.List.of(), null).contains("#c=frst-1-a&amp;rev=1\" data-use=\"c-follow\">🥾 이 코스 따라가기</a>"));
        // G3 /c/ 최고 높이도 정상을 지나면 공식 높이 - /api/course 와 같은 Peaks.passed
        java.util.List<Peaks.Top> tops = java.util.List.of(new Peaks.Top(37.0, 127.0, 1708, "설악산", null));
        assertEquals(java.util.List.of(1708), Peaks.passed(tops, new double[] {36.999, 37.0001, 37.001}, new double[] {127.0, 127.0, 127.0}));
        assertEquals(Integer.valueOf(1708), Peaks.courseTop(1700.0, Peaks.passed(tops, new double[] {36.999, 37.001}, new double[] {127.0, 127.0})));
        assertTrue(cp.contains("Peaks.passed(Peaks.tops(getServletContext()), plat, plon)"));
        // G7 공휴일 - 함께 기다리다 시간이 넘으면 "지금 못 받음"
        assertTrue(read(WEB + "HolidayServlet.java").contains("return out != null ? out : unavailable(y);"));
        // G8 목소리 - 보내기는 따로 · 돌려놓기는 잡은 달일 때만
        String v = read(WEB + "VoiceServlet.java");
        assertTrue(v.contains("String reservedMonth = usageMonth();") && v.indexOf("if (wav == null) return;") > v.indexOf("if (!ok) refund(n, reservedMonth);"));
        Path vf = Files.createTempDirectory("voice16").resolve("voice-usage.txt");
        VoiceServlet.resetUsage(vf);
        assertTrue(VoiceServlet.reserve(100, 1000));
        VoiceServlet.refund(100, "1999-01");
        assertEquals("다른 달 몫은 돌려놓지 않음", 100, VoiceServlet.used(0));
        VoiceServlet.refund(100, VoiceServlet.usageMonth());
        assertEquals(0, VoiceServlet.used(0));
        // A7 · H3 셈 파일을 못 쓰면 막음(재시작 때 0 부터가 되지 않게)
        Path blocker = Files.createTempFile("voice16", ".x");
        VoiceServlet.resetUsage(blocker.resolve("voice-usage.txt"));   // 파일 아래 파일 - 못 씀
        assertFalse(VoiceServlet.reserve(10, 1000));
        assertEquals("막은 줄은 세지 않음", 0, VoiceServlet.used(0));
        VoiceServlet.resetUsage(vf);
        // G9 · A5 · A7 · G12 파일 쓰기 도우미 하나 - 실패하면 .tmp 를 지우고 원래 파일은 그대로
        Path dir = Files.createTempDirectory("pf16"), f = dir.resolve("a.json");
        PrivateFile.write(f, "1");
        try { PrivateFile.write(f, "2".getBytes(StandardCharsets.UTF_8), "rw-------", t -> { throw new java.io.IOException("x"); }); fail(); }
        catch (java.io.IOException e) { /* 맞음 */ }
        assertEquals("1", Files.readString(f));
        assertFalse(Files.exists(dir.resolve("a.json.tmp")));
        for (String w : new String[] {"AirServlet", "OpenApi", "WeekendServlet", "AirspaceServlet", "MountainServlet", "Stats", "VoiceServlet", "CourseMakers", "CourseSubmitServlet", "CourseUploadServlet", "PartyLog"}) {
            String src = read(WEB + w + ".java");
            assertTrue(w, src.contains("PrivateFile.write(") && !src.contains("Files.writeString(tmp") && !src.contains("Files.write(tmp"));
        }
        assertTrue(read("src/main/java/com/gh/routefly/tidefly/TideflyServlet.java").contains("com.gh.routefly.web.PrivateFile.write(dir.resolve(code + \"-\" + day + \".json\"), new Gson().toJson(t));"));
        // A5 못 읽은 통계 파일은 남김
        Path sf = dir.resolve("stats.json");
        Files.writeString(sf, "{깨짐");
        String kept = Stats.keepBad(sf);
        assertTrue(kept.startsWith("stats.json.bad-") && Files.readString(dir.resolve(kept)).equals("{깨짐"));
        // A6 다시 켠 날 표시
        JsonObject day = new JsonObject();
        Stats.restartMark(day);
        Stats.restartMark(day);
        assertEquals(2, day.get("restarts").getAsInt());
        assertTrue(read(WEB + "StatsServlet.java").contains("d.has(\"restarts\") ? \" <span title=\\\"이 날 서버를 다시 켬"));
        // A4 · A8 가파른 산 순위 - 들머리부터 · 정상까지 가는 코스만 · 이름 없는 코스는 뺌
        JsonObject off = j("{\"name\":\"옆봉\",\"distance_m\":2000,\"ascent_m\":900,\"summit_off\":\"가야산\"}"), none = j("{\"distance_m\":2000,\"ascent_m\":900}");
        JsonObject ok = j("{\"name\":\"가야산 · 해인사 → 정상\",\"course_id\":\"frst-1-b\",\"distance_m\":3000,\"ascent_m\":500,\"start_lat\":35.7,\"start_lon\":128.1,\"end_lat\":35.8,\"end_lon\":128.2}");
        assertEquals(java.util.List.of(ok), MountainServlet.steepInput(gaya, java.util.List.of(off, ok)));
        com.google.gson.JsonArray one = new com.google.gson.JsonArray();
        JsonObject ge = gaya.deepCopy();
        ge.addProperty("elev", 1433);   // peak-elev.json 은 서블릿이 붙임 - 여기서는 손으로
        one.add(ge);
        SteepRank.Result r = SteepRank.rank(one, java.util.Map.of(MountainEn.id(gaya), java.util.List.of(none, ok)));
        assertEquals("가야산 · 해인사 → 정상", r.steepest.get(0).course);
        assertEquals(3, SteepRank.FILE_V);
        assertTrue(read(WEB + "MountainServlet.java").contains("if (cs != null) map.put(MountainEn.id(p), steepInput(p, cs));"));
        // G11 잘리면 올린 코스(u-)를 따로
        CourseQueries.Sql us = CourseQueries.uploadedSql(new double[] {127, 37, 128, 38}, "hike");
        assertTrue(us.sql().endsWith(" AND course_id LIKE 'u-%' LIMIT " + CourseQueries.LIST_LIMIT) && us.params().length == 3);
        // L16 16진 산 코드도 같은 묶음
        assertEquals("frst-1a2b3c-", CourseQueries.groupPrefix("frst-1a2b3c-24c8b1"));
        // A9 · G10 호출하는 곳이 없던 판은 지움(테스트는 남은 판을 부름)
        assertFalse(read(WEB + "Ads.java").contains("static String box(String client, String slot) {"));
        assertFalse(read(WEB + "MountainEn.java").contains("static String indexPage(JsonArray peaks, JsonArray groups, String base) {"));
        assertFalse(read(WEB + "SteepRank.java").contains("static String html(Result r, boolean en) {"));
        String party = read(WEB + "Party.java");
        assertFalse(party.contains("synchronized void end(Member lead, boolean cancel, long now) {") || party.contains("synchronized JsonObject officeRooms(String key, long now) {")
                || party.contains("String stop, long now) {\n        return join(") || party.contains("List<String> plates, long now) {\n        return create("));
        assertFalse(read(WEB + "Peaks.java").contains("static void applyDetail(JsonObject detail, List<Top> tops) {"));
        assertFalse(read(WEB + "XferServlet.java").contains("static JsonObject handle(String path, JsonObject in, long now) {"));
        assertFalse(read(WEB + "MountainServlet.java").contains("static List<JsonObject> near(JsonArray rows, JsonObject peak, double nearM) {"));
        assertFalse(cp.contains("JsonArray pois, boolean index, String base) {\n        return page("));
    }

    @Test
    public void 단계5_서버_속도() throws Exception {
        // D1 · D12 방 · 사무실 판번호 - 흘러가는 초만 바뀌면 같음, 다른 것이 바뀌면 다름 · 같으면 짧은 답
        JsonObject a = j("{\"now\":1000,\"code\":\"AB\",\"members\":[{\"id\":1,\"ago\":5,\"seen\":3,\"sos\":false}],\"rooms\":[{\"lastAgo\":9}]}");
        JsonObject b = j("{\"now\":9000,\"code\":\"AB\",\"members\":[{\"id\":1,\"ago\":13,\"seen\":11,\"sos\":false}],\"rooms\":[{\"lastAgo\":17}]}");
        assertEquals(PartyServlet.rev(a), PartyServlet.rev(b));
        b.getAsJsonArray("members").get(0).getAsJsonObject().addProperty("sos", true);
        assertNotEquals("SOS 가 켜지면 다름", PartyServlet.rev(a), PartyServlet.rev(b));
        JsonObject same = PartyServlet.sameOr(a.deepCopy(), PartyServlet.rev(a), 2000);
        assertTrue(same.get("same").getAsBoolean() && !same.has("members") && same.get("now").getAsLong() == 2000);
        JsonObject full = PartyServlet.sameOr(a.deepCopy(), "W/\"old\"", 2000);
        assertTrue(full.has("members") && full.get("rev").getAsString().equals(PartyServlet.rev(a)));
        Party p = new Party();
        JsonObject room = PartyTest.j(PartyTest.create(p, T0));
        String lead = room.get("token").getAsString();
        JsonObject v1 = PartyTest.call(p, "/view", PartyTest.tok(lead), T0 + 1000);
        JsonObject v2 = PartyTest.call(p, "/view", "{\"token\":\"" + lead + "\",\"rev\":" + new com.google.gson.Gson().toJson(v1.get("rev").getAsString()) + "}", T0 + 16_000);
        assertTrue("바뀐 것이 없으면 짧게", v2.has("same") && !v2.has("members"));
        PartyTest.call(p, "/join", "{\"code\":\"" + room.get("code").getAsString() + "\",\"nick\":\"철수\",\"agree\":true}", T0 + 20_000);
        JsonObject v3 = PartyTest.call(p, "/view", "{\"token\":\"" + lead + "\",\"rev\":" + new com.google.gson.Gson().toJson(v1.get("rev").getAsString()) + "}", T0 + 31_000);
        assertTrue("회원이 들면 통째로", !v3.has("same") && v3.getAsJsonArray("members").size() == 2);
        assertTrue(read("src/main/webapp/js/party.js").contains("render(j && j.same ? (state && state.rev === j.rev ? ticked(state, j.now) : null) : j);"));
        assertTrue(read("src/main/webapp/js/party-office.js").contains("if (j.same) { if (!(have && have.rev === j.rev)) { last = null; return load(); } j = ticked(have, j.now); }"));
        ReviewRound5Test.node("src/test/js/checkup16-server.test.js");   // 화면 ticked 셈
        // D2 /c/ 넣은 시각 ETag + 만든 HTML 담기, D4 /m/ 만든 HTML 담기 + ETag
        String cp = read(WEB + "CoursePageServlet.java");
        assertTrue(cp.indexOf("if (Json.notModified(req, resp, tag, \"public, max-age=600\")) return;") < cp.indexOf("SELECT dist_m, ele_m, lat, lon FROM route_course_point"));
        assertTrue(cp.contains("if (tag != null) PAGES.put(tag, \"-\", html, tag);"));
        String ms = read(WEB + "MountainServlet.java");
        assertTrue(ms.contains("String html = cached(\"ko|\" + name + \"|\" + day + \"|\" + base, () -> {") && ms.contains("String html = cached(\"en|\" + MountainEn.id(peak)"));
        int[] made = {0};
        String k = "시험|" + System.nanoTime();
        assertEquals("x", MountainServlet.cached(k, () -> { made[0]++; return "x"; }));
        assertEquals("x", MountainServlet.cached(k, () -> { made[0]++; return "y"; }));
        assertEquals("10분 안에는 한 번만 만듦", 1, made[0]);
        assertNull("못 만들면 담지 않음", MountainServlet.cached(k + "-", () -> null));
        assertEquals("z", MountainServlet.cached(k + "-", () -> "z"));
        // D3 대표 사진 800px 판 · srcset
        JsonObject heroes = com.google.gson.JsonParser.parseString(read("src/main/webapp/data/hero.json")).getAsJsonObject().getAsJsonObject("heroes");
        int small = 0;
        for (String id : heroes.keySet()) for (com.google.gson.JsonElement e : heroes.get(id).isJsonArray() ? heroes.getAsJsonArray(id) : java.util.List.of(heroes.get(id))) {
            JsonObject h = e.getAsJsonObject();
            if (h.get("w").getAsInt() <= MountainServlet.HERO_SMALL_W) continue;
            Path f = Paths.get("src/main/webapp/" + MountainServlet.smallHero(h.get("src").getAsString()));
            assertTrue(f.toString(), Files.exists(f));
            java.awt.image.BufferedImage im = javax.imageio.ImageIO.read(f.toFile());
            assertEquals("가로 800 · 자르지 않음(비율 그대로)", 800, im.getWidth());
            assertEquals(f.toString(), Math.round(h.get("h").getAsDouble() * 800 / h.get("w").getAsDouble()), im.getHeight(), 1);
            small++;
        }
        assertTrue(small > 0);
        // D9 안전 private 1분, D10 주말 미리 만들기 쉼, D11 대기 다음 hh:15 까지
        assertTrue(read(WEB + "SafetyServlet.java").contains("        Json.okPrivate(req, resp, out);"));
        assertTrue(WeekendServlet.idle(0, WeekendServlet.IDLE_MS + 1) && !WeekendServlet.idle(0, WeekendServlet.IDLE_MS));
        assertTrue(read(WEB + "WeekendServlet.java").contains("if (idle(lastAsk, System.currentTimeMillis())) return;"));
        long h10 = java.time.ZonedDateTime.of(2026, 11, 29, 10, 5, 0, 0, WeatherServlet.KST).toInstant().toEpochMilli();
        assertEquals(h10 + 10 * 60_000L, AirServlet.nextRefresh(h10));
        assertEquals(h10 + 70 * 60_000L, AirServlet.nextRefresh(h10 + 10 * 60_000L));
        OpenApi.Cache<String> c = new OpenApi.Cache<>(10, 60 * 60_000L);
        c.putUntil("a", "v", 5000);
        assertEquals("v", c.get("a", 4999));
        assertNull(c.get("a", 5000));
        // K16 공역 ETag · gzip 은 바뀔 때 한 번
        String as = read(WEB + "AirspaceServlet.java");
        assertTrue(as.contains("ready = new Object[] {s, Json.etag(s), GzipFilter.gzip(s.getBytes(StandardCharsets.UTF_8))};") && !as.contains("Json.notModified(req, resp, Json.etag(s)"));
        assertTrue(read(WEB + "GzipFilter.java").contains("!\"gzip\".equalsIgnoreCase(res.getHeader(\"Content-Encoding\"))"));
        // K5 공원 산만 data-park
        JsonObject gaya = MountainServlet.find(peaks100(), "가야산"), dut = MountainServlet.find(peaks100(), "두타산");
        com.google.gson.JsonArray two = new com.google.gson.JsonArray();
        two.add(gaya);
        two.add(dut);
        MountainServlet.withClosePark(two, java.util.Set.of("가야산", "지리산"));
        assertTrue(MountainServlet.page(gaya, java.util.List.of(), java.util.List.of(), null, "", 11).contains("<h1 data-park=\"가야산\">가야산 등산코스</h1>"));
        assertTrue(MountainServlet.page(dut, java.util.List.of(), java.util.List.of(), null, "", 11).contains("<h1>두타산 등산코스</h1>"));
        assertTrue(read("src/main/webapp/js/mountain-both.js").contains("var h1 = document.querySelector(\"h1[data-park]\"), pkName = h1 && h1.getAttribute(\"data-park\");"));
    }

    @Test
    public void 단계6_기능_수익() throws Exception {
        // E1 출조 포인트마다 한 쪽(/tide/<이름>) - 확인한 자료(포인트 · 계산한 음력 · 물때 · 해)만, 바깥 자료는 tidefly 로
        com.google.gson.JsonArray pts = com.google.gson.JsonParser.parseString(read("src/main/webapp/data/tidefly-points.json")).getAsJsonArray();
        JsonObject regs = com.google.gson.JsonParser.parseString(read("src/main/webapp/data/tidefly-point-wrn.json")).getAsJsonObject();
        JsonObject port = TidePointServlet.find(pts, "동백항(전남)");
        java.time.LocalDate day = java.time.LocalDate.of(2026, 11, 29);
        String tp = TidePointServlet.page(port, com.gh.routefly.tidefly.TideflyServlet.regIds(regs, "동백항(전남)"), day, "https://r.kr/routefly");
        assertTrue(tp.contains("<h1>동백항(전남) 물때</h1>") && tp.contains("항구 · 방파제(지방어항)") && tp.contains("조석 예보지점 완도(약 26km)"));
        assertTrue("tidefly 카드로", tp.contains("/tidefly.html?lang=ko&amp;q=%EB%8F%99%EB%B0%B1%ED%95%AD%28%EC%A0%84%EB%82%A8%29\">🎣 tidefly 에서"));
        assertTrue("7일 표 - 계산값(AstroTest 가 맞춘 식)", tp.contains("<td>11/29(일) 오늘</td><td>" + com.gh.routefly.tidefly.Astro.lunarDay(day) + "일</td>"));
        // 2026-12-22 애드센스 세 번째 "가치가 별로 없는 콘텐츠" 뒤로 출조 포인트는 noindex · 광고 없음(TidePointServlet.SEARCH - SearchTrimTest)
        assertTrue("출처 줄 · noindex · 광고 없음", !tp.contains("adRail") && tp.contains("noindex, follow") && tp.contains("© OpenStreetMap contributors") && tp.contains("<link rel=\"canonical\" href=\"https://r.kr/routefly/tide/"));
        assertFalse("만조 · 간조 숫자는 이 쪽에 없음(받은 자료는 tidefly 에서)", tp.contains("만조</th>"));
        String idx = TidePointServlet.indexPage(pts, regs, "https://r.kr");
        assertEquals(pts.size(), idx.split("<li><a href=\"\\.\\./tide/", -1).length - 1);
        String tu = SitemapServlet.tideUrls("https://r.kr", java.util.List.of("가거도"));
        assertTrue(tu.contains("<loc>https://r.kr/tide/%EA%B0%80%EA%B1%B0%EB%8F%84</loc><lastmod>" + SitemapServlet.PAGE_CHANGED + "</lastmod>"));
        assertTrue(read(WEB + "SitemapServlet.java").contains("tideUrls(base, TidePointServlet.names(getServletContext()))"));
        assertTrue(SecurityFilter.limited("/tide/가거도") && SecurityFilter.cspFor("/tide/가거도").equals(SecurityFilter.cspFor("/tidefly.html")));
        // E3 사이트맵 lastmod - 페이지를 바꾼 날 · 이름난 산에도
        assertEquals("2026-11-29", SitemapServlet.PAGE_CHANGED);
        assertTrue(SitemapServlet.sitemap("https://r.kr", java.util.List.of(), java.util.List.of("청계산"), java.util.List.of()).contains("/m/%EC%B2%AD%EA%B3%84%EC%82%B0</loc><lastmod>"));
        // E4 이 산의 다른 코스 · E5 코스 모양 · E7 해 지기 전 하산
        JsonObject gaya = MountainServlet.find(peaks100(), "가야산");
        JsonObject c = j("{\"course_id\":\"frst-1-a\",\"name\":\"가야산 · 해인사 → 정상\",\"kind\":\"hike\",\"distance_m\":5000,\"start_lat\":35.8,\"start_lon\":128.1,\"end_lat\":35.82,\"end_lon\":128.12}");
        com.google.gson.JsonArray near = com.google.gson.JsonParser.parseString("[{\"course_id\":\"frst-1-a\",\"name\":\"나\"},{\"course_id\":\"frst-1-b\",\"name\":\"가야산 · 백운동 → 정상\"},{\"course_id\":\"../x\",\"name\":\"x\"}]").getAsJsonArray();
        java.util.List<String[]> others = CoursePageServlet.others(near, "frst-1-a", new JsonObject());
        assertEquals("이 코스 · 꼴이 틀린 id 는 뺌", 1, others.size());
        double[] la = {35.8, 35.81, 35.82}, lo = {128.1, 128.11, 128.12};
        String page = CoursePageServlet.page(c, gaya, null, new double[] {0, 2500, 5000}, new Double[] {300.0, 900.0, 1400.0}, new com.google.gson.JsonArray(), true, "https://r.kr", java.util.List.of(),
                new CoursePageServlet.Extra(la, lo, others, day));
        assertTrue(page.contains("<h2>가야산의 다른 코스</h2>") && page.contains("<a href=\"../c/frst-1-b\">가야산 · 백운동 → 정상</a>"));
        assertTrue(page.contains("<h2>코스 모양</h2>") && page.contains("<svg class=\"prof shape\"") && page.contains("● 들머리 · ■ 날머리 · ▲ 가장 높은 곳"));
        int[] sun = com.gh.routefly.tidefly.Astro.sun(35.8, 128.1, day);
        int latest = sun[1] - 1800 - CoursePageServlet.totalMin(5000, null) * 60;
        assertTrue(page, page.contains("<dt>해 지기 전 하산</dt><dd>오늘 해 지기(" + sun[1] / 3600 + ":" + String.format("%02d", sun[1] % 3600 / 60) + ") 30분 전까지 내려오려면 늦어도 "
                + latest / 3600 + ":" + String.format("%02d", latest % 3600 / 60) + " 출발"));
        assertEquals(170, CoursePageServlet.totalMin(5000, null));
        assertTrue("아주 긴 코스", CoursePageServlet.sunsetLine(35.8, 128.1, day, 14 * 60).contains("해 뜨기("));
        assertEquals("", CoursePageServlet.shapeSvg(new double[] {1}, new double[] {1}, null));
        assertTrue("날짜도 ETag 에", read(WEB + "CoursePageServlet.java").contains("+ \"\\n\" + java.time.LocalDate.now(WeatherServlet.KST));"));
        // E6 쿠팡 추천 상품 - 화면 · 철 꼬리표
        String img = "https://image1.coupangcdn.com/a.jpg", link = "https://link.coupang.com/a/";
        java.util.Map<String, String> conf = java.util.Map.of("partner.coupang.featured", "등산 시계|" + img + "|" + link + "1",
                "partner.coupang.featured.2", "아이젠|" + img + "|" + link + "2|months=12,1,2,3",
                "partner.coupang.featured.3", "낚시 조끼|" + img + "|" + link + "3|where=tidefly");
        JsonObject b = PartnersServlet.body(conf::get);
        PartnersServlet.pick(b, "hike", 1);
        assertEquals("[\"등산 시계\",\"아이젠\"]", names(b));
        b = PartnersServlet.body(conf::get);
        PartnersServlet.pick(b, "hike", 7);
        assertEquals("여름에는 아이젠 없음", "[\"등산 시계\"]", names(b));
        b = PartnersServlet.body(conf::get);
        PartnersServlet.pick(b, "tidefly", 7);
        assertEquals("출조 화면은 그 화면 줄만", "[\"낚시 조끼\"]", names(b));
        assertFalse("꼬리표는 화면에 안 나감", b.toString().contains("where") || b.toString().contains("months"));
        b = PartnersServlet.body(conf::get);
        PartnersServlet.pick(b, "dronefly", 7);
        assertEquals("그 화면 줄이 없으면 예전처럼", "[\"등산 시계\"]", names(b));
        assertEquals("tidefly", PartnersServlet.where("https://routefly.kr/routefly/tidefly.html?lang=en"));
        assertEquals("hike", PartnersServlet.where("https://routefly.kr/routefly/m/%EA%B0%80%EC%95%BC%EC%82%B0"));
        assertNull("꼬리표 꼴이 틀리면 그 줄은 뺌", PartnersServlet.featured("k", "x|" + img + "|" + link + "1|month=13"));
        // E9 공유 · 구조 정보 - twitter:card · Mountain JSON-LD image · description
        String ko = MountainServlet.page(gaya, java.util.List.of(), java.util.List.of(), null, "https://r.kr", 11);
        assertTrue(ko.contains("<meta name=\"twitter:card\" content=\"summary_large_image\">") && ko.contains("\"@type\":\"Mountain\"") && ko.contains("\"description\":\"가야산"));
        assertTrue(MountainEn.page(gaya, java.util.List.of(), java.util.List.of(), null, "https://r.kr").contains("<meta name=\"twitter:card\" content=\"summary_large_image\">"));
        JsonObject h = gaya.deepCopy();
        h.add("hero", j("{\"src\":\"img/hero/gayasan.jpg\",\"w\":1600,\"h\":1000,\"credit\":\"x\",\"license\":\"kogl1\"}"));
        assertTrue(MountainServlet.jsonLd(h, "가야산", "https://r.kr/routefly/m/%EA%B0%80%EC%95%BC%EC%82%B0", "d").contains("\"image\":\"https://r.kr/routefly/img/hero/gayasan.jpg\""));
    }

    private static String names(JsonObject b) {
        com.google.gson.JsonArray out = new com.google.gson.JsonArray();
        if (b.has("featured")) for (com.google.gson.JsonElement e : b.getAsJsonArray("featured")) out.add(e.getAsJsonObject().get("name").getAsString());
        return out.toString();
    }
}
