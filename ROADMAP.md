# Roadmap produktu — Drone Mission Control // PL

Lista zapamiętanych funkcji i kierunków rozwoju wersji komercyjnej / terenowej.

## W realizacji / gotowe

- [x] **Ocena bezpieczeństwa lotu (`GO` / `CAUTION` / `NO-GO`)** — wiatr 3D (10 / 80 / 120 m AGL), temperatura BSP i pilota, opady/mgła/burze, indeks Kp, zakłócenia RC / GNSS jamming / spoofing (H3).
- [x] **Polskie strefy PAŻP (`DRA`) i klasy UE (`C0`–`C4`, `Legacy`)** — 2 957 oficjalnych stref z KML `dronemap.pansa.pl`, 9 presetów BSP (w tym DJI Neo 2) i parser własnych plików `.kml` / GeoJSON.
- [x] **Planer misji z check-listą (8 punktów)** — trasa na mapie, przeszkody VLOS, strefy pieszych/zgromadzeń, źródła EMI (OSM Overpass), profil terenu DEM vs 120 m AGL, budżet RTH, zapis lokalny i eksport JSON/PDF.
- [x] **Wersja PWA (Progressive Web App)** — instalacja na iOS, Android, macOS i Windows, praca w terenie offline (cache stref PAŻP, snapshotu GPSJam, obejrzanych kafelków mapy oraz ostatniej pobranej telemetrii pogodowej i Kp).

## Zaplanowane (priorytet B2B / komercjalizacja)

### 1. Kalkulator SORA / STS / PDRA (Kategoria Szczególna)
Moduł wspierający operatorów komercyjnych, inspekcyjnych, geodezyjnych i szkoły dronowe w przygotowaniu dokumentacji do **ULC**:

- **Uwzględnienie aktualnego stanu prawnego (2026+):** krajowe scenariusze **NSTS** wygasły **31 grudnia 2025 r.** — moduł opiera się na unijnych scenariuszach **STS-01** (VLOS, klasa **C5**) i **STS-02** (BVLOS, klasa **C6**), predefiniowanych ocenach ryzyka **PDRA** (np. PDRA-S01) oraz pełnej metodologii **SORA** *(z oznaczeniem czasowych zwolnień ULC dla służb do końca 2027 r.)*.
- **Kwalifikator operacji:** automatyczne wskazanie ścieżki (*Open A1/A2/A3* vs *STS-01/STS-02* vs *PDRA* vs *pełna SORA*) na podstawie masy, wymiaru charakterystycznego BSP, VLOS/BVLOS, wysokości i gęstości zaludnienia.
- **Silnik oceny ryzyka SORA:** wyliczanie **GRC** (*Ground Risk Class* + mitygacje), **ARC** (*Air Risk Class*), poziomu **SAIL (I–VI)** oraz listy wymaganych **OSO** (*Operational Safety Objectives*).
- **Strefy buforowe na mapie:** automatyczne wyznaczanie i rysowanie obwiedni *Flight Geography*, *Contingency Volume* oraz *Ground Risk Buffer* na bazie prędkości i wysokości BSP.
- **Eksport dokumentacji:** generowanie szkicu **ConOps** i raportu PDF jako załącznika do wniosku / oświadczenia do ULC.

### 2. Integracja live z PAŻP / PansaUTM i NOTAM
- Pobieranie na żywo aktywności stref czasowych (`TRA`, `TSA`, `MRT`) oraz komunikatów nawigacyjnych AUP/UUP / NOTAM zamiast statycznego zrzutu KML.

### 3. Dziennik lotów (Logbook) i import logów BSP
- Archiwizacja odbytych operacji, godzin pilota, cykli akumulatorów i import logów (np. DJI Fly / AirData) pod audyty ULC i klientów B2B.

### 4. Synchronizacja w chmurze i praca zespołowa
- Konta operatorów, współdzielenie misji i check-list w firmach/szkołach BSP, pełny podgląd historii warunków lotu.
