<?php
declare(strict_types=1);
require __DIR__ . '/account-store.php';
require __DIR__ . '/release-store.php';
void_security_headers();

function h(string $value): string {return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');}
function void_cookie(string $name, string $value, int $expires, bool $secure): void {
    setcookie($name, $value, ['expires'=>$expires,'path'=>'/','secure'=>$secure,'httponly'=>true,'samesite'=>'Lax']);
}
const ACCOUNT_MESSAGES = [
    'invalid_credentials'=>'Nieprawidłowy login lub hasło.',
    'invalid_registration'=>'Użyj loginu od 3 do 30 znaków oraz hasła od 12 do 72 bajtów. W loginie możesz użyć liter, cyfr, kropki, myślnika i podkreślenia.',
    'username_unavailable'=>'Ta nazwa użytkownika jest zajęta.',
    'rate_limited'=>'Zbyt wiele prób. Spróbuj ponownie za kilka minut.',
    'csrf'=>'Odśwież stronę i spróbuj ponownie.',
    'storage_unavailable'=>'Void Account jest chwilowo niedostępne.',
    'https_required'=>'Otwórz wersję HTTPS, aby korzystać z Void Account.',
    'service_unavailable'=>'Void Account jest chwilowo niedostępne.'
];
$secure = void_original_https();
$production = !(PHP_SAPI === 'cli-server' && getenv('VOID_TEST_LOOPBACK') === '1');
$sessionName = $production ? '__Host-void-session' : 'void-test-session';
$csrfName = $production ? '__Host-void-csrf' : 'void-test-csrf';
$token = void_token($_COOKIE[$sessionName] ?? null);
$csrf = void_token($_COOKIE[$csrfName] ?? null);
$error = '';
$signup = ($_GET['mode'] ?? '') === 'register';
$account = null;
$accountsReady = false;
if ($secure && $csrf === null) void_cookie($csrfName, $csrf = bin2hex(random_bytes(32)), 0, $production);
try {
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $action = $_POST['action'] ?? '';
        $signup = $action === 'register';
        if (!$secure) throw new AccountError('https_required',403);
        $formToken = void_token($_POST['csrf'] ?? null);
        $existing = void_token($_COOKIE[$csrfName] ?? null);
        if (!$existing || !$formToken || !hash_equals($existing, $formToken)) throw new AccountError('csrf', 403);
        if ($action === 'logout') {
            void_revoke($token,'web');
            void_cookie($sessionName, '', time()-3600, $production);
        } elseif (in_array($action, ['login','register'], true)) {
            $session = void_auth($action, $_POST['username'] ?? null, $_POST['password'] ?? null, 'web');
            void_revoke($token, 'web');
            void_cookie($sessionName, $session['token'], $session['expires'], $production);
        } else {
            throw new AccountError('csrf', 403);
        }
        void_cookie($csrfName, bin2hex(random_bytes(32)), 0, $production);
        header('Location: ./#account', true, 303);
        exit;
    }
    if ($secure) {
        void_db();
        $accountsReady = true;
        $account = void_account($token,'web');
    }
} catch (AccountError $failure) {
    if ($_SERVER['REQUEST_METHOD'] === 'POST') http_response_code($failure->status);
    $error = ACCOUNT_MESSAGES[$failure->reason] ?? ACCOUNT_MESSAGES['service_unavailable'];
} catch (Throwable $failure) {
    error_log('Void Account: ' . get_class($failure));
    if ($_SERVER['REQUEST_METHOD'] === 'POST') http_response_code(503);
    $error = ACCOUNT_MESSAGES['service_unavailable'];
}

$file = void_find_release();
$release = $file['manifest']['release'] ?? null;
if ($file) fclose($file['stream']);
$download = $release ? ('release.php?download=' . rawurlencode($release['version'])) : null;
$version = $release ? $release['version'] : null;
$androidFile = void_find_release(null, true);
$android = $androidFile['manifest']['release'] ?? null;
if ($androidFile) fclose($androidFile['stream']);
?>
<!doctype html>
<html lang="pl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#08080c">
  <meta name="description" content="Pobierz Void Browser dla Windows. Spersonalizuj interfejs, zablokuj trackery i korzystaj z Void Account.">
  <title>Void Browser — Beyond the ordinary.</title>
  <link rel="icon" href="logo.svg" type="image/svg+xml">
  <link rel="stylesheet" href="style.css">
</head>
<body>
<header class="site-header">
  <nav class="wrap navigation" aria-label="Nawigacja główna">
    <a class="wordmark" href="./" aria-label="Void Browser"><img src="logo.svg" alt="" width="31" height="31"><span>VOID<span class="accent">.</span></span></a>
    <div class="nav-links"><a href="#features">Funkcje</a><a href="#account"><?= $account ? h($account['username']) : 'Void Account' ?></a></div>
    <a class="small-button" href="#download">Pobierz <span aria-hidden="true">↓</span></a>
  </nav>
