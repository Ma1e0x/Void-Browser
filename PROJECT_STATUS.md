# Stan projektu

**Void Browser 0.4.1** · Windows x64 i Android 9+ · Electron 45.7.0 na Windows

## Artefakty

- [Publiczna strona pobierania](https://bened.pl/Void-Browser/)
- [Instalator NSIS 0.4.1](dist/0.4.1/VoidBrowser-Setup.exe)
- [Aplikacja 0.4.1 w katalogu win-unpacked](dist/0.4.1/win-unpacked/VoidBrowser.exe)
- [Podpisany APK 0.4.1](dist/0.4.1/VoidBrowser-Android.apk)
- [Instrukcja publikowania](website/DEPLOY.md)
- [Logo SVG](dist/branding/logo.svg), [logo PNG](dist/branding/logo.png) oraz [ikona ICO](dist/branding/icon.ico)
- [Instrukcja budowania i konfiguracja kanału aktualizacji](BUILD.md)

Instalator i aplikacja nie mają podpisu Authenticode. Kanał przyjmuje wyłącznie manifesty zweryfikowane przypiętym kluczem Ed25519. Aplikacja sprawdza pełny skrót instalatora przed uruchomieniem aktualizacji.

## Wersja 0.4.1

- Odświeżono stronę pobierania i panel konta, ekran startowy, menu i formularze na Androidzie oraz wspólny wygląd paneli i menu kontekstowego Windows.
- Układ strony sprawdzono w Chromium przy szerokościach 320, 390, 768 i 1440 px, łącznie z rejestracją i widocznością dwóch odnośników pobierania. Test PHP potwierdził dotychczasowe działanie logowania, przesyłania kart i pobierania.
- Przeszło 7 testów jednostkowych i 15 scenariuszy wersji spakowanej na Windows. Zweryfikowano APK 0.4.1 i zgodność jego certyfikatu z 0.4.0. Test interfejsu na urządzeniu Android pozostaje do wykonania. [Raport Windows](dist/0.4.1/smoke-packaged.json)

## Wersja 0.4.0

- Jedno Void Account łączy skrzynki kart Windows i Androida. Odbiorca otwiera wybraną kartę. Wspierane linki YouTube zachowują pełną sekundę odtwarzania materiału na żądanie.
- Podpis APK sprawdzono przy budowaniu. Do testu interfejsu i instalacji aktualizacji na telefonie potrzebne jest urządzenie lub emulator z Androidem.
- Android sprawdza wydanie na bened.pl i weryfikuje sumę pliku oraz certyfikat podpisujący. Użytkownik potwierdza instalację w Androidzie.
- Przeszło 7 testów jednostkowych i 15 scenariuszy spakowanego EXE. Test PHP sprawdził wymianę kart w obu kierunkach, sekundę YouTube, rozdzielenie kont, potwierdzanie odbioru oraz osobne manifesty i pobieranie EXE i APK. [Raport Windows](dist/0.4.0/smoke-packaged.json)
- Wersję 0.4.0 dla Windows i Androida oraz API przekazywania kart opublikowano na [bened.pl](https://bened.pl/Void-Browser/). Oba pobrane instalatory mają taki sam SHA-256 jak zweryfikowane artefakty lokalne. Strona wyświetla oba linki, a publiczne API wymaga zalogowania do skrzynki kart i obsługuje logowanie na obu platformach. Test przesyłania kart z zalogowanymi kontami wykonano lokalnie. [Tag v0.4.0](https://github.com/Ma1e0x/Void-Browser/tree/v0.4.0)

## Weryfikacja 0.3.0

- Strona, publiczny manifest i testowy fragment instalatora działają pod wskazanym adresem. Apache zwraca 403 przy bezpośrednim dostępie do prywatnego katalogu kont i pliku bazy.
- Konto testowe utworzono przez publiczny formularz. Te same dane zadziałały przez kod aplikacji desktopowej. Sprawdzono zaszyfrowany zapis tokenu przez Windows i jego unieważnienie po wylogowaniu. Konto testowe zostało usunięte.
- Piętnaście scenariuszy uruchomienia wersji 0.3.0 przeszło, w tym podstawowe przeglądanie, import, prywatne okno i 24 karty. [Raport](dist/0.3.0/smoke-packaged.json)
- Test aktualizatora z wersją 0.2.9 wykrył opublikowaną 0.3.0, pobrał z bened.pl cały instalator (122 649 217 bajtów) i potwierdził podpis manifestu oraz pełny SHA-256 pliku.
- Test lokalny PHP objął m.in. CSRF, odczyt podpisanego wydania i pobranie fragmentu EXE. Drugie wydanie z podwyższonym numerem oraz przejście rzeczywistej instalacji przez aktualizację oczekują na następny test z osobną instalacją Windows.

## Nowości w 0.2.0

- Kreator importu wykrywa typowe profile Chrome, Edge, Brave, Chromium, Thorium, Vivaldi, Opera, Opera GX i Firefox. Profil z innej lokalizacji można wskazać ręcznie. Importuje zakładki z folderami i odwiedziny, z podglądem liczby nowych i uaktualnionych pozycji. Hasła, ciasteczka i sesje logowania pozostają w źródłowej przeglądarce. Profil Void zachowuje do 4000 zakładek i 700 najnowszych wpisów historii.
- Szybka konfiguracja pod ikoną suwaków i skrótem Ctrl+Shift+U pokazuje na żywo akcent, poświatę, materiały Glass, rozmycie, krycie i nasycenie. Umożliwia także wybór obszarów efektu, skali, zaokrąglenia, kart pionowych i ograniczenia animacji.
- Panel historii wyszukuje według tytułów i adresów we wszystkich zachowanych wpisach.

## Wyniki użytkownika

Użytkownik zgłosił płynne odtwarzanie YouTube w 4K przy 60 FPS oraz następujące wyniki testu przeglądarek na swoim stanowisku. Nazwa benchmarku, jego wersja i konfiguracja stanowiska nie zostały podane.

| Przeglądarka | Wynik |
|---|---:|
| Void Browser | 34,4 |
| Thorium | 29,5 |
| Firefox | 26,1 |
| Opera GX | 23,5 |

## Weryfikacja 0.2.0

- Pięć testów jednostkowych sprawdza m.in. oba formaty historii SQLite, zakładki i foldery Firefox i Opera GX, wybór kategorii, walidację adresów oraz ponowienie importu bez duplikatów. Testy korzystają z przygotowanych profili testowych.
- Piętnaście testów spakowanego EXE przeszło na Windows 11 x64. Nowe scenariusze obejmowały podgląd, anulowanie i zapis wyglądu oraz wykrycie, podgląd, import i ponowne scalenie profilu testowego Thorium. Sprawdzono także działanie 24 otwieranych kolejno kart. [Raport](dist/0.2.0/smoke-packaged.json)
- Test instalacji 0.2.0 zakończył się przed uruchomieniem NSIS, ponieważ wykrył istniejącą instalację 0.1.0 i jej skróty. Wersję i podpis obu nowych plików EXE sprawdzono na gotowych artefaktach.

## Zaimplementowane

| Obszar | Zakres |
|---|---|
| Przeglądanie | Karty poziome i pionowe, grupy nazwane, przypinanie, przenoszenie, ponowne otwieranie, przywracanie sesji, historia, zakładki z folderami i wymiana HTML, pobieranie, wyszukiwanie tekstu, powiększenie, drukowanie oraz PDF z witryn. |
| Profile i bezpieczeństwo | Oddzielne profile Chromium, okna prywatne, ograniczenia schematów nawigacji, weryfikacja certyfikatów, tryb HTTPS, sandbox i context isolation, walidacja IPC, uprawnienia witryn, czyszczenie danych i lokalny zapis ustawień. |
| Void Home i Studio | Polski i angielski UI, zegar, data, skróty, ostatnie witryny, pogoda Open-Meteo, własny obraz, kolor lub poświata tła, osiem motywów, podgląd, zapis, duplikowanie i wymiana motywów JSON. |
| Void Widgets | Katalog 20 typów, równoczesny wybór, przeciąganie, zmiana szerokości, koloru, krycia i rozmycia, formularze i odczyty systemowe. Niektóre odczyty zależą od czujników i liczników Windows. |
| Void Glass | Glass, Frosted, Mica, Solid i Performance. Ustawienia warstwy CSS i obszarów zastosowania. Materiał systemowy dla zgodnego Windows 11. |
| Void Shield | Ghostery Adblocker z filtrami sieciowymi EasyList i EasyPrivacy, licznik żądań w oknie, wyjątki dla witryn i ręczna aktualizacja list. Rozpakowane lokalne rozszerzenia Manifest V3 są dostępne w ograniczonym zakresie. |
| Void Night | Warstwa CSS, włączanie ręczne, synchronizacja systemowa i harmonogram, suwaki wyglądu oraz wyjątki domen. |
| Void Performance i Gaming Hub | Profile ECO, BALANCED, GAMING i CUSTOM, leniwe ładowanie przywróconych kart, opcjonalne usypianie kart z odzyskiwaniem adresu, ograniczenie pracy widżetów, odczyt CPU, RAM i GPU oraz sterowanie podstawowym odtwarzaniem. |

## Testy i ograniczenia wersji 0.1.0

- Trzy testy jednostkowe walidacji przeszły. [Raport spakowanej aplikacji](dist/smoke-packaged.json) zawiera testy Windows 11 x64, w tym 24 równocześnie załadowane karty testowe, usypianie karty, izolację okien prywatnych, historię, pobieranie pliku, PDF, Night i przełączanie Glass.
- Test NSIS potwierdził instalację, skróty na pulpicie i w menu Start, wpis odinstalowania oraz uruchomienie zainstalowanego EXE. Deinstalacja usunęła testowy plik wykonywalny, skróty i wpis rejestru. [Raport instalatora](dist/installer-test.json) · [Testy zainstalowanej kopii](dist/smoke-installed.json)
- Test online potwierdził czterodniową prognozę Open-Meteo i odtwarzanie publicznego wideo YouTube w 854 × 480. Odtwarzacz przesunął się do 3,25 s. Środowisko zgłosiło wsparcie dla AV1, VP9 i H.264. Nie zweryfikowano logowania, komentarzy, transmisji, zmiany jakości w odtwarzaczu, 1080p–4K, 60 FPS ani synchronizacji A/V. Stan dekodowania GPU z Electron nie potwierdza dekodowania sprzętowego konkretnej klatki w YouTube.
- Pomiar zasobów jest migawką dla stron testowych. Przy 29 kartach, z których 28 miało proces, suma zestawów roboczych procesów aplikacji wyniosła 3623 MiB. Ta suma może uwzględniać strony współdzielone więcej niż raz. CPU systemu wyniosło 38%, a najbardziej zajęty dostępny silnik GPU 25%. Porównanie ze standardową przeglądarką Chromium i pomiary odświeżania 60–240 Hz nie zostały wykonane.
- Test Glass sprawdza zmianę profilu. Wizualne rozmycie pulpitu Mica/Acrylic zależy od kompozytora Windows i wymaga sprawdzenia na fizycznym pulpicie. Windows 10 nie został przetestowany na osobnym urządzeniu.
- Void Night jest heurystyką CSS stosowaną po załadowaniu DOM. Strona może mignąć, a niektóre złożone serwisy mogą wymagać wyjątku. Indywidualne suwaki poszczególnych domen nie są zaimplementowane.
- Kasowanie z pamięci obejmuje wyłącznie karty z indywidualną zgodą użytkownika, z ochroną dla wykrytych multimediów, uprawnień rozmów, aktywnych pobrań i kart przypiętych. Sesja karty zachowuje ostatni adres. Automatyczne wykrywanie uruchomionych gier pominięto.
- Brak integracji Chrome Web Store, Widevine, samodzielnego otwierania lokalnych PDF oraz ustawiania jakości YouTube. Rozszerzenia mają ograniczenia API, a wbudowany Shield filtruje sieć bez kosmetycznego ukrywania elementów.
- Brak reputacyjnego rejestru stron phishingowych i złośliwych plików. Zabezpieczenia opisane w [architekturze](ARCHITECTURE.md) i testach nie stanowią audytu bezpieczeństwa produktu.
