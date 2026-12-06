package com.gh.routefly.web;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonParser;

/** 코스 모음(/m/ · /en/m/)에서 🎣 tidefly(출조) 줄이 자전거 접는 칸 바로 아래(2026-11-15 홍TV님 "자전거 아래에 위치하게 해. tidefly(출조) 로 하고"). */
public class TideflyEntryTest {

    private static final JsonArray GROUPS = JsonParser.parseString(
            "[{\"kind\":\"walk\",\"title\":\"국가숲길\",\"icon\":\"🌲\",\"series\":[{\"name\":\"지리산둘레길\",\"match\":\"지리산둘레길\"}]},"
            + "{\"kind\":\"bike\",\"title\":\"국토종주 자전거길\",\"icon\":\"🚴\",\"series\":[{\"name\":\"아라자전거길\",\"prefix\":\"osmb-1-\"}]}]").getAsJsonArray();

    @Test
    public void 한국어_코스_모음_자전거_아래() {
        // 2026-12-06 홍TV님 "작업해"(코스 찾기 화면 정리) - 자전거 아래 출조 · 드론 줄은 뺌. 입구는 공통 메뉴 더보기(바다 · 하늘)와 맨 아래 "더 보기" 글 링크(검색 로봇용)
        String h = MountainServlet.indexPage(new JsonArray(), GROUPS, "https://r.kr/routefly", false, "", "", new com.google.gson.JsonArray());
        assertFalse("출조 줄 없음", h.contains("class=\"kindLink\""));
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("<a href=\"([^\"]+tidefly[^\"]*)\">🎣 출조\\(tidefly\\)</a> · <a href=\"([^\"]+)\">🛸 드론\\(dronefly\\)</a>").matcher(h);
        assertTrue("맨 아래 더 보기 줄", m.find());
        assertEquals("https://r.kr/routefly/tidefly.html?lang=ko", java.net.URI.create("https://r.kr/routefly/m/").resolve(m.group(1)).toString());
        assertEquals("https://r.kr/routefly/dronefly.html?lang=ko", java.net.URI.create("https://r.kr/routefly/m/").resolve(m.group(2)).toString());
    }

    @Test
    public void 영어_코스_모음도() {
        String h = MountainEn.indexPage(new JsonArray(), GROUPS, "https://r.kr/routefly", "");
        assertFalse("출조 줄 없음", h.contains("class=\"kindLink\""));
        // /routefly/en/m/ 에서 풀면 /routefly/tidefly.html(2026-11-15 PC: ../ 하나라 /routefly/en/tidefly.html 404)
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("<a href=\"([^\"]+tidefly[^\"]*)\">🎣 Fishing tides \\(tidefly\\)</a>").matcher(h);
        assertTrue("맨 아래 More 줄", m.find());
        assertEquals("https://r.kr/routefly/tidefly.html?lang=en", java.net.URI.create("https://r.kr/routefly/en/m/").resolve(m.group(1)).toString());
    }

    /** routefly 화면 모양 그대로(2026-11-15 홍TV님 "루트플라이 대로 해야지" - 탭에 routefly 아이콘이 없었음): 제목 · 아이콘 · 앱 정보 · 코스 모음으로. */
    @Test
    public void 타이드플라이_머리는_routefly_모양() throws Exception {
        String h = java.nio.file.Files.readString(java.nio.file.Path.of("src/main/webapp/tidefly.html"), java.nio.charset.StandardCharsets.UTF_8);
        assertTrue("탭 제목은 코스 모음 \"루트플라이 … - routefly\" 모양(2026-11-17)", h.contains("<title>타이드플라이 바다낚시 물때 · 바람 · 파고 - tidefly</title>"));
        assertTrue("탭 아이콘은 머리와 같은 🎣(2026-11-17 홍TV님)", h.contains("<link rel=\"icon\" type=\"image/png\" sizes=\"32x32\" href=\"img/tidefly-32.png\"><link rel=\"icon\" type=\"image/png\" sizes=\"192x192\" href=\"img/tidefly-192.png\">") && !h.contains("favicon.svg"));
        for (String f : new String[] {"tidefly-32.png", "tidefly-192.png", "tidefly-180.png"}) assertTrue(f, java.nio.file.Files.size(java.nio.file.Path.of("src/main/webapp/img", f)) > 1000);
        assertTrue(h.contains("<link rel=\"manifest\" href=\"manifest.json\">") && h.contains("<link rel=\"apple-touch-icon\" href=\"img/tidefly-180.png\">"));
        assertTrue("로고 줄 오른쪽 하늘색 점선 단추(따라가기 › 모양, 2026-11-17)", h.contains("<a id=\"back\" class=\"back\" href=\"m/\" data-en=\"⛰️ Trails ›\">⛰️ 코스 모음 ›</a>"));
    }
}
