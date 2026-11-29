package com.gh.routefly.web;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

import jakarta.servlet.annotation.WebServlet;
import jakarta.servlet.http.HttpServlet;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 기기 사이 기록 옮기기(2026-10-28 홍TV님 "qr 로 옮겨줘" - 폰의 지리산 인증이 PC 에 없음).
 * 받는 기기(PC)가 코드를 만들어 QR · 글로 보여 주고, 보내는 기기(폰)가 그 코드로 기록 백업을 <b>암호화해</b> 조각으로 올림 → 받는 기기가 가져가 풀어서 합침.
 * 코드는 기기 안에서만 - 서버에는 코드의 해시(id)와 암호문만 옴(열쇠는 코드에서 만들어 서버가 내용을 볼 수 없음). 10분 · 한 번 가져가면 지움 · 메모리에만.
 * <pre>
 * POST /api/xfer/open {id}                 받는 기기 - 자리 만들기
 * POST /api/xfer/put  {id, i, n, part}     보내는 기기 - 조각 i/n(조각마다 PART_MAX 글자까지, nginx 본문 한도 아래로)
 * POST /api/xfer/take {id}                 받는 기기 - 다 왔으면 {data} 를 주고 지움, 아니면 {waiting, got, n}
 * </pre>
 */
@WebServlet(urlPatterns = {"/api/xfer/*"})
public class XferServlet extends HttpServlet {

    private static final long serialVersionUID = 1L;
    static final long TTL_MS = 10 * 60_000L;
    static final int MAX_SLOTS = 300, PART_MAX = 600_000, MAX_PARTS = 60;
    /**
     * 메모리 한도(2026-10-28 보안 점검: 한 곳에서 자리 20개 × 36MB 를 채워 톰캣 힙(768MB)을 1분 안에 바닥낼 수 있었음).
     * 자리 하나 16MB, 서버 전체 96MB, 한 곳(IP)에서 올리는 양 1시간 48MB.
     */
    static final long SLOT_MAX_CHARS = 16_000_000L, TOTAL_MAX_CHARS = 96_000_000L, IP_HOUR_CHARS = 48_000_000L;
    private static long totalChars;
    private static final java.util.regex.Pattern ID = java.util.regex.Pattern.compile("[0-9a-f]{32}");

    static final class Slot {
        final long created;
        String owner;   // 자리를 연 곳(IPv6 /48) - 한 곳이 동시에 PER_KEY_SLOTS 개까지(점검 11차 B8)
        String[] parts;
        int got;
        long chars;
        Slot(long created) { this.created = created; }
    }

    /** 한 곳(IP · IPv6 /48)이 동시에 열어 둘 수 있는 자리 - 15곳이 300자리를 다 채워 10분 동안 아무도 못 옮겼음(점검 11차 B8, 2026-11-16). */
    static final int PER_KEY_SLOTS = 3;

    static final Map<String, Slot> SLOTS = new LinkedHashMap<>();
    /** 자리 만들기 - IP(IPv6 는 /48) 마다 1시간에 20번. */
    static final PartyServlet.Quota OPENS = new PartyServlet.Quota(20, 3600_000L);
    /** 올리는 양 - IP(IPv6 는 /48 - 점검 16차 H6: /64 를 바꿔 가며 서버 전체 96MB 를 채울 수 있었음) 마다 1시간 IP_HOUR_CHARS(조각 하나를 PART_UNIT 글자로 쳐서 셈). */
    static final int PART_UNIT = 100_000;
    static final PartyServlet.Quota PUT_UNITS = new PartyServlet.Quota((int) (IP_HOUR_CHARS / PART_UNIT), 3600_000L);

    @Override
    protected void doPost(HttpServletRequest req, HttpServletResponse resp) throws IOException {
        String ct = req.getContentType();
        if (ct == null || !ct.toLowerCase().startsWith("application/json")) { Json.fail(resp, 415, "요청을 읽지 못했습니다."); return; }
        String path = req.getPathInfo(), ip = RateLimiter.group(SecurityFilter.clientIp(req.getRemoteAddr(), req.getHeader("CF-Connecting-IP"), req.getHeader("X-Forwarded-For")));
        long now = System.currentTimeMillis();
        // 자리 만들기는 IPv6 /48 로 셈(2026-11-01 점검: /64 를 바꿔 가며 서버 전체 자리 MAX_SLOTS 를 채울 수 있었음)
        String openKey = PartyServlet.missKey(ip);
        // 먼저 자리 잡기 - 실패하면 돌려줌(2026-11-01 점검: over 로 보고 끝난 뒤 take 하면 한꺼번에 보낸 요청이 모두 지나갔음)
        boolean open = "/open".equals(path);
        if (open && !OPENS.take(openKey, now)) { Json.fail(resp, 429, "잠시 뒤 다시 해 주세요."); return; }
        if ("/put".equals(path) && PUT_UNITS.over(openKey, now)) { Json.fail(resp, 429, "한 곳에서 보내는 양이 너무 많습니다. 1시간 뒤 다시 해 주세요."); return; }
        JsonObject in;
        try {
            in = body(req.getInputStream(), PART_MAX + 4096);
        } catch (Exception e) {
            if (open) OPENS.give(openKey, now);
            Json.fail(resp, 400, "요청을 읽지 못했습니다.");
            return;
        }
        int units = 0;   // 올린 양만큼(10만 글자마다 1) - 처리 전에 모두 잡음
        if ("/put".equals(path)) {
            String part = in.has("part") && in.get("part").isJsonPrimitive() ? in.get("part").getAsString() : "";
            int want = part.length() / PART_UNIT + 1;
            while (units < want && PUT_UNITS.take(openKey, now)) units++;
            if (units < want) {
                for (; units > 0; units--) PUT_UNITS.give(openKey, now);
                Json.fail(resp, 429, "한 곳에서 보내는 양이 너무 많습니다. 1시간 뒤 다시 해 주세요.");
                return;
            }
        }
        boolean ok = false;
        try {
            JsonObject out = handle(path, in, now, openKey);
            ok = true;
            Json.write(resp, 200, out, false);
        } catch (IllegalArgumentException | IllegalStateException e) {
            Json.fail(resp, 400, e.getMessage());
        } catch (RuntimeException e) {
            Json.fail(resp, 400, "요청을 읽지 못했습니다.");
        } finally {
            if (!ok && open) OPENS.give(openKey, now);
            if (!ok) for (; units > 0; units--) PUT_UNITS.give(openKey, now);
        }
    }

