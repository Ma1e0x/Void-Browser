# Budowanie Void Browser

Wymagany jest Windows x64, Node.js co najmniej 22.12, pnpm 11.25.0 i dostęp TLS do npm oraz oficjalnych repozytoriów wydań Electron i electron-builder. Użyj bieżącego Node LTS.

~~~powershell
pnpm install --frozen-lockfile
pnpm electron:install
node scripts/brand.mjs
pnpm test
pnpm build
pnpm smoke
pnpm dist
~~~

Node 24 może używać zaufanych certyfikatów systemu po ustawieniu NODE_USE_SYSTEM_CA=1. Weryfikacja TLS powinna być włączona.

Esbuild kompiluje TypeScript. NSIS tworzy instalator użytkownika x64 z własną ikoną i panelem bocznym. Domyślna konfiguracja nie ma certyfikatu podpisywania.

Aby przetestować spakowaną aplikację, uruchom ją z argumentem --void-smoke oraz argumentem --void-smoke-output wskazującym pełną ścieżkę raportu. Test uruchamia lokalny serwer HTTP i używa osobnego katalogu profilu w folderze tymczasowym.

~~~powershell
node scripts/smoke-runner.mjs dist/0.4.0/win-unpacked/VoidBrowser.exe dist/0.4.0/smoke-packaged.json
~~~

Dodaj argument --void-live, aby sprawdzić publiczny materiał YouTube oraz prognozę Open-Meteo. Skrypt scripts/test-installer.ps1 testuje instalację i odinstalowanie w osobnym katalogu. Zatrzymuje się przed modyfikacją, gdy wykryje istniejącą instalację lub skróty.

## Aktualizacje

Kanały wydań korzystają ze strony bened.pl i podpisanych manifestów Ed25519. Przejdź do [instrukcji wydawania](website/DEPLOY.md), aby zbudować, podpisać i opublikować następną wersję.

[Budowanie Android APK](android/README.md)
