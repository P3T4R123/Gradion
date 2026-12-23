# Gradion Mobile

The Expo app lets you view projects, track expenses and work hours, and review worker records. It uses the same database and accounts as your Gradion web installation.

1. Complete the [web setup](../README.md#install-gradion).
2. In the `mobile-native` directory, run `npm ci` and copy `.env.example` to `.env.local`.
3. Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` to the same project URL and publishable key as the web app. Set `EXPO_PUBLIC_WEB_APP_URL` to the web app address. On a physical device, use an HTTPS address or an address reachable on your local network.
4. Run `npm run preview` to open the browser preview, or `npm run android` to build and run the app on an Android emulator with Android Studio and a supported JDK.

## Android APK

With the Android SDK and JDK installed, run `npx expo prebuild --platform android`. In the generated `android` directory, run `./gradlew assembleRelease` on macOS or Linux, or `.gradlew.bat assembleRelease` on Windows.

The APK is written to `android/app/build/outputs/apk/release/`. Configure `.env.local` before building because its public values are bundled into the app. For distribution, set your own Android package identifier and sign the APK with your release key.
