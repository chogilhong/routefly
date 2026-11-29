package com.gh.routefly.web;

import java.io.IOException;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.ReentrantLock;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 미세먼지. {@code GET /api/air?lat=35.79&lon=128.12} - 가장 가까운 대기 측정소의 지금 미세먼지 · 초미세먼지.
 * 2026-10-15 홍TV님: 산 소개 페이지 · fly(3D) 날씨 옆에.
 *
 * <ul>
 *   <li>공공데이터포털 한국환경공단 에어코리아 - 측정소 목록(MsrstnInfoInqireSvc getMsrstnList, 하루 담아 둠)에서 가장 가까운 곳(AIR_NEAR_M 안),
 *       그 측정소의 실시간 값(ArpltnInforInqireSvc getMsrstnAcctoRltmMesureDnsty, 30분 담아 둠).</li>
 *   <li>인증키 {@code air.serviceKey}, 없으면 {@code tour.serviceKey}(개인 키는 같고 서비스마다 활용 신청만 따로).
 *       없거나 실패하면 {@code {success:true, unavailable:true}}.</li>
 *   <li>좋음 · 보통 · 나쁨 · 매우나쁨은 받은 농도로 환경부 예보 기준에 맞춰 여기서 정합니다(PM10 30 · 80 · 150, PM2.5 15 · 35 · 75).</li>
 * </ul>
 * → {@code {success, station, time:"2026-10-15 14:00", dist_km, pm10, pm25, pm10Word, pm25Word, source}}
 */
