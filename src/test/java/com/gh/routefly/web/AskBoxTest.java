package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 💬 코스 모음(/m/) 물어보기(2027-01-01 홍TV님 "2로 하자" · "'레이더 비가 뭐야?' 라고도 물으면 답을 해 줘야지") - 유료 AI 없이 낱말로 AI 창구 도구를 골라 같은 답 글.
 * 산 목록은 실제 data/mountains100.json.
 */
public class AskBoxTest {

    private static String read(String f) throws Exception {
        return new String(Files.readAllBytes(Paths.get(f)), StandardCharsets.UTF_8).replace("\r", "");   // PC 소스는 CRLF(PC-358)
    }

    private static JsonArray peaks() throws Exception {
        return JsonParser.parseString(read("src/main/webapp/data/mountains100.json")).getAsJsonObject().getAsJsonArray("peaks");
    }

    @Test
    public void 질문에서_도구와_산_고르기() throws Exception {
        JsonArray p = peaks();
        String[][] cases = {   // 질문, 도구, 산
            {"지리산 오늘 산행 안전해?", "hiking_safety", "지리산"},
            {"설악산 날씨 어때?", "mountain_weather", "설악산"},
            {"이번 주말 날씨 좋은 산은?", "weekend_good_mountains", null},
            {"북한산 둘레 화장실 어디 있어?", "toilet_near_mountain", "북한산"},
            {"설악 지금 비 와?", "rain_near_summit", "설악산"},
            {"한라산 대피소", "mountain_shelters", "한라산"},
            {"내장산 단풍 언제야", "bloom_foliage_season", "내장산"},
            {"속리산 주차장", "parking_near_mountain", "속리산"},
            {"관악산 코스 알려줘", "mountain_courses", "관악산"},
            {"지리산 높이", "mountain_info", "지리산"},
            {"덕유산", "mountain_info", "덕유산"},
            {"백운산 날씨", "mountain_weather", "백운산"},   // 같은 이름 여럿 - 도구가 "여럿입니다" 로 안내
            // PC-358 에서 잘못 고른 것
            {"지리산 특보 뭐야?", "hiking_safety", "지리산"},
            {"지리산 무슨 특보야?", "hiking_safety", "지리산"},
            {"설악산 주차비가 얼마야?", "parking_near_mountain", "설악산"},
            {"지리산 정상에 눈 왔어?", "mountain_weather", "지리산"},
        };
        for (String[] c : cases) {
            String[] got = Ask.pick(c[0], p);
            assertNotNull(c[0], got);
            assertEquals(c[0], c[1], got[0]);
            assertEquals(c[0], c[2], got[1]);
        }
        assertNull("산을 모르면 null(예시 안내)", Ask.pick("오늘 날씨 어때?", p));
        assertNull("가야 해 ≠ 가야산", Ask.pick("오늘 꼭 가야 해?", p));
        assertEquals("가야산은 이름 그대로면 찾음", "가야산", Ask.pick("가야산 날씨", p)[1]);
        assertNull("유명한 산 ≠ 유명산(PC-358)", Ask.pick("유명한 산 어디야?", p));
        assertNotEquals("유명산", Ask.pick("단풍 유명한 지리산", p)[1]);
        // 낱말 풀이보다 먼저: 낱말로 고른 산 도구 · 주말. 산 이름만(산 안내로 떨어짐)이면 풀이가 먼저
        assertTrue(Ask.first(Ask.pick("지리산 특보 뭐야?", p)));
        assertTrue(Ask.first(Ask.pick("이번 주말 날씨 좋은 산은?", p)));
        assertFalse("산 이름만 - 풀이가 먼저", Ask.first(Ask.pick("지리산 따라가기가 뭐야?", p)));
        assertFalse(Ask.first(null));
        assertNull(Ask.pick("   ", p));
        assertNull(Ask.pick(null, p));
    }

    @Test
    public void 낱말_풀이() {
        String k = "레이더비가뭐야?";
        assertTrue(Ask.term(k).startsWith("레이더 비는 기상청 레이더로 본"));
        assertTrue(Ask.term("산불위험이뭐야").startsWith("산불위험은 산림청이"));
        assertNull("묻는 꼴이 아니면 풀이가 아님 - 도구로", Ask.term("지리산레이더비와?"));
        assertNull("모르는 낱말", Ask.term("등산화가뭐야"));
    }

