package kr.routefly.app;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;

import androidx.annotation.RequiresApi;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.IOException;
import java.io.OutputStream;

/**
 * 찍은 사진을 폰 갤러리(Pictures/routefly 앨범)에도 넣기(2026-11-01 홍TV님). hike.js 의 사진 · 메모가 앱 안이면 부름(설정 rf-gallery).
 * 앱 웹뷰의 카메라 사진은 앱 전용 폴더에 남아 갤러리에 안 보여, MediaStore 에 직접 넣습니다.
 * 안드로이드 10(API 29) 이상만 - RELATIVE_PATH 로 넣어 저장소 권한이 필요 없음. 그 아래는 reject(code old), 웹은 말없이 넘어감.
 * save({data: JPEG base64, name: "routefly-….jpg"}).
 */
@CapacitorPlugin(name = "RfGallery")
public class RfGalleryPlugin extends Plugin {

    private static final int MAX_B64 = 24_000_000;   // 원본 12MB 남짓까지(hike.js 가 넘으면 줄인 사진을 보냄)

    @PluginMethod
    public void save(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("android 10+ only", "old"); return; }
        String data = call.getString("data");
        String n = call.getString("name");
        if (data == null || data.isEmpty() || data.length() > MAX_B64) { call.reject("bad data", "fail"); return; }
        final String name = n != null && n.matches("[A-Za-z0-9_-]{1,80}\\.jpg") ? n : "routefly-" + System.currentTimeMillis() + ".jpg";
        final byte[] jpeg;
        try {
            jpeg = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("bad data", "fail");
            return;
        }
        final ContentResolver cr = getContext().getContentResolver();
        new Thread(() -> {   // 쓰기는 UI 밖에서
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) insert(cr, jpeg, name);
                call.resolve();
            } catch (IOException | RuntimeException e) {
                call.reject("save failed", "fail");
            }
        }).start();
    }

    private static final int MAX_MEDIA_B64 = 160_000_000;   // 영상 120MB 남짓까지

    /**
     * 🎬 영상용 그림 · 영상을 갤러리에(2026-11-22 홍TV님 "전부 카톡 연결이던데" - 공유 창 대신 저장).
     * saveMedia({data: base64, name: "routefly-….png|jpg|webm|mp4"}) - 그림은 Pictures/routefly, 영상은 Movies/routefly. 이름 끝으로 종류를 정함.
     */
    @PluginMethod
    public void saveMedia(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("android 10+ only", "old"); return; }
        String data = call.getString("data"), n = call.getString("name");
        if (data == null || data.isEmpty() || data.length() > MAX_MEDIA_B64) { call.reject("bad data", "fail"); return; }
        if (n == null || !n.matches("[A-Za-z0-9_.-]{1,100}\\.(png|jpg|webm|mp4)")) { call.reject("bad name", "fail"); return; }
        final String name = n, ext = n.substring(n.lastIndexOf('.') + 1);
        final boolean video = ext.equals("webm") || ext.equals("mp4");
        final String mime = video ? "video/" + ext : ext.equals("png") ? "image/png" : "image/jpeg";
        final byte[] bytes;
        try {
            bytes = Base64.decode(data, Base64.DEFAULT);
        } catch (IllegalArgumentException | OutOfMemoryError e) {   // 메모리가 모자라면 앱을 끄지 않고 실패로(웹이 공유 창으로) - 점검 18차 A2
            call.reject("bad data", "fail");
            return;
        }
        final ContentResolver cr = getContext().getContentResolver();
        new Thread(() -> {
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) insertMedia(cr, bytes, name, mime, video);
                call.resolve();
            } catch (IOException | RuntimeException | OutOfMemoryError e) {
                call.reject("save failed", "fail");
            }
        }).start();
    }

    /** 나눠 보내는 영상 한 조각 글 상한(4MB 남짓 원본) - 웹은 3MB 씩 보냄. */
    static final int PART_B64 = 6_000_000;
    /** 나눠 보내는 영상 전체 상한 - 1GB. */
    static final long PART_MAX_BYTES = 1L << 30;
    private Uri partUri;
    private OutputStream partOut;
    private long partBytes;

    /**
     * 큰 영상은 나눠서(점검 18차 A2 2026-12-23 - 8Mbps 3D 영상 1분이 60MB, base64 한 덩이로 받으면 글 160MB + 바이트로 메모리가 넘쳐 앱이 꺼졌음):
     * mediaBegin({name}) → mediaPart({data}) 여러 번 → mediaEnd({ok}). 다 쓸 때까지 IS_PENDING, ok 가 아니거나 실패하면 지움. 한 번에 하나.
     */
    @PluginMethod
    public void mediaBegin(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) { call.reject("android 10+ only", "old"); return; }
        String n = call.getString("name");
        if (n == null || !n.matches("[A-Za-z0-9_.-]{1,100}\\.(webm|mp4)")) { call.reject("bad name", "fail"); return; }
        synchronized (this) {
            partAbort();
            try {
                ContentResolver cr = getContext().getContentResolver();
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.DISPLAY_NAME, n);
                v.put(MediaStore.MediaColumns.MIME_TYPE, "video/" + n.substring(n.lastIndexOf('.') + 1));
                v.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/routefly");
                v.put(MediaStore.MediaColumns.IS_PENDING, 1);
                partUri = cr.insert(MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
                if (partUri == null) throw new IOException("insert failed");
                partOut = cr.openOutputStream(partUri);
                if (partOut == null) throw new IOException("open failed");
                partBytes = 0;
            } catch (IOException | RuntimeException e) {
                partAbort();
                call.reject("save failed", "fail");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void mediaPart(PluginCall call) {
        String data = call.getString("data");
        synchronized (this) {
            if (partOut == null || data == null || data.isEmpty() || data.length() > PART_B64) { partAbort(); call.reject("bad data", "fail"); return; }
            try {
                byte[] b = Base64.decode(data, Base64.DEFAULT);
                partBytes += b.length;
                if (partBytes > PART_MAX_BYTES) throw new IOException("too big");
                partOut.write(b);
            } catch (IOException | RuntimeException | OutOfMemoryError e) {
                partAbort();
                call.reject("save failed", "fail");
                return;
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void mediaEnd(PluginCall call) {
        boolean ok = Boolean.TRUE.equals(call.getBoolean("ok", false));
        synchronized (this) {
            if (partOut == null) { call.reject("no part", "fail"); return; }
            if (!ok) { partAbort(); call.resolve(); return; }
            try {
                partOut.close();
                partOut = null;
                ContentValues v = new ContentValues();
                v.put(MediaStore.MediaColumns.IS_PENDING, 0);
                getContext().getContentResolver().update(partUri, v, null, null);
                partUri = null;
            } catch (IOException | RuntimeException e) {
                partAbort();
                call.reject("save failed", "fail");
                return;
            }
        }
        call.resolve();
    }

    /** 쓰던 영상을 닫고 지움. */
    private void partAbort() {
        if (partOut != null) try { partOut.close(); } catch (IOException e) { /* 지움 */ }
        partOut = null;
        if (partUri != null) try { getContext().getContentResolver().delete(partUri, null, null); } catch (RuntimeException e) { /* 그대로 */ }
        partUri = null;
        partBytes = 0;
    }

    @Override
    protected void handleOnDestroy() {
        synchronized (this) { partAbort(); }
    }

    @RequiresApi(api = Build.VERSION_CODES.Q)
    private static void insertMedia(ContentResolver cr, byte[] bytes, String name, String mime, boolean video) throws IOException {
        ContentValues v = new ContentValues();
        v.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
        v.put(MediaStore.MediaColumns.MIME_TYPE, mime);
        v.put(MediaStore.MediaColumns.RELATIVE_PATH, (video ? Environment.DIRECTORY_MOVIES : Environment.DIRECTORY_PICTURES) + "/routefly");
        v.put(MediaStore.MediaColumns.IS_PENDING, 1);
        Uri u = cr.insert(video ? MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)
                                : MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
        if (u == null) throw new IOException("insert failed");
        try (OutputStream o = cr.openOutputStream(u)) {
            if (o == null) throw new IOException("open failed");
            o.write(bytes);
        } catch (IOException | RuntimeException e) {
            cr.delete(u, null, null);
            throw e;
        }
        v.clear();
        v.put(MediaStore.MediaColumns.IS_PENDING, 0);
        cr.update(u, v, null, null);
    }

    /** MediaStore 에 넣기 - 다 쓸 때까지 IS_PENDING 으로 숨기고, 실패하면 만든 줄을 지움. */
    @RequiresApi(api = Build.VERSION_CODES.Q)
    private static void insert(ContentResolver cr, byte[] jpeg, String name) throws IOException {
        ContentValues v = new ContentValues();
        v.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        v.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        v.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/routefly");
        v.put(MediaStore.Images.Media.IS_PENDING, 1);
        Uri u = cr.insert(MediaStore.Images.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), v);
        if (u == null) throw new IOException("insert failed");
        try (OutputStream o = cr.openOutputStream(u)) {
            if (o == null) throw new IOException("open failed");
            o.write(jpeg);
        } catch (IOException | RuntimeException e) {
            cr.delete(u, null, null);
            throw e;
        }
        v.clear();
        v.put(MediaStore.Images.Media.IS_PENDING, 0);
        cr.update(u, v, null, null);
    }
}
