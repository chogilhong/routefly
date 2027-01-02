package com.gh.routefly.web;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 운영 통계(2026-10-15 홍TV님 - 제휴 심사 · 인기 산 보기). 화면 · 산 페이지마다 하루 방문 수, 하루 방문자 수, 검색 로봇 수 - 숫자만.
 *
 * <ul>
 *   <li>개인을 알아볼 수 있는 것은 남기지 않음: 방문자 수는 IP 를 그 날만 쓰는 무작위 소금과 함께 해시해 메모리에서만 견주고(날이 바뀌면 버림),
 *       파일에는 날짜별 숫자만 씀. 쿠키 · 외부 분석 도구 없음.</li>
 *   <li>들어온 곳(2026-10-15 홍TV님): Referer 의 도메인만 보고 네이버 · 구글 · 다음 · 카카오 … 가운데 하나로 묶어 그 수만 셈(주소 · 검색어는 버림).</li>
 *   <li>파일: 설정 {@code stats.dir}(없으면 톰캣 폴더/routefly-stats)/stats.json - 10분마다와 내려갈 때 씀, 400일치.</li>
 * </ul>
 */
final class Stats {
    // 요청마다 쓰는 글자 검사는 미리 만들어 둠(2026-10-29 점검 - 수집기가 몰릴 때 요청마다 다시 만들었음). 뜻은 예전 matches(".*(…).*") 와 같음(find)
    private static final java.util.regex.Pattern EN_SLUG = java.util.regex.Pattern.compile("[A-Za-z0-9-]{1,40}"), HTML_PAGE = java.util.regex.Pattern.compile("/[a-z]+\\.html"),
            UA_PREVIEW = java.util.regex.Pattern.compile("facebookexternalhit|kakaotalk-scrap|kakaostory-og|twitterbot|slackbot|telegrambot|discordbot|whatsapp|linkedinbot|skypeuripreview|line-poker|bandbot|naverbot-preview"),
            // mediapartners-google: 애드센스 광고 확인 로봇 - 이름에 bot 이 없어 사람으로 셌음(2026-11-06 한 곳이 12분에 화면 300 · js 도 돌려 /api/seen 냄)
            UA_SEARCH = java.util.regex.Pattern.compile("googlebot|google-inspectiontool|mediapartners-google|bingbot|yeti/|daum/|daumoa|duckduckbot|baiduspider|yandex|applebot|slurp|seznambot|petalbot|coccoc"),
            UA_TEST = java.util.regex.Pattern.compile("headless|python|curl|wget|playwright|node-fetch|axios|go-http|java/|okhttp|httpclient|powershell|claude/|electron/"),
            // "+http(s)://" - 이름표에 제 누리집 주소를 단 수집기(사람 브라우저는 달지 않음). 2026-11-10 Infrawatch("(compatible; Infrawatch/1.0; +https://infrawat.ch/)")가 사람으로 셌음
            UA_BOT = java.util.regex.Pattern.compile("bot|crawl|spider|scrap|\\+https?://"),
            // 판 번호를 박아 둔 크롬 흉내 수집기(2026-11-06 PC 접속 기록: "Chrome/124.0.6367.207" 42곳 · 곳마다 화면 1개 · css · js 0 - 방문자만 3.7배로 부풀림,
            // 10-29 의 "Chrome/124.0.0.0" 은 nginx 가 403). 사람 크롬은 저절로 판이 올라가 이 두 판에 머물지 않음
            UA_FIXED_CHROME = java.util.regex.Pattern.compile("chrome/124\\.0\\.(0\\.0|6367\\.207) safari/537\\.36$"
                    // 같은 꼴의 옛 아이폰 흉내(iOS 13.2.3 · Safari 13.0.3 - 2019년 판, 날마다 8 ~ 9곳 · js 0, 11-05 · 11-06 PC 접속 기록)
                    + "|iphone os 13_2_3 like mac os x.*version/13\\.0\\.3 "
                    // 판 고정 Firefox 120 · 133 · 135(맥 · 윈도) · 맥 Safari 15.6.1 · 16.0 - 11-06 부터 날마다 js 0, 11-12 부터 급증(11-12 62곳 · 11-13 아침 40곳, PC 접속 기록 - src/test/resources/ua/ua-2026-11-13-fixed.txt)
                    + "|; rv:(120|133|135)\\.0\\) gecko/20100101 firefox/(120|133|135)\\.0$"
                    + "|intel mac os x 10_15_7\\) applewebkit/605\\.1\\.15 \\(khtml, like gecko\\) version/(15\\.6\\.1|16\\.0) safari/605\\.1\\.15$");

    private static final Logger log = LogManager.getLogger(Stats.class);
    static final int KEEP_DAYS = 400;

