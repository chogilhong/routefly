package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.zip.GZIPInputStream;

import org.junit.Test;

/**
 * 점검 19차(2026-12-26 홍TV님 "코드 정합성, 버그 찾아 수정하기, 해킹대비 보안 강화, 화면 개선, 기능 개선, 속도 개선, api 호출 최소화 … 점검해 보자" → "전부 고쳐").
 * 문서 docs/review-19-2026-12-26.md. 따라가기 기록 셈(RF.orphanRecord · RF.mergeLost)은 course-kit.test.js.
 */
public class Checkup19Test {

    private static String read(String p) throws Exception {
        return Files.readString(Path.of(p), StandardCharsets.UTF_8).replace("\r", "");   // PC(윈도) 는 CRLF - 여러 줄 견주기가 깨졌음(PC-323)
    }

    private static Object tide(String name, Class<?>[] types, Object... args) throws Exception {
        Method m = com.gh.routefly.tidefly.TideflyServlet.class.getDeclaredMethod(name, types);
        m.setAccessible(true);
        return m.invoke(null, args);
    }

    /** 1단계 - 버그: 끝내지 못한 산행 · 기록 200개 · 올리기 겹침 · 큰 응답 · 500 화면 · 누르는 자리. */
    @Test
    public void 단계1_버그() throws Exception {
        String hj = read("src/main/webapp/js/hike.js");
        // H1: 하루 지난 끝내지 못한 산행을 말없이 지웠음 → 내 기록에 "끝내지 않음"
        assertTrue("H1 지우기 전에 살림", hj.contains("var rec = RF.orphanRecord(k.slice(8), v, tr, nt);") || hj.contains("RF.orphanRecord(k.slice(8), v,"));
        assertTrue("H1 기록을 읽은 뒤 내 기록으로", hj.contains("function rescueOrphans() {") && hj.contains("rescueOrphans();   // 하루 지난 끝내지 못한 산행"));
        assertTrue("H1 저장분에 이름 · 종류", hj.contains("name: c.course.name, kind: c.course.kind }));"));
        assertTrue("H1 3시간 지난 산행은 물음", hj.contains("staleHike = { id: act, name: sv.name || \"\", later: act + \"@\" + sv.t };") && hj.contains("{ ok: T(\"열기\", \"Open\"), cancel: T(\"나중에\", \"Later\") }"));
        assertTrue("H1 나중에 를 누른 저장분은 다시 묻지 않음(PC-324)", hj.contains("localStorage.getItem(\"rf-later-hike\") !== act + \"@\" + sv.t") && hj.contains("localStorage.setItem(\"rf-later-hike\", staleHike.later)"));
        // H2 · H3: 30개 넘으면 오래된 기록이 말없이 빠졌음 → 200개, 백업 불러오기는 빠질 수를 먼저 알림
        assertTrue("H2 200개", hj.contains("REC_MAX = 200"));
        assertTrue("H3 빠지는 수를 알림", hj.contains("RF.mergeLost(records(), o.records, REC_MAX)"));
        assertTrue("방침도 200개", read("src/main/webapp/privacy.html").contains("최근 200개") && read("src/main/webapp/privacy-en.html").contains("latest 200"));
        assertTrue("myRecords 합치기도 200", read("src/main/webapp/js/course-kit.js").contains("mergeRecords(list, ls, 200)"));

        // S4: 같은 초에 둘이 올리면 null(올리기 실패) → -2 ~ -9
        File dir = Files.createTempDirectory("rf19").toFile();
        try {
            List<double[]> pts = new ArrayList<>();
            for (int i = 0; i < 30; i++) pts.add(new double[] {37.6 + i * 0.0005, 126.98 + i * 0.0005, 100 + i});
            CourseMakers makers = new CourseMakers(new File(dir, "makers.json").toPath());
            long now = java.time.ZonedDateTime.of(2026, 12, 26, 10, 0, 0, 0, java.time.ZoneId.of("Asia/Seoul")).toInstant().toEpochMilli();
            assertEquals("u-20261226-100000", CourseUploadServlet.save(dir, "가", "hike", pts, "", "", makers, now));
            assertEquals("u-20261226-100000-2", CourseUploadServlet.save(dir, "나", "hike", pts, "", "", makers, now));
            assertEquals("u-20261226-100000-3", CourseUploadServlet.save(dir, "다", "hike", pts, "", "", makers, now));
        } finally {
            try (var w = Files.walk(dir.toPath())) { w.sorted(java.util.Comparator.reverseOrder()).forEach(p -> p.toFile().delete()); }
        }

        // S1: 출조 바깥 응답 32MB 상한
        assertArrayEquals("abc".getBytes(), (byte[]) tide("capped", new Class<?>[] {java.io.InputStream.class}, new ByteArrayInputStream("abc".getBytes())));
        assertNull("넘으면 버림", tide("capped", new Class<?>[] {java.io.InputStream.class}, new ByteArrayInputStream(new byte[(32 << 20) + 1])));
        assertTrue(read("src/main/java/com/gh/routefly/tidefly/TideflyServlet.java").contains("BodyHandlers.ofInputStream()"));

        // S2: 500 · 예외도 우리 화면(톰캣 기본 오류 화면 · 내부 사정 없이)
        assertTrue(ServerErrorServlet.api("/routefly", "/routefly/api/course"));
        assertFalse(ServerErrorServlet.api("/routefly", "/routefly/m/설악산"));
        String page = ServerErrorServlet.page("/routefly");
        assertTrue(page.contains("href=\"/routefly/m/\"") && page.contains("noindex") && !page.contains("Exception"));
        String wx = read("src/main/webapp/WEB-INF/web.xml");
        assertTrue(wx.contains("<error-code>500</error-code>\n        <location>/server-error</location>") && wx.contains("<exception-type>java.lang.Throwable</exception-type>"));
        assertTrue("web.xml 은 6.0 그대로", wx.contains("version=\"6.0\""));

        // W1: 누르는 자리 44px
        String h = read("src/main/webapp/hike.html");
        assertTrue(h.contains("min-width:44px; height:44px;") && h.contains("#gpsLost .retry { margin-left:4px; min-height:44px;") && h.contains("#toiletRow { display:block; width:100%; min-height:44px;"));
    }

