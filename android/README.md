# Void Browser na Androida

Wymagany jest Android 9 lub nowszy z aktualnym Android System WebView. Aplikacja używa systemowego WebView i własnego interfejsu. Logowanie Void Account korzysta z tego samego rejestru co Windows i bened.pl.

## Przesyłanie kart

1. Zaloguj się do tego samego Void Account na obu urządzeniach.
2. Na PC otwórz kartę i wybierz ikonę telefonu **Karty między urządzeniami**, a potem **Wyślij aktywną kartę na Androida**.
3. Na telefonie otwórz **Odebrane** i wybierz kartę. W drugą stronę użyj menu **Wyślij kartę na PC**.

W przypadku zwykłego filmu YouTube link zawiera bieżącą pełną sekundę odtwarzacza. Moment może być niedostępny przed załadowaniem odtwarzacza lub w transmisji na żywo. Skrzynka przechowuje linki przez siedem dni. Karty są odświeżane podczas pracy aplikacji na ekranie. Android i Windows korzystają z dwóch skrzynek przypisanych do konta.

## Aktualizacje

Aplikacja sprawdza aktualizacje przy uruchomieniu, najwyżej raz na sześć godzin, oraz na żądanie z menu. Pobiera wyłącznie wersję z kanału Android na bened.pl. Przed przekazaniem pliku systemowi sprawdza rozmiar, SHA-256, numer wersji oraz tożsamość certyfikatu podpisującego. Android wyświetla potwierdzenie instalacji. Przy pierwszej aktualizacji z tego źródła system może poprosić o zgodę na instalowanie aplikacji z Void Browser.

## Budowanie i publikacja

Potrzebne są JDK z Android Studio lub osobny JDK, Android SDK Platform 35 oraz Build Tools 36.0.0. Skrypt odczytuje ANDROID_HOME i JAVA_HOME. Można wskazać katalogi argumentami -Sdk i -Jdk.

~~~powershell
.scriptsBuild-Android.ps1
node scripts/make-release.mjs --android
~~~

Wynikiem jest VoidBrowser-Android.apk oraz pakiet VoidBrowser-Android-WERSJA.voidrelease. Plik .voidrelease trafia do tego samego katalogu releases na serwerze co paczki Windows. Klucz APK i dane do odtworzenia podpisu przechowuj offline. Domyślne lokalne pliki to .cache/android-signing/void-android.p12 i keystore-pass.txt. Przywracaj ten sam klucz przy każdej kompilacji aktualizacji.
