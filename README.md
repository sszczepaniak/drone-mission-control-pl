# Drone Mission Control // PL

Aplikacja webowa do oceny warunków przedlotowych BSP (dronów), weryfikacji uprawnień i stref geograficznych PAŻP oraz planowania misji na terenie Polski — utrzymana w minimalistycznym, monochromatycznym stylu terminalowym (tryb ciemny: czarny / jasny: czarno na białym).

**Wersja publiczna (GitHub Pages):** https://sszczepaniak.github.io/drone-mission-control-pl/

## Funkcje

- **Ocena 8 czynników bezpieczeństwa lotu (GO / CAUTION / NO-GO)**:
  - siła, porywy i kierunek wiatru na wysokościach 10 m / 80 m / 120 m AGL (z uwzględnieniem limitu producenta BSP),
  - temperatura i odczuwalna (limity baterii/BSP oraz komfort pilota),
  - indeks geomagnetyczny **Kp** oraz prognoza 24h (NOAA SWPC),
  - opady, wilgotność, mgła i widzialność (klasa odporności IP),
  - burze i konwekcja (CAPE, kody WMO),
  - ryzyko zakłóceń łącza RC oraz **GNSS jamming / spoofing** (heksagony H3 res 4 z GPSJam.org),
  - zgodność z klasą UE i uprawnieniami pilota.
- **Klasy UE i strefy geograficzne PAŻP (DRA)**:
  - profile BSP: `C0`, `C1`, `C2`, `C3`, `C4`, `LEGACY <250g`, `LEGACY <25kg` (pełna edycja parametrów z instrukcji producenta),
  - wszystkie 8 typów stref: `DRA-P`, `DRA-R`, `DRA-RH`, `DRA-RM`, `DRA-RL` (w tym `CTR`), `DRA-T`, `DRA-U`, `DRA-I` z rozróżnieniem zasad `<900 g` vs `≥900 g..25 kg`,
  - wbudowany oficjalny zrzut **2 957 stref PAŻP** z pliku KML (`dronemap.pansa.pl`, 2026-12-29) oraz możliwość importu własnego pliku `.kml` / GeoJSON.
- **Planer misji i check-lista (8 punktów)**:
  - trasa lotu (start, lądowanie, punkty WP), przeszkody VLOS, strefy obecności osób postronnych, źródła EMI (BTS / linie WN z Overpass API lub ręczne) i obserwator,
  - kontrola budżetu zasięgu i energii na powrót (RTH) z uwzględnieniem wiatru,
  - profil wysokości terenu **DEM** i kontrola limitu **120 m AGL** od najbliższego punktu na ziemi.

## Instalacja jako aplikacja PWA (offline w terenie)

Aplikacja działa jako instalowalna **Progressive Web App (PWA)** — można ją dodać do ekranu głównego lub zainstalować na komputerze (Android, iOS/Safari, Chrome, Edge):

- **Chrome / Edge / Android:** kliknij przycisk **`PWA`** w nagłówku (lub ikonę instalacji na pasku adresu).
- **iOS / Safari:** **Udostępnij → Dodaj do ekranu początkowego**.
- **Tryb offline:** Service Worker (`public/sw.js`) zapisuje powłokę aplikacji, oficjalne strefy PAŻP (`2 957` stref), snapshot GPSJam, obejrzane kafelki mapy oraz ostatnią pobraną prognozę pogody i indeks Kp.

## Źródła danych

Aplikacja działa w pełni statycznie (GitHub Pages) — dane live pobierane są bezpośrednio z przeglądarki lub odświeżane automatycznie w GitHub Actions:

- **Pogoda i model terenu DEM:** [Open-Meteo](https://open-meteo.com/) (CORS live)
- **Aktywność słoneczna (indeks Kp):** [NOAA SWPC](https://www.swpc.noaa.gov/) (CORS live)
- **Zakłócenia GNSS (H3 res 4):** [GPSJam.org](https://gpsjam.org/) (codzienny snapshot `public/data/gpsjam-poland.json` generowany przez GitHub Actions o 06:00 UTC)
- **Strefy geograficzne Polski:** zrzut KML z `dronemap.pansa.pl` (`public/data/pansa-zones.json`, 2 957 stref)
- **Geokodowanie i źródła EMI:** OpenStreetMap Nominatim oraz Overpass API (CORS live)

> **Ważne zastrzeżenie:** Narzędzie ma charakter planistyczny i wspomagający. Przed każdym lotem bezwzględnie zweryfikuj aktywność stref czasowych (`TRA`/`TSA`/`MRT`), komunikaty nawigacyjne i wykonaj obowiązkowy check-in w oficjalnej aplikacji **DroneTower (PAŻP)**.

## Uruchomienie lokalne

```bash
npm install
node scripts/fetch-gpsjam.mjs   # opcjonalnie: odświeżenie lokalnego zrzutu GPSJam
npm run dev                     # http://localhost:3000
```

Testy jednostkowe silnika decyzyjnego i parsera KML PAŻP oraz build statyczny:

```bash
npm test
npx tsc --noEmit
NEXT_PUBLIC_BASE_PATH=/drone-mission-control-pl npm run build
```
