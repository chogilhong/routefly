package com.gh.routefly.web;

import java.net.http.HttpClient;
import java.sql.Driver;
import java.sql.DriverManager;
import java.util.Collections;

import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

/**
 * 웹앱을 갈아 끼울 때 옛 판이 메모리에 남지 않게(PC-352 2027-01-01: 톰캣을 켠 채 12번 갈아 끼운 뒤 운영 톰캣이 OutOfMemoryError 로 꺼짐).
 * 멈추지 않는 스레드(그 스레드의 클래스 로더 = 옛 웹앱)나 등록한 채 둔 JDBC 드라이버가 옛 판 전체(담아 둔 페이지 · 값)를 붙잡음.
 */
public final class Leaks {

    private static final Logger log = LogManager.getLogger(Leaks.class);

    private Leaks() {
    }

    /**
     * HttpClient 의 선택자 · 일꾼 스레드를 멈춤. shutdownNow 는 자바 21 부터라(빌드는 --release 17) 있을 때만 부름.
     * 없으면(자바 17 에서 돌 때) 그대로 - 전과 같음.
     */
    public static boolean stopHttp(HttpClient c) {
        if (c == null) return false;
        try {
            HttpClient.class.getMethod("shutdownNow").invoke(c);
            return true;
        } catch (NoSuchMethodException e) {
            return false;
        } catch (ReflectiveOperationException | RuntimeException e) {
            log.warn("[LEAKS] HttpClient 멈추지 못함 - {}", e.toString());
            return false;
        }
    }

    /** 이 웹앱(loader)이 올린 JDBC 드라이버를 내림(톰캣 clearReferencesJdbc 경고 - PC-352). 내린 수. */
    public static int deregisterDrivers(ClassLoader loader) {
        int n = 0;
        for (Driver d : Collections.list(DriverManager.getDrivers())) {
            if (d.getClass().getClassLoader() != loader) continue;
            try {
                DriverManager.deregisterDriver(d);
                n++;
            } catch (java.sql.SQLException | RuntimeException e) {
                log.warn("[LEAKS] JDBC 드라이버 못 내림 - {}", e.toString());
            }
        }
        return n;
    }
}
