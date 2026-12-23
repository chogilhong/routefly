package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 🚻 산 페이지 "산 둘레 화장실" 칸 · 따라가기 지도 가까운 화장실 줄(2026-12-14 홍TV님 "두 개 진행해").
 * 셈(가까운 순 · 한 줄 글)은 course-kit.test.js nearToilets · toiletText.
 */
public class ToiletNearTest {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8);
    }

    @Test
    public void 산_페이지_칸() throws Exception {
        JsonArray t = JsonParser.parseString(ToiletData.build(ToiletData.DIR, "knps-3산.tsv", "osm-3산.tsv", ToiletData.MOIS)).getAsJsonObject().getAsJsonArray("t");
        JsonObject sorak = null;
        for (JsonElement e : McpServletTest.peaks()) if ("설악산".equals(MountainServlet.str(e.getAsJsonObject(), "name"))) sorak = e.getAsJsonObject();
        assertNotNull(sorak);
        String b = Toilets.block(t, sorak.get("lat").getAsDouble(), sorak.get("lon").getAsDouble(), false);
        assertTrue(b, b.startsWith("<section id=\"toilets\"><h2>🚻 산 둘레 화장실</h2>"));
        assertEquals("가까운 10곳", 10, b.split("<li>", -1).length - 1);
        assertEquals("이름마다 카카오맵(새 탭)", 10, b.split("<li><a href=\"https://map.kakao.com/link/map/", -1).length - 1);
        assertTrue("새 탭 · rel", b.contains("target=\"_blank\" rel=\"noopener\""));
        assertTrue("출처 · ODbL · 현장과 다를 수 있음", b.contains("© OpenStreetMap contributors(ODbL)") && b.contains("현장과 다를 수 있습니다"));
        assertTrue("AI 답과 같은 가장 가까운 곳", b.contains(">중청대피소화장실</a> · "));
        // 정상 자리 · 자료가 없으면 칸 없음, 10km 안에 없으면 그렇다고(지어내지 않음)
        assertEquals("", Toilets.block(t, null, 128.0, false));
        assertEquals("", Toilets.block(new JsonArray(), 38.1, 128.4, false));
        String sea = Toilets.block(t, 33.0, 126.0, false);
        assertTrue(sea, sea.contains("찾지 못했습니다") && !sea.contains("<li>") && sea.contains("OpenStreetMap"));
        // 카카오맵 링크 꼴(course-kit stayMapLink 와 같게 - 쉼표 · 빗금은 빈칸, 이름 없으면 "화장실")
        assertEquals("https://map.kakao.com/link/map/a%20b%20c,37.100000,127.200000", Toilets.mapLink("a,b/c", 37.1, 127.2));
        assertTrue(Toilets.mapLink(null, 37.1, 127.2).startsWith("https://map.kakao.com/link/map/%ED%99%94%EC%9E%A5%EC%8B%A4,"));
        // 산 페이지에 붙음 - 대피소 아래 접은 칸, 읽기는 doGet 에서
        String ms = read("src/main/java/com/gh/routefly/web/MountainServlet.java");
        assertTrue(ms.contains("b.append(foldSec(Toilets.block(Toilets.current(), ") && ms.contains("Toilets.load(getServletContext());"));
        assertTrue("AI 창구도 같은 셈", read("src/main/java/com/gh/routefly/web/McpServlet.java").contains("Toilets.near(toilets, lat, lon, Toilets.KM)"));
    }

    @Test
    public void 영어_산_페이지_칸() throws Exception {   // 2026-12-15 홍TV님 "영어 산 페이지에도 화장실 칸 넣어줘"
        JsonArray t = JsonParser.parseString(ToiletData.build(ToiletData.DIR, "knps-3산.tsv", "osm-3산.tsv", ToiletData.MOIS)).getAsJsonObject().getAsJsonArray("t");
        JsonObject sorak = null;
        for (JsonElement e : McpServletTest.peaks()) if ("설악산".equals(MountainServlet.str(e.getAsJsonObject(), "name"))) sorak = e.getAsJsonObject();
        String b = Toilets.block(t, sorak.get("lat").getAsDouble(), sorak.get("lon").getAsDouble(), true);
        assertTrue(b, b.startsWith("<section id=\"toilets\"><h2>🚻 Restrooms near the summit</h2>"));
        assertEquals(10, b.split("<li><a href=\"https://map.kakao.com/link/map/", -1).length - 1);
        assertTrue("로마자 이름 + 한글 원래 이름", b.contains("<small lang=\"ko\">중청대피소화장실</small> · 0.5 km "));
        assertTrue("영어 출처 · ODbL", b.contains("© OpenStreetMap contributors (ODbL)") && b.contains("may differ on site"));
        assertFalse("한글 방향 · 단위가 남지 않음", b.matches("(?s).*(쪽|해발|장애인|국립공원공단 2014).*"));
        assertEquals(java.util.List.of("Basic restroom", "Public restroom", "Restroom", "Spring restroom"), java.util.List.of(Toilets.nameEn("간이화장실"), Toilets.nameEn("공중 화장실"), Toilets.nameEn("화장실"), Toilets.nameEn("약수터화장실")));
        // 개방시간: 늘 열림 → open 24 h, 한글이 든 것은 뺌(지어내지 않음)
        assertEquals(" · open 24 h", Toilets.extrasEn(JsonParser.parseString("{\"h\":\"늘 열림\"}").getAsJsonObject()));
        assertEquals(" · open Mo-Fr 09:00-18:00 · accessible stall", Toilets.extrasEn(JsonParser.parseString("{\"h\":\"Mo-Fr 09:00-18:00\",\"d\":1}").getAsJsonObject()));
        assertEquals("", Toilets.extrasEn(JsonParser.parseString("{\"h\":\"00:00~24:00/ 동절기 미운영\"}").getAsJsonObject()));
        assertTrue(Toilets.block(t, 33.0, 126.0, true).contains("No restroom in our data within 10 km"));
        String en = read("src/main/java/com/gh/routefly/web/MountainEn.java");
        assertTrue("영어 산 페이지 대피소 아래 접은 칸", en.indexOf("Shelters.block(Shelters.current()") < en.indexOf("MountainServlet.foldSec(Toilets.block(Toilets.current(), "));
        assertTrue("영어 페이지 doGet 도 읽음", read("src/main/java/com/gh/routefly/web/MountainServlet.java").contains("Toilets.load(getServletContext());   // 🚻 Restrooms 칸"));
    }

    @Test
    public void 따라가기_화장실_줄() throws Exception {
        String html = read("src/main/webapp/hike.html"), js = read("src/main/webapp/js/hike.js"), sw = read("src/main/webapp/sw.js");
        assertTrue("위치표지 아래 한 줄(누르면 지도)", html.indexOf("<div id=\"sign\"") < html.indexOf("<button type=\"button\" id=\"toiletRow\" hidden"));
        assertTrue("지금 자리로 셈", js.contains("toiletTick(here);") && js.contains("RF.nearToilets(toilets.list, here.lat, here.lon, TOILET_MAP_M, 10)"));
        assertTrue("처음 쓸 때 한 번 받음", js.contains("jsonOnce(\"data/toilets.json\")"));
        assertTrue("지도에 띄울 때 OSM 출처", js.contains("© OpenStreetMap contributors, 현장과 다를 수 있습니다."));
        assertTrue("카카오맵 링크", js.contains("RF.stayMapLink(x.t.n || \"화장실\", x.t.a, x.t.o)"));
        assertTrue("산속에서도 - 서비스워커가 담음 · 캐시 이름 올림", sw.contains("\"data/peak-elev.json\", \"data/toilets.json\",") && sw.contains("var SHELL = \"rf-shell-v482\""));
        assertTrue("따라가기 작은 파일에 셈", read("src/main/webapp/js/kit-hike.js").contains("nearToilets: nearToilets"));
    }
}
