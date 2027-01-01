package com.gh.routefly.web;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

/**
 * 🕒 지금 칸 새 글(2027-01-01 홍TV님 "권하는대로 하자" - 열어 둔 산 페이지의 칸이 저절로 바뀌게, 웹소켓 대신 화면이 보일 때 5분마다 물음).
 * GET /api/now?m=&lt;산 페이지 주소의 산&gt;[&amp;en=1] → {success, html?, done}. 산은 산 페이지와 같은 방법으로 찾음(한국어 find · 영어 MountainEn.find - 100대만).
 * 글은 산 페이지와 같은 NowBlock(같은 담아 두기 · 2초 위 끝) - 바깥 호출은 늘지 않음. /api 라 요청 제한(SecurityFilter)을 받음.
 */
@WebServlet(urlPatterns = {"/api/now"})
public class NowServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private transient volatile JsonArray peaks;

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String m = req.getParameter("m");
        boolean en = "1".equals(req.getParameter("en"));
        JsonObject peak = m == null || m.isBlank() || m.length() > 60 ? null : find(peaks(), m.trim(), en);
        if (peak == null) {
            Json.fail(resp, HttpServletResponse.SC_NOT_FOUND, "산을 찾지 못했습니다.");
            return;
        }
        String more = req.getParameter("more");   // 산 페이지 날씨 칸의 data-more(들머리들) - 여러 시도에 걸친 산의 특보(SafetyServlet.more 가 걸러 냄)
        NowBlock.Got g = NowBlock.fetch(peak.get("lat").getAsDouble(), peak.get("lon").getAsDouble(), more);
        Json.write(resp, HttpServletResponse.SC_OK, answer(peak, g, LocalDateTime.now(WeatherServlet.KST), en), false);
    }

    /** 순수 함수 - 산 페이지와 같은 산 찾기. 영어는 100대 명산만(이름난 산은 한국어 페이지만). */
    static JsonObject find(JsonArray all, String m, boolean en) {
        return en ? MountainEn.find(MountainServlet.hundred(all), m) : MountainServlet.find(all, m);
    }

    /** 순수 함수 - 답 {success, html(칸 - 줄이 하나도 없으면 없음), done(값을 다 받았나)}. 이름은 산 페이지 칸과 같게. */
    static JsonObject answer(JsonObject peak, NowBlock.Got g, LocalDateTime now, boolean en) {
        String name = en ? MountainEn.name(peak) : MountainEn.id(peak);
        String html = NowBlock.block(name, g.safety(), g.wx(), now, en);
        JsonObject o = new JsonObject();
        o.addProperty("success", true);
        if (html != null) o.addProperty("html", html);
        o.addProperty("done", g.done());
        return o;
    }

    private JsonArray peaks() {
        JsonArray p = peaks;
        if (p != null) return p;
        JsonArray hundred = new JsonArray();
        try (InputStream in = getServletContext().getResourceAsStream("/data/mountains100.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            if (e != null && e.isJsonObject() && e.getAsJsonObject().has("peaks")) hundred = e.getAsJsonObject().getAsJsonArray("peaks");
        } catch (Exception e) {
            return new JsonArray();   // 못 읽음 - 담지 않고 다음에 다시
        }
        p = MountainServlet.plusMore(hundred, MountainServlet.readMore(getServletContext()));
        peaks = p;
        return p;
    }
}
