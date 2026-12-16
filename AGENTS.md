# Void Browser

- Sprawdź PROJECT_STATUS.md i odpowiednią część ARCHITECTURE.md przed rozpoczęciem etapu. Zapisuj zweryfikowane wyniki i ograniczenia.
- Używaj wspieranego stabilnego Electron oraz przypiętego lockfile. Uruchom testy na spakowanej aplikacji przed wydaniem.
- Treść sieci działa poza sesją UI, bez Node.js i bez preloadu aplikacji. Zachowuj sandbox, context isolation, weryfikację HTTPS i web security.
- Każda komenda IPC wymaga sprawdzenia zaufanego okna, ramki i danych w procesie głównym. Motyw to dane z kontrolowanego schematu.
- Polecenia projektu to pnpm test, pnpm build, pnpm smoke i pnpm dist.
- Każde gotowe wydanie opublikuj na https://bened.pl/Void-Browser/ i wyślij jego kod źródłowy wraz z tagiem vMAJOR.MINOR.PATCH na https://github.com/Ma1e0x/Void-Browser. Po publikacji sprawdź wersję na stronie oraz tag na GitHubie.
- W wydaniach Android zachowuj pakiet app.voidbrowser.mobile i ten sam lokalny klucz podpisywania APK. Sprawdzaj dodatkowo manifest android-release.php oraz podpis gotowego APK.
- Do Git wysyłaj kod, zasoby i dokumentację. Konfigurację konkretnego serwera, klucz podpisywania, bazy kont i gotowe instalatory przechowuj poza historią repozytorium.
