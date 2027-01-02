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
        // 2026-12-12 홍TV님 "긴 영상 모두 비공개로 돌렸어. 루트플라이 긴 영상 보기 전부 빼줘" → 같은 날 "만들어서 유튜브에 업데이트 시키고 루트플라이 산 이야기도 다시 열어"
        // 다시 만든 판(3D 한 번 · Adam HD)을 새 영상으로 올린 편부터 long 을 다시 넣음 - 「우리나라 산」 10편 밖 산에는 단추 없음
        java.util.Set<String> series = new java.util.HashSet<>(java.util.Arrays.asList("북한산", "도봉산", "수락산", "불암산", "관악산", "청계산", "인왕산", "한라산", "지리산", "설악산", "월출산", "무등산", "속리산",
                "덕유산", "내장산", "월악산", "소백산", "치악산", "가야산", "변산", "남산",
                "선운산", "마이산", "조계산", "백암산", "대둔산", "내연산", "금정산", "팔공산", "깃대봉",
                "성인봉", "미륵산", "금오산", "청량산", "모악산", "운문산", "희양산", "점봉산", "주흘산", "덕숭산", "두륜산", "덕항산", "팔영산", "비슬산", "황매산", "신불산", "축령산", "삼악산", "소요산", "운악산", "천관산", "계룡산", "오대산", "칠갑산", "금산", "강천산", "두타산", "명성산", "주왕산", "오봉산",
                "용문산", "가리왕산", "적상산", "공작산", "대암산", "재약산", "태백산", "화왕산", "감악산", "백운산(정선)", "남한산", "토함산", "북악산", "민둥산", "천생산", "보문산", "광교산", "계족산", "고려산", "운길산", "감악산(경남)", "상당산", "황령산", "앞산", "장산", "천마산", "구룡산", "주금산", "오봉산(경남)", "좌구산", "식장산", "대봉산", "용마산", "삼성산", "계양산"));   // 52 · 78 · 80 · 86 · 87 · 89 · 92 · 93 · 94 · 95편 2027-01-02 공개(PC-418)   // 88편 장산 2026-12-31 공개(PC-337)   // 90편 앞산 2026-12-26 공개(PC-317)   // 82편 황령산 2026-12-26 공개(PC-310)   // 91편 상당산 2026-12-26 공개(PC-298)   // 62 ~ 85편(78 · 80 · 82 보류) 2026-12-22 공개(PC-220) - 81편 모두   // 31 ~ 61편(52 보류) 2026-12-22 공개(PC-219)   // 22 ~ 30편 2026-12-21 공개(PC-218)   // 14 ~ 21편은 비공개로 올렸다가 2026-12-21 홍TV님 "전부 공개로 올리고 링크 걸어"   // 11 ~ 13편(월출산 · 무등산 · 속리산)은 2026-12-14 비공개로 돌려 뺌 → 다시 만든 판을 올린 편부터 다시(11편 월출산 3판 By57Duk06jw, 2026-12-16 18:00 공개 - PC-136 · 12편 무등산 3판 v4j2A2zpKTs, 2026-12-17 18:00 공개 - PC-150 · 13편 속리산 3판 DDSaJMomT-g, 2026-12-18 18:00 공개 - PC-182)
        for (String m : videos.keySet()) {
            String html = MountainServlet.storyBlock(videos.getAsJsonArray(m));
            if (html != null && !series.contains(m)) assertFalse(m + " 에 긴 영상 단추", html.contains("watch long"));
        }
        String bh1 = MountainServlet.storyBlock(videos.getAsJsonArray("북한산"));
        assertTrue(bh1, bh1.contains("<a class=\"watch long\" href=\"https://www.youtube.com/watch?v=ONp_aT7J_Dc\""));
        assertTrue(bh1, bh1.contains(">▶ 긴 영상으로 보기 (9분 20초)</a>"));
        assertFalse("옛 1편(1판 · 다시 만들기 첫 판)은 다시 안 붙음", bh1.contains("fnjXrPvyKAg") || bh1.contains("jXh9Gv-f2Cw"));
        String db1 = MountainServlet.storyBlock(videos.getAsJsonArray("도봉산"));
        assertTrue(db1, db1.contains("https://www.youtube.com/watch?v=3Dd1Kq6NXHk\""));
        assertTrue(db1, db1.contains(">▶ 긴 영상으로 보기 (10분)</a>"));
        assertFalse("옛 도봉산 영상은 다시 안 붙음", db1.contains("d9qE7RRlVa8"));
        // 3 ~ 10편(전달 PC-72 · 73, 길이는 ffprobe) - 지리산은 처음 올린 Lr_DfzMjMs4 가 유튜브 처리 중단이라 다시 올린 zesd__1YVOw
        String[][] rest = {{"수락산", "kuRP3mMeXm0", "9분 34초"}, {"불암산", "BMmlFzbiK1M", "11분 1초"}, {"관악산", "xLoH8cAtgbw", "10분 36초"},
                {"청계산", "xrvY1mZ2f_E", "10분 27초"}, {"인왕산", "hwXUNRlUb74", "11분 16초"}, {"한라산", "j0RM7eSAK3I", "12분 11초"},
                {"지리산", "zesd__1YVOw", "14분 35초"}, {"설악산", "YAqfHhPT2bA", "13분 36초"}, {"월출산", "By57Duk06jw", "11분 1초"}, {"무등산", "v4j2A2zpKTs", "10분 23초"}, {"속리산", "DDSaJMomT-g", "13분 11초"},
                {"덕유산", "J5x0zHW9etA", "6분 48초"}, {"내장산", "Kv_MRKlkmGc", "7분 7초"}, {"월악산", "5ulRkxr1OWw", "8분 35초"}, {"소백산", "Kfo5W8H6IlM", "9분 5초"},
                {"치악산", "vae178jXzbE", "8분"}, {"가야산", "C900nrNzlIc", "9분 25초"}, {"변산", "Shc04Y97hvs", "10분 3초"}, {"남산", "ow2OcFSsaS8", "10분 24초"},
                {"선운산", "aG5ijNDekKE", "11분 49초"}, {"마이산", "wJT17uCBo3k", "8분 41초"}, {"조계산", "ZcLiHuxmuW4", "10분 37초"}, {"백암산", "yW233pFpo6s", "10분 32초"}, {"대둔산", "tnNaJsJkA7Q", "8분 17초"}, {"내연산", "75Zu6e23udc", "9분 33초"}, {"금정산", "QmRxYDPnVvY", "9분 35초"}, {"팔공산", "PNTaguSkdIU", "13분 30초"}, {"깃대봉", "tIubLFCYrb0", "6분 18초"},
                {"성인봉", "HGkjVWiEnQE", "11분 9초"}, {"미륵산", "LG1yzpMI-DQ", "10분 18초"}, {"금오산", "azx0g1JLXlE", "10분 25초"}, {"청량산", "eE-VkZCEYdo", "10분 17초"}, {"모악산", "Q0jhx4Ny_4Y", "11분 27초"}, {"운문산", "aRikhiEP9d8", "9분 31초"}, {"희양산", "nwZinv-sRc0", "10분 25초"}, {"점봉산", "m3nLlGRSUnU", "8분 55초"}, {"주흘산", "HGN9J9QTfdg", "8분 16초"}, {"덕숭산", "u8_2L_elvJo", "9분 21초"}, {"두륜산", "FvxoTauioxw", "13분 32초"}, {"덕항산", "G-FVh1KQvJo", "6분 57초"}, {"팔영산", "8Mv9xNVFsHk", "10분 16초"}, {"비슬산", "mlN7nzXIZWU", "7분 56초"}, {"황매산", "oqxsbYkbWAg", "8분 5초"}, {"신불산", "lpxKcyJjuus", "6분 9초"}, {"축령산", "-VzqZ_GX7iw", "6분 9초"}, {"삼악산", "u8zDtvhWVfI", "6분 27초"}, {"소요산", "OPUyswgLfaE", "5분 9초"}, {"운악산", "KhWSRfrgDZo", "6분 27초"}, {"천관산", "7d2IKk0gY0s", "5분 58초"}, {"계룡산", "_nS2JwozNy4", "10분 12초"}, {"오대산", "66QQv1oB9sg", "10분 18초"}, {"칠갑산", "6W4wIHnFa00", "5분 53초"}, {"금산", "uRiWzTjZccY", "6분 42초"}, {"강천산", "m4h5Q_fLSOo", "6분 39초"}, {"두타산", "e0Z4fT1Vz0c", "7분 33초"}, {"명성산", "wx9C61lqokk", "4분 44초"}, {"주왕산", "M2-dua7g-ag", "7분 27초"}, {"오봉산", "foz9mVl0cqc", "6분 34초"},
                {"용문산", "CJaiwB6t0Po", "6분 23초"}, {"가리왕산", "BQN5i4qadmc", "4분 40초"}, {"적상산", "HJUujkfxZqw", "6분 32초"}, {"공작산", "OEbfTCGdMM8", "7분 49초"}, {"대암산", "A0YQuDXndr0", "7분 6초"}, {"재약산", "tL4c3kC6Yfc", "6분 27초"}, {"태백산", "RqveAua97cA", "4분 51초"}, {"화왕산", "8pJcPtxSAHk", "8분 21초"}, {"감악산", "ou_OlNRWwHc", "7분 5초"}, {"백운산(정선)", "X59uln7ARPk", "6분 12초"}, {"남한산", "gad88ddETiQ", "9분 26초"}, {"토함산", "LavXU26y7uo", "11분 51초"}, {"북악산", "UU-IurYr-3Y", "7분 55초"}, {"민둥산", "GZ81_K3OD2Q", "6분 15초"}, {"천생산", "BgM4DZ_myWg", "5분 15초"}, {"보문산", "jetuOxOR0Ps", "4분 39초"}, {"광교산", "ZGbIQr0Dv1E", "7분 36초"}, {"계족산", "64Yw3pS4xPw", "5분 57초"}, {"고려산", "vgcWBRCWbyw", "4분 56초"}, {"운길산", "uNkN3fxNC0c", "5분 41초"}, {"감악산(경남)", "zBsJxXACFi4", "6분 15초"}, {"상당산", "Uf_R2oFQO84", "6분 41초"}, {"황령산", "rp9qsN7GeY8", "4분 58초"}, {"앞산", "OrNlAJRanro", "4분 21초"}, {"장산", "ghSwatwpHZ4", "4분 8초"}};
        assertTrue("91편 상당산 블로그(PC-301)", MountainServlet.storyBlock(videos.getAsJsonArray("상당산")).contains("<a href=\"https://hong-tv.blogspot.com/2026/12/mountain-91-sangdangsan.html\" target=\"_blank\" rel=\"noopener\">📝 글로 읽기 - 블로그</a>"));
        assertTrue("88편 장산 블로그(PC-338)", MountainServlet.storyBlock(videos.getAsJsonArray("장산")).contains("<a href=\"https://hong-tv.blogspot.com/2026/12/mountain-88-jangsan.html\" target=\"_blank\" rel=\"noopener\">📝 글로 읽기 - 블로그</a>"));
        assertTrue("82편 황령산 블로그(PC-313)", MountainServlet.storyBlock(videos.getAsJsonArray("황령산")).contains("<a href=\"https://hong-tv.blogspot.com/2026/12/mountain-82-hwangnyeongsan.html\" target=\"_blank\" rel=\"noopener\">📝 글로 읽기 - 블로그</a>"));
        assertTrue("90편 앞산 블로그(PC-320)", MountainServlet.storyBlock(videos.getAsJsonArray("앞산")).contains("<a href=\"https://hong-tv.blogspot.com/2026/12/mountain-90-apsan.html\" target=\"_blank\" rel=\"noopener\">📝 글로 읽기 - 블로그</a>"));
        for (String[] r : rest) {
            String h = MountainServlet.storyBlock(videos.getAsJsonArray(r[0]));
            assertTrue(r[0] + " " + h, h.contains("<a class=\"watch long\" href=\"https://www.youtube.com/watch?v=" + r[1] + "\""));
            assertTrue(r[0] + " " + h, h.contains(">▶ 긴 영상으로 보기 (" + r[2] + ")</a>"));
        }
        // 2026-12-14 홍TV님 "산 페이지에 쇼츠가 하나만 있으면 되지" - 새 쇼츠(두 번째)는 한국어 · 영어 산 페이지 모두 안 보임(그 뒤 새 쇼츠는 비공개로 돌려 shorts.json 에서도 뺌)
        JsonObject wol = new JsonObject();
        wol.add("shorts", videos.getAsJsonArray("월출산"));
        String en = MountainServlet.shortsBlock(wol, true), ko = MountainServlet.shortsBlock(wol, false);
        assertTrue(en, en.contains("xgtZpayQtTs") && !en.contains("X3vLyX5IR18"));
        assertTrue(ko, ko.contains("xgtZpayQtTs") && !ko.contains("X3vLyX5IR18"));
        assertFalse("처리 중단된 지리산 첫 업로드는 안 씀", MountainServlet.storyBlock(videos.getAsJsonArray("지리산")).contains("Lr_DfzMjMs4"));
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
        assertEquals("블로그가 있는 85곳(1 ~ 13편 티스토리 - 무등산은 산 이야기 편 2749 + 14 ~ 47편 블로그스팟 34편(2026-12-22 PC 발행, 산 이야기 편 티스토리 9곳은 긴 영상 글로 바꿈) + 48 ~ 85편 34편(2026-12-24 · 25 PC 발행, 긴 영상이 없는 편 52 · 78 · 80 · 82 빼고) + 91편 상당산(2026-12-26 PC-301) + 82편 황령산(2026-12-26 PC-313) + 90편 앞산(2026-12-26 PC-320) + 88편 장산(2026-12-31 PC-338) + 52 · 78 · 80 · 86 · 87 · 89 · 92 · 93 · 94 · 95편 열 곳(2027-01-02 PC-418) - 쇼츠만 있는 곳은 없음)", 95, n);
        assertTrue(MountainServlet.storyBlock(videos.getAsJsonArray("감악산(경남)")).contains("<p class=\"blog\"><a href=\"https://hong-tv.blogspot.com/2026/12/"));
        assertTrue(MountainServlet.storyBlock(videos.getAsJsonArray("덕유산")).contains("<p class=\"blog\"><a href=\"https://hong-tv.blogspot.com/2026/12/mountain-14-deogyusan.html\""));
        assertTrue(MountainServlet.storyBlock(videos.getAsJsonArray("축령산")).contains("<p class=\"blog\"><a href=\"https://hong-tv.blogspot.com/2026/12/mountain-47-chukryeongsan.html\""));
        assertTrue(MountainServlet.storyBlock(videos.getAsJsonArray("속리산")).contains("<p class=\"blog\"><a href=\"https://hongtv.tistory.com/2823\""));
        // 2026-12-13 산 이야기 편 첫날(clipfly PC 세션 발행 - 전달 PC-62): 무등산 2749
        assertTrue(MountainServlet.storyBlock(videos.getAsJsonArray("무등산")).contains("<p class=\"blog\"><a href=\"https://hongtv.tistory.com/2749\""));
        assertTrue(MountainServlet.storyBlock(videos.getAsJsonArray("천마산")).contains("<p class=\"blog\"><a href=\"https://hong-tv.blogspot.com/2027/01/mountain-52-cheonmasan.html\""));   // 2027-01-02 PC-418
        JsonArray bad = JsonParser.parseString("[{\"id\":\"abcdefgh\",\"title\":\"t?\",\"sights\":[\"a\"],\"blog\":\"https://example.com/1\"}]").getAsJsonArray();
        assertFalse("우리 티스토리 주소가 아니면 안 넣음", MountainServlet.storyBlock(bad).contains("class=\"blog\""));
        String css = new String(Files.readAllBytes(Paths.get("src/main/webapp/css/mountain.css")), StandardCharsets.UTF_8);
        assertTrue("누르는 자리 44px", css.contains(".story .blog a { display:inline-flex; align-items:center; min-height:44px;"));
    }
}
