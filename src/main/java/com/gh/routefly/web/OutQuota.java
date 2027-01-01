package com.gh.routefly.web;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 바깥 API(관광공사 · 카카오 · V-World)에 새로 묻는 횟수 상한(2026-10-30 홍TV님 "해킹대비"). 서버 기억(캐시)에 있는 답은 세지 않음.
 * 좌표 · 이름을 조금씩 바꿔 가며 부르면 기억에 없어 매번 바깥에 묻게 되어 하루 호출 한도를 다 쓸 수 있음 - 주소(IP)마다 한 시간 상한, 서버 전체 하루 상한(한국 시각 자정에 새로).
 * 상한을 넘으면 그 요청만 "지금 못 받음"(unavailable)으로 답하고 기억하지 않음.
 */
final class OutQuota {

    static final int MAX_KEYS = 20_000;

    private final String tag;
    private final int perIpHour, perDay;
    private final Map<String, long[]> ips = new LinkedHashMap<>(256, 0.75f, true) {   // 주소 → {시간 번호, 횟수}
        private static final long serialVersionUID = 1L;

        @Override
        protected boolean removeEldestEntry(Map.Entry<String, long[]> e) {
            return size() > MAX_KEYS;
        }
    };
    /**
     * IPv6 /48 · IPv4 주소 → {날 번호, 횟수}(점검 15차 B3 · 16차 H1) - 한 곳이 /64 를 바꿔 가며, 또는 IPv4 주소 몇 개로 서버 전체 하루 상한을 다 쓰지 못하게.
     */
    private final Map<String, long[]> nets = new LinkedHashMap<>(64, 0.75f, true) {
        private static final long serialVersionUID = 1L;

        @Override
        protected boolean removeEldestEntry(Map.Entry<String, long[]> e) {
            return size() > MAX_KEYS;
        }
    };
    /**
     * /48 하나가 하루에 쓸 수 있는 몫 - 서버 전체 하루 상한의 1/2(적어도 한 주소 한 시간 상한).
     * 점검 16차 G5(2026-11-29): 처음 1/5 은 한 집(/48)을 생각한 값이라, 통신사가 같은 /48 을 여러 폰에 나눠 주면 그 통신사 사용자 모두가 하루 600번을 나눠 썼음 -
     * 운영 접속 기록으로 /48 하나에 /64 가 몇 개 오는지 본 뒤 다시 정함(그때까지 1/2: 한 곳이 하루 몫을 다 쓰지는 못하게만).
     */
    static final int NET_DAY_SHARE = 2;
    /**
     * IPv4 주소 하나가 하루에 쓸 수 있는 몫 - 서버 전체 하루 상한의 1/50(적어도 한 주소 한 시간 상한, 점검 16차 H1 2026-11-29).
     * 전에는 IPv4 에 하루 몫이 없어 주소 50개면 한 시간에, 3개면 17시간에 날씨 하루 3000번을 다 썼음. 통신사 NAT 로 여럿이 한 주소여도 한 시간 몫은 늘 남음.
     */
    static final int IP4_DAY_SHARE = 50;
    /**
     * 🤖 AI 창구(/api/mcp)가 서버 안에서 부른 바깥 자료의 주소 이름(McpApi 가 붙임, 점검 18차 S4 2026-12-23 홍TV님 "전부 고쳐").
     * PlayMCP 같은 플랫폼은 서버 한 대로 모든 사용자의 질문을 보내, 한 IPv4 몫(하루 1/50)을 모두가 나눠 써 산 15곳쯤이면 그날 "받지 못했습니다" 였음 -
     * AI 창구 전체를 IPv6 한 /48 과 같은 하루 몫(1/2)으로 보고, 한 시간 상한은 두지 않음(하루 몫 안에서만).
     */
    static final String MCP = "mcp";
    /**
     * 산 페이지 🕒 칸(NowBlock.QUOTA_KEY) · 들머리(SafetyServlet heads) - 서버가 고른 산 자리만 묻는 열쇠(PC-361: 한 IPv4 몫(한 시간 · 하루 60번)이라 100대 명산을 차례로 열면
     * 60곳 뒤로 응급실 · 행정동을 못 물어 특보 · 산불 줄이 통째로 없었음). AI 창구처럼 하루 몫 1/2, 한 시간 상한 없음 - 산 수(133 · 들머리 ×12) 안에서 끝남.
     */
    static final java.util.Set<String> SERVER = java.util.Set.of(MCP, "page-now", "heads");
    private long day = Long.MIN_VALUE;
    private int dayCount;
    private boolean dayWarned;

