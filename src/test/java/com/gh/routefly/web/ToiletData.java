package com.gh.routefly.web;

import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import com.google.gson.GsonBuilder;
import com.google.gson.JsonArray;
import com.google.gson.JsonObject;

/**
 * 산 화장실 파일 만들기(2026-12-14 홍TV님 "화장실 도구 진행해", 웹-108) - src/main/webapp/data/toilets.json. AI 창구 toilet_near_mountain 이 읽음.
 *
 * <p>좌표는 저장해도 되는 두 자료만(브이월드 지오코더는 "저장 불가" 라 안 씀, PC-114):
 * ① 국립공원공단 국립공원 화장실 공간데이터(15003468, 2014, 이용허락 제한 없음) - 사용여부 1 만, 이름 · 장애인 칸 · 고도.
 * ② OpenStreetMap amenity=toilets(ODbL, © OpenStreetMap contributors) - access=private · no 는 뺌, ① 과 50m 안에 겹치면 ① 을 씀(OSM 개방시간만 옮김).
 * 개방시간은 행정안전부 공중화장실정보(src/test/resources/toilet/public_restroom_info.csv, CP949)의 지번이 ① 한 곳하고만 맞을 때만 붙임(한 지번에 화장실이 여럿이면 어느 것인지 몰라 안 붙임).
 * 칸 이름으로 읽어 PC 가 내 준 knps-*.tsv · osm-*.tsv(산 · 거리km 칸이 있어도 됨) 어느 것이든 됨.</p>
 * <pre>.claude\run-tests.ps1 -Run web.ToiletData   (전국 tsv 를 바꾼 뒤)</pre>
 */
public final class ToiletData {

    private ToiletData() {
    }

    static final Path DIR = Path.of("src", "test", "resources", "toilet");
    static final Path OUT = Path.of("src", "main", "webapp", "data", "toilets.json");
    static final String KNPS = "knps-전국.tsv", OSM = "osm-전국.tsv", MOIS = "public_restroom_info.csv";
    static final double SAME_M = 50;

    public static void main(String[] args) throws Exception {
        String s = build(DIR, KNPS, OSM, MOIS);
        Files.writeString(OUT, s, StandardCharsets.UTF_8);
        System.out.println(OUT + " ← " + s.length() + "자");
    }

    /** 파일만 읽음 - toilets.json 글. */
    static String build(Path dir, String knps, String osm, String mois) throws Exception {
        List<Map<String, String>> k = tsv(dir.resolve(knps)), o = tsv(dir.resolve(osm));
        List<Map<String, String>> m = csv(dir.resolve(mois), Charset.forName("CP949"));
        return json(merge(k, o, hours(k, m)));
    }

    /** 한 곳: 위도 · 경도 · 이름(없으면 null) · 출처 k(국립공원) / o(OSM) · 개방시간 · 장애인 칸 · 유료 · 손님만 · 고도. */
    record Toilet(double lat, double lon, String name, String src, String hours, boolean disabled, boolean fee, boolean customers, Integer ele) {
    }

    /** 순수 함수 - 합치기. ① 국립공원(사용 1) → ② OSM(막힌 것 빼고, ① 과 50m 안이면 버리고 개방시간만 ① 에). hoursOf - ① 줄 번호 → 행안부 개방시간. */
    static List<Toilet> merge(List<Map<String, String>> knps, List<Map<String, String>> osm, Map<Integer, String> hoursOf) {
        List<Toilet> out = new ArrayList<>();
        for (int i = 0; i < knps.size(); i++) {
            Map<String, String> r = knps.get(i);
            if (!"1".equals(v(r, "USE_YN"))) continue;
            Double lat = num(v(r, "LATITUDE")), lon = num(v(r, "LONGITUDE"));
            if (!inKorea(lat, lon)) continue;
            Double ele = num(v(r, "ELEVATION"));
            out.add(new Toilet(round(lat), round(lon), blank(v(r, "KOR_NM")), "k", hoursOf.get(i), "1".equals(v(r, "DSPSN_TOIL")), false, false,
                    ele == null || ele <= 0 ? null : (int) Math.round(ele)));
        }
        // 공원 자료에 같은 자리(5m 안) 두 줄 - "남설악탐방지원센터화장실" 과 "간이화장실" 처럼 - 은 흔한 이름 쪽을 버림(이름 있는 쪽 남김)
        for (int i = out.size() - 1; i >= 0; i--) {
            Toilet a = out.get(i);
            for (int j = 0; j < out.size(); j++) {
                Toilet b = out.get(j);
                if (j == i || MountainServlet.distM(a.lat(), a.lon(), b.lat(), b.lon()) > 5) continue;
                if (plain(a.name()) == null && (plain(b.name()) != null || j < i)) {
                    if (b.hours() == null && a.hours() != null || !b.disabled() && a.disabled())
                        out.set(j, new Toilet(b.lat(), b.lon(), b.name(), b.src(), b.hours() != null ? b.hours() : a.hours(), b.disabled() || a.disabled(), b.fee(), b.customers(), b.ele()));
                    out.remove(i);
                    break;
                }
            }
        }
        int parks = out.size();
        for (Map<String, String> r : osm) {
            String access = lower(v(r, "access"));
            if ("private".equals(access) || "no".equals(access)) continue;
            Double lat = num(v(r, "위도")), lon = num(v(r, "경도"));
            if (!inKorea(lat, lon)) continue;
            String oh = blank(v(r, "opening_hours"));
            int near = -1;
            for (int j = 0; j < parks && near < 0; j++) if (MountainServlet.distM(lat, lon, out.get(j).lat(), out.get(j).lon()) <= SAME_M) near = j;
            if (near >= 0) {
                Toilet t = out.get(near);
                if (t.hours() == null && oh != null) out.set(near, new Toilet(t.lat(), t.lon(), t.name(), t.src(), oh, t.disabled(), t.fee(), t.customers(), t.ele()));
                continue;
            }
            out.add(new Toilet(round(lat), round(lon), blank(v(r, "name")), "o", oh, "yes".equals(lower(v(r, "wheelchair"))), "yes".equals(lower(v(r, "fee"))),
                    "customers".equals(access), null));
        }
        return out;
    }

