package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 점검 15 · 16차 남은 화면 작업(2026-11-29 홍TV님 "2단계 해, 나머지 작업 다 해") - 3 · 5 · 6단계 화면(JS · 정적 HTML · CSS · 서비스워커).
 * 셈은 checkup16-screen.test.js(node), 여기는 그 스크립트를 부르고 소스 글을 봄.
 */
public class Checkup16ScreenTest {

    static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    /** 화면 조각은 node 로(없으면 건너뜀). */
    @Test
    public void screenPieces() throws Exception {
        ReviewRound5Test.node("src/test/js/checkup16-screen.test.js");
    }
}