    OutQuota(String tag, int perIpHour, int perDay) {
        this.tag = tag;
        this.perIpHour = perIpHour;
        this.perDay = perDay;
    }

    /** 설정(quota.&lt;이름&gt;.ip · .day)이 있으면 그 수, 없으면 기본. */
    static OutQuota of(String name, int perIpHour, int perDay) {
        return new OutQuota(name, num("quota." + name + ".ip", perIpHour), num("quota." + name + ".day", perDay));
    }

    private static int num(String key, int dflt) {
        try {
            String v = RouteflyConfig.get(key);
            return v == null ? dflt : Math.max(0, Integer.parseInt(v.trim()));
        } catch (RuntimeException e) {
            return dflt;
        }
    }

    /** /48 하나의 하루 몫. */
    int netDay() {
        return Math.max(perIpHour, perDay / NET_DAY_SHARE);
    }

    /** IPv4 주소 하나의 하루 몫. */
    int ip4Day() {
        return Math.max(perIpHour, perDay / IP4_DAY_SHARE);
    }

    /** 이 주소(ip)가 지금 바깥에 새로 물어도 되는가 - 되면 한 번 셈. now 는 ms(시험에서 시간을 정해 넣으려고). */
    synchronized boolean allow(String ip, long now) {
        long d = Math.floorDiv(now + 9 * 3_600_000L, 86_400_000L), h = now / 3_600_000L;
        if (d != day) {
            day = d;
            dayCount = 0;
            dayWarned = false;
        }
        if (dayCount >= perDay) {
            if (!dayWarned) org.apache.logging.log4j.LogManager.getLogger(OutQuota.class).warn("[QUOTA] {} 하루 상한 {} 번 - 오늘은 기억에 있는 답만", tag, perDay);
            dayWarned = true;
            return false;
        }
        boolean mcp = ip != null && SERVER.contains(ip);
        String g = RateLimiter.group(ip);
        // 점검 15차 B3(2026-11-29): 집 하나가 받는 /56 · /48 안에서 /64 를 바꿔 가며 부르면 /64 마다 따로 세어, 한 시간 안에 서버 전체 하루 상한을 다 쓰고
        // 자정까지 모든 사용자의 장소 · 맛집 · 날씨가 "지금 못 받음" 이었음. IPv6 는 /48(PartyServlet.missKey) 마다, IPv4 는 주소마다(16차 H1) 하루 몫도 셈.
        boolean v6 = g.endsWith(":/64");
        String nk = v6 ? PartyServlet.missKey(g) : g;
        int share = v6 || mcp ? netDay() : ip4Day(), hourCap = mcp ? share : perIpHour;
        // 하루 몫부터 봄(16차 H1): 막힌 /48 이 /64 를 바꿔 가며 주소 칸을 새로 만들면 다른 주소의 시간 몫 칸이 밀려났음
        long[] n = nets.get(nk);
        if (n != null && n[0] == d && n[1] >= share) {
            if (n.length > 2 && n[2] != d) {   // 주소 하루 몫에 막힘 - 하루 한 번 로그(PC-361: 서버 전체 상한만 남아 로그로 안 보였음). 주소는 적지 않음(서버 열쇠 이름만)
                n[2] = d;
                org.apache.logging.log4j.LogManager.getLogger(OutQuota.class).warn("[QUOTA] {} {} 하루 몫 {} 번 - 오늘은 기억에 있는 답만", tag, mcp ? ip : v6 ? "IPv6 한 곳" : "IPv4 한 주소", share);
            }
            return false;
        }
        long[] c = ips.computeIfAbsent(g, k -> new long[] {h, 0});
        if (c[0] != h) {
            c[0] = h;
            c[1] = 0;
        }
        if (c[1] >= hourCap) return false;
        n = nets.computeIfAbsent(nk, k -> new long[] {d, 0, Long.MIN_VALUE});
        if (n[0] != d) {
            n[0] = d;
            n[1] = 0;
        }
        n[1]++;
        c[1]++;
        dayCount++;
        return true;
    }
}
