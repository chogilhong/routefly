package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.Driver;
import java.sql.DriverManager;
import java.sql.DriverPropertyInfo;
import java.util.Collections;
import java.util.List;
import java.util.Properties;
import java.util.logging.Logger;

import org.junit.Test;

/** 웹앱을 갈아 끼울 때 옛 판을 붙잡던 스레드 · 드라이버를 멈춤(PC-352 2027-01-01: 켠 채 12번 갈아 끼운 뒤 운영 톰캣이 OutOfMemoryError 로 꺼짐). */
public class RedeployLeakTest {

    private static String src(String path) throws Exception {
        return new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8).replace("\r", "");
    }

    /** 시험용 드라이버 - 아무 연결도 받지 않음. */
    public static final class Dummy implements Driver {
        @Override public Connection connect(String url, Properties info) { return null; }
        @Override public boolean acceptsURL(String url) { return false; }
        @Override public DriverPropertyInfo[] getPropertyInfo(String url, Properties info) { return new DriverPropertyInfo[0]; }
        @Override public int getMajorVersion() { return 1; }
        @Override public int getMinorVersion() { return 0; }
        @Override public boolean jdbcCompliant() { return false; }
        @Override public Logger getParentLogger() { return Logger.getGlobal(); }
    }

    /** 톰캣 웹앱 로더처럼 getStateName 이 있는 시험용 로더. */
    public static final class FakeWebappClassLoader extends ClassLoader {
        private final String state;
        FakeWebappClassLoader(String state) { this.state = state; }
        public String getStateName() { return state; }
    }

    @Test
    public void 드라이버_스레드_멈춤() throws Exception {
        List<Driver> before = Collections.list(DriverManager.getDrivers());
        Dummy d = new Dummy();
        DriverManager.registerDriver(d);
        assertEquals("다른 로더의 드라이버는 그대로", 0, Leaks.deregisterDrivers(new ClassLoader() {}));
        assertTrue(Leaks.deregisterDrivers(Dummy.class.getClassLoader()) >= 1);
        assertFalse("내 로더가 올린 드라이버를 내림", Collections.list(DriverManager.getDrivers()).contains(d));
        for (Driver x : before) if (!Collections.list(DriverManager.getDrivers()).contains(x)) DriverManager.registerDriver(x);   // 다른 테스트를 위해 되돌림

        HttpClient c = HttpClient.newHttpClient();
        boolean has21 = Runtime.version().feature() >= 21;
        assertEquals("자바 21 이면 HttpClient 스레드를 멈춤", has21, Leaks.stopHttp(c));
        assertFalse(Leaks.stopHttp(null));

        String sd = src("src/main/java/com/gh/routefly/web/DbShutdown.java");
        for (String call : new String[] {"Feedback.STORE.shutdown();", "NowBlock.shutdown();", "WxServlet.shutdown();", "OpenApi.shutdown();", "VoiceServlet.shutdownHttp();", "GoogleTts.shutdown();",
                "Leaks.deregisterDrivers(DbShutdown.class.getClassLoader());"})
            assertTrue("웹앱이 내려갈 때 " + call, sd.contains(call));
        assertTrue("드라이버는 풀을 닫은 뒤", sd.indexOf("Db.close();") < sd.indexOf("Leaks.deregisterDrivers("));
        assertTrue("맛집 일꾼", src("src/main/java/com/gh/routefly/web/FoodServlet.java").contains("public void destroy() {\n        POOL.shutdownNow();"));
        // PC-354: static HttpClient 는 shutdownNow 만으로는 옛 판이 남아, 내려갈 때 static 을 비움 - 그 뒤 부르면 IOException(연결 실패로 다룸)
        for (String f : new String[] {"web/OpenApi.java", "web/VoiceServlet.java", "web/GoogleTts.java", "tidefly/TideflyServlet.java"}) {
            String s = src("src/main/java/com/gh/routefly/" + f);
            assertTrue(f, s.contains("private static volatile HttpClient HTTP = "));
            assertTrue(f + " 내려갈 때 비움", s.contains("HttpClient c = HTTP;\n        HTTP = null;") && s.contains("Leaks.stopHttp(c);"));
            assertFalse(f + " 늘 http() 로", s.contains("HTTP.send("));
            assertTrue(f, s.contains("if (c == null) throw new java.io.IOException("));
        }
        // PC-380: 뜰 때 옛 판을 붙잡은 스레드 · 클래스 수 · 메타를 한 줄로, 내려갈 때 로그도 닫음
        Thread old = new Thread(() -> { }, "old-pump"), now = new Thread(() -> { }, "now-pump"), other = new Thread(() -> { }, "plain");
        ClassLoader mine = new FakeWebappClassLoader("STARTED");
        old.setContextClassLoader(new FakeWebappClassLoader("DESTROYED"));
        now.setContextClassLoader(mine);
        other.setContextClassLoader(new ClassLoader() {});
        assertEquals(List.of("old-pump"), Leaks.staleThreads(List.of(old, now, other), mine));
        assertTrue(Leaks.report(mine).matches("클래스 \\d+개\\(지금까지 내림 \\d+\\) · 힙 \\d+/\\d+MB\\(최대 -?\\d+\\) · 메타 \\d+MB · 옛 판 스레드 \\d+.*"));
        assertTrue(sd.contains("Leaks.report(DbShutdown.class.getClassLoader())"));
        assertTrue("로그는 맨 마지막", sd.indexOf("org.apache.logging.log4j.LogManager.shutdown();") > sd.indexOf("Leaks.deregisterDrivers("));
        assertTrue(src("src/main/java/com/gh/routefly/web/Feedback.java").contains("void shutdown() {\n        mailer.shutdownNow();\n        mailer.shutdown();"));   // PC-353
    }
}
