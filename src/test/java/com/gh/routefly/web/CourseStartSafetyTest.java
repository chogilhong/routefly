package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 2027-01-02 홍TV님 "출발점 안전 넣기" - 산 페이지가 없는 코스(가장 많이 연 제왕산 3코스 · 청태산 3코스)에도 ⛑ · 🕒 지금 이 코스 출발점 칸(PC-459).
 * 화면은 코스 번호만 보내고 출발점은 서버가 DB 에서 읽음(좌표를 주소로 받지 않음 - PC-360).
 */
public class CourseStartSafetyTest {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    private static JsonObject course(String extra) {
        return JsonParser.parseString("{\"course_id\":\"frst-9-a\",\"name\":\"제왕산 3코스\",\"kind\":\"hike\",\"distance_m\":5000" + extra + "}").getAsJsonObject();
    }

    @Test
    public void 산_페이지_없는_코스는_이_페이지_칸() throws Exception {
        JsonObject c = course(",\"start_lat\":37.7,\"start_lon\":128.8,\"end_lat\":37.71,\"end_lon\":128.81");
        String page = CoursePageServlet.page(c, null, null, null, null, new com.google.gson.JsonArray(), false, "https://r.kr", java.util.List.of(), null);
        assertTrue(page.contains("<a class=\"safe\" href=\"#now\" data-use=\"c-safe\">⛑ 오늘 출발점 안전</a>"));
        int sec = page.indexOf("<section id=\"now\" data-c=\"frst-9-a\"><h2>🕒 지금 이 코스 출발점</h2>");
        assertTrue("요약 아래 칸", sec > page.indexOf("<dl class=\"sum\">") && sec > 0);
        // 마3 처음 온 손님 길 - 단추 줄 바로 아래, 매뉴얼 1편 영상
        int how = page.indexOf("<p class=\"howto\">처음이세요? <a href=\"https://youtu.be/nHchQthrvvg\"");
        assertTrue("단추 뒤 · 요약 앞", how > page.indexOf("<p class=\"go\">") && how < page.indexOf("<dl class=\"sum\">"));
        assertTrue(page.contains("data-use=\"c-howto\">▶ 따라가기 사용법 영상</a>") && Stats.USES.containsKey("c-howto"));
        // 산 페이지가 있는 코스는 산 페이지 🕒 칸으로(이 페이지에 칸 없음)
        JsonObject gaya = MountainServlet.find(JsonParser.parseString(read("src/main/webapp/data/mountains100.json")).getAsJsonObject().getAsJsonArray("peaks"), "가야산");
        String withPeak = CoursePageServlet.page(c, gaya, null, null, null, new com.google.gson.JsonArray(), false, "https://r.kr", java.util.List.of(), null);
        assertTrue(withPeak.contains("⛑ 오늘 이 산 안전") && !withPeak.contains("data-c=\""));
    }

    @Test
    public void 서버가_출발점을_읽음() throws Exception {
        assertNull(NowServlet.start(course("")));
        assertNull(NowServlet.start(JsonParser.parseString("{\"start_lat\":null,\"start_lon\":1}").getAsJsonObject()));
        assertArrayEquals(new double[] {37.7, 128.8}, NowServlet.start(course(",\"start_lat\":37.7,\"start_lon\":128.8")), 1e-9);
        JsonObject a = NowServlet.answer(NowServlet.START_NAME, new NowBlock.Got(null, null, false), java.time.LocalDateTime.of(2027, 1, 2, 12, 0));
        assertTrue(a.get("success").getAsBoolean() && !a.get("done").getAsBoolean());
        String sv = read("src/main/java/com/gh/routefly/web/NowServlet.java");
        assertTrue("코스 번호만 받음", sv.contains("req.getParameter(\"c\")") && !sv.contains("getParameter(\"lat\")") && sv.contains("SELECT start_lat, start_lon FROM route_course WHERE course_id = ?"));
        String js = read("src/main/webapp/js/course-page.js");
        assertTrue(js.contains("fetch(\"../api/now?c=\" + encodeURIComponent(cid))") && js.contains("sec.id !== \"now\""));
        assertTrue("체크는 그날 이 기기에", js.contains("window.RFSafeCard.keepGear(g, \"c-\" + cid)"));
    }

    @Test
    public void 출발점_말() throws Exception {
        // PC-461: 출발점 자리 값인데 "정상 날씨" · "정상 시간대별 날씨" · "5분마다 저절로" · "아래 날씨 · 안전 칸" 으로 적혔음
        JsonObject sf = new JsonObject();   // NowBlockTest 와 같은 실제 응답 조각
        sf.addProperty("sido", "강원특별자치도");
        sf.add("warn", SafetyServlet.mark(SafetyServlet.warn(read("src/test/resources/safety/warn-status.json")), java.util.List.of("강원특별자치도")));
        sf.add("rain", JsonParser.parseString("{\"tm\":\"11:20\",\"seen\":9,\"count\":1,\"max\":1.0,\"rain\":[{\"km\":3.2,\"dir\":\"북동\",\"mmh\":1.0}]}"));
        JsonObject wx = JsonParser.parseString(read("src/test/resources/wx/wx-baekdam.json")).getAsJsonObject();
        java.time.LocalDateTime now = java.time.LocalDateTime.of(2026, 11, 24, 11, 30);
        String st = NowServlet.answer(NowServlet.START_NAME, new NowBlock.Got(sf, wx, true), now).get("html").getAsString(), pk = NowBlock.block("설악산", sf, wx, now, false, false);
        assertNotNull(st);
        assertTrue(st.contains("이 코스 출발점 자리") && !st.contains("5분마다") && !st.contains("아래 날씨 · 안전 칸"));
        assertTrue("산 페이지 글은 그대로", pk.contains("5분마다 저절로 새로 받음") && pk.contains("정상 날씨") && pk.contains("정상 시간대별 날씨") && !pk.contains("출발점"));
        assertTrue(st.contains("출발점 날씨") && st.contains("출발점 시간대별 날씨") && st.contains("레이더 비(출발점 15km"));
        assertFalse(st.contains("정상 날씨") || st.contains("정상 시간대별") || st.contains("정상 15km"));
    }
}