    /** 날짜 → {"pages":{화면: 수}, "uniq": 방문자 수, "bots": 로봇 수, "botKinds":{검색 · 미리보기 · 시험 · 기타: 수}(10-21 부터)} */
    private static final TreeMap<String, JsonObject> DAYS = new TreeMap<>();
    private static String today = "";
    private static final Set<String> seen = new HashSet<>();
    /** 그 날 화면 js 가 돈 방문자 · 보안 머리글이 빠진 방문자(사람 확인, 2026-10-22) - seen 처럼 날이 바뀌면 버림. */
    private static final Set<String> jsSeen = new HashSet<>(), susSeen = new HashSet<>(), appSeen = new HashSet<>(), appSigSeen = new HashSet<>();   // appSeen - 그 가운데 routefly 앱 안(2026-11-11)
    /** 그 날 광고 카드를 누른 (사람 해시 | 자리) - 한 사람이 한 자리를 여러 번 눌러도 한 번(2026-11-24). */
    private static final Set<String> adSeen = new HashSet<>();
    private static final Set<String> jsPageSeen = new HashSet<>();   // 사람 확인 순위 - "사람|화면" 하루 한 번(2026-11-26)
    /** 그 날 기능을 쓴 (사람 해시 | 기능) - 한 사람이 같은 기능을 여러 번 써도 하루 한 번(2027-01-02 쓰임 세기). */
    private static final Set<String> useSeen = new HashSet<>();
    private static byte[] salt = new byte[16];
    private static boolean loaded = false, dirty = false;
    /**
     * 그 날 본 사람 집합들(이름 → 집합) - 서버를 다시 켜도 같은 사람을 다시 첫 방문으로 세지 않게 그 날 것만 seen-today.json 에 두고 날이 바뀌면 지움
     * (2026-12-25 홍TV님 "겹쳐 세기 고쳐" - 그 날 네 번 다시 켜 사람 확인이 78 로 겹쳐 셈, PC-287). 해시는 그 날 소금과 함께라 다음 날에는 쓸 수 없음.
     */
    private static final Map<String, Set<String>> SETS = seenSets();

    private static Map<String, Set<String>> seenSets() {
        Map<String, Set<String>> m = new java.util.LinkedHashMap<>();
        m.put("seen", seen);
        m.put("js", jsSeen);
        m.put("sus", susSeen);
        m.put("app", appSeen);
        m.put("appSig", appSigSeen);
        m.put("ad", adSeen);
        m.put("jsPage", jsPageSeen);
        m.put("use", useSeen);
        return java.util.Collections.unmodifiableMap(m);
    }

    /** 순수 함수 - 그 날 본 사람 집합 · 소금을 파일에 둘 꼴로. */
    static JsonObject seenSnapshot(String date, byte[] salt, Map<String, Set<String>> sets) {
        JsonObject o = new JsonObject();
        o.addProperty("date", date);
        o.addProperty("salt", java.util.HexFormat.of().formatHex(salt));
        sets.forEach((k, v) -> {
            com.google.gson.JsonArray a = new com.google.gson.JsonArray();
            v.forEach(a::add);
            o.add(k, a);
        });
        return o;
    }

