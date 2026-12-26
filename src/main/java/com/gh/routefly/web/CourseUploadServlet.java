package com.gh.routefly.web;

import java.io.BufferedReader;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 내 기록 → 코스로 올리기(2026-10-31 홍TV님 "이 기록을 코스로 올리기 - 일단 나만 보이게"). 운영자 기기(/stats 쿠키)만.
 * <ul>
 *   <li>GET /api/course-upload → {owner} - 화면이 단추를 보일지</li>
 *   <li>POST /api/course-upload {name, kind, gpx, maker} → 올림 폴더(course.inboxDir, 기본 /opt/routefly/course-inbox)의 kind/u-날짜-시각.gpx
 *       - routefly-batch courseImport 가 매시 :07 에 읽어 코스로(높이는 지형 자료로 다시). maker(만든 이, 20자까지 · 비우면 routefly)는 CourseMakers 파일에(2026-11-01)</li>
 * </ul>
 * 받은 GPX 는 그대로 두지 않고 점(위도 · 경도 · 높이)만 다시 써 시각 · 사진 메모는 남기지 않습니다.
 */
@WebServlet(urlPatterns = {"/api/course-upload"})
public class CourseUploadServlet extends HttpServlet {

    /** 이름에 쓸 수 없는 글자 - 꺾쇠 · & · 제어(C0 · C1) · 줄 · 문단 나눔(U+2028 · U+2029). CourseSubmitServlet.clean 과 같은 무리. */
    static final java.util.regex.Pattern BAD_NAME = java.util.regex.Pattern.compile("[<>&\\p{Cc}\\p{Zl}\\p{Zp}]");

