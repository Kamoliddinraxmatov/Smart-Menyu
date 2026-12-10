package uz.smartmenyu.app;

import android.app.admin.DeviceAdminReceiver;

// Ixtiyoriy: planshet bir marta "device owner" qilib sozlansa (adb shell dpm set-device-owner
// uz.smartmenyu.app/.AdminReceiver), ilova Android 11 va eskisida ham hech narsa bosmasdan yangilanadi.
// Hech qanday boshqaruv siyosati ishlatilmaydi.
public class AdminReceiver extends DeviceAdminReceiver {
}
