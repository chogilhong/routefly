package com.gh.routefly.web;

import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.channels.SeekableByteChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.DirectoryStream;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.FileAttribute;
import java.nio.file.attribute.PosixFilePermissions;
import java.util.EnumSet;

/**
 * 산악회 방 · 사무실 파일(열쇠 · 좌표가 들어 있음) 쓰기 · 깨진 파일 남기기(2026-11-03 홍TV님 보안 점검).
 * 전에는 createFile 로 만든 뒤 Files.writeString 이 다시 열어(그 사이 바꿔치기한 바로 가기를 따라감) fsync 없이 옮겼음 -
 * 이제 한 번만 CREATE_NEW(있으면 실패 - 바로 가기도) · 600 으로 열어 쓰고 force 한 뒤 ATOMIC_MOVE(안 되면 REPLACE_EXISTING).
 * 깨진 파일(*.bad-시각)은 BAD_KEEP_MS 가 지나면 읽을 때 지움(좌표가 들어 있어 영영 남지 않게 - privacy · docs/lbs-internal.md).
 * 점검 16차 G9 · A5 · A7 · G12(2026-11-29): 서버가 남기는 파일 쓰기는 모두 이 도우미 하나로(통계 · 목소리 사용량 · 측정소 · 주말 · 한도 · 물때 · 공역 · 받은 코스 등) -
 * 전에는 writeString 이 파일을 먼저 비우고 써서 쓰는 중에 꺼지면 빈 파일이 남았고, 옮기기 전에 실패하면 .tmp 가 남았음.
 */
public final class PrivateFile {

    /** 깨진 파일을 남겨 두는 기간 - 7일(홍TV님이 살펴볼 만큼). */
    static final long BAD_KEEP_MS = 7L * 24 * 3600_000L;

    private PrivateFile() {
    }

    /** 옮기기 바로 전에 임시 파일에 할 일(받은 코스 폴더 묶음 맞추기 등). */
    interface BeforeMove {
        void run(Path tmp) throws IOException;
    }

    private static FileAttribute<?>[] owner(Path p, String perm) {
        return p.getFileSystem().supportedFileAttributeViews().contains("posix")
            ? new FileAttribute<?>[] {PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString(perm))}
            : new FileAttribute<?>[0];   // 윈도(PC 개발)
    }

    /** 새 파일(이미 있으면 실패)에 한 번 열어 쓰고 디스크까지. */
    private static void create(Path p, byte[] data) throws IOException {
        create(p, data, "rw-------");
    }

    private static void create(Path p, byte[] data, String perm) throws IOException {
        try (SeekableByteChannel ch = Files.newByteChannel(p, EnumSet.of(StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE), owner(p, perm))) {
            ByteBuffer b = ByteBuffer.wrap(data);
            while (b.hasRemaining()) ch.write(b);
            if (ch instanceof java.nio.channels.FileChannel fc) fc.force(true);
        }
    }

    /** file 을 통째로 바꿈 - 옆의 <이름>.tmp 에 쓰고 옮김(이 계정만 읽게 600). */
    public static void write(Path file, String text) throws IOException {
        write(file, text.getBytes(StandardCharsets.UTF_8), "rw-------", null);
    }

    /**
     * file 을 통째로 바꿈 - 옆의 <이름>.tmp 를 perm 권한으로 처음부터 만들어 한 번 쓰고 디스크까지, before 를 한 뒤 ATOMIC_MOVE(안 되면 REPLACE_EXISTING).
     * 중간에 실패하면 .tmp 를 지우고 예외를 그대로 넘김(원래 파일은 그대로).
     */
    /** 같은 파일로 옮기기를 차례로(점검 18차 PC-235: 윈도는 여러 쓰기가 같은 파일로 함께 ATOMIC_MOVE 하면 AccessDenied) - 64칸 나눠 잠금. */
    private static final Object[] LOCKS = new Object[64];
    static {
        for (int i = 0; i < LOCKS.length; i++) LOCKS[i] = new Object();
    }

    static void write(Path file, byte[] data, String perm, BeforeMove before) throws IOException {
        synchronized (LOCKS[Math.floorMod(file.toAbsolutePath().normalize().hashCode(), LOCKS.length)]) {
            writeNow(file, data, perm, before);
        }
    }

    private static void writeNow(Path file, byte[] data, String perm, BeforeMove before) throws IOException {
        Path dir = file.toAbsolutePath().getParent();
        if (dir != null) Files.createDirectories(dir);
        Files.deleteIfExists(file.resolveSibling(file.getFileName() + ".tmp"));   // 옛 이름(바로 가기면 그 바로 가기만 지움)
        // 쓰는 쪽마다 다른 임시 이름(점검 18차 S7 - 같은 파일을 두 요청이 함께 쓰면 서로의 .tmp 를 지워 한 번이 빠졌음)
        Path tmp = file.resolveSibling(file.getFileName() + "." + Thread.currentThread().getId() + "-" + Long.toHexString(System.nanoTime()) + ".tmp");
        boolean moved = false;
        try {
            create(tmp, data, perm);
            if (before != null) before.run(tmp);
            try {
                Files.move(tmp, file, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(tmp, file, StandardCopyOption.REPLACE_EXISTING);
            }
            moved = true;
        } finally {
            if (!moved) {
                try { Files.deleteIfExists(tmp); } catch (IOException e) { /* 그대로 */ }
            }
        }
    }

    /** 읽지 못한 file 을 <이름>.bad-<시각>(600)으로 남김. 돌려줌: 남긴 파일. */
    static Path backup(Path file, long now) throws IOException {
        Path b = file.resolveSibling(file.getFileName() + ".bad-" + now);
        create(b, Files.readAllBytes(file));
        return b;
    }

    /** file 옆의 <이름>.bad-<시각> 가운데 BAD_KEEP_MS 가 지난 것을 지움. 돌려줌: 지운 수. */
    static int dropOldBackups(Path file, long now) {
        Path dir = file.toAbsolutePath().getParent();
        String pre = file.getFileName() + ".bad-";
        int n = 0;
        if (dir == null || !Files.isDirectory(dir)) return 0;
        try (DirectoryStream<Path> ds = Files.newDirectoryStream(dir, pre + "*")) {
            for (Path p : ds) {
                String t = p.getFileName().toString().substring(pre.length());
                if (!t.matches("\\d{1,19}") || !Files.isRegularFile(p, LinkOption.NOFOLLOW_LINKS)) continue;
                if (now - Long.parseLong(t) > BAD_KEEP_MS && Files.deleteIfExists(p)) n++;
            }
        } catch (IOException | RuntimeException e) {
            return n;
        }
        return n;
    }
}
