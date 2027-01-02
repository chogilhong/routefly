package com.gh.routefly.web;

import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 🛩 3D 비행 영상 다듬기(2027-01-02 발전 검토 다1, 홍TV님 "바로 작업해. 같이 운영에 올리게"): 넓은 화면에서 세로(쇼츠) · 가로 고르기(&tall=1 → 가운데 9:16) ·
 * 지나는 곳 자막(코스 지점 · 100대 명산 공식 높이) · 끝 카드(이름 · 거리 · 최고). 셈은 course-kit.test.js(videoCrop · videoTallUrl · videoCaps).
 */
public class VideoShortsTest {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8);
    }

    @Test
    public void 세로_자막_끝_카드() throws Exception {
        String app = read("src/main/webapp/js/app.js"), hike = read("src/main/webapp/js/hike.js"), trip = read("src/main/webapp/js/trip.js");
        assertTrue("세로 자르기", app.contains("crop = RF.videoCrop(src.width, src.height, VIDEO.tall)") && app.contains("g.drawImage(src, crop.sx, 0, crop.sw, src.height, 0, 0, W, H);"));
        assertTrue("자막", app.contains("caps = RF.videoCaps(c, f.peaks, f.elev, EN);") && app.contains("if (ending) drawEnd(fs); else drawCap(fs);"));
        assertTrue("끝 카드 2.5초 뒤 멈춤", app.contains("caps.filter(function (x) { return x.d >= c.total - 300; }).pop();") && app.contains("performance.now() - ending > 2500) { mr.stop(); return; }"));
        assertTrue("출처 줄은 끝 카드 위에도 늘", app.indexOf("if (ending) drawEnd(fs); else drawCap(fs);") < app.indexOf("lines.forEach(function (l, i) { g.fillText(l, 20,"));
        assertTrue("찍을 때 지도 배율(PC-465)", app.contains("map.setPixelRatio(RF.videoPixelRatio(box.clientWidth, box.clientHeight, window.devicePixelRatio, VIDEO.tall));"));
        assertTrue("세로 출처 줄 글자는 높이로(PC-466)", app.contains("var CS = W < H ? Math.max(16, Math.round(H / 80)) : Math.max(16, Math.round(W / 70));") && app.contains("var lines = wrapText(g, credit, W - 40, CS);"));
        for (String js : new String[] {hike, trip})
            assertTrue("넓은 화면만 고름", js.contains("window.innerWidth <= window.innerHeight") && js.contains("▯ 세로(쇼츠)") && js.contains("RF.videoTallUrl(f.url)"));
    }
}
