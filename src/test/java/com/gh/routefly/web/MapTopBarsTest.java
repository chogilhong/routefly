package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 지도 화면 위 줄도 ☀ · 가 · EN(2026-12-06 홍TV님 "지도 내부는 그대로 두고 나머지는 달, 별 등이 되어야 해. 전부 수정해 줘").
 * 기록 보기 · 공개 기록의 "‹ 코스 모음" 은 뺌(아래 탭), 기록 보기 옆 칸 · 위 줄은 밝은 / 다크 모드를 따름(지도 위 칸 · 사진 크게 보기만 어두운 색 그대로).
 * 화면은 웹 Claude 가 playwright 375 · 1280, 두 모드로 봄(위 줄이 넘치지 않음).
 */
public class MapTopBarsTest {

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/main/webapp/" + f)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    @Test
    public void 위_줄_단추() throws Exception {
        String bar = "<span class=\"rfBtns\" data-rfbar=\"theme text\" data-rfbar-lang=\"query\"></span>";
        assertTrue("기록 보기", read("trip.html").contains(bar));
        assertTrue("공개 기록", read("record.html").contains(bar));
        assertTrue("GPX 편집 - 영어 화면이 없어 EN 없이", read("studio.html").contains("<h1>📐 GPX 편집</h1><span class=\"rfBtns\" data-rfbar=\"theme text\"></span>"));
        for (String f : new String[] {"park", "route"}) {
            assertTrue(f + " EN", read(f + ".html").contains("<span class=\"rfBtns\" data-rfbar=\"\" data-rfbar-lang=\"query\"></span>"));
            assertTrue(f + " ☀ · 가 는 EN 앞에", read("js/" + f + ".js").contains("top.insertBefore(RF.themeButton(), lang)") && read("js/" + f + ".js").contains("top.insertBefore(RF.textButton(), lang)"));
        }
        String css = read("css/nav.css");
        assertTrue("단추 모양은 .rfBar 와 같게", css.contains(".rfBtns button, .rfBtns .rfBarLang { flex:0 0 auto; box-sizing:border-box; position:static; min-width:44px; width:auto; height:44px;"));
        assertTrue("GPX 편집 폰 폭은 ❓ · ▶ 아이콘만", read("studio.html").contains("#top #helpBtn, #top #helpVid { font-size:0;"));
    }

    @Test
    public void 코스_모음_링크는_뺌() throws Exception {
        for (String f : new String[] {"trip.html", "record.html"})
            assertFalse(f, read(f).contains("‹ 코스 모음"));
        assertFalse("기록 보기 js 가 없는 #back 을 건드리지 않음", read("js/trip.js").contains("$(\"back\")"));
    }

    @Test
    public void 기록_보기_옆_칸도_모드를_따름() throws Exception {
        String t = read("trip.html");
        assertTrue("어두운 색은 지도 위 칸 · 사진 크게 보기만", t.contains("<style>:root[data-theme=\"light\"] #mapWrap, :root[data-theme=\"light\"] #big { --bg:#11161d;"));
        assertFalse("전에는 밝은 모드에서도 화면 전체를 어두운 색으로", t.contains("<style>:root[data-theme=\"light\"] { --bg:#11161d;"));
        assertTrue("옆 칸 색은 이름으로(다크 기본 · 밝은)", t.contains("#side { flex:0 0 390px; background:var(--sbg); color:var(--stx);") && t.contains(":root[data-theme=\"light\"] { --sbg:#eef2f6;"));
        assertTrue("위 줄 밝은 모드", t.contains(":root[data-theme=\"light\"] #top { background:var(--panel);"));
    }
}
