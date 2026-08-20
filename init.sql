CREATE TABLE IF NOT EXISTS uptimeflare (
    key VARCHAR(255) PRIMARY KEY,
    value BLOB NOT NULL
);

-- FantasySentry 新增:设备告警日志
CREATE TABLE IF NOT EXISTS alert_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key_name TEXT NOT NULL DEFAULT 'alert',
    src TEXT NOT NULL DEFAULT '',
    msg TEXT NOT NULL DEFAULT '',
    level TEXT NOT NULL DEFAULT 'info',
    ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_alert_log_ts ON alert_log (ts);

-- FantasySentry 新增:后台可管理的监控项
CREATE TABLE IF NOT EXISTS monitors (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    method TEXT NOT NULL DEFAULT 'GET',
    target TEXT NOT NULL,
    expected_codes TEXT NOT NULL DEFAULT '[]',
    timeout INTEGER NOT NULL DEFAULT 10000,
    headers TEXT NOT NULL DEFAULT '{}',
    body TEXT NOT NULL DEFAULT '',
    response_keyword TEXT NOT NULL DEFAULT '',
    response_forbidden_keyword TEXT NOT NULL DEFAULT '',
    tooltip TEXT NOT NULL DEFAULT '',
    status_page_link TEXT NOT NULL DEFAULT '',
    hide_latency_chart INTEGER NOT NULL DEFAULT 0,
    check_proxy TEXT NOT NULL DEFAULT '',
    check_proxy_fallback INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL DEFAULT 0,
    updated_at INTEGER NOT NULL DEFAULT 0
);
