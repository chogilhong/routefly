package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.stream.Stream;

import org.junit.Test;

/**
 * 산 페이지 대표 사진을 war 밖으로(2026-12-11 홍TV님 "사진 war 밖으로" - war 117MB 가 서버 deploy 한도 100MB 를 넘음, 전달 PC-26).
 * war 에서 img/hero 를 빼고(target/routefly-hero.zip 으로 따로), 서버는 nginx 가 /var/www/routefly/hero 에서 내주며 hero-deploy 로 올림(docs/hero-photos.md).
 */
public class HeroOutsideWarTest {

    private static String read(String p) throws IOException {
        return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8);
    }

    @Test
    public void war_에서_사진을_빼고_서버_폴더에서_읽음() throws IOException {
        // 1) war 만들기: img\hero 를 빼고 따로 zip
        String war = read(".claude/build-war.ps1");
        assertTrue(war.contains("$heroStage = Join-Path $stage 'img\\hero'") && war.contains("Remove-Item $heroStage -Recurse -Force"));
        assertTrue(war.contains("target\\routefly-hero.zip"));
        // war 에 들어갈 화면 파일(사진 빼고)은 30MB 밑 - 사진이 늘어도 war 는 그대로
        long rest;
        try (Stream<Path> s = Files.walk(Paths.get("src/main/webapp"))) {
            rest = s.filter(Files::isRegularFile).filter(p -> !p.startsWith(Paths.get("src/main/webapp/img/hero")))
                    .mapToLong(p -> p.toFile().length()).sum();
        }
        assertTrue("사진 뺀 webapp " + rest + "B", rest < 30L * 1024 * 1024);
        // 2) 공유 그림: war 안에 없으면 서버 폴더(hero.dir, 비우면 /var/www/routefly/hero)에서 - 이름 규칙 밖은 읽지 않음
        assertEquals("/var/www/routefly/hero", OgServlet.heroDir(null));
        assertEquals("/srv/h", OgServlet.heroDir("/srv/h"));
        assertEquals(Paths.get("/var/www/routefly/hero", "dutasan-2.jpg"), OgServlet.heroFile("/var/www/routefly/hero", "img/hero/dutasan-2.jpg"));
        assertNull(OgServlet.heroFile("/h", "img/hero/800/dutasan.jpg"));
        assertNull(OgServlet.heroFile("/h", "img/hero/../x.jpg"));
        assertNull(OgServlet.heroFile("/h", "img/other/x.jpg"));
        // 3) 서비스워커는 대표 사진을 캐시에 쌓지 않음(같은 이름으로 바꾼 사진도 바로)
        assertTrue(read("src/main/webapp/sw.js").contains("if (url.indexOf(\"/img/hero/\") >= 0) return;"));
        // 4) 배포 전용 열쇠: hero-deploy · hero-rollback · hero-status, 이름 · JPEG 머리 검사, 바로 가기만 바꿈
        String dep = read("tools/deploy-key/routefly-deploy"), inst = read("tools/deploy-key/routefly-war-install");
        assertTrue(dep.contains("  hero-deploy)") && dep.contains("  hero-rollback)") && dep.contains("HMAX=629145600"));
        assertTrue(inst.contains("  hero-deploy)") && inst.contains("(800/)?[a-z0-9-]{1,40}\\.jpg") && inst.contains("b\"\\xff\\xd8\\xff\""));
        assertTrue(inst.contains("mv -T \"$tmp\" \"$HROOT/hero\""));
        // 5) 서버 설정 예시 · 문서
        assertTrue(read("src/main/resources/config.properties.example").contains("#hero.dir="));
        assertTrue(read("docs/hero-photos.md").contains("location /routefly/img/hero/"));
    }
}
