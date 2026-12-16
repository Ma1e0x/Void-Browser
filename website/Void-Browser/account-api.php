<?php
declare(strict_types=1);
require __DIR__ . '/account-store.php';
require __DIR__ . '/tab-store.php';
void_security_headers();
header('Content-Type: application/json; charset=utf-8');

try {
    if (!void_original_https()) throw new AccountError('https_required', 403);
    $action = $_GET['action'] ?? '';
    $channel = ($_GET['platform'] ?? '') === 'android' ? 'android' : 'desktop';
    $method = $_SERVER['REQUEST_METHOD'];
    $headers = array_change_key_case(getallheaders() ?: [], CASE_LOWER);
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? $headers['authorization'] ?? '';
    $token = str_starts_with($auth, 'Bearer ') ? void_token(substr($auth, 7)) : null;
    if ($method === 'GET' && $action === 'me') {
        $account = void_account($token, $channel);
        if (!$account) throw new AccountError('not_signed_in', 401);
        $result = ['account'=>$account];
    } elseif ($method === 'POST' && $action === 'logout') {
        void_revoke($token, $channel);
        $result = ['ok'=>true];
    } elseif ($method === 'GET' && $action === 'tabs-list') {
        $result = void_tabs($action, $token, $channel);
    } elseif ($method === 'POST' && in_array($action, ['register','login','tabs-send','tabs-ack'], true)) {
        if (!str_starts_with(strtolower($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json')) throw new AccountError('invalid_request', 415);
        $body = file_get_contents('php://input', false, null, 0, 2049);
        $data = strlen($body) <= 2048 ? json_decode($body, true) : null;
        if (!is_array($data)) throw new AccountError('invalid_request', 400);
        $result = str_starts_with($action, 'tabs-')
            ? void_tabs($action, $token, $channel, $data)
            : void_auth($action, $data['username'] ?? null, $data['password'] ?? null, $channel);
        if ($action === 'register') http_response_code(201);
    } else {
        throw new AccountError('invalid_request', 405);
    }
    echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
} catch (AccountError $error) {
    http_response_code($error->status);
    if ($error->status === 429) header('Retry-After: 900');
    echo json_encode(['error'=>$error->reason]);
} catch (Throwable $error) {
    error_log('Void Account: ' . get_class($error));
    http_response_code(503);
    echo '{"error":"service_unavailable"}';
}