@WebServlet(urlPatterns = {"/api/air"}, loadOnStartup = 1)   // 뜰 때 init 이 측정소 목록을 뒤에서 미리 받음
public class AirServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    private static final Logger log = LogManager.getLogger(AirServlet.class);

    static final String STATIONS_URL = "https://apis.data.go.kr/B552584/MsrstnInfoInqireSvc/getMsrstnList";
    static final String MEASURE_URL = "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getMsrstnAcctoRltmMesureDnsty";
    /** 시도별 실시간 측정값(2026-11-07 전체 점검 3단계 - 한 번에 그 시도 측정소 모두. 실제 응답 src/test/resources/air/sido-경북.json, 경북 53곳). */
    static final String SIDO_URL = "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getCtprvnRltmMesureDnsty";
    static final double AIR_NEAR_M = 40000;
    /**
     * 가까운 측정소부터 몇 곳까지 물어보는가 / 측정소마다 최근 몇 줄(시간)까지 보는가.
     * 2026-10-15 PC: 98개 산 가운데 7곳은 가장 가까운 측정소의 최근 3시간이 모두 "통신장애"(값 "-"),
     * 3곳(설악산 · 점봉산 · 황석산)은 가장 가까운 측정소 이름으로 물으면 0줄 - 다음 측정소로 넘어감.
     */
    static final int TRY_STATIONS = 3, ROWS = 6;
    /**
     * 측정소 목록(672곳). 2026-10-15 PC: 포털이 처음 한 번은 25초도 넘기고(HttpTimeoutException) 바로 다시 물으면 0.5초 -
     * 서블릿이 뜰 때 뒤에서 미리 받고(init - 실패하면 5 · 10 · 30분, 하루 한도면 자정까지 쉬었다 다시), 새로 받기에 실패하면 받아 둔 목록을 그대로 씁니다.
     * 측정소는 거의 바뀌지 않아 이레에 한 번 새로 받습니다.
     */
    static final Duration STATIONS_TIMEOUT = Duration.ofSeconds(25);
    static final long STATIONS_TTL_MS = 7L * 24 * 60 * 60 * 1000;
    /** {이름 목록, [위도, 경도] 목록, 받은 시각, 주소 목록} - 아직 못 받았으면 null. */
    private static volatile Object[] stationList;
    private static final ReentrantLock LOADING = new ReentrantLock();
    /** 측정소 목록을 못 받은 횟수 · 다음에 물어볼 때(2026-10-21 PC: 포털이 느릴 때 주말 산 미리 받기가 산마다 25초씩 다시 물어 경고가 쌓이고 포털에 부담). */
    private static volatile int fails;
    private static volatile long nextTry;
    private static volatile boolean fileTried;
    /** 측정소 목록을 새로 받았을 때 부를 것 - 주말 추천(WeekendServlet)이 다시 만들게(2026-10-22 PC: 한도로 막힌 동안 대체 구역으로 만든 weekend.json 이 남았음). */
    static volatile Runnable onStations;
    /**
     * 측정소 → 지금 값. 에어코리아 값은 한 시간에 한 번(정시 측정, 15분쯤 올라옴)이라 다음 hh:15 까지 담음(15차 D11 - 30분이라 한 시간에 두 번 물었음).
     */
    private static final OpenApi.Cache<JsonObject> MEASURE = new OpenApi.Cache<>(800, 60L * 60 * 1000);
    /**
     * 시도 → 측정소별 지금 값(30분). 측정소마다 묻던 것을 시도마다 한 번으로(2026-11-07 전체 점검 3단계 - 산 페이지 · 주말 추천이 여러 산을 볼 때 측정소 수만큼 물었음).
     * 표에 없는 측정소(값 "-" · 이름이 다른 시도)는 예전처럼 그 측정소만 따로 물음. 시도 이름이 틀려 빈 답이어도 빈 표로 30분 기억(그동안은 따로 물음).
     */
    private static final OpenApi.Cache<Map<String, JsonObject>> SIDO = new OpenApi.Cache<>(20, 60L * 60 * 1000);

    /** 순수 함수 - now 뒤 처음 오는 hh:15(분 단위 - 우리 시간과 UTC 는 시가 같음). 측정값을 담아 두는 끝. */
    static long nextRefresh(long now) {
        long hour = Math.floorDiv(now, 3_600_000L) * 3_600_000L, at = hour + 15 * 60_000L;
        return at > now ? at : at + 3_600_000L;
    }
    /** 측정값을 바깥에 새로 묻는 횟수 상한 - 주소마다 한 시간 90번(한 번에 측정소 셋까지 물음), 하루 3,000번(설정 quota.air.ip · .day, 2026-11-01 점검: 좌표를 바꿔 가며 부르면 측정소마다 새로 물었음). */
    private static final OutQuota QUOTA = OutQuota.of("air", 90, 3000);

    private transient volatile Thread warm;

    @Override
    public void init() {
        String key = key();
        if (key == null) return;
        Thread t = new Thread(() -> {
            // 받을 때까지: 실패하면 정한 쉬는 시간(5 · 10 · 30분, 하루 한도면 자정)이 지난 뒤 다시 - 말과 간격을 맞춤(2026-10-21 PC: "5분 뒤" 라 적고 30초 뒤 다시 물었음)
            for (int i = 0; i < 48; i++) {
                if (Thread.currentThread().isInterrupted()) return;
                if (stationList(key, System.currentTimeMillis()) != null) return;
                try {
                    Thread.sleep(Math.max(30_000L, nextTry - System.currentTimeMillis()));
                } catch (InterruptedException e) {
                    return;   // 웹앱이 내려감(destroy)
                }
            }
        }, "air-stations");
        t.setDaemon(true);
        warm = t;
        t.start();
    }

    /** 웹앱이 내려갈 때 미리 받기를 멈춤(2026-10-15 PC: 앞 웹앱이 내려간 뒤에도 그 스레드가 돌았음). 받는 중인 요청도 끊김(HttpClient.send 는 interrupt 를 받음). */
    @Override
    public void destroy() {
        Thread t = warm;
        if (t != null) t.interrupt();
    }

    /** 그 자리에서 가장 가까운 측정소 주소의 예보 지역(region) - 중기예보(MidServlet)도 씀. 측정소 목록이 없으면 null. */
    static String regionNear(double lat, double lon) {
        String key = key();
        Object[] st = key == null ? null : stationList(key, System.currentTimeMillis());
        if (st == null) return null;
        @SuppressWarnings("unchecked") List<double[]> pos = (List<double[]>) st[1];
        @SuppressWarnings("unchecked") List<String> addrs = (List<String>) st[3];
        List<Integer> near = nearest(pos, lat, lon, AIR_NEAR_M, 1);
        return near.isEmpty() ? null : region(addrs.get(near.get(0)));
    }

    static String key() {
        String key = RouteflyConfig.get("air.serviceKey");
        return key != null ? key : RouteflyConfig.get("tour.serviceKey");
    }

    /**
     * 측정소 목록 - 이레 안에 받은 것이 있으면 그것, 아니면 한 번 받아 봄. 실패하면 예전 목록(없으면 null).
     * 다른 요청이 받는 중이면 예전 목록을 바로 쓰고, 예전 목록도 없으면 10초까지만 기다립니다(화면이 오래 멈추지 않게).
     */
    private static Object[] stationList(String key, long now) {
        if (stationList == null && !fileTried) fromFile();
        Object[] cur = stationList;
        if (cur != null && now - (Long) cur[2] < STATIONS_TTL_MS) return cur;
        if (now < nextTry) return cur;   // 막 실패함 - 쉬는 동안은 묻지 않음(예전 목록 또는 null)
        long blocked = OpenApi.blockedUntil("AIR");
        if (blocked > now) { nextTry = blocked; return cur; }   // 하루 한도 등으로 막혀 있음 - 그때까지(로그 없이)
        try {
            if (cur != null ? !LOADING.tryLock() : !LOADING.tryLock(10, TimeUnit.SECONDS)) return cur;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return cur;
        }
        try {
            return loadStations(key, now);
        } finally {
            LOADING.unlock();
        }
    }

    private static Object[] loadStations(String key, long now) {
        Object[] cur = stationList;
        if (cur != null && now - (Long) cur[2] < STATIONS_TTL_MS) return cur;   // 기다리는 사이 다른 쪽이 받았음
        String text = OpenApi.get(STATIONS_URL + "?serviceKey=" + URLEncoder.encode(key, StandardCharsets.UTF_8)
                + "&returnType=json&numOfRows=1000&pageNo=1", "AIR", STATIONS_TIMEOUT);
        List<String> names = new ArrayList<>(), addrs = new ArrayList<>();
        List<double[]> pos = new ArrayList<>();
        if (text != null && stations(text, names, pos, addrs)) {
            stationList = new Object[] {names, pos, now, addrs};
            fails = 0;
            nextTry = 0;
            log.info("[AIR] 측정소 목록 {}곳 받음({})", names.size(), Thread.currentThread().getName());
            toFile(text);
            Runnable r = onStations;
            if (r != null && cur == null) r.run();   // 목록 없이 지내다 처음 받음 - 주말 추천을 측정소 기준으로 다시
            return stationList;
        }
        if (text != null) {   // 응답은 왔는데 목록이 아님(키 · 신청 문제, 또는 잘린 응답 - 2026-10-22 PC: 앞은 멀쩡한데 못 읽음 → 길이 · 끝을 남김)
            OpenApi.warn("AIR", text);
            log.warn("[AIR] 측정소 응답 길이 {}자, 끝: {}", text.length(), text.length() > 120 ? text.substring(text.length() - 120) : text);
        }
        long blocked = OpenApi.blockedUntil("AIR");
        if (blocked > now + 60 * 60_000L) {   // 이번에 하루 한도에 걸림 - 자정까지(경고는 OpenApi 가 한 줄)
            nextTry = blocked;
            return cur;
        }
        fails++;
        nextTry = now + retryAfterMs(fails);
        log.warn("[AIR] 측정소 목록을 못 받음 {}번째 - {}분 뒤 다시({})", fails, retryAfterMs(fails) / 60000, cur != null ? "예전 목록 씀" : "그동안 대기질 · 지역 없이");
        return cur;
    }

    /** 순수 함수 - n 번 연달아 못 받은 뒤 쉬는 시간: 5 · 10 · 30분(그 뒤로 30분). */
    static long retryAfterMs(int n) {
        return n <= 0 ? 0 : n == 1 ? 5 * 60_000L : n == 2 ? 10 * 60_000L : 30 * 60_000L;
    }

    /** 받은 목록을 파일로(stats.dir/air-stations.json - 공개 자료) - 다시 켜도 바로 씀. 받은 날은 파일 시각. */
    private static java.nio.file.Path stationsFile() {
        return Stats.file().resolveSibling("air-stations.json");
    }

    private static void toFile(String text) {
        try {
            PrivateFile.write(stationsFile(), text);   // 쓰다 꺼져도 반쯤 쓴 파일이 남지 않게(점검 16차 G9)
        } catch (Exception e) {
            log.warn("[AIR] 측정소 목록 파일을 쓰지 못함 - {}", e.toString());
        }
    }

    private static synchronized void fromFile() {
        if (fileTried) return;
        fileTried = true;
        try {
            java.nio.file.Path f = stationsFile();
            if (!java.nio.file.Files.isRegularFile(f)) return;
            List<String> names = new ArrayList<>(), addrs = new ArrayList<>();
            List<double[]> pos = new ArrayList<>();
            if (stations(java.nio.file.Files.readString(f, StandardCharsets.UTF_8), names, pos, addrs)) {
                stationList = new Object[] {names, pos, java.nio.file.Files.getLastModifiedTime(f).toMillis(), addrs};   // 이레 지났으면 다음에 새로 받음
                log.info("[AIR] 측정소 목록 {}곳 파일에서 읽음", names.size());
            }
        } catch (Exception e) {
            log.warn("[AIR] 측정소 목록 파일을 읽지 못함 - {}", e.toString());
        }
    }

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        double[] at = StaysServlet.parse(req.getParameter("lat"), req.getParameter("lon"));
        if (at == null) {
            Json.fail(resp, HttpServletResponse.SC_BAD_REQUEST, "lat · lon 은 우리나라 안 좌표입니다.");
            return;
        }
        JsonObject out = at(at[0], at[1], SecurityFilter.clientIp(req.getRemoteAddr(), req.getHeader("CF-Connecting-IP"), req.getHeader("X-Forwarded-For")));
        // 못 받았을 때는 브라우저 · 서비스워커가 담아 두지 않게(2026-10-15 PC: 뜰 때 목록을 받는 사이 10초에 unavailable) - 다음에 다시 물음
        if (out.has("unavailable")) Json.write(resp, HttpServletResponse.SC_OK, out, false);
        else Json.okPrivate(req, resp, out);   // 내 자리 답(점검 11차 B4)
    }

    /** 그 자리 미세먼지(키가 없으면 unavailable) - api/wx 도 씀. ip - 손님 주소(상한을 셈). */
    static JsonObject at(double lat, double lon, String ip) {
        String key = key();
        return key == null ? settled(unavailable()) : answer(key, lat, lon, ip);
    }

    private static JsonObject answer(String key, double lat, double lon, String ip) {
        long now = System.currentTimeMillis();
        Object[] st = stationList(key, now);
        if (st == null) return unavailable();
        @SuppressWarnings("unchecked") List<String> names = (List<String>) st[0];
        @SuppressWarnings("unchecked") List<double[]> pos = (List<double[]>) st[1];
        @SuppressWarnings("unchecked") List<String> addrs = (List<String>) st[3];
        List<Integer> near = nearest(pos, lat, lon, AIR_NEAR_M, TRY_STATIONS);
        // 미세먼지 예보(오늘 · 내일 · 모레 - 시도 · 권역 등급, 2026-10-15 홍TV님: 며칠 뒤 산행 날의 미세먼지). 지역은 가장 가까운 측정소 주소로
        String region = near.isEmpty() ? null : region(addrs.get(near.get(0)));
        JsonObject fc = region == null ? null : forecast(key, region, now);
        for (int i : near) {
            String station = names.get(i);
            JsonObject m = MEASURE.get(station, now);
            if (m == null) {   // 시도별 표에 있으면 그것(그 시도 첫 물음 한 번)
                Map<String, JsonObject> t = sidoTable(key, sido(addrs.get(i)), ip, now);
                if (t != null && t.containsKey(station)) {
                    m = t.get(station);
                    MEASURE.putUntil(station, m, nextRefresh(now));
                }
            }
            if (m == null) {
                if (!QUOTA.allow(ip, now)) break;   // 상한 - 측정값 없이(기억하지 않음)
                // 같은 측정소를 지금 묻는 중이면 그 답을 기다림(Flight, 2026-11-07 전체 점검 3단계)
                m = Flight.once("air|" + station, () -> {
                    JsonObject again = MEASURE.get(station, System.currentTimeMillis());
                    if (again != null) return again;
                    String text = OpenApi.get(MEASURE_URL + "?serviceKey=" + URLEncoder.encode(key, StandardCharsets.UTF_8)
                            + "&returnType=json&numOfRows=" + ROWS + "&pageNo=1&dataTerm=DAILY&ver=1.0&stationName=" + URLEncoder.encode(station, StandardCharsets.UTF_8), "AIR");
                    if (text == null) return null;   // 시간 초과 · 실패 - 담아 두지 않음
                    JsonObject got = measure(text);
                    if (got == null) got = new JsonObject();   // 값 없음(통신장애 · 0줄)도 30분 담아 둠 - 매번 묻지 않게
                    MEASURE.putUntil(station, got, nextRefresh(now));
                    return got;
                });
                if (m == null) continue;   // 못 받음 - 다음 측정소
            }
            if (m.size() == 0) continue;
            JsonObject out = m.deepCopy();
            out.addProperty("success", true);
            out.addProperty("station", station);
            out.addProperty("dist_km", Math.round(MountainServlet.distM(lat, lon, pos.get(i)[0], pos.get(i)[1]) / 100) / 10.0);
            out.addProperty("source", "에어코리아(한국환경공단)");
            withForecast(out, region, fc);
            return out;
        }
        // 40km 안에 측정소가 없으면 다시 물어도 같음 - 실패가 아니라 정해진 답(점검 11차 C7, api/wx 가 5분 담기를 못 했음)
        return withForecast(near.isEmpty() ? settled(unavailable()) : unavailable(), region, fc);
    }

    /** 다시 물어도 같은 "없음"(키가 없음 · 가까운 측정소 없음) 표시 - WxServlet.partial 이 실패로 세지 않음. */
    private static JsonObject settled(JsonObject o) {
        o.addProperty("settled", true);
        return o;
    }

    /** 그 시도의 측정소별 지금 값(기억에 없으면 한 번 물음, 같은 시도를 묻는 중이면 그 답을 기다림). 못 받으면 null. */
    private static Map<String, JsonObject> sidoTable(String key, String sido, String ip, long now) {
        if (sido == null) return null;
        Map<String, JsonObject> hit = SIDO.get(sido, now);
        if (hit != null) return hit;
        if (!QUOTA.allow(ip, now)) return null;   // 측정소별과 같은 상한(하루 · 주소마다)
        return Flight.once("air-sido|" + sido, () -> {
            Map<String, JsonObject> again = SIDO.get(sido, System.currentTimeMillis());
            if (again != null) return again;
            String text = OpenApi.get(SIDO_URL + "?serviceKey=" + URLEncoder.encode(key, StandardCharsets.UTF_8)
                    + "&returnType=json&numOfRows=200&pageNo=1&ver=1.0&sidoName=" + URLEncoder.encode(sido, StandardCharsets.UTF_8), "AIR");
            if (text == null) return null;   // 연결 실패 - 기억하지 않음
            Map<String, JsonObject> t = sidoRows(text);
            if (t == null) {
                OpenApi.warn("AIR", text);
                t = new HashMap<>();
            }
            SIDO.putUntil(sido, t, nextRefresh(now));
            return t;
        });
    }

    private static JsonObject withForecast(JsonObject out, String region, JsonObject fc) {
        if (fc != null && fc.size() > 0) {
            out.addProperty("region", region);
            out.add("forecast", fc);
        }
        return out;
    }

    static final String FORECAST_URL = "https://apis.data.go.kr/B552584/ArpltnInforInqireSvc/getMinuDustFrcstDspth";
    /** 발표일(KST) → 응답 글. 하루 네 번(5 · 11 · 17 · 23시) 발표 - 1시간 담아 둠. */
    private static final OpenApi.Cache<String> FORECAST = new OpenApi.Cache<>(4, 60L * 60 * 1000);
    /** 그 발표일에 아직 발표가 없거나(빈 답 · NODATA) 못 읽은 답 - 10분만 담아 요청마다 다시 부르지 않게(점검 11차 A7). */
    private static final OpenApi.Cache<String> FORECAST_EMPTY = new OpenApi.Cache<>(4, 10L * 60 * 1000);

    /** 그 지역의 날짜별 예보 {"2026-10-16":{"pm10":"보통","pm25":"좋음"}} - 못 받으면 null. */
    private static JsonObject forecast(String key, String region, long now) {
        java.time.LocalDate d = java.time.LocalDate.now(WeatherServlet.KST);
        String today = dayText(key, d.toString(), now);
        JsonObject out = today == null ? null : forecastFor(today, region);
        // 0 ~ 5시(오늘 첫 발표 전)는 어제 23시 발표가 오늘 · 내일 예보(점검 11차 A7, 2026-11-16 - 예전에는 새벽에 예보 칸이 비었음)
        if (out == null || !out.has(d.toString())) {
            String yest = dayText(key, d.minusDays(1).toString(), now);
            if (yest != null) out = mergeForecast(out, forecastFor(yest, region));
        }
        return out;
    }

    /** 발표일 하나의 응답 글 - 발표가 있는 답만 1시간, 빈 답 · 못 읽은 답은 10분 담음. 없으면 null. */
    private static String dayText(String key, String day, long now) {
        String text = FORECAST.get(day, now);
        if (text != null) return text;
        if (FORECAST_EMPTY.get(day, now) != null) return null;
        text = OpenApi.get(FORECAST_URL + "?serviceKey=" + URLEncoder.encode(key, StandardCharsets.UTF_8)
                + "&returnType=json&numOfRows=100&pageNo=1&ver=1.1&searchDate=" + day, "AIR");
        JsonArray list = text == null ? null : items(text);
        if (list == null || list.isEmpty()) {
            if (text != null && list == null) OpenApi.warn("AIR", text);
            if (text != null) FORECAST_EMPTY.put(day, "", now);   // 망 실패(null)는 담지 않음 - 다음 요청이 다시
            return null;
        }
        FORECAST.put(day, text, now);
        return text;
    }

    /** 순수 함수 - 오늘 발표 예보(a, 없으면 null)에 어제 발표(b)의 날짜 중 a 에 없는 것을 더함. 둘 다 없으면 null. */
    static JsonObject mergeForecast(JsonObject a, JsonObject b) {
        if (b == null) return a;
        JsonObject out = a == null ? new JsonObject() : a.deepCopy();
        for (String k : b.keySet()) if (!out.has(k)) out.add(k, b.get(k));
        return out;
    }

    /**
     * 순수 함수 - 예보 응답 → 그 지역의 날짜별 등급. 같은 날짜 · 항목(PM10 · PM25)이 여러 번 발표됐으면 가장 늦은 발표(dataTime).
     * informGrade 는 "서울 : 보통,제주 : 좋음,…".
     */
    static JsonObject forecastFor(String text, String region) {
        JsonArray list = items(text);
        JsonObject out = new JsonObject();
        if (list == null || region == null) return out;
        java.util.Map<String, String> seen = new java.util.HashMap<>();
        for (JsonElement e : list) {
            if (!e.isJsonObject()) continue;
            JsonObject o = e.getAsJsonObject();
            String code = str(o, "informCode"), date = str(o, "informData"), at = str(o, "dataTime"), grades = str(o, "informGrade");
            if (code == null || date == null || grades == null || !(code.equals("PM10") || code.equals("PM25"))) continue;
            String k = date + "|" + code;
            if (seen.containsKey(k) && at != null && seen.get(k).compareTo(at) >= 0) continue;
            for (String part : grades.split(",")) {
                String[] kv = part.split(":");
                if (kv.length == 2 && kv[0].trim().equals(region)) {
                    String g = kv[1].trim();
                    if (!g.matches("좋음|보통|나쁨|매우나쁨")) break;
                    seen.put(k, at == null ? "" : at);
                    if (!out.has(date)) out.add(date, new JsonObject());
                    out.getAsJsonObject(date).addProperty(code.equals("PM10") ? "pm10" : "pm25", g);
                    break;
                }
            }
        }
        return out;
    }

    /** 경기 북부 · 강원 영동 시군(에어코리아 예보 권역). */
    private static final String[] GG_NORTH = {"고양", "파주", "의정부", "양주", "동두천", "포천", "연천", "가평", "남양주", "구리"};
    private static final String[] GW_EAST = {"강릉", "동해", "삼척", "속초", "고성", "양양", "태백"};

    /** 순수 함수 - 측정소 주소 → 에어코리아 예보 지역(서울 · 경기북부 · 경기남부 · 영동 · 영서 · 경남 …). 모르면 null. */
    static String region(String addr) {
        if (addr == null || addr.isBlank()) return null;
        String[] w = addr.trim().split("\\s+");
        String sido = w[0], city = w.length > 1 ? w[1] : "";
        String[][] map = {{"서울", "서울"}, {"부산", "부산"}, {"대구", "대구"}, {"인천", "인천"}, {"광주", "광주"}, {"대전", "대전"}, {"울산", "울산"},
                {"세종", "세종"}, {"제주", "제주"}, {"충청북", "충북"}, {"충북", "충북"}, {"충청남", "충남"}, {"충남", "충남"}, {"전라북", "전북"}, {"전북", "전북"},
                {"전라남", "전남"}, {"전남", "전남"}, {"경상북", "경북"}, {"경북", "경북"}, {"경상남", "경남"}, {"경남", "경남"}};
        if (sido.startsWith("경기")) {
            for (String c : GG_NORTH) if (city.startsWith(c)) return "경기북부";
            return "경기남부";
        }
        if (sido.startsWith("강원")) {
            for (String c : GW_EAST) if (city.startsWith(c)) return "영동";
            return "영서";
        }
        for (String[] m : map) if (sido.startsWith(m[0])) return m[1];
        return null;
    }

    private static JsonObject unavailable() {
        JsonObject o = new JsonObject();
        o.addProperty("success", true);
        o.addProperty("unavailable", true);
        return o;
    }

    /** 응답의 줄들 - {@code response.body.items} 가 배열이거나 {@code items.item} 인 두 모양 모두. 모양이 다르거나 resultCode 가 00 이 아니면 null. */
    static JsonArray items(String text) {
        try {
            JsonObject r = JsonParser.parseString(text).getAsJsonObject().getAsJsonObject("response");
            JsonElement code = r.getAsJsonObject("header").get("resultCode");
            if (code == null || !"00".equals(code.getAsString())) return null;
            JsonElement it = r.getAsJsonObject("body").get("items");
            if (it != null && it.isJsonObject()) it = it.getAsJsonObject().get("item");
            if (it == null || it.isJsonNull()) return new JsonArray();
            if (it.isJsonArray()) return it.getAsJsonArray();
            JsonArray one = new JsonArray();
            one.add(it);
            return one;
        } catch (Exception e) {
            return null;
        }
    }

    /**
     * 순수 함수 - 측정소 목록 → 이름 · [위도, 경도] · 주소(예보 지역을 정하는 데). dmX · dmY 중 어느 쪽이 위도인지는 값의 범위로 봅니다(위도 33~39 · 경도 124~132).
     * 읽은 측정소가 하나도 없으면 false.
     */
    static boolean stations(String text, List<String> names, List<double[]> pos, List<String> addrs) {
        JsonArray list = items(text);
        if (list == null) return false;
        for (JsonElement e : list) {
            if (!e.isJsonObject()) continue;
            JsonObject o = e.getAsJsonObject();
            String n = str(o, "stationName");
            Double x = num(str(o, "dmX")), y = num(str(o, "dmY"));
            if (n == null || x == null || y == null) continue;
            double la = x < 90 ? x : y, lo = x < 90 ? y : x;
            if (la < 32 || la > 40 || lo < 123 || lo > 133) continue;
            names.add(n);
            pos.add(new double[] {la, lo});
            addrs.add(str(o, "addr") != null ? str(o, "addr") : "");
        }
        return !names.isEmpty();
    }

    /** 순수 함수 - maxM 안 측정소의 차례, 가까운 것부터 n 곳. */
    static List<Integer> nearest(List<double[]> pos, double lat, double lon, double maxM, int n) {
        List<double[]> hit = new ArrayList<>();
        for (int i = 0; i < pos.size(); i++) {
            double d = MountainServlet.distM(lat, lon, pos.get(i)[0], pos.get(i)[1]);
            if (d <= maxM) hit.add(new double[] {i, d});
        }
        hit.sort((a, b) -> Double.compare(a[1], b[1]));
        List<Integer> out = new ArrayList<>();
        for (int k = 0; k < hit.size() && k < n; k++) out.add((int) hit.get(k)[0]);
        return out;
    }

    /** 순수 함수 - 실시간 값(최근 줄부터, 미세먼지 · 초미세먼지 중 하나라도 있는 첫 줄). 없으면 null. */
    static JsonObject measure(String text) {
        JsonArray list = items(text);
        if (list == null) return null;
        for (JsonElement e : list) {
            JsonObject out = e.isJsonObject() ? row(e.getAsJsonObject()) : null;
            if (out != null) return out;
        }
        return null;
    }

    /** 순수 함수 - 측정값 한 줄 → {time, pm10, pm10Word, pm25, pm25Word}. 두 값 모두 없으면("-" 통신장애 등) null. 측정소별 · 시도별이 함께 씀. */
    private static JsonObject row(JsonObject o) {
        Double p10 = num(str(o, "pm10Value")), p25 = num(str(o, "pm25Value"));
        if (p10 == null && p25 == null) return null;
        JsonObject out = new JsonObject();
        out.addProperty("time", str(o, "dataTime"));
        if (p10 != null) {
            out.addProperty("pm10", (int) Math.round(p10));
            out.addProperty("pm10Word", word(p10, 30, 80, 150));
        }
        if (p25 != null) {
            out.addProperty("pm25", (int) Math.round(p25));
            out.addProperty("pm25Word", word(p25, 15, 35, 75));
        }
        return out;
    }

    /** 순수 함수 - 시도별 응답 → 측정소 이름 → 지금 값(값이 없는 측정소는 빠짐 - 그 측정소는 예전처럼 최근 6시간을 따로 물음). 응답이 틀리면 null. */
    static Map<String, JsonObject> sidoRows(String text) {
        JsonArray list = items(text);
        if (list == null) return null;
        Map<String, JsonObject> out = new HashMap<>();
        for (JsonElement e : list) {
            if (!e.isJsonObject()) continue;
            String st = str(e.getAsJsonObject(), "stationName");
            JsonObject r = row(e.getAsJsonObject());
            if (st != null && r != null) out.putIfAbsent(st, r);
        }
        return out;
    }

    /** 순수 함수 - 측정소 주소 → 시도별 물음의 sidoName(서울 · 경기 · 강원 · 경북 …). 예보 지역(region)의 경기북부 · 남부, 영동 · 영서를 합침. */
    static String sido(String addr) {
        String r = region(addr);
        if (r == null) return null;
        return r.startsWith("경기") ? "경기" : r.equals("영동") || r.equals("영서") ? "강원" : r;
    }

    /** 순수 함수 - 환경부 예보 등급(좋음 · 보통 · 나쁨 · 매우나쁨). */
    static String word(double v, double good, double normal, double bad) {
        return v <= good ? "좋음" : v <= normal ? "보통" : v <= bad ? "나쁨" : "매우나쁨";
    }

    private static Double num(String s) {
        if (s == null) return null;
        try {
            double d = Double.parseDouble(s.trim());
            return Double.isFinite(d) && d >= 0 ? d : null;
        } catch (NumberFormatException e) {
            return null;   // "-" (점검 · 통신 장애)
        }
    }

    private static String str(JsonObject o, String k) {
        JsonElement e = o.get(k);
        return e == null || e.isJsonNull() ? null : e.getAsString().trim();
    }
}