    /** 처리(시험이 시각을 넣음). */
    static JsonObject handle(String path, JsonObject in, long now) {
        return handle(path, in, now, null);
    }

    /** owner - 자리를 여는 곳(같은 곳은 동시에 PER_KEY_SLOTS 개까지, null 이면 세지 않음). */
    static JsonObject handle(String path, JsonObject in, long now, String owner) {
        String id = str(in, "id");
        if (id == null || !ID.matcher(id).matches()) throw new IllegalArgumentException("코드가 올바르지 않습니다.");
        JsonObject out = new JsonObject();
        out.addProperty("success", true);
        synchronized (SLOTS) {
            SLOTS.values().removeIf(s -> { boolean old = now - s.created > TTL_MS; if (old) totalChars -= s.chars; return old; });
            Slot s = SLOTS.get(id);
            switch (path == null ? "" : path) {
                case "/open" -> {
                    if (SLOTS.size() >= MAX_SLOTS) throw new IllegalStateException("지금은 옮기기가 많습니다. 잠시 뒤 다시 해 주세요.");
                    if (owner != null && SLOTS.entrySet().stream().filter(x -> !x.getKey().equals(id) && owner.equals(x.getValue().owner)).count() >= PER_KEY_SLOTS)
                        throw new IllegalStateException("한 곳에서 동시에 여는 옮기기가 많습니다. 앞의 것이 끝나거나 10분 뒤 다시 해 주세요.");
                    Slot ns = new Slot(now);
                    ns.owner = owner;
                    Slot old = SLOTS.put(id, ns);
                    if (old != null) totalChars -= old.chars;
                    out.addProperty("ttl", TTL_MS / 1000);
                }
                case "/put" -> {
                    if (s == null) throw new IllegalArgumentException("받는 기기의 코드를 찾지 못했습니다. 받는 기기에서 QR 을 다시 띄워 주세요(10분 안).");
                    int i = num(in, "i"), n = num(in, "n");
                    String part = str(in, "part");
                    if (n < 1 || n > MAX_PARTS || i < 0 || i >= n || part == null || part.length() > PART_MAX || !part.matches("[A-Za-z0-9+/=]*"))
                        throw new IllegalArgumentException("기록이 너무 크거나 올바르지 않습니다.");
                    if (s.parts == null) s.parts = new String[n];
                    if (s.parts.length != n) throw new IllegalArgumentException("조각 수가 맞지 않습니다. 처음부터 다시 보내 주세요.");
                    long add = part.length() - (s.parts[i] == null ? 0 : s.parts[i].length());
                    if (s.chars + add > SLOT_MAX_CHARS) throw new IllegalArgumentException("기록이 너무 큽니다(사진이 많으면 파일 백업으로 옮겨 주세요).");
                    if (totalChars + add > TOTAL_MAX_CHARS) throw new IllegalStateException("지금은 옮기기가 많습니다. 잠시 뒤 다시 해 주세요.");
                    if (s.parts[i] == null) s.got++;
                    s.parts[i] = part;
                    s.chars += add;
                    totalChars += add;
                    out.addProperty("got", s.got);
                }
                case "/take" -> {
                    if (s == null) throw new IllegalArgumentException("시간이 지났습니다. QR 을 다시 띄워 주세요.");
                    if (s.parts == null || s.got < s.parts.length) {
                        out.addProperty("waiting", true);
                        out.addProperty("got", s.got);
                        if (s.parts != null) out.addProperty("n", s.parts.length);
                    } else {
                        out.addProperty("data", String.join("", s.parts));
                        SLOTS.remove(id);   // 한 번 가져가면 지움
                        totalChars -= s.chars;
                    }
                }
                default -> throw new IllegalArgumentException("없는 주소입니다.");
            }
        }
        return out;
    }

    private static JsonObject body(InputStream is, int max) throws IOException {
        byte[] b = is.readNBytes(max + 1);
        if (b.length > max) throw new IOException("too large");
        return JsonParser.parseString(new String(b, StandardCharsets.UTF_8)).getAsJsonObject();
    }

    private static String str(JsonObject in, String k) {
        JsonElement e = in.get(k);
        return e == null || !e.isJsonPrimitive() ? null : e.getAsString();
    }

    private static int num(JsonObject in, String k) {
        JsonElement e = in.get(k);
        return e != null && e.isJsonPrimitive() && e.getAsJsonPrimitive().isNumber() ? e.getAsInt() : -1;
    }
}
