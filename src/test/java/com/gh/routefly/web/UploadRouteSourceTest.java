package com.gh.routefly.web;

import static org.junit.Assert.*;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import com.google.gson.JsonObject;

/**
 * 올린 코스의 길 출처(2026-12-04 홍TV님 - 선자령 한 바퀴를 한국등산·트레킹지원센터 코스 둘(kmf-9900000003-12 · -14)을 💾 받아 GPX 편집에서 이어 올림,
 * "이걸 코스 올리기에 보여 줘. 그럼 수동, 자동 모두 되잖아"): 올리기 창 "길 출처" 칸(연 코스에서 저절로 · 고쳐도 됨) → course-makers.json "from" → 코스 화면 "만든 이: routefly · 길: …".
 * 출처 읽기 · 합치기 · 화면 글은 course-kit.test.js(gpxSource · mergeSource · 올린 코스 길 출처).
 */
public class UploadRouteSourceTest {

    @Rule
    public TemporaryFolder tmp = new TemporaryFolder();

    @Test
    public void 길_출처를_남기고_코스_화면에_보임() throws Exception {
        File dir = tmp.newFolder("inbox");
        CourseMakers makers = new CourseMakers(tmp.getRoot().toPath().resolve("makers/course-makers.json"));
        List<double[]> pts = new ArrayList<>();
        for (int i = 0; i < 20; i++) pts.add(new double[] {37.686 + i * 0.002, 128.757, 840 + i * 15});
        String id = CourseUploadServlet.save(dir, "대관령 → 새봉 → 선자령 → 대관령", "hike", pts, "", "한국등산·트레킹지원센터", makers, 1_764_800_000_000L);
        assertNotNull(id);
        assertEquals("한국등산·트레킹지원센터", makers.get(id).get("from").getAsString());
        JsonObject s = CourseSource.of(id, makers.get(id));
        assertEquals("만든 이: routefly · 길: 한국등산·트레킹지원센터", CourseSource.line(s, false));
        assertEquals("Made by: routefly · Route data: 한국등산·트레킹지원센터", CourseSource.line(s, true));
        String gpx = Files.readString(new File(dir, "hike/" + id + ".gpx").toPath(), StandardCharsets.UTF_8);
        assertFalse("이름은 깨끗하게(출처는 GPX 에 안 넣음)", gpx.contains("트레킹지원센터"));

        String id2 = CourseUploadServlet.save(dir, "가 → 나", "hike", pts, "시험대장", "", makers, 1_764_800_001_000L);
        assertFalse("비우면 남기지 않음", makers.get(id2).has("from"));
        assertEquals("만든 이: 시험대장 (routefly 점검)", CourseSource.line(CourseSource.of(id2, makers.get(id2)), false));
        Path f = tmp.getRoot().toPath().resolve("makers/course-makers.json");
        assertEquals("다시 읽어도", "한국등산·트레킹지원센터", new CourseMakers(f).get(id).get("from").getAsString());
    }

    @Test
    public void 올리기_창_칸과_보내기() throws Exception {
        String js = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/studio.js")), StandardCharsets.UTF_8);
        assertTrue("올리기 창 칸", js.contains("[\"from\", \"길 출처("));
        assertTrue("칸 한도 = 서버 FROM_MAX", js.contains("f[0] === \"from\" ? " + CourseUploadServlet.FROM_MAX + " :"));
        assertTrue("연 코스에서 미리", js.contains("if (k === \"from\") x = c.src || \"\";"));
        assertTrue("서버로 보냄", js.contains("from: r.from || \"\""));
        assertTrue("파일 열기는 💾 GPX 머리에서", js.contains("var gs = RF.gpxSource(r.txt);"));
        assertTrue("잇기는 합침", js.contains("c.src = RF.mergeSource(c.src, tracks[oi].src);"));
        assertTrue("GPX 편집 💾 도 길 출처 머리를 남김(이어 저장한 파일을 다시 열 때)", js.contains("{ wpt: true, credit: credit }")
                && js.contains("RF.courseGpxCredit(\"\", { kind: \"maker\", text: \"routefly\", from: c.src }, false)"));
        assertTrue("되돌리기 · 작업 저장에도", js.contains("meta: x.meta, src: x.src }") && js.contains("meta: x.meta || null, src: x.src || \"\" }"));
        String trip = new String(Files.readAllBytes(Paths.get("src/main/webapp/js/trip.js")), StandardCharsets.UTF_8);
        assertTrue("기록 보기 → GPX 편집도 출처를 넘김", trip.contains("src: RF.gpxSource(text)"));
    }
}
