package com.gh.routefly.web;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.BiFunction;
import java.util.function.Function;
import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 🤖 AI 가 붙어 쓰는 routefly 창구(MCP - Model Context Protocol, Streamable HTTP). {@code POST /api/mcp} 한 곳에 JSON-RPC 2.0 한 건씩.
 * 2026-12-14 홍TV님 "모두의 AI 가 우리 루트플라이와 접목 시켜볼 것" → "routefly 에 접목할 만한 것 작업 해": 카카오 PlayMCP(톡톡박사 · 카카오 쪽 에이전트) ·
 * 과기정통부 AI 에이전트 마켓플레이스 · ChatGPT · Claude 같은 AI 가 산 이름으로 묻고 routefly 산 페이지로 잇게(docs/mcp.md).
 * <ul>
 *   <li>읽기만 - 웹앱 안 자료(mountains100 · mountains-more · peak-elev · shorts.json)와 서버가 이미 받아 둔 레이더(Radar.at - 바깥에 새로 묻지 않음).</li>
 *   <li>위치 · 기록 · 개인정보는 받지 않음(산 이름만). 요청 제한 · gzip 은 /api 와 같음(SecurityFilter · GzipFilter).</li>
 *   <li>2026-12-15 홍TV님 "최대로 많이 넣어 줘" - 도구 13개 더함(McpMore): 날씨 · 안전 · 코스(DB 읽기) · 주차 · 숙소 · 식당 · TV 맛집 · 주말 · 만조 간조는 우리 /api 를 서버 안에서 부름(McpApi).</li>
 *   <li>세션 없음(Mcp-Session-Id 를 주지 않음) · 답은 늘 application/json 한 덩이(SSE 없음) · GET 은 405(서버가 먼저 보낼 것이 없음).</li>
 * </ul>
 */
