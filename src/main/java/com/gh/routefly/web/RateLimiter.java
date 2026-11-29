package com.gh.routefly.web;

import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;

/**
 * 요청 횟수 제한(곳마다 물통 하나): 한꺼번에 burst 번까지, 그 뒤로는 1초에 perSecond 번씩 채워집니다.
 * 지도를 움직이며 목록 · 등산로를 부르는 보통 쓰임은 걸리지 않고, 프로그램으로 빠르게 긁어 가는 것만 막습니다.
 * 오래 안 온 곳은 지워 메모리가 늘지 않게 합니다.
 */
final class RateLimiter {

    /** 물통 수 상한 - 2026-10-10 점검: IPv6 주소를 바꿔 가며 보내면 물통이 끝없이 늘 수 있었음. */
    static final int MAX_KEYS = 100_000;
    /** 물통이 꽉 찼을 때 새 곳이 같이 쓰는 물통 이름(주소 꼴이 아님). */
    static final String OVERFLOW = "overflow";
    /**
     * IPv6 /48 하나가 가질 수 있는 물통(/64) 수 상한 - 넘으면 그 /48 의 넘침 물통을 같이 씀(점검 16차 H8 2026-11-29: /48 둘로 10만 칸을 채우면
     * 다른 손님이 모두 넘침 물통으로 밀렸음).
     */
    static final int PER48_MAX = 2_000;

    private final double burst, perMs;
    private final Map<String, double[]> buckets = new ConcurrentHashMap<>();   // 곳 → {남은 횟수, 마지막 시각}
    private final AtomicLong lastSweep = new AtomicLong();
    private final Map<String, java.util.concurrent.atomic.AtomicInteger> per48 = new ConcurrentHashMap<>();   // /48 → 물통 수(IPv6 만)

    RateLimiter(int burst, int perSecond) {
        this.burst = burst;
        this.perMs = perSecond / 1000.0;
    }

    /** 이 곳(key)의 요청을 받아도 되는가. now 는 ms(시험에서 시간을 정해 넣으려고). */
    boolean allow(String key, long now) {
        sweep(now);
        String k = group(key);
        // 물통이 꽉 찼으면 새 곳은 넘침 물통을 같이 씀(2026-11-01 점검: 예전에는 모두 비워 이미 막힌 곳까지 풀렸음) - IPv6 는 /48, IPv4 는 /16 마다(16차 H8)
        if (!buckets.containsKey(k)) {
            String n = net48(k);
            java.util.concurrent.atomic.AtomicInteger c = n == null ? null : per48.get(n);
            if (buckets.size() >= MAX_KEYS || (c != null && c.get() >= PER48_MAX)) k = overflowKey(k);
        }
        String kk = k;
        double[] b = buckets.computeIfAbsent(k, x -> {
            String n = net48(kk);
            if (n != null) per48.computeIfAbsent(n, y -> new java.util.concurrent.atomic.AtomicInteger()).incrementAndGet();
            return new double[] {burst, now};
        });
        synchronized (b) {
            b[0] = Math.min(burst, b[0] + (now - b[1]) * perMs);
            b[1] = now;
            if (b[0] < 1) return false;
            b[0] -= 1;
            return true;
        }
    }

    /**
     * 순수 함수 - 넘침 물통 이름. IPv6 는 /48 마다 따로(점검 12차 B9 2026-11-18: /48 하나로 /64 물통 10만 개를 채우면 그 뒤 모든 새 손님이 넘침 물통 하나를 같이 써 바로 429 였음).
     * k 는 group() 을 거친 값("a:b:c:d::/64" 또는 IPv4).
     */
    static String overflowKey(String k) {
        String n = net48(k);
        if (n != null) return OVERFLOW + ":" + n;
        // IPv4 는 /16 마다 따로(점검 16차 H8 2026-11-29: 새 IPv4 손님 모두가 넘침 물통 하나를 같이 써 거의 모두 429 였음)
        if (k != null && k.matches("\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}")) {
            String[] g = k.split("\\.");
            return OVERFLOW + ":" + g[0] + "." + g[1] + ".0.0/16";
        }
        return OVERFLOW;
    }

    /** 순수 함수 - group() 을 거친 IPv6 값("a:b:c:d::/64")의 /48("a:b:c::/48"). IPv6 /64 가 아니면 null. */
    static String net48(String k) {
        if (k == null || !k.endsWith("::/64")) return null;
        String[] g = k.split(":");
        return g.length >= 3 ? g[0] + ":" + g[1] + ":" + g[2] + "::/48" : null;
    }

    int size() {
        return buckets.size();
    }

    /**
     * 순수 함수 - IPv6 는 앞 64비트(한 집 · 한 회선이 받는 범위)로 묶습니다. IPv4 · 그 밖은 그대로.
     * 2026-10-11 오픈 전 점검: 예전에는 "::" 줄임 표기를 앞쪽만 보고 나머지를 0 으로 채워 다른 집끼리 한 물통이 되었고,
     * ::ffff:1.2.3.4(IPv4 를 담은 꼴)는 모두 0:0:0:0 하나로 묶였음 - 주소를 바이트로 풀어 셉니다(숫자 · : · . 만 - 이름 조회 없음).
     */
    static String group(String ip) {
        if (ip == null) return "?";
        if (ip.indexOf(':') < 0 || !ip.matches("[0-9A-Fa-f:.]{2,45}")) return ip;
        try {
            java.net.InetAddress a = java.net.InetAddress.getByName(ip);
            if (a instanceof java.net.Inet4Address) return a.getHostAddress();   // ::ffff:1.2.3.4 → 1.2.3.4
            byte[] b = a.getAddress();
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 8; i += 2) sb.append(Integer.toHexString(((b[i] & 0xff) << 8) | (b[i + 1] & 0xff))).append(':');
            return sb.append(":/64").toString();
        } catch (java.net.UnknownHostException e) {
            return ip;
        }
    }

    private void sweep(long now) {
        long last = lastSweep.get();
        boolean full = buckets.size() >= MAX_KEYS;
        if (now - last < (full ? 1_000 : 60_000)) return;   // 꽉 차도 1초에 한 번만 훑음(요청마다 10만 칸을 훑지 않게)
        if (!lastSweep.compareAndSet(last, now)) return;   // 다른 요청이 이미 쓸고 있음
        long idle = full ? 10_000 : 120_000;
        for (Iterator<Map.Entry<String, double[]>> it = buckets.entrySet().iterator(); it.hasNext();) {
            Map.Entry<String, double[]> e = it.next();
            if (now - e.getValue()[1] <= idle) continue;
            it.remove();
            String n = net48(e.getKey());
            java.util.concurrent.atomic.AtomicInteger c = n == null ? null : per48.get(n);
            if (c != null && c.decrementAndGet() <= 0) per48.remove(n, c);
        }
    }
}