    /**
     * 순수 함수 - 국립공원 줄 번호 → 행안부 개방시간. 지번(빈칸 · 끝 지목 글자 · 도 이름 바뀜을 맞춤)이 같은 줄 가운데
     * 이름이 서로 들어 있으면(빈칸 무시, "화장실" · "간이화장실" 같은 흔한 이름은 빼고) 그것, 아니면 양쪽 모두 그 지번에 한 곳일 때만.
     * 상세가 있으면 상세, 없으면 "상시" → "늘 열림", 그 밖은 그대로. 같은 곳 줄이 겹쳐도(행안부 같은 줄 둘) 개방시간이 하나일 때만.
     */
    static Map<Integer, String> hours(List<Map<String, String>> knps, List<Map<String, String>> mois) {
        Map<String, List<Integer>> k = new HashMap<>();
        for (int i = 0; i < knps.size(); i++) {
            String a = lot(v(knps.get(i), "LNM_ADRES"));
            if (a != null) k.computeIfAbsent(a, x -> new ArrayList<>()).add(i);
        }
        Map<String, List<Map<String, String>>> m = new HashMap<>();
        for (Map<String, String> r : mois) {
            String a = lot(r.get("소재지지번주소"));
            if (a != null && k.containsKey(a)) m.computeIfAbsent(a, x -> new ArrayList<>()).add(r);
        }
        Map<Integer, String> out = new HashMap<>();
        for (var e : m.entrySet()) {
            List<Integer> ks = k.get(e.getKey());
            for (int i : ks) {
                String kn = plain(v(knps.get(i), "KOR_NM"));
                java.util.Set<String> hs = new java.util.LinkedHashSet<>();
                for (Map<String, String> r : e.getValue()) {
                    String mn = plain(r.get("화장실명"));
                    boolean same = kn != null && mn != null && (mn.contains(kn) || kn.contains(mn));
                    if (same || ks.size() == 1) hs.add(String.valueOf(hoursText(r.get("개방시간"), r.get("개방시간상세"))));
                }
                hs.remove("null");
                if (hs.size() == 1 && (ks.size() == 1 ? distinct(e.getValue()) == 1 : true)) out.put(i, hs.iterator().next());
            }
        }
        return out;
    }

    /** 같은 지번 행안부 줄 가운데 서로 다른 화장실 이름 수(같은 줄이 겹친 것은 하나로). */
    private static int distinct(List<Map<String, String>> rows) {
        java.util.Set<String> n = new java.util.HashSet<>();
        for (Map<String, String> r : rows) n.add(String.valueOf(plain(r.get("화장실명"))));
        return n.size();
    }

    /** 이름 견주기용 - 빈칸 없앰, 흔한 이름(화장실 · 간이화장실 · 공중화장실)은 null. */
    private static String plain(String s) {
        s = blank(s);
        if (s == null) return null;
        s = s.replaceAll("\\s+", "");
        return s.equals("화장실") || s.equals("간이화장실") || s.equals("공중화장실") ? null : s;
    }

    /** 순수 함수 - 행안부 개방시간 글. */
    static String hoursText(String kind, String detail) {
        String d = blank(detail), k = blank(kind);
        if (d != null && !"상시".equals(d)) return d;
        if ("상시".equals(k) || "상시".equals(d)) return "늘 열림";
        return k;
    }

