package com.gh.routefly.web;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonArray;

/**
 * 목소리 만들기(/check/voice)에 Google 목소리(Chirp 3 HD)를 Azure 와 따로(2026-12-23 홍TV님 "붙여" - PC-225, clipfly 95be873 과 같게).
 * 이름이 표에 있는 …-Chirp3-HD-… 이면 Google, 그 밖은 Azure. 목록에는 서버에 voice.google.key 가 있을 때만 Azure 뒤에. 글자는 voice.monthMax 로 함께 셈.
 */
public class VoiceGoogleTest {

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Paths.get(f)), StandardCharsets.UTF_8);
    }

    @Test
    public void Google_목소리_이름_보낼_글_받은_소리() throws Exception {
        assertNull(VoiceServlet.check("가", "ko-KR-Chirp3-HD-Kore", 0));
        assertNull(VoiceServlet.check("How's it going?", "en-US-Chirp3-HD-Iapetus", 0));
        assertEquals(30, VoiceServlet.GOOGLE_F.length + VoiceServlet.GOOGLE_M.length);
        assertEquals("목소리 이름이 틀렸습니다", VoiceServlet.check("가", "ko-KR-Chirp3-HD-Nobody", 0));
        assertEquals("목소리 이름이 틀렸습니다", VoiceServlet.check("가", "ja-JP-Chirp3-HD-Kore", 0));
        assertEquals("목소리 이름이 틀렸습니다", VoiceServlet.check("가", "ko-KR-Chirp3-HD-Kore\"", 0));
        assertNull("Azure 이름은 그대로", VoiceServlet.check("가", "ko-KR-SunHi:DragonHDLatestNeural", 0));
        assertTrue(VoiceServlet.google("en-US-Chirp3-HD-Charon"));
        assertFalse(VoiceServlet.google("ko-KR-SunHi:DragonHDLatestNeural"));
        JsonArray gv = VoiceServlet.googleVoices();
        assertEquals(60, gv.size());
        assertEquals("{\"name\":\"ko-KR-Chirp3-HD-Achernar\",\"local\":\"Achernar\",\"gender\":\"Female\",\"google\":true}", gv.get(0).toString());
        // 보낼 JSON - 글은 JSON 이스케이프, 빠르기 % → speakingRate
        assertEquals("{\"input\":{\"text\":\"A \\\"B\\\" <c>\"},\"voice\":{\"languageCode\":\"en-US\",\"name\":\"en-US-Chirp3-HD-Iapetus\"},"
                + "\"audioConfig\":{\"audioEncoding\":\"LINEAR16\",\"sampleRateHertz\":24000,\"speakingRate\":1.3}}", GoogleTts.body("A \"B\" <c>", "en-US-Chirp3-HD-Iapetus", 30));
        assertTrue(GoogleTts.body("가", "ko-KR-Chirp3-HD-Kore", -50).contains("\"languageCode\":\"ko-KR\"") && GoogleTts.body("가", "ko-KR-Chirp3-HD-Kore", -50).contains("\"speakingRate\":0.5"));
        byte[] w = new byte[50];
        w[0] = 'R'; w[1] = 'I'; w[2] = 'F'; w[3] = 'F';
        assertEquals(50, GoogleTts.wav("{\"audioContent\":\"" + java.util.Base64.getEncoder().encodeToString(w) + "\"}").length);
        assertNull(GoogleTts.wav("{\"audioContent\":\"" + java.util.Base64.getEncoder().encodeToString(new byte[50]) + "\"}"));
        assertNull(GoogleTts.wav("{\"error\":{}}"));
        assertNull(GoogleTts.wav("모양 아님"));

        // 서버 길: 목록은 키가 있을 때만 Google 을 붙이고, 만들기는 이름으로 나눔 · 글자 셈은 상한에 함께
        String sv = read("src/main/java/com/gh/routefly/web/VoiceServlet.java");
        assertTrue(sv.contains("if (GoogleTts.ready()) all.addAll(googleVoices());"));
        assertTrue(sv.contains("wav = GoogleTts.speak(text.trim(), voice, rate);") && sv.contains("int n = g ? text.trim().codePointCount(0, text.trim().length()) : billed(body);"));
        assertTrue("키는 서버 설정에만", read("src/main/java/com/gh/routefly/web/GoogleTts.java").contains("RouteflyConfig.get(\"voice.google.key\")")
                && read("src/main/resources/config.properties.example").contains("#voice.google.key="));
        // 화면: clipfly 와 같은 voice-core.js 가 Google 묶음 · 이름 뒤 " Google"(셈은 clipfly voice-core.test.js), 어림은 글 글자 수
        String core = read("src/main/webapp/js/voice-core.js");
        assertTrue(core.contains("function isGoogle("));
        // 목소리 칸 하나 + ☑Azure ☑Google(clipfly a029072 홍TV님 "체크박스로 선택하게" - 켠 쪽 목소리만 목록, Google 키가 없으면 체크박스 숨김 - voice-page.js)
        String pg = VoiceServlet.page();
        assertTrue(pg.contains("<span class=\"vc-src\" id=\"vcSrc\" hidden><label><input type=\"checkbox\" id=\"vcSrcA\" checked><i class=\"az\"></i>Azure</label><label><input type=\"checkbox\" id=\"vcSrcG\" checked><i class=\"gg\"></i>Google</label></span>"));
        assertFalse("칸 둘은 없앰", pg.contains("vcVoiceG"));
        assertTrue(read("src/main/webapp/js/voice-page.js").contains("vcSrcG"));
        assertTrue(read("src/main/webapp/js/voice-rf.js").contains("cost: function (text, voice, rate) { return /-Chirp3-HD-/.test(String(voice || '')) ? Array.from(String(text || '').trim()).length : window.VC.billedGuess(text, voice, rate); },"));
    }
}
