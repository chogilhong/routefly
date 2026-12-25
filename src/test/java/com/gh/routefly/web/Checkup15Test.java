package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;

import org.junit.After;
import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 점검 15차(2026-11-29 홍TV님 "1단계 해") - 1단계: 안전 · 요금. */
public class Checkup15Test {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    @After
    public void clean() { VoiceServlet.resetUsage(null); }

    /** A1 - 이름난 산(100대 밖)도 "정상에 안 감" 을 제대로(16차 G4 에서 다시 고침: 이름난 산 정상도 passes 판정에 - Peaks.passTops). */
    @Test
    public void A1_이름난_산은_정상에_안_감을_안_붙임() throws Exception {
        JsonArray hundred = JsonParser.parseString(read("src/main/webapp/data/mountains100.json")).getAsJsonObject().getAsJsonArray("peaks");
        JsonArray more = JsonParser.parseString(read("src/main/webapp/data/mountains-more.json")).getAsJsonObject().getAsJsonArray("peaks");
        JsonObject sapae = null;
        for (JsonElement e : MountainServlet.plusMore(hundred, more)) if ("사패산".equals(e.getAsJsonObject().get("id").getAsString())) sapae = e.getAsJsonObject();
        assertNotNull(sapae);
        assertTrue(MountainServlet.isMore(sapae));
        boolean inPass = false;
        for (Peaks.Top t : Peaks.named(more)) if ("사패산".equals(t.name())) inPass = true;
        assertTrue("이름난 산 정상도 passes 판정 자리에", inPass);
        JsonObject a = new JsonObject(), b = new JsonObject();
        a.addProperty("name", "송추 → 사패산");
        JsonArray pa = new JsonArray();
        pa.add("사패산");
        a.add("passes", pa);
        b.addProperty("name", "회룡 → 포대능선");
        JsonArray pb = new JsonArray();
        pb.add("도봉산");
        b.add("passes", pb);
        List<JsonObject> got = MountainServlet.markOff(new ArrayList<>(List.of(b, a)), sapae);
        assertFalse("정상을 지나면 표시 없음", a.has("summit_off"));
        assertEquals("옆 봉우리 코스는 정상에 안 감 · 뒤로", "사패산", b.get("summit_off").getAsString());
        assertEquals(List.of(a, b), got);
        assertEquals("문답의 정상까지 가는 코스에는 a 만", 1, MountainServlet.toSummit(got).size());
        String m = read("src/main/java/com/gh/routefly/web/MountainServlet.java");
        assertTrue(m.contains("Steep.fill(c, picked, Peaks.tops(getServletContext()), Peaks.named(getServletContext()), Peaks.passTops(getServletContext()));"));
    }

    /** A2 · B1 - 한 달 글자 상한을 넘으면 Azure 를 부르기 전에 막음(보내기 전에 몫을 잡고, 못 만들면 돌려놓음). */
    @Test
    public void A2_목소리_한_달_상한() throws Exception {
        Path f = Files.createTempDirectory("voice15").resolve("voice-usage.txt");
        VoiceServlet.resetUsage(f);
        assertEquals("설정이 없을 때 쓰는 값 300만 자(2026-12-15 홍TV님)", 3_000_000L, VoiceServlet.MONTH_MAX);
        // 이 PC 설정에 voice.monthMax 가 있으면 그 값(2026-12-25 PC-288 - PC 설정 500만을 읽어 깨졌음), 없으면 300만
        String cfg = RouteflyConfig.get("voice.monthMax");
        long want = VoiceServlet.MONTH_MAX;
        try { if (cfg != null && Long.parseLong(cfg.trim()) > 0) want = Long.parseLong(cfg.trim()); } catch (NumberFormatException e) { /* 틀린 값은 300만 */ }
        assertEquals("설정 voice.monthMax 또는 300만", want, VoiceServlet.monthMax());
        assertTrue(VoiceServlet.reserve(300, 1000));
        assertTrue(VoiceServlet.reserve(700, 1000));
        assertFalse("상한을 넘는 줄은 막음", VoiceServlet.reserve(1, 1000));
        assertEquals("막은 줄은 세지 않음", 1000, VoiceServlet.used(0));
        assertEquals("못 만든 줄은 돌려놓음", 600, VoiceServlet.used(-400));
        assertEquals("0 아래로는 안 감", 0, VoiceServlet.used(-5000));
        String v = read("src/main/java/com/gh/routefly/web/VoiceServlet.java");
        int reserve = v.indexOf("if (!reserve(n, monthMax()))"), send = v.indexOf("cognitiveservices/v1");
        assertTrue("Azure 에 보내기 전에", reserve > 0 && send > reserve);
        assertTrue("못 만든 줄은 돌려놓음(16차 G8 - 잡은 달일 때만)", v.contains("if (!ok) refund(n, reservedMonth);"));
        assertTrue("화면 상한도 서버 값(2026-12-11 clipfly 화면 그대로 - routefly 연결 voice-rf.js 가 monthMax 를 usage.limit 로)", read("src/main/webapp/js/voice-page.js").contains("LIMIT = j.usage ? j.usage.limit : 0;")
                && read("src/main/webapp/js/voice-rf.js").contains("usage: { used: j.monthChars || 0, limit: j.monthMax || 0 }"));
    }

