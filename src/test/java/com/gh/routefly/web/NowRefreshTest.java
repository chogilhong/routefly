package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDateTime;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 🕒 열어 둔 산 페이지의 지금 칸이 저절로 바뀜(2027-01-01 홍TV님 "권하는대로 하자" - 웹소켓 대신 화면이 보일 때 5분마다 /api/now). */
public class NowRefreshTest {

    private static String read(String path) throws Exception {
        return new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8).replace("\r", "");
    }

    @Test
    public void 산_찾기와_답() throws Exception {
        JsonArray hundred = JsonParser.parseString(read("src/main/webapp/data/mountains100.json")).getAsJsonObject().getAsJsonArray("peaks");
        JsonArray more = JsonParser.parseString(read("src/main/webapp/data/mountains-more.json")).getAsJsonObject().getAsJsonArray("peaks");
        JsonArray all = MountainServlet.plusMore(hundred, more);
        JsonObject ji = NowServlet.find(all, "지리산", false);
        assertNotNull("한국어 산 페이지 주소(/m/지리산)와 같이 찾음", ji);
        assertSame("영어 산 페이지 주소(/en/m/jirisan)와 같이 찾음", ji, NowServlet.find(all, "jirisan", true));
        assertNull(NowServlet.find(all, "없는산", false));
        String moreId = more.get(0).getAsJsonObject().get("id").getAsString();
        assertNotNull("이름난 산은 한국어만", NowServlet.find(all, moreId, false));
        assertNull(NowServlet.find(all, moreId, true));

        JsonObject rain = JsonParser.parseString("{\"rain\":{\"tm\":\"11:20\",\"count\":0,\"rain\":[]}}").getAsJsonObject();
        LocalDateTime now = LocalDateTime.of(2027, 1, 1, 12, 0);
        JsonObject ko = NowServlet.answer(ji, new NowBlock.Got(rain, null, false), now, false);
        assertTrue(ko.get("html").getAsString().startsWith("<section id=\"now\"><h2>🕒 지금 지리산</h2>"));
        assertTrue("열어 두면 저절로 바뀐다고 밝힘", ko.get("html").getAsString().contains("(화면을 열어 두면 5분마다 저절로 새로 받음)"));
        assertFalse(ko.get("done").getAsBoolean());
        JsonObject en = NowServlet.answer(ji, new NowBlock.Got(rain, null, true), now, true);
        assertTrue(en.get("html").getAsString().startsWith("<section id=\"now\"><h2>🕒 Now at Jirisan</h2>"));
        assertTrue(en.get("html").getAsString().contains("(refreshes itself every 5 minutes while this page is open)"));
        assertFalse("줄이 없으면 html 없음", NowServlet.answer(ji, new NowBlock.Got(null, null, true), now, false).has("html"));

        assertTrue("/api 라 요청 제한을 받음", SecurityFilter.limited("/api/now"));
        // 한 · 영 한 벌 mountain-both.js(2027-01-02 마4) - 뿌리는 <html lang> 으로 ../ · ../../, 영어는 en=1
        for (String[] f : new String[][] {{"src/main/webapp/js/mountain-both.js", "ROOT + \"api/now?\" + L(\"\", \"en=1&\") + \"m=\""}}) {
            String js = read(f[0]);
            assertTrue(f[0], js.contains("fetch(" + f[1] + " + encodeURIComponent(key)).then(") && js.contains("ROOT = EN ? \"../../\" : \"../\""));
            assertTrue("두 페이지가 붙임", read("src/main/java/com/gh/routefly/web/MountainServlet.java").contains("AssetVersion.of(\"js/mountain-both.js\")") && read("src/main/java/com/gh/routefly/web/MountainEn.java").contains("AssetVersion.of(\"js/mountain-both.js\")"));
            assertTrue("창이 숨어 있으면 묻지 않음 · 5분", js.contains("if (document.hidden || Date.now() - last < EVERY) return;") && js.contains("var EVERY = 5 * 60000"));
            assertTrue("서버 글이 지금 칸일 때만 바꿔 끼움", js.contains("if (!sec || sec.id !== \"now\") return;"));
            assertTrue("PC-354: 칸이 있으면 다 받은 글일 때만", js.contains("if (old && !j.done) {"));
        }
    }
}
