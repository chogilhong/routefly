package com.gh.routefly.web;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

import org.junit.Test;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;

/**
 * 서버를 다시 켜도 그 날 본 사람을 겹쳐 세지 않음(2026-12-25 홍TV님 "겹쳐 세기 고쳐" - 그 날 네 번 다시 켜 사람 확인이 78 로 셈, PC-287).
 * 그 날 본 사람 집합 · 소금을 seen-today.json 에 두고, 같은 날이면 되살리고 다른 날이면 쓰지 않음.
 */
public class StatsRestartTest {

    private static Map<String, Set<String>> sets(String... seen) {
        Map<String, Set<String>> m = new LinkedHashMap<>();
        m.put("seen", new HashSet<>(java.util.List.of(seen)));
        m.put("js", new HashSet<>());
        return m;
    }

    @Test
    public void sameDayRestoresSaltAndPeople() {
        byte[] salt = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16};
        Map<String, Set<String>> before = sets("aa", "bb");
        before.get("js").add("aa");
        JsonObject saved = JsonParser.parseString(Stats.seenSnapshot("2026-12-25", salt, before).toString()).getAsJsonObject();

        byte[] salt2 = new byte[16];
        Map<String, Set<String>> after = sets("zz");
        assertTrue("같은 날 - 되살림", Stats.seenRestore(saved, "2026-12-25", salt2, after));
        assertArrayEquals("소금도 같아야 같은 IP 가 같은 해시", salt, salt2);
        assertEquals(Set.of("aa", "bb"), after.get("seen"));
        assertEquals(Set.of("aa"), after.get("js"));
    }

    @Test
    public void otherDayOrBrokenFileChangesNothing() {
        byte[] salt = new byte[16];
        JsonObject saved = Stats.seenSnapshot("2026-12-24", new byte[16], sets("aa"));
        Map<String, Set<String>> now = sets("zz");
        byte[] mine = {9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9};
        System.arraycopy(mine, 0, salt, 0, 16);
        assertFalse("어제 것은 안 씀(다음 날에는 버림)", Stats.seenRestore(saved, "2026-12-25", salt, now));
        assertFalse("꼴이 틀리면 안 씀", Stats.seenRestore(JsonParser.parseString("{\"date\":\"2026-12-25\",\"salt\":\"zz\"}").getAsJsonObject(), "2026-12-25", salt, now));
        assertArrayEquals(mine, salt);
        assertEquals(Set.of("zz"), now.get("seen"));
    }

    @Test
    public void wiredIntoLoadSaveAndPolicy() throws Exception {
        String src = Files.readString(Path.of("src/main/java/com/gh/routefly/web/Stats.java"));
        assertTrue("save 가 그 날 본 사람 파일도 씀", src.contains("seen = today.isEmpty() ? null : seenSnapshot(today, salt, SETS).toString();") && src.contains("PrivateFile.write(seenFile(), seen)"));
        assertTrue("load 가 되살림", src.contains("loadSeen();"));
        assertTrue("날이 바뀌면 집합을 모두 비움", src.contains("SETS.values().forEach(Set::clear);"));
        assertTrue("개인정보처리방침", Files.readString(Path.of("src/main/webapp/privacy.html")).contains("그 날의 섞은 값만 서버 파일에 두었다가 날이 바뀌면 지움"));
        assertTrue("privacy (en)", Files.readString(Path.of("src/main/webapp/privacy-en.html")).contains("only that day's mixed values are kept in a server file"));
    }
}
