# Architektura Void Browser

## Granice zaufania

Proces główny tworzy powłokę Void UI oraz WebContentsView dla każdej załadowanej karty. Powłoka działa w specjalnej sesji pamięciowej pod adresem void-ui://browser. Protokół powłoki czyta jedynie jawnie wyliczone zasoby aplikacji. Polityka CSP blokuje połączenia sieciowe i zdalne skrypty powłoki.

Karty używają sandboxu i context isolation. Procesy treści nie otrzymują integracji z Node.js ani preloadu powłoki. IPC sprawdza właściciela, główną ramkę i adres źródłowy, a następnie używa zamkniętego zestawu komend. Treść kart zachowuje mechanizmy TLS i same-origin Chromium. Główna nawigacja ogranicza dozwolone schematy do HTTPS i HTTP.

Karty żądają wybranych uprawnień dla aktywnej witryny HTTPS. Powłoka umożliwia kontrolowanie decyzji dla danego pochodzenia. Ustawienia i metadane zapisują się atomowo w profilu, a Chromium przechowuje dane witryn w osobnej partycji trwałej. Okno prywatne ma losową partycję pamięciową.

## Moduły

- src/main.ts zarządza oknami, sesjami, kartami, pobieraniem, uprawnieniami i IPC.
- src/model.ts opisuje schemat danych, walidację, wyszukiwarki i motywy.
- src/services.ts obsługuje integracje pogodowe, blokowanie żądań, odczyt zasobów i tryb nocny.
- src/extensions.ts sprawdza lokalne manifesty rozszerzeń. Załadowanie wymaga decyzji użytkownika. Profile prywatne pomijają rozszerzenia.
- src/updates.ts weryfikuje manifest Ed25519 oraz skrót SHA-256 pobranego instalatora. Kopia zainstalowana przez NSIS zapisuje opcjonalną aktualizację w katalogu profilu aplikacji i ponownie ją sprawdza przed uruchomieniem przy kolejnym starcie.
- src/account.ts komunikuje się przez HTTPS z bened.pl i przechowuje token sesji w szyfrowanym magazynie systemowym. Strona i aplikacja używają tego samego rejestru kont z osobnymi tokenami sesji. [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)
- website/Void-Browser rozdziela portal, API kont, bazę SQLite i odczyt podpisanych plików wydania. Usługa kont sprawdza konfigurację chronionego magazynu, zanim otworzy bazę. [PHP password_hash](https://www.php.net/manual/en/function.password-hash.php)
- Przekazywanie kart używa osobnych sesji Void Account dla Androida i Windows. Serwer wiąże kolejkę z kontem i platformą odbiorcy. Karta jest otwierana dopiero po wyborze odbiorcy. Okna prywatne Windows pomijają tę usługę.
- Android korzysta z systemowej WebView bez mostka JavaScript do aplikacji. Tokeny konta są szyfrowane kluczem Android Keystore. Android sprawdza tożsamość podpisu nowego APK, a instalację potwierdza w systemie. [Android WebView](https://developer.android.com/develop/ui/views/layout/webapps/managing-webview) · [Android PackageInstaller](https://developer.android.com/reference/android/content/pm/PackageInstaller.SessionParams)
- Menu, karty, konto, skrzynka i potwierdzenia aktualizacji na Androidzie korzystają ze wspólnego panelu z natywnymi kontrolkami, przewijaną zawartością i motywem Void. Portal renderuje nawigację, oba kanały pobierania i formularz konta w PHP. Arkusz CSS dostosowuje układ do szerokości ekranu.
- src/migration.ts wykrywa typowe katalogi profili Windows, a użytkownik może wskazać inny folder przez systemowy dialog. Renderer dostaje identyfikatory źródeł i nazwy profili. Wydzielony worker czyta znane pliki zakładek i historii. Otwiera SQLite w trybie odczytu na tymczasowej kopii bazy i jej WAL. Token podglądu jest przypisany do aktywnego okna i traci ważność po pięciu minutach. Zatwierdzenie scala dane atomowo w profilu Void. [Pliki profilu Firefox](https://support.mozilla.org/en-US/kb/profiles-where-firefox-stores-user-data) · [SQLite w Node.js](https://nodejs.org/api/sqlite.html)
- ui/setup.js obsługuje podgląd wyglądu i kreator migracji. Wygląd pozostaje tymczasowy do chwili zapisu, łącznie z systemowym materiałem okna.
- ui/ zawiera renderer, ikony, lokalizację, widżety i formularze.
- scripts/brand.mjs generuje PNG, ICO i bitmapę panelu instalatora. assets/logo.svg jest wektorem logo z przezroczystym tłem.

## Decyzje platformowe

- Electron 45.7.0 zapewnia Chromium 156.0.8078.129. Numer sprawdzamy w uruchomionej aplikacji. [Harmonogram](https://releases.electronjs.org/schedule)
- Chrome Web Store nie jest obsługiwany jako instalator rozszerzeń. uBlock Origin opiera się na Manifest V2, a uBlock Origin Lite na API Manifest V3, na których kompletnej obsłudze nie można polegać w Electron. Porównano uBlock Origin 1.77.4 i uBOL 2026.1214.1444 z dokumentacją API. [uBlock Origin](https://github.com/gorhill/uBlock/releases) · [uBlock Origin Lite](https://github.com/uBlockOrigin/uBOL-home/releases/tag/2026.1214.1444) · [API Electron](https://www.electronjs.org/docs/latest/api/extensions/)
- Void Shield filtruje żądania przez Ghostery Adblocker z EasyList i EasyPrivacy. Lista dostarczona z aplikacją pozwala działać od pierwszego uruchomienia. Aktualizacja używa adresów HTTPS dostawcy list.
- W Windows 11 22H2 lub nowszym Void Glass może wybrać systemowe Mica lub Acrylic. System ustala zachowanie materiału. Suwaki kontrolują efekt CSS wewnątrz aplikacji. [API Electron](https://www.electronjs.org/docs/latest/api/browser-window#winsetbackgroundmaterialmaterial-windows)
- Ukryte karty korzystają z ograniczania aktywności oferowanego przez Chromium. Zgoda na uśpienie jest przypisana do konkretnej karty. Uśpiona karta odzyskuje ostatni adres, a jej stan dokumentu jest tworzony ponownie przez witrynę.
- Widevine nie jest dołączony. Dekodowanie, dostępność kodeków i płynność zależą od sprzętu, sterownika oraz witryny.
- Interfejs i usługi wspólne używają API wieloplatformowych. NSIS, materiały DWM oraz część metryk są zależne od Windows.
