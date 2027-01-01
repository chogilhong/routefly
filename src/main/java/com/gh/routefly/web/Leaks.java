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

    /**
     * 순수 함수 - 옛 웹앱(멈춘 톰캣 웹앱 클래스 로더)을 붙잡고 도는 스레드 이름(PC-380: 배포마다 서버 남은 메모리가 줄어 - 남은 스레드가 있으면 그 판 전체가 남음).
     * 톰캣 로더는 getStateName()(STARTED · STOPPED · DESTROYED …)이 있음 - 지금 판(mine)과 다른 로더이고 STARTED · STARTING 이 아니면 옛 판.
     */
    static java.util.List<String> staleThreads(Iterable<Thread> threads, ClassLoader mine) {
        java.util.List<String> out = new java.util.ArrayList<>();
        for (Thread t : threads) {
            ClassLoader l = t.getContextClassLoader();
            if (l == null || l == mine || !l.getClass().getName().contains("WebappClassLoader")) continue;
            String st;
            try {
                st = String.valueOf(l.getClass().getMethod("getStateName").invoke(l));
            } catch (ReflectiveOperationException | RuntimeException e) {
                continue;
            }
            if (!st.startsWith("START")) out.add(t.getName());
        }
        return out;
    }

    /** 웹앱이 뜰 때 한 줄(PC-380) - 불러온 · 내린 클래스 수, 힙 · 메타 공간, 옛 판을 붙잡은 스레드. 클래스 · 메타 · 내림은 GC 전 값이라 판마다 늘어 보여도 곧 정리될 수 있음 - 판단은 "옛 판 스레드" 가 0 이 아니거나 판마다 느는지로(PC-381). */
    static String report(ClassLoader mine) {
        java.lang.management.ClassLoadingMXBean cl = java.lang.management.ManagementFactory.getClassLoadingMXBean();
        java.lang.management.MemoryUsage heap = java.lang.management.ManagementFactory.getMemoryMXBean().getHeapMemoryUsage();
        long meta = 0;
        for (java.lang.management.MemoryPoolMXBean p : java.lang.management.ManagementFactory.getMemoryPoolMXBeans())
            if (p.getName().contains("Metaspace")) meta += p.getUsage().getUsed();
        java.util.List<String> stale = staleThreads(Thread.getAllStackTraces().keySet(), mine);
        return "클래스 " + cl.getLoadedClassCount() + "개(지금까지 내림 " + cl.getUnloadedClassCount() + ") · 힙 " + (heap.getUsed() >> 20) + "/" + (heap.getCommitted() >> 20)
                + "MB(최대 " + (heap.getMax() >> 20) + ") · 메타 " + (meta >> 20) + "MB · 옛 판 스레드 " + stale.size() + (stale.isEmpty() ? "" : " " + stale);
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
