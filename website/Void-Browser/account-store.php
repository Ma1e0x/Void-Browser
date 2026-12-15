<?php
declare(strict_types=1);

final class AccountError extends RuntimeException {
    public function __construct(public readonly string $reason, public readonly int $status) {
        parent::__construct($reason);
    }
}

function void_hosting(): array {
    static $config;
    $siteConfig = __DIR__ . '/site-host.php';
    return $config ??= require (is_file($siteConfig) ? $siteConfig : __DIR__ . '/site-host.example.php');
}

function void_trusted_proxy(): bool {
    $host = void_hosting();
    $expected = getenv('VOID_TRUSTED_PROXY') ?: ($host['trusted_proxy'] ?? '');
    return filter_var($expected, FILTER_VALIDATE_IP) &&
        ($_SERVER['REMOTE_ADDR'] ?? '') === $expected &&
        strtolower($_SERVER['HTTP_HOST'] ?? '') === ($host['public_host'] ?? '');
}

function void_protected_storage(string $location): bool {
    if (!(void_hosting()['protected_storage'] ?? false) || realpath(__DIR__ . '/.void-data') !== $location ||
        trim((string) @file_get_contents($location . '/.htaccess')) !== 'Require all denied' ||
        !is_file($location . '/privacy-check.txt')) return false;
    $context = stream_context_create(['http'=>[
        'timeout'=> 2,
        'follow_location'=> 0,
        'ignore_errors'=> true,
        'header'=> "Host: bened.pl\r\nConnection: close\r\n"
    ]]);
    $probe = @fopen('http://127.0.0.1/Void-Browser/.void-data/privacy-check.txt', 'r', false, $context);
    if (!$probe) return false;
    $status = stream_get_meta_data($probe)['wrapper_data'][0] ?? '';
    fclose($probe);
    return (bool) preg_match('/\AHTTP\/\S+ 403(?: |$)/', $status);
}

