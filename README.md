# Void Browser

**Beyond the ordinary.**

Void Browser 0.4.0 to przeglądarka dla Windows x64 i Androida 9+. Na komputerze ma konfigurowalną stronę nowej karty i oddzielne profile. Wspólne Void Account pozwala przesyłać karty między platformami.

**Projekt powstał z pomocą AI.** Naku wyznacza kierunek projektu i testuje wydania. OpenAI Codex (ChatGPT) wygenerował znaczną część kodu, interfejsu i dokumentacji.

## Instalacja

1. Pobierz instalator ze [strony Void Browser](https://bened.pl/Void-Browser/) lub uruchom VoidBrowser-Setup.exe z katalogu dist/0.4.0.
2. Wybierz katalog docelowy w kreatorze instalacji. Domyślny zakres to bieżący użytkownik.
3. Uruchom Void Browser ze skrótu na pulpicie albo z menu Start. Odinstalowanie jest dostępne w ustawieniach aplikacji Windows.

Wydanie jest niepodpisane. Windows może wyświetlić ostrzeżenie o nieznanym wydawcy. Nie wyłączaj zabezpieczeń systemowych w celu uruchomienia pliku.

Plik dist/0.4.0/win-unpacked/VoidBrowser.exe uruchamia aplikację bez kreatora. Zachowaj wszystkie pliki katalogu win-unpacked razem.

Na telefonie pobierz APK ze strony projektu. [Instrukcja dla Androida](android/README.md)

## Pierwsze uruchomienie

Na stronie startowej Void Widgets otwiera katalog widżetów, a Void Studio edytor motywów z podglądem. Wybierz miasto, aby włączyć dane pogodowe. Aby zezwolić na usypianie karty, wybierz odpowiednią opcję w jej menu kontekstowym.

Ikona suwaków obok profilu lub Ctrl+Shift+U otwiera szybką konfigurację. Wybierz akcent, materiał i intensywność rozmycia, sprawdź podgląd, a potem wybierz **Zapisz wygląd**. Zamknięcie panelu odrzuca niezapisane zmiany.

W **Ustawienia → Import danych** wybierz wykryty profil albo wskaż folder profilu z wersji przenośnej. Wybierz zakładki i/lub historię, sprawdź podgląd i potwierdź import. Operacja jest lokalna. Import HTML pozostaje dostępny z tego samego panelu.

W **Ustawienia → Void Account** zalogujesz się tym samym kontem co na stronie projektu. Zainstalowana kopia automatycznie sprawdza aktualizacje. Po pobraniu zweryfikowanego instalatora uruchamia go przy następnym starcie.

Ikona telefonu na pasku Windows otwiera **Karty między urządzeniami**. Wyślij aktywną kartę, a na telefonie wybierz **Odebrane**. Dla zwykłego filmu YouTube do karty dołączana jest pełna sekunda odtwarzania.

Profile zachowują własne ustawienia, zakładki, historię, sesje i dane witryn. Okno prywatne korzysta z osobnej sesji w pamięci. Pliki zapisane podczas prywatnego pobierania pozostają w wybranym katalogu. Dane profilu zapisują się w %APPDATA%/Void Browser i podlegają uprawnieniom konta Windows. Metadane przeglądania nie są szyfrowane.

[Instrukcja budowania](BUILD.md) · [Publikowanie strony i wydań](website/DEPLOY.md) · [Stan funkcji i wyniki testów](PROJECT_STATUS.md)
