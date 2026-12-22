package com.gh.routefly.web;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonArray;

/**
 * 2026-12-22 홍TV님 "pc 로 열면 오른쪽 화면에 자동으로 틀어주던가" - 코스 모음(/m/) PC 넓은 화면의 빈 오른쪽 자리에 routefly 광고 영상(쇼츠 1분)을
 * 소리 없이 저절로(youtube-nocookie), 애드센스 설정이 없을 때만. 영어 코스 모음 · 산 페이지 오른쪽은 그대로 빈 자리.
 */
public class AdVideoRailTest {

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/main/webapp/" + f)), StandardCharsets.UTF_8);
    }

    @Test
    public void 코스_모음_오른쪽_자리에_소개_영상() throws Exception {
        String ko = MountainServlet.indexPage(new JsonArray(), new JsonArray(), "https://r.kr", false, "", "", new JsonArray());
        assertTrue(ko.contains("<div class=\"adSpot adRail right\" data-where=\"side\" data-vid=\"m8H_qN4twAg\"></div>"));
        assertEquals("사용자 매뉴얼 위 줄과 같은 영상", "m8H_qN4twAg", MountainServlet.AD_VIDEO);
        // 2026-12-22 홍TV님 "en 에도 넣어야지" - 영어 코스 모음도 오른쪽 자리 · 검색 칸 위 광고 영상 줄(영어 자막)
        String en = MountainEn.indexPage(new JsonArray(), new JsonArray(), "https://r.kr", "");
        assertTrue(en.contains("<div class=\"adSpot adRail right\" data-where=\"side\" data-vid=\"m8H_qN4twAg\"></div>"));
        int lead = en.indexOf("<p class=\"lead\">"), nav = en.indexOf("<nav class=\"vids\" id=\"vids\" aria-label=\"Intro video\"><a class=\"adVid\" href=\"https://youtu.be/m8H_qN4twAg\""), form = en.indexOf("<form");
        assertTrue("설명 아래 · 찾기 칸 위", lead >= 0 && nav > lead && form > nav);
        assertTrue(en.contains("<b>▶ routefly video</b><small>1 min · what it does · English subtitles</small>"));
        assertTrue("영어 화면 영상은 영어 자막을 켜서", read("js/ads.js").contains("(en ? \"&cc_load_policy=1&cc_lang_pref=en\" : \"\")"));
        assertTrue("줄 하나뿐이면 밑줄 없음", read("css/mountain.css").contains("\n.adVid:last-child { border-bottom-color:transparent; }"));
        assertTrue("다른 화면 양옆은 그대로", Ads.rails().contains("<div class=\"adSpot adRail right\" data-where=\"side\"></div>"));
        assertFalse("id 꼴이 아니면 넣지 않음", Ads.rails("..", "x\" onload=\"").contains("data-vid"));

        String js = read("js/ads.js");
        assertTrue("소리 없이 되풀이 · 개인정보 보호 강화 모드", js.contains("\"https://www.youtube-nocookie.com/embed/\" + id + \"?autoplay=\" + (still ? 0 : 1) + \"&mute=1&loop=1&playlist=\" + id"));
        assertTrue("움직임 줄이기면 저절로 틀지 않음", js.contains("matchMedia(\"(prefers-reduced-motion: reduce)\")"));
        assertTrue("애드센스가 없을 때 비우던 오른쪽 자리에만", js.contains("spots.filter(right).forEach(videoRail);"));
        assertTrue("개인정보처리방침 10번", read("privacy.html").contains("youtube-nocookie.com") && read("privacy-en.html").contains("youtube-nocookie.com"));
    }
}
