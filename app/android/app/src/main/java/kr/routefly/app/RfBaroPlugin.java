package kr.routefly.app;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.SystemClock;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 폰 기압계(2026-12-23 홍TV님 "기압계도 진행해" - 등산 시계처럼 높이를 기압으로): 따라가기 기록 중에만 기압 센서(TYPE_PRESSURE)를 읽어 둠.
 * hike.js 가 기록을 시작할 때 start() → {has: 기압계가 있나}, 위치가 올 때마다 read() → {has, hPa(30초 안 값만), age(ms)}, 끝낼 때 stop().
 * 높이로 바꾸기 · 맞추기(코스 지형 높이 · GPS)는 웹(course-kit.js RF.baroEle)이 끝낼 때 함. 기압 값은 폰 안 기록(GPX rf:hpa)에만 - 서버로 보내지 않음.
 * 1초마다(늦어도 5초에 몰아서) 받고, 흔들림은 가볍게 평균(새 값 20%). 권한이 필요 없는 센서.
 */
@CapacitorPlugin(name = "RfBaro")
public class RfBaroPlugin extends Plugin implements SensorEventListener {

    static final long FRESH_MS = 30_000L;
    private SensorManager sm;
    private Sensor sensor;
    private volatile double hPa = Double.NaN;
    private volatile long at;

    @PluginMethod
    public void start(PluginCall call) {
        synchronized (this) {
            if (sm != null && sensor != null) {   // 이미 도는 중(이어 걷기 · 두 번 부름) - 받아 둔 평균을 버리지 않음(점검 18차 A7)
                JSObject r = new JSObject();
                r.put("has", true);
                call.resolve(r);
                return;
            }
            stopNow();
            sm = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
            sensor = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_PRESSURE);
            if (sensor != null) sm.registerListener(this, sensor, 1_000_000, 5_000_000);
        }
        JSObject r = new JSObject();
        r.put("has", sensor != null);
        call.resolve(r);
    }

    @PluginMethod
    public void read(PluginCall call) {
        JSObject r = new JSObject();
        long age = SystemClock.elapsedRealtime() - at;
        r.put("has", sensor != null);
        if (!Double.isNaN(hPa) && age <= FRESH_MS) {
            r.put("hPa", Math.round(hPa * 100) / 100.0);
            r.put("age", age);
        }
        call.resolve(r);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        synchronized (this) { stopNow(); }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (this) { stopNow(); }
    }

    private void stopNow() {
        if (sm != null) sm.unregisterListener(this);
        sm = null;
        sensor = null;
        hPa = Double.NaN;
        at = 0;
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        if (e == null || e.values == null || e.values.length == 0) return;
        double v = e.values[0];
        if (!(v > 300 && v < 1100)) return;   // 땅 위 기압 범위 밖은 버림
        hPa = smooth(hPa, v);
        at = SystemClock.elapsedRealtime();
    }

    /** 순수 함수 - 가벼운 평균(처음 값은 그대로, 그 뒤 새 값 20%). */
    static double smooth(double prev, double v) {
        return Double.isNaN(prev) ? v : prev * 0.8 + v * 0.2;
    }

    @Override
    public void onAccuracyChanged(Sensor s, int accuracy) {
        // 쓰지 않음
    }
}
