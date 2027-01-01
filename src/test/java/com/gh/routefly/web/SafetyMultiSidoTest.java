package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 여러 시도에 걸친 산은 들머리 시도까지 특보를 봄(2027-01-01 홍TV님 "고쳐" - 지리산은 산청 응급실로 경남만 봐, 톡톡박사 답에 나온 구례(전남) 한파주의보를 우리 답은 놓쳤음).
 * 받은 실제 특보 응답(2026-10-18, 강풍 · 호우주의보가 전남 · 전북에 있고 경남에는 없음)으로 봄.
 */
public class SafetyMultiSidoTest {

    private static String read(String res) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/" + res)), StandardCharsets.UTF_8).replace("\r", "");
    }

    private static JsonObject line(JsonObject w, String type) {
        for (JsonElement e : w.getAsJsonArray("lines")) if (type.equals(e.getAsJsonObject().get("type").getAsString())) return e.getAsJsonObject();
        return null;
    }

    @Test
    public void 들머리_시도까지_특보() throws Exception {
        JsonObject raw = SafetyServlet.warn(read("test/resources/safety/warn-status.json"));
        JsonObject one = SafetyServlet.mark(raw, List.of("경상남도"));
        assertFalse("경남만 보면 호우주의보를 놓침", line(one, "호우주의보").get("mine").getAsBoolean());
        assertFalse("시도가 하나면 where 없음", line(one, "호우주의보").has("where"));
        JsonObject many = SafetyServlet.mark(raw, List.of("경상남도", "전라남도", "전북특별자치도"));
        JsonObject rain = line(many, "호우주의보");
        assertTrue(rain.get("mine").getAsBoolean());
        assertEquals("[\"전남\",\"전북\"]", rain.get("where").toString());
        assertFalse("풍랑주의보는 바다라 안 걸림", line(many, "풍랑주의보").get("mine").getAsBoolean());
        // 글: 줄마다 걸린 시도를 괄호로
        assertEquals("호우주의보(전남 · 전북)", SafetyServlet.lineText(rain, "호우주의보"));
        JsonObject sf = new JsonObject();
        sf.addProperty("sido", "경상남도");
        JsonArray ss = new JsonArray();
        ss.add("경상남도"); ss.add("전라남도"); ss.add("전북특별자치도");
        sf.add("sidos", ss);
        sf.add("warn", many);
        assertEquals("경남 · 전남 · 전북", SafetyServlet.place(sf));
        String ko = NowBlock.block("지리산", sf, null, java.time.LocalDateTime.of(2026, 10, 18, 19, 0), false);
        assertTrue(ko, ko.contains("⚠ 강풍주의보(전남 · 전북) · 호우주의보(전남 · 전북) 발효 중"));
        String ai = McpMore.safetyText(sf);
        assertTrue(ai, ai.contains("⚠ 이 산 시도(경남 · 전남 · 전북)에 강풍주의보(전남 · 전북) · 호우주의보(전남 · 전북) 발효 중"));
        sf.add("warn", one);
        sf.remove("sidos");
        assertTrue("시도 하나는 전과 같은 글", NowBlock.block("지리산", sf, null, java.time.LocalDateTime.of(2026, 10, 18, 19, 0), false).contains("경상남도에 발효 중인 특보 없음"));
    }

    @Test
    public void 들머리_고르기와_받기() throws Exception {
        // 코스 출발점 - 3km 안은 하나로, 자리 없는 줄은 뺌
        JsonArray cs = JsonParser.parseString("[{\"start_lat\":35.2791,\"start_lon\":127.7522},{\"start_lat\":35.2801,\"start_lon\":127.7530},"
                + "{\"start_lat\":null,\"start_lon\":null},{\"start_lat\":35.2610,\"start_lon\":127.4960},{\"start_lat\":35.3890,\"start_lon\":127.6010}]").getAsJsonArray();
        String m = SafetyServlet.moreOf(cs);
        assertEquals("35.2791,127.7522;35.2610,127.4960;35.3890,127.6010", m);
        assertNull(SafetyServlet.moreOf(new JsonArray()));
        // PC-359: 한 시도 들머리가 앞에 몰린 모양(경남 15 · 전남 2 · 전북 1 - 지리산처럼) - 앞 12곳이 아니라 서로 먼 곳부터 골라 전남 · 전북도 들어감
        JsonArray many = new JsonArray();
        for (int i = 0; i < 15; i++) {   // 경남 쪽(산청 · 함양) - 동쪽에 4km 남짓씩
            JsonObject c = new JsonObject();
            c.addProperty("start_lat", 35.20 + 0.04 * (i % 5));
            c.addProperty("start_lon", 127.70 + 0.05 * (i / 5));
            many.add(c);
        }
        for (double[] xy : new double[][] {{35.2610, 127.4960}, {35.2000, 127.4600}, {35.3720, 127.5790}}) {   // 구례(전남) 둘 · 남원 뱀사골(전북)
            JsonObject c = new JsonObject();
            c.addProperty("start_lat", xy[0]);
            c.addProperty("start_lon", xy[1]);
            many.add(c);
        }
        String sm = SafetyServlet.moreOf(many);
        assertEquals(SafetyServlet.MORE_MAX, SafetyServlet.more(sm).size());
        assertTrue("구례", sm.contains("35.2610,127.4960"));
        assertTrue("남원 뱀사골", sm.contains("35.3720,127.5790"));
        assertEquals(3, SafetyServlet.more(m).size());
        assertEquals("우리나라 밖 · 틀린 값은 뺌", 1, SafetyServlet.more("35.2,127.7;99,99;abc;1,2,3").size());
        assertTrue(SafetyServlet.more(null).isEmpty());
        assertTrue("너무 긴 값은 받지 않음", SafetyServlet.more("35.2,127.7;".repeat(50)).isEmpty());
        // 쓰는 곳: 산 페이지(서버 🕒 칸 · 날씨 칸 data-more → js 의 /api/safety · /api/now), AI 창구 hiking_safety
        String sv = read("main/java/com/gh/routefly/web/SafetyServlet.java");
        assertTrue(sv.contains("JsonObject out = at(at, ip, more(req.getParameter(\"more\")));"));
        assertTrue(sv.contains("if (warn != null) out.add(\"warn\", mark(warn, sidos));"));
        assertTrue(read("main/java/com/gh/routefly/web/MountainServlet.java").contains("NowBlock.Got now = NowBlock.fetch(lat, lon, more(courses));"));
        assertTrue(read("main/java/com/gh/routefly/web/MountainServlet.java").contains(".append(moreAttr(courses)).append(\"><h2>날씨"));
        assertTrue(read("main/java/com/gh/routefly/web/MountainEn.java").contains(".append(MountainServlet.moreAttr(courses)).append(\"><h2>Weather"));
        assertTrue(read("main/java/com/gh/routefly/web/NowServlet.java").contains("NowBlock.fetch(peak.get(\"lat\").getAsDouble(), peak.get(\"lon\").getAsDouble(), more)"));
        assertTrue(read("main/java/com/gh/routefly/web/McpMore.java").contains("api.apply(\"/api/safety?\" + at + moreParam(courseRows(api, lat, lon)))"));
        for (String f : new String[] {"mountain.js", "mountain-en.js"}) {
            String js = read("main/webapp/js/" + f);
            assertTrue(f, js.contains("(box.getAttribute(\"data-more\") ? \"&more=\" + encodeURIComponent(box.getAttribute(\"data-more\")) : \"\")"));
            assertTrue(f, js.contains("m = w && w.getAttribute(\"data-more\"); return m ? \"&more=\" + encodeURIComponent(m) : \"\";"));
        }
    }
}
