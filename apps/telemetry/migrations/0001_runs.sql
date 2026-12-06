CREATE TABLE runs (
    at TEXT NOT NULL DEFAULT (datetime('now')),
    command TEXT NOT NULL,
    version TEXT NOT NULL,
    node TEXT NOT NULL,
    bun TEXT,
    os TEXT NOT NULL,
    package_manager TEXT,
    ran_by TEXT NOT NULL,
    duration_ms INTEGER NOT NULL,
    error_codes TEXT NOT NULL,
    transport TEXT,
    runtime TEXT,
    plugins TEXT NOT NULL,
    machine_id TEXT
);
