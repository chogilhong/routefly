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
        // 2편 도봉산: 2026-12-02 보류로 옛 영상(XrUcJwtDGU0) 단추를 뺐다가, 2026-12-10 5판(코스 두 길 · 산 이야기) d9qE7RRlVa8 11분 21초로 다시 붙임
        String db = MountainServlet.storyBlock(videos.getAsJsonArray("도봉산"));
        assertTrue(db, db.contains("<a class=\"watch long\" href=\"https://www.youtube.com/watch?v=d9qE7RRlVa8\""));
        assertTrue(db, db.contains(">▶ 긴 영상으로 보기 (11분 21초)</a>"));
        assertFalse("옛 보류 영상은 다시 붙지 않음", db.contains("XrUcJwtDGU0"));
        assertTrue("도봉산 쇼츠 단추는 그대로", db.contains("영상으로 보기"));
        // 3편 수락산 · 4편 불암산(2026-12-10 공개)
        String sr = MountainServlet.storyBlock(videos.getAsJsonArray("수락산"));
        assertTrue(sr, sr.contains("https://www.youtube.com/watch?v=FYbgO7CJwGM\""));
        assertTrue(sr, sr.contains(">▶ 긴 영상으로 보기 (12분 38초)</a>"));
        String ba = MountainServlet.storyBlock(videos.getAsJsonArray("불암산"));
        assertTrue(ba, ba.contains("https://www.youtube.com/watch?v=ro7LP_Wn2Bo\""));
        assertTrue(ba, ba.contains(">▶ 긴 영상으로 보기 (13분 30초)</a>"));
        // 5편 관악산(2026-12-10 공개)
        String gw = MountainServlet.storyBlock(videos.getAsJsonArray("관악산"));
        assertTrue(gw, gw.contains("https://www.youtube.com/watch?v=YzXjGjdJm1I\""));
        assertTrue(gw, gw.contains(">▶ 긴 영상으로 보기 (13분 36초)</a>"));
        // 6편 청계산(2026-12-11 공개)
        String cg = MountainServlet.storyBlock(videos.getAsJsonArray("청계산"));
        assertTrue(cg, cg.contains("https://www.youtube.com/watch?v=OqpDZpkTkV8\""));
        assertTrue(cg, cg.contains(">▶ 긴 영상으로 보기 (13분 17초)</a>"));
        assertTrue("청계산 쇼츠 단추는 그대로", cg.contains("https://www.youtube.com/shorts/KsStN6RccWE"));
        // 7편 인왕산(2026-12-11 공개)
        String iw = MountainServlet.storyBlock(videos.getAsJsonArray("인왕산"));
        assertTrue(iw, iw.contains("https://www.youtube.com/watch?v=i_-8ACD1a4w\""));
        assertTrue(iw, iw.contains(">▶ 긴 영상으로 보기 (13분 55초)</a>"));
        assertTrue("인왕산 쇼츠 단추는 그대로", iw.contains("https://www.youtube.com/shorts/QoX77eJczTw"));
        // 8편 한라산 · 9편 지리산(2026-12-12 공개)
        String hl = MountainServlet.storyBlock(videos.getAsJsonArray("한라산"));
        assertTrue(hl, hl.contains("https://www.youtube.com/watch?v=LPy4O9r8laI\""));
        assertTrue(hl, hl.contains(">▶ 긴 영상으로 보기 (12분 34초)</a>"));
        assertTrue("한라산 쇼츠 단추는 그대로", hl.contains("https://www.youtube.com/shorts/dUJzSG6S9qQ"));
        String jr = MountainServlet.storyBlock(videos.getAsJsonArray("지리산"));
        assertTrue(jr, jr.contains("https://www.youtube.com/watch?v=VMM-QXY9Tck\""));
        assertTrue(jr, jr.contains(">▶ 긴 영상으로 보기 (14분 57초)</a>"));
        assertTrue("지리산 쇼츠 단추는 그대로", jr.contains("https://www.youtube.com/shorts/s9D8pcz0RvY"));
        // 10편 설악산(2026-12-12 공개)
        String sr10 = MountainServlet.storyBlock(videos.getAsJsonArray("설악산"));
        assertTrue(sr10, sr10.contains("https://www.youtube.com/watch?v=bCAitmTErHc\""));
        assertTrue(sr10, sr10.contains(">▶ 긴 영상으로 보기 (13분 46초)</a>"));
        assertTrue("설악산 쇼츠 단추는 그대로", sr10.contains("https://www.youtube.com/shorts/g-W8NHMKzv4"));
        // long 이 없는 산은 단추 하나
        assertFalse(MountainServlet.storyBlock(videos.getAsJsonArray("계룡산")).contains("watch long"));
    }

    /** 블로그 글 링크(2026-12-12 홍TV님 "추천한 데로 작업하자") - long.blog 가 있는 산만, 두 단추 아래 한 줄 · 새 탭, 우리 티스토리 주소만. */
    @Test
    public void 블로그_글_링크() throws Exception {
        JsonObject videos = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/shorts.json")), StandardCharsets.UTF_8))
                .getAsJsonObject().getAsJsonObject("videos");
        String jr = MountainServlet.storyBlock(videos.getAsJsonArray("지리산"));
        assertTrue(jr, jr.contains("</a><p class=\"blog\"><a href=\"https://hongtv.tistory.com/2741\" target=\"_blank\" rel=\"noopener\">📝 글로 읽기 - 블로그</a></p><p class=\"src\">"));
        int n = 0;
        for (String m : videos.keySet()) if (MountainServlet.storyBlock(videos.getAsJsonArray(m)) != null && MountainServlet.storyBlock(videos.getAsJsonArray(m)).contains("class=\"blog\"")) n++;
        assertEquals("블로그가 있는 10곳만", 10, n);
        assertFalse("블로그 없는 산은 줄 없음", MountainServlet.storyBlock(videos.getAsJsonArray("계룡산")).contains("class=\"blog\""));
        JsonArray bad = JsonParser.parseString("[{\"id\":\"abcdefgh\",\"title\":\"t?\",\"sights\":[\"a\"],\"long\":{\"id\":\"abcdefgh\",\"blog\":\"https://example.com/1\"}}]").getAsJsonArray();
        assertFalse("우리 티스토리 주소가 아니면 안 넣음", MountainServlet.storyBlock(bad).contains("class=\"blog\""));
        String css = new String(Files.readAllBytes(Paths.get("src/main/webapp/css/mountain.css")), StandardCharsets.UTF_8);
        assertTrue("누르는 자리 44px", css.contains(".story .blog a { display:inline-flex; align-items:center; min-height:44px;"));
    }
}
