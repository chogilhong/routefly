package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.time.LocalDateTime;
import java.util.List;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * ⛑ 산행 안전 카드 한 벌(2027-01-02 홍TV님 "세 곳 한꺼번에" - Google AI Studio 화면처럼 맨 위 판단 띠 · 칸 · 시간대별 표 · 갖고 갈 것, 값은 받은 것만).
 * 산 페이지 🕒 칸(NowBlock) · AI 창구 hiking_safety 답 글 · 💬 물어보기(js/safe-card.js)가 같은 SafeCard 셈을 씀. 받은 실제 응답(백담 날씨 · 특보)으로 봄.
 */
public class SafeCardTest {

    private static String read(String res) throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/test/resources/" + res)), StandardCharsets.UTF_8);
    }

    static final LocalDateTime NOW = LocalDateTime.of(2026, 11, 24, 11, 30);

    private static JsonObject wx() throws Exception {
        return JsonParser.parseString(read("wx/wx-baekdam.json")).getAsJsonObject();
    }

    private static JsonObject safety(String mine) {
        return JsonParser.parseString("{\"sido\":\"강원특별자치도\",\"warn\":{\"tm\":\"202611241000\",\"lines\":[" + (mine == null ? "" : "{\"type\":\"" + mine + "\",\"mine\":true}")
                + "]},\"rain\":{\"tm\":\"11:20\",\"count\":0,\"rain\":[]},\"fire\":{\"level\":2}}").getAsJsonObject();
    }

    @Test
    public void 시간대별_체감온도() throws Exception {
        assertEquals("기상청 겨울철 체감온도 식", -15.7, SafeCard.feels(-7.0, 8.6), 0.05);
        assertNull("10°C 넘으면 체감 없음", SafeCard.feels(12.0, 8.0));
        assertNull("바람 4.8km/h 안 되면 없음", SafeCard.feels(-5.0, 1.0));
        List<SafeCard.Hour> hs = SafeCard.hours(wx().getAsJsonObject("weather"), NOW);
        assertEquals(SafeCard.HOURS_MAX, hs.size());
        assertEquals("첫 줄은 지금 다음 시각", LocalDateTime.of(2026, 11, 24, 12, 0), hs.get(0).at());
        assertEquals("그 뒤는 3시간마다", 15, hs.get(1).at().getHour());
        assertEquals("21시 뒤는 내일 낮", LocalDateTime.of(2026, 11, 25, 6, 0), hs.get(4).at());
        assertEquals("12 월 · 낮 실제 값", -7.0, hs.get(0).tmp(), 0.01);
        assertEquals("12시: 맑음 · -7°C(체감 -15.7°C) · 바람 8.6m/s · 강수확률 0%", SafeCard.hourText(hs.get(0), false).substring(SafeCard.hourText(hs.get(0), false).indexOf(" ") + 1));
    }

    @Test
    public void 갖고_갈_것은_받은_사실로만() throws Exception {
        List<SafeCard.Gear> g = SafeCard.gear(safety("대설주의보"), wx(), NOW, false);
        assertEquals("아이젠 · 스패츠", g.get(0).item());
        assertEquals("특보가 까닭", "대설 특보", g.get(0).why());
        assertTrue("영하 - 보온", g.stream().anyMatch(x -> x.item().startsWith("여벌 보온옷") && x.why().equals("최저 -12°C")));
        assertTrue("산불위험 높음", g.stream().anyMatch(x -> x.item().startsWith("라이터") && x.why().equals("산불위험 높음")));
        assertFalse("비 · 레이더 비가 없으면 우비 없음", g.stream().anyMatch(x -> x.item().startsWith("우비")));
        assertFalse("바람 14m/s 안 되면 바람막이 없음(기상청 강풍주의보 기준)", g.stream().anyMatch(x -> x.item().startsWith("바람막이")));
        assertEquals("늘 챙길 것 셋은 끝에, 까닭 없음", "헤드랜턴", g.get(g.size() - 1).item());
        assertNull(g.get(g.size() - 1).why());
        assertTrue("영하면 특보가 없어도 아이젠(길이 얼 수 있음)", SafeCard.gear(safety(null), wx(), NOW, false).get(0).why().startsWith("영하(최저 -12°C)"));
        assertTrue("강풍 특보", SafeCard.gear(safety("강풍주의보"), wx(), NOW, false).stream().anyMatch(x -> x.item().equals("바람막이 겉옷") && x.why().equals("강풍 특보")));
        List<SafeCard.Gear> none = SafeCard.gear(new JsonObject(), null, NOW, false);
        assertEquals("아무것도 못 받으면 늘 챙길 것만", 3, none.size());
        assertEquals("영어", "Crampons · gaiters", SafeCard.gear(safety("대설주의보"), wx(), NOW, true).get(0).item());
    }

    private static String mjsOf() throws Exception {
        return new String(Files.readAllBytes(Paths.get("src/main/webapp/js/mountain.js")), StandardCharsets.UTF_8);
    }

    @Test
    public void 세_곳이_같은_셈() throws Exception {
        String t = SafeCard.text(safety("대설주의보"), wx(), NOW);
        assertTrue(t, t.startsWith("- 정상 시간대별 날씨: 기상청 단기예보 "));
        assertTrue("시간 줄은 들여 씀 - 카드가 표로", t.contains("\n  11-24(화) 12시: 맑음 · -7°C(체감 -15.7°C) · 바람 8.6m/s · 강수확률 0%\n"));
        assertTrue(t.contains("- 갖고 갈 것: 받은 특보 · 예보 · 관측으로 고름\n  아이젠 · 스패츠 - 대설 특보\n"));
        assertFalse("칸 이름에 쌍점 없음(카드가 첫 쌍점으로 나눔)", t.lines().filter(l -> l.startsWith("- ")).anyMatch(l -> l.substring(0, l.indexOf(": ")).contains(":")));
        // 산 페이지 🕒 칸 - 판단 띠 · 칸 · 표 · 갖고 갈 것
        String b = NowBlock.block("설악산", safety("대설주의보"), wx(), NOW, false);
        assertTrue(b, b.contains("<ul class=\"wl sc\"><li class=\"scBan bad\"><span>기상특보: ⚠ "));
        assertTrue(b.contains("<li class=\"t-rain\"><span>레이더 비"));
        assertTrue("산불위험 높음은 붉은 칸", b.contains("<li class=\"t-fire bad\"><span>산불위험"));
        assertTrue(b.contains("<table class=\"scHours\"><caption>정상 시간대별 날씨</caption>"));
        assertTrue(b.contains("<tr><td>오늘 12시</td><td>맑음</td><td>-7°C<small>(-15.7°C)</small></td><td>8.6m/s</td><td>0%</td></tr>"));
        assertTrue(b.contains("<div class=\"scGear\" data-key=\"설악산\"><b>🎒 갖고 갈 것</b><ul><li><label><input type=\"checkbox\"><span>아이젠 · 스패츠 <small>- 대설 특보</small></span></label></li>"));
        JsonObject dust = JsonParser.parseString("{\"air\":{\"pm10Word\":\"나쁨\"}}").getAsJsonObject();
        assertEquals("영어 미세먼지 까닭에 한글 없음(PC-450)", "air quality Unhealthy", SafeCard.gear(new JsonObject(), dust, NOW, true).get(0).why());
        String sjs = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/safe-card.js")), StandardCharsets.UTF_8);
        assertFalse("체크 날짜는 이 기기 날짜(PC-450: 세계 표준시라 아침 9시에 지워짐)", sjs.contains("toISOString"));
        assertTrue("물어보기 체크는 산마다(PC-450)", mjsOf().contains("gearKey: \"ask-\" +"));
        assertTrue("특보 없음 띠는 중립 색(PC-450)", new String(Files.readAllBytes(Paths.get("src/main/webapp/css/mountain.css")), StandardCharsets.UTF_8).contains(".sc li.scBan.ok { border-left-color:var(--dim);"));
        assertTrue("좁은 폭 표도 낱말 가운데서 나누지 않음(PC-452 \"강수확/률\")", new String(Files.readAllBytes(Paths.get("src/main/webapp/css/mountain.css")), StandardCharsets.UTF_8).contains(".scHours td:nth-child(2), .scHours th { white-space:normal; word-break:keep-all; }"));
        assertTrue("특보 없으면 ok 띠", NowBlock.block("설악산", safety(null), wx(), NOW, false).contains("<li class=\"scBan ok\">"));
        String en = NowBlock.block("Seoraksan", safety("대설주의보"), wx(), NOW, true);
        assertTrue(en.contains("<caption>Summit weather by hour</caption>") && en.contains("<th>Temp (feels)</th>") && en.contains("<td>12:00</td><td>Clear</td>") && en.contains("<td>Tmrw 06:00</td>") && en.contains("🎒 What to bring"));
        assertFalse("영어 칸에 한글 없음", en.substring(en.indexOf("<div class=\"scWrap\">")).matches("(?s).*[가-힣].*"));
        // AI 창구 hiking_safety 가 붙이고, 💬 물어보기 · 카드가 같은 글을 그림
        String more = new String(Files.readAllBytes(Paths.get("src/main/java/com/gh/routefly/web/McpMore.java")), StandardCharsets.UTF_8);
        assertTrue(more.contains("SafeCard.text(o, wxOf(api, at), LocalDateTime.now(WeatherServlet.KST))"));
        String mjs = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/mountain.js")), StandardCharsets.UTF_8);
        assertTrue(mjs.contains("j.tool === \"hiking_safety\" && window.RFSafeCard ? RFSafeCard.build(j.text"));
        assertTrue("🕒 칸 갖고 갈 것 체크는 이 기기에(한 · 영 한 벌 mountain-both.js, 2027-01-02 마4)", new String(Files.readAllBytes(Paths.get("src/main/webapp/js/mountain-both.js")), StandardCharsets.UTF_8).contains("RFSafeCard.keepGear(g, L(\"\", \"en-\") + key)"));
    }
}
