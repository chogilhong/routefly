package com.gh.routefly.web;

import java.io.ByteArrayOutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Enumeration;
import java.util.function.Function;

import com.google.gson.JsonElement;
import com.google.gson.JsonParser;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.ServletContext;
import jakarta.servlet.ServletOutputStream;
import jakarta.servlet.WriteListener;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpServletResponseWrapper;

/**
 * 🤖 AI 창구가 우리 /api 를 서버 안에서 부름(2026-12-15 홍TV님 "최대로 많이 넣어 줘") - 화면이 쓰는 같은 서블릿 · 같은 담아 두기(기상청 등 바깥 호출 수가 늘지 않음).
 * RequestDispatcher.include 로 GET 처럼 부르고 답 글을 모아 JSON 으로 읽음. 필터(요청 제한 · gzip)는 안 거침 - /api/mcp 자체가 이미 거침.
 */
final class McpApi {

    private McpApi() {
    }

    /** path(예: /api/wx?lat=..&lon=..) → 받은 JSON(못 받으면 null). */
    static Function<String, JsonElement> of(ServletContext ctx, HttpServletRequest req, HttpServletResponse resp) {
        return path -> {
            try {
                RequestDispatcher d = ctx.getRequestDispatcher(path);
                if (d == null) return null;
                Capture c = new Capture(resp);
                int q = path.indexOf('?');
                d.include(new AsGet(req, q < 0 ? "" : path.substring(q + 1)), c);
                if (c.status >= 400) return null;
                String s = c.text();
                return s.isBlank() ? null : JsonParser.parseString(s);
            } catch (Exception e) {
                return null;
            }
        };
    }

    /**
     * 순수 함수 - 쿼리 글 → 매개변수(같은 이름은 차례대로). include 는 원래 요청(/api/mcp?…)의 매개변수까지 합치므로,
     * 안쪽 /api 에는 우리가 만든 주소의 값만 보이게 함(점검 18차 S3 - ?q= 를 붙여 무거운 검색 한도를 피하거나 답 모양이 바뀌었음).
     */
    static java.util.Map<String, String[]> params(String query) {
        java.util.Map<String, java.util.List<String>> m = new java.util.LinkedHashMap<>();
        for (String kv : (query == null ? "" : query).split("&")) {
            if (kv.isEmpty()) continue;
            int e = kv.indexOf('=');
            String k = java.net.URLDecoder.decode(e < 0 ? kv : kv.substring(0, e), StandardCharsets.UTF_8);
            String v = e < 0 ? "" : java.net.URLDecoder.decode(kv.substring(e + 1), StandardCharsets.UTF_8);
            m.computeIfAbsent(k, x -> new java.util.ArrayList<>()).add(v);
        }
        java.util.Map<String, String[]> out = new java.util.LinkedHashMap<>();
        m.forEach((k, v) -> out.put(k, v.toArray(new String[0])));
        return Collections.unmodifiableMap(out);
    }

    /** POST 로 온 MCP 요청을 GET 으로(서블릿이 doGet 만 있음) - 캐시 확인 머리(If-None-Match 등)는 없앰(늘 본문을 받게) · 매개변수는 부른 주소의 것만. */
    private static final class AsGet extends HttpServletRequestWrapper {
        private final String query;
        private final java.util.Map<String, String[]> params;

        AsGet(HttpServletRequest r, String query) {
            super(r);
            this.query = query;
            this.params = params(query);
        }

        @Override
        public String getQueryString() {
            return query.isEmpty() ? null : query;
        }

        @Override
        public String getParameter(String name) {
            String[] v = params.get(name);
            return v == null || v.length == 0 ? null : v[0];
        }

        @Override
        public java.util.Map<String, String[]> getParameterMap() {
            return params;
        }

        @Override
        public Enumeration<String> getParameterNames() {
            return Collections.enumeration(params.keySet());
        }

        @Override
        public String[] getParameterValues(String name) {
            String[] v = params.get(name);
            return v == null ? null : v.clone();
        }

        @Override
        public String getMethod() {
            return "GET";
        }

        @Override
        public String getHeader(String name) {
            if ("CF-Connecting-IP".equalsIgnoreCase(name)) return OutQuota.MCP;   // 바깥 자료 몫은 AI 창구 전체로 셈(점검 18차 S4 - SecurityFilter.clientIp 가 nginx 뒤에서 이 머리를 먼저 봄)
            return name != null && name.toLowerCase(java.util.Locale.ROOT).startsWith("if-") ? null : super.getHeader(name);
        }

        @Override
        public Enumeration<String> getHeaders(String name) {
            return name != null && name.toLowerCase(java.util.Locale.ROOT).startsWith("if-") ? Collections.emptyEnumeration() : super.getHeaders(name);
        }

        @Override
        public long getDateHeader(String name) {
            return name != null && name.toLowerCase(java.util.Locale.ROOT).startsWith("if-") ? -1 : super.getDateHeader(name);
        }
    }

    /** 답 글을 모으는 응답(상태 · 오류도 기억, 진짜 응답에는 아무것도 쓰지 않음). */
    private static final class Capture extends HttpServletResponseWrapper {
        final StringWriter sw = new StringWriter();
        final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        PrintWriter pw;
        int status = 200;

        Capture(HttpServletResponse r) {
            super(r);
        }

        String text() {
            if (pw != null) pw.flush();
            return sw.toString() + bytes.toString(StandardCharsets.UTF_8);
        }

        @Override
        public PrintWriter getWriter() {
            if (pw == null) pw = new PrintWriter(sw);
            return pw;
        }

        @Override
        public ServletOutputStream getOutputStream() {
            return new ServletOutputStream() {
                @Override
                public void write(int b) {
                    bytes.write(b);
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setWriteListener(WriteListener l) {
                    // 늘 바로 씀
                }
            };
        }

        @Override
        public void setStatus(int sc) {
            status = sc;
        }

        @Override
        public void sendError(int sc) {
            status = sc;
        }

        @Override
        public void sendError(int sc, String msg) {
            status = sc;
        }

        @Override
        public void sendRedirect(String location) {
            status = 302;
        }

        @Override
        public void setHeader(String n, String v) {
            // 진짜 응답(/api/mcp)에 남의 머리를 남기지 않음
        }

        @Override
        public void addHeader(String n, String v) {
            // 위와 같음
        }

        @Override
        public void setContentType(String t) {
            // 위와 같음
        }

        @Override
        public void setCharacterEncoding(String c) {
            // 위와 같음
        }

        @Override
        public void setContentLength(int len) {
            // 위와 같음
        }

        @Override
        public void setContentLengthLong(long len) {
            // 위와 같음
        }

        @Override
        public void flushBuffer() {
            // 모으기만
        }

        @Override
        public boolean isCommitted() {
            return false;
        }

        @Override
        public void resetBuffer() {
            sw.getBuffer().setLength(0);
            bytes.reset();
        }

        @Override
        public void reset() {
            resetBuffer();
            status = 200;
        }
    }
}
