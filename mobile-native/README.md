# Gradion Mobile

Expo aplikacija za projekte, troškove, radne sate i pregled radnika. Koristi istu bazu i iste korisničke račune kao tvoja web instalacija.

1. Prvo pripremi bazu i pokreni web prema [glavnim uputama](../README.md).
2. U mapi `mobile-native` pokreni `npm ci` i kopiraj `.env.example` u `.env.local`.
3. U `EXPO_PUBLIC_SUPABASE_URL` i `EXPO_PUBLIC_SUPABASE_ANON_KEY` unesi isti URL i javni ključ kao za web. U `EXPO_PUBLIC_WEB_APP_URL` upiši adresu web aplikacije dostupnu s uređaja. Za fizički uređaj koristi mrežnu ili HTTPS adresu vlastitog poslužitelja.
4. Pokreni `npm run preview` za pregled u pregledniku ili `npm run android` za razvoj na Android emulatoru uz instaliran Android Studio i odgovarajući JDK.

## Android APK

S instaliranim Android SDK-om i JDK-om pokreni `npx expo prebuild --platform android`. U generiranom direktoriju `android` pokreni `./gradlew assembleRelease` na macOS-u ili Linuxu, odnosno `.gradlew.bat assembleRelease` na Windowsu. Rezultat potraži u `android/app/build/outputs/apk/release/`. Za distribuciju postavi vlastiti Android identifikator paketa i vlastiti potpis. Konfiguriraj `.env.local` prije izgradnje jer se javne vrijednosti ugrađuju u paket.
