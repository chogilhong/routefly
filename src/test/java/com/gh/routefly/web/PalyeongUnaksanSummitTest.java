package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 정상 자리 바로잡기(2026-12-02 홍TV님 "그렇게 해" - PC 가 OSM 봉우리로 확인).
 * 팔영산: 주봉은 깃대봉(백과 E0059763 "주봉은 깃대봉", OSM node 7972724265 "팔영산 깃대봉" 34.6171525, 127.4364443 · ele 606.8 = peak-elev 606.9).
 *   예전 자리 "두류봉 6봉"(34.624382, 127.430901)은 제6봉 - 깃대봉에서 북서쪽 약 0.9km.
 * 운악산: 정상은 GPX PEAK "운악산서봉" 그대로 두고, 가평 쪽 산림청 코스 다섯 개의 끝 비로봉(37.876820, 127.325190 - OSM 비로봉 22m)을 두 번째 정상(alt)으로.
 * 배치 routefly-batch Mountains100 의 PIN · ALT 와 같은 값(배치를 다시 돌려도 남게).
 */
public class PalyeongUnaksanSummitTest {

    private static JsonObject peak(String id) throws Exception {
        JsonElement root = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/mountains100.json")), StandardCharsets.UTF_8));
        for (JsonElement e : root.getAsJsonObject().getAsJsonArray("peaks"))
            if (id.equals(e.getAsJsonObject().get("id").getAsString())) return e.getAsJsonObject();
        return null;
    }

    @Test
    public void 팔영산_정상은_깃대봉() throws Exception {
        JsonObject m = peak("팔영산");
        assertEquals("깃대봉", m.get("summit").getAsString());
        double d = MountainServlet.distM(m.get("lat").getAsDouble(), m.get("lon").getAsDouble(), 34.6171525, 127.4364443);
        assertTrue("OSM 깃대봉에서 " + Math.round(d) + "m", d <= Peaks.PASS_M);
        assertTrue("두류봉(제6봉)이 아님", MountainServlet.distM(m.get("lat").getAsDouble(), m.get("lon").getAsDouble(), 34.624382, 127.430901) > 500);
        assertTrue("높이 이름표에 깃대봉(정상 자리 = 공식 높이 자리)", MountainServlet.summitOk(m));
    }

    @Test
    public void 운악산_비로봉은_두번째_정상() throws Exception {
        JsonObject m = peak("운악산");
        assertEquals("운악산서봉", m.get("summit").getAsString());
        JsonObject a = m.getAsJsonArray("alt").get(0).getAsJsonObject();
        assertEquals("비로봉", a.get("name").getAsString());
        assertTrue(MountainServlet.distM(a.get("lat").getAsDouble(), a.get("lon").getAsDouble(), 37.876820, 127.325190) < 1);
    }
}
