package com.gh.routefly.web;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.SSLSocketFactory;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import com.google.gson.JsonObject;

/**
 * 의견 보내기(2026-10-20 홍TV님 - "나에게 메일"). 손님이 앱에서 적은 글을 운영자 메일로 보내고, 파일에도 남김(메일이 안 될 때를 대비 - 화면으로는 안 봄, 2026-10-20 홍TV님 "메일로 봄").
 * <ul>
 *   <li>파일: feedback.dir(없으면 stats.dir/feedback, 그것도 없으면 톰캣 폴더/routefly-stats/feedback)/feedback-YYYY-MM.jsonl (600) - 12달 지나면 지움. IP 는 남기지 않음.</li>
 *   <li>메일: 설정 mail.smtp.host · mail.smtp.user · mail.smtp.password · mail.to 가 다 있을 때만(SMTPS 465, 비번은 Gmail 앱 비밀번호).</li>
 *   <li>막기: 한 곳(IP)에서 10분에 3번 · 하루 10번, 서버 전체 하루 200번(메모리에만).</li>
 * </ul>
 */
final class Feedback {

    private static final Logger log = LogManager.getLogger(Feedback.class);
    static final ZoneId KST = ZoneId.of("Asia/Seoul");
    static final int MAX_TEXT = 1000, KEEP_MONTHS = 12, PER_10MIN = 3, PER_DAY = 10, ALL_PER_DAY = 200;

