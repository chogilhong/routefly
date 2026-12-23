package kr.routefly.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 카톡 · 파일 앱에서 "routefly 로 열기 · 공유" 한 GPX(2026-11-22 홍TV님 "폰, 시계 등으로도 gpx 를 만들어서 공유를 하더라고").
 * MainActivity 가 받은 GPX 글을 여기에 맡겨 두고, 따라가기 화면(hike.js rfGpxInbox)이 take() 로 한 번 가져가 엽니다(가져가면 비움).
 * take() → {name, text} 또는 {error}(GPX 가 아님 · 너무 큼 · 못 읽음), 맡긴 것이 없으면 {}.
 */
@CapacitorPlugin(name = "RfGpx")
public class RfGpxPlugin extends Plugin {

    private static String pendingName, pendingText, pendingError;

    /** MainActivity 가 부름 - 앞에 맡긴 것은 버림(가장 최근에 연 파일만). */
    static synchronized void put(String name, String text, String error) {
        pendingName = name;
        pendingText = text;
        pendingError = error;
        receiving = false;
        RfGpxPlugin.class.notifyAll();
    }

    /** 읽는 중 - 이 사이 take() 는 다 읽을 때까지(RECEIVE_WAIT_MS) 기다림. */
    private static boolean receiving;
    static final long RECEIVE_WAIT_MS = 8000;

    /**
     * MainActivity 가 파일을 읽기 시작할 때 부름(점검 18차 A4 - 앱이 GPX 로 처음 열릴 때 early.js 의 take() 가 읽기보다 먼저 와 빈 답을 받고 코스 모음으로 넘어갔음).
     */
    static synchronized void receiving() {
        receiving = true;
    }

    /** 순수 셈(기다림 포함) - 맡긴 것을 꺼내고 비움. */
    static JSObject takeNow(long waitMs) {
        JSObject r = new JSObject();
        synchronized (RfGpxPlugin.class) {
            long end = System.currentTimeMillis() + waitMs;
            while (receiving && pendingText == null && pendingError == null) {
                long w = end - System.currentTimeMillis();
                if (w <= 0) break;
                try {
                    RfGpxPlugin.class.wait(w);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
            if (pendingText != null) { r.put("name", pendingName); r.put("text", pendingText); }
            else if (pendingError != null) r.put("error", pendingError);
            pendingName = pendingText = pendingError = null;
        }
        return r;
    }

    @PluginMethod
    public void take(PluginCall call) {
        new Thread(() -> call.resolve(takeNow(RECEIVE_WAIT_MS))).start();   // 기다리는 동안 다른 플러그인 부름을 막지 않게 따로
    }
}
