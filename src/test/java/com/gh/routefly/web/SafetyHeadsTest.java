package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;

import org.junit.Test;

import com.google.gson.JsonObject;

/**
 * PC-360: 산을 스무 곳쯤 열면 행정동 몫(방문자와 한 몫)이 바닥나 오대산 특보 줄이 없어지고 황악산 · 가야산 시도가 빠졌음 - 못 물은 것도 다 받은 것으로 담아 둠.
 * 들머리는 서버가 산 열쇠로 적어 둔 것만 · 따로 몫 · 못 물은 시도가 있으면 "특보 없음" 이라 하지 않고 그 페이지는 담지 않음.
 */
public class SafetyHeadsTest {

    private static final java.time.LocalDateTime AT = java.time.LocalDateTime.of(2026, 10, 18, 19, 0);

    @Test
    public void 산마다_들머리는_처음_것_하나() {
        assertNull(SafetyServlet.heads("시험산-PC360"));
        assertEquals("35.1,127.1", SafetyServlet.heads("시험산-PC360", "35.1,127.1"));
        assertEquals("다른 코스 범위(AI 창구)로 와도 처음 것 그대로 - 민주지산이 페이지 · 💬 에서 달랐음", "35.1,127.1", SafetyServlet.heads("시험산-PC360", "36.0,128.0"));
        assertEquals("35.1,127.1", SafetyServlet.heads("시험산-PC360"));
        assertNull("긴 열쇠는 받지 않음", SafetyServlet.heads("가".repeat(61)));
        assertNull(SafetyServlet.heads(null));
        JsonObject p = new JsonObject();
        p.addProperty("name", "백운산");
        assertEquals("백운산", SafetyServlet.headKey(p));
        p.addProperty("id", "백운산(포천)");
        assertEquals("백운산(포천)", SafetyServlet.headKey(p));
    }

    @Test
    public void 못_물은_시도가_있으면_없음이라_하지_않음() throws Exception {
        JsonObject raw = SafetyServlet.warn(new String(Files.readAllBytes(Paths.get("src/test/resources/safety/warn-status.json")), StandardCharsets.UTF_8));
        JsonObject sf = new JsonObject();
        sf.addProperty("sido", "경상남도");
        sf.add("warn", SafetyServlet.mark(raw, List.of("경상남도")));
        sf.addProperty("sidos_partial", true);
        String ko = NowBlock.block("가야산", sf, null, AT, false);
        assertTrue(ko, ko.contains("경상남도에는 특보 없음 - 들머리 일부 시 · 도는 확인하지 못함"));
        assertFalse(ko, ko.contains("발효 중인 특보 없음"));
        String en = NowBlock.block("Gayasan", sf, null, AT, true);
        assertTrue(en, en.contains("some trailhead provinces could not be checked"));
        assertTrue(McpMore.safetyText(sf, null).contains("에는 특보 없음 - 들머리 일부 시 · 도는 확인하지 못함"));
        assertFalse("다 받은 것이 아님 - 산 페이지는 담지 않음", NowBlock.fetch(() -> sf, () -> new JsonObject(), 1000).done());
        sf.remove("sidos_partial");
        assertTrue(NowBlock.fetch(() -> sf, () -> new JsonObject(), 1000).done());
        assertTrue(NowBlock.block("가야산", sf, null, AT, false).contains("경상남도에 발효 중인 특보 없음"));
    }

    @Test
    public void 들머리_몫은_따로() throws Exception {
        String sv = new String(Files.readAllBytes(Paths.get("src/main/java/com/gh/routefly/web/SafetyServlet.java")), StandardCharsets.UTF_8);
        assertTrue(sv.contains("OutQuota.of(\"region-heads\", 3000, 3000)"));
        assertTrue("못 물은 것(상한 · 연결)은 받아 둔 것과 가름", sv.contains("if (r == null && !WxServlet.regionKnown(m[0], m[1])) partial = true;"));
        assertTrue(sv.contains("if (partial) out.addProperty(\"sidos_partial\", true);"));
    }
}
