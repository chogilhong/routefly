package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 점검 18차(2026-12-23 홍TV님 "전체적으로 점검 해보자 … 코스점검까지" → "전부 고쳐") - 서버.
 */
public class Checkup18Test {

    /** S1: 저녁 발표는 오늘 최저 · 최고가 없어 날 칸이 없음 - 산 날씨 도구가 17 ~ 23시 500 이었음. */
    @Test
    public void mcpWeatherEveningNoDayRow() {
        JsonObject o = JsonParser.parseString("{\"weather\":{\"base\":\"2026-12-23 17:00\",\"hours\":[{\"t\":\"2026-12-23 18:00\",\"tmp\":3,\"sky\":1},"
                + "{\"t\":\"2026-12-24 09:00\",\"tmp\":-2,\"sky\":3}],\"days\":{\"2026-12-24\":{\"tmn\":-5,\"tmx\":4}}}}").getAsJsonObject();
        String t = McpMore.wxText(o);
        assertNotNull(t);
        assertTrue(t, t.contains("18시 3°C"));
        assertTrue(t, t.contains("최저 -5°C"));
    }

    /** S2: 값의 모양이 틀린 요청(객체 · 배열)은 500 이 아니라 JSON-RPC 오류. */
    @Test
    public void mcpBadShapesAreRpcErrors() throws Exception {
        com.google.gson.JsonArray p = McpServletTest.peaks();
        for (String b : new String[] {"{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":{}}",
                "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":{\"x\":1}}}",
                "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"find_mountain\",\"arguments\":{\"query\":[1,2]}}}"}) {
            JsonObject r = McpServlet.handle(JsonParser.parseString(b), p, null, "https://r.kr", (x, y) -> null);
            assertNotNull(b, r);
            assertTrue(b + " → " + r, r.has("error") || r.getAsJsonObject("result").get("isError").getAsBoolean());
        }
        assertNull(McpServlet.str(JsonParser.parseString("{\"a\":{\"b\":1}}").getAsJsonObject(), "a"));
    }

    /** S3: 안쪽 /api 에는 우리가 만든 주소의 값만 - /api/mcp?q= 가 섞이지 않음. */
    @Test
    public void mcpInnerParamsOnlyFromPath() {
        java.util.Map<String, String[]> m = McpApi.params("kind=hike&bbox=1,2,3,4&q=%EB%8C%80%ED%94%BC%EC%86%8C&q=x&flag");
        assertEquals("hike", m.get("kind")[0]);
        assertEquals("1,2,3,4", m.get("bbox")[0]);
        assertArrayEquals(new String[] {"대피소", "x"}, m.get("q"));
        assertEquals("", m.get("flag")[0]);
        assertTrue(McpApi.params("").isEmpty());
    }

    /** S4: AI 창구 전체는 IPv4 한 주소(하루 1/50)가 아니라 /48 과 같은 하루 몫(1/2), 시간 상한 없음. */
    @Test
    public void mcpQuotaShare() {
        OutQuota q = new OutQuota("t", 4, 100);
        long now = 1_766_000_000_000L;
        int a = 0;
        for (int i = 0; i < 200; i++) if (q.allow(OutQuota.MCP, now)) a++;
        assertEquals("하루 몫 100/2", 50, a);
        OutQuota v4 = new OutQuota("t", 4, 100);
        int b = 0;
        for (int i = 0; i < 200; i++) if (v4.allow("1.2.3.4", now)) b++;
        assertEquals("IPv4 한 주소는 시간 상한 4", 4, b);
    }

    /** S5: 400 답에는 우리 한국어 글만 - Gson · 숫자 읽기 글은 바꿈. */
    @Test
    public void partyErrorTextNoInternals() {
        assertEquals("방을 찾지 못했습니다.", PartyServlet.userMsg(new IllegalArgumentException("방을 찾지 못했습니다.")));
        assertEquals("요청을 읽지 못했습니다.", PartyServlet.userMsg(new IllegalStateException("Not a JSON Object: 5")));
        assertEquals("요청을 읽지 못했습니다.", PartyServlet.userMsg(new NumberFormatException("For input string: \"가\"")));
        assertEquals("요청을 읽지 못했습니다.", PartyServlet.userMsg(new IllegalStateException("Array must have size 1, but has size 2")));
    }

    /** S7: 임시 파일 이름이 쓰는 쪽마다 달라 함께 써도 서로 지우지 않음 · 남는 것 없음. */
    @Test
    public void privateFileTmpUnique() throws Exception {
        Path dir = Files.createTempDirectory("c18");
        Path f = dir.resolve("a.json");
        Thread[] ts = new Thread[8];
        java.util.concurrent.atomic.AtomicInteger bad = new java.util.concurrent.atomic.AtomicInteger();
        for (int i = 0; i < ts.length; i++) {
            final int k = i;
            ts[i] = new Thread(() -> {
                for (int j = 0; j < 30; j++) try { PrivateFile.write(f, "{\"n\":" + k + "}"); } catch (Exception e) { bad.incrementAndGet(); }
            });
            ts[i].start();
        }
        for (Thread t : ts) t.join();
        assertEquals("함께 써도 실패 없음", 0, bad.get());
        try (java.util.stream.Stream<Path> s = Files.list(dir)) {
            assertEquals("남은 임시 파일 없음", 1, s.count());
        }
        assertTrue(Files.readString(f).startsWith("{\"n\":"));
    }