    private static final long serialVersionUID = 1L;
    static final int MAX_BODY = 3 * 1024 * 1024, MIN_POINTS = 10, MAX_POINTS = 50_000;
    /** 이웃 두 점 사이 한도(m) - js/course-kit.js JOIN_GAP_M 과 같게. */
    static final double JUMP_MAX_M = 200;
    static final String DEFAULT_DIR = "/opt/routefly/course-inbox";
    /** 점 하나의 속성 · 안쪽 글 길이 한도 - 정규식(.*?) 대신 앞으로만 훑어 큰 글도 한 번만 읽음(2026-11-02 홍TV님 점검: 닫히지 않은 "<trkpt " 8만 자에 7.8초). */
    static final int MAX_ATTR = 1024, MAX_PT_BODY = 4096;
    private static final Pattern LAT = Pattern.compile("\\blat\\s*=\\s*\"(-?\\d{1,3}(?:\\.\\d+)?)\""), LON = Pattern.compile("\\blon\\s*=\\s*\"(-?\\d{1,3}(?:\\.\\d+)?)\"");
    private static final Pattern ELE = Pattern.compile("<ele>\\s*(-?\\d{1,5}(?:\\.\\d+)?)\\s*</ele>");

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        JsonObject o = new JsonObject();
        o.addProperty("success", true);
        o.addProperty("owner", PartyServlet.owner(req));
        Json.write(resp, 200, o, false);
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if (!PartyServlet.owner(req)) { Json.fail(resp, 403, "관리자 기기에서만 쓸 수 있습니다."); return; }
        String ct = req.getContentType();
        if (ct == null || !ct.toLowerCase(Locale.ROOT).startsWith("application/json")) { Json.fail(resp, 415, "요청을 읽지 못했습니다."); return; }
        JsonObject in = body(req, resp);
        if (in == null) return;
        String dirName = RouteflyConfig.get("course.inboxDir");
        File dir = new File(dirName == null || dirName.isBlank() ? DEFAULT_DIR : dirName.trim());
        if (!dir.isDirectory()) { Json.fail(resp, 503, "서버에 올림 폴더가 없습니다(설정 필요)."); return; }
        try {
            String name = str(in, "name"), kind = str(in, "kind"), maker = CourseSubmitServlet.clean(str(in, "maker")), from = CourseSubmitServlet.clean(str(in, "from")).trim();
            List<double[]> pts = points(str(in, "gpx"));
            String why = check(name, kind, pts);
            if (why == null && maker.codePointCount(0, maker.length()) > CourseSubmitServlet.SENDER_MAX) why = "만든 이는 20자 안으로 적어 주세요.";
            // "routefly" 는 비워 둘 때(운영자가 만든 코스)의 이름 - 보낸 사람 이름으로 넣으면 남의 코스가 우리 코스처럼 💾 받기가 열림(점검 14차 B4)
            if (why == null && "routefly".equalsIgnoreCase(maker.trim())) why = "만든 이가 routefly 이면 비워 두세요(비우면 routefly 로 나옵니다).";
            if (why == null && from.codePointCount(0, from.length()) > FROM_MAX) why = "길 출처는 " + FROM_MAX + "자 안으로 적어 주세요.";
            if (why != null) { Json.fail(resp, 400, why); return; }
            String id = save(dir, name.trim(), kind, pts, maker, from, CourseMakers.STORE, System.currentTimeMillis());
            if (id == null) { Json.fail(resp, 409, "잠시 뒤 다시 올려 주세요."); return; }
            JsonObject o = new JsonObject();
            o.addProperty("success", true);
            o.addProperty("id", id);
            o.addProperty("points", pts.size());
            Json.write(resp, 200, o, false);
        } catch (Exception e) {
            Json.fail(resp, 500, "올리지 못했습니다.");
        }
    }

    /** 길 출처 글자 수 한도(studio.js nameForm 의 maxlength 와 같음). */
    static final int FROM_MAX = 40;

    /**
     * 올림 폴더의 kind/u-날짜-시각.gpx 로 쓰고(임시 파일 → 옮김) 만든 이를 남김(CourseMakers - "" 이면 routefly, 2026-11-01 홍TV님 "만든 이는 이름에서 빼고 따로").
     * from 은 길 출처("" 이면 없음 - 2026-12-04 홍TV님, 공공 코스를 이어 올린 코스). 같은 번호가 있으면 null.
     */
    static synchronized String save(File dir, String name, String kind, List<double[]> pts, String maker, String from, CourseMakers makers, long now) throws IOException {
        // synchronized + 같은 초면 -2 ~ -9(점검 19차 S4 - 같은 초에 두 번 올리면 exists 와 쓰기 사이에 앞 GPX · 만든 이 줄이 말없이 덮였음)
        String id = "u-" + ZonedDateTime.ofInstant(java.time.Instant.ofEpochMilli(now), ZoneId.of("Asia/Seoul")).format(DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss"));
        File kd = new File(dir, kind);
        // kind 폴더는 만들기만 하고 권한은 손대지 않음 - setPosixFilePermissions 가 setgid(2750)를 지워, 새 파일 묶음이 tomcat 이 되어
        // 배치(routefly 묶음)가 AccessDenied 로 못 읽었음(2026-11-16 PC: 종주 5개가 11-15 부터 코스 목록에 안 들어감). 새 폴더는 부모의 setgid · 묶음을 이어받음
        if (!kd.isDirectory() && !kd.mkdir()) throw new IOException("올림 폴더를 만들지 못함");
        File out = new File(kd, id + ".gpx");
        for (int i = 2; out.exists() && i <= 9; i++) out = new File(kd, id + "-" + i + ".gpx");
        if (out.exists()) return null;
        id = out.getName().substring(0, out.getName().length() - 4);
        // 처음부터 640 으로 만들어 한 번 쓰고 옮김(점검 16차 G12: 기본 권한으로 만든 뒤 chmod 하던 사이 · 남은 .tmp 바로 가기 · 실패하면 .tmp 가 남던 것) -
        // setgid 가 없어도 파일 묶음을 폴더 묶음으로(톰캣이 그 묶음 소속일 때만 됨)
        PrivateFile.write(out.toPath(), gpx(name, kind, pts).getBytes(StandardCharsets.UTF_8), "rw-r-----", tmp -> sameGroup(tmp, kd.toPath()));
        makers.put(id, maker, from, now);
        return id;
    }

    /** 본문 JSON(MAX_BODY 글자까지) - 못 읽으면 실패 응답을 쓰고 null. 코스 보내기(CourseSubmitServlet)도 같이 씀(2026-11-01 홍TV님). */
    static JsonObject body(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        try {
            StringBuilder sb = new StringBuilder();
            char[] buf = new char[8192];
            BufferedReader r = req.getReader();
            for (int n; (n = r.read(buf)) > 0;) {
                sb.append(buf, 0, n);
                if (sb.length() > MAX_BODY) { Json.fail(resp, 413, "GPX 가 너무 큽니다."); return null; }
            }
            return JsonParser.parseString(sb.toString()).getAsJsonObject();
        } catch (Exception e) {
            Json.fail(resp, 400, "요청을 읽지 못했습니다.");
            return null;
        }
    }

    /** 파일 묶음(group)을 폴더 묶음으로 - 이미 같거나, 바꿀 수 없으면(윈도우 · 그 묶음 소속이 아님) 그대로. */
    static void sameGroup(java.nio.file.Path file, java.nio.file.Path dir) {
        try {
            Object g = Files.getAttribute(dir, "posix:group");
            if (!g.equals(Files.getAttribute(file, "posix:group"))) Files.setAttribute(file, "posix:group", g);
        } catch (Exception e) {
            // 윈도우(PC 개발) · 바꿀 권한 없음 - 폴더 setgid 에 맡김
        }
    }

    static String str(JsonObject o, String k) {
        return o.has(k) && o.get(k).isJsonPrimitive() ? o.get(k).getAsString() : null;
    }

    /** 순수 함수 - GPX 글 → 점 [위도, 경도, 높이(없으면 NaN)]. 속성 순서 · 높이 없는 점 · 빈 태그(<trkpt …/>)도. */
    static List<double[]> points(String gpx) {
        List<double[]> out = new ArrayList<>();
        if (gpx == null || gpx.length() > MAX_BODY) return out;
        int i = 0, gt = -1, close = -1;   // 다음 '>' · "</trkpt>" 자리는 지나갔을 때만 다시 찾음 - 글 전체를 한 번만 훑음
        while (out.size() <= MAX_POINTS && (i = gpx.indexOf("<trkpt", i)) >= 0) {
            int a = i + 6;
            i = a;
            if (a < gpx.length() && (Character.isLetterOrDigit(gpx.charAt(a)) || gpx.charAt(a) == '_')) continue;   // <trkptx 같은 다른 태그
            if (gt < a && (gt = gpx.indexOf('>', a)) < 0) break;
            if (gt - a > MAX_ATTR) continue;
            boolean empty = gt > a && gpx.charAt(gt - 1) == '/';
            String attrs = gpx.substring(a, empty ? gt - 1 : gt), body = "";
            if (empty) {
                i = gt + 1;
            } else {
                if (close <= gt && (close = gpx.indexOf("</trkpt>", gt + 1)) < 0) close = Integer.MAX_VALUE;   // 뒤에는 빈 태그만 남음
                if (close - gt - 1 > MAX_PT_BODY) continue;
                body = gpx.substring(gt + 1, close);
                i = close + 8;
            }
            Matcher la = LAT.matcher(attrs), lo = LON.matcher(attrs);
            if (!la.find() || !lo.find()) continue;
            Matcher e = ELE.matcher(body);
            out.add(new double[] {Double.parseDouble(la.group(1)), Double.parseDouble(lo.group(1)), e.find() ? Double.parseDouble(e.group(1)) : Double.NaN});
        }
        return out;
    }

    /** 순수 함수 - 받을지(받으면 null, 아니면 까닭). 이름 2~60자 · 종류 hike/walk/bike · 점 10개 이상 · 한국 안 · 300m 이상. */
    static String check(String name, String kind, List<double[]> pts) {
        if (name == null || name.trim().length() < 2 || name.trim().length() > 60) return "코스 이름은 2~60자로 적어 주세요.";
        // find 로(점검 11차 B3 - matches 의 . 은 U+2028 · U+0085 를 못 넘어 그 뒤 < 가 통과했음), C1 제어 · 줄 · 문단 나눔 글자도
        if (BAD_NAME.matcher(name).find()) return "코스 이름에 쓸 수 없는 글자가 있습니다.";
        if (kind == null || !kind.matches("hike|walk|bike")) return "종류가 맞지 않습니다.";
        if (pts.size() < MIN_POINTS) return "기록 점이 너무 적습니다.";
        if (pts.size() > MAX_POINTS) return "기록 점이 너무 많습니다.";
        double len = 0;
        for (int i = 0; i < pts.size(); i++) {
            double[] p = pts.get(i);
            if (p[0] < 33 || p[0] > 39 || p[1] < 124 || p[1] > 132) return "한국 밖 점이 있습니다.";
            if (i > 0) {
                double g = distM(pts.get(i - 1), p);
                // 곧은 선(이웃 점 사이 JUMP_MAX_M 넘게) - 산을 가로지르는 선은 코스로 받지 않음(2026-11-16 홍TV님 "이런 코스는 만들면 안 돼잖아", 화면 RF.JOIN_GAP_M 과 같게)
                if (g > JUMP_MAX_M) return String.format(java.util.Locale.ROOT, "%.1fkm 지점에 %dm 곧은 선이 있습니다. 그 사이를 고친 뒤 올려 주세요.", len / 1000, Math.round(g));
                len += g;
            }
        }
        return len < 300 ? "기록이 너무 짧습니다(300m 미만)." : null;
    }

    /** 순수 함수 - 점만 다시 쓴 GPX(시각 · 사진 메모 없음). */
    static String gpx(String name, String kind, List<double[]> pts) {
        StringBuilder sb = new StringBuilder("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<gpx version=\"1.1\" creator=\"routefly upload\" xmlns=\"http://www.topografix.com/GPX/1/1\">\n<trk><name>")
                .append(xml(name)).append("</name><type>").append(kind).append("</type><trkseg>\n");   // 이름의 & < > 는 글자로(2026-11-16 - 그대로 넣으면 배치가 GPX 를 못 읽음)
        for (double[] p : pts) {
            sb.append("<trkpt lat=\"").append(p[0]).append("\" lon=\"").append(p[1]).append("\">");
            if (!Double.isNaN(p[2])) sb.append("<ele>").append(Math.round(p[2])).append("</ele>");
            sb.append("</trkpt>\n");
        }
        return sb.append("</trkseg></trk>\n</gpx>\n").toString();
    }

    /** 순수 함수 - XML 글 칸에 넣을 꼴(& < > "). */
    static String xml(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }

    static double distM(double[] a, double[] b) {
        double kx = 111320 * Math.cos(Math.toRadians((a[0] + b[0]) / 2)), ky = 110540;
        return Math.hypot((a[1] - b[1]) * kx, (a[0] - b[0]) * ky);
    }
}
