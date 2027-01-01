package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDateTime;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/** 🕒 영어 산 페이지 "Now at ○○" 글 칸(2027-01-01 홍TV님 "영어 산 페이지에도 지금 칸 넣어줘") - 한국어 칸과 같은 값 · 시각, 영어 말. 받은 실제 응답으로 봄. */
public class NowBlockEnTest {

    private static String read(String res) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/test/resources/" + res)), StandardCharsets.UTF_8);
    }

    @Test
    public void 영어_지금_칸() throws Exception {
        JsonObject sf = new JsonObject();
        sf.addProperty("sido", "서울특별시");
        sf.add("fire", SafetyServlet.pickFire(SafetyServlet.fire(read("safety/fire-sido.json")), "서울특별시"));
        sf.add("warn", SafetyServlet.mark(SafetyServlet.warn(read("safety/warn-status.json")), java.util.List.of("서울특별시")));
        sf.add("rain", JsonParser.parseString("{\"tm\":\"11:20\",\"seen\":9,\"count\":2,\"max\":4.5,\"rain\":[{\"km\":3.2,\"dir\":\"북동\",\"mmh\":1.0}]}"));
        JsonObject wx = JsonParser.parseString(read("wx/wx-baekdam.json")).getAsJsonObject();
        String b = NowBlock.block("Seoraksan", sf, wx, LocalDateTime.of(2026, 11, 24, 11, 30), true);
        assertTrue(b, b.startsWith("<section id=\"now\"><h2>🕒 Now at Seoraksan</h2><p class=\"dim\">Written from KMA · Korea Forest Service values the routefly server held at 2026-11-24 11:30 KST"));
        assertTrue(b, b.contains("<li><span>Weather warnings (KMA): "));
        assertTrue(b, b.contains(" issued)</span></li>"));
        assertTrue(b, b.contains("<li><span>Rain radar (stations within 15 km of the summit): 2 spots with rain · nearest NE 3.2 km · strongest moderate rain (4.5 mm/h) (2026-11-24 11:20 observed)</span></li>"));
        assertTrue(b, b.contains("<li><span>Wildfire risk (Korea Forest Service): Low · mean index 12 (analysed 2026-10-18 17:00)</span></li>"));
        assertTrue(b, b.contains("<li><span>Summit weather today 11-24 (Tue): "));
        assertTrue(b, b.contains("<li><span>Summit weather tomorrow 11-25 (Wed): Clear · low -12°C · high -2°C"));
        assertTrue(b, b.contains("(KMA short-range forecast issued 2026-11-24 11:00)</span></li>"));
        assertTrue(b, b.contains("<li><span>Air quality (AirKorea): PM10 Good · PM2.5 Good (2026-11-24 13:00 measured)</span></li>"));
        assertFalse("한글 고유 이름(시도 · 측정소)은 영어 칸에 안 씀", b.matches("(?s).*[가-힣].*"));
        assertEquals("Strong wind advisory", NowBlock.warnEn("강풍주의보"));
        assertEquals("Heavy snow warning", NowBlock.warnEn("대설경보"));
        assertEquals("모르는 것은 그대로", "안개특보", NowBlock.warnEn("안개특보"));
    }

    @Test
    public void 영어_산_페이지_날씨_칸_앞() {
        JsonObject gaya = JsonParser.parseString("{\"id\":\"가야산\",\"name\":\"가야산\",\"summit\":\"칠불봉\",\"lat\":35.822544,\"lon\":128.122849,\"elev\":1433}").getAsJsonObject();
        String html = MountainEn.page(gaya, new java.util.ArrayList<>(), new java.util.ArrayList<>(), null, "https://routefly.kr/routefly");
        assertTrue("넣을 자리(Weather 칸)가 영어 산 페이지에 있음", html.contains(NowBlock.ANCHOR));
        JsonObject sf = JsonParser.parseString("{\"rain\":{\"tm\":\"11:20\",\"count\":0,\"rain\":[]}}").getAsJsonObject();
        String out = NowBlock.insert(html, "Gayasan", new NowBlock.Got(sf, null, true), LocalDateTime.of(2027, 1, 1, 12, 0), true);
        assertTrue(out, out.contains("<h2>🕒 Now at Gayasan</h2>") && out.contains("no rain (2027-01-01 11:20 observed)") && out.contains("</section>" + NowBlock.ANCHOR));
    }
}