    /** 2단계 - 속도 · 호출 줄이기. */
    @Test
    public void 단계2_속도() throws Exception {
        String tf = read("src/main/java/com/gh/routefly/tidefly/TideflyServlet.java");
        // P1: 물때 하나만 빠져도 요청마다 목록을 다시 셌음 → 15초 담음
        assertTrue("P1", tf.contains("listAt = missing ? now - 45_000 : now;"));
        // P3: 보는 사람이 없어도 24시간 기상청에 물었음 → 3시간 쉬면 쉼
        long now = 1_800_000_000_000L;
        assertEquals(false, tide("idle", new Class<?>[] {long.class, long.class}, now - 3 * 3600_000L, now));
        assertEquals(true, tide("idle", new Class<?>[] {long.class, long.class}, now - 3 * 3600_000L - 1, now));
        assertTrue("P3 화면이 물을 때 깨움", tf.contains("lastAsk = now;") && tf.contains("if (key != null && !idle(lastAsk, System.currentTimeMillis())) warnings(key"));
        // P2: no-store 라 304 를 못 받았음
        assertTrue("P2", read("src/main/webapp/js/tidefly.js").contains("fetch('api/tidefly', { cache: 'no-cache' })"));
        // P4: 같은 열쇠 동시 요청은 바깥에 한 번
        String[][] once = {{"StaysServlet", "Flight.once(\"stays|\""}, {"PlaceServlet", "Flight.once(\"place|\""}, {"PetServlet", "Flight.once(\"pet|\""},
            {"TideServlet", "Flight.once(\"tide|\""}, {"FuelServlet", "Flight.once(\"fuel|\""}, {"FoodServlet", "Flight.once(\"food|\""}, {"WxServlet", "Flight.once(\"wx-region|\""},
            {"OgServlet", "Flight.once(\"og|\""}};
        for (String[] o : once) assertTrue("P4 · P7 " + o[0], read("src/main/java/com/gh/routefly/web/" + o[0] + ".java").contains(o[1]));
        assertTrue("P4 같이 받은 숙소 답을 서로 바꾸지 않음", read("src/main/java/com/gh/routefly/web/StaysServlet.java").contains("out = out.deepCopy();"));
        // P6: 담아 둔 산 페이지도 요청마다 SHA-256
        assertTrue("P6", read("src/main/java/com/gh/routefly/web/MountainServlet.java").contains("String tag = TAGS.computeIfAbsent(html, Json::etag);"));
        // P9: 3D 숙박 칸이 같은 들머리 api/wx 를 또 물었음
        String app = read("src/main/webapp/js/app.js");
        assertTrue("P9", app.contains("var wxP = wxMemo[wxK] = getJson(") && app.contains("var wxHad = wxMemo[start.lat.toFixed(4) + \",\" + start.lon.toFixed(4)];"));
        // W3: 타일 저장을 waitUntil 로
        String sw = read("src/main/webapp/sw.js");
        assertTrue("W3", sw.contains("if (e && e.waitUntil) e.waitUntil(put);") && sw.contains("cacheFirst(req, req.cache === \"no-store\" ? null : TILES, e)"));
        // W5: 도장 칸이 다시 읽힐 때마다 관찰자가 쌓였음
        assertTrue("W5", read("src/main/webapp/js/hike.js").contains("if (ro) ro.disconnect();\n            clearInterval(iv);"));
    }

