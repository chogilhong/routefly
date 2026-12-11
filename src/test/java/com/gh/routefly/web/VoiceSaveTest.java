package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 목소리 만들기 💾 저장 · 지금 작업 저절로 남기기(2026-11-27 · 12-01 홍TV님).
 * 2026-12-11 홍TV님 "clipfly 를 참조해서 동일하게 소스 동기화" - 화면은 clipfly js/voice-page.js 그대로(산마다 저장 목록 대신 지금 작업 하나를 저절로).
 */
public class VoiceSaveTest {
    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    @Test
    public void 저장하고_열면_소리까지() throws Exception {
        String vs = VoiceServlet.page(), js = read("src/main/webapp/js/voice-page.js");
        assertTrue("💾 저장 단추", vs.contains("<button id=\"vcSave\""));
        assertTrue("지금 글의 만든 소리만 저장", js.contains("projKeys(t, o.voice, o.rate).forEach(function (key) { var c = cache[key]; if (c && !c.err) { snd[key] = c.wav; k++; } });"));
        assertTrue("지금 작업은 저절로 남김(새로고침해도 그대로)", js.contains("function autoKeep() {") && js.contains("idbDo('readwrite', function (st) { return st.put(q.p, KEEP); })"));
        assertTrue("다시 열면 만들어 둔 소리를 되살림", js.contains("dropOld().then(function () { return getProj(KEEP); })") && js.contains("var k = putSnd(p);"));
        assertTrue("열면 빠르기를 맞추고 소리를 cache 에", js.contains("$('vcRate').value = p.rate;") && js.contains("cache[k] = { wav: w }; n++;"));
    }
}
