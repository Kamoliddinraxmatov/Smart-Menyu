#!/bin/sh
# Planshet APK'sining "native" qismi xeshi. Shu fayllardan biri o'zgarsa, planshetlar APK'ni o'zi yangilaydi.
# Faqat veb (js/css/html) o'zgarsa xesh o'zgarmaydi: veb qism saytdan to'g'ridan-to'g'ri yangilanadi.
cd "$(dirname "$0")/.." && cat app/native/*.java app/package.json app/capacitor.config.json app/error.html tools/patch-android.py .github/workflows/android.yml | sha256sum | cut -c1-16
