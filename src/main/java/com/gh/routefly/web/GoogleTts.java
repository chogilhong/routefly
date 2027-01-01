package com.gh.routefly.web;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Base64;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * Google Cloud Text-to-Speech(Chirp 3 HD) 부르기 - 목소리 만들기(/check/voice)에 Azure 와 따로(2026-12-23 홍TV님 "붙여", PC-225 · clipfly 95be873 GoogleTts 와 같은 꼴).
 * 키는 서버 설정 voice.google.key 에만(브라우저로 나가지 않음 - Azure 와 같은 규칙).
 * 원문(docs.cloud.google.com/text-to-speech, clipfly 2026-12-23 읽음): POST v1/text:synthesize, 머리글 x-goog-api-key, LINEAR16 은 WAV 머리를 붙여 줌, speakingRate 0.25 ~ 4.0, 요청 하나 5,000 바이트(한 줄 400자라 한글도 안에 듦).
 */
final class GoogleTts {

    private GoogleTts() {}

    private static volatile HttpClient HTTP = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();

    /** 바깥 묻기 연결 - 웹앱이 내려간 뒤(HTTP 가 null)에는 IOException(부르는 쪽은 연결 실패로 다룸). */
    private static HttpClient http() throws java.io.IOException {
        HttpClient c = HTTP;
        if (c == null) throw new java.io.IOException("웹앱이 내려가는 중");
        return c;
    }
    private static final String URL = "https://texttospeech.googleapis.com/v1/text:synthesize";

    /** 웹앱이 내려갈 때(DbShutdown) - Google 묻기 스레드를 멈춤(PC-352). */
    static void shutdown() {
        HttpClient c = HTTP;
        HTTP = null;   // static 이 잡고 있으면 shutdownNow 만으로는 옛 판이 남음(PC-354 - Cleaner 목록의 파사드 ↔ static)
        Leaks.stopHttp(c);
    }

    /** 실패 - status 는 Google HTTP 번호, 연결 실패 0. */
    static final class Fail extends Exception {
        private static final long serialVersionUID = 1L;
        final int status;

        Fail(int status, String msg) {
            super(msg);
            this.status = status;
        }
    }

    /** 서버 설정에 키가 있으면 true - 없으면 목록에 Google 목소리를 보이지 않음. */
    static boolean ready() {
        String k = RouteflyConfig.get("voice.google.key");
        return k != null && !k.isBlank();
    }

    /** 글 한 줄 → wav(24kHz 16bit 모노). rate 는 Azure 와 같은 -50 ~ 50(%). */
    static byte[] speak(String text, String voice, int rate) throws Fail {
        String k = RouteflyConfig.get("voice.google.key");
        if (k == null || k.isBlank()) throw new Fail(-1, "voice.google.key 설정이 없습니다");
        HttpRequest req = HttpRequest.newBuilder(URI.create(URL)).timeout(Duration.ofSeconds(30)).header("x-goog-api-key", k.trim())
                .header("Content-Type", "application/json; charset=utf-8").POST(HttpRequest.BodyPublishers.ofString(body(text, voice, rate), StandardCharsets.UTF_8)).build();
        HttpResponse<String> r;
        try {
            r = http().send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new Fail(0, "Google 에 연결하지 못했습니다");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new Fail(0, "Google 부르기가 멈췄습니다");
        }
        if (r.statusCode() != 200) throw new Fail(r.statusCode(), "Google HTTP " + r.statusCode());
        byte[] wav = wav(r.body());
        if (wav == null) throw new Fail(502, "Google 응답 모양이 틀렸습니다");
        return wav;
    }

    /** 순수 함수 - 보낼 JSON. 언어는 목소리 이름 앞(ko-KR · en-US), 빠르기 rate% → speakingRate 1 + rate/100(-50 ~ 50 → 0.5 ~ 1.5). */
    static String body(String text, String voice, int rate) {
        JsonObject in = new JsonObject(), v = new JsonObject(), a = new JsonObject(), o = new JsonObject();
        in.addProperty("text", text);
        v.addProperty("languageCode", voice.substring(0, voice.indexOf('-', voice.indexOf('-') + 1)));
        v.addProperty("name", voice);
        a.addProperty("audioEncoding", "LINEAR16");
        a.addProperty("sampleRateHertz", 24000);
        a.addProperty("speakingRate", Math.round((1 + rate / 100.0) * 100) / 100.0);
        o.add("input", in);
        o.add("voice", v);
        o.add("audioConfig", a);
        return o.toString();
    }

    /** 순수 함수 - 응답 {audioContent: base64} → wav 바이트(머리가 RIFF 가 아니거나 모양이 틀리면 null). */
    static byte[] wav(String json) {
        try {
            JsonObject o = JsonParser.parseString(json).getAsJsonObject();
            if (!o.has("audioContent") || !o.get("audioContent").isJsonPrimitive()) return null;
            byte[] b = Base64.getDecoder().decode(o.get("audioContent").getAsString());
            return b.length > 44 && b[0] == 'R' && b[1] == 'I' && b[2] == 'F' && b[3] == 'F' ? b : null;
        } catch (RuntimeException e) {
            return null;
        }
    }
}