    /** 3단계 - 보안 · 화면 · 정합성. */
    @Test
    public void 단계3_보안_화면() throws Exception {
        // S3: frame-src 가 없어 아무 https 칸이나
        assertTrue("S3", SecurityFilter.CSP.endsWith("; frame-src 'self'") && SecurityFilter.CSP_ADS.contains("frame-src 'self' " + SecurityFilter.ADS_FRAME)
                && SecurityFilter.CSP_TOOLS.contains("frame-src 'self' https: http://postcode.map.kakao.com"));
        // S5: 드론 필기 문항 페이지가 요청 제한 밖
        assertTrue("S5", SecurityFilter.limited("/drone-quiz/1"));
        // S6: 운영자 쿠키 2년 → 90일
        assertEquals("S6", 90 * 24 * 3600, StatsServlet.OWNER_MAX_AGE);
        assertTrue(read("src/main/java/com/gh/routefly/web/StatsServlet.java").contains("\"; Max-Age=\" + OWNER_MAX_AGE"));
        // S7: 보낸 값을 오류 글에 되돌렸음
        try {
            CourseQueries.parseBbox("1,2,<b>x</b>,4");
            fail();
        } catch (IllegalArgumentException e) {
            assertFalse("S7", e.getMessage().contains("<b>"));
        }
        // S8: 4xx 도 쉬기에 셌음
        assertTrue("S8", read("src/main/java/com/gh/routefly/web/OpenApi.java").contains("if (code >= 400 && code < 500) return null;"));
        // W2 · W4 · W6
        assertTrue("W2 더보기 창 Tab 가둠", read("src/main/webapp/js/nav.js").contains("if (e.key !== \"Tab\") return;"));
        assertTrue("W4 끌기는 한 프레임에 한 번", read("src/main/webapp/js/studio.js").contains("if (!dragDraw) dragDraw = requestAnimationFrame(function () {"));
        String sw = read("src/main/webapp/sw.js");
        assertTrue("W6 운영자 주소를 /api 보다 먼저", sw.indexOf("if (isStats(url)) return;") < sw.indexOf("if (url.indexOf(\"/api/\") >= 0) { e.respondWith(networkFirst(e, API)); return; }"));
        // C2: 뺀 광고 영상을 넣는다는 옛 주석
        for (String f : new String[] {"MountainServlet", "MountainEn", "Ads"})
            assertFalse("C2 " + f, read("src/main/java/com/gh/routefly/web/" + f + ".java").contains("비어 있던 오른쪽은 routefly 광고 영상"));
        // C3: 3D 화면만 경도 · 위도 차례 bearingOf
        String app = read("src/main/webapp/js/app.js");
        assertTrue("C3", !app.contains("function bearingOf(") && app.contains("RF.bearingOf(cur.lat[0], cur.lon[0], cur.lat[n], cur.lon[n])"));
        // C4: 안에서만 쓰는 내보내기
        String kit = read("src/main/webapp/js/course-kit.js");
        for (String n : new String[] {"GRID_DEG", "JUNCTION", "SPOT_ZOOM", "dayYmd", "recentPages", "savedPages", "textScale", "trackWalk"})
            assertFalse("C4 " + n, kit.contains(" " + n + ": " + n + ",") || kit.contains(" " + n + ": " + n + " "));
        // P8: 통계 파일 쓰기는 잠금 밖 · 접속 기록 404 다듬기도 잠금 밖
        String st = read("src/main/java/com/gh/routefly/web/Stats.java");
        assertTrue("P8", st.contains("    static void save() {\n        synchronized (WRITE) {") && st.contains("synchronized (Stats.class) { dirty = true; }"));
        assertTrue("P8 Access", read("src/main/java/com/gh/routefly/web/Access.java").contains("    static void status(String path, int code, long now) {"));
    }

    /** P5: 큰 응답의 압축본은 한 번만 만듦(같은 내용이면 같은 배열), 작은 것은 담지 않음. */
    @Test
    public void 단계3_압축_한_번() throws Exception {
        byte[] big = new byte[64 * 1024];
        for (int i = 0; i < big.length; i++) big[i] = (byte) ('a' + i % 23);
        byte[] a = GzipFilter.zipped(big), b = GzipFilter.zipped(big.clone());
        assertSame("같은 내용은 담아 둔 것", a, b);
        try (GZIPInputStream in = new GZIPInputStream(new ByteArrayInputStream(a))) {
            assertArrayEquals(big, in.readAllBytes());
        }
        byte[] small = "{\"x\":1}".repeat(200).getBytes();
        assertNotSame("작은 것은 그때그때", GzipFilter.zipped(small), GzipFilter.zipped(small));
    }
}