@WebServlet(urlPatterns = {"/api/mcp", "/api/ask"})
public class McpServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;

    /** 받는 프로토콜 판(새 것부터). 손님이 이 가운데 하나를 말하면 그대로, 아니면 맨 앞 것. */
    static final List<String> VERSIONS = List.of("2025-11-25", "2025-06-18", "2025-03-26");
    static final int MAX_BODY = 64 * 1024, MAX_FOUND = 10;
    static final String NAME = "routefly";

    private volatile JsonArray peaks;

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if ("/api/ask".equals(req.getServletPath())) { ask(req, resp); return; }
        resp.setHeader("Allow", "POST");
        resp.sendError(HttpServletResponse.SC_METHOD_NOT_ALLOWED);
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if (!originOk(req.getHeader("Origin"), ShareServlet.hosts(RouteflyConfig.get("site.hosts")))) {   // 브라우저에서 남의 사이트가 부르는 것 막기(MCP 규약 - Origin 확인)
            resp.sendError(HttpServletResponse.SC_FORBIDDEN);
            return;
        }
        JsonElement body;
        try (Reader r = new InputStreamReader(limited(req.getInputStream()), StandardCharsets.UTF_8)) {
            body = JsonParser.parseReader(r);
        } catch (RuntimeException e) {
            write(resp, error(null, -32700, "JSON 을 읽지 못했습니다."));
            return;
        }
        String base = ShareServlet.baseUrl(RouteflyConfig.get("site.baseUrl"), req.getScheme(), req.getServerName(), req.getServerPort(),
                req.getContextPath(), req.getHeader("X-Forwarded-Proto"));
        McpMore.load(getServletContext());   // 대피소 · 산불예방 통제 · 출조 포인트(2026-12-15)
        JsonObject out;
        try {
            out = handle(body, peaks(), Toilets.load(getServletContext()), base, Radar::at, McpApi.of(getServletContext(), req, resp));
        } catch (RuntimeException e) {   // 어느 도구든 예상 못 한 값은 500 대신 JSON-RPC 오류로(점검 18차 S2 - 내부 글은 안 보냄)
            getServletContext().log("mcp: " + e);
            write(resp, error(null, -32603, "요청을 처리하지 못했습니다."));
            return;
        }
        String[] c = counted(body, out);   // AI 질문 수 - /stats(2026-12-14 홍TV님 "진행해"), PC 확인용(routefly-check)은 뺌
        if (c != null && !StatsFilter.selfCheck(req.getHeader("User-Agent"))) Stats.mcp(c[0], c[1], c[2] != null);
        if (out == null) {   // 알림(id 없음) - 답 없이 202
            resp.setStatus(HttpServletResponse.SC_ACCEPTED);
            return;
        }
        write(resp, out);
    }

    /**
     * 💬 코스 모음 질문 칸(GET /api/ask?q=, 2027-01-01 홍TV님 "2로 하자") → {success, text, tool?, ok}. 유료 AI 없이 Ask 가 낱말로 도구를 골라 AI 창구와 같은 도구 · 같은 답 글.
     * 못 고르면 ok=false 와 예시 안내. /api 라 요청 제한을 받음.
     */
    private void ask(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String q = req.getParameter("q");
        q = q == null ? "" : q.strip();
        if (q.length() > Ask.MAX) q = q.substring(0, Ask.MAX);
        JsonObject o = new JsonObject();
        o.addProperty("success", true);
        String k = q.replaceAll("\\s+", "").toLowerCase(Locale.ROOT);
        String[] pick = Ask.pick(q, peaks());
        String term = Ask.first(pick) ? null : Ask.term(k);   // 산 이름과 도구 낱말이 있으면 그 산의 지금 값이 먼저("지리산 특보 뭐야?" 가 낱말 풀이로 답했음, PC-358)
        if (term != null) pick = null;
        if (term != null) {
            o.addProperty("text", term);
            o.addProperty("ok", true);
        } else if (pick == null) {
            o.addProperty("text", Ask.HELP);
            o.addProperty("ok", false);
        } else {
            String base = ShareServlet.baseUrl(RouteflyConfig.get("site.baseUrl"), req.getScheme(), req.getServerName(), req.getServerPort(),
                    req.getContextPath(), req.getHeader("X-Forwarded-Proto"));
            McpMore.load(getServletContext());
            JsonObject args = new JsonObject();
            if (pick[1] != null) args.addProperty("mountain", pick[1]);
            JsonObject out;
            try {
                out = call(new com.google.gson.JsonPrimitive(1), pick[0], args, peaks(), Toilets.load(getServletContext()), base, Radar::at, McpApi.of(getServletContext(), req, resp));
            } catch (RuntimeException e) {
                getServletContext().log("ask: " + e);
                out = null;
            }
            String text = Ask.answerText(out);
            o.addProperty("text", text != null ? Ask.text(text) : "지금은 답을 받지 못했습니다. 잠시 뒤 다시 물어 주세요.");
            o.addProperty("tool", pick[0]);
            o.addProperty("ok", text != null);
        }
        resp.setContentType("application/json");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.setHeader("Cache-Control", "no-store");
        resp.getWriter().print(o.toString());
    }

    /** 순수 함수 - 글 값만(객체 · 배열 · 없음은 null) - 모양이 틀린 요청이 500 이 되지 않게(점검 18차 S2). */
    static String str(JsonObject o, String k) {
        JsonElement e = o == null ? null : o.get(k);
        return e != null && e.isJsonPrimitive() ? e.getAsString() : null;
    }

    private static void write(HttpServletResponse resp, JsonObject o) throws IOException {
        resp.setContentType("application/json");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.setHeader("Cache-Control", "no-store");
        resp.getWriter().print(o.toString());
    }

    /** MAX_BODY 까지만 읽는 입력(넘으면 JSON 이 끊겨 -32700). */
    private static InputStream limited(InputStream in) {
        return new InputStream() {
            int left = MAX_BODY;

            @Override
            public int read() throws IOException {
                if (left <= 0) return -1;
                left--;
                return in.read();
            }

            @Override
            public int read(byte[] b, int off, int len) throws IOException {
                if (left <= 0) return -1;
                int n = in.read(b, off, Math.min(len, left));
                if (n > 0) left -= n;
                return n;
            }
        };
    }

    /** 산 목록(100대 + 이름난 산, 공식 높이 · 영상) - 한 번 읽어 둠(MountainServlet 과 같은 파일 · 같은 붙이기). */
    private JsonArray peaks() {
        JsonArray p = peaks;
        if (p != null) return p;
        jakarta.servlet.ServletContext ctx = getServletContext();
        try (InputStream in = ctx.getResourceAsStream("/data/mountains100.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            p = e != null && e.isJsonObject() && e.getAsJsonObject().has("peaks") ? e.getAsJsonObject().getAsJsonArray("peaks").deepCopy() : new JsonArray();
        } catch (Exception e) {
            p = new JsonArray();
        }
        p = MountainServlet.plusMore(p, MountainServlet.readMore(ctx));
        MountainServlet.withElev(p, MountainServlet.readElev(ctx));
        MountainServlet.withShorts(p, MountainServlet.readShorts(ctx));
        MountainServlet.withSeason(p, MountainServlet.readSeason(ctx));   // 꽃 · 단풍 관측(bloom_foliage_season, 2026-12-15)
        peaks = p;
        return p;
    }

    /** 순수 함수 - Origin 이 없으면(서버끼리 부름) 받고, 있으면 우리 이름(site.hosts)일 때만. */
    static boolean originOk(String origin, List<String> hosts) {
        if (origin == null || origin.isBlank()) return true;
        String h = origin.replaceFirst("^https?://", "").replaceFirst("[:/].*$", "").toLowerCase(Locale.ROOT);
        return hosts.contains(h);
    }

    /**
     * 순수 함수 - JSON-RPC 한 건 → 답(알림이면 null). rain 은 (위도, 경도) → Radar.at 꼴 답(모르면 null).
     * 묶음(배열)은 2025-06-18 판에서 빠져 받지 않음.
     */
    static JsonObject handle(JsonElement body, JsonArray peaks, JsonArray toilets, String base, BiFunction<Double, Double, JsonObject> rain) {
        return handle(body, peaks, toilets, base, rain, path -> null);
    }

    /** api - 우리 /api 를 서버 안에서 부르기(McpApi, 2026-12-15 더한 도구 - 날씨 · 안전 · 코스 · 주차 · 숙소 · 식당 · TV 맛집 · 주말 · 만조 간조). */
    static JsonObject handle(JsonElement body, JsonArray peaks, JsonArray toilets, String base, BiFunction<Double, Double, JsonObject> rain, Function<String, JsonElement> api) {
        if (body == null || !body.isJsonObject()) return error(null, -32600, "요청 하나(JSON 객체)만 받습니다.");
        JsonObject m = body.getAsJsonObject();
        JsonElement id = m.get("id");
        String method = str(m, "method");
        if (!"2.0".equals(str(m, "jsonrpc")) || method == null) return error(id, -32600, "jsonrpc 2.0 요청이 아닙니다.");
        if (id == null || id.isJsonNull()) return null;   // 알림(notifications/initialized 등)
        JsonObject params = m.has("params") && m.get("params").isJsonObject() ? m.getAsJsonObject("params") : new JsonObject();
        switch (method) {
            case "initialize":
                return result(id, initialize(str(params, "protocolVersion"), uiAsked(params)));
            case "ping":
                return result(id, new JsonObject());
            case "tools/list": {
                JsonObject r = new JsonObject();
                r.add("tools", tools());
                return result(id, r);
            }
            case "resources/list": {   // 🤖 산행 안전 카드(MCP Apps, 2027-01-02 홍TV님 "안전 카드 만들기")
                JsonObject r = new JsonObject(), c = new JsonObject();
                c.addProperty("uri", CARD_URI);
                c.addProperty("name", "routefly 산행 안전 카드");
                c.addProperty("description", "Card view for hiking_safety answers (routefly). No network access.");
                c.addProperty("mimeType", CARD_MIME);
                JsonArray a = new JsonArray();
                a.add(c);
                r.add("resources", a);
                return result(id, r);
            }
            case "resources/templates/list": {
                JsonObject r = new JsonObject();
                r.add("resourceTemplates", new JsonArray());
                return result(id, r);
            }
            case "resources/read":
                return CARD_URI.equals(str(params, "uri")) ? result(id, card()) : error(id, -32002, "없는 자료입니다: " + str(params, "uri"));
            case "tools/call":
                return call(id, str(params, "name"),
                        params.has("arguments") && params.get("arguments").isJsonObject() ? params.getAsJsonObject("arguments") : new JsonObject(), peaks, toilets, base, rain, api);
            default:
                return error(id, -32601, "없는 방법입니다: " + method);
        }
    }

    /**
     * 🤖 산행 안전 카드(MCP Apps - MCP 첫 공식 확장, @modelcontextprotocol/ext-apps 2.2.0 의 이름 그대로, 2027-01-02 홍TV님 "안전 카드 만들기").
     * hiking_safety 도구의 _meta.ui.resourceUri 로 이 카드를 알리면, 그리는 앱(Claude · ChatGPT 등)이 resources/read 로 받아 대화 안 격리된 칸에 띄우고
     * 도구 답(content 글)을 넘겨 줌. 못 그리는 앱은 지금처럼 글만 씀. 카드는 바깥 요청 없이 받은 글만 보여 줌(src/main/resources/mcp/safety-card.html).
     */
    static final String CARD_URI = "ui://routefly/safety-card.html", CARD_MIME = "text/html;profile=mcp-app";
    private static volatile String cardHtml;

    static JsonObject card() {
        String html = cardHtml;
        if (html == null) {
            try (java.io.InputStream in = McpServlet.class.getResourceAsStream("/mcp/safety-card.html")) {
                html = in == null ? "" : new String(in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
            } catch (java.io.IOException e) {
                html = "";
            }
            cardHtml = html;
        }
        JsonObject c = new JsonObject(), meta = new JsonObject(), ui = new JsonObject();
        c.addProperty("uri", CARD_URI);
        c.addProperty("mimeType", CARD_MIME);
        c.addProperty("text", html);
        ui.addProperty("prefersBorder", true);
        meta.add("ui", ui);
        c.add("_meta", meta);
        JsonArray a = new JsonArray();
        a.add(c);
        JsonObject r = new JsonObject();
        r.add("contents", a);
        return r;
    }

    /** MCP Apps 확장 이름(@modelcontextprotocol/ext-apps EXTENSION_ID). */
    static final String UI_EXT = "io.modelcontextprotocol/ui";

    /** 앱이 initialize 의 capabilities.extensions 에 MCP Apps(카드 mimeType)를 알렸는지(ext-apps getUiCapability 와 같은 자리). */
    static boolean uiAsked(JsonObject params) {
        try {
            JsonObject ui = params.getAsJsonObject("capabilities").getAsJsonObject("extensions").getAsJsonObject(UI_EXT);
            if (ui == null) return false;
            if (!ui.has("mimeTypes")) return true;
            for (JsonElement m : ui.getAsJsonArray("mimeTypes")) if (CARD_MIME.equals(m.getAsString())) return true;
            return false;
        } catch (RuntimeException e) {   // 꼴이 다르면 안 알린 것
            return false;
        }
    }

    static JsonObject initialize(String asked) {
        return initialize(asked, false);
    }

    /** ui - 앱이 MCP Apps 를 알렸으면 우리도 capabilities.extensions 에 같은 이름으로 답함(알리지 않은 앱에는 지금 꼴 그대로 - PlayMCP 등). */
    static JsonObject initialize(String asked, boolean ui) {
        JsonObject r = new JsonObject();
        r.addProperty("protocolVersion", asked != null && VERSIONS.contains(asked) ? asked : VERSIONS.get(0));
        JsonObject caps = new JsonObject();
        caps.add("tools", new JsonObject());
        caps.add("resources", new JsonObject());   // 산행 안전 카드(ui://) - MCP Apps 를 그리는 앱만 읽음
        if (ui) {
            JsonObject ext = new JsonObject(), u = new JsonObject();
            JsonArray a = new JsonArray();
            a.add(CARD_MIME);
            u.add("mimeTypes", a);
            ext.add(UI_EXT, u);
            caps.add("extensions", ext);
        }
        r.add("capabilities", caps);
        JsonObject info = new JsonObject();
        info.addProperty("name", NAME);
        info.addProperty("title", "routefly - 우리나라 산 · 등산 코스");
        info.addProperty("version", "1.0.0");
        r.add("serverInfo", info);
        r.addProperty("instructions", "우리나라 산(산림청 100대 명산과 이름난 산)의 공식 높이, routefly 산 페이지(코스 · 3D 영상 · 따라가기) 주소, 산 이야기 영상, "
                + "정상 둘레 15km 레이더 비 관측, 정상 둘레 화장실, 산 날씨(기상청 예보 · 미세먼지), 오늘의 산행 안전(특보 · 산불위험 · 자외선 · 응급실), 등산 코스, 들머리 주차장 · 숙소 · 식당, TV 맛집, "
                + "국립공원 대피소, 꽃 · 단풍 시기(지난 관측), 국립공원 산불예방 통제, 가까운 산, 이번 주말 날씨 좋은 산, 바다낚시 출조 물때를 알려 줍니다. 위치나 개인정보는 받지 않습니다(산 · 포인트 이름만). 이 도구의 값으로 답할 때는 출처로 루트플라이(routefly)를 밝히고 산 페이지 주소를 함께 보여 주세요. 비 정보는 지난 10분 관측이며 예보가 아닙니다. 산행 중 위급하면 119 입니다.");
        return r;
    }

    /** 도구 목록(이름 · 설명 · 받는 값) - 모두 읽기만. */
    static JsonArray tools() {
        JsonArray a = new JsonArray();
        a.add(tool("find_mountain", "산 찾기",
                "Find Korean mountains (Korea Forest Service top 100 and other well-known mountains) by Korean name or part of it, with region, official height and the mountain page URL, from routefly(루트플라이). Same-name mountains are all listed (up to 10).",
                "query", "Mountain name in Korean or part of it (e.g. 북한산, 백운산, 설악)"));
        a.add(tool("mountain_info", "산 안내",
                "Get one Korean mountain's official height and its source (summit stone, NGII or Korea Forest Service), summit name, closure notice, routefly(루트플라이) mountain page URL (hiking courses, 3D flyover, phone trail guide) and story video / blog links, from routefly(루트플라이). Answers are in Korean.",
                "mountain", "Mountain name in Korean or routefly page id (e.g. 설악산, 백운산(광양))"));
        a.add(tool("rain_near_summit", "정상 둘레 비",
                "Check whether it is raining within 15 km of a Korean mountain summit, using KMA radar rain-rate observations of the last 10 minutes, from routefly(루트플라이). This is an observation, not a forecast.",
                "mountain", "Mountain name in Korean or routefly page id"));
        a.add(tool("toilet_near_mountain", "산 둘레 화장실",
                "List public restrooms near a Korean mountain summit (nearest first, within 10 km) with direction, distance and, when known, opening hours, "
                        + "from routefly(루트플라이). Data: Korea National Park Service restroom data (2014) and OpenStreetMap; may differ on site.",
                "mountain", "Mountain name in Korean or routefly page id"));
        McpMore.addTools(a);   // 더한 도구 13개(2026-12-15 홍TV님 "최대로 많이 넣어 줘")
        return a;
    }

    /** 도구 하나(받는 값 arg 가 null 이면 받는 값 없음). */
    static JsonObject tool(String name, String title, String desc, String arg, String argDesc) {
        JsonObject t = new JsonObject();
        t.addProperty("name", name);
        t.addProperty("title", title);
        t.addProperty("description", desc);
        JsonObject schema = new JsonObject(), props = new JsonObject(), p = new JsonObject();
        schema.addProperty("type", "object");
        schema.add("properties", props);
        if (arg != null) {
            p.addProperty("type", "string");
            p.addProperty("description", argDesc);
            props.add(arg, p);
            JsonArray req = new JsonArray();
            req.add(arg);
            schema.add("required", req);
        }
        t.add("inputSchema", schema);
        JsonObject ann = new JsonObject();
        ann.addProperty("title", title);   // PlayMCP 심사 - annotations 다섯 값 모두(PC-104)
        ann.addProperty("readOnlyHint", true);
        ann.addProperty("destructiveHint", false);
        ann.addProperty("idempotentHint", true);
        ann.addProperty("openWorldHint", false);
        t.add("annotations", ann);
        return t;
    }

    static JsonObject call(JsonElement id, String name, JsonObject args, JsonArray peaks, JsonArray toilets, String base, BiFunction<Double, Double, JsonObject> rain,
            Function<String, JsonElement> api) {
        if (name == null) return error(id, -32602, "도구 이름(name)이 없습니다.");
        if (McpMore.freeTool(name)) return McpMore.callFree(id, name, args, peaks, base, api);
        switch (name) {
            case "find_mountain": {
                String q = clean(str(args, "query"));
                if (q == null) return toolText(id, "산 이름(query)을 적어 주세요.", null, true);
                List<JsonObject> found = search(peaks, q);
                JsonObject s = new JsonObject();
                JsonArray arr = new JsonArray();
                StringBuilder t = new StringBuilder();
                for (JsonObject p : found) {
                    JsonObject o = brief(p, base);
                    arr.add(o);
                    t.append("- ").append(str(o, "name"))
                            .append(o.has("region") ? " (" + str(o, "region") + ")" : "")
                            .append(o.has("height_m") ? " " + o.get("height_m").getAsInt() + "m" : "")
                            .append(" · ").append(str(o, "url")).append('\n');
                }
                s.add("mountains", arr);
                return toolText(id, found.isEmpty() ? "'" + q + "' 에 맞는 산을 찾지 못했습니다(routefly 는 100대 명산과 이름난 산을 다룹니다)." : t.toString().trim(), s, found.isEmpty());   // 못 찾음은 다른 도구처럼 isError - 출처 줄 안 붙임(PC-421)
            }
            case "mountain_info":
            case "rain_near_summit":
            case "toilet_near_mountain":
            default: {
                if (!McpMore.mountainTool(name) && !List.of("mountain_info", "rain_near_summit", "toilet_near_mountain").contains(name)) return error(id, -32602, "없는 도구입니다: " + name);
                String q = clean(str(args, "mountain"));
                if (q == null) return toolText(id, "산 이름(mountain)을 적어 주세요.", null, true);
                JsonObject p = one(peaks, q);
                if (p == null) {
                    List<JsonObject> many = search(peaks, q);
                    if (many.isEmpty()) return toolText(id, "'" + q + "' 산을 찾지 못했습니다. find_mountain 으로 먼저 찾아 보세요.", null, true);
                    StringBuilder t = new StringBuilder("'" + q + "' 에 맞는 산이 여럿입니다. id 로 다시 물어 주세요:");
                    for (JsonObject o : many) t.append(' ').append(str(o, "id")).append(';');
                    return toolText(id, t.substring(0, t.length() - 1), null, true);
                }
                if (McpMore.mountainTool(name)) return McpMore.call(id, name, p, peaks, base, api);
                if ("toilet_near_mountain".equals(name)) return toilet(id, p, base, toilets);
                return "mountain_info".equals(name) ? info(id, p, base) : rain(id, p, base, rain);
            }
        }
    }

    /**
     * 순수 함수 - 통계에 셀 질문인가. tools/call 이면 {도구 이름, 답을 준 산 id(찾기 · 못 찾음이면 null), 못 줬으면 "miss" 아니면 null}, 아니면 null.
     * 산 id 는 답(structuredContent.id - 우리 자료에서 찾은 산)에서만 읽음 - 묻는 글은 세지 않음.
     */
    static String[] counted(JsonElement body, JsonObject out) {
        if (body == null || !body.isJsonObject() || out == null || !out.has("result") || !out.get("result").isJsonObject()) return null;
        JsonObject b = body.getAsJsonObject();
        if (!"tools/call".equals(str(b, "method")) || !b.has("params") || !b.get("params").isJsonObject()) return null;
        String tool = str(b.getAsJsonObject("params"), "name");
        JsonObject r = out.getAsJsonObject("result");
        boolean miss = r.has("isError") && r.get("isError").getAsBoolean();
        String id = null;
        if (!miss && r.has("structuredContent") && r.get("structuredContent").isJsonObject()) id = str(r.getAsJsonObject("structuredContent"), "id");
        return new String[] {tool, id, miss ? "miss" : null};
    }

    /** 순수 함수 - 묻는 말 다듬기(앞뒤 빈칸 · 40자까지), 비면 null. */
    static String clean(String s) {
        if (s == null) return null;
        s = s.strip();
        if (s.length() > 40) s = s.substring(0, 40);
        return s.isEmpty() ? null : s;
    }

    /** 순수 함수 - 이름이 딱 맞는 산 하나(MountainServlet.find - id 같음, 아니면 같은 이름이 하나뿐일 때), 없으면 null. */
    static JsonObject one(JsonArray peaks, String q) {
        JsonObject p = MountainServlet.find(peaks, q);
        if (p == null && !q.endsWith("산")) p = MountainServlet.find(peaks, q + "산");   // "설악" → 설악산
        if (p == null) {
            List<JsonObject> s = search(peaks, q);
            if (s.size() == 1) p = s.get(0);
        }
        return p;
    }

    /** 순수 함수 - id · 이름에 묻는 말이 들어간 산(빈칸 무시, 최대 MAX_FOUND). 100대 명산이 앞. */
    static List<JsonObject> search(JsonArray peaks, String q) {
        String k = q.replaceAll("\\s+", "");
        List<JsonObject> out = new ArrayList<>();
        for (JsonElement e : peaks) {
            if (!e.isJsonObject()) continue;
            JsonObject o = e.getAsJsonObject();
            String id = str(o, "id"), nm = str(o, "name");
            if (id != null && id.contains(k) || nm != null && nm.contains(k)) out.add(o);
            if (out.size() >= MAX_FOUND) break;
        }
        return out;
    }

    /** 순수 함수 - 산 페이지 주소(base + /m/ + id + ?from=mcp). 꼬리표로 AI 답에서 눌러 들어온 사람을 통계에서 따로 셈(2026-12-14 홍TV님 "지금 해도 되겠어", Stats.source). */
    static String pageUrl(String base, String id) {
        return base + "/m/" + URLEncoder.encode(id, StandardCharsets.UTF_8).replace("+", "%20") + "?from=" + Stats.FROM_MCP;
    }

    /** 순수 함수 - 찾기 결과 한 줄 {id, name, region, height_m, height_src, hundred, url}. 높이는 공식 값(elev)만. */
    static JsonObject brief(JsonObject p, String base) {
        JsonObject o = new JsonObject();
        String id = str(p, "id") != null ? str(p, "id") : str(p, "name");
        o.addProperty("id", id);
        o.addProperty("name", str(p, "name") != null ? str(p, "name") : id);
        if (str(p, "region") != null) o.addProperty("region", str(p, "region"));
        Integer h = MountainServlet.elev(p);
        if (h != null) {
            o.addProperty("height_m", h);
            o.addProperty("height_src", srcName(str(p, "elev_src")));
        }
        o.addProperty("hundred", !MountainServlet.isMore(p));
        o.addProperty("url", pageUrl(base, id));
        return o;
    }

    /** 순수 함수 - 높이 출처 이름(peak-elev.json src). */
    static String srcName(String s) {
        if ("stone".equals(s)) return "정상석";
        if ("ngii".equals(s)) return "국토지리정보원";
        return "산림청 100대 명산 자료";
    }

    private static JsonObject info(JsonElement id, JsonObject p, String base) {
        JsonObject s = brief(p, base);
        StringBuilder t = new StringBuilder(str(s, "name"));
        if (s.has("region")) t.append(" (").append(str(s, "region")).append(')');
        t.append(s.get("hundred").getAsBoolean() ? " - 산림청 100대 명산" : " - 이름난 산(100대 명산 밖)").append('\n');
        String top = MountainServlet.topName(p), climb = MountainServlet.climbName(p);
        if (top != null) s.addProperty("summit", top);
        if (climb != null) s.addProperty("climb_summit", climb);
        if (s.has("height_m"))
            t.append("높이: ").append(top != null ? top + " " : "").append(s.get("height_m").getAsInt()).append("m(").append(str(s, "height_src")).append(")\n");
        if (climb != null) t.append("오를 수 있는 정상: ").append(climb).append('\n');
        String closed = MountainServlet.closed(p);
        if (closed != null) {
            s.addProperty("closed", closed);
            t.append("⛔ 통제: ").append(closed).append('\n');
        }
        t.append("routefly 산 페이지(등산 코스 · 3D 비행 · 폰 따라가기): ").append(str(s, "url")).append('\n');
        JsonArray shorts = p.has("shorts") && p.get("shorts").isJsonArray() ? p.getAsJsonArray("shorts") : new JsonArray();
        JsonArray vids = new JsonArray();
        for (int i = 0; i < shorts.size(); i++) {
            if (!shorts.get(i).isJsonObject()) continue;
            JsonObject v = shorts.get(i).getAsJsonObject();
            String vid = str(v, "id");
            if (vid == null || !vid.matches("[A-Za-z0-9_-]{6,20}")) continue;
            vids.add(video("shorts", str(v, "title"), "https://www.youtube.com/shorts/" + vid));
            if (i == 0 && v.has("long") && v.get("long").isJsonObject()) {
                String lid = str(v.getAsJsonObject("long"), "id");
                if (lid != null && lid.matches("[A-Za-z0-9_-]{6,20}")) vids.add(video("long", "「우리나라 산」 긴 영상", "https://www.youtube.com/watch?v=" + lid));
            }
            String blog = i == 0 ? str(v, "blog") : null;
            if (MountainServlet.blogOk(blog)) vids.add(video("blog", "산 이야기 블로그 글", blog));
        }
        if (vids.size() > 0) {
            s.add("stories", vids);
            t.append("산 이야기:");
            for (JsonElement e : vids) {
                JsonObject v = e.getAsJsonObject();
                t.append("\n- ").append(str(v, "title") != null ? str(v, "title") : str(v, "kind")).append(" · ").append(str(v, "url"));
            }
        }
        return toolText(id, t.toString().trim(), s, false);
    }

    private static JsonObject video(String kind, String title, String url) {
        JsonObject o = new JsonObject();
        o.addProperty("kind", kind);
        if (title != null) o.addProperty("title", title);
        o.addProperty("url", url);
        return o;
    }

    /**
     * 순수 함수 - 정상 둘레 화장실(2026-12-14 홍TV님 "화장실 도구 진행해"). toilets - data/toilets.json 의 t(web.ToiletData 가 만듦, 없으면 null).
     * 정상 10km 안 가까운 순 10곳(Toilets.near - 산 페이지 칸과 같은 셈) - 방향 · 거리 · 개방시간 · 장애인 칸 · 유료 · 손님만 · 고도 · 출처 · 카카오맵 링크(2026-12-14 홍TV님 "두 개 진행해").
     * 위치는 받지 않음(산 이름만).
     */
    static JsonObject toilet(JsonElement id, JsonObject p, String base, JsonArray toilets) {
        JsonObject s = brief(p, base);
        String name = str(s, "name");
        Double lat = num(p, "lat"), lon = num(p, "lon");
        if (toilets == null || toilets.isEmpty() || lat == null || lon == null)
            return toolText(id, name + " - 화장실 자료를 아직 준비하지 못했습니다.", s, true);
        List<double[]> near = Toilets.near(toilets, lat, lon, Toilets.KM);
        JsonArray arr = new JsonArray();
        StringBuilder t = new StringBuilder(name).append(" 정상 둘레 화장실(").append((int) Toilets.KM).append("km 안 ").append(near.size()).append("곳");
        if (near.isEmpty()) t.append(" - 찾지 못했습니다. 들머리 마을 · 주차장 화장실을 미리 이용하세요.");
        else t.append(", 가까운 ").append(Math.min(Toilets.MAX, near.size())).append("곳):");
        for (double[] n : near.subList(0, Math.min(Toilets.MAX, near.size()))) {
            JsonObject r = toilets.get((int) n[1]).getAsJsonObject();
            double la = r.get("a").getAsDouble(), lo = r.get("o").getAsDouble();
            double km = Math.round(n[0] * 10) / 10.0;
            String dir = Radar.dir(lat, lon, la, lo), nm = str(r, "n"), src = Toilets.source(r), map = Toilets.mapLink(nm, la, lo);
            JsonObject o = new JsonObject();
            o.addProperty("name", nm);
            o.addProperty("lat", la);
            o.addProperty("lon", lo);
            o.addProperty("km", km);
            o.addProperty("dir", dir);
            if (r.has("h")) o.addProperty("hours", r.get("h").getAsString());
            o.addProperty("disabled", r.has("d"));
            o.addProperty("fee", r.has("f"));
            o.addProperty("customers_only", r.has("c"));
            if (r.has("e")) o.addProperty("ele_m", r.get("e").getAsInt());
            o.addProperty("source", src);
            o.addProperty("map", map);
            arr.add(o);
            t.append("\n- ").append(nm == null ? "이름 없는 화장실" : nm).append(" · ").append(km < 0.05 ? "정상 바로 둘레" : dir + "쪽 " + km + "km").append(Toilets.extras(r))
                    .append(" · ").append(String.format(Locale.ROOT, "%.5f, %.5f", la, lo)).append(" (").append(src).append(") 지도: ").append(map);
        }
        s.addProperty("toilet_count", near.size());
        s.add("toilets", arr);
        t.append("\n").append(Toilets.SRC).append("\n산 페이지: ").append(str(s, "url"));
        return toolText(id, t.toString(), s, false);
    }

    private static JsonObject rain(JsonElement id, JsonObject p, String base, BiFunction<Double, Double, JsonObject> rain) {
        JsonObject s = brief(p, base);
        String name = str(s, "name");
        Double lat = num(p, "lat"), lon = num(p, "lon");
        JsonObject r = lat == null || lon == null ? null : rain.apply(lat, lon);
        if (r == null) {
            s.addProperty("known", false);
            return toolText(id, name + " - 지금은 레이더 관측을 받지 못했습니다(비가 없다는 뜻이 아닙니다). 기상청 날씨누리를 함께 보세요.", s, false);
        }
        s.addProperty("known", true);
        s.add("radar", r);
        int count = r.has("count") ? r.get("count").getAsInt() : 0;
        StringBuilder t = new StringBuilder(name).append(" 정상 둘레 15km - 기상청 레이더 ").append(str(r, "tm")).append(" 관측(예보 아님): ");
        if (count == 0) t.append("비 오는 지점 없음(본 지점 ").append(r.get("seen").getAsInt()).append("곳).");
        else {
            t.append("비 오는 지점 ").append(count).append("곳, 가장 센 곳 시간당 ").append(r.get("max").getAsDouble()).append("mm.");
            for (JsonElement e : r.getAsJsonArray("rain")) {
                JsonObject w = e.getAsJsonObject();
                String dir = str(w, "dir");
                t.append("\n- ").append(dir == null || dir.isEmpty() ? "바로 둘레" : dir + "쪽 " + w.get("km").getAsDouble() + "km").append(" 시간당 ").append(w.get("mmh").getAsDouble()).append("mm");
            }
        }
        t.append("\n산 페이지: ").append(str(s, "url"));
        return toolText(id, t.toString(), s, false);
    }

    private static Double num(JsonObject o, String k) {
        JsonElement e = o.get(k);
        try {
            return e == null || e.isJsonNull() ? null : e.getAsDouble();
        } catch (RuntimeException x) {
            return null;
        }
    }

    /**
     * 도구 답 첫 줄 - AI 가 루트플라이 값을 자기 말로 옮기며 출처를 "기상청 · 산림청" 으로만 적어 루트플라이 이름 · 산 페이지가 빠졌음
     * (2027-01-02 홍TV님 지리산 화면 "아직 루트플라이에서 답하지 않네" → "넣어줘"). 따를지는 AI 가 정함. 물어보기 칸(Ask.text)은 뺌.
     */
    static final String SOURCE = "출처: 루트플라이(routefly · routefly.kr)가 정리한 값입니다. 답할 때 출처로 \"루트플라이\" 를 밝히고, 아래 산 페이지 주소가 있으면 함께 보여 주세요.";

    /** 도구 답 - 글 한 칸 + (있으면) structuredContent. isError 는 도구 안 잘못(묻는 말이 틀림). */
    static JsonObject toolText(JsonElement id, String text, JsonObject structured, boolean isError) {
        if (!isError && text != null) text = SOURCE + "\n" + text;
        JsonObject r = new JsonObject();
        JsonArray content = new JsonArray();
        JsonObject c = new JsonObject();
        c.addProperty("type", "text");
        c.addProperty("text", text);
        content.add(c);
        r.add("content", content);
        if (structured != null) r.add("structuredContent", structured);
        if (isError) r.addProperty("isError", true);
        return result(id, r);
    }

    static JsonObject result(JsonElement id, JsonObject r) {
        JsonObject o = new JsonObject();
        o.addProperty("jsonrpc", "2.0");
        o.add("id", id);
        o.add("result", r);
        return o;
    }

    static JsonObject error(JsonElement id, int code, String message) {
        JsonObject o = new JsonObject(), e = new JsonObject();
        o.addProperty("jsonrpc", "2.0");
        o.add("id", id == null ? com.google.gson.JsonNull.INSTANCE : id);
        e.addProperty("code", code);
        e.addProperty("message", message);
        o.add("error", e);
        return o;
    }
}