    /** 순수 함수 - 견줄 지번 주소(빈칸 없앰 · 끝 지목 한 글자 뺌 · 바뀐 도 이름 맞춤), 비면 null. */
    static String lot(String a) {
        a = blank(a);
        if (a == null) return null;
        a = a.replaceAll("\\s+", "").replace("강원특별자치도", "강원도").replace("전북특별자치도", "전라북도").replace("제주특별자치도", "제주도")
                .replace("전남광주통합특별시", "전라남도");
        return a.replaceFirst("(\\d)(임|전|대|답|잡|도|구|천|공|묘|장|목|유|하|제|원|광|철|체|사|종|학|주|창|차|양|수|과|염)$", "$1");
    }

    /** 순수 함수 - 파일 글(가벼운 칸 이름: a 위도 · o 경도 · n 이름 · s 출처 · h 개방시간 · d 장애인 칸 · f 유료 · c 손님만 · e 고도). */
    static String json(List<Toilet> list) {
        JsonObject root = new JsonObject();
        root.addProperty("_note", "산 화장실(AI 창구 toilet_near_mountain) - web.ToiletData 가 만듦, 직접 고치지 않음. s k = 국립공원공단 국립공원 화장실 공간데이터(15003468, 2014, 이용허락 제한 없음) · "
                + "s o = © OpenStreetMap contributors(ODbL - 이 파일의 OSM 부분은 ODbL), 개방시간 일부는 행정안전부 공중화장실정보(지번이 한 곳만 맞을 때). 현장과 다를 수 있음.");
        JsonArray a = new JsonArray();
        for (Toilet t : list) {
            JsonObject o = new JsonObject();
            o.addProperty("a", t.lat());
            o.addProperty("o", t.lon());
            if (t.name() != null) o.addProperty("n", t.name());
            o.addProperty("s", t.src());
            if (t.hours() != null) o.addProperty("h", t.hours());
            if (t.disabled()) o.addProperty("d", 1);
            if (t.fee()) o.addProperty("f", 1);
            if (t.customers()) o.addProperty("c", 1);
            if (t.ele() != null) o.addProperty("e", t.ele());
            a.add(o);
        }
        root.add("t", a);
        return new GsonBuilder().disableHtmlEscaping().create().toJson(root) + "\n";
    }

    /** 칸 이름 끝 괄호 안 영문 이름으로도 찾음("명칭_한글(KOR_NM)" → KOR_NM). */
    private static String v(Map<String, String> r, String k) {
        String s = r.get(k);
        if (s != null) return s;
        for (var e : r.entrySet()) if (e.getKey().endsWith("(" + k + ")")) return e.getValue();
        return null;
    }

    private static List<Map<String, String>> tsv(Path f) throws Exception {
        List<String> lines = Files.readAllLines(f, StandardCharsets.UTF_8);
        String[] h = lines.get(0).replace("﻿", "").split("\t", -1);
        List<Map<String, String>> out = new ArrayList<>();
        for (String line : lines.subList(1, lines.size())) {
            if (line.isBlank()) continue;
            String[] c = line.split("\t", -1);
            Map<String, String> m = new LinkedHashMap<>();
            for (int i = 0; i < h.length; i++) m.put(h[i], i < c.length ? c[i] : "");
            out.add(m);
        }
        return out;
    }

    /** 쉼표 · 큰따옴표 CSV(행안부 - 줄 안 줄바꿈 없음, PC-114). 원본에 CP949 로 안 읽히는 바이트가 몇 있어 그 글자만 바꿔 읽음(new String). */
    private static List<Map<String, String>> csv(Path f, Charset cs) throws Exception {
        List<String> lines = List.of(new String(Files.readAllBytes(f), cs).split("\r?\n"));
        List<String> h = cells(lines.get(0));
        List<Map<String, String>> out = new ArrayList<>();
        for (String line : lines.subList(1, lines.size())) {
            List<String> c = cells(line);
            Map<String, String> m = new HashMap<>();
            for (int i = 0; i < h.size(); i++) m.put(h.get(i), i < c.size() ? c.get(i) : "");
            out.add(m);
        }
        return out;
    }

    private static List<String> cells(String line) {
        List<String> out = new ArrayList<>();
        StringBuilder b = new StringBuilder();
        boolean q = false;
        for (int i = 0; i < line.length(); i++) {
            char ch = line.charAt(i);
            if (q) {
                if (ch == '"' && i + 1 < line.length() && line.charAt(i + 1) == '"') { b.append('"'); i++; }
                else if (ch == '"') q = false;
                else b.append(ch);
            } else if (ch == '"') q = true;
            else if (ch == ',') { out.add(b.toString()); b.setLength(0); }
            else b.append(ch);
        }
        out.add(b.toString());
        return out;
    }

    private static boolean inKorea(Double lat, Double lon) {
        return lat != null && lon != null && lat > 32 && lat < 39 && lon > 124 && lon < 132;
    }

    private static Double num(String s) {
        try {
            return s == null || s.isBlank() ? null : Double.valueOf(s.trim());
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static double round(double d) {
        return Math.round(d * 1e6) / 1e6;
    }

    private static String blank(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    private static String lower(String s) {
        return s == null ? null : s.strip().toLowerCase(Locale.ROOT);
    }
}
