package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDateTime;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 🕒 산 페이지 "지금 ○○산" 글 칸(2027-01-01 홍TV님 "모든 산에 해야겠지") - 검색 · AI 가 읽는 글에 받은 시각과 함께. 받은 실제 응답으로 봄. */
public class NowBlockTest {

    private static String read(String res) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/test/resources/" + res)), StandardCharsets.UTF_8);
    }

    private static JsonObject safety(String sido) throws Exception {
        JsonObject sf = new JsonObject();
        sf.addProperty("sido", sido);
        sf.add("fire", SafetyServlet.pickFire(SafetyServlet.fire(read("safety/fire-sido.json")), sido));
        sf.add("warn", SafetyServlet.mark(SafetyServlet.warn(read("safety/warn-status.json")), java.util.List.of(sido)));
        sf.add("rain", JsonParser.parseString("{\"tm\":\"11:20\",\"seen\":9,\"count\":2,\"max\":4.5,\"rain\":[{\"km\":3.2,\"dir\":\"북동\",\"mmh\":1.0}]}"));
        return sf;
    }

    @Test
    public void 지금_산_글_칸() throws Exception {
        JsonObject wx = JsonParser.parseString(read("wx/wx-baekdam.json")).getAsJsonObject();
        LocalDateTime now = LocalDateTime.of(2026, 11, 24, 11, 30);
        String b = NowBlock.block("설악산", safety("서울특별시"), wx, now, false);
        assertTrue(b, b.startsWith("<section id=\"now\"><h2>🕒 지금 설악산</h2><p class=\"dim\">2026-11-24 11:30 에 routefly 서버가 받아 둔"));
        assertTrue(b, b.contains("<li><span>기상특보: 서울특별시에 "));
        assertTrue(b, b.contains(" 발표)</span></li>"));
        assertTrue(b, b.contains("<li><span>레이더 비(정상 15km 안 관측 지점): 2곳에서 비 · 가까운 곳 북동쪽 3.2km · 가장 센 곳 보통 비(시간당 4.5mm) (2026-11-24 11:20 관측)</span></li>"));
        assertTrue(b, b.contains("<li><span>산불위험(산림청): 낮음 - 서울특별시 평균 지수 12 (2026-10-18 17시 분석)</span></li>"));
        assertTrue(b, b.contains("<li><span>정상 날씨 오늘 11-24(화): "));
        assertTrue(b, b.contains("<li><span>정상 날씨 내일 11-25(수): 맑음 · 최저 -12°C · 최고 -2°C"));
        assertTrue("예보 발표 시각", b.contains("(기상청 단기예보 2026-11-24 11:00 발표)</span></li>"));
        assertTrue(b, b.contains("<li><span>미세먼지: 미세먼지 좋음 · 초미세먼지 좋음 - 간성읍 측정소 (2026-11-24 13:00 측정)</span></li>"));

        JsonObject noSido = safety("서울특별시");
        noSido.remove("sido");
        String ns = NowBlock.block("설악산", noSido, null, now, false);
        assertTrue("내 시도를 모르면 \"특보 없음\" 이라 하지 않고 확인하지 못함(PC-361)", ns.contains("기상특보: 지금 확인하지 못함") && !ns.contains("특보 없음"));
        assertNull("받은 것이 없으면 칸 없음", NowBlock.block("설악산", new JsonObject(), null, now, false));
        assertEquals("자정 무렵은 어제 관측", "2026-12-31 23:50", NowBlock.clock("23:50", LocalDateTime.of(2027, 1, 1, 0, 5)));
        assertEquals(" (2027-01-01 10:00 발표)", NowBlock.tm("202701011000", "발표"));
    }

    @Test
    public void 날씨_칸_앞에_넣음() throws Exception {
        JsonObject gaya = JsonParser.parseString("{\"id\":\"가야산\",\"name\":\"가야산\",\"summit\":\"칠불봉\",\"lat\":35.822544,\"lon\":128.122849,\"elev\":1433}").getAsJsonObject();
        String html = MountainServlet.page(gaya, new java.util.ArrayList<>(), new java.util.ArrayList<>(), null, "https://routefly.kr/routefly", 1);
        assertTrue("넣을 자리(날씨 칸)가 산 페이지에 있음", html.contains(NowBlock.ANCHOR));
        String out = NowBlock.put(html, "<section id=\"now\">X</section>");
        assertTrue(out.contains("<section id=\"now\">X</section>" + NowBlock.ANCHOR));
        assertEquals("칸이 없으면 그대로", html, NowBlock.put(html, null));
        assertEquals("받은 것이 없으면 그대로", html, NowBlock.insert(html, "가야산", new NowBlock.Got(null, null, false), LocalDateTime.now(), false));
        assertEquals(html, NowBlock.insert(html, "가야산", null, LocalDateTime.now(), false));
        // 기다림 위 끝(PC-347): 늦은 쪽은 빼고 받은 줄만, 다 받지 못했으면 done=false(그 페이지는 담지 않음)
        JsonObject fast = safety("서울특별시");
        long t0 = System.currentTimeMillis();
        NowBlock.Got g = NowBlock.fetch(() -> fast, () -> { sleep(3000); return new JsonObject(); }, 300);
        assertTrue("느린 쪽을 기다리지 않음", System.currentTimeMillis() - t0 < 2000);
        assertEquals(fast, g.safety());
        assertNull(g.wx());
        assertFalse(g.done());
        assertTrue(NowBlock.insert(html, "가야산", g, LocalDateTime.now(), false).contains("<section id=\"now\">"));
        NowBlock.Got all = NowBlock.fetch(() -> fast, JsonObject::new, 2000);
        assertTrue("둘 다 받으면 done", all.done());
        assertFalse("실패는 다 받은 것이 아님", NowBlock.fetch(() -> fast, () -> { throw new IllegalStateException(); }, 2000).done());
    }

    @Test
    public void 한국어_산_페이지가_부름() throws Exception {
        String src = new String(Files.readAllBytes(Paths.get("src/main/java/com/gh/routefly/web/MountainServlet.java")), StandardCharsets.UTF_8).replace("\r", "");   // PC 는 줄 끝이 CRLF(PC-349)
        assertEquals("한국어 · 영어 페이지마다 코스를 읽은 것 · 못 읽은 것", 4, src.split("NowBlock\\.insert\\(", -1).length - 1);
        assertTrue("바깥 자료는 기다림 위 끝을 둔 fetch 로", src.contains("NowBlock.fetch(lat, lon, SafetyServlet.heads(SafetyServlet.headKey(peak), more(courses)))"));
        assertTrue("다 못 받은 페이지는 담지 않음", src.contains("full[0] = now.done()") && src.contains("h -> full[0]"));
        assertEquals("다 못 받은 페이지는 브라우저에도 안 남김 - 한국어 · 영어", 2, src.split("sendNow\\(req, resp, html, full\\[0\\]\\)", -1).length - 1);
        assertTrue(src.contains("if (full) { sendHtml(req, resp, html); return; }\n        resp.setHeader(\"Cache-Control\", \"no-store\");"));
        // PC-348: 일꾼이 처음부터 여럿이어야 산 여러 곳을 함께 열어도 기다림 안에 받음
        for (java.util.concurrent.ThreadPoolExecutor p : new java.util.concurrent.ThreadPoolExecutor[] {NowBlock.SAFE_POOL, NowBlock.WX_POOL}) {
            assertEquals(NowBlock.WORKERS, p.getCorePoolSize());
            assertTrue(p.allowsCoreThreadTimeOut());
        }
        assertTrue(NowBlock.WORKERS >= 8);
        assertNotSame("PC-351: 안전 · 날씨 일꾼은 따로", NowBlock.SAFE_POOL, NowBlock.WX_POOL);
        // 날씨가 느려 날씨 일꾼이 다 차도 안전 값은 기다림 안에
        java.util.List<java.util.concurrent.CompletableFuture<?>> slow = new java.util.ArrayList<>();
        for (int i = 0; i < NowBlock.WORKERS; i++) slow.add(java.util.concurrent.CompletableFuture.runAsync(() -> sleep(1500), NowBlock.WX_POOL));
        JsonObject safe = new JsonObject();
        NowBlock.Got busy = NowBlock.fetch(() -> safe, JsonObject::new, 500);
        assertSame("날씨 일꾼이 다 차도 안전 값은 받음", safe, busy.safety());
        for (java.util.concurrent.CompletableFuture<?> f : slow) f.join();
        java.util.List<NowBlock.Got> gs = java.util.Collections.synchronizedList(new java.util.ArrayList<>());
        Thread[] ts = new Thread[4];
        for (int i = 0; i < ts.length; i++) (ts[i] = new Thread(() -> gs.add(NowBlock.fetch(() -> { sleep(300); return unavailable(); }, () -> { sleep(300); return new JsonObject(); }, 1500)))).start();
        for (Thread th : ts) th.join();
        assertTrue("네 페이지를 함께 만들어도 모두 기다림 안에", gs.stream().allMatch(NowBlock.Got::done));
    }

    private static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }

    /** 키 없는 안전 답(특보를 묻지 않음 - 다 받은 것으로 침). */
    private static JsonObject unavailable() {
        JsonObject o = new JsonObject();
        o.addProperty("unavailable", true);
        return o;
    }
}
