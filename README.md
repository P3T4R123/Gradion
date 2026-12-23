# Gradion

Gradion je aplikacija za vođenje građevinskih projekata. U jednoj instalaciji možeš voditi projekte, troškove i prihode, radne sate i isplate, troškovnike, građevinsku knjigu, privremene situacije i račune. Podržava uvoz troškovnika iz Excela te izvoz u Excel i PDF.

Svaka tvrtka ili tim pokreće svoju kopiju i koristi vlastiti Supabase projekt za bazu, korisničke račune i priloge.

## 1. Preuzmi Gradion

Instaliraj [Node.js 22 ili 24](https://nodejs.org/) i [Git](https://git-scm.com/), pa u terminalu pokreni:

```sh
git clone https://github.com/P3T4R123/Gradion.git
cd Gradion
npm ci
```

Možeš i [preuzeti ZIP](https://github.com/P3T4R123/Gradion/archive/refs/heads/main.zip), raspakirati ga i iz te mape pokrenuti `npm ci`.

## 2. Pripremi bazu i administratorski račun

1. Napravi **novi** [Supabase projekt](https://supabase.com/dashboard). U **SQL Editoru** otvori novi upit, zalijepi cijeli sadržaj datoteke [db/install.sql](db/install.sql) i pokreni ga jednom. Skripta stvara tablice, pravila pristupa i privatno spremište priloga.
2. U postavkama **Authentication** isključi **Allow new users to sign up**. Gradion je namijenjen timu čije članove dodaje administrator. Isključi i anonimne prijave ako su omogućene. [Postavke Supabase Autha](https://supabase.com/docs/guides/auth/general-configuration)
3. U **Authentication → Users** odaberi **Add user → Create new user**, upiši vlastitu e-adresu i lozinku te potvrdi korisnički račun opcijom **Auto Confirm User**.
4. U **SQL Editoru** zalijepi [db/first-admin.sql](db/first-admin.sql), zamijeni `admin@example.com` svojom adresom i pokreni upit. Rezultat treba prikazati jedan red s ulogom `admin`.
5. U **Authentication → URL Configuration** postavi **Site URL** na `http://localhost:3000` za lokalni rad. Ako aplikaciju objaviš na internetu, postavi produkcijski HTTPS URL. [Postavke URL-ova](https://supabase.com/docs/guides/auth/redirect-urls)

## 3. Poveži aplikaciju s bazom

Kopiraj `.env.example` u `.env.local`.

```powershell
Copy-Item .env.example .env.local
```

Na macOS-u ili Linuxu koristi `cp .env.example .env.local`. U kopiju upiši vrijednosti iz Supabasea:

| Varijabla | Vrijednost |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL iz dijaloga **Connect**. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | **Publishable key** ili stariji **anon** ključ iz **Settings → API Keys**. |
| `SUPABASE_SERVICE_ROLE_KEY` | **Secret key** ili stariji **service_role** ključ. Koristi se na poslužitelju za dodavanje i administriranje korisnika. |

`SUPABASE_SERVICE_ROLE_KEY` spremi samo u lokalne ili poslužiteljske tajne. [Supabase API ključevi](https://supabase.com/docs/guides/getting-started/api-keys)

```sh
npm run dev
```

Otvori [localhost:3000](http://localhost:3000) i prijavi se računom koji si napravio u drugom koraku. Ako nakon prijave nemaš pristup **Postavkama**, ponovno provjeri rezultat upita za dodjelu administratorske uloge.

## Prvi projekt

1. U **Postavkama** upiši naziv, adresu i OIB tvrtke. Ondje dodaješ korisničke račune članovima tima i podešavaš pristup modulima.
2. U **Projektima** otvori novi projekt. U **Radnicima** dodaj osobe kojima vodiš sate i isplate. Evidencija radnika i korisnički račun za prijavu zasebni su zapisi.
3. Koristi **Brzi unos** za troškove i sate. Trošak možeš povezati s projektom ili evidentirati kao opći trošak.
4. U **Troškovnicima** preuzmi predložak za uvoz ili dodaj stavke ručno. Iz troškovnika izradi situaciju, evidentiraj izvedene količine te izvezi PDF ili izradi račun.
5. U **Izvozu** i **Knjigovodstvenom izvozu** preuzmi izvještaje. Za poveznice na priloge u izvozu prijavi se u istu instalaciju Gradiona.

## Produkcijsko pokretanje

Na poslužitelju s podržanim Node.js-om postavi iste varijable prije izgradnje, zatim pokreni `npm ci`, `npm run build` i `npm start`. Za pristup preko interneta koristi HTTPS. Ako koristiš Vercel, uvezi svoj repozitorij kao Next.js projekt i unesi varijable u postavke projekta prije deploymenta. Endpoint `/api/health` provjerava odgovara li web poslužitelj.

Google prijava prikazuje se kada postaviš `NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=true`. Prvo konfiguriraj Google providera u Supabaseu i dodaj `/auth/callback` svoje instalacije u dopuštene redirect URL-ove. OpenClaw i webhook za podsjetnike opcionalni su i konfiguriraju se kroz `.env.local`.

## Korištenje na mobitelu

- **Web aplikacija** radi u mobilnom pregledniku. S HTTPS adrese možeš je dodati na početni zaslon kao PWA.
- **Izvorna mobilna aplikacija** nalazi se u [mobile-native/](mobile-native/README.md). Upute objašnjavaju povezivanje s vlastitom instalacijom, pokretanje i izradu Android paketa.

## Provjera i održavanje

- `npm run test:unit` pokreće jedinične testove.
- `npx playwright install chromium` pa `npm run test:e2e` provjerava prijavu i preusmjeravanje sa zaštićenih stranica za neprijavljene korisnike.
- `npm run db:install-sql` generira instalacijski SQL iz sheme, migracija u `db/migrations` i završnih pravila za samostalnu instalaciju. Instalacijski SQL namijenjen je praznom projektu.
- Podaci u jednoj instalaciji pripadaju jednom timu. Uloge i dopuštenja ograničavaju rad unutar tima. Za drugu tvrtku napravi zaseban Supabase projekt i instalaciju Gradiona.

Projekt je objavljen pod [MIT licencom](LICENSE). Priloženi Noto Sans fontovi imaju [vlastitu licencu](public/fonts/NotoSans-LICENSE.txt).
