package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 목소리 만들기(/check/voice) 현행화(2026-12-11 홍TV님 "'https://routefly.kr/routefly/check/voice' 를 현행화 시켜줘" - clipfly 목소리 화면과 같게):
 * HD 목소리 "선희 HD (ko-KR)" 이름 · 남자 · 여자 · 그 밖 묶음 · ☆ 찜 · 📖 읽기 사전. 순수 함수 셈은 voice.test.js(VoiceJsTest).
 */
public class VoiceFavDictTest {

    @Test
    public void 찜_묶음_읽기_사전_화면() throws Exception {
        // 2026-12-11 뒤이어 "clipfly 를 참조해서 동일하게 소스 동기화" - 같은 기능을 clipfly 파일 그대로(js/voice-core.js · voice-page.js · css/voice.css)
        String page = VoiceServlet.page();
        assertTrue(page.contains("id=\"vcFav\" class=\"vc-fav\"") && page.contains("id=\"vcTryFav\" class=\"vc-fav\""));
        assertTrue(page.contains("<details class=\"vc-en\" id=\"vcDictBox\">") && page.contains("<textarea id=\"vcDict\""));
        assertTrue(new String(Files.readAllBytes(Paths.get("src/main/webapp/css/voice.css")), StandardCharsets.UTF_8).contains(".vc .vc-fav.on{color:#ffd43b"));
        String core = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/voice-core.js")), StandardCharsets.UTF_8);
        assertTrue("읽는 말에 사전", core.contains("var s = dictOn(String(x)).replace("));
        String js = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/voice-page.js")), StandardCharsets.UTF_8);
        assertTrue("사전 칸을 남기고 읽음", js.contains("['vcName', 'vcRate', 'vcGap', 'vcText', 'vcEn', 'vcDict'].forEach") && js.contains("V.setDict(V.parseDict($('vcDict').value));"));
        assertTrue("목록은 묶음으로", js.contains("var parts = voiceGroups(voiceList, favs())") && js.contains("box.label = g[0]"));
        assertTrue("찜 단추", js.contains("$('vcFav').onclick = function () { favFlip('vcVoice'); };"));
    }
}
