package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 산 페이지 "이 산 이야기" 칸의 긴 가로 영상 단추(2026-12-01 홍TV님 - 서울 근교 산 1편 북한산 fnjXrPvyKAg 8분 20초) - shorts.json 첫 영상의 long. */
public class MountainLongVideoTest {

    @Test
    public void 북한산_긴_영상_단추() throws Exception {
        JsonObject videos = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/shorts.json")), StandardCharsets.UTF_8))
                .getAsJsonObject().getAsJsonObject("videos");
        // 2026-12-12 홍TV님 "긴 영상 모두 비공개로 돌렸어. 루트플라이 긴 영상 보기 전부 빼줘" - 어느 산에도 긴 영상 단추 없음(쇼츠 단추는 그대로)
        for (String m : videos.keySet()) {
            String html = MountainServlet.storyBlock(videos.getAsJsonArray(m));
            if (html == null) continue;
            assertFalse(m + " 에 긴 영상 단추가 남음", html.contains("watch long"));
            assertFalse(m, html.contains("긴 영상으로 보기"));
        }
        String bh = MountainServlet.storyBlock(videos.getAsJsonArray("북한산"));
        assertTrue("쇼츠 단추는 그대로", bh.contains("https://www.youtube.com/shorts/rFFbcMN-rTA"));
        assertTrue("설악산 쇼츠 단추는 그대로", MountainServlet.storyBlock(videos.getAsJsonArray("설악산")).contains("https://www.youtube.com/shorts/g-W8NHMKzv4"));
        // long 을 다시 넣으면 단추가 나오는 길은 남아 있음
        JsonArray one = JsonParser.parseString("[{\"id\":\"abcdefgh\",\"title\":\"t?\",\"sights\":[\"a\"],\"long\":{\"id\":\"fnjXrPvyKAg\",\"title\":\"x\",\"sec\":500}}]").getAsJsonArray();
        assertTrue(MountainServlet.storyBlock(one).contains("<a class=\"watch long\" href=\"https://www.youtube.com/watch?v=fnjXrPvyKAg\""));
    }

    /** 블로그 글 링크(2026-12-12 홍TV님 "추천한 데로 작업하자") - 첫 영상의 blog 가 있는 산만, 두 단추 아래 한 줄 · 새 탭, 우리 티스토리 주소만. */
    @Test
    public void 블로그_글_링크() throws Exception {
        JsonObject videos = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/shorts.json")), StandardCharsets.UTF_8))
                .getAsJsonObject().getAsJsonObject("videos");
        String jr = MountainServlet.storyBlock(videos.getAsJsonArray("지리산"));
        assertTrue(jr, jr.contains("</a><p class=\"blog\"><a href=\"https://hongtv.tistory.com/2741\" target=\"_blank\" rel=\"noopener\">📝 글로 읽기 - 블로그</a></p><p class=\"src\">"));
        int n = 0;
        for (String m : videos.keySet()) if (MountainServlet.storyBlock(videos.getAsJsonArray(m)) != null && MountainServlet.storyBlock(videos.getAsJsonArray(m)).contains("class=\"blog\"")) n++;
        assertEquals("블로그가 있는 20곳만(긴 영상 10편 글 + 2026-12-13 산 이야기 편 10편)", 20, n);
        // 2026-12-13 산 이야기 편 첫날(clipfly PC 세션 발행 - 전달 PC-62): 무등산 2749
        assertTrue(MountainServlet.storyBlock(videos.getAsJsonArray("무등산")).contains("<p class=\"blog\"><a href=\"https://hongtv.tistory.com/2749\""));
        assertFalse("블로그 없는 산은 줄 없음", MountainServlet.storyBlock(videos.getAsJsonArray("계룡산")).contains("class=\"blog\""));
        JsonArray bad = JsonParser.parseString("[{\"id\":\"abcdefgh\",\"title\":\"t?\",\"sights\":[\"a\"],\"blog\":\"https://example.com/1\"}]").getAsJsonArray();
        assertFalse("우리 티스토리 주소가 아니면 안 넣음", MountainServlet.storyBlock(bad).contains("class=\"blog\""));
        String css = new String(Files.readAllBytes(Paths.get("src/main/webapp/css/mountain.css")), StandardCharsets.UTF_8);
        assertTrue("누르는 자리 44px", css.contains(".story .blog a { display:inline-flex; align-items:center; min-height:44px;"));
    }
}