    private final Path dir;
    private final Map<String, List<Long>> hits = new ConcurrentHashMap<>();
    private final List<Long> all = new ArrayList<>();
    private final ExecutorService mailer = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "routefly-mail");
        t.setDaemon(true);
        return t;
    });

    /** 웹앱이 내려갈 때 - 보내던 메일은 마저 보내지 않고 멈춤(스레드가 옛 판을 붙잡지 않게, PC-352). */
    void shutdown() {
        mailer.shutdownNow();
        mailer.shutdown();   // 자바 21 newSingleThreadExecutor 는 shutdown() 이라야 Cleaner 목록에서 빠짐 - shutdownNow 만이면 옛 판이 남았음(PC-353)
    }

    /** 메일을 보내는가 - 서버의 STORE 만. 테스트가 만든 것은 안 보냄(2026-10-21: PC 테스트가 실제 설정으로 "글 0" 메일을 보냈음). */
    private final boolean mails;

    Feedback(Path dir) {
        this(dir, false);
    }

    Feedback(Path dir, boolean mails) {
        this.dir = dir;
        this.mails = mails;
    }

    static final Feedback STORE = new Feedback(defaultDir(), true);

    /** 설정 feedback.dir(폴더 그대로 - 예: E:\\GH\\feedback, 2026-10-20 홍TV님 PC), 없으면 stats.dir/feedback, 그것도 없으면 톰캣 폴더/routefly-stats/feedback. */
    static Path defaultDir() {
        String own = RouteflyConfig.get("feedback.dir");
        if (own != null) return Path.of(own);
        String d = RouteflyConfig.get("stats.dir");
        if (d == null) d = System.getProperty("catalina.base", System.getProperty("java.io.tmpdir")) + "/routefly-stats";
        return Path.of(d, "feedback");
    }

    /** 순수 함수 - 답장 받을 메일(선택): 비면 null, 모양이 틀리면 IllegalArgumentException. */
    static String reply(String s) {
        if (s == null || s.isBlank()) return null;
        String t = s.trim();
        if (t.length() > 80 || !t.matches("[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,}")) throw new IllegalArgumentException("답장 받을 메일 주소가 올바르지 않습니다.");
        return t;
    }

    /** 순수 함수 - 글: 제어 문자를 빼고(줄바꿈은 둠) 1000자까지. 2자 미만이면 IllegalArgumentException. */
    static String text(String s) {
        String t = s == null ? "" : s.replace("\r\n", "\n").replaceAll("[\\p{Cntrl}&&[^\n\t]]", "").trim();
        if (t.length() < 2) throw new IllegalArgumentException("내용을 적어 주세요.");
        if (t.length() <= MAX_TEXT) return t;
        int end = MAX_TEXT;
        if (Character.isHighSurrogate(t.charAt(end - 1))) end--;   // 이모지 반쪽이 남지 않게(점검)
        return t.substring(0, end);
    }

    /** 순수 함수 - 어느 화면에서(경로만 - ? 뒤는 버림, 60자). */
    static String page(String s) {
        if (s == null) return "";
        String t = s.replaceAll("[?#].*", "").replaceAll("[^A-Za-z0-9가-힣/._\\-]", "");
        return t.length() > 60 ? t.substring(0, 60) : t;
    }

    /** 이 곳(IP)에서 지금 받아도 되나 - 받으면 셈. */
    synchronized boolean allow(String ip, long now) {
        all.removeIf(t -> now - t > 24 * 3600_000L);
        if (all.size() >= ALL_PER_DAY) return false;
        List<Long> l = hits.computeIfAbsent(ip == null ? "" : ip, k -> new ArrayList<>());
        l.removeIf(t -> now - t > 24 * 3600_000L);
        long recent = l.stream().filter(t -> now - t < 600_000L).count();
        if (recent >= PER_10MIN || l.size() >= PER_DAY) return false;
        l.add(now);
        all.add(now);
        hits.values().removeIf(List::isEmpty);
        return true;
    }

    /** 받기 - 파일에 남기고 메일(설정이 있으면, 뒤에서). */
    void add(String text, String page, String reply, long now) {
        JsonObject o = new JsonObject();
        o.addProperty("at", now);
        o.addProperty("page", page);
        if (reply != null) o.addProperty("reply", reply);
        o.addProperty("text", text);
        save(o, now);
        Mail m = mails ? Mail.fromConfig() : null;
        if (m != null) mailer.submit(() -> {
            try {
                m.send("[routefly 의견] " + (page.isEmpty() ? "앱" : page), body(text, page, reply, now), reply);
            } catch (Exception e) {
                log.warn("[FEEDBACK] 메일을 보내지 못함(파일에는 남음) - {}", e.getClass().getSimpleName() + ": " + e.getMessage());
            }
        });
    }

    static String body(String text, String page, String reply, long now) {
        return text + "\n\n----\n화면: " + (page.isEmpty() ? "-" : page) + "\n시각: " + stamp(now)
                + "\n답장: " + (reply == null ? "(안 적음)" : reply) + "\n(routefly 의견 보내기 - 서버 파일 feedback/ 에도 남음)";
    }

    static String stamp(long now) {
        return ZonedDateTime.ofInstant(java.time.Instant.ofEpochMilli(now), KST).format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm"));
    }

    private synchronized void save(JsonObject o, long now) {
        if (dir == null) return;
        try {
            Files.createDirectories(dir);
            LocalDateTime t = LocalDateTime.ofInstant(java.time.Instant.ofEpochMilli(now), KST);
            Path f = dir.resolve(String.format(Locale.ROOT, "feedback-%04d-%02d.jsonl", t.getYear(), t.getMonthValue()));
            if (!Files.exists(f)) {   // 처음부터 600(점검: 만든 뒤 바꾸면 잠깐 남이 읽을 수 있었음)
                try { Files.createFile(f, java.nio.file.attribute.PosixFilePermissions.asFileAttribute(java.nio.file.attribute.PosixFilePermissions.fromString("rw-------"))); }
                catch (UnsupportedOperationException e) { /* 윈도 */ }
            }
            Files.writeString(f, o + "\n", StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
            // 이번 달 + 앞 11달 = 12달만 남김(점검: minusMonths(12) 로 13달이 남았음)
            String oldest = String.format(Locale.ROOT, "feedback-%04d-%02d.jsonl", t.minusMonths(KEEP_MONTHS - 1).getYear(), t.minusMonths(KEEP_MONTHS - 1).getMonthValue());
            try (var s = Files.list(dir)) {
                for (Path p : (Iterable<Path>) s::iterator) {
                    String n = p.getFileName().toString();
                    if (n.startsWith("feedback-") && n.endsWith(".jsonl") && n.compareTo(oldest) < 0) Files.deleteIfExists(p);
                }
            }
        } catch (IOException e) {
            log.warn("[FEEDBACK] 파일에 쓰지 못함 - {}", e.toString());
        }
    }

    // ---------------------------------------------------------------- 메일(SMTPS - 따로 라이브러리 없이)

    static final class Mail {
        final String host, user, password, to;
        final int port;
        final boolean ssl;

        Mail(String host, int port, boolean ssl, String user, String password, String to) {
            this.host = host; this.port = port; this.ssl = ssl; this.user = user; this.password = password; this.to = to;
        }

        static Mail fromConfig() {
            String host = RouteflyConfig.get("mail.smtp.host"), user = RouteflyConfig.get("mail.smtp.user"), pw = RouteflyConfig.get("mail.smtp.password"), to = RouteflyConfig.get("mail.to");
            if (host == null || user == null || pw == null || to == null) return null;
            int port = 465;
            try { if (RouteflyConfig.get("mail.smtp.port") != null) port = Integer.parseInt(RouteflyConfig.get("mail.smtp.port").trim()); } catch (NumberFormatException e) { /* 465 */ }
            return new Mail(host.trim(), port, true, user.trim(), pw.replace(" ", ""), to.trim());
        }

        private static String b64(String s) {
            return Base64.getEncoder().encodeToString(s.getBytes(StandardCharsets.UTF_8));
        }

        /** 한 통 보내기. 실패하면 IOException(서버 답 첫 줄). */
        void send(String subject, String body, String replyTo) throws IOException {
            try (Socket s = ssl ? SSLSocketFactory.getDefault().createSocket() : new Socket()) {
                if (s instanceof javax.net.ssl.SSLSocket ss) {   // 이름 확인(SNI + 인증서의 호스트 이름) - 점검: 없으면 아무 인증서나 받아 비밀번호가 샐 수 있었음
                    javax.net.ssl.SSLParameters prm = ss.getSSLParameters();
                    prm.setEndpointIdentificationAlgorithm("HTTPS");
                    prm.setServerNames(java.util.List.of(new javax.net.ssl.SNIHostName(host)));
                    ss.setSSLParameters(prm);
                }
                s.connect(new InetSocketAddress(host, port), 10_000);
                s.setSoTimeout(20_000);
                BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.US_ASCII));
                OutputStream out = s.getOutputStream();
                expect(in, 220);
                cmd(out, in, "EHLO routefly", 250);
                cmd(out, in, "AUTH LOGIN", 334);
                cmd(out, in, b64(user), 334);
                cmd(out, in, b64(password), 235);
                cmd(out, in, "MAIL FROM:<" + user + ">", 250);
                cmd(out, in, "RCPT TO:<" + to + ">", 250);
                cmd(out, in, "DATA", 354);
                StringBuilder m = new StringBuilder();
                m.append("From: routefly <").append(user).append(">\r\n");
                m.append("To: <").append(to).append(">\r\n");
                if (replyTo != null) m.append("Reply-To: <").append(replyTo).append(">\r\n");
                m.append("Subject: =?UTF-8?B?").append(b64(subject.replaceAll("[\\r\\n]", " "))).append("?=\r\n");
                m.append("Date: ").append(DateTimeFormatter.RFC_1123_DATE_TIME.format(ZonedDateTime.now(KST))).append("\r\n");
                m.append("MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n");
                String enc = b64(body.replace("\r\n", "\n").replace("\n", "\r\n"));
                for (int i = 0; i < enc.length(); i += 76) m.append(enc, i, Math.min(enc.length(), i + 76)).append("\r\n");
                m.append(".");
                cmd(out, in, m.toString(), 250);
                out.write("QUIT\r\n".getBytes(StandardCharsets.US_ASCII));
                out.flush();
            }
        }

        private static void cmd(OutputStream out, BufferedReader in, String line, int want) throws IOException {
            out.write((line + "\r\n").getBytes(StandardCharsets.US_ASCII));
            out.flush();
            expect(in, want);
        }

        /** 여러 줄 답(250-…)은 마지막 줄(250 …)까지 읽음. */
        private static void expect(BufferedReader in, int want) throws IOException {
            String first = null, l;
            while ((l = in.readLine()) != null) {
                if (first == null) first = l;
                if (l.length() < 4 || l.charAt(3) != '-') break;
            }
            if (first == null || !first.startsWith(String.valueOf(want))) {
                throw new IOException("메일 서버 답 " + (first == null ? "없음" : first.length() > 60 ? first.substring(0, 60) : first) + " (기다린 것 " + want + ")");
            }
        }
    }
}
