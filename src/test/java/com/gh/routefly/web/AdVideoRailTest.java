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
 * 2026-12-22 홍TV님 "pc 로 열면 오른쪽 화면에 자동으로 틀어주던가" → "en 에도 넣어야지" → "이런 곳에도 넣어야지"(산 페이지) →
 * "왼쪽에 쿠팡 광고 잇는 곳에는 오른쪽에는 모두 넣어": PC 넓은 화면 양옆 광고 자리 중 오른쪽(애드센스가 없어 비워 두던 곳)에
 * routefly 광고 영상(쇼츠 1분)을 소리 없이 저절로(youtube-nocookie) - 자리는 Ads.rails 그대로, 영상은 js/ads.js 가 모든 화면에 한 벌로.
 */
public class AdVideoRailTest {

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/main/webapp/" + f)), StandardCharsets.UTF_8);
    }

    @Test
    public void 쿠팡_왼쪽_화면의_오른쪽_자리에_소개_영상() throws Exception {
        String js = read("js/ads.js");
        assertTrue("서버 줄과 같은 영상", js.contains("var VIDEO = \"" + MountainServlet.AD_VIDEO + "\";"));
        assertEquals("m8H_qN4twAg", MountainServlet.AD_VIDEO);
        assertTrue("소리 없이 되풀이 · 개인정보 보호 강화 모드", js.contains("\"https://www.youtube-nocookie.com/embed/\" + id + \"?autoplay=\" + (still ? 0 : 1) + \"&mute=1&loop=1&playlist=\" + id"));
        assertTrue("움직임 줄이기면 저절로 틀지 않음", js.contains("matchMedia(\"(prefers-reduced-motion: reduce)\")"));
        assertTrue("영어 화면은 영어 자막", js.contains("(en ? \"&cc_load_policy=1&cc_lang_pref=en\" : \"\")"));
        // 쿠팡을 넣는 곳(애드센스 설정이 없을 때 side 자리 모두)에서 오른쪽만 영상 - 왼쪽은 쿠팡 그대로
        int cr = js.indexOf("function coupangRails(spots) {"), end = js.indexOf("fetch(root + \"api/partners\")", cr);
        String head = js.substring(cr, end);
        assertTrue(head.contains("var rights = spots.filter(right);") && head.contains("spots = spots.filter(function (s) { return !right(s); });"));
        // 왼쪽 쿠팡 카드가 나올 때만 오른쪽 영상(점검 18차 W3) - 상품이 없으면 영상도 없음
        int empty = js.indexOf("if (!list.length) { drop(spots); return; }", cr), vid = js.indexOf("rights.forEach(videoRail);", cr);
        assertTrue("상품을 본 뒤에 영상", empty > 0 && vid > empty);
        assertTrue("애드센스 설정이 없을 때만 coupangRails", js.contains("if (where === \"side\") { coupangRails(byWhere[where]); return; }"));
        assertFalse("화면마다 따로 표시하지 않음(한 벌)", js.contains("data-vid"));

        // 자리는 코스 모음 · 산 페이지 · 정적 화면 모두 같은 빈 자리 한 쌍
        String pair = "<div class=\"adSpot adRail left\" data-where=\"side\"></div><div class=\"adSpot adRail right\" data-where=\"side\"></div>";
        assertTrue(MountainServlet.indexPage(new JsonArray(), new JsonArray(), "https://r.kr", false, "", "", new JsonArray()).contains(pair));
        String en = MountainEn.indexPage(new JsonArray(), new JsonArray(), "https://r.kr", "");
        assertTrue(en.contains(pair));
        com.google.gson.JsonObject peak = com.google.gson.JsonParser.parseString("{\"id\":\"지리산\",\"name\":\"지리산\",\"lat\":35.337,\"lon\":127.731}").getAsJsonObject();
        assertTrue(MountainServlet.page(peak, java.util.List.of(), java.util.List.of(), null, "https://r.kr", 12).contains(pair));
        assertTrue(MountainEn.page(peak, java.util.List.of(), java.util.List.of(), null, "https://r.kr").contains(pair));
        for (String f : new String[] {"tidefly.html", "dronefly.html", "series.html", "games.html", "party.html", "hike.html"})
            assertTrue(f, read(f).contains("adRail right"));

        // 영어 코스 모음 - 검색 칸 위 ▶ routefly video 한 줄(2026-12-22 홍TV님 "en 에도 넣어야지")
        int lead = en.indexOf("<p class=\"lead\">"), nav = en.indexOf("<nav class=\"vids\" id=\"vids\" aria-label=\"Intro video\"><a class=\"adVid\" href=\"https://youtu.be/m8H_qN4twAg\""), form = en.indexOf("<form");
        assertTrue("설명 아래 · 찾기 칸 위", lead >= 0 && nav > lead && form > nav);
        assertTrue(en.contains("<b>▶ routefly video</b><small>1 min · what it does · English subtitles</small>"));
        assertTrue("줄 하나뿐이면 밑줄 없음", read("css/mountain.css").contains("\n.adVid:last-child { border-bottom-color:transparent; }"));
        assertTrue("개인정보처리방침 10번", read("privacy.html").contains("양옆 광고 자리 중 오른쪽") && read("privacy.html").contains("youtube-nocookie.com")
                && read("privacy-en.html").contains("youtube-nocookie.com"));
    }
}
