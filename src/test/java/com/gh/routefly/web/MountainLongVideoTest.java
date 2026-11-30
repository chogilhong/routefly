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
        JsonArray bh = videos.getAsJsonArray("북한산");
        String html = MountainServlet.storyBlock(bh);
        assertTrue(html, html.contains("<a class=\"watch long\" href=\"https://www.youtube.com/watch?v=fnjXrPvyKAg\""));
        assertTrue(html, html.contains(">▶ 긴 영상으로 보기 (8분 20초)</a>"));
        assertTrue("쇼츠 단추는 그대로", html.contains("https://www.youtube.com/shorts/rFFbcMN-rTA"));
        // 2편 도봉산(2026-12-01 XrUcJwtDGU0, 8분 22초)
        String db = MountainServlet.storyBlock(videos.getAsJsonArray("도봉산"));
        assertTrue(db, db.contains("watch?v=XrUcJwtDGU0") && db.contains(">▶ 긴 영상으로 보기 (8분 22초)</a>"));
        // long 이 없는 산은 단추 하나
        assertFalse(MountainServlet.storyBlock(videos.getAsJsonArray("관악산")).contains("watch long"));
    }
}
