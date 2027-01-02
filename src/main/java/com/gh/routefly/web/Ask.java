package com.gh.routefly.web;

import java.util.Locale;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

/**
 * 💬 코스 모음(/m/) 질문 칸(2027-01-01 홍TV님 "2로 하자" - "지리산 오늘 산행 안전해?" 를 /m/ 에서도).
 * 유료 AI 없이, 질문에서 산 이름과 낱말(안전 · 날씨 · 주말 · 화장실 …)을 골라 AI 창구(McpServlet)와 같은 도구를 부름 - 답 글도 같음.
 * 낱말을 맞춰 고르는 것이라 아무 말이나 알아듣지는 못함. 못 고르면 null(화면은 예시 질문과 산 페이지로 안내).
 */
final class Ask {

    private Ask() {
    }

    static final int MAX = 100;

    /** [도구, 이 낱말 중 하나가 있으면] - 앞에서부터 먼저 맞는 것. 산 이름은 빈칸을 뺀 질문에서 찾음. */
    static final String[][] WORDS = {
        {"weekend_good_mountains", "주말"},
        {"nearby_mountains", "가까운산", "근처산", "주변산", "근처에있는산", "다른산"},
        {"toilet_near_mountain", "화장실", "화장"},
        {"parking_near_mountain", "주차"},   // 비보다 앞("주차비가" 가 비로 걸렸음, PC-358)
        {"rain_near_summit", "비와", "비오", "비가", "비내", "비왔", "레이더", "우산"},
        {"hiking_safety", "안전", "특보", "경보", "주의보", "산불위험", "위험", "응급", "가도돼", "가도되"},
        {"wildfire_closures", "통제", "입산금지", "출입금지", "막혀", "못가"},
        {"mountain_shelters", "대피소"},
        {"bloom_foliage_season", "벚꽃", "철쭉", "진달래", "단풍", "꽃"},
        {"lodging_near_mountain", "숙소", "숙박", "펜션", "호텔", "모텔", "잘곳", "잘데"},
        {"tv_restaurants_near_mountain", "tv", "방송", "맛집"},
        {"restaurants_near_mountain", "식당", "밥", "먹을", "음식"},
        {"mountain_weather", "날씨", "기온", "온도", "춥", "추워", "더워", "덥", "바람", "미세먼지", "눈와", "눈오", "눈이", "눈왔", "눈내", "눈쌓", "적설"},
        {"mountain_courses", "코스", "등산로", "길", "몇시간", "얼마나걸", "시간"},
        {"mountain_info", "높이", "몇m", "몇미터", "미터", "정상", "어디"},
    };

    /** 묻는 꼴("뭐야 · 무엇 · 뜻 · 이란") - 낱말 풀이를 먼저 봄(2027-01-01 홍TV님 "'레이더 비가 뭐야?' 라고도 물으면 답을 해 줘야지"). */
    static final String[] WHAT = {"뭐", "무엇", "무슨", "뜻", "이란", "란?", "어떤거", "어떤것", "설명"};

    /** [낱말들(| 로), 풀이] - routefly 가 실제로 하는 대로만(지어내지 않음). */
    static final String[][] TERMS = {
        {"레이더비|레이더", "레이더 비는 기상청 레이더로 본 \"지금 실제로 오는 비\" 입니다. 기상청 API허브 레이더의 지점별 강우강도(관측 지점마다 시간당 mm)로, "
            + "산 정상에서 15km 안 관측 지점에 비가 오는지 봅니다. 서버가 10분 단위 새 자료를 받아 두고, 센 정도는 시간당 3mm 아래 약한 비 · 3 ~ 15mm 보통 비 · 15mm 넘으면 강한 비로 나눕니다. "
            + "예보(비 올 확률)가 아니라 지난 10분의 관측이라, 산에 오르기 직전이나 산행 중에 쓸모가 있습니다. 따라가기 화면은 기록 중 10분마다 다시 보고, 5km 안에 새 비가 잡히면 알림과 음성으로 알려 드립니다."},
        {"산불위험", "산불위험은 산림청이 시 · 도마다 내는 산불위험 예보입니다. routefly 는 그 산이 있는 시 · 도의 값을 낮음 · 다소 높음 · 높음 · 매우 높음 넷으로 보여 드리고, 평균 지수와 분석 시각을 함께 적습니다. "
            + "봄 · 가을 산불조심기간에는 국립공원 탐방로 일부가 통제되기도 하니 산 페이지의 통제 안내도 함께 보세요."},
        {"기상특보|특보", "기상특보는 기상청이 발표하는 주의보 · 경보(강풍 · 호우 · 대설 · 한파 · 건조 · 폭염 등)입니다. routefly 는 지금 발효 중인 특보 가운데 그 산이 있는 시 · 도에 걸린 것을 보여 드리고, 발표 시각을 함께 적습니다. "
            + "시 · 도는 가장 가까운 응급실 주소로, 응급실이 안 잡히면 행정동으로 정하고, 지리산처럼 여러 시 · 도에 걸친 산은 코스 들머리가 있는 시 · 도의 특보도 봅니다."},
        {"지금칸|🕒", "산 페이지의 🕒 지금 칸은 routefly 서버가 받아 둔 기상청 · 산림청 값(특보 · 레이더 비 · 산불위험 · 정상 날씨 오늘 · 내일 · 미세먼지)을 글로 쓴 것입니다. "
            + "글을 쓴 시각과 자료마다 발표 · 관측 시각을 함께 적고, 화면을 열어 두면 5분마다 저절로 새로 받습니다."},
        {"따라가기", "따라가기는 핸드폰 GPS 로 코스를 따라 걷는 화면입니다. 지도에 코스와 내 위치가 나오고, 기록을 남기며, 산행 중 안전 알림(레이더 비 등)과 SOS 를 씁니다. 회원 가입 없이 쓰고, 기록 · 위치는 핸드폰 안에만 둡니다."},
        {"물때", "물때는 바닷물이 드나드는 크기를 음력 날짜로 나눈 이름입니다. routefly 출조(tidefly) 화면에서 낚시 포인트 · 항구마다 7일치 음력 · 물때 이름 · 일출 · 일몰과 오늘의 만조 · 간조(국립해양조사원 예보)를 봅니다."},
    };

