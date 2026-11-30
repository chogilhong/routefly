package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 목소리 만들기 - clipfly /check/voice 에서 고친 두 가지를 routefly 에도(2026-11-30 홍TV님 "넣어"):
 * .rfvoice 에 견줘 듣기 목소리 저장 · 열기, 다른 글을 통째로 붙이면 이어 듣기를 처음으로(셈은 voice.test.js projFile · readProj · isNewText).
 */
public class VoiceClipflySyncTest {

    @Test
    public void 화면이_두_가지를_씀() throws Exception {
        String js = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/voice.js")), StandardCharsets.UTF_8).replace("\r\n", "\n");   // PC 윈도 체크아웃은 CRLF(core.autocrlf)
        assertTrue("💾 저장에 견줘 듣기 목소리", js.contains("try: $('vcTry').value"));
        assertTrue("열 때 견줘 듣기 목소리를 되돌림", js.contains("if (p.try) { save('vcTry', p.try);"));
        assertTrue("새 글이면 멈추고 이어 듣기 번호를 비움", js.contains("function newText() { stop(); $('vcFromNo').value = ''; }"));
        assertTrue("해설 칸에 다른 글을 붙이면 새 글", js.contains("if (id === 'vcText' && isNewText(was, $(id).value)) newText();"));
        assertTrue("📂 열기 · 저장한 산도 새 글", js.contains("function setText(name, text, msg) {\n    newText();"));
        // ✎ 해설로(2026-12-01 홍TV님 "넣어" - clipfly d445394): 아래 단추 줄 이어 듣기 옆 단추 → 위 해설 칸 가운데 · 바로 고치기
        String vs = new String(Files.readAllBytes(Paths.get("src/main/java/com/gh/routefly/web/VoiceServlet.java")), StandardCharsets.UTF_8);
        assertTrue("이어 듣기 번호 칸 바로 뒤 단추", vs.contains("placeholder=\\\"17\\\">번</span><button id=\\\"vcToText\\\""));
        assertTrue("해설 칸을 가운데로 · 커서", js.contains("ta.scrollIntoView({ block: 'center', behavior: 'smooth' });") && js.contains("ta.focus({ preventScroll: true });"));
    }
}
