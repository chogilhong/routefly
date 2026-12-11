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
        String page = VoiceServlet.page();
        assertTrue(page.contains("id=\"vcFav\" class=\"vc-fav\"") && page.contains("id=\"vcTryFav\" class=\"vc-fav\""));
        assertTrue(page.contains("<details class=\"vc-en\" id=\"vcDictBox\">") && page.contains("<textarea id=\"vcDict\""));
        assertTrue(page.contains(".vc .vc-fav.on{color:#ffd43b"));
        String js = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/voice.js")), StandardCharsets.UTF_8);
        assertTrue("읽는 말에 사전", js.contains("var s = dictOn(String(x)).replace("));
        assertTrue("사전 칸을 남기고 읽음", js.contains("['vcName', 'vcRate', 'vcGap', 'vcText', 'vcDict'].forEach") && js.contains("setDict(parseDict($('vcDict').value));"));
        assertTrue("목록은 묶음으로", js.contains("var parts = voiceGroups(voiceList, favs())") && js.contains("box.label = g[0]"));
        assertTrue("찜 단추", js.contains("$('vcFav').onclick = function () { favFlip('vcVoice'); };"));
    }
}
