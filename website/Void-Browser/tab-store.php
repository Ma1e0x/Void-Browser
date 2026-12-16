<?php
declare(strict_types=1);

function void_tab_session(?string $token, string $channel): int {
    if (!$token) throw new AccountError('not_signed_in', 401);
    $get = void_db()->prepare('SELECT account_id FROM login_sessions WHERE token_hash = ? AND channel = ? AND expires_at > ?');
    $get->execute([hash('sha256', $token), $channel, time()]);
    $id = (int) $get->fetchColumn();
    if (!$id) throw new AccountError('not_signed_in', 401);
    return $id;
}

function void_tabs(string $action, ?string $token, string $channel, array $data = []): array {
    $id = void_tab_session($token, $channel);
    $db = void_db();
    $db->exec('CREATE TABLE IF NOT EXISTS tab_queue (
        id TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        target TEXT NOT NULL, url TEXT NOT NULL, title TEXT NOT NULL, position INTEGER, created_at INTEGER NOT NULL
    ); CREATE INDEX IF NOT EXISTS tab_queue_account ON tab_queue(account_id,target,created_at);');
    $oldest = time() - 7 * 86400;
    if ($action === 'tabs-list') {
        $get = $db->prepare('SELECT id,url,title,position AS seconds,created_at AS createdAt FROM tab_queue
            WHERE account_id = ? AND target = ? AND created_at >= ? ORDER BY created_at DESC, rowid DESC LIMIT 20');
        $get->execute([$id, $channel, $oldest]);
        return ['tabs'=>$get->fetchAll()];
    }
    if ($action === 'tabs-ack') {
        $tab = $data['id'] ?? null;
        if (!is_string($tab) || !preg_match('/\A[a-f0-9]{32}\z/D', $tab)) throw new AccountError('invalid_request', 400);
        $remove = $db->prepare('DELETE FROM tab_queue WHERE account_id = ? AND target = ? AND id = ?');
        $remove->execute([$id,$channel,$tab]);
        return ['ok'=>true];
    }
    $url = $data['url'] ?? '';
    $title = $data['title'] ?? '';
    if (!is_string($url) || strlen($url) > 1024 || !filter_var($url, FILTER_VALIDATE_URL) ||
        preg_match('/[\\\\\x00-\x20]/', $url) || !is_string($title) || strlen($title) > 200) {
        throw new AccountError('invalid_tab', 400);
    }
    $parts = parse_url($url);
    if (!$parts || !in_array(strtolower($parts['scheme'] ?? ''), ['https','http'], true)
        || empty($parts['host']) || isset($parts['user']) || isset($parts['pass'])) throw new AccountError('invalid_tab', 400);
    $host = strtolower($parts['host']);
    $seconds = $data['seconds'] ?? null;
    if (!is_int($seconds) || $seconds < 0 || $seconds > 604800 ||
        !in_array($host,['youtube.com','www.youtube.com','m.youtube.com','youtu.be'],true)) $seconds = null;
    $target = $channel === 'android' ? 'desktop' : 'android';
    void_limits(['tab-send:' . $id => 30], 300);
    $db->beginTransaction();
    try {
        $delete = $db->prepare('DELETE FROM tab_queue WHERE created_at < ?');
        $delete->execute([$oldest]);
        $insert = $db->prepare('INSERT INTO tab_queue VALUES (?, ?, ?, ?, ?, ?, ?)');
        $insert->execute([bin2hex(random_bytes(16)), $id, $target, $url, $title, $seconds, time()]);
        $trim = $db->prepare('DELETE FROM tab_queue WHERE id IN (SELECT id FROM tab_queue WHERE account_id = ? AND target = ?
            ORDER BY created_at DESC, rowid DESC LIMIT -1 OFFSET 40)');
        $trim->execute([$id,$target]);
        $db->commit();
    } catch (Throwable $e) { $db->rollBack(); throw $e; }
    return ['ok'=>true];
}
