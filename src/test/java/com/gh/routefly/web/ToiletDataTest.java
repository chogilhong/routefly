package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 산 화장실 파일(data/toilets.json) - 국립공원 2014 + OSM 합치기 · 행안부 개방시간(2026-12-14 홍TV님 "화장실 도구 진행해"). */
public class ToiletDataTest {

    @Test
    public void 세_산으로_합치기() throws Exception {
        String s = ToiletData.build(ToiletData.DIR, "knps-3산.tsv", "osm-3산.tsv", ToiletData.MOIS);
        JsonObject root = JsonParser.parseString(s).getAsJsonObject();
        assertTrue(root.get("_note").getAsString().contains("© OpenStreetMap contributors"));
        JsonArray t = root.getAsJsonArray("t");
        int parks = 0, osm = 0;
        for (var e : t) if ("k".equals(e.getAsJsonObject().get("s").getAsString())) parks++; else osm++;
        // 국립공원 150 가운데 사용 149(월출산 1곳 사용 0), OSM 327 가운데 막힘(access=no 등)과 공원 50m 안 겹침은 빠짐
        assertTrue("사용 149 가운데 같은 자리 흔한 이름 줄은 하나로 " + parks, parks < 149 && parks > 120);
        assertTrue("OSM 은 겹침 · 막힘을 빼고 " + osm, osm > 150 && osm < 327);
        JsonObject waseon = find(t, "와선대화장실");
        assertNotNull(waseon);
        assertEquals("행안부 지번이 한 곳만 맞으면 개방시간", "늘 열림", waseon.get("h").getAsString());
        assertEquals(275, waseon.get("e").getAsInt());
        // 한 지번에 공원 화장실이 여럿(정릉 - 청수 · 제1휴게소 · 영불사)이면 개방시간을 안 붙임
        JsonObject cheongsu = find(t, "청수화장실");
        assertNotNull(cheongsu);
        assertFalse(cheongsu.has("h"));
    }

    @Test
    public void 작은_셈() {
        assertEquals("강원도속초시설악동산41", ToiletData.lot("강원도 속초시 설악동 산41임"));
        assertEquals("강원도속초시설악동산41", ToiletData.lot("강원특별자치도 속초시 설악동 산41"));
        assertNull(ToiletData.lot(" "));
        assertEquals("늘 열림", ToiletData.hoursText("상시", ""));
        assertEquals("09:00~18:00", ToiletData.hoursText("정시", "09:00~18:00"));
        assertEquals("미개방", ToiletData.hoursText("미개방", null));
        // OSM access=private · no 는 빼고, 공원 50m 안이면 공원 것을 쓰고 OSM 개방시간만 옮김
        List<Map<String, String>> knps = List.of(Map.of("USE_YN", "1", "LATITUDE", "37.5", "LONGITUDE", "127.0", "KOR_NM", "공원화장실", "DSPSN_TOIL", "1"));
        List<Map<String, String>> osm = List.of(
                Map.of("위도", "37.5002", "경도", "127.0", "opening_hours", "Mo-Su 06:00-20:00"),
                Map.of("위도", "37.51", "경도", "127.0", "access", "private"),
                Map.of("위도", "37.52", "경도", "127.0", "access", "customers", "fee", "yes"));
        List<ToiletData.Toilet> m = ToiletData.merge(knps, osm, Map.of());
        assertEquals(2, m.size());
        assertEquals("Mo-Su 06:00-20:00", m.get(0).hours());
        assertTrue(m.get(0).disabled());
        assertTrue(m.get(1).customers() && m.get(1).fee() && m.get(1).name() == null);
    }

    @Test
    public void 만든_파일과_같음() throws Exception {
        // 전국 tsv(PC 가 내 줌)가 있으면 data/toilets.json 이 지금 셈과 같아야 함
        if (!Files.exists(ToiletData.DIR.resolve(ToiletData.KNPS)) || !Files.exists(ToiletData.DIR.resolve(ToiletData.OSM))) return;
        assertEquals("ToiletData 를 다시 돌려 주세요", ToiletData.build(ToiletData.DIR, ToiletData.KNPS, ToiletData.OSM, ToiletData.MOIS),
                Files.readString(ToiletData.OUT, StandardCharsets.UTF_8));
    }

    @Test
    public void AI_창구_산_둘레_화장실() throws Exception {
        JsonArray t = JsonParser.parseString(ToiletData.build(ToiletData.DIR, "knps-3산.tsv", "osm-3산.tsv", ToiletData.MOIS)).getAsJsonObject().getAsJsonArray("t");
        JsonArray p = McpServletTest.peaks();
        JsonObject q = JsonParser.parseString("{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"tools/call\",\"params\":{\"name\":\"toilet_near_mountain\",\"arguments\":{\"mountain\":\"설악산\"}}}").getAsJsonObject();
        JsonObject r = McpServlet.handle(q, p, t, McpServletTest.BASE, (x, y) -> null).getAsJsonObject("result");
        String text = r.getAsJsonArray("content").get(0).getAsJsonObject().get("text").getAsString();
        assertFalse(text, r.has("isError"));
        assertTrue(text, text.startsWith(McpServlet.SOURCE + "\n설악산 정상 둘레 화장실(10km 안 ") && text.contains("가까운 10곳):"));
        assertTrue("출처 · ODbL · 현장과 다를 수 있음", text.contains("© OpenStreetMap contributors(ODbL)") && text.contains("현장과 다를 수 있습니다") && text.contains("?from=mcp"));
        JsonArray list = r.getAsJsonObject("structuredContent").getAsJsonArray("toilets");
        assertEquals(10, list.size());
        assertFalse("같은 자리 겹친 공원 줄은 하나(남설악탐방지원센터)", java.util.regex.Pattern.compile("· 해발 430m · 38\\.08487, 128\\.44892 \\(국립공원공단 2014\\) 지도: \\S+\n- 간이화장실 · 남쪽 4\\.1km").matcher(text).find());
        assertTrue("같은 자리 줄이 실제로 있음(위 검사가 헛돌지 않게)", text.contains("· 해발 430m · 38.08487, 128.44892 (국립공원공단 2014) 지도: https://map.kakao.com/link/map/"));
        double last = 0;
        for (var e : list) {   // 가까운 순 · 10km 안
            double km = e.getAsJsonObject().get("km").getAsDouble();
            assertTrue(km >= last && km <= 10);
            assertTrue("카카오맵 링크(2026-12-14 홍TV님 \"두 개 진행해\")", e.getAsJsonObject().get("map").getAsString().startsWith("https://map.kakao.com/link/map/"));
            last = km;
        }
        // 자료가 없으면 오류로 "준비하지 못함"(지어내지 않음)
        JsonObject none = McpServlet.handle(q, p, null, McpServletTest.BASE, (x, y) -> null).getAsJsonObject("result");
        assertTrue(none.get("isError").getAsBoolean());
        assertArrayEquals(new String[] {"toilet_near_mountain", "설악산", null}, McpServlet.counted(q, McpServlet.handle(q, p, t, McpServletTest.BASE, (x, y) -> null)));
    }

    private static JsonObject find(JsonArray t, String name) {
        for (var e : t) {
            JsonObject o = e.getAsJsonObject();
            if (o.has("n") && name.equals(o.get("n").getAsString())) return o;
        }
        return null;
    }
}
