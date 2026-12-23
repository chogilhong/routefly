package com.gh.routefly.web;

import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 따라가기 걸은 길 기록(2026-12-23 홍TV님 송산 덕기봉 "GPX 가 이래?" - src/test/resources/track/songsan-20261220.gpx: 12:27 뒤 5분 동안 점이 없어 직선 두 개).
 * 걸은 길은 오차 30m(1분 뒤 50m) 넘는 위치를 말없이 버렸음 → 첫 점 뒤는 따라가기 화면과 같이 100m 까지(셈은 course-kit.test.js trackTake · cleanTrack).
 * 다음에 또 끊기면 GPX 로 까닭을 보게 - 점마다 오차(rf:acc), 받은 · 버린 위치 수(rf:record 의 drop).
 */
public class TrackAccuracyTest {

    @Test
    public void 받은_위치와_버린_위치를_기록에_센다() throws Exception {
        String hike = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/hike.js")), StandardCharsets.UTF_8);
        assertTrue("받은 위치 수", hike.contains("hike.drop.fix = (hike.drop.fix || 0) + 1;"));
        assertTrue("오차 100m 넘음", hike.contains("hike.drop.poor = (hike.drop.poor || 0) + 1; return;"));
        assertTrue("튐", hike.contains("hike.drop.jump = (hike.drop.jump || 0) + 1; return;"));
        assertTrue("기록에 안 넣은 까닭", hike.contains("hike.drop[r.why] = (hike.drop[r.why] || 0) + 1; return;"));
        assertTrue("이어 하는 산행도", hike.contains("drop: hike.drop || null,") && hike.contains("hike.drop = saved && saved.drop"));
        assertTrue("기록에 남김", hike.contains("rec.drop = RF.dropClean(hike.drop);"));
        String kit = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/kit-hike.js")), StandardCharsets.UTF_8);
        assertTrue("따라가기 kit 에 dropClean · 오차 100m", kit.contains("function dropClean(") && kit.contains("REC_ACC_MAX = 100"));
    }
}
