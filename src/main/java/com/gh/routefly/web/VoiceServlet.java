package com.gh.routefly.web;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.YearMonth;
import java.util.regex.Pattern;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 🎙 목소리 만들기(2026-11-21 홍TV님 "이거 만들자" - Vrew 무료 크레딧이 모자라 산 이야기 해설 목소리를 우리 화면에서).
 * 운영자만: 통계와 같은 열쇠(stats.key) 또는 /stats 보기 쿠키(경로 /check 라 이 주소에도 감), 아니면 404.
 *
 * <ul>
 *   <li>{@code GET /check/voice} - 화면(clipfly 와 같은 js/voice-core.js · voice-page.js, 서버 연결 js/voice-rf.js). 해설 한 줄 = 한 장면, 줄마다 만들어 이어 붙여 wav · srt 를 내려받음.</li>
 *   <li>{@code GET /check/voice?list=1} - 한국어(ko-KR) 목소리 목록(Azure voices/list, 하루 담아 둠).</li>
 *   <li>{@code POST /check/voice} {text, voice, rate} - 한 줄을 Azure 음성(신경망 TTS)으로 만들어 wav(24kHz 16bit 모노) 그대로. 목소리 이름이 Google(…-Chirp3-HD-…)이면 Google Cloud TTS({@link GoogleTts}, 설정 voice.google.key - 있을 때만 목록에 보임, 2026-12-23 PC-225).</li>
 * </ul>
 * 키는 설정 voice.azure.key · voice.azure.region(서버에만, 브라우저로 나가지 않음). 2026-11-28 부터 S0 유료라 한 달 상한(voice.monthMax)을 서버가 지킴(점검 15차 A2 · 16차 A7).
 * 이번 달에 보낸 글자 수는 파일(stats.dir/voice-usage.txt "달 글자")에 남김 - 서버를 다시 켜도 이어 셈(2026-11-26 홍TV님 "50만자 중 기존 얼마를 사용했고").
 * 이 셈을 시작하기 전(2026-11-26 전)에 쓴 양 · 다른 곳에서 같은 키로 쓴 양은 모름 - 정확한 양은 Azure 포털.
 */
