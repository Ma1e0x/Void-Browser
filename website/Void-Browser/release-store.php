<?php
declare(strict_types=1);
const VOID_RELEASE_URL = 'https://bened.pl/Void-Browser/release.php';
const VOID_ANDROID_URL = 'https://bened.pl/Void-Browser/android-release.php';

function void_read_release(string $file, string $version, bool $android): ?array {
    $key = json_decode((string) @file_get_contents(__DIR__ . '/release-key.json'), true);
    $public = is_string($key['key'] ?? null) ? base64_decode($key['key'], true) : false;
    if (!function_exists('sodium_crypto_sign_verify_detached') || $public === false || strlen($public) !== 32) return null;
    $stream = @fopen($file, 'rb');
    if (!$stream) return null;
    $keep = false;
    try {
        $frame = fread($stream, 12);
        if (strlen($frame) !== 12 || substr($frame, 0, 8) !== 'VOIDREL1') return null;
        $headerBytes = unpack('Nbytes', substr($frame, 8))['bytes'];
        if ($headerBytes < 100 || $headerBytes > 4096) return null;
        $manifest = json_decode(fread($stream, $headerBytes), true);
        $release = $manifest['release'] ?? null;
        $sig = is_string($manifest['signature'] ?? null) ? base64_decode($manifest['signature'], true) : false;
        if (!is_array($release) || $sig === false || strlen($sig) !== 64
            || ($release['version'] ?? '') !== $version || ($release['url'] ?? '') !== ($android ? VOID_ANDROID_URL : VOID_RELEASE_URL) . '?download=' . $version
            || !is_string($release['sha256'] ?? null) || !preg_match('/\A[a-f0-9]{64}\z/D', $release['sha256'])
            || !is_int($release['bytes'] ?? null) || $release['bytes'] < 10000 || $release['bytes'] > ($android ? 32 : 320) * 1024 * 1024) return null;
        $offset = 12 + $headerBytes;
        if ((fstat($stream)['size'] ?? 0) !== $offset + $release['bytes']) return null;
        $message = json_encode([$version,$release['url'],$release['sha256'],$release['bytes']], JSON_UNESCAPED_SLASHES);
        if (!sodium_crypto_sign_verify_detached($sig, $message, $public)) return null;
        $keep = true;
        return ['manifest'=>['release'=>$release,'signature'=>base64_encode($sig)], 'stream'=>$stream, 'offset'=>$offset];
    } finally {if (!$keep) fclose($stream);}
}

function void_find_release(?string $version = null, bool $android = false): ?array {
    $root = __DIR__ . '/releases';
    $prefix = $android ? 'VoidBrowser-Android-' : 'VoidBrowser-';
    if ($version !== null) {
        return preg_match('/\A\d{1,5}\.\d{1,5}\.\d{1,5}\z/D', $version)
            ? void_read_release("$root/$prefix$version.voidrelease", $version, $android) : null;
    }
    $versions = [];
    foreach (glob("$root/$prefix*.voidrelease") ?: [] as $file) {
        if (preg_match('/\A' . $prefix . '(\d{1,5}\.\d{1,5}\.\d{1,5})\.voidrelease\z/D', basename($file), $matches)) $versions[] = $matches[1];
    }
    usort($versions, fn($a,$b)=>version_compare($b,$a));
    foreach ($versions as $candidate) {
        $release = void_find_release($candidate, $android);
        if ($release) return $release;
    }
    return null;
}
