package com.gh.routefly.web;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

import jakarta.servlet.ServletContext;

/**
 * 🚻 산 둘레 화장실(2026-12-14 홍TV님 "화장실 도구 진행해" · "두 개 진행해") - data/toilets.json 의 t(web.ToiletData 가 국립공원공단 2014 + OSM(ODbL) + 행안부 개방시간으로 만듦).
 * AI 창구(McpServlet toilet_near_mountain)와 산 페이지 칸(block)이 같은 셈(near)을 씀. 따라가기 지도는 폰이 같은 파일로(course-kit nearToilets).
 */
final class Toilets {

    private Toilets() {
    }

    static final double KM = 10;
    static final int MAX = 10;
    static final String SRC = "자료: 국립공원공단 국립공원 화장실(2014) · © OpenStreetMap contributors(ODbL) · 개방시간 일부 행정안전부 공중화장실정보 - 현장과 다를 수 있습니다.";

    private static volatile JsonArray data;

    /** 처음 한 번 읽음(못 읽으면 빈 목록 - 칸 없이, AI 도구는 "준비하지 못함"). */
    static JsonArray load(ServletContext ctx) {
        JsonArray t = data;
        if (t != null) return t;
        try (InputStream in = ctx.getResourceAsStream("/data/toilets.json")) {
            JsonElement e = in == null ? null : JsonParser.parseReader(new InputStreamReader(in, StandardCharsets.UTF_8));
            t = e != null && e.isJsonObject() && e.getAsJsonObject().has("t") ? e.getAsJsonObject().getAsJsonArray("t") : new JsonArray();
        } catch (Exception e) {
            t = new JsonArray();
        }
        return data = t;
    }

    /** 읽어 둔 것(아직 안 읽었으면 빈 목록) - 산 페이지를 그리는 static page() 가 씀, doGet 이 먼저 load. */
    static JsonArray current() {
        JsonArray t = data;
        return t == null ? new JsonArray() : t;
    }

    /** 순수 함수 - (lat, lon) 에서 km 안 화장실 {거리 km, 줄 번호}, 가까운 순. */
    static List<double[]> near(JsonArray toilets, double lat, double lon, double km) {
        List<double[]> out = new ArrayList<>();
        if (toilets == null) return out;
        for (int i = 0; i < toilets.size(); i++) {
            JsonObject t = toilets.get(i).getAsJsonObject();
            double d = Radar.km(lat, lon, t.get("a").getAsDouble(), t.get("o").getAsDouble());
            if (d <= km) out.add(new double[] {d, i});
        }
        out.sort((x, y) -> Double.compare(x[0], y[0]));
        return out;
    }

    /** 순수 함수 - 카카오맵 자리 링크(course-kit stayMapLink 와 같은 꼴 - 이름의 , / ? # & 는 빈칸, 40자, 이름이 없으면 "화장실"). */
    static String mapLink(String name, double lat, double lon) {
        String nm = (name == null ? "" : name).replaceAll("[,/?#&]", " ").replaceAll("\\s+", " ").trim();
        if (nm.length() > 40) nm = nm.substring(0, 40);
        if (nm.isEmpty()) nm = "화장실";
        return "https://map.kakao.com/link/map/" + URLEncoder.encode(nm, StandardCharsets.UTF_8).replace("+", "%20")
                + "," + String.format(Locale.ROOT, "%.6f,%.6f", lat, lon);
    }

    /** 순수 함수 - 한 곳의 덧붙임 글(해발 · 개방 · 장애인 칸 · 유료 · 손님만), 앞에 " · ". */
    static String extras(JsonObject r) {
        return (r.has("e") ? " · 해발 " + r.get("e").getAsInt() + "m" : "") + (r.has("h") ? " · 개방 " + r.get("h").getAsString() : "")
                + (r.has("d") ? " · 장애인 칸" : "") + (r.has("f") ? " · 유료" : "") + (r.has("c") ? " · 손님만" : "");
    }

    /** 순수 함수 - 출처 줄: 국립공원공단 자료면 "국립공원공단 2014", 아니면 OpenStreetMap. */
    static String source(JsonObject r) {
        return "k".equals(MountainServlet.str(r, "s")) ? "국립공원공단 2014" : "OpenStreetMap";
    }

    /**
     * 순수 함수 - 산 페이지 "🚻 산 둘레 화장실" 칸(정상 10km 안 가까운 10곳, 이름을 누르면 카카오맵). 자료가 없거나 정상 자리를 모르면 "".
     * 10km 안에 없으면 그렇다고 적음(국립공원 밖은 자료가 적음 - 들머리 마을 · 주차장 화장실을 미리).
     */
    static String block(JsonArray toilets, Double lat, Double lon) {
        if (toilets == null || toilets.isEmpty() || lat == null || lon == null) return "";
        List<double[]> near = near(toilets, lat, lon, KM);
        StringBuilder b = new StringBuilder("<section id=\"toilets\"><h2>🚻 산 둘레 화장실</h2>");
        if (near.isEmpty()) b.append("<p>정상 ").append((int) KM).append("km 안에서 자료에 있는 화장실을 찾지 못했습니다. 들머리 마을 · 주차장 화장실을 미리 이용하세요.</p>");
        else {
            b.append("<p class=\"dim\">정상에서 ").append((int) KM).append("km 안 ").append(near.size()).append("곳 가운데 가까운 ").append(Math.min(MAX, near.size()))
                    .append("곳 - 이름을 누르면 카카오맵. 산행 중에는 따라가기 지도의 🚻 줄이 지금 자리에서 가까운 곳을 알려 줍니다.</p><ul class=\"tips\">");
            for (double[] n : near.subList(0, Math.min(MAX, near.size()))) {
                JsonObject r = toilets.get((int) n[1]).getAsJsonObject();
                double la = r.get("a").getAsDouble(), lo = r.get("o").getAsDouble(), km = Math.round(n[0] * 10) / 10.0;
                String nm = MountainServlet.str(r, "n");
                b.append("<li><a href=\"").append(ShareServlet.esc(mapLink(nm, la, lo))).append("\" target=\"_blank\" rel=\"noopener\">").append(ShareServlet.esc(nm == null ? "이름 없는 화장실" : nm))
                        .append("</a> · ").append(km < 0.05 ? "정상 바로 둘레" : Radar.dir(lat, lon, la, lo) + "쪽 " + km + "km").append(ShareServlet.esc(extras(r)))
                        .append(" <small class=\"dim\">(").append(source(r)).append(")</small></li>");
            }
            b.append("</ul>");
        }
        return b.append("<p class=\"dim\">").append(SRC).append("</p></section>").toString();
    }
}
