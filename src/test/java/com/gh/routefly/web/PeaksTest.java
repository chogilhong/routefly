package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.util.List;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 정상 높이는 공식 값으로(2026-10-16 홍TV님 - 3D 화면 "대청봉 1,700m" → 1,708m). */
public class PeaksTest {

    private static final JsonArray PEAKS = JsonParser.parseString("[{\"id\":\"설악산\",\"name\":\"설악산\",\"summit\":\"대청봉\",\"lat\":38.119,\"lon\":128.4655,\"elev\":1708.1,\"height\":1734},"
            + "{\"id\":\"공식 높이 없음\",\"lat\":37.0,\"lon\":127.0,\"height\":500}]").getAsJsonArray();

    @Test
    public void detail() {
        List<Peaks.Top> tops = Peaks.tops(PEAKS);
        assertEquals("공식 높이가 있는 정상만", 1, tops.size());
        JsonObject d = JsonParser.parseString("{\"course\":{\"ele_max_m\":1700.4},"
                + "\"points\":[[128.44,38.10,300,0],[128.4654,38.1191,1700,9000],[128.47,38.12,1500,10000]],"
                + "\"pois\":[{\"name\":\"대청봉\",\"lat\":38.1192,\"lon\":128.4652,\"ele_m\":1700.0},{\"name\":\"오색\",\"lat\":38.08,\"lon\":128.5,\"ele_m\":285}]}").getAsJsonObject();
        Peaks.applyDetail(d, tops, List.of(), List.of());
        assertEquals(1708, d.getAsJsonArray("pois").get(0).getAsJsonObject().get("ele_m").getAsInt());
        assertTrue(d.getAsJsonArray("pois").get(0).getAsJsonObject().get("ele_official").getAsBoolean());
        assertEquals("정상에서 먼 지점은 그대로", 285, d.getAsJsonArray("pois").get(1).getAsJsonObject().get("ele_m").getAsInt());
        assertEquals("정상을 지나는 코스의 최고", 1708, d.getAsJsonObject("course").get("ele_max_m").getAsInt());
    }

    @Test
    public void guards() {
        assertNull("지나는 정상 없음", Peaks.courseTop(1700.0, List.of()));
        assertNull("너무 다르면(다른 높은 곳) 그대로", Peaks.courseTop(1300.0, List.of(1708)));
        assertEquals(Integer.valueOf(1708), Peaks.courseTop(1700.4, List.of(1708)));
        List<Peaks.Top> tops = Peaks.tops(PEAKS);
        assertNull("300m 밖", Peaks.near(tops, 38.125, 128.4655, Peaks.POI_M));
        // 코스가 정상 근처를 지나지 않으면 최고 높이 그대로
        JsonObject d = JsonParser.parseString("{\"course\":{\"ele_max_m\":1200},\"points\":[[128.40,38.05,1200,0]],\"pois\":[]}").getAsJsonObject();
        Peaks.applyDetail(d, tops, List.of(), List.of());
        assertEquals(1200, d.getAsJsonObject("course").get("ele_max_m").getAsInt());
    }

    @Test
    public void passesBetweenPoints() {   // 솎은 점 사이로 정상을 지나는 코스(점은 둘 다 정상에서 400m 넘게 떨어짐)
        List<Peaks.Top> tops = Peaks.tops(PEAKS);
        assertNull(Peaks.near(tops, 38.119, 128.4605, Peaks.PASS_M));
        assertEquals(Integer.valueOf(1708), Peaks.passing(tops, 38.119, 128.4605, 38.1192, 128.4705, Peaks.PASS_M));
        assertNull("비켜 가는 선분", Peaks.passing(tops, 38.125, 128.4605, 38.125, 128.4705, Peaks.PASS_M));
        JsonObject d = JsonParser.parseString("{\"course\":{\"ele_max_m\":1690},\"points\":[[128.4605,38.119,1600,0],[128.4705,38.1192,1650,900]],\"pois\":[]}").getAsJsonObject();
        Peaks.applyDetail(d, tops, List.of(), List.of());
        assertEquals(1708, d.getAsJsonObject("course").get("ele_max_m").getAsInt());
    }

