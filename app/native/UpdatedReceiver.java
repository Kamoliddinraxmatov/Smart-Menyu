package uz.smartmenyu.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

// Ilova yangilangandan keyin: oshxona xizmatini qayta yoqadi va ilovani o'zi qayta ochadi.
// (Android 10+ da ilovani fonda ochish uchun "Boshqa ilovalar ustidan ko'rsatish" ruxsati yoki
// device owner kerak; bo'lmasa oshxona xizmati baribir ishlaydi, ilova keyingi buyurtmada o'zi ochiladi.)
public class UpdatedReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (!Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) return;
        if (ctx.getSharedPreferences(KitchenService.PREFS, Context.MODE_PRIVATE).getBoolean("active", false)) {
            try { KitchenService.start(ctx); } catch (Exception ignored) {}
        }
        try {
            Intent i = new Intent(ctx, MainActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            ctx.startActivity(i);
        } catch (Exception ignored) {}
    }
}