    /** 순수 함수 - 파일의 날이 date 와 같으면 소금 · 집합을 되살리고 true, 다른 날 · 잘못된 꼴이면 아무것도 바꾸지 않고 false. */
    static boolean seenRestore(JsonObject o, String date, byte[] salt, Map<String, Set<String>> sets) {
        try {
            if (o == null || !o.has("date") || !date.equals(o.get("date").getAsString())) return false;
            byte[] s = java.util.HexFormat.of().parseHex(o.get("salt").getAsString());
            if (s.length != salt.length) return false;
            Map<String, java.util.List<String>> got = new java.util.HashMap<>();
            for (String k : sets.keySet()) {
                java.util.List<String> l = new java.util.ArrayList<>();
                if (o.has(k)) for (com.google.gson.JsonElement e : o.getAsJsonArray(k)) if (l.size() < SEEN_MAX) l.add(e.getAsString());
                got.put(k, l);
            }
            System.arraycopy(s, 0, salt, 0, salt.length);
            sets.forEach((k, v) -> { v.clear(); v.addAll(got.get(k)); });
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    private Stats() {
    }

    /**
     * 순수 함수 - 셀 화면 이름. 산 페이지는 "/m/가야산", 화면 파일은 "/hike.html" 처럼, 공유 링크는 "/s/", 코스 페이지는 "/c/". 그 밖(api · js · 그림)은 null.
     * path 는 컨텍스트를 뺀 경로.
     */
    /** 순수 함수 - 코스 소개 페이지(/c/<코스>)의 코스 번호, 아니면 null(2026-10-21 홍TV님 "인기 코스 상위 20"). */
    static String courseKey(String path) {
        if (path == null || !path.startsWith("/c/")) return null;
        String id = path.substring(3);
        return CourseQueries.validId(id) ? id : null;
    }

    static String pageKey(String path) {
        if (path == null) return null;
        // 첫 주소 "/" 는 따로(2026-11-02 홍TV님 점검: 11-02 부터 "/" 가 산 모음 · index.html#c= 로 넘기는 작은 화면이라 #c= 링크 한 번이 "/" + index.html 두 번으로 셌음)
        if (path.equals("/")) return "/";
        if (path.startsWith("/m/")) {
            String n = MountainServlet.decode(path.substring(3));   // 잘못된 % 꼴은 세지 않음(2026-11-01 점검)
            if (n == null) return null;
            n = n.trim();
            return n.isEmpty() ? "/m/" : n.length() > 40 ? null : "/m/" + n;
        }
        if (path.startsWith("/en/m/")) {   // 영어 산 페이지 - slug(영문 · 숫자 · -)만
            String n = path.substring(6);
            return n.isEmpty() ? "/en/m/" : EN_SLUG.matcher(n).matches() ? "/en/m/" + n.toLowerCase() : null;
        }
        if (path.startsWith("/s/")) return "/s/";
        if (path.startsWith("/c/")) return "/c/";
        if (path.startsWith("/tide/")) return "/tide/";   // 출조 포인트 페이지(15차 E1) - 한 줄로   // 코스 소개 페이지(2026-10-19) - 화면별 표에는 한 줄로, 코스마다는 courseKey 로 따로(10-21)
        if (HTML_PAGE.matcher(path).matches()) return path;
        return null;
    }

    /**
     * 순수 함수 - 로봇 종류(2026-10-20 홍TV님 "나눠서 세기"). 사람이면 null.
     * 다음 · 네이버 앱 안 브라우저(DaumApps · NAVER(inapp))는 사람이라 "daum/" · "yeti/" 처럼 수집기 이름만 봄(전에는 "daum" 으로 다음 앱 손님을 로봇으로 셌음).
     * 미리보기(카톡 · 페이스북 등 링크 붙일 때) · 검색(구글 · 네이버 · 다음 · 빙 등) · 시험(curl · headless 브라우저 등 - 우리 점검 포함) · 기타(SEO · AI 수집기 등).
     */
    static String botKind(String ua, String acceptLanguage) {
        String k = botKind(ua);
        // 판 번호를 박아 둔 크롬 흉내 수집기는 통계에서 로봇("기타")으로 - 접속 분석(Access.kind)은 botKind(ua) 를 써서 예전처럼 "오래된 크롬" 으로 따로 보임
        if (k == null && ua != null && UA_FIXED_CHROME.matcher(ua.toLowerCase()).find()) return "기타";
        // 브라우저 이름을 대지만 언어 설정(Accept-Language)을 안 보냄 - 사람 브라우저 · 앱은 늘 보냄. 10-21 통계에서 PC 방문자 215명이 한 사람 1.3 화면이라 수상했음
        return k == null && (acceptLanguage == null || acceptLanguage.isBlank()) ? "숨은 로봇" : k;
    }

    static String botKind(String ua) {
        if (ua == null || ua.isBlank()) return "시험";
        String u = ua.toLowerCase();
        if (UA_PREVIEW.matcher(u).find()) return "미리보기";
        if (UA_SEARCH.matcher(u).find()) return "검색";
        if (UA_TEST.matcher(u).find()) return "시험";   // claude/ · electron/ - Claude 앱 · PC Claude(2026-10-21 PC 접속 기록)
        if (UA_BOT.matcher(u).find()) return "기타";
        return null;
    }

    /**
     * 순수 함수 - 사람으로 셌지만 의심스러운 방문(2026-10-22 홍TV님 "언어 설정을 넣으면 구분을 못하겠네"). 로봇으로 빼지는 않고 따로 셈 - 예전 아이폰(iOS 16.4 전) ·
     * 오래된 브라우저도 걸릴 수 있어서. 요즘 브라우저(크롬 · 엣지 · 삼성 · 파이어폭스 · 사파리 · 앱 안 브라우저)는 화면을 열 때 늘 Sec-Fetch-Mode 를 보내고,
     * 크롬 계열(UA 에 Chrome/)은 sec-ch-ua 도 보냄 - 언어 설정만 흉내 낸 수집 프로그램은 이것을 빠뜨리기 쉬움. 의심 없으면 null.
     */
    static String suspect(String ua, String secFetchMode, String secChUa) {
        if (secFetchMode == null || secFetchMode.isBlank()) return "보안 머리글 없음";
        if (ua != null && ua.contains("Chrome/") && (secChUa == null || secChUa.isBlank())) return "크롬 표식 없음";
        return null;
    }

    /**
     * 화면 js 가 돌았다는 신호(js/seen.js → /api/seen). 그 날 사람으로 센 방문자(seen)에서 온 것만, 한 사람 한 번 - 아무나 보내 숫자를 부풀리지 못하게.
     * app - routefly 앱 안에서 보냄(seen.js 가 window.Capacitor 를 보고 ?app=1, 2026-11-11 홍TV님 "앱으로 들어온지도 알 수 있어?") - 그 날 "jsApp" 에 한 사람 한 번.
     * 같은 날 브라우저로 먼저 왔다가 앱으로 와도 앱으로 셈(사람 확인 수는 그대로 한 번). 센 것이 있으면 true.
     */
    /**
     * 앱 신호(?app=1)를 받은 수 - 운영자 · 로봇 · 사람 확인 걸러내기 전, 숫자만(2026-11-12 PC 제안: "그중 앱" 이 0 이면 신호가 안 온 것인지 걸러진 것인지 가름).
     * 같은 주소(소금 친 해시)는 하루 한 번만 - 그 날 처음이면 true(점검 10차 B4: 아무나 ?app=1 을 되풀이해 숫자 · 로그를 부풀릴 수 있었음).
     */
    static synchronized boolean appSignal(String ip) {
        load();
        if (!today.equals(LocalDate.now(WeatherServlet.KST).toString())) return false;
        JsonObject day = DAYS.get(today);
        if (day == null || appSigSeen.size() >= SEEN_MAX || !appSigSeen.add(hash(ip))) return false;   // 한도(점검 11차 B7 - IPv6 돌려 쓰기)
        day.addProperty("appSig", (day.has("appSig") ? day.get("appSig").getAsInt() : 0) + 1);
        dirty = true;
        return true;
    }

    /**
     * 앱 신호가 걸러진 까닭을 그 날 숫자로(2026-11-12 PC 제안: "그중 앱" 0 - 신호는 왔는데 관리자 · 숨은 로봇 · 방문 없음 가운데 어디서 빠지는지).
     * why - "관리자" · "확인용" · 로봇 종류(숨은 로봇 등) · "방문 없음" · "이미 셈" · "셈". 숫자만.
     */
    static synchronized void appWhy(String why) {
        load();
        if (why == null || !today.equals(LocalDate.now(WeatherServlet.KST).toString())) return;
        JsonObject day = DAYS.get(today);
        if (day == null) return;
        if (!day.has("appWhy")) day.add("appWhy", new JsonObject());
        add(day.getAsJsonObject("appWhy"), why);
        dirty = true;
    }

    /**
     * 순수 함수 - 광고 카드를 누른 화면(Referer 경로)의 자리 이름(2026-11-24 홍TV님 "광고 자리별 누름 수"). 자리가 없는 화면 · 모르는 주소는 null(세지 않음).
     * 주소 · 산 이름은 남기지 않고 자리 종류만.
     */
    static String adArea(String referer) {
        String p = SeenServlet.page(referer);
        if (p.contains("/en/m/")) return p.endsWith("/en/m/") ? "코스 모음(영어)" : "산 페이지(영어)";
        if (p.contains("/m/")) return p.endsWith("/m/") ? "코스 모음" : "산 페이지";
        if (p.contains("/c/")) return "코스 페이지";
        String[][] pages = {{"/hike.html", "따라가기 목록"}, {"/trip.html", "기록 보기 카드"}, {"/series.html", "도장"}, {"/tools.html", "별거별거"}, {"/games.html", "게임"},
            {"/tidefly.html", "출조"}, {"/dronefly.html", "드론"}, {"/party.html", "산악회 방"}, {"/party-office.html", "회사 사무실"}, {"/party-guide.html", "산악회 안내"}, {"/party-guide-en.html", "산악회 안내"}};
        for (String[] a : pages) if (p.endsWith(a[0])) return a[1];
        return null;
    }

    /**
     * 광고 카드 누름 한 번 - 그 날 "사람 확인"(화면 js 가 돈 방문자, /api/seen)만, 한 사람 · 한 자리 하루 한 번(아무나 되풀이해 부풀리지 못하게). 센 것이면 true.
     * 2026-11-24 홍TV님 "사람 확인만 통계에 잡히게" - 방문자(seen)에는 js 를 안 돌리는 수집 프로그램이 섞임.
     */
    static synchronized boolean adClick(String ip, String area) {
        load();
        if (area == null || !today.equals(LocalDate.now(WeatherServlet.KST).toString())) return false;
        String h = hash(ip);
        JsonObject day = DAYS.get(today);
        if (day == null || !jsSeen.contains(h) || adSeen.size() >= SEEN_MAX || !adSeen.add(h + "|" + area)) return false;
        if (!day.has("adClicks")) day.add("adClicks", new JsonObject());
        add(day.getAsJsonObject("adClicks"), area);
        dirty = true;
        return true;
    }

    /**
     * 셀 기능(2027-01-02 홍TV님 "그럼 두 개 다 하시오" - 발전 검토: 따라가기 화면을 연 사람 가운데 실제로 산에서 쓴 사람이 몇인지 서버가 몰랐음).
     * 화면이 보내는 것은 이 이름 하나뿐 - 위치 · 걸은 길 · 사진 · 코스 · 사람 값은 받지 않음. 이 표에 없는 이름은 세지 않음.
     */
    static final Map<String, String> USES = uses(
            "follow-start", "따라가기 시작", "follow-end", "산행 끝내고 기록 남김", "gpx-open", "GPX 열기",
            "video-make", "3D 영상 만듦", "c-follow", "코스 페이지 → 따라가기 단추", "c-safe", "코스 페이지 → 오늘 안전 단추", "c-howto", "코스 페이지 → 따라가기 사용법 영상");

    private static Map<String, String> uses(String... kv) {
        Map<String, String> m = new java.util.LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put(kv[i], kv[i + 1]);
        return java.util.Collections.unmodifiableMap(m);
    }

    /**
     * 기능 쓰임 한 번 - 그 날 "사람 확인"(화면 js 가 돈 방문자)만, 한 사람 · 한 기능 하루 한 번(아무나 되풀이해 부풀리지 못하게, adClick 과 같음). 센 것이면 true.
     * 숫자는 "그 기능을 쓴 사람 수" - 따라가기를 하루 두 번 시작해도 한 번.
     */
    static synchronized boolean use(String ip, String key) {
        load();
        if (key == null || !USES.containsKey(key) || !today.equals(LocalDate.now(WeatherServlet.KST).toString())) return false;
        String h = hash(ip);
        JsonObject day = DAYS.get(today);
        if (day == null || !jsSeen.contains(h) || useSeen.size() >= SEEN_MAX || !useSeen.add(h + "|" + key)) return false;
        if (!day.has("uses")) day.add("uses", new JsonObject());
        add(day.getAsJsonObject("uses"), USES.get(key));
        dirty = true;
        return true;
    }

    /**
     * 사람 확인 순위(2026-11-26 홍TV님 "사람 확인(js 돈 사람)만으로 센 순위") - 화면 js 가 돈 사람(jsSeen)이 본 화면을 "jsPages"(화면별 · 산 페이지) ·
     * "jsCourses"(코스 소개 페이지 코스마다)에 한 사람 · 한 화면 하루 한 번 셈. 화면은 신호의 Referer 경로(같은 곳이라 Referrer-Policy 로도 경로가 옴).
     * 그 날 실제로 열린 화면 · 코스(pages · courses 에 이미 있는 것)만 - 아무 주소나 보내 칸을 늘리지 못하게. 센 것이면 true.
     */
    static synchronized boolean jsPage(String ip, String ctx, String referer) {
        load();
        if (!today.equals(LocalDate.now(WeatherServlet.KST).toString())) return false;
        String path = SeenServlet.page(referer);
        if (ctx != null && !ctx.isEmpty() && path.startsWith(ctx + "/")) path = path.substring(ctx.length());
        String page = pageKey(path), course = courseKey(path);
        String h = hash(ip);
        JsonObject day = DAYS.get(today);
        if (page == null || day == null || !jsSeen.contains(h) || !day.getAsJsonObject("pages").has(page)) return false;
        if (course != null && !(day.has("courses") && day.getAsJsonObject("courses").has(course))) course = null;
        if (jsPageSeen.size() >= SEEN_MAX || !jsPageSeen.add(h + "|" + (course != null ? "/c/" + course : page))) return false;
        if (!day.has("jsPages")) day.add("jsPages", new JsonObject());
        add(day.getAsJsonObject("jsPages"), page);
        if (course != null) {
            if (!day.has("jsCourses")) day.add("jsCourses", new JsonObject());
            add(day.getAsJsonObject("jsCourses"), course);
        }
        dirty = true;
        return true;
    }

    /** 그 날 화면 방문으로 센 사람인가(앱 신호 까닭 가르기). */
    static synchronized boolean seenToday(String ip) {
        load();
        return today.equals(LocalDate.now(WeatherServlet.KST).toString()) && seen.contains(hash(ip));
    }

    static synchronized boolean js(String ip, String device, boolean app) {
        load();
        if (!today.equals(LocalDate.now(WeatherServlet.KST).toString())) return false;
        String h = hash(ip);
        if (!seen.contains(h)) return false;
        JsonObject day = DAYS.get(today);
        if (day == null) return false;
        // 앱은 모바일만(2026-11-12 점검: ?app=1 은 화면이 보내는 값이라 PC 도 섞이면 "그중 앱" 이 모바일의 100% 를 넘을 수 있었음)
        boolean first = jsSeen.size() < SEEN_MAX && jsSeen.add(h), inApp = app && "모바일".equals(device) && appSeen.size() < SEEN_MAX && appSeen.add(h);   // 한도(점검 11차 B7)
        if (first) {
            if (!day.has("jsUniq")) day.add("jsUniq", new JsonObject());
            add(day.getAsJsonObject("jsUniq"), device);
            if (!day.has("jsApp")) day.addProperty("jsApp", 0);   // 앱 손님이 없는 날도 0 으로(빈칸 "-" 이면 그 날이 빠져 비율이 부풀었음, 2026-11-12 점검)
        }
        if (inApp) day.addProperty("jsApp", (day.has("jsApp") ? day.get("jsApp").getAsInt() : 0) + 1);
        if (first || inApp) dirty = true;
        return first || inApp;
    }

    /**
     * 순수 함수 - 사람이 연 화면인가. 서비스워커가 처음 설치될 때 화면 파일(hike · about · park · route · series · privacy · anbu · tools …)을
     * 한꺼번에 받아 두는데, 그것까지 세면 한 사람이 화면 9~10개를 본 것으로 잡혔음(2026-10-20 홍TV님 "통계가 이상").
     * sw.js 가 그 받기에 X-RF-Prefetch: 1 을 붙임(rf-shell-v23 부터) - 붙은 것은 안 셈. Sec-Fetch-Dest 는 서비스워커가 넘겨준 화면도 empty 라 못 씀.
     */
    static boolean isPageView(String prefetch) {
        return prefetch == null;
    }

    /** 순수 함수 - 모바일 · PC(2026-10-20 홍TV님). 휴대폰 · 태블릿 · 따라가기 앱(안드로이드 웹뷰)은 모바일. */
    static String device(String ua) {
        if (ua == null) return "PC";
        String u = ua.toLowerCase();
        return u.contains("mobi") || u.contains("android") || u.contains("iphone") || u.contains("ipad") ? "모바일" : "PC";
    }

    /** 들어온 곳 묶음 - 도메인 끝이 이것이면 그 이름. */
    private static final String[][] SOURCES = {
        {"naver.com", "네이버"}, {"naver.me", "네이버"}, {"google.", "구글"}, {"daum.net", "다음"}, {"kakao.com", "카카오"}, {"kakaocdn.net", "카카오"},
        {"bing.com", "빙"}, {"zum.com", "줌"}, {"instagram.com", "인스타그램"}, {"facebook.com", "페이스북"}, {"youtube.com", "유튜브"},
        {"x.com", "X(트위터)"}, {"t.co", "X(트위터)"}, {"band.us", "밴드"}, {"duckduckgo.com", "덕덕고"}, {"chatgpt.com", "ChatGPT"}, {"claude.ai", "Claude"}};

    /** AI 창구(/api/mcp) 답의 산 페이지 주소 꼬리표 ?from= 값(McpServlet.pageUrl). */
    static final String FROM_MCP = "mcp";

    /** 순수 함수 - 들어온 곳 이름. 주소 꼬리표 from=mcp 이면 "AI 도구(MCP)"(PlayMCP · ChatGPT · Claude 등 AI 답의 링크), 아니면 source(referer, host). */
    static String source(String from, String referer, String host) {
        String s = source(referer, host);
        return FROM_MCP.equals(from) && s != null ? "AI 도구(MCP)" : s;
    }

    /**
     * 순수 함수 - 들어온 곳 이름. Referer 가 없으면 "직접 · 앱", 이 사이트 안에서 옮겨 다닌 것은 null(세지 않음), 모르는 곳은 "그 밖".
     * host - 이 사이트 이름(요청의 Host).
     */
    static String source(String referer, String host) {
        if (referer == null || referer.isBlank()) return "직접 · 앱";
        String h;
        try {
            h = java.net.URI.create(referer.trim()).getHost();
        } catch (Exception e) {
            return "그 밖";
        }
        if (h == null) return "그 밖";
        h = h.toLowerCase();
        if (h.equals(host) || h.equals("localhost") || h.endsWith(".trycloudflare.com")) return null;
        for (String[] s : SOURCES) {
            String d = s[0];
            if (d.endsWith(".") ? h.startsWith(d) || h.contains("." + d) : h.equals(d) || h.endsWith("." + d)) return s[1];
        }
        return "그 밖";
    }

    /** 한 번 셈. ip 는 해시해 그 날 메모리에서만 견줌. src - 들어온 곳(source, null 이면 안 셈). */
    /** 순수 함수 - 검색 로봇이 어느 검색엔진인지(2026-10-21 홍TV님 "빙은 검색을 안 하나?" - 로봇 종류 "검색" 을 나눠 봄). 검색 로봇이 아니면 null. */
    static String searchEngine(String ua) {
        if (ua == null) return null;
        String u = ua.toLowerCase();
        if (u.contains("googlebot") || u.contains("google-inspectiontool")) return "구글";
        if (u.contains("yeti/")) return "네이버";
        if (u.contains("daum/") || u.contains("daumoa")) return "다음";
        if (u.contains("bingbot")) return "빙";
        if (u.contains("applebot")) return "애플";
        if (u.contains("duckduckbot")) return "덕덕고";
        if (u.contains("yandex")) return "얀덱스";
        if (u.contains("baiduspider")) return "바이두";
        return "그 밖";
    }

    /** engine - 검색 로봇이면 어느 검색엔진(searchEngine), 아니면 null. sus - 사람이지만 의심스러운 까닭(suspect), 없으면 null. */
    static synchronized void hit(String page, String course, String ip, String bot, String engine, String src, String device, String sus) {
        load();
        JsonObject day = dayNow();
        if (bot != null) {   // bot - 로봇 종류(botKind), null 이면 사람
            day.addProperty("bots", day.get("bots").getAsInt() + 1);
            if (!day.has("botKinds")) day.add("botKinds", new JsonObject());
            add(day.getAsJsonObject("botKinds"), bot);
            if (engine != null) {   // 검색엔진마다(10-21 부터)
                if (!day.has("engines")) day.add("engines", new JsonObject());
                add(day.getAsJsonObject("engines"), engine);
            }
        } else {
            JsonObject pages = day.getAsJsonObject("pages");
            if (pages.has(page) || pages.size() < PAGES_MAX) pages.addProperty(page, (pages.has(page) ? pages.get(page).getAsInt() : 0) + 1);   // 하루 화면 칸 한도(점검 17차 S1 - /m/아무글자/ 301 로 칸을 끝없이 늘릴 수 있었음)
            String h = hash(ip);
            // 하루 방문자 칸 한도(2026-10-28 보안 점검: 화면은 횟수 제한이 없어 IPv6 주소를 바꿔 가며 수백만 칸을 채울 수 있었음) - 넘으면 방문자 수만 더 세지 않음
            boolean first = seen.size() < SEEN_MAX && seen.add(h);
            if (sus != null && device != null && susSeen.size() < SEEN_MAX && susSeen.add(h)) {   // 의심 방문자 - 기기마다(10-22 부터), 한 사람 한 번
                if (!day.has("sus")) day.add("sus", new JsonObject());
                add(day.getAsJsonObject("sus"), device);
            }
            if (first) day.addProperty("uniq", day.get("uniq").getAsInt() + 1);
            if (device != null) {   // dev: 화면 수, devUniq: 방문자 수(그 날 처음 본 기기로)
                if (!day.has("dev")) { day.add("dev", new JsonObject()); day.add("devUniq", new JsonObject()); }
                add(day.getAsJsonObject("dev"), device);
                if (first) add(day.getAsJsonObject("devUniq"), device);
            }
            if (course != null) {   // 코스 소개 페이지 - 코스마다(10-21 부터)
                if (!day.has("courses")) day.add("courses", new JsonObject());
                JsonObject cs = day.getAsJsonObject("courses");
                if (cs.has(course) || cs.size() < COURSES_MAX) add(cs, course);   // 하루 칸 한도(점검 11차 B2 - 400일 보관 · /stats 가 느려지지 않게)
            }
            if (src != null) {
                if (!day.has("refs")) day.add("refs", new JsonObject());
                JsonObject refs = day.getAsJsonObject("refs");
                refs.addProperty(src, (refs.has(src) ? refs.get(src).getAsInt() : 0) + 1);
            }
        }
        while (DAYS.size() > KEEP_DAYS) DAYS.pollFirstEntry();
        dirty = true;
    }

    /** 오늘 칸(없으면 만듦). 날이 바뀌면 어제 방문자 집합 · 소금을 버림 - hit · mcp 가 함께 씀. load() 뒤에 부름. */
    private static JsonObject dayNow() {
        String d = LocalDate.now(WeatherServlet.KST).toString();
        if (!d.equals(today)) {   // 날이 바뀜 - 어제 방문자 집합 · 소금은 버림
            // 서버를 다시 켠 날(15차 A6): 오늘 본 사람 파일(seen-today.json, 2026-12-25)을 되살리지 못했을 때만 여기로 - 집합이 비어 같은 사람을 다시 첫 방문으로 세므로 /stats 에 표시
            if (today.isEmpty() && DAYS.containsKey(d)) restartMark(DAYS.get(d));
            today = d;
            SETS.values().forEach(Set::clear);
            new SecureRandom().nextBytes(salt);
        }
        return DAYS.computeIfAbsent(d, k -> {
            JsonObject o = new JsonObject();
            o.add("pages", new JsonObject());
            o.addProperty("uniq", 0);
            o.addProperty("bots", 0);
            return o;
        });
    }

    /** AI 창구 질문 칸 - 도구 이름(McpServlet 의 세 도구만) → 통계에 보이는 이름. */
    /** AI 창구 도구 이름 → 통계 칸 이름(도구 목록의 title - 도구를 더하면 저절로, 2026-12-15 17개). */
    static final Map<String, String> MCP_TOOLS = mcpTools();

    private static Map<String, String> mcpTools() {
        Map<String, String> m = new java.util.LinkedHashMap<>();
        for (com.google.gson.JsonElement e : McpServlet.tools()) m.put(e.getAsJsonObject().get("name").getAsString(), e.getAsJsonObject().get("title").getAsString());
        return java.util.Collections.unmodifiableMap(m);
    }

    /**
     * AI 창구(/api/mcp) 질문 한 번(2026-12-14 홍TV님 "진행해" - AI 가 우리에게 물어 온 횟수를 /stats 에서).
     * 그 날 "mcp"(도구별) · "mcpMiss"(못 찾음 · 여럿 등 답을 못 준 수) · "mcpMountains"(답을 준 산 id 별)에 숫자만 - IP · 질문 글은 남기지 않음.
     * 사람 수가 아니라 질문 수(같은 AI 가 여러 번 물으면 여러 번). 모르는 도구는 안 셈. 산 id 는 우리 자료에서 찾은 것만이라 칸이 늘지 않음.
     */
    static synchronized void mcp(String tool, String mountain, boolean miss) {
        String label = tool == null ? null : MCP_TOOLS.get(tool);
        if (label == null) return;
        load();
        JsonObject day = dayNow();
        if (!day.has("mcp")) day.add("mcp", new JsonObject());
        add(day.getAsJsonObject("mcp"), label);
        if (miss) day.addProperty("mcpMiss", (day.has("mcpMiss") ? day.get("mcpMiss").getAsInt() : 0) + 1);
        else if (mountain != null) {
            if (!day.has("mcpMountains")) day.add("mcpMountains", new JsonObject());
            add(day.getAsJsonObject("mcpMountains"), mountain);
        }
        dirty = true;
    }

    /** 순수 함수 - 그 날 다시 켠 수(restarts)를 하나 더함. */
    static void restartMark(JsonObject day) {
        day.addProperty("restarts", (day.has("restarts") ? day.get("restarts").getAsInt() : 0) + 1);
    }

    private static void add(JsonObject o, String k) {
        o.addProperty(k, (o.has(k) ? o.get(k).getAsInt() : 0) + 1);
    }

    static final int SEEN_MAX = 200_000;
    static final int COURSES_MAX = 5_000;   // 하루 코스 칸 한도(점검 11차 B2 - 2026-11 하루 칸 45 ~ 138)
    static final int PAGES_MAX = 5_000;   // 하루 화면 칸 한도(점검 17차 S1 - /m/아무글자/ 301 로 칸을 끝없이 늘릴 수 있었음)

    /** IPv6 는 /64 로 묶어 셈(한 집 · 한 폰의 주소 바꾸기를 한 사람으로, RateLimiter.group). */
    private static String hash(String ip) {
        ip = RateLimiter.group(ip);
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            md.update(salt);
            return java.util.HexFormat.of().formatHex(md.digest(String.valueOf(ip).getBytes(StandardCharsets.UTF_8)), 0, 12);
        } catch (Exception e) {
            return String.valueOf(ip);
        }
    }

    /** 날짜별 숫자 사본(보기 화면). */
    static synchronized Map<String, JsonObject> days() {
        load();
        Map<String, JsonObject> out = new TreeMap<>();
        DAYS.forEach((k, v) -> out.put(k, v.deepCopy()));
        return out;
    }

    static Path file() {
        String dir = RouteflyConfig.get("stats.dir");
        if (dir == null) dir = System.getProperty("catalina.base", System.getProperty("java.io.tmpdir")) + "/routefly-stats";
        return Path.of(dir, "stats.json");
    }

    private static void load() {
        if (loaded) return;
        loaded = true;
        new SecureRandom().nextBytes(salt);
        Path f = file();
        try {
            if (!Files.isRegularFile(f)) return;
            JsonObject o = JsonParser.parseString(Files.readString(f, StandardCharsets.UTF_8)).getAsJsonObject();
            for (String k : o.keySet()) if (k.matches("\\d{4}-\\d\\d-\\d\\d") && o.get(k).isJsonObject()) DAYS.put(k, o.getAsJsonObject(k));
            loadSeen();
        } catch (Exception e) {
            // 점검 15차 A5: 전에는 읽다 실패해도 빈 내용으로 10분 뒤 덮어써 400일 통계가 사라졌음 - 원본을 stats.json.bad-<시각> 으로 남기고 빈 것으로 시작
            DAYS.clear();
            log.warn("[STATS] 통계 파일을 읽지 못함 - {} (원본은 {})", e.toString(), keepBad(f));
        }
    }

    /** 그 날 본 사람 파일 - 통계 파일 옆. */
    static Path seenFile() {
        return file().resolveSibling("seen-today.json");
    }

    /** 오늘 것이면 본 사람 집합 · 소금을 되살림(오늘 숫자가 파일에 있을 때만) - 그러면 dayNow 가 다시 켠 것으로 세지도, 집합을 비우지도 않음. 다른 날 것은 지움. */
    private static void loadSeen() {
        Path f = seenFile();
        String d = LocalDate.now(WeatherServlet.KST).toString();
        try {
            if (!Files.isRegularFile(f)) return;
            JsonObject o = JsonParser.parseString(Files.readString(f, StandardCharsets.UTF_8)).getAsJsonObject();
            if (DAYS.containsKey(d) && seenRestore(o, d, salt, SETS)) today = d;
            else Files.deleteIfExists(f);
        } catch (Exception e) {
            log.warn("[STATS] 본 사람 파일을 읽지 못함 - {}", e.toString());
        }
    }

    /** 읽지 못한 통계 파일을 옆에 남김(지우지 않음 - 홍TV님이 되살릴 수 있게). 돌려줌: 남긴 파일 이름 또는 "남기지 못함". */
    static String keepBad(Path f) {
        try {
            Path b = f.resolveSibling(f.getFileName() + ".bad-" + System.currentTimeMillis());
            Files.copy(f, b);
            return b.getFileName().toString();
        } catch (IOException | RuntimeException e) {
            return "남기지 못함";
        }
    }

    /** 파일 쓰기 차례(save 가 둘 겹쳐도 옛 글이 새 글을 덮지 않게). */
    private static final Object WRITE = new Object();

    /**
     * 바뀐 것이 있으면 파일로(임시 파일에 쓰고 바꿔 끼움). 점검 19차 P8: 글로 만드는 것만 잠금 안에서, 디스크에 쓰는 것은 잠금 밖에서 -
     * 전에는 쓰는 동안(느린 디스크면 수백 ms) 모든 방문 세기(hit · js …)가 기다렸음.
     */
    static void save() {
        synchronized (WRITE) {
            String days, seen;
            synchronized (Stats.class) {
                if (!dirty) return;
                JsonObject o = new JsonObject();
                DAYS.forEach(o::add);
                days = o.toString();
                seen = today.isEmpty() ? null : seenSnapshot(today, salt, SETS).toString();
                dirty = false;
            }
            try {
                PrivateFile.write(file(), days);   // 임시 파일에 쓰고 ATOMIC_MOVE(15차 A5 - 전에는 그냥 옮김)
                if (seen != null) PrivateFile.write(seenFile(), seen);   // 다시 켜도 겹쳐 세지 않게(2026-12-25)
            } catch (IOException e) {
                synchronized (Stats.class) { dirty = true; }   // 다음에 다시
                log.warn("[STATS] 통계 파일을 쓰지 못함 - {}", e.toString());
            }
        }
    }
}