    /** S6: Google 키만 있어도 목록 - Azure 가 없으면 Azure 목록은 빈 것으로. */
    @Test
    public void voiceListGoogleOnly() throws Exception {
        String src = new String(Files.readAllBytes(Path.of("src/main/java/com/gh/routefly/web/VoiceServlet.java")), java.nio.charset.StandardCharsets.UTF_8);
        assertTrue(src.contains("if (!azure && !GoogleTts.ready())"));
        assertTrue(src.contains("String list = azure ? voicesJson : \"[]\";"));
    }

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Path.of(f)), java.nio.charset.StandardCharsets.UTF_8);
    }

    private static final String APP = "app/android/app/src/main/java/kr/routefly/app/";

    /** A1 · A4 · A6 · A7 · A2: 앱 - 뒤로 가기는 뒤로 보냄 · GPX 를 읽는 사이 기다림 · 못 연 파일은 알림만 · 기압 평균 그대로 · 큰 영상은 나눠서. */
    @Test
    public void appFixes() throws Exception {
        String main = read(APP + "MainActivity.java"), gpx = read(APP + "RfGpxPlugin.java"), baro = read(APP + "RfBaroPlugin.java"), gal = read(APP + "RfGalleryPlugin.java");
        assertTrue("A1", main.contains("moveTaskToBack(true);") && !main.contains("getOnBackPressedDispatcher().onBackPressed();"));
        assertTrue("A4", main.indexOf("RfGpxPlugin.receiving();") > 0 && main.indexOf("RfGpxPlugin.receiving();") < main.indexOf("new Thread(() -> {\n            String name = displayName(src)"));
        assertTrue("A4 기다림", gpx.contains("while (receiving && pendingText == null && pendingError == null)") && gpx.contains("RfGpxPlugin.class.notifyAll();"));
        int f = main.indexOf("if (fail != null) {");
        assertTrue("A6", f > 0 && main.indexOf("return;", f) < main.indexOf("w.loadUrl(HIKE_URL)", f));
        assertTrue("A7", baro.contains("if (sm != null && sensor != null) {"));
        assertTrue("A2", gal.contains("public void mediaBegin(PluginCall call)") && gal.contains("public void mediaPart(PluginCall call)") && gal.contains("public void mediaEnd(PluginCall call)")
                && gal.contains("catch (IllegalArgumentException | OutOfMemoryError e)"));
        String kit = read("src/main/webapp/js/course-kit.js");
        assertTrue("A2 웹", kit.contains("if (gal.mediaBegin && /\\.(webm|mp4)$/.test(name)) { videoParts(gal, blob, name).then(saved, share); return; }")
                && kit.contains("if (blob.size > VIDEO_ONE_MAX) { share(); return; }"));
    }

    /** A3 · A5 · H4 · H6 · H7: 따라가기 - 열 때 기압계 끔 · 알림 권한 · 옛 기압 안 씀 · 뜀 셈 · 뜀 수 처음부터. */
    @Test
    public void hikeFixes() throws Exception {
        String h = read("src/main/webapp/js/hike.js");
        int bs = h.indexOf("    baroStop();   // 화면이 막 열림");
        assertTrue("A3 - 기압계 정의 뒤", bs > h.indexOf("function baroStop()"));
        assertTrue("A5", h.contains("if (!sim) notifyPermCheck();") && h.contains("LN.checkPermissions()") && h.contains("p.display === \"granted\""));
        assertTrue("H4", h.contains("Math.abs(Date.now() - (hike.hpaT || 0)) < 30000") && h.contains("hike.hpaT = Date.now();"));
        assertTrue("H6", h.contains("if (!hike.sim && r.why && hike.drop) hike.drop[r.why]"));
        int st = h.indexOf("hike.drop = saved && saved.drop");
        assertTrue("H7", h.indexOf("hike.jumps = 0;", st) > st && h.indexOf("hike.jumps = 0;", st) - st < 200);
    }

    /** W1 · W2 · W3 · W4 · W5 · W6 · W7 · W8 · W9 · W10 · W11: 화면. */
    @Test
    public void screenFixes() throws Exception {
        String nav = read("src/main/webapp/js/nav.js"), ads = read("src/main/webapp/js/ads.js"), sw = read("src/main/webapp/sw.js"), css = read("src/main/webapp/css/nav.css");
        assertTrue("W1", nav.contains("window.addEventListener(\"pageshow\", function (e) { if (e.persisted) shut(); });") && nav.contains("closest(\"a[href]\") : null; if (a) shut();"));
        assertTrue("W2", nav.contains("hideTimer = setTimeout(function () { sheet.hidden = true; }, 180);") && nav.indexOf("clearTimeout(hideTimer);") < nav.indexOf("last = document.activeElement;"));
        assertFalse("W9", nav.contains("rfnavfit"));
        assertTrue("W4", ads.contains("window.rfPartnersP = null; drop(spots);"));
        assertTrue("W5", ads.contains("if (!on && f.getAttribute(\"src\")) f.removeAttribute(\"src\");"));
        assertTrue("W6", sw.contains("var key = cacheName === SHELL ? shellKey(req.url) : req;"));
        assertTrue("W7", sw.contains("\"data/knps-shelters.json\", \"data/mountains-more.json\"]") && sw.contains("var SHELL = \"rf-shell-v482\""));
        assertTrue("W8", css.contains("html.rfNavMap:has(.rfdlg-back) .rfNav"));
        String g = read("src/main/webapp/js/games.js");
        assertTrue("W10", g.contains("if (!running || paused) { presses.length = 0; raf = 0; return; }") && g.contains("function kick() {"));
        assertTrue("W11", read("src/main/webapp/js/app.js").contains("URL.revokeObjectURL(u); }; im.onerror") && read("src/main/webapp/js/trip.js").contains("if (cards.indexOf(card) < 0) { URL.revokeObjectURL(u); return; }"));
    }
}
