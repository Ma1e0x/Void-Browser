<?php
declare(strict_types=1);
require __DIR__ . '/release-store.php';
header('X-Content-Type-Options: nosniff');
$download = $_GET['download'] ?? null;
$android = $androidRelease ?? false;
if (!in_array($_SERVER['REQUEST_METHOD'], ['GET','HEAD'], true) || ($download !== null && !is_string($download))) {
    http_response_code(405);
    exit;
}
$file = void_find_release($download,$android);
if (!$file) {
    header('Cache-Control: no-store');
    header('Content-Type: application/json; charset=utf-8');
    http_response_code(404);
    echo '{"error":"release_unavailable"}';
    exit;
}
if ($download === null) {
    fclose($file['stream']);
    header('Cache-Control: no-store');
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($file['manifest'], JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR);
    exit;
}
$release = $file['manifest']['release'];
$size = $release['bytes'];
$start = 0;
$end = $size - 1;
$range = $_SERVER['HTTP_RANGE'] ?? '';
if ($range !== '') {
    if (!preg_match('/\Abytes=(\d{1,10})-(\d{0,10})\z/D', $range, $parts) ||
        ($start = (int) $parts[1]) >= $size || ($parts[2] !== '' && (int) $parts[2] < $start)) {
        fclose($file['stream']);
        header("Content-Range: bytes */$size");
        http_response_code(416);
        exit;
    }
    if ($parts[2] !== '') $end = min($end, (int) $parts[2]);
    header("Content-Range: bytes $start-$end/$size");
    http_response_code(206);
}
$remaining = $end - $start + 1;
header('Cache-Control: public, max-age=3600, no-transform');
header('Accept-Ranges: bytes');
header('Content-Type: ' . ($android ? 'application/vnd.android.package-archive' : 'application/octet-stream'));
$name = 'VoidBrowser-' . $release['version'] . ($android ? '-Android.apk' : '-Setup.exe');
header('Content-Disposition: attachment; filename="' . $name . '"');
header('Content-Length: ' . $remaining);
if ($_SERVER['REQUEST_METHOD'] !== 'HEAD') {
    fseek($file['stream'], $file['offset'] + $start);
    while ($remaining > 0 && !connection_aborted() && !feof($file['stream'])) {
        $chunk = fread($file['stream'], min(1 << 20, $remaining));
        if ($chunk === false || $chunk === '') break;
        $remaining -= strlen($chunk);
        echo $chunk;
    }
}
fclose($file['stream']);
