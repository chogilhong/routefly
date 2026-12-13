package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/** 목소리 만들기 - 만들다 실패해 멈추면 그 줄을 화면 가운데로(2026-12-05 홍TV님 "실패가 났을 때 그 부분으로 스크롤 해줘" - 291줄 대본 93번 줄 근처에서 멈춤). clipfly voice-page.js 도 같게. */
public class VoiceFailScrollTest {

    @Test
    public void 실패한_줄로_스크롤() throws Exception {
        String js = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/voice-page.js")), StandardCharsets.UTF_8).replace("\r\n", "\n");
        assertTrue("멈춘 뒤 그 줄로", js.contains("info('멈춤: ' + e.message); showLine(x); });"));
        assertTrue("읽는 말로 줄 번호를 찾아 가운데로", js.contains("i = lines($('vcText').value).map(function (x) { return spoken(V.voiced(x, cast, '', 0).text); }).indexOf(say), li = $('vcLines').children[i];")
                && js.contains("if (li) li.scrollIntoView({ block: 'center', behavior: 'smooth' });"));
    }
}
