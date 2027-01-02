package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/** 점검 16차(2026-11-29 홍TV님 "자세하게 정밀하게 해" · "1단계부터 해") - 단계마다 메서드 하나. 지우기 ✕ 는 review11.test.js(CheckupRound11Test). */
public class Checkup16Test {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    @Test
    public void 단계1_산행_안전_요금() throws Exception {
        String h = read("src/main/webapp/js/hike.js");
        // J1 인솔자에게 회원 SOS - 띠 · 확인 때까지 45초마다 · 소리를 꺼 두었어도
        assertTrue(h.contains("if (partyUrgent(text)) { partyAlarm(text); return; }"));
        assertTrue(h.contains("say(partyAl.text.replace(/[🆘🚨📵]/g, \" \"), { urgent: true, force: true });"));
        assertTrue(h.contains("if (/🆘|🚨/.test(text)) partyAl.timer = setInterval(partyRing, PARTY_REPEAT_MS);"));
        // J2 귀가 알림 몰아 울리지 않음
        assertTrue(h.contains("hike.lateNext = Math.max(hike.lateNext + 3600000, nowMs + 3600000);"));
        assertFalse(h.contains("hike.lateNext += 3600000;"));
        // J3 권한을 켜고 돌아오면 감시를 다시 · 첫 위치 1분
        assertTrue(h.contains("$(\"gpsLost\").className === \"perm\") { gpsBanner(\"\"); bgWatchStart(); }"));
        assertTrue(h.contains("if (!hike.gpsT && !hike.noFixWarned && hike.runAt && Date.now() - hike.runAt >= NO_FIX_MS) {"));
        // J5 받는 사이 산행을 시작했으면 코스를 바꾸지 않음
        int lc = h.indexOf("    function loadCourse(id) {");
        assertTrue(h.indexOf("if (hike.running) { toast(", lc) > lc && h.indexOf("if (hike.running) { toast(", lc) < h.indexOf("c = nc;", lc));
        // J14 사진 메모가 있으면 짧아도 남김
        assertTrue(h.contains("if (!sim && !keepNotes && RF.recordSkip(hike.walked, hike.track, c)) return;"));
        // G13 창이 떠 있는 사이 코스가 바뀌면 시작하지 않음
        assertTrue(h.contains("preCheck(same(function () { start(false, true); }))") && h.contains("askSafety(same(function () { start(false); }))"));
        // J4 · J13 · J8 산악회 · 사무실 · 출조 알림
        String pk = read("src/main/webapp/js/party-kit.js");
        assertFalse("알림 번호를 7400 부터 다시 매기지 않음", pk.contains("alId++"));
        assertTrue(pk.contains("u.lang = alEn() ? \"en-US\" : \"ko-KR\""));
        assertTrue(pk.contains("phoneNote: phoneNote"));
        String po = read("src/main/webapp/js/party-office.js"), tf = read("src/main/webapp/js/tidefly.js");
        assertFalse("사무실도 서비스워커 알림", po.contains("new Notification("));
        assertTrue(po.contains("RFParty.phoneNote(") && po.contains("Date.now() - lastRing >= SOS_RING_MS"));
        assertTrue("출조도 같은 순서", tf.contains("reg.showNotification(title, opt)") && tf.contains("phoneNote(tr('타이드플라이', 'Tidefly')"));
        assertTrue("사무실 화면이 party-kit 을 받음", read("src/main/webapp/party-office.html").contains("js/party-kit.js"));
        // G4 이름난 산도 passes 판정(Checkup15Test A1 이 셈) - 목록에도
        assertTrue(read("src/main/java/com/gh/routefly/web/CoursesServlet.java").contains("Peaks.passTops(getServletContext())"));
        assertTrue("passTops = 100대 + 이름난 산", read("src/main/java/com/gh/routefly/web/Peaks.java").contains("List<Top> all = new ArrayList<>(named(ctx));\n        all.addAll(named(MountainServlet.readMore(ctx)));"));
        // G5 /48 하루 몫 1/2
        assertEquals(2, OutQuota.NET_DAY_SHARE);
        // H3 Azure 가 세는 대로 - <speak> · <voice> 빼고 태그 · 공백 포함, 한자 2자, 한글 1자
        String s = VoiceServlet.ssml("산 山", "ko-KR-SunHiNeural", 0);
        assertEquals("<prosody rate=\"+0%\">산 山</prosody>".length() + 1, VoiceServlet.billed(s));
        String multi = VoiceServlet.ssml("가나", "en-US-AvaMultilingualNeural", -10);
        assertEquals("<lang xml:lang=\"ko-KR\"><prosody rate=\"-10%\">가나</prosody></lang>".length(), VoiceServlet.billed(multi));
        String v = read("src/main/java/com/gh/routefly/web/VoiceServlet.java");
        assertTrue(v.contains(" : billed(body);") && v.indexOf(" : billed(body);") < v.indexOf("if (!reserve(n, monthMax()))"));   // Azure 는 SSML 셈, Google 은 글 글자 수(2026-12-23 PC-225 - VoiceGoogleTest)
        // 화면 쪽 셈 - 2026-12-11 clipfly 화면으로 바꾼 뒤 clipfly 에도 넣어 두 곳 같게(홍TV님 "clipfly 에도 넣어서 두 곳 똑같이"):
        // 보낸 글자는 서버가 센 X-Billed-Chars(voice-rf.js tts → billed), 이번 작업 전체 어림은 voice-core.js billedGuess(voice-rf.js cost) - 셈은 voice.test.js
        assertTrue("서버는 X-Billed-Chars 를 그대로 줌", v.contains("X-Billed-Chars"));
        String rf = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/voice-rf.js")), StandardCharsets.UTF_8);
        assertTrue("routefly 연결이 서버 셈을 화면에", rf.contains("billed: +r.headers.get('X-Billed-Chars') || 0")
                && rf.contains(": window.VC.billedGuess(text, voice, rate); }"));
    }