    @Test
    public void 답_글과_꼬리표() {
        JsonObject out = McpServlet.toolText(new com.google.gson.JsonPrimitive(1), "지리산 https://routefly.kr/routefly/m/%EC%A7%80?from=mcp", null, false);
        String t = Ask.answerText(out);
        assertTrue(t.contains("?from=mcp"));
        assertEquals("여기서 누른 것은 AI 도구(MCP)로 세지 않음", "지리산 https://routefly.kr/routefly/m/%EC%A7%80", Ask.text(t));
        assertNull(Ask.answerText(null));
        assertNull(Ask.answerText(new JsonObject()));
    }

    @Test
    public void 화면과_서버() throws Exception {
        String sv = read("src/main/java/com/gh/routefly/web/McpServlet.java");
        assertTrue(sv.contains("@WebServlet(urlPatterns = {\"/api/mcp\", \"/api/ask\"})"));
        assertTrue("산 도구가 풀이보다 먼저(PC-358)", sv.contains("String term = Ask.first(pick) ? null : Ask.term(k);"));
        assertTrue("GET /api/ask 만 물어보기, /api/mcp GET 은 전처럼 405", sv.contains("if (\"/api/ask\".equals(req.getServletPath())) { ask(req, resp); return; }"));
        assertTrue("/api 라 요청 제한", SecurityFilter.limited("/api/ask"));
        String m = read("src/main/java/com/gh/routefly/web/MountainServlet.java");
        assertTrue(m.contains(".append(searchForm(false))\n                .append(ASK_BOX)"));
        assertTrue("스크립트가 열 때까지 숨김", MountainServlet.ASK_BOX.startsWith("<section id=\"ask\" hidden>"));
        assertTrue(MountainServlet.ASK_BOX.contains("레이더 비가 뭐야?"));
        // 펴고 접기(2027-01-01 홍TV님 "펴지고 접히고 하게 해줘") - 처음은 펴 둠 · 다른 칸을 펴도 안 접힘 · 접으면 기억
        assertTrue("접는 칸", MountainServlet.ASK_BOX.startsWith("<section id=\"ask\" hidden><details class=\"fold askFold\" open data-keep=\"1\"><summary>")
                && MountainServlet.ASK_BOX.endsWith("</div></details></section>"));
        assertTrue("접으면 옆 칸과 같은 높이 · 밑줄 없음(PC-372)", read("src/main/webapp/css/mountain.css").contains(", #ask > .fold:not([open]) > summary { border-bottom-color:transparent; }"));
        assertTrue("편 채 아래 여백(PC-373)", read("src/main/webapp/css/mountain.css").contains("#ask .fb { padding:0 0 10px; }"));
        assertTrue("링크 글은 한글로 · 주소는 그대로(PC-376)", read("src/main/webapp/js/mountain.js").contains("a.href = part; a.textContent = part; try { a.textContent = decodeURI(part); } catch (e) {"));
        assertTrue("접은 것 기억", read("src/main/webapp/js/mountain.js").contains("localStorage.setItem(\"rf-ask-fold\", askFold.open ? \"1\" : \"0\")"));
        assertTrue("AI 가 아님을 밝힘", MountainServlet.ASK_BOX.contains("AI 가 아니라 routefly 가 받아 둔"));
        String js = read("src/main/webapp/js/mountain.js");
        assertTrue(js.contains("fetch(askBase + \"api/ask?q=\" + encodeURIComponent(q))"));
        assertTrue("오래 걸리면 알림(PC-359)", js.contains("처음에 10초 넘게 걸릴 수 있습니다.") && js.contains("clearTimeout(slow);"));
        assertTrue("답은 글로만(HTML 로 넣지 않음)", js.contains("askOut.appendChild(document.createTextNode(part));") && !js.contains("askOut.innerHTML"));
        String css = read("src/main/webapp/css/mountain.css");
        assertTrue("누르는 자리 44px", css.contains(".askQ { min-height:44px;"));
    }
}
