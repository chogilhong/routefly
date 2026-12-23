package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 목소리 만들기 = clipfly 목소리 화면(2026-12-11 홍TV님 "clipfly 를 참조해서 동일하게 소스 동기화 해줘").
 * js/voice-core.js · js/voice-page.js · css/voice.css · js/theme.js 는 clipfly src/main/webapp 의 같은 이름 파일과 글자 하나까지 같고, &lt;main&gt; 도 같음(쓰는 법 끝 단락의 서버 이름만 routefly).
 * 고칠 때는 clipfly 에서 고치고 여기로 베낌. clipfly 저장소가 옆에(../clipfly · C:\\GH\\workspace\\clipfly) 있을 때만 견줌 - 없으면 routefly 쪽만 봄.
 */
public class VoiceClipflySyncTest {

    private static String read(Path p) throws Exception {
        return new String(Files.readAllBytes(p), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    @Test
    public void 화면이_두_가지를_씀() throws Exception {
        Path cf = null;
        for (String c : new String[] {"../clipfly", "C:\\GH\\workspace\\clipfly"}) {
            if (Files.exists(Paths.get(c, "src/main/webapp/js/voice-page.js"))) { cf = Paths.get(c); break; }
        }
        String[] same = {"js/voice-core.js", "js/voice-page.js", "css/voice.css", "js/theme.js"};
        if (cf != null) {
            for (String f : same) assertEquals(f + " 는 clipfly 와 같아야 함", read(cf.resolve("src/main/webapp/" + f)), read(Paths.get("src/main/webapp/" + f)));
            String h = read(cf.resolve("src/main/webapp/check/voice/index.html"));
            String main = h.substring(h.indexOf("<main class=\"vc\">"), h.indexOf("</main>") + 7)
                    .replace("clipfly 서버를 거쳐 고른 목소리의 서비스(Microsoft Azure 음성 · Google Cloud Text-to-Speech)로 목소리를 만듭니다(로그인한 회원 · 한 달 한도 안에서 - 열쇠는 서버에만)", "routefly 서버를 거쳐 고른 목소리의 서비스(Microsoft Azure 음성 · Google Cloud Text-to-Speech)로 목소리를 만듭니다(운영자만 · 한 달 상한 안에서 - 열쇠는 서버에만)");   // 서버 이름 · 누가 쓰는지만 routefly(2026-12-23 clipfly 6a6376f - Google 도 함께 적힘)
            assertTrue("<main> 이 clipfly 와 같음", VoiceServlet.page().contains(main));
        }
        // routefly 몫은 서버 연결 하나 - voice-page.js 가 window.VoiceApi(설치 프로그램과 같은 길)로 부름
        String rf = read(Paths.get("src/main/webapp/js/voice-rf.js")), page = read(Paths.get("src/main/webapp/js/voice-page.js"));
        assertTrue(rf.contains("window.VoiceApi = {") && rf.contains("fetch('voice?list=1'") && rf.contains("fetch('voice', { method: 'POST'"));
        assertTrue(page.contains("window.VoiceApi ? window.VoiceApi.tts(x, voice, rate)") && page.contains("window.VoiceApi ? window.VoiceApi.voices()"));
    }
}
