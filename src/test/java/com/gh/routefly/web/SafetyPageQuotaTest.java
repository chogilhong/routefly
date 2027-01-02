package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.List;

import org.junit.Test;

import com.google.gson.JsonObject;

/**
 * PC-361: 100대 명산을 차례로 처음부터 열면 앞 60곳 뒤로 특보 · 산불 줄이 통째로 없었음(done=true 로 담김, 운영 칠갑산도) -
 * 산 페이지 🕒 칸의 응급실 · 가운데 행정동 몫이 한 IPv4 몫(한 시간 · 하루 60번)이었기 때문.
 */
public class SafetyPageQuotaTest {

    private static final java.time.LocalDateTime AT = java.time.LocalDateTime.of(2026, 10, 18, 19, 0);

    @Test
    public void 산_페이지_몫은_한_주소가_아님() {
        long now = 1_800_000_000_000L;
        OutQuota q = new OutQuota("시험", 60, 3000);
        int page = 0, ip = 0;
        for (int i = 0; i < 400; i++) {
            if (q.allow(NowBlock.QUOTA_KEY, now)) page++;
            if (q.allow("203.0.113.9", now)) ip++;
        }
        assertEquals("산 페이지(서버가 고른 산만) - 한 시간 상한 없이 하루 1/2 안", 400, page);
        assertEquals("보통 주소는 그대로 60", 60, ip);
        assertTrue(OutQuota.SERVER.contains("heads") && OutQuota.SERVER.contains(OutQuota.MCP));
    }

    @Test
    public void 시도를_모르면_확인하지_못함() throws Exception {
        JsonObject raw = SafetyServlet.warn(new String(Files.readAllBytes(Paths.get("src/test/resources/safety/warn-status.json")), StandardCharsets.UTF_8));
        JsonObject sf = new JsonObject();
        sf.add("warn", SafetyServlet.mark(raw, List.of()));   // 응급실 · 행정동을 못 물음 - sido 없음
        String ko = NowBlock.block("칠갑산", sf, null, AT, false);
        assertTrue(ko, ko.contains("기상특보: 지금 확인하지 못함(기상청 특보 화면에서 확인)"));
        assertTrue(NowBlock.block("Chilgapsan", sf, null, AT, true).contains("could not be checked just now"));
        assertTrue(McpMore.safetyText(sf, null).contains("이 산 시도를 지금 확인하지 못함"));
        assertFalse("그 페이지는 담지 않음", NowBlock.fetch(() -> sf, () -> new JsonObject(), 1000).done());
        JsonObject none = new JsonObject();
        none.addProperty("success", true);
        assertTrue("특보를 못 받아도 확인하지 못함", NowBlock.block("칠갑산", none, null, AT, false).contains("지금 확인하지 못함"));
        assertFalse(NowBlock.fetch(() -> none, () -> new JsonObject(), 1000).done());
        JsonObject off = new JsonObject();
        off.addProperty("unavailable", true);   // 키가 없는 개발 PC - 전처럼 줄 없음 · 담음
        assertTrue(NowBlock.fetch(() -> off, () -> new JsonObject(), 1000).done());
        sf.addProperty("sido", "충청남도");
        assertTrue(NowBlock.block("칠갑산", sf, null, AT, false).contains("충청남도에 발효 중인 특보 없음"));
        assertTrue(NowBlock.fetch(() -> sf, () -> new JsonObject(), 1000).done());
    }

    @Test
    public void 가운데를_몰라도_들머리_시도로() throws Exception {
        String sv = new String(Files.readAllBytes(Paths.get("src/main/java/com/gh/routefly/web/SafetyServlet.java")), StandardCharsets.UTF_8);
        assertTrue(sv.contains("String sido = mid != null ? mid : sidos.isEmpty() ? null : sidos.get(0);"));
        String oq = new String(Files.readAllBytes(Paths.get("src/main/java/com/gh/routefly/web/OutQuota.java")), StandardCharsets.UTF_8);
        assertTrue("주소 몫에 막혀도 하루 한 번 로그", oq.contains("하루 몫 {} 번 - 오늘은 기억에 있는 답만\", tag, mcp ? ip"));
    }
}