    @Test
    public void shelters() {   // 공단 대피소 높이(data/shelters.json - 2026-10-16)
        List<Peaks.Top> sh = Peaks.shelters(JsonParser.parseString("[{\"name\":\"중청대피소\",\"lat\":38.1205,\"lon\":128.4635,\"ele\":1640.4},{\"name\":\"높이 없음\",\"lat\":1,\"lon\":1}]").getAsJsonArray());
        assertEquals("높이 없는 것은 뺌", 1, sh.size());
        JsonObject d = JsonParser.parseString("{\"course\":{},\"points\":[],\"pois\":[{\"name\":\"중청대피소\",\"lat\":38.1206,\"lon\":128.4636,\"ele_m\":1651},"
                + "{\"name\":\"중청\",\"lat\":38.1206,\"lon\":128.4636,\"ele_m\":1651}]}").getAsJsonObject();
        Peaks.applyDetail(d, List.of(), sh, List.of());
        assertEquals(1640, d.getAsJsonArray("pois").get(0).getAsJsonObject().get("ele_m").getAsInt());
        assertEquals("이름에 대피소가 없으면 그대로", 1651, d.getAsJsonArray("pois").get(1).getAsJsonObject().get("ele_m").getAsInt());
        // 웹 앱의 파일이 JSON 이고 높이가 숫자
        try {
            JsonObject f = JsonParser.parseString(java.nio.file.Files.readString(java.nio.file.Path.of("src/main/webapp/data/shelters.json"))).getAsJsonObject();
            for (com.google.gson.JsonElement e : f.getAsJsonArray("shelters")) assertTrue(e.getAsJsonObject().get("ele").getAsDouble() > 0);
        } catch (java.io.IOException e) {
            fail(e.toString());
        }
    }

    @Test
    public void ascentFloor() {   // 오르막이 적어도 오르는 높이보다 작으면(2026-10-16 PC: 송추 → 사패능선 오르막 6m)
        assertEquals(Double.valueOf(296), Steep.minClimb(new Double[] {150.0, null, 446.0, 300.0}));
        assertEquals("낮은 끝 기준", Double.valueOf(650), Steep.minClimb(new Double[] {1000.0, 1650.0, 1600.0}));
        assertNull(Steep.minClimb(new Double[] {null, null}));
        assertEquals(Integer.valueOf(296), Steep.ascent(6, 296.0));
        assertEquals("DB 가 더 크면 DB", Integer.valueOf(900), Steep.ascent(900, 650.0));
        assertEquals(Integer.valueOf(650), Steep.ascent(null, 650.0));
        JsonObject d = JsonParser.parseString("{\"course\":{\"ascent_m\":6,\"ele_max_m\":446},\"points\":[[127.0,37.7,150,0],[127.01,37.71,446,2000],[127.02,37.72,300,3250]],\"pois\":[]}").getAsJsonObject();
        Peaks.applyDetail(d, Peaks.tops(PEAKS), List.of(), List.of());
        assertEquals(296, d.getAsJsonObject("course").get("ascent_m").getAsInt());
    }

    @Test
    public void summitNotTop() {   // 정상 자리가 꼭대기가 아닌 산(2026-10-16 PC: 점봉산 곰배령 · 두타산 청옥산 쪽)
        JsonObject jeombong = JsonParser.parseString("{\"id\":\"점봉산\",\"name\":\"점봉산\",\"summit\":\"곰배령\",\"height\":1131,\"elev\":1426,\"lat\":38.0279,\"lon\":128.4323}").getAsJsonObject();
        JsonObject seorak = PEAKS.get(0).getAsJsonObject();
        seorak.addProperty("summit", "대청봉");
        assertFalse(MountainServlet.summitOk(jeombong));
        assertTrue(MountainServlet.summitOk(seorak));
        assertTrue("견줄 값이 없으면 그대로", MountainServlet.summitOk(JsonParser.parseString("{\"elev\":100}").getAsJsonObject()));
        assertNull(MountainServlet.topName(jeombong));
        JsonArray both = new JsonArray();
        both.add(seorak);
        both.add(jeombong);
        assertEquals("꼭대기가 아닌 자리는 공식 높이를 붙이지 않음", 1, Peaks.tops(both).size());
        String html = MountainServlet.page(jeombong, new java.util.ArrayList<>(), new java.util.ArrayList<>(), null, "https://r.kr", java.time.LocalDate.now(WeatherServlet.KST).getMonthValue());
        assertTrue(html.contains("산림청 100대 명산 · 해발 1,426m · 도장 자리 곰배령"));
        assertFalse("곰배령에 산 높이를 붙이지 않음", html.contains("정상 곰배령"));
        assertTrue(html.contains("점봉산은 해발 약 1,426m"));
        assertEquals("산림청 100대 명산 · 1,426m", OgServlet.korean(jeombong)[1]);
        String en = MountainEn.page(jeombong, new java.util.ArrayList<>(), new java.util.ArrayList<>(), null, "https://r.kr");
        assertTrue(en.contains("(Korea Forest Service) · Elevation 1,426 m") && en.contains("Jeombongsan is about 1,426 m"));
    }