@WebServlet(urlPatterns = {"/check/voice"})
public class VoiceServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    /** 한 번에 보내는 한 줄의 최대 글자 수 - 대본 한 줄은 100자 안팎. */
    static final int MAX_CHARS = 400;
    /** 빠르기 범위(%) - 0 이 보통. */
    static final int MIN_RATE = -50, MAX_RATE = 50;
    /**
     * Azure 목소리 이름 모양(예 ko-KR-…Neural) - SSML 에 그대로 넣으므로 이 모양만 받음.
     * HD 목소리는 이름 가운데 쌍점 하나(…:DragonHDLatestNeural 꼴, 2026-12-11 홍TV님 "선희 HD로 해줘") - 쌍점 뒤도 글자 · 숫자만.
     */
    static final Pattern VOICE = Pattern.compile("^[a-z]{2,3}-[A-Z]{2}-[A-Za-z0-9]+(:[A-Za-z0-9]+)?Neural$");
    static final String FORMAT = "riff-24khz-16bit-mono-pcm";
    /**
     * 한 달에 Azure 로 보낼 글자 상한(점검 15차 A2 · B1, 2026-11-29) - 넘으면 서버가 Azure 를 부르지 않고 429.
     * S0 유료라 전에는 화면 표시만 하고 막는 곳이 없었음(열쇠가 새면 스크립트로 1분에 50만 자). 홍TV님 Azure 예산 10달러(Korea Central 신경망 100만 자 15달러 → 약 66만 자)에 여유를 둔 60만 자.
     * 2026-12-15 홍TV님 "300만 자로 두기" - 운영자만 쓰는 화면이라 사람을 막는 선이 아니라 사고(스크립트 되풀이 · 열쇠 유출) 때 요금을 멈추는 선(HD 100만 자 22달러 → 약 66달러).
     * Azure 예산은 알림만 보내고 멈추지 않으므로 이 선이 실제로 멈추는 곳. 설정 voice.monthMax 로 바꿈.
     */
    static final long MONTH_MAX = 3_000_000;

    private static volatile HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    /** 바깥 묻기 연결 - 웹앱이 내려간 뒤(HTTP 가 null)에는 IOException(부르는 쪽은 연결 실패로 다룸). */
    private static HttpClient http() throws java.io.IOException {
        HttpClient c = HTTP;
        if (c == null) throw new java.io.IOException("웹앱이 내려가는 중");
        return c;
    }

    /** 웹앱이 내려갈 때(DbShutdown) - Azure 묻기 스레드를 멈춤(PC-352). */
    static void shutdownHttp() {
        HttpClient c = HTTP;
        HTTP = null;   // static 이 잡고 있으면 shutdownNow 만으로는 옛 판이 남음(PC-354 - Cleaner 목록의 파사드 ↔ static)
        Leaks.stopHttp(c);
    }
    private static volatile String voicesJson;
    private static volatile long voicesAt;
    private static String month = "";
    private static long monthChars;
    /** 이번 달 글자 파일 - null 이면 아직 안 읽음. 테스트는 바꿔 끼움. */
    static java.nio.file.Path usageFile;
    /** 마지막 셈을 파일에 남겼는가. */
    private static boolean usageSaved = true;

    @Override
    protected void doGet(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if (!StatsServlet.seeOk(req, resp)) return;
        resp.setHeader("Cache-Control", "no-store");
        resp.setHeader("X-Robots-Tag", "noindex");
        if (req.getParameter("list") != null) {
            String key = RouteflyConfig.get("voice.azure.key"), region = region();
            boolean azure = !blank(key) && region != null;
            if (!azure && !GoogleTts.ready()) { json(resp, 503, err("voice.azure.key · voice.azure.region 설정이 없습니다")); return; }
            String list = azure ? voicesJson : "[]";   // Google 키만 있어도 Google 목소리는 고르게(점검 18차 S6 - 만들기 doPost 와 같게)
            if (azure && (list == null || System.currentTimeMillis() - voicesAt > 24 * 3600_000L)) {
                try {
                    HttpResponse<String> r = http().send(HttpRequest.newBuilder(URI.create("https://" + region + ".tts.speech.microsoft.com/cognitiveservices/voices/list"))
                            .timeout(Duration.ofSeconds(20)).header("Ocp-Apim-Subscription-Key", key).GET().build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                    if (r.statusCode() != 200) { json(resp, 502, err("목소리 목록을 받지 못했습니다(HTTP " + r.statusCode() + ")")); return; }
                    list = koVoices(r.body()).toString();
                    voicesJson = list;
                    voicesAt = System.currentTimeMillis();
                } catch (IOException | RuntimeException e) {
                    json(resp, 502, err("목소리 목록을 받지 못했습니다"));
                    return;
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    json(resp, 502, err("목소리 목록을 받지 못했습니다"));
                    return;
                }
            }
            JsonObject out = new JsonObject();
            JsonArray all = JsonParser.parseString(list).getAsJsonArray();
            if (GoogleTts.ready()) all.addAll(googleVoices());   // Azure 다음 Google(2026-12-23 PC-225 - clipfly 와 같게) - 키가 없으면 보이지 않음
            out.add("voices", all);
            out.addProperty("monthChars", used(0));
            out.addProperty("monthMax", monthMax());   // 화면의 "이번 달 ○만 자 중" 이 서버 상한과 같게
            json(resp, 200, out);
            return;
        }
        resp.setContentType("text/html");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.getWriter().print(page());
    }

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        if (!StatsServlet.seeOk(req, resp)) return;
        resp.setHeader("Cache-Control", "no-store");
        JsonObject in;
        try {
            byte[] body = req.getInputStream().readNBytes(8192);
            in = JsonParser.parseString(new String(body, StandardCharsets.UTF_8)).getAsJsonObject();
        } catch (RuntimeException e) {
            json(resp, 400, err("요청 모양이 틀렸습니다"));
            return;
        }
        String text = str(in, "text"), voice = str(in, "voice");
        int rate;
        try {
            rate = in.has("rate") && in.get("rate").isJsonPrimitive() ? in.get("rate").getAsInt() : 0;
        } catch (NumberFormatException e) {
            json(resp, 400, err("rate 는 숫자입니다"));   // 점검 14차(2026-11-24): 전에는 500
            return;
        }
        String bad = check(text, voice, rate);
        if (bad != null) { json(resp, 400, err(bad)); return; }
        boolean g = google(voice);   // Google 목소리(…-Chirp3-HD-…)는 Google, 그 밖은 Azure(2026-12-23 PC-225)
        String key = RouteflyConfig.get("voice.azure.key"), region = region();
        if (g ? !GoogleTts.ready() : blank(key) || region == null) {
            json(resp, 503, err(g ? "voice.google.key 설정이 없습니다" : "voice.azure.key · voice.azure.region 설정이 없습니다"));
            return;
        }
        String body = g ? null : ssml(text.trim(), voice, rate);
        // Azure 가 세는 대로(점검 16차 H3 - 글 길이만 세어 SSML 태그 몫이 빠졌음), Google 은 보낸 글 글자 수 - 상한(voice.monthMax)은 둘을 함께 셈(clipfly 와 같게)
        int n = g ? text.trim().codePointCount(0, text.trim().length()) : billed(body);
        // 보내기 전에 이번 달 몫을 잡아 둠(동시에 여러 줄을 보내도 상한을 못 넘게) - 못 만들면 돌려놓음
        if (!reserve(n, monthMax())) {
            json(resp, 429, err(usageSaved ? "이번 달 글자 상한(" + monthMax() + "자)에 이르렀습니다 - 설정 voice.monthMax"
                    : "이번 달 글자 셈을 파일에 남기지 못해 막았습니다 - stats.dir 폴더 권한을 봐 주세요"));   // 셈이 재시작 때 0 으로 돌아가지 않게(16차 H3 · A7)
            return;
        }
        String reservedMonth = usageMonth();   // 돌려놓기는 같은 달일 때만(16차 G8 - 달이 바뀐 뒤 돌려놓으면 새 달 셈에서 빠졌음)
        boolean ok = false;
        byte[] wav = null;
        try {
            if (g) {
                wav = GoogleTts.speak(text.trim(), voice, rate);
                ok = true;
            } else {
            HttpResponse<byte[]> r = http().send(HttpRequest.newBuilder(URI.create("https://" + region + ".tts.speech.microsoft.com/cognitiveservices/v1"))
                    .timeout(Duration.ofSeconds(30)).header("Ocp-Apim-Subscription-Key", key).header("Content-Type", "application/ssml+xml")
                    .header("X-Microsoft-OutputFormat", FORMAT).header("User-Agent", "routefly-voice")
                    .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8)).build(), HttpResponse.BodyHandlers.ofByteArray());
            if (r.statusCode() != 200) {
                // 429 - 무료 등급 한도 · 너무 잦음, 401 · 403 - 키 · 지역이 틀림
                json(resp, r.statusCode() == 429 ? 429 : 502, err(r.statusCode() == 429 ? "Azure 가 너무 잦다고 막았습니다(잠시 뒤 다시 · Azure 포털 사용량 확인)" : "목소리를 만들지 못했습니다(HTTP " + r.statusCode() + ")"));
                return;
            }
            ok = true;
            wav = r.body();
            }
        } catch (GoogleTts.Fail e) {
            json(resp, e.status == 429 ? 429 : 502, err(e.status == 429 ? "Google 이 너무 잦다고 막았습니다(잠시 뒤 다시)" : "목소리를 만들지 못했습니다(Google " + e.status + ")"));
        } catch (IOException | RuntimeException e) {
            json(resp, 502, err("목소리를 만들지 못했습니다"));
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            json(resp, 502, err("목소리를 만들지 못했습니다"));
        } finally {
            if (!ok) refund(n, reservedMonth);   // Azure 가 만들지 않은 줄은 셈에서 뺌
        }
        if (wav == null) return;
        // 보내기는 따로(16차 G8): 손님이 창을 닫아 쓰다 끊기면 전에는 catch 의 json() 이 getWriter 를 불러 IllegalStateException 이 톰캣 오류로 남았음 -
        // Azure 는 이미 만들었으니 셈은 그대로 두고 조용히 끝냄
        try {
            resp.setHeader("X-Billed-Chars", String.valueOf(n));   // 화면의 "이번 작업 · 남은 것" 도 같은 셈으로
            resp.setContentType("audio/wav");
            resp.setContentLength(wav.length);
            resp.getOutputStream().write(wav);
        } catch (IOException e) {
            // 손님이 끊음
        }
    }

    /**
     * 순수 함수 - Azure 가 요금으로 세는 글자 수(점검 16차 H3, 2026-11-29 - Microsoft Learn "Text to speech" Pricing note 확인):
     * SSML 안의 모든 글자 · 공백 · 문장부호 · 태그를 세되 &lt;speak&gt; · &lt;voice&gt; 태그는 빼고, 한자(Chinese character - 한국어 hanja 포함)는 2자.
     * 한글은 1자(문서의 2자 목록에 없음). 줄마다 붙는 &lt;prosody rate="+0%"&gt; 같은 태그도 세므로 글 길이보다 큼.
     */
    static int billed(String ssml) {
        String b = ssml.replaceAll("</?speak[^>]*>|</?voice[^>]*>", "");
        int n = b.codePointCount(0, b.length());
        n += (int) b.codePoints().filter(cp -> Character.UnicodeScript.of(cp) == Character.UnicodeScript.HAN).count();
        return n;
    }

    /** 설정 voice.monthMax(양수) 또는 {@link #MONTH_MAX}. */
    static long monthMax() {
        String v = RouteflyConfig.get("voice.monthMax");
        try {
            long m = v == null ? 0 : Long.parseLong(v.trim());
            return m > 0 ? m : MONTH_MAX;
        } catch (NumberFormatException e) {
            return MONTH_MAX;
        }
    }

    /**
     * 이번 달 셈에 n 을 더해도 max 를 넘지 않으면 더하고 true, 넘으면 그대로 false(점검 15차 A2 · B1).
     * 더한 셈을 파일에 남기지 못하면 되돌리고 false(16차 H3 · A7 - 메모리로만 세다 재시작하면 0 부터라 상한이 듣지 않았음).
     */
    static synchronized boolean reserve(int n, long max) {
        if (used(0) + n > max) return false;
        used(n);
        if (!usageSaved) { monthChars = Math.max(0, monthChars - n); return false; }
        return true;
    }

    /** 지금 세는 달("2026-11"). */
    static synchronized String usageMonth() {
        used(0);
        return month;
    }

    /** reserve 로 잡은 n 을 돌려놓음 - 잡은 달(m)이 지금 달일 때만(달이 바뀌었으면 새 달 셈은 그대로). */
    static synchronized void refund(int n, String m) {
        if (m != null && m.equals(usageMonth())) used(-n);
    }

    /** 순수 함수 - 보낼 수 없는 요청이면 까닭, 되면 null. */
    static String check(String text, String voice, int rate) {
        if (text == null || text.isBlank()) return "글이 비었습니다";
        if (text.trim().length() > MAX_CHARS) return "한 줄은 " + MAX_CHARS + "자까지입니다";
        if (voice == null || !VOICE.matcher(voice).matches() && !google(voice)) return "목소리 이름이 틀렸습니다";
        if (rate < MIN_RATE || rate > MAX_RATE) return "빠르기는 " + MIN_RATE + " ~ " + MAX_RATE + "% 입니다";
        return null;
    }

    /**
     * 순수 함수 - Azure 에 보낼 SSML. 글은 XML 이스케이프, 목소리는 {@link #VOICE} 모양만(check 를 지난 값), 빠르기는 +n% · -n%.
     * 한국어 목소리가 아니면(여러 언어 목소리) &lt;lang xml:lang="ko-KR"&gt; 로 감싸 한국어로 읽게 함(Microsoft SSML 문서 "Adjust speaking languages").
     */
    static String ssml(String text, String voice, int rate) {
        String lang = voice.substring(0, voice.indexOf('-', voice.indexOf('-') + 1));
        String body = "<prosody rate=\"" + (rate >= 0 ? "+" : "") + rate + "%\">" + xml(text) + "</prosody>";
        if (!"ko-KR".equals(lang)) body = "<lang xml:lang=\"ko-KR\">" + body + "</lang>";
        return "<speak version=\"1.0\" xmlns=\"http://www.w3.org/2001/10/synthesis\" xml:lang=\"" + lang + "\"><voice name=\"" + voice + "\">" + body + "</voice></speak>";
    }

    /**
     * Google Chirp 3 HD 목소리(2026-12-23 PC-225 홍TV님 "붙여" - clipfly VoiceServlet 과 같은 표: Google 문서 chirp3-hd 목소리 표 원문 30개 · 성별).
     * 이름 꼴 &lt;locale&gt;-Chirp3-HD-&lt;이름&gt;, ko-KR · en-US. 영어 낱말 잇기가 Azure 보다 나음(clipfly 웹-355 - "How's it going").
     */
    static final String[] GOOGLE_F = { "Achernar", "Aoede", "Autonoe", "Callirrhoe", "Despina", "Erinome", "Gacrux", "Kore", "Laomedeia", "Leda", "Pulcherrima", "Sulafat", "Vindemiatrix", "Zephyr" };
    static final String[] GOOGLE_M = { "Achird", "Algenib", "Algieba", "Alnilam", "Charon", "Enceladus", "Fenrir", "Iapetus", "Orus", "Puck", "Rasalgethi", "Sadachbia", "Sadaltager", "Schedar", "Umbriel", "Zubenelgenubi" };
    static final String[] GOOGLE_LANGS = { "ko-KR", "en-US" };
    private static final java.util.Set<String> GOOGLE_NAMES = new java.util.HashSet<>();
    static {
        for (String l : GOOGLE_LANGS) for (String[] g : new String[][] {GOOGLE_F, GOOGLE_M}) for (String n : g) GOOGLE_NAMES.add(l + "-Chirp3-HD-" + n);
    }

    /** 순수 함수 - Google 목소리 이름이면 true(표에 있는 이름만 - 보낼 JSON 에 그대로 들어가는 값). */
    static boolean google(String voice) {
        return voice != null && GOOGLE_NAMES.contains(voice);
    }

    /** 순수 함수 - 목록에 붙일 Google 목소리 [{name, local, gender, google: true}] - ko-KR 다음 en-US, 언어 안에서는 여자 · 남자 표 차례. */
    static JsonArray googleVoices() {
        JsonArray out = new JsonArray();
        for (String l : GOOGLE_LANGS) {
            for (String[] g : new String[][] {GOOGLE_F, GOOGLE_M}) {
                for (String n : g) {
                    JsonObject o = new JsonObject();
                    o.addProperty("name", l + "-Chirp3-HD-" + n);
                    o.addProperty("local", n);
                    o.addProperty("gender", g == GOOGLE_F ? "Female" : "Male");
                    o.addProperty("google", true);
                    out.add(o);
                }
            }
        }
        return out;
    }

    static String xml(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&apos;");
    }

    /**
     * 순수 함수 - Azure voices/list 응답 → 한국어를 읽는 목소리 [{name(ShortName), local(LocalName), gender, multi}].
     * 한국어(ko-KR) 목소리를 앞에, 그 뒤에 여러 언어 목소리(2026-11-28 홍TV님 "목소리 더 추가" - 다른 언어 목소리인데 SecondaryLocaleList 에 ko-KR 이 있는 것, multi: true).
     * Korea Central 실제 응답(2026-11-28, 556개)에서 한국어 10 · 여러 언어 56 - 56개 모두 한국어로 읽음(PC 확인). Multilingual 인데 ko-KR 이 없는 목소리는 0 이라 이름으로는 고르지 않음.
     */
    static JsonArray koVoices(String body) {
        JsonArray ko = new JsonArray(), multi = new JsonArray();
        for (JsonElement e : JsonParser.parseString(body).getAsJsonArray()) {
            JsonObject v = e.getAsJsonObject();
            String name = str(v, "ShortName");
            if (name == null || !VOICE.matcher(name).matches()) continue;
            boolean isKo = "ko-KR".equals(str(v, "Locale"));
            if (!isKo && !secondaryKo(v)) continue;
            JsonObject o = new JsonObject();
            o.addProperty("name", name);
            o.addProperty("local", str(v, "LocalName"));
            o.addProperty("gender", str(v, "Gender"));
            if (!isKo) o.addProperty("multi", true);
            (isKo ? ko : multi).add(o);
        }
        ko.addAll(multi);
        return ko;
    }

    private static boolean secondaryKo(JsonObject v) {
        JsonElement l = v.get("SecondaryLocaleList");
        if (l == null || !l.isJsonArray()) return false;
        for (JsonElement x : l.getAsJsonArray()) if (x.isJsonPrimitive() && "ko-KR".equals(x.getAsString())) return true;
        return false;
    }

    /** 이번 달 보낸 글자 수(n 을 더하고 돌려줌). 달이 바뀌면 0부터. 처음 부를 때 파일에서 읽고, 더하면 파일에 씀(못 쓰면 메모리로만). */
    static synchronized long used(int n) {
        String m = YearMonth.now(java.time.ZoneId.of("Asia/Seoul")).toString();
        if (usageFile == null) {
            String dir = RouteflyConfig.get("stats.dir");
            if (dir == null) dir = System.getProperty("catalina.base", System.getProperty("java.io.tmpdir")) + "/routefly-stats";
            usageFile = java.nio.file.Paths.get(dir, "voice-usage.txt");
            readUsage();
        }
        if (!m.equals(month)) { month = m; monthChars = 0; }
        monthChars = Math.max(0, monthChars + n);
        if (n != 0) {
            // 쓰다 꺼져도 빈 파일이 남지 않게(점검 15차 A7 - writeString 은 먼저 비우고 써서 셈이 0 으로 돌아갔음)
            try {
                PrivateFile.write(usageFile, month + " " + monthChars + "\n");
                usageSaved = true;
            } catch (IOException | RuntimeException e) {
                usageSaved = false;
            }
        }
        return monthChars;
    }

    /** voice-usage.txt "2026-11 8059" → month · monthChars. 없거나 모양이 다르면 그대로. */
    private static void readUsage() {
        try {
            String[] a = java.nio.file.Files.readString(usageFile, StandardCharsets.UTF_8).trim().split("\\s+");
            if (a.length == 2 && a[0].matches("\\d{4}-\\d{2}")) { month = a[0]; monthChars = Long.parseLong(a[1]); }
        } catch (IOException | RuntimeException e) { /* 처음 */ }
    }

    /** 테스트용 - 파일을 바꿔 끼우고 메모리 셈을 비움. */
    static synchronized void resetUsage(java.nio.file.Path file) { usageFile = file; month = ""; monthChars = 0; if (file != null) readUsage(); }

    /** 지역 이름은 영문 소문자 · 숫자만(주소에 들어감). */
    static String region() {
        String r = RouteflyConfig.get("voice.azure.region");
        return r != null && r.trim().matches("[a-z0-9]{3,30}") ? r.trim() : null;
    }

    /**
     * 화면 - clipfly 목소리 화면(src/main/webapp/check/voice/index.html)의 &lt;main&gt; 을 그대로(2026-12-11 홍TV님 "clipfly 를 참조해서 동일하게 소스 동기화 해줘").
     * js/voice-core.js · voice-page.js · css/voice.css · js/theme.js 는 clipfly 와 글자 하나까지 같고(VoiceClipflySyncTest), 서버 연결만 js/voice-rf.js.
     * routefly 몫: 공통 메뉴(nav - 2026-12-06 홍TV님), 메뉴 줄 아래로 머리 줄 · 쓰는 법을 내림, "쓰는 법" 끝 단락의 서버 이름.
     */
    static String page() {
        return "<!DOCTYPE html><html lang=\"ko\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">"
                + "<meta name=\"robots\" content=\"noindex\"><title>목소리 만들기 - routefly</title>" + MountainServlet.icons("..")
                + "<link rel=\"stylesheet\" href=\"../" + AssetVersion.of("css/voice.css") + "\"><link rel=\"stylesheet\" href=\"../" + AssetVersion.of("css/nav.css") + "\">"
                + "<script src=\"../" + AssetVersion.of("js/theme.js") + "\"></script>"
                // 공통 메뉴와 겹치지 않게(routefly 만): 넓은 화면은 위 메뉴 줄(61px) 아래로 머리 줄 · 쓰는 법, 폰 폭은 아래 탭(64px) 위로 단추 줄
                + "<style>@media (min-width:768px){html.rfNavOn .vc-hd{top:61px}html.rfNavOn .vc-help{top:147px}}"
                + "@media (max-width:767px){html.rfNavOn .vc-bar{bottom:calc(64px + env(safe-area-inset-bottom))}}</style>"
                + "</head><body>\n" + MAIN + "\n<script src=\"../" + AssetVersion.of("js/voice-core.js") + "\"></script><script src=\"../" + AssetVersion.of("js/voice-rf.js") + "\"></script>"
                + "<script src=\"../" + AssetVersion.of("js/voice-page.js") + "\"></script><script src=\"../" + AssetVersion.of("js/nav.js") + "\"></script></body></html>";
    }

    /** clipfly check/voice/index.html 의 &lt;main class="vc"&gt; … &lt;/main&gt; 그대로(쓰는 법 끝 단락의 서버 이름만 routefly). */
    static final String MAIN = """
<main class="vc">
  <div class="vc-hd"><div class="ic">🎙</div><div><h1>목소리 만들기</h1><p>해설 한 줄 = 한 장면 · 줄마다 만들어 이어 붙여 &lt;이름&gt;.wav · &lt;이름&gt;.srt · 영어 srt</p></div>
    <span class="sp"></span><a id="vcMine" class="vc-helpbtn" href="../../player/" target="_blank" rel="noopener" hidden title="내 PC 폴더의 영상 보기 - 새 탭">🎬 내 영상</a><button type="button" id="vcHelpBtn" class="vc-helpbtn" aria-controls="vcHelp" aria-expanded="false" title="쓰는 법 보기 · 숨기기">❓ 쓰는 법</button><button type="button" class="vc-theme" data-theme-btn></button><span class="who" id="vcWho" hidden><span id="vcWhoName"></span> 님 <button id="vcOut" class="link">로그아웃</button></span></div>

  <div class="vc-body">
  <div class="vc-col">
  <div class="vc-card" id="vcLogin" hidden><h2>로그인(clipfly 아이디)</h2>
    <form id="vcLoginForm" class="vc-grid">
      <label class="vc-f">아이디<input id="vcLId" autocomplete="username" maxlength="20"></label>
      <label class="vc-f">비밀번호<input id="vcLPw" type="password" autocomplete="current-password" maxlength="64"></label>
      <label class="vc-f">&nbsp;<button class="pri" type="submit">로그인</button></label>
    </form>
    <p class="vc-tip" id="vcLMsg">아이디가 없으면 clipfly 프로그램에서 회원가입하세요.</p>
  </div>

  <div class="vc-two"><div class="vc-side">
  <div class="vc-card"><h2>설정</h2><div class="vc-grid">
    <label class="vc-f">이름(파일 이름)<input id="vcName" placeholder="나노슈트"></label>
    <div class="vc-f wide"><span class="vc-fh"><label for="vcVoice">목소리</label><span class="vc-src" id="vcSrc" hidden><label><input type="checkbox" id="vcSrcA" checked><i class="az"></i>Azure</label><label><input type="checkbox" id="vcSrcG" checked><i class="gg"></i>Google</label></span></span><span class="vc-unit"><select id="vcVoice"><option value="">불러오는 중…</option></select><button type="button" id="vcFav" class="vc-fav" title="이 목소리 찜하기 - 찜한 목소리는 목록 맨 위(★ 찜한 목소리)">☆</button></span></div>
    <label class="vc-f">빠르기<span class="vc-unit"><input id="vcRate" type="number" min="-50" max="50" step="5" value="0"><span>%</span></span></label>
    <label class="vc-f">줄 사이<span class="vc-unit"><input id="vcGap" type="number" min="0" max="2000" step="50" value="300"><span>ms</span></span></label></div>
    <div class="vc-try"><label class="vc-f"><span class="vc-tl">견줘 듣기(줄마다 🎧)</span><span class="vc-unit"><select id="vcTry"><option value="">고르기</option></select><button type="button" id="vcTryFav" class="vc-fav" title="견줄 목소리 찜하기 - 찜한 목소리는 목록 맨 위">☆</button></span></label>
      <button id="vcUse" title="견줄 목소리를 쓰는 목소리로">⇄ 이 목소리로 바꾸기</button></div></div>
  <aside class="vc-help" id="vcHelp" tabindex="0" role="dialog" aria-modal="true" aria-label="쓰는 법"><div class="vc-help-hd"><h2>쓰는 법</h2><button type="button" id="vcHelpX" class="link" aria-label="쓰는 법 닫기">✕</button></div>
    <section><h3>✍ 해설</h3><p>한 줄 = 한 장면. 줄마다 목소리를 만들어 이어 붙여 &lt;이름&gt;.wav · &lt;이름&gt;.srt 로.</p></section>
    <section><h3>🗣 읽는 말 { }</h3><ul>
      <li>발음이 어색한 낱말 바로 뒤에 - <code>대가야{대 가야}</code> → 소리는 { } 안 말, 자막 · srt 는 대가야 그대로</li>
      <li>띄어 쓴 낱말을 붙여 읽기 - <code>[리만 가설]{리만가설}</code></li>
      <li>여러 낱말을 다르게 읽기는 [ ] 로 묶기 - <code>[켜 두어야]{켜 두워야}</code></li>
      <li>쉬어 읽기는 쉼표만 - <code>하산까지{,}</code> · <code>하산까지 {,}</code>(<code>하산까지{하산까지,}</code> 도 같음) → 소리만 쉬고 자막은 그대로</li></ul></section>
    <section><h3>💾 저장</h3><p>작업은 💾 저장 파일(.rfvoice)로 보관 - 글 · 목소리 · 빠르기 · 만든 소리 · 영어 글까지. 📂 열기로 그대로 돌아옵니다.</p>
      <p>이 창은 지금 작업 하나만 저절로 남깁니다(새로고침해도 그대로). 💾 하지 않은 채 다른 파일을 열면 물어봅니다.</p></section>
    <section><h3>🎧 견줘 듣기</h3><p>고른 목소리로 줄마다 🎧 를 눌러 한두 줄만 들어 봅니다. 마음에 들면 ⇄ 이 목소리로 바꾸기 - 먼저 만든 소리는 남아 되돌아가도 다시 만들지 않습니다.</p></section>
    <section><h3>🌐 영어 자막</h3><p>해설과 같은 줄 수로 - 해설 1번 줄의 영어가 1번 줄. 소리는 만들지 않고, ⬇ 영어 srt 가 만든 소리의 줄 시각 그대로 씁니다.</p></section>
    <section><h3>🔒 목소리는 어디서</h3><p>글은 routefly 서버를 거쳐 고른 목소리의 서비스(Microsoft Azure 음성 · Google Cloud Text-to-Speech)로 목소리를 만듭니다(운영자만 · 한 달 상한 안에서 - 열쇠는 서버에만). 같은 줄 · 같은 목소리 · 같은 빠르기는 다시 보내지 않습니다.</p></section>
  </aside>
  </div><div class="vc-main">

  <div class="vc-card"><h2>해설</h2>
    <div class="vc-open"><button id="vcOpen" title="💾 저장한 목소리 작업(.rfvoice - 소리까지) · 대본 md(해설 블록) · srt · txt">📂 열기</button>
      <button id="vcSave" title="글 · 목소리 · 빠르기 · 만든 소리를 파일(.rfvoice)로 - 저장할 곳을 고름">💾 저장</button>
      <input id="vcFile" type="file" accept=".rfvoice,.md,.srt,.txt,text/plain,text/markdown" hidden></div>
    <div class="vc-ed"><div class="vc-no" id="vcNo" aria-hidden="true"></div><textarea id="vcText" placeholder="해설 블록을 붙여 넣으세요 - 한 줄이 한 장면"></textarea></div>
    <details class="vc-en" id="vcEnBox"><summary>🌐 영어 자막 글(⬇ 영어 srt)</summary>
      <textarea id="vcEn" placeholder="영어 줄글을 붙여 넣으세요 - 해설 1번 줄의 영어가 1번 줄"></textarea></details>
    <details class="vc-en" id="vcDictBox"><summary>📖 읽기 사전(한 번 적으면 모든 대본에 - 자막은 그대로)</summary>
      <textarea id="vcDict" placeholder="한 줄에 하나: 낱말=읽는 말&#10;GitHub=깃허브&#10;AI=에이아이&#10;(대본에 { } 로 따로 적은 곳이 먼저)"></textarea></details></div>

  <div class="vc-card"><h2>줄</h2><div class="vc-sum" id="vcSum"></div><ol id="vcLines"></ol></div>
  </div></div>
  </div>
</div>

  <div class="vc-bar"><div class="vc-btns"><button id="vcMake" class="pri">▶ 바뀐 줄만 만들기</button><button id="vcPlay">🔊 전체 듣기</button>
    <button id="vcRestart" hidden title="처음부터 듣기">⏮ 처음부터</button>
    <span class="vc-from"><button id="vcFrom" title="적은 번호 줄부터 듣기">▶ 이어 듣기</button><input id="vcFromNo" type="number" min="1" step="1" inputmode="numeric" aria-label="몇 번 줄부터" placeholder="17">번</span><button id="vcToText" title="위 해설 칸으로 올라가 고치기">✎ 해설로</button><span class="sp"></span><button id="vcWav">⬇ wav</button><button id="vcSrt">⬇ srt</button><button id="vcSrtEn" title="지금 만든 소리의 줄 시각 그대로 영어 글로 - 🌐 영어 자막 글 칸">⬇ 영어 srt</button></div>
    <div class="vc-prog"><i id="vcProg"></i></div><span id="vcInfo" class="dim"></span></div>
</main>""";

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    private static String str(JsonObject o, String k) {
        JsonElement e = o.get(k);
        return e == null || e.isJsonNull() || !e.isJsonPrimitive() ? null : e.getAsString();
    }

    private static JsonObject err(String m) {
        JsonObject o = new JsonObject();
        o.addProperty("error", m);
        return o;
    }

    private static void json(HttpServletResponse resp, int code, JsonObject o) throws IOException {
        resp.setStatus(code);
        resp.setContentType("application/json");
        resp.setCharacterEncoding(StandardCharsets.UTF_8.name());
        resp.getWriter().print(o.toString());
    }
}