    /** 순수 함수 - 낱말 풀이("레이더 비가 뭐야?") 글, 묻는 꼴이 아니거나 모르는 낱말이면 null. k 는 빈칸 뺀 소문자 질문. */
    static String term(String k) {
        boolean what = false;
        for (String w : WHAT) if (k.contains(w)) { what = true; break; }
        if (!what) return null;
        for (String[] t : TERMS) for (String w : t[0].split("\\|")) if (k.contains(w)) return t[1];
        return null;
    }

    /** 순수 함수 - 고른 것이 낱말 풀이보다 먼저인가: 낱말로 고른 도구(산 이름만이라 산 안내로 떨어진 것이 아님). */
    static boolean first(String[] pick) {
        return pick != null && pick[2] != null;
    }

    /** 순수 함수 - 질문 → {도구, 산 id(주말 도구는 null), 낱말로 골랐으면 "word" 아니면 null}. 산을 못 찾으면(주말 말고) null. 산만 있고 낱말이 없으면 산 안내. */
    static String[] pick(String q, JsonArray peaks) {
        if (q == null) return null;
        String k = q.replaceAll("\\s+", "").toLowerCase(Locale.ROOT);
        if (k.isEmpty()) return null;
        String tool = null;
        for (String[] w : WORDS) {
            for (int i = 1; i < w.length && tool == null; i++) if (k.contains(w[i])) tool = w[0];
            if (tool != null) break;
        }
        if ("weekend_good_mountains".equals(tool)) return new String[] {tool, null, "word"};
        String m = mountain(k, peaks);
        if (m == null) return null;
        return new String[] {tool == null ? "mountain_info" : tool, m, tool == null ? null : "word"};
    }

    /** "산" 을 뺀 이름이 흔한 말과 같아 뺀 이름만으로는 찾지 않는 산("가야 해" → 가야산, "유명한 산" → 유명산이 아님 - PC-358). */
    static final java.util.Set<String> STEM_STOP = java.util.Set.of("가야", "유명");

    /** 순수 함수 - 빈칸 뺀 질문에 든 가장 긴 산 id(같은 길이면 100대 명산 - 목록 앞). "설악" 처럼 산을 뺀 이름도(세 글자 이상 id 만, STEM_STOP 빼고). */
    static String mountain(String k, JsonArray peaks) {
        String best = null;
        for (JsonElement e : peaks) {
            if (!e.isJsonObject()) continue;
            JsonObject o = e.getAsJsonObject();
            String id = o.has("id") && o.get("id").isJsonPrimitive() ? o.get("id").getAsString() : null;
            if (id == null) continue;
            String plain = id.replaceAll("\\(.*\\)", "");   // "백운산(광양)" → 백운산 - 같은 이름 여럿은 도구가 고르게 안내
            String hit = k.contains(id.replaceAll("\\s+", "")) ? id : k.contains(plain) ? plain
                    : plain.endsWith("산") && plain.length() >= 3 && !STEM_STOP.contains(plain.substring(0, plain.length() - 1))
                            && k.contains(plain.substring(0, plain.length() - 1)) ? plain : null;
            if (hit != null && (best == null || hit.length() > best.length())) best = hit;
        }
        return best;
    }

    /** 못 알아들었을 때 - 이렇게 물어 주세요. */
    static final String HELP = "산 이름과 궁금한 것을 함께 적어 주세요. 예: 지리산 오늘 산행 안전해? · 설악산 날씨 어때? · 이번 주말 날씨 좋은 산은? · 북한산 둘레 화장실 어디 있어? · 레이더 비가 뭐야? "
            + "(날씨 · 안전 · 비 · 코스 · 주차장 · 숙소 · 식당 · TV 맛집 · 대피소 · 꽃 · 단풍 · 산불 통제 · 가까운 산 · 화장실을 답해 드립니다.)";

    /** 순수 함수 - 도구 답(JSON-RPC {result:{content:[{text}]}}) → 글. 없으면 null. isError(산이 여럿 · 못 찾음) 글도 그대로 보여 줌. */
    static String answerText(JsonObject out) {
        if (out == null || !out.has("result") || !out.get("result").isJsonObject()) return null;
        JsonObject r = out.getAsJsonObject("result");
        if (!r.has("content") || !r.get("content").isJsonArray() || r.getAsJsonArray("content").size() == 0) return null;
        JsonElement c = r.getAsJsonArray("content").get(0);
        return c.isJsonObject() && c.getAsJsonObject().has("text") ? c.getAsJsonObject().get("text").getAsString() : null;
    }

    /** 순수 함수 - 도구 답 글의 AI 용 출처 줄(McpServlet.SOURCE)과 산 페이지 주소 꼬리표(?from=mcp)를 뺌(여기서 누른 것은 AI 도구에서 온 것이 아님 - 통계가 섞이지 않게). */
    static String text(String t) {
        return t == null ? null : t.replace(McpServlet.SOURCE + "\n", "").replace("?from=" + Stats.FROM_MCP, "");   // 출처 줄은 AI 에게만(우리 화면에는 뺌)
    }
}
