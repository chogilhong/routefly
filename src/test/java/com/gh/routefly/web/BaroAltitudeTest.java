package com.gh.routefly.web;

import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 기압 높이(2026-12-23 홍TV님 "기압계도 진행해" - 등산 시계처럼 높이를 기압계로): 앱 RfBaroPlugin(기압 센서) → hike.js 가 기록 점마다 p[5] 기압 →
 * 끝낼 때 RF.baroEle 가 코스 지형 높이(없으면 GPS)로 맞춰 높이로(셈은 course-kit.test.js). 브라우저 · 옛 앱 · 기압계 없는 폰은 그대로.
 * 앱 자바는 클라우드에서 빌드하지 않아 글로 봄 - 실제 빌드 · 설치는 홍TV님 PC(app/README.md).
 */
public class BaroAltitudeTest {

    private static String read(String p) throws Exception { return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8).replace("\r\n", "\n"); }   // PC 는 autocrlf 라 CRLF(PC-226)

    @Test
    public void 앱_기압계에서_기록_높이까지() throws Exception {
        String plug = read("app/android/app/src/main/java/kr/routefly/app/RfBaroPlugin.java");
        assertTrue("기압 센서 · 1초", plug.contains("Sensor.TYPE_PRESSURE") && plug.contains("registerListener(this, sensor, 1_000_000, 5_000_000)"));
        assertTrue("start · read · stop", plug.contains("public void start(PluginCall call)") && plug.contains("public void read(PluginCall call)") && plug.contains("public void stop(PluginCall call)"));
        assertTrue("땅 위 기압만 · 30초 안 값만", plug.contains("v > 300 && v < 1100") && plug.contains("age <= FRESH_MS"));
        assertTrue("앱에 등록", read("app/android/app/src/main/java/kr/routefly/app/MainActivity.java").contains("registerPlugin(RfBaroPlugin.class);"));
        String hike = read("src/main/webapp/js/hike.js");
        assertTrue("기록 시작 · 끝에 켜고 끔", hike.contains("var BARO = plugin(\"RfBaro\");") && hike.contains("bgStopAll();\n        baroStart();") && hike.contains("bgStopAll();   // 화면을 벗어났다 온 산행의 옛 감시 · 알림도\n        baroStop();"));
        assertTrue("점마다 기압", hike.contains("if (!hike.sim && hike.hpa != null && Math.abs(Date.now() - (hike.hpaT || 0)) < 30000) pt.push(Math.round(hike.hpa * 100) / 100);"));
        assertTrue("끝낼 때 높이로", hike.contains("var be = RF.baroEle(c, hike.track);") && hike.contains("rec.track = RF.fillTrackEle(c, be.track);") && hike.contains("RF.trackClimb(be.track)"));
        assertTrue("따라가기 kit 에 baroEle", read("src/main/webapp/js/kit-hike.js").contains("function baroEle("));
    }
}
