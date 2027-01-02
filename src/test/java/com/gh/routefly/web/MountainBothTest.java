package com.gh.routefly.web;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/**
 * 두 벌 정리 1단계(2027-01-02 발전 검토 마4, 홍TV님 "두 벌 정리 시작"): 산 페이지 한 · 영에 같은 셈으로 두 벌 있던 🧗 가장 가파른 코스 표시 ·
 * ⛑️ 안전 칸 · 🕒 지금 칸 새 글을 js/mountain-both.js 한 곳으로. 두 페이지 파일에는 다시 생기지 않게.
 */
public class MountainBothTest {

    private static String read(String p) throws Exception {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8);
    }

    @Test
    public void 한_영_한_벌() throws Exception {
        String both = read("src/main/webapp/js/mountain-both.js");
        assertTrue("말 · 뿌리는 <html lang> 으로", both.contains("var EN = document.documentElement.lang === \"en\", ROOT = EN ? \"../../\" : \"../\";"));
        assertTrue("🌤 날씨 칸(2단계) - 한 · 영 같은 칸, 영어 주말 날씨도 같은 날짜 이름표", both.contains("out.appendChild(RF.wxTable(RF.wxCols(wx.hours, day, EN, 24), EN));")
                && both.contains("window.RFMountain = { dayLabelEn: dayLabelEn };") && both.contains("window.RFMountain.dayLabelEn(d, today)"));
        assertTrue(both.contains("L(\"🧗 가장 가파른 코스\", \"🧗 Steepest trail\")") && both.contains("window.RF.safetyRender(ul, er, j, EN, 3);") && both.contains("setInterval(pull, 30000);"));
        for (String f : new String[] {"mountain.js", "mountain-en.js"}) {
            String js = read("src/main/webapp/js/" + f);
            assertFalse(f + " - 두 벌로 다시 생기지 않게", js.contains("stList.insertBefore") || js.contains("api/safety?") || js.contains("api/now?") || js.contains("keepGear")
                    || js.contains("api/wx?") || js.contains("function sunLine") || js.contains("RF.wxTable(")   // 🌤 날씨 칸도(2단계)
                    || js.contains("mSearch.addEventListener") || js.contains("rf-fly-back") || js.contains("RF.easyOk(") || js.contains("knps-close") || js.contains("RF.sunriseStart(") || js.contains("api/weekend"));   // 3단계
        }
        // 두 페이지 모두 붙이고, 페이지 파일보다 먼저 · 오프라인 저장에도
        String ko = read("src/main/java/com/gh/routefly/web/MountainServlet.java"), en = read("src/main/java/com/gh/routefly/web/MountainEn.java");
        assertTrue(ko.indexOf("AssetVersion.of(\"js/mountain-both.js\")") > 0 && ko.indexOf("AssetVersion.of(\"js/mountain-both.js\")") < ko.indexOf("AssetVersion.of(\"js/mountain.js\")"));
        assertTrue(en.indexOf("AssetVersion.of(\"js/mountain-both.js\")") > 0 && en.indexOf("AssetVersion.of(\"js/mountain-both.js\")") < en.indexOf("AssetVersion.of(\"js/mountain-en.js\")"));
        assertTrue(read("src/main/webapp/js/course-kit.js").contains("rel + \"/js/\" + script, rel + \"/js/mountain-both.js\","));
        assertTrue("kit-m.js 가 이 파일이 쓰는 RF 함수도", read("tools/kit-split/split.js").contains("\"js/mountain-both.js\""));
    }
}
