package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 점봉산 산 페이지(2026-12-02 홍TV님 "1 · 2번 모두 해 줘") - 정상 일대 특별보호구(산림청 "출입할 수 없다")라 ⛔ 알림(closed)을 띄우고,
 * 정상 쪽 산림청 코스 frst-428104601-*(운영 6개 - PC 확인)는 산 페이지에서 뺌(hide). 배치 Mountains100.CLOSED · HIDE 와 같은 값(배치 Mountains100ClosedHideTest).
 */
public class JeombongClosedTest {

    private static JsonObject peak(String id) throws Exception {
        JsonArray peaks = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/mountains100.json")), StandardCharsets.UTF_8))
                .getAsJsonObject().getAsJsonArray("peaks");
        for (JsonElement e : peaks) if (id.equals(e.getAsJsonObject().get("id").getAsString())) return e.getAsJsonObject();
        throw new AssertionError(id);
    }

    private static JsonObject seorakPeak() throws Exception {
        return peak("설악산");
    }

    private static JsonObject course(String id) {
        JsonObject o = new JsonObject();
        o.addProperty("course_id", id);
        return o;
    }

    @Test
    public void 정상_통제_알림과_정상쪽_코스_빼기() throws Exception {
        JsonObject j = peak("점봉산");
        assertEquals("정상 일대는 특별보호구로 지정되어 출입할 수 없습니다(산림청). 정상 쪽 코스는 빼고, 갈 수 있는 곰배령 쪽 코스만 보여 드립니다.", MountainServlet.closed(j));
        assertFalse("정상 통제 - 곰배령에 정상 높이를 붙이지 않음", MountainServlet.summitOk(j));

        JsonObject summit = course("frst-428104601-b012de"), gom = course("kmp-2322010555-1"), noId = new JsonObject();
        List<JsonObject> got = MountainServlet.unhidden(new ArrayList<>(List.of(summit, gom, noId)), j);
        assertEquals(List.of(gom, noId), got);

        // 도장 자리 곰배령은 갈 수 있는 곳(pin_open) - 대암산과 달리 Peaks.named 에 남고 "정상에 안 감" 도 그대로 붙음(2026-12-02 PC 운영 확인 뒤)
        JsonArray peaks = JsonParser.parseString(new String(Files.readAllBytes(Paths.get("src/main/webapp/data/mountains100.json")), StandardCharsets.UTF_8))
                .getAsJsonObject().getAsJsonArray("peaks");
        assertTrue(Peaks.named(peaks).stream().anyMatch(t -> "점봉산".equals(t.name()) || "jeombongsan".equals(t.name())));
        assertFalse("대암산은 그대로 빠짐", Peaks.named(peaks).stream().anyMatch(t -> "대암산".equals(t.name()) || "daeamsan".equals(t.name())));
        JsonObject side = course("frst-428105201-4ee7a2"), reach = course("kmp-2322010555-1");
        JsonArray none = new JsonArray(), both = new JsonArray();
        both.add(MountainEn.id(j));
        side.add("passes", none);
        reach.add("passes", both);
        List<JsonObject> marked = MountainServlet.markOff(new ArrayList<>(List.of(side, reach)), j);
        assertEquals(List.of(reach, side), marked);
        assertTrue(side.has("summit_off"));

        // 문답은 "정상까지" 가 아니라 도장 자리 "곰배령까지"(2026-12-02 홍TV님 "추천대로 진행해") - 영어도 정상까지라고 하지 않음
        JsonObject gc = JsonParser.parseString("{\"course_id\":\"kmp-2322010555-1\",\"name\":\"작은점봉산 자락 1코스 · 곰배령예약센터 → 곰배령\",\"distance_m\":5110,\"ascent_m\":389,\"descent_m\":60}").getAsJsonObject();
        List<String[]> qa = MountainServlet.faq(j, "점봉산", List.of(gc), null);
        assertTrue(qa.get(0)[1], qa.get(0)[1].startsWith("곰배령까지 가는 코스 1개를 소개합니다."));
        assertTrue(qa.get(1)[1], qa.get(1)[1].startsWith("곰배령까지 편도 약 "));
        List<String[]> en = MountainEn.faq(j, "Jeombongsan", List.of(gc), null);
        assertTrue(en.get(0)[1], en.get(0)[1].contains("1 trail to the end point below the closed summit.") && !en.get(1)[1].contains("to the summit"));
        assertTrue("다른 산은 그대로", MountainServlet.faq(seorakPeak(), "설악산", List.of(gc), null).get(0)[1].startsWith("정상까지 가는 코스 1개"));

        // hide 가 없는 산은 그대로
        JsonObject seorak = peak("설악산");
        List<JsonObject> all = new ArrayList<>(List.of(course("frst-428104601-b012de"), gom));
        assertEquals(all, MountainServlet.unhidden(all, seorak));
    }
}
