package com.gh.routefly.web;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 애드센스 세 번째 "가치가 별로 없는 콘텐츠"(2026-12-22) 뒤 홍TV님 "1,2 둘 다 진행하자":
 * 1) 자동 생성 페이지(코스 /c/ 1만 1천여 · 출조 포인트 /tide/ 385)는 검색에서 뺌(noindex · 사이트맵 · 광고 없음),
 * 2) 산 페이지에 「우리나라 산」 긴 영상 해설을 글로(data/long-text.json - tools/long-text/make.py).
 */
public class AdsenseValueTest {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8);
    }

    @Test
    public void 자동_생성_페이지는_검색에서_뺌() throws Exception {
        assertFalse("코스 페이지 검색에 안 냄", CoursePageServlet.SEARCH);
        assertFalse("출조 포인트 검색에 안 냄", TidePointServlet.SEARCH);
        String cp = read("src/main/java/com/gh/routefly/web/CoursePageServlet.java");
        assertTrue("코스 페이지 noindex · 광고는 index 일 때만", cp.contains("boolean index = SEARCH && indexable(") && cp.contains("if (index) b.append(Ads.box(\"c\"))"));
        String sm = read("src/main/java/com/gh/routefly/web/SitemapServlet.java");
        assertTrue("사이트맵에 코스 · 출조 포인트 안 넣음", sm.contains("CoursePageServlet.SEARCH ? courses(peaks) : List.of()") && sm.contains("TidePointServlet.SEARCH ? tideUrls("));
        JsonArray pts = JsonParser.parseString(read("src/main/webapp/data/tidefly-points.json")).getAsJsonArray();
        JsonObject regs = JsonParser.parseString(read("src/main/webapp/data/tidefly-point-wrn.json")).getAsJsonObject();
        String idx = TidePointServlet.indexPage(pts, regs, "https://r.kr/routefly");
        assertTrue("출조 포인트 목록도 noindex · 광고 없음", idx.contains("noindex, follow") && !idx.contains("adRail"));
    }

    @Test
    public void 산_페이지에_해설_글() throws Exception {
        JsonObject all = JsonParser.parseString(read("src/main/webapp/data/long-text.json")).getAsJsonObject().getAsJsonObject("mountains");
        assertEquals("공개한 긴 영상 95편 모두(19차 C1 - 상당산 · 황령산 · 앞산 더함, 2026-12-31 장산, 2027-01-02 52 · 78 · 80 · 86 · 87 · 89 · 92 · 93 · 94 · 95편 - PC-418)", 95, all.size());
        JsonObject peak = new JsonObject();
        peak.addProperty("id", "덕유산");
        JsonArray peaks = new JsonArray();
        peaks.add(peak);
        MountainServlet.withLongText(peaks, all);
        String h = MountainServlet.longTextBlock(peak, "덕유산");
        assertTrue(h, h.startsWith("<section class=\"longText\"><h2>📖 덕유산 이야기 - 글로 읽기</h2><p class=\"dim\">「우리나라 산」 14편 영상의 해설을 글로 옮겼습니다."));
        assertTrue("영상 링크", h.contains("https://www.youtube.com/watch?v=J5x0zHW9etA"));
        assertTrue("첫 문단 - 3D 장면(날아 보는 말)은 빼고 사진 장면부터", h.contains("<p>덕유산은 전북특별자치도 무주군 설천면과 안성면의 경계에 있는 산으로,") && !h.contains("날아 보겠습니다"));
        assertTrue("장 제목", h.contains("<h3>숲과 눈꽃</h3><p>향적봉을 중심으로 한 덕유산은"));
        assertTrue("3D 장면의 이야기는 남기고 \"화면은 …\" 문장만 뺌(2026-12-31 PC-339)", h.contains("12개의 탐방 코스를 꼽습니다. 루트플라이") && !h.contains("화면은 영각사"));
        String jang = all.getAsJsonObject("장산").toString();
        assertTrue("88편 장산 - 3D 위에 얹은 이야기도 글에(웃뫼 · 화산 · 대마도 · 이무기)", jang.contains("웃뫼라고") && jang.contains("백악기 말의 화산") && jang.contains("대마도를 바라보기에") && jang.contains("이무기"));
        for (String m : new String[] {"남한산", "북악산", "천생산", "보문산", "운길산"})
            assertFalse(m + " - 앞 문장(날아 보는 말)이 빠진 \"이 길은 · 이 길도\" 는 글에서 뺌(PC-340)", all.getAsJsonObject(m).toString().matches("(?s).*(\\\"|\\. )이 길[은도] .*"));
        assertFalse("북악산 - \"이 길도\" 든 문장은 문장 처음부터 통째로 뺌(PC-341)", all.getAsJsonObject("북악산").toString().contains("코스가 없어서"));
        assertTrue("장산 18 - 글에는 사진이 없어 \"이렇게\" 뺌(PC-340)", jang.contains("장산 계곡에는 바위벽 사이로") && !jang.contains("이렇게"));
        assertTrue("읽는 말 표시는 자막 글로", h.contains("100대 명산") && !h.contains("{") && !h.contains("백대"));
        String folded = MountainServlet.foldSec(h);
        assertTrue("다른 칸처럼 접는 칸", folded.contains("<details class=\"fold sec\" name=\"msec\"><summary><h2 class=\"ft\">📖 덕유산 이야기 - 글로 읽기</h2>"));
        assertEquals("해설이 없는 산은 칸 없음", "", MountainServlet.longTextBlock(new JsonObject(), "어느 산"));
        // 감악산 둘은 따로(70 파주 · 85 경남)
        assertEquals(70, all.getAsJsonObject("감악산").get("no").getAsInt());
        assertEquals(85, all.getAsJsonObject("감악산(경남)").get("no").getAsInt());
        assertTrue(read("src/main/java/com/gh/routefly/web/MountainServlet.java").contains("b.append(foldSec(longTextBlock(peak, name)));"));
    }
}