    /** B3 - IPv6 는 /48 마다 하루 몫(서버 전체 하루의 1/2 - 16차 G5 에서 1/5 → 1/2)도 셈. */
    @Test
    public void B3_IPv6_48_하루_몫() {
        long t = java.time.ZonedDateTime.of(2026, 11, 29, 10, 0, 0, 0, WeatherServlet.KST).toInstant().toEpochMilli();
        OutQuota q = new OutQuota("시험", 2, 50);
        assertEquals(25, q.netDay());
        int ok = 0;
        for (int i = 0; i < 60; i++) if (q.allow("2001:db8:1:" + Integer.toHexString(i) + "::1", t)) ok++;
        assertEquals("/64 를 바꿔 가도 /48 하나는 하루 25번", 25, ok);
        assertTrue("다른 /48 은 따로", q.allow("2001:db8:2:1::1", t));
        for (int i = 0; i < 20; i++) assertTrue("IPv4 는 주소마다(통신사 NAT)", q.allow("10.0.0." + i, t));
        long nextDay = java.time.ZonedDateTime.of(2026, 11, 30, 0, 0, 1, 0, WeatherServlet.KST).toInstant().toEpochMilli();
        assertTrue("한국 시각 자정에 새로", q.allow("2001:db8:1:99::1", nextDay));
    }

    /** B4 · C1 · C2 - 화면(서비스워커 · 따라가기). */
    @Test
    public void 화면() throws Exception {
        String sw = read("src/main/webapp/sw.js");
        assertTrue("통계 화면은 받아 두지 않음", sw.contains("if (isStats(url)) return;") && sw.indexOf("if (isStats(url)) return;") < sw.indexOf("e.respondWith(networkFirst(e, SHELL));"));
        String h = read("src/main/webapp/js/hike.js");
        int so = h.indexOf("function saveOffline(plan, onPct) {"), end = h.indexOf("$(\"go\").addEventListener", so);
        String body = h.substring(so, end);
        assertEquals("단추 글은 setBtn 한 곳에서만(지금 코스일 때만)", body.indexOf("btn.textContent ="), body.lastIndexOf("btn.textContent ="));
        assertTrue(body.contains("function setBtn(t) { if (mine()) {"));
        assertTrue("코스를 열 때 다른 코스 받는 중이면 풀림", h.contains("$(\"save\").disabled = !!(savingNow && savingNow[id]);"));
        int st = h.indexOf("    function start(sim, checked) {");
        assertTrue("산행 중엔 start 가 다시 돌지 않음", st > 0 && h.substring(st, st + 300).contains("if (!c || hike.running) return;"));
        int nc = h.indexOf("function nearCheck(goOn) {");
        assertTrue("위치 확인 사이 코스가 바뀌면 그만둠", nc > 0 && h.indexOf("function still() { return c && c.id === id && !hike.running; }", nc) > nc);
        assertTrue("위치를 받은 뒤 길찾기 창도", h.indexOf("            if (!still()) return;\n            if (!(away > START_FAR_M)) { go(); return; }", nc) > nc);
    }
}