    /** 합칠 때(2026-11-29): 16차 K5 의 data-park 를 영어 산 페이지에도 - 두 벌(mountain.js · mountain-en.js 셈은 checkup16-screen.test.js). */
    @Test
    public void 영어_산_페이지도_data_park() throws Exception {
        com.google.gson.JsonObject p = new com.google.gson.JsonObject();
        p.addProperty("id", "북한산");
        p.addProperty("lat", 37.6587);
        p.addProperty("lon", 126.9779);
        String plain = MountainEn.page(p, new java.util.ArrayList<>(), new java.util.ArrayList<>(), null, "https://r.kr");
        assertFalse("공원 아닌 산은 표시 없음", plain.contains("data-park"));
        p.addProperty("closePark", true);
        assertTrue(MountainEn.page(p, new java.util.ArrayList<>(), new java.util.ArrayList<>(), null, "https://r.kr").contains("<h1 data-park=\"북한산\">"));
        assertTrue(read("src/main/webapp/js/mountain-both.js").contains("h1 = document.querySelector(\"h1[data-park]\"), pkName = h1 && h1.getAttribute(\"data-park\");"));
    }

    /** 2026-11-29 PC: v504 배포 뒤 톰캣 메모리 넘침 - 산 페이지 HTML 담기는 쪽 수 · 글자 수 상한, 순위 첫 셈의 점은 나눠 받기. */
    @Test
    public void 메모리_넘침_막기() throws Exception {
        String m = read("src/main/java/com/gh/routefly/web/MountainServlet.java");
        assertTrue(m.contains("private static final ResultCache PAGES = new ResultCache(400, 16L * 1024 * 1024, PAGE_MS, () -> \"-\", System::currentTimeMillis);"));
        assertFalse("쪽 수만 세던 지도는 없음", m.contains("PAGES_MAX"));
        String big = "가".repeat(3_000_000);   // 상한(1600만 자)의 1/8 을 넘는 한 쪽은 담지 않음
        int[] made = {0};
        String k = "mem-test-" + System.nanoTime();
        MountainServlet.cached(k, () -> { made[0]++; return big; });
        MountainServlet.cached(k, () -> { made[0]++; return big; });
        assertEquals("너무 큰 쪽은 담지 않아 다시 만듦", 2, made[0]);
        String s = read("src/main/java/com/gh/routefly/web/Steep.java");
        assertTrue(s.contains("ps.setFetchSize(FETCH_ROWS);") && s.indexOf("ps.setFetchSize(FETCH_ROWS);") < s.indexOf("try (ResultSet rs = ps.executeQuery()) {\n                    String cur = null;"));
        assertTrue("nearName 소리 셈은 checkup16-screen.test.js", read("src/main/webapp/js/course-kit.js").contains("var d = n + dist(b, syllableGap) / 10;"));
    }
}
