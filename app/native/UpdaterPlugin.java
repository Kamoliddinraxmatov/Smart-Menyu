package uz.smartmenyu.app;

import android.app.PendingIntent;
import android.app.admin.DevicePolicyManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Ilovani o'zi yangilash (js/update.js chaqiradi).
//
// Faqat "native" qism (Java kodi, ruxsatlar) o'zgarganda APK yangilanadi. Menyu, dizayn va
// boshqa veb kod saytdan to'g'ridan-to'g'ri ochiladi, ular uchun APK kerak emas.
//
// check:    GitHub'dagi oxirgi release'ning SmartMenyu.json faylini o'qib, native qism o'zgarganmi, tekshiradi.
// download: yangi APK'ni jimgina yuklab oladi va tekshiradi: fayl xeshi, paket nomi, versiya
//           va IMZO (sertifikat) aynan shu ilovaniki bilan bir xil bo'lishi shart. Aks holda o'chiriladi.
// install:  PackageInstaller orqali o'rnatadi.
//           - Android 12+ : odam hech narsa bosmaydi (ilova o'zini o'zi yangilaydi, UPDATE_PACKAGES_WITHOUT_USER_ACTION).
//           - Planshet "device owner" qilib sozlangan bo'lsa: har qanday Android'da jimgina.
//           - Boshqa holatda Android "Yangilash" oynasini ochadi (bitta tugma).
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
    static final String LATEST = "https://api.github.com/repos/Kamoliddinraxmatov/Smart-Menyu/releases/latest";
    static final String DL = "https://github.com/Kamoliddinraxmatov/Smart-Menyu/releases/download/%s/%s";

    private long current() {
        try {
            Context ctx = getContext();
            PackageInfo p = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    private String nativeHash() {
        Context ctx = getContext();
        int id = ctx.getResources().getIdentifier("sm_native", "string", ctx.getPackageName());
        return id == 0 ? "" : ctx.getString(id);
    }

    private static String get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(15000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("Accept", "application/vnd.github+json");
        if (c.getResponseCode() >= 400) throw new Exception("HTTP " + c.getResponseCode());
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        try (InputStream in = c.getInputStream()) {
            byte[] b = new byte[8192];
            int n;
            while ((n = in.read(b)) > 0) buf.write(b, 0, n);
        }
        return buf.toString("UTF-8");
    }

    private boolean deviceOwner() {
        try {
            DevicePolicyManager dpm = (DevicePolicyManager) getContext().getSystemService(Context.DEVICE_POLICY_SERVICE);
            return dpm != null && dpm.isDeviceOwnerApp(getContext().getPackageName());
        } catch (Exception e) {
            return false;
        }
    }

    // Planshet qanday yangilanadi: js/update.js sozlash oynasini ko'rsatish kerakmi, shunga qaraydi
    @PluginMethod
    public void info(PluginCall call) {
        Context ctx = getContext();
        JSObject r = new JSObject();
        r.put("current", current());
        r.put("native", nativeHash());
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("owner", deviceOwner());
        r.put("silent", deviceOwner() || Build.VERSION.SDK_INT >= 31);
        r.put("canInstall", Build.VERSION.SDK_INT < 26 || ctx.getPackageManager().canRequestPackageInstalls());
        // "Ishlatilmasa ilovani to'xtatish" (Android 11+): yoqilgan bo'lsa ruxsatlar bekor bo'lib, oshxona signali va yangilanish to'xtashi mumkin
        boolean hib = false;
        try { if (Build.VERSION.SDK_INT >= 30) hib = !ctx.getPackageManager().isAutoRevokeWhitelisted(); } catch (Exception ignored) {}
        r.put("pauseIfUnused", hib);
        r.put("canReopen", deviceOwner() || Build.VERSION.SDK_INT < 29 || (Build.VERSION.SDK_INT >= 23 && Settings.canDrawOverlays(ctx)));
        call.resolve(r);
    }

    @PluginMethod
    public void check(PluginCall call) {
        new Thread(() -> {
            try {
                String tag = new JSONObject(get(LATEST)).getString("tag_name");
                Matcher m = Pattern.compile("(\\d+)$").matcher(tag);
                long latest = m.find() ? Long.parseLong(m.group(1)) : 0;
                JSObject r = new JSObject();
                r.put("current", current());
                r.put("latest", latest);
                r.put("tag", tag);
                boolean update = false;
                if (latest > current() && current() > 1) {
                    try {
                        JSONObject j = new JSONObject(get(String.format(DL, tag, "SmartMenyu.json")));
                        String want = j.optString("native", "");
                        // Native qism o'zgarmagan bo'lsa APK yangilanmaydi (veb qism baribir saytdan yangi ochiladi)
                        update = want.isEmpty() || !want.equals(nativeHash());
                        r.put("sha256", j.optString("sha256", ""));
                    } catch (Exception e) {
                        update = true; // json yo'q (eski release) — oddiy versiya taqqoslash
                    }
                }
                r.put("update", update);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Tekshirib bo'lmadi: " + e.getMessage());
            }
        }).start();
    }

    private File apkFile() {
        File dir = new File(getContext().getCacheDir(), "update");
        dir.mkdirs();
        return new File(dir, "SmartMenyu.apk");
    }

    private static String hex(byte[] d) {
        StringBuilder s = new StringBuilder();
        for (byte b : d) s.append(String.format("%02x", b));
        return s.toString();
    }

    private static String sha256(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) {
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) md.update(b, 0, n);
        }
        return hex(md.digest());
    }

    @SuppressWarnings("deprecation")
    private static Signature[] sigs(PackageInfo p) {
        if (p == null) return null;
        if (Build.VERSION.SDK_INT >= 28 && p.signingInfo != null) {
            return p.signingInfo.hasMultipleSigners() ? p.signingInfo.getApkContentsSigners() : p.signingInfo.getSigningCertificateHistory();
        }
        return p.signatures;
    }

    private static String certs(Signature[] s) throws Exception {
        if (s == null || s.length == 0) return "";
        MessageDigest md = MessageDigest.getInstance("SHA-256");
        StringBuilder r = new StringBuilder();
        for (Signature x : s) r.append(hex(md.digest(x.toByteArray()))).append(',');
        return r.toString();
    }

    // Yuklangan APK aynan bizniki ekanini tekshiradi. Bo'lmasa xato beradi.
    @SuppressWarnings("deprecation")
    private void verify(File f, String wantSha) throws Exception {
        if (wantSha != null && !wantSha.isEmpty() && !wantSha.equalsIgnoreCase(sha256(f))) throw new Exception("fayl buzilgan (xesh mos emas)");
        PackageManager pm = getContext().getPackageManager();
        int flag = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo apk = pm.getPackageArchiveInfo(f.getAbsolutePath(), flag);
        if (apk == null) throw new Exception("APK o'qilmadi");
        if (!getContext().getPackageName().equals(apk.packageName)) throw new Exception("boshqa ilova");
        long v = Build.VERSION.SDK_INT >= 28 ? apk.getLongVersionCode() : apk.versionCode;
        if (v <= current()) throw new Exception("eski versiya");
        PackageInfo me = pm.getPackageInfo(getContext().getPackageName(), flag);
        String a = certs(sigs(apk)), b = certs(sigs(me));
        // Eski Android ba'zan arxiv imzosini bermaydi: unda Android'ning o'zi imzo bir xilligini tekshiradi
        // (boshqa kalit bilan imzolangan APK ustidan o'rnatilmaydi).
        if (!a.isEmpty() && !a.equals(b)) throw new Exception("imzo mos emas — o'rnatilmaydi");
    }

    @PluginMethod
    public void download(PluginCall call) {
        String tag = call.getString("tag", "");
        String want = call.getString("sha256", "");
        new Thread(() -> {
            File f = apkFile();
            try {
                File tmp = new File(f.getPath() + ".part");
                HttpURLConnection c = (HttpURLConnection) new URL(String.format(DL, tag, "SmartMenyu.apk")).openConnection();
                c.setConnectTimeout(20000);
                c.setReadTimeout(60000);
                c.setInstanceFollowRedirects(true);
                long total = c.getContentLength(), got = 0;
                int last = -1;
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(tmp)) {
                    byte[] b = new byte[65536];
                    int n;
                    while ((n = in.read(b)) > 0) {
                        out.write(b, 0, n);
                        got += n;
                        int pct = total > 0 ? (int) (got * 100 / total) : 0;
                        if (pct != last) {
                            last = pct;
                            JSObject p = new JSObject();
                            p.put("percent", pct);
                            notifyListeners("progress", p);
                        }
                    }
                }
                if (total > 0 && got < total) throw new Exception("fayl to'liq yuklanmadi");
                verify(tmp, want);
                f.delete();
                if (!tmp.renameTo(f)) throw new Exception("saqlab bo'lmadi");
                JSObject r = new JSObject();
                r.put("ready", true);
                call.resolve(r);
            } catch (Exception e) {
                f.delete();
                new File(f.getPath() + ".part").delete();
                call.reject("Yuklab bo'lmadi: " + e.getMessage());
            }
        }).start();
    }

    // Yuklangan APK'ni o'rnatish. Ilova shu zahoti yopiladi va yangi versiya o'zi qayta ochiladi (UpdatedReceiver).
    @PluginMethod
    public void install(PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= 26 && !deviceOwner() && !ctx.getPackageManager().canRequestPackageInstalls()) {
            JSObject r = new JSObject();
            r.put("needPermission", true);
            call.resolve(r);
            return;
        }
        File f = apkFile();
        if (!f.exists()) {
            call.reject("APK yuklanmagan");
            return;
        }
        new Thread(() -> {
            try {
                verify(f, "");
                PackageInstaller pi = ctx.getPackageManager().getPackageInstaller();
                PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                sp.setAppPackageName(ctx.getPackageName());
                sp.setSize(f.length());
                if (Build.VERSION.SDK_INT >= 31) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
                int id = pi.createSession(sp);
                try (PackageInstaller.Session s = pi.openSession(id)) {
                    try (InputStream in = new FileInputStream(f); OutputStream out = s.openWrite("SmartMenyu.apk", 0, f.length())) {
                        byte[] b = new byte[65536];
                        int n;
                        while ((n = in.read(b)) > 0) out.write(b, 0, n);
                        s.fsync(out);
                    }
                    Intent i = new Intent(ctx, InstallReceiver.class);
                    int fl = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                    PendingIntent p = PendingIntent.getBroadcast(ctx, id, i, fl);
                    JSObject r = new JSObject();
                    r.put("silent", deviceOwner() || Build.VERSION.SDK_INT >= 31);
                    call.resolve(r);
                    s.commit(p.getIntentSender());
                }
            } catch (Exception e) {
                call.reject("O'rnatib bo'lmadi: " + e.getMessage());
            }
        }).start();
    }

    // Bir martalik sozlash oynalari (odam o'zi yoqadi)
    @PluginMethod
    public void openSetting(PluginCall call) {
        Context ctx = getContext();
        String what = call.getString("what", "install");
        Intent i;
        if ("unused".equals(what) && Build.VERSION.SDK_INT >= 30) {
            i = new Intent(Intent.ACTION_AUTO_REVOKE_PERMISSIONS, Uri.parse("package:" + ctx.getPackageName()));
        } else if ("overlay".equals(what) && Build.VERSION.SDK_INT >= 23) {
            i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + ctx.getPackageName()));
        } else if (Build.VERSION.SDK_INT >= 26) {
            i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + ctx.getPackageName()));
        } else {
            i = new Intent(Settings.ACTION_SECURITY_SETTINGS);
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try { ctx.startActivity(i); } catch (Exception e) { call.reject(e.getMessage()); return; }
        call.resolve(new JSObject());
    }
}
