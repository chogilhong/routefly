package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/** 심심풀이 게임 첫 화면은 게임 목록만(2026-12-06 홍TV님 "심심풀이 게임 클릭하면 첫 화면이 나와야지" → "게임 목록만"). 화면은 웹 Claude 가 playwright 375 폭으로 봄. */
public class GamesHomeTest {

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/main/webapp/" + f)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    @Test
    public void 첫_화면은_목록만() throws Exception {
        String html = read("games.html"), js = read("js/games.js");
        assertTrue("처음 그릴 때부터 목록만(불러온 뒤 판이 사라지며 밀리지 않게)", html.contains("<main class=\"home\" id=\"gm\">") && html.contains("<details id=\"pick\" open>"));
        assertTrue("점수 줄 · 판 · 단추 · 도움말 · 게임 바꾸기 숨김", html.contains("main.home #bar, main.home #stage, main.home #pad, main.home #help, main.home #pick summary .chg { display:none !important; }"));
        assertTrue("?g= 없이 오면 블록 쌓기를 고르지 않음(판만 준비)", js.contains("if (first) pick(first); else pick(\"tetris\", true);"));
        assertTrue("고르면 첫 화면을 뗌", js.contains("if (quiet) {") && js.contains("$(\"gm\").classList.remove(\"home\");"));
        assertTrue("첫 화면에서는 목록을 접지 않음 · 키는 게임에 안 감", js.contains("if ($(\"gm\").classList.contains(\"home\")) e.preventDefault();") && js.contains("if (document.getElementById(\"gm\").classList.contains(\"home\")) return;"));
    }
}
