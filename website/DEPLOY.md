# Void Browser na bened.pl

## Publikacja nowej wersji

Wspólne wydanie z Androidem buduje i publikuje polecenie .\scripts\New-VoidRelease.ps1 -Version 0.4.1 -Android -Publish. Przy budowaniu Androida potrzebne są Android SDK i JDK opisane w [android/README.md](../android/README.md). Podpisana paczka VoidBrowser-Android-WERSJA.voidrelease ma osobny manifest android-release.php.

Najkrótsza ścieżka z katalogu projektu to poniższe polecenie. Wstaw numer nowej wersji. Skrypt buduje EXE, podpisuje paczkę i kopiuje jeden plik na udział ZimaOS.

~~~powershell
.\scripts\New-VoidRelease.ps1 -Version 0.3.1 -Publish
~~~

Bez przełącznika -Publish otrzymasz plik VoidBrowser-0.3.1.voidrelease w dist/0.3.1. Skopiuj go do Z:\Void-Browser\releases. Strona wybiera najwyższy numer kompletnego, podpisanego wydania. Publikuj kolejne wersje z rosnącymi numerami. Skrypt sprawdza zgodność zawartości przy ponownym publikowaniu tego samego numeru.

Po testach zapisz kod wydania w Git, wyślij commit i jego tag (np. v0.3.1) do [repozytorium Void Browser](https://github.com/Ma1e0x/Void-Browser). Sprawdź równocześnie [wersję na stronie](https://bened.pl/Void-Browser/), aby oba miejsca wskazywały to samo wydanie.

Aktualizacja strony, stylów lub systemu kont jest osobną operacją.

~~~powershell
.\scripts\publish-zimaos.ps1 -Site 'Z:\Void-Browser' -UpdateSite
~~~

Przeglądarka pobiera metadane po HTTPS i sprawdza podpis Ed25519, rozmiar i SHA-256 instalatora. Zainstalowana kopia sprawdza dostępność po starcie, następnie co sześć godzin. Po pobraniu instalacja następuje przy ponownym uruchomieniu. Wcześniejsze wersje bez skonfigurowanego kanału wymagają jednorazowej ręcznej instalacji wersji 0.3.0. Plik uruchamiany z katalogu win-unpacked może sprawdzić wydania i pobrać zweryfikowany instalator.

Zachowaj kopię prywatnego klucza wydawniczego z .cache/void-signing/release-key.pem w chronionym miejscu. Zmienna VOID_SIGNING_KEY_FILE pozwala przechowywać go poza katalogiem roboczym. Klucz publiczny jest w aplikacji i na stronie. Utrata klucza prywatnego wymaga opublikowania ręcznej aktualizacji z nowym kluczem publicznym.

## Void Account

Konta mają jeden rejestr SQLite. PHP trzyma skróty haseł, a sesje strony i aplikacji mają osobne losowe tokeny, zapisywane po stronie serwera jako skróty. Zainstalowana aplikacja korzysta z magazynu szyfrowania Windows, o ile jest dostępny. Kod usług konta jest rozdzielony od widoku strony. Schemat ma miejsce na adres e-mail i datę jego weryfikacji. Drugi etap logowania jest planowany na później.

W ZimaOS kod używa .void-data, do którego Apache blokuje dostęp regułą Require all denied. Przy otwieraniu bazy PHP sprawdza, czy plik próbny zwraca 403 na wewnętrznym adresie Apache. Można wskazać katalog poza katalogiem publicznym przez VOID_DATA_DIR. Taki katalog musi być trwały i zapisywalny przez proces PHP.

Na obecnym serwerze lokalny site-host.php ogranicza zaufanie do nagłówków Cloudflare do adresu wewnętrznego tunelu i hosta bened.pl. Po zmianie adresu tunelu dostosuj trusted_proxy albo ustaw VOID_TRUSTED_PROXY. Przy świeżej instalacji użyj wzorca site-host.example.php do przygotowania lokalnego pliku site-host.php. Wykonuj kopie bazy przez mechanizm kopii SQLite.

## Testy

Polecenie node scripts/test-website.mjs sprawdza stronę w lokalnym PHP z testowym katalogiem SQLite, logowanie wspólnym kontem, CSRF, wylogowanie i fragment instalatora. Wersję PHP i ścieżkę do paczki można podać jako argumenty polecenia.
