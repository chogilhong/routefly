package com.gh.routefly.web;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/**
 * 🎙 HD 목소리 이름(2026-12-11 홍TV님 "선희 HD로 해줘, 빠르기 +10% 줄 사이 200") - 이름 가운데 쌍점 하나(…:DragonHDLatestNeural 꼴)를 받고,
 * 쌍점 둘 · 쌍점 뒤 다른 글자 · 따옴표는 그대로 막음. SSML 의 xml:lang 은 이름 앞 두 마디(ko-KR).
 * 실제 이름은 PC 가 voice_make.js --list(Azure voices/list) 에서 고름 - 이 테스트의 이름은 모양만.
 */
public class VoiceHdNameTest {

    @Test
    public void HD_이름_모양() {
        assertNull(VoiceServlet.check("가", "ko-KR-Test:DragonHDLatestNeural", 10));
        assertNull(VoiceServlet.check("가", "ko-KR-TestNeural", 10));
        assertEquals("목소리 이름이 틀렸습니다", VoiceServlet.check("가", "ko-KR-Test:Dragon:HDNeural", 10));
        assertEquals("목소리 이름이 틀렸습니다", VoiceServlet.check("가", "ko-KR-Test:Dra\"gonNeural", 10));
        assertEquals("목소리 이름이 틀렸습니다", VoiceServlet.check("가", "ko-KR-Test:Neural", 10));
        String x = VoiceServlet.ssml("가", "ko-KR-Test:DragonHDLatestNeural", 10);
        assertTrue(x, x.contains("xml:lang=\"ko-KR\"><voice name=\"ko-KR-Test:DragonHDLatestNeural\"><prosody rate=\"+10%\">가</prosody>"));
    }
}
