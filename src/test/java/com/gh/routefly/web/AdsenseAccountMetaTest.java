package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

import org.junit.Test;

/** 애드센스 사이트 확인 meta(2026-12-02 PC - 운영 <head> 에 확인 코드가 없었음). 설정 adsense.client 가 있을 때만 산 · 코스 페이지 <head> 에. */
public class AdsenseAccountMetaTest {

    @Test
    public void 확인_meta() throws Exception {
        assertEquals("<meta name=\"google-adsense-account\" content=\"ca-pub-1234567890123456\">", Ads.accountMeta(" ca-pub-1234567890123456 "));
        assertEquals("비면 없음", "", Ads.accountMeta(null));
        assertEquals("꼴이 틀리면 없음(따옴표로 머리를 깨지 않게)", "", Ads.accountMeta("ca-pub-123\"><script>"));
        // 설정이 없으면 <head> 에 meta 가 없고, 있으면(PC 는 실제 설정을 읽음 - 2026-12-02) 그 meta 가 viewport 바로 뒤
        String ko = MountainServlet.head("t", "d", "https://x/m/", "..", null, null, true);
        String meta = Ads.accountMeta();
        if (meta.isEmpty()) {
            assertFalse(ko.contains("google-adsense-account"));
        } else {
            assertTrue(ko.contains("initial-scale=1.0\">" + meta + "<title>"));
            ko = ko.replace(meta, "");
        }
        assertTrue(ko.contains("initial-scale=1.0\"><title>"));
        // 한국어 · 영어 머리 둘 다 <title> 앞에 붙임(두 벌 - 코스 모음 /m/ 이 nginx 첫 화면)
        for (String f : new String[] { "MountainServlet", "MountainEn" }) {
            String src = new String(Files.readAllBytes(Paths.get("src/main/java/com/gh/routefly/web/" + f + ".java")), StandardCharsets.UTF_8);
            int h = src.indexOf("<head><meta charset=\\\"UTF-8\\\">\""), t = src.indexOf("\"<title>\"", h), m = src.indexOf("+ Ads.accountMeta()", h);
            assertTrue(f, h > 0 && m > h && m < t);
        }
    }
}