function void_storage_path(): string {
    $configured = getenv('VOID_DATA_DIR');
    $folder = $configured ?: (is_writable('/var/lib/void-account') ? '/var/lib/void-account' : __DIR__ . '/.void-data');
    $location = realpath($folder);
    $documentRoot = realpath($_SERVER['DOCUMENT_ROOT'] ?? __DIR__);
    if (!$location || !$documentRoot || !is_dir($location) || !is_writable($location)) throw new AccountError('storage_unavailable', 503);
    $inside = $location === $documentRoot ||
        str_starts_with($location . DIRECTORY_SEPARATOR, rtrim($documentRoot, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR);
    if ($inside && ($configured || !void_protected_storage($location))) throw new AccountError('storage_unavailable', 503);
    return $location;
}

function void_db(): PDO {
    static $db;
    if ($db) return $db;
    $location = void_storage_path();
    umask(0077);
    $db = new PDO('sqlite:' . $location . DIRECTORY_SEPARATOR . 'accounts.sqlite', null, null, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC
    ]);
    $db->exec('PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON;');
    $db->exec('CREATE TABLE IF NOT EXISTS accounts (
        id INTEGER PRIMARY KEY, username TEXT NOT NULL COLLATE NOCASE UNIQUE, password_hash TEXT NOT NULL,
        email TEXT, email_verified_at INTEGER, created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS login_sessions (
        token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        channel TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS login_sessions_expiry ON login_sessions(expires_at);
    CREATE TABLE IF NOT EXISTS auth_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS auth_limits_expiry ON auth_limits(expires_at);');
    return $db;
}

function void_limits(array $limits, int $period = 900): void {
    $db = void_db();
    $now = time();
    $db->exec('BEGIN IMMEDIATE');
    try {
        $purge = $db->prepare('DELETE FROM auth_limits WHERE expires_at <= ?');
        $purge->execute([$now]);
        $get = $db->prepare('SELECT count FROM auth_limits WHERE bucket = ?');
        $increment = $db->prepare('INSERT INTO auth_limits (bucket, count, expires_at) VALUES (?, 1, ?)
            ON CONFLICT(bucket) DO UPDATE SET count = count + 1');
        foreach ($limits as $key => $limit) {
            $bucket = hash('sha256', $key);
            $get->execute([$bucket]);
            if ((int) $get->fetchColumn() >= $limit) throw new AccountError('rate_limited', 429);
            $increment->execute([$bucket, $now + $period]);
        }
        $db->exec('COMMIT');
    } catch (Throwable $error) {
        $db->exec('ROLLBACK');
        throw $error;
    }
}

function void_ip(): string {
    // Enable behind a trusted Cloudflare Tunnel origin with direct access restricted.
    $ip = void_trusted_proxy() ? ($_SERVER['HTTP_CF_CONNECTING_IP'] ?? '') : '';
    return filter_var($ip, FILTER_VALIDATE_IP) ? $ip : ($_SERVER['REMOTE_ADDR'] ?? 'unknown');
}

function void_credentials(mixed $username, mixed $password, string $action): array {
    if (!is_string($username) || !is_string($password)) throw new AccountError('invalid_credentials', 400);
    $username = trim($username);
    if (!preg_match('/\A[a-zA-Z0-9._-]{3,30}\z/D', $username) || strlen($password) > 72 ||
        str_contains($password, "\0") || preg_match_all('/./us', $password) < ($action === 'register' ? 12 : 1)) {
        throw new AccountError($action === 'register' ? 'invalid_registration' : 'invalid_credentials', 400);
    }
    return [$username, $password];
}

function void_auth(string $action, mixed $user, mixed $secret, string $channel): array {
    [$username,$password] = void_credentials($user, $secret, $action);
    $lookup = strtolower($username);
    $ip = void_ip();
    $alg = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
    $db = void_db();
    if ($action === 'register') {
        void_limits(['register:ip:' . $ip => 8]);
        $hash = password_hash($password, $alg);
        $insert = $db->prepare('INSERT INTO accounts (username, password_hash, created_at) VALUES (?, ?, ?)
            ON CONFLICT(username) DO NOTHING');
        $insert->execute([$username, $hash, time()]);
        if ($insert->rowCount() !== 1) throw new AccountError('username_unavailable', 409);
        $account = ['id'=>(int) $db->lastInsertId(), 'username'=>$username];
    } else {
        void_limits(['login:ip:' . $ip => 100, 'login:pair:' . $ip . ':' . $lookup => 8, 'login:name:' . $lookup => 35]);
        $select = $db->prepare('SELECT id, username, password_hash FROM accounts WHERE username = ?');
        $select->execute([$username]);
        $account = $select->fetch();
        $dummy = $alg === PASSWORD_DEFAULT
            ? '$2y$12$4sPWeGlGi8YoiGoE/PwvZus5dSakfUe1l/Z6Umnb9z1lL2lZlgrzC'
            : '$argon2id$v=19$m=65536,t=4,p=1$S2xjN1lHMDIweVBlUmRxUA$tsLgzcbCBvPjZe3avzgFWmvY+y1UdVuzvWIPXiqwR1A';
        $valid = password_verify($password, $account['password_hash'] ?? $dummy);
        if (!$account || !$valid) throw new AccountError('invalid_credentials', 401);
        if (password_needs_rehash($account['password_hash'], $alg)) {
            $replace = $db->prepare('UPDATE accounts SET password_hash = ? WHERE id = ? AND password_hash = ?');
            $replace->execute([password_hash($password, $alg), $account['id'], $account['password_hash']]);
        }
    }
    $token = bin2hex(random_bytes(32));
    $expires = time() + ($channel === 'web' ? 7 : 30) * 86400;
    $purge = $db->prepare('DELETE FROM login_sessions WHERE expires_at <= ?');
    $purge->execute([time()]);
    $create = $db->prepare('INSERT INTO login_sessions VALUES (?, ?, ?, ?)');
    $create->execute([hash('sha256',$token), $account['id'], $channel, $expires]);
    return ['account'=>['username'=>$account['username']], 'token'=>$token, 'expires'=>$expires];
}

function void_token(mixed $token): ?string {
    return is_string($token) && preg_match('/\A[0-9a-f]{64}\z/D', $token) ? $token : null;
}

function void_account(?string $token, string $channel): ?array {
    if (!$token) return null;
    $get = void_db()->prepare('SELECT accounts.username FROM login_sessions JOIN accounts ON accounts.id = login_sessions.account_id
        WHERE token_hash = ? AND channel = ? AND expires_at > ?');
    $get->execute([hash('sha256',$token), $channel, time()]);
    return $get->fetch() ?: null;
}

function void_revoke(?string $token, string $channel): void {
    if (!$token) return;
    $delete = void_db()->prepare('DELETE FROM login_sessions WHERE token_hash = ? AND channel = ?');
    $delete->execute([hash('sha256',$token), $channel]);
}

function void_original_https(): bool {
    if (strtolower((string) ($_SERVER['HTTPS'] ?? '')) === 'on') return true;
    if (void_trusted_proxy()) {
        $visitor = json_decode((string) ($_SERVER['HTTP_CF_VISITOR'] ?? ''), true);
        return is_array($visitor) && ($visitor['scheme'] ?? '') === 'https';
    }
    // The local PHP development server is used only by the loopback smoke test.
    return PHP_SAPI === 'cli-server' && getenv('VOID_TEST_LOOPBACK') === '1' && ($_SERVER['REMOTE_ADDR'] ?? '') === '127.0.0.1';
}

function void_security_headers(): void {
    header("Content-Security-Policy: default-src 'self'; img-src 'self'; style-src 'self'; script-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'");
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: same-origin');
    header('Cache-Control: no-store');
}