    @Test
    public void wrongSummitSpot() {   // 2026-10-16 홍TV님 · PC: 두타산 정상 자리가 청옥산(1,404)에 잡혀 청옥산 이름표가 두타산 1,357 로 나왔음
        JsonArray p = JsonParser.parseString("[{\"id\":\"두타산\",\"name\":\"두타산\",\"summit\":\"두타산\",\"lat\":37.434457,\"lon\":128.973467,\"elev\":1357,\"height\":1400}]").getAsJsonArray();
        List<Peaks.Top> tops = Peaks.tops(p);
        assertEquals("GPS 로는 못 가려냄(차이가 문턱 안)", 1, tops.size());
        JsonObject d = JsonParser.parseString("{\"course\":{\"ele_max_m\":1404},\"points\":[[128.97308,37.43459,1404,5000]],"
                + "\"pois\":[{\"name\":\"청옥산\",\"lat\":37.43459,\"lon\":128.97308,\"ele_m\":1404},{\"name\":\"두타산 정상\",\"lat\":37.4346,\"lon\":128.9733,\"ele_m\":1340}]}").getAsJsonObject();
        Peaks.applyDetail(d, tops, List.of(), List.of());
        assertEquals("이름이 다르면 그대로(청옥산)", 1404, d.getAsJsonArray("pois").get(0).getAsJsonObject().get("ele_m").getAsInt());
        assertEquals("이름이 그 산이면 공식", 1357, d.getAsJsonArray("pois").get(1).getAsJsonObject().get("ele_m").getAsInt());
        assertEquals("정상보다 높은 곳을 지나는 코스는 최고 그대로", 1404, d.getAsJsonObject("course").get("ele_max_m").getAsInt());
        Peaks.Top t = tops.get(0);
        assertTrue(Peaks.sameTop("두타산", t) && Peaks.sameTop("정상", t) && Peaks.sameTop("두타산 정상", t));
        assertFalse(Peaks.sameTop("청옥산", t) || Peaks.sameTop("어의곡탐방지원센터", t) || Peaks.sameTop("", t));
        assertTrue("지역 붙은 id", Peaks.sameTop("백운산 정상", new Peaks.Top(0, 0, 1222, "백운산(광양)", "상봉")));
    }

    @Test
    public void subPeaks() {   // 북한산 인수봉 · 노적봉 · 만경대(홍TV님 2026-10-16) - 이름 + 북한산 정상 6km 안
        JsonArray peaks = JsonParser.parseString("[{\"id\":\"북한산\",\"name\":\"북한산\",\"lat\":37.658722,\"lon\":126.978088},{\"id\":\"설악산\",\"name\":\"설악산\",\"lat\":38.119,\"lon\":128.4655}]").getAsJsonArray();
        List<Peaks.Top> subs = Peaks.subs(peaks, JsonParser.parseString("{\"_note\":\"x\",\"북한산\":{\"인수봉\":810.5,\"만경대\":787}}").getAsJsonObject());
        assertEquals(2, subs.size());
        JsonObject d = JsonParser.parseString("{\"course\":{},\"points\":[],\"pois\":[{\"name\":\"인수봉\",\"lat\":37.6614,\"lon\":126.9822,\"ele_m\":790},"
                + "{\"name\":\"만경대\",\"lat\":38.15,\"lon\":128.48,\"ele_m\":560}]}").getAsJsonObject();
        Peaks.applyDetail(d, List.of(), List.of(), subs);
        assertEquals(811, d.getAsJsonArray("pois").get(0).getAsJsonObject().get("ele_m").getAsInt());
        assertEquals("설악산 만경대는 그대로(북한산에서 6km 밖)", 560, d.getAsJsonArray("pois").get(1).getAsJsonObject().get("ele_m").getAsInt());
    }

    @Test
    public void viewSpot() {   // 2026-10-16 PC: 국립공원 조망점 "백록담" 이 1950 그대로 - spots 도, 정상 이름의 뒤쪽 낱말(백록담)도
        Peaks.Top halla = new Peaks.Top(33.361015, 126.535667, 1947, "한라산", "한라산 백록담");
        assertTrue(Peaks.sameTop("백록담", halla));
        assertFalse("다른 이름", Peaks.sameTop("사라오름", halla));
        JsonObject d = JsonParser.parseString("{\"spots\":[{\"kind\":\"view\",\"name\":\"백록담\",\"lat\":33.3612,\"lon\":126.5352,\"ele_m\":1950},"
                + "{\"kind\":\"view\",\"name\":\"사라오름\",\"lat\":33.3613,\"lon\":126.5357,\"ele_m\":1324}]}").getAsJsonObject();
        Peaks.applyDetail(d, List.of(halla), List.of(), List.of());
        assertEquals(1947, d.getAsJsonArray("spots").get(0).getAsJsonObject().get("ele_m").getAsInt());
        assertEquals("이름이 다르면 그대로", 1324, d.getAsJsonArray("spots").get(1).getAsJsonObject().get("ele_m").getAsInt());
    }
}
