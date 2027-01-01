package com.gh.routefly.web;

import jakarta.servlet.ServletContextEvent;
import jakarta.servlet.ServletContextListener;
import jakarta.servlet.annotation.WebListener;

/** 웹앱이 내려갈 때 산악회 방 파일을 마저 쓰고(모아 쓰기), 익명 자취 쓰기를 마친 뒤 DB 연결 풀을 닫습니다(이클립스 F5 로 다시 올려도 옛 연결 · 스레드가 남지 않게). */
@WebListener
public class DbShutdown implements ServletContextListener {
    /** 웹앱이 뜰 때 레이더 미리 받기를 시작(2026-11-14 - 배포 뒤 첫 손님 요청까지 레이더 줄이 비었음). 키가 없으면 하지 않음. */
    @Override
    public void contextInitialized(ServletContextEvent e) {
        Radar.start();
        // 배포마다 옛 판이 남는지 보는 한 줄(PC-380 - 서버 남은 메모리가 배포마다 줄었음): 판단은 "옛 판 스레드" 로(클래스 · 메타는 GC 전 값, PC-381) - 있으면 그 스레드가 옛 판을 붙잡음
        try {
            org.apache.logging.log4j.LogManager.getLogger(DbShutdown.class).info("[LEAKS] 기동 - {}", Leaks.report(DbShutdown.class.getClassLoader()));
        } catch (RuntimeException | Error x) {
            // 재기만 못 함 - 기동은 그대로
        }
    }

    @Override
    public void contextDestroyed(ServletContextEvent e) {
        Party.STORE.shutdown();
        Radar.shutdown();   // 레이더 미리 받기 스레드(2026-11-14)
        PartyTrack.shutdown();
        // 옛 판을 붙잡던 스레드 · 드라이버(PC-352 - 켠 채 여러 번 갈아 끼운 뒤 운영 톰캣이 메모리 부족으로 꺼졌음)
        Feedback.STORE.shutdown();
        NowBlock.shutdown();
        WxServlet.shutdown();   // rf-wx 일꾼(PC-364)
        OpenApi.shutdown();
        VoiceServlet.shutdownHttp();
        GoogleTts.shutdown();
        Db.close();
        Leaks.deregisterDrivers(DbShutdown.class.getClassLoader());
        // 로그도 맨 마지막에 닫음(PC-380) - log4j-core 는 웹앱 안에서 스스로 닫지 않아(log4j-jakarta-web 없음) 옛 판의 로그 파일 · 설정이 열린 채 남았음
        org.apache.logging.log4j.LogManager.shutdown();
    }
}
