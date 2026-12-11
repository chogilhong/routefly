package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 목소리 만들기 - 글을 고친 뒤 이어 듣기는 멈춘 줄의 처음부터(2026-11-26 홍TV님). 셈은 voice.test.js resumeFrom.
 * 2026-12-11 홍TV님 "clipfly 를 참조해서 동일하게 소스 동기화" - 화면은 clipfly js/voice-page.js 그대로.
 */
public class VoiceResumeEditTest {
    @Test
    public void 고친_뒤_멈춘_줄부터() throws Exception {
        String js = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/voice-page.js")), StandardCharsets.UTF_8).replace("\r\n", "\n");
        assertTrue("멈춘 전체 듣기가 있으면 새 줄 시각으로 이어 들음", js.contains("if (audio && audio.paused && audioTimes) {") && js.contains("var from = resumeFrom(audioTimes, audio.currentTime, j.times);"));
        assertTrue("줄 시각을 기억", js.contains("audioSig = sig; audioTimes = times;"));
    }
}
