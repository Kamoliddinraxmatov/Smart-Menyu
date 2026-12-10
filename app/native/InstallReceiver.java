package uz.smartmenyu.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.util.Log;

// O'rnatish natijasi. Android jimgina o'rnatishga ruxsat bermasa (Android 11 va eskisi),
// o'zining "Yangilash" oynasini ochamiz — u yerda bitta tugma bosiladi.
public class InstallReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        int st = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try { ctx.startActivity(confirm); } catch (Exception e) { Log.w("SmartMenyu", "install confirm", e); }
            }
        } else if (st != PackageInstaller.STATUS_SUCCESS) {
            Log.w("SmartMenyu", "install failed: " + st + " " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            ctx.getSharedPreferences("updater", Context.MODE_PRIVATE).edit()
                .putString("error", st + ": " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)).apply();
        }
    }
}
