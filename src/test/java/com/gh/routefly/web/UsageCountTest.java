package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDate;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 2027-01-02 홍TV님 "그럼 두 개 다 하시오"(발전 검토 6장 1 · 2) - 코스 페이지 맨 위 🥾 이 코스 따라가기 · ⛑ 오늘 이 산 안전 단추와,
 * 기능 쓰임 수(따라가기 시작 · 끝냄 · GPX 열기 · 3D 영상 · 코스 페이지 단추 - 이름 하나만, 사람 확인된 방문자 · 한 사람 · 한 기능 하루 한 번).
 */
public class UsageCountTest {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8).replace("\r\n", "\n");
    }

    @Test
    public void 코스_페이지_맨_위_단추() throws Exception {
        JsonObject gaya = MountainServlet.find(JsonParser.parseString(read("src/main/webapp/data/mountains100.json")).getAsJsonObject().getAsJsonArray("peaks"), "가야산");
        JsonObject c = JsonParser.parseString("{\"course_id\":\"frst-1-a\",\"name\":\"가야산 · 해인사 → 정상\",\"kind\":\"hike\",\"distance_m\":5000,\"start_lat\":35.8,\"start_lon\":128.1,\"end_lat\":35.82,\"end_lon\":128.12}").getAsJsonObject();
        String page = CoursePageServlet.page(c, gaya, null, null, null, new com.google.gson.JsonArray(), true, "https://r.kr", java.util.List.of(), null);
        int go = page.indexOf("<p class=\"go\">"), sum = page.indexOf("<dl class=\"sum\">");
        assertTrue("단추 줄이 요약(거리 · 오르막)보다 위", go > 0 && sum > 0 && go < sum);
        assertTrue(page.contains("data-use=\"c-follow\">🥾 이 코스 따라가기</a>"));
        assertTrue("산 페이지 🕒 지금 칸으로", page.contains("<a class=\"safe\" href=\"" + MountainServlet.REL + "/m/" + MountainServlet.enc("가야산") + "#now\" data-use=\"c-safe\">⛑ 오늘 이 산 안전</a>"));
        // 산이 없는 코스는 안전 단추 없음
        String none = CoursePageServlet.page(c, null, null, null, null, new com.google.gson.JsonArray(), true, "https://r.kr", java.util.List.of(), null);
        assertFalse(none.contains("⛑ 오늘 이 산 안전"));
        assertTrue(none.contains("🥾 이 코스 따라가기"));
    }

    @Test
    public void 한_사람_한_기능_하루_한_번() {
        String ip = "198.51.100.201", day = LocalDate.now(WeatherServlet.KST).toString();
        assertFalse("그 날 화면을 안 연 주소", Stats.use("198.51.100.202", "follow-start"));
        Stats.hit("/hike.html", null, ip, null, null, null, "모바일", null);
        assertFalse("사람 확인(화면 js) 전", Stats.use(ip, "follow-start"));
        Stats.js(ip, "모바일", false);
        int before = count(day, "따라가기 시작");
        assertTrue(Stats.use(ip, "follow-start"));
        assertFalse("같은 기능 또", Stats.use(ip, "follow-start"));
        assertTrue("다른 기능은 따로", Stats.use(ip, "follow-end"));
        assertFalse("표에 없는 이름은 안 셈(아무 글이나 칸을 늘리지 못하게)", Stats.use(ip, "lat=37.5"));
        assertFalse(Stats.use(ip, null));
        assertEquals(before + 1, count(day, "따라가기 시작"));
        assertEquals("이름은 일곱뿐(c-howto 더함 - 마3)", 7, Stats.USES.size());
        String pg = StatsServlet.page(Stats.days(), 7, null);
        assertTrue("늘 펼침", pg.contains("<section><h2>기능 쓰임 - 쓴 사람 수("));
        assertTrue("날마다 바로 아래, 광고 누름 위", pg.indexOf("<section><h2>기능 쓰임") > pg.indexOf("<section><h2>날마다</h2>") && pg.indexOf("<section><h2>기능 쓰임") < pg.indexOf("<section><h2>광고 카드 누름"));
    }

    @Test
    public void 화면은_이름_하나만_보냄() throws Exception {
        String seen = read("src/main/webapp/js/seen.js");
        assertTrue(seen.contains("window.rfUse = function (k)") && seen.contains("\"api/use\") + \"?k=\" + encodeURIComponent(k)"));
        assertTrue("data-use 단추", seen.contains("closest(\"[data-use]\")"));
        String hike = read("src/main/webapp/js/hike.js");
        assertTrue(hike.contains("hike.running = true;\n        if (!sim && window.rfUse) window.rfUse(\"follow-start\");"));
        assertTrue("짧아 버린 기록은 끝냄으로 안 셈", hike.indexOf("window.rfUse(\"follow-end\")") > hike.indexOf("RF.recordSkip(hike.walked, hike.track, c)) return;"));
        assertTrue(hike.contains("function openGpxText(text, name) {\n        if (window.rfUse) window.rfUse(\"gpx-open\");"));
        assertTrue(read("src/main/webapp/js/trip.js").contains("window.rfUse(\"gpx-open\")"));
        assertTrue(read("src/main/webapp/js/app.js").contains("function flyVideoPut(v) {\n        if (window.rfUse) window.rfUse(\"video-make\");"));
        assertTrue(read("src/main/java/com/gh/routefly/web/UseServlet.java").contains("Stats.use(ip, req.getParameter(\"k\"));"));
        assertTrue(read("src/main/webapp/privacy.html").contains("위치 · 걸은 길 · 사진 · 코스 · 파일은 보내지 않습니다"));
        assertTrue(read("src/main/webapp/privacy-en.html").contains("no location, track, photos, course or file"));
        assertTrue("요청 제한 안", SecurityFilter.limited("/api/use"));
        // ⛑ 로 내려가면 🕒 제목이 폰 위 고정 줄(61px)에 가렸음(PC-459)
        String css = read("src/main/webapp/css/mountain.css");
        assertTrue(css.contains("#now { scroll-margin-top:72px; }") && css.contains("html.rfNavOn #now { scroll-margin-top:8px; }"));
    }

    private static int count(String day, String k) {
        var d = Stats.days().get(day);
        return d != null && d.has("uses") && d.getAsJsonObject("uses").has(k) ? d.getAsJsonObject("uses").get(k).getAsInt() : 0;
    }
}