</header>
<main>
  <section class="hero wrap" id="download" aria-labelledby="headline">
    <div class="hero-copy">
      <div class="product"><img src="logo.svg" width="21" height="21" alt=""> VOID BROWSER</div>
      <h1 id="headline">Beyond the<br class="headline-break"> ordinary<span class="accent">.</span></h1>
      <p class="lede">Przeglądarka Chromium z własnym stylem. Ustaw wygląd, wybierz widżety i skup się na tym, po co wchodzisz do sieci.</p>
      <?php if ($download): ?>
        <a class="download-button" href="<?= h($download) ?>"><span class="download-icon" aria-hidden="true">↓</span><span>Pobierz Void Browser<small>Windows x64 · Instalator EXE</small></span></a>
        <p class="release-info">Wersja <?= h($version) ?> <span>·</span> <?= h(number_format($release['bytes'] / 1048576, 0, ',', ' ')) ?> MB</p>
        <details class="checksum"><summary>Sprawdź SHA-256 instalatora</summary><code><?= h($release['sha256']) ?></code></details>
      <?php else: ?>
        <p class="pending" role="status">Instalator pojawi się tutaj po opublikowaniu wydania.</p>
      <?php endif ?>
      <?php if ($android): ?>
        <p class="release-info"><a class="small-button" href="android-release.php?download=<?= h(rawurlencode($android['version'])) ?>">Pobierz na Androida ↓</a> <span>·</span> <?= h($android['version']) ?> · Android 9+</p>
        <p class="release-info">Void Account przenosi karty między telefonem i PC, także z momentem odtwarzania YouTube.</p>
      <?php endif ?>
    </div>
    <figure class="hero-visual">
      <div class="orbit orbit-one"></div><div class="orbit orbit-two"></div><div class="planet"></div>
      <div class="browser-preview"><img src="void-home.png" alt="Interfejs Void Browser z nową kartą, fioletowym motywem i szybkimi skrótami" width="1440" height="940" fetchpriority="high"></div>
    </figure>
  </section>
  <section class="features wrap" id="features" aria-labelledby="features-title">
    <h2 id="features-title">Twój sposób przeglądania<span class="accent">.</span></h2>
    <div class="feature-grid">
      <article><span aria-hidden="true">✦</span><h3>Void Studio</h3><p>Akcent, rozmycie, pionowe karty i własna tapeta. Zobacz zmiany, zanim zapiszesz motyw.</p></article>
      <article><span aria-hidden="true">◇</span><h3>Void Shield</h3><p>Wbudowane filtrowanie reklam i trackerów z listami EasyList oraz EasyPrivacy.</p></article>
      <article><span aria-hidden="true">⚡</span><h3>Gaming Hub</h3><p>Tryb gamingowy ogranicza animacje i aktywność widżetów. Przywracaj uśpione karty, kiedy ich potrzebujesz.</p></article>
    </div>
  </section>
  <section class="account-section wrap" id="account" aria-labelledby="account-title">
    <div class="account-info"><img src="logo.svg" width="50" height="50" alt="">
      <h2 id="account-title">Void Account<span class="accent">.</span></h2>
      <p>Używaj tego samego loginu i hasła na stronie oraz w przeglądarce Void.</p>
    </div>
    <div class="account-panel">
      <?php if ($error): ?><p role="alert" class="form-error"><?= h($error) ?></p><?php endif ?>
      <?php if ($account): ?>
        <h3>Zalogowano jako <?= h($account['username']) ?></h3>
        <form method="post" action="./#account">
          <input type="hidden" name="csrf" value="<?= h($csrf ?? '') ?>">
          <input type="hidden" name="action" value="logout">
          <button type="submit" class="form-button">Wyloguj</button>
        </form>
      <?php elseif ($secure && $accountsReady): ?>
        <div class="account-switch"><a class="<?= $signup ? '' : 'selected' ?>" href="./#account">Zaloguj się</a><a class="<?= $signup ? 'selected' : '' ?>" href="?mode=register#account">Załóż konto</a></div>
        <form method="post" action="./#account">
          <input type="hidden" name="csrf" value="<?= h($csrf ?? '') ?>">
          <input type="hidden" name="action" value="<?= $signup ? 'register' : 'login' ?>">
          <label>Login<input type="text" name="username" autocomplete="username" inputmode="text" autocapitalize="none" spellcheck="false" minlength="3" maxlength="30" required></label>
          <label>Hasło<input type="password" name="password" autocomplete="<?= $signup ? 'new-password' : 'current-password' ?>" <?= $signup ? 'minlength="12"' : '' ?> maxlength="72" required></label>
          <?php if ($signup): ?><p class="form-hint">Użyj co najmniej 12 znaków.</p><?php endif ?>
          <button type="submit" class="form-button"><?= $signup ? 'Utwórz Void Account' : 'Zaloguj się' ?></button>
        </form>
      <?php else: ?>
        <?php if (!$secure): ?><p>Void Account korzysta z HTTPS.</p><?php endif ?>
      <?php endif ?>
    </div>
  </section>
</main>
<footer class="wrap footer"><a class="wordmark" href="./"><img src="logo.svg" width="23" height="23" alt=""> VOID<span class="accent">.</span></a><span>Void Browser</span><a href="#download">Na górę ↑</a></footer>
</body>
</html>
