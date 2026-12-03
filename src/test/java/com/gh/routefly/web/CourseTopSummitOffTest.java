package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.util.List;

import org.junit.Test;

import com.google.gson.JsonObject;

/**
 * 산 페이지 첫 줄 "코스 최고점" 은 정상에 가는 코스만(2026-12-03 홍TV님 "추천대로 해").
 * 값은 PC 운영 확인(2026-12-03 E:\\GH\\workspace\\media\\_check\\pin_check_pocheon.txt): /m/백운산(포천) 정상 904.1m, 정상까지 가는 산림청 코스 최고점 936.7(도마치봉),
 * "정상에 안 감" 무학봉 코스(frst-427903301-*) 최고점 847.8 - 예전엔 "코스 최고점 약 848m".
 */
public class CourseTopSummitOffTest {

    private static JsonObject c(String id, double max, String off) {
        JsonObject o = new JsonObject();
        o.addProperty("course_id", id);
        o.addProperty("ele_max_m", max);
        if (off != null) o.addProperty("summit_off", off);
        return o;
    }

    @Test
    public void 정상에_안_가는_코스는_최고점에서_뺌() {
        JsonObject toSummit = c("frst-416501801-206018", 936.7, null), muhak = c("frst-427903301-x", 847.8, "백운산");
        assertNull("정상까지 가는 코스는 도마치봉으로 30m 넘게 높아 빠지고, 정상에 안 가는 코스도 빠짐 - 첫 줄에 안 씀",
                MountainServlet.courseTop(List.of(toSummit, muhak), 904));
        JsonObject near = c("kmp-x", 910.0, null);
        assertEquals(Integer.valueOf(910), MountainServlet.courseTop(List.of(toSummit, muhak, near), 904));
        JsonObject miss = c("frst-y", 920.0, null);
        miss.addProperty("summit_miss", "백운산");
        assertEquals("이름의 정상을 안 가는 코스도 뺌", Integer.valueOf(910), MountainServlet.courseTop(List.of(near, miss), 904));
    }
}
