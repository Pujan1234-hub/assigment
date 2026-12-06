CREATE TABLE IF NOT EXISTS photos (
 id TEXT PRIMARY KEY, photographer TEXT NOT NULL, place TEXT NOT NULL, district TEXT NOT NULL,
 image_base64 TEXT NOT NULL, digest TEXT NOT NULL UNIQUE,
 created_at TEXT NOT NULL, ip_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS photos_created ON photos(created_at);
CREATE INDEX IF NOT EXISTS photos_ip ON photos(ip_hash,created_at);
CREATE TABLE IF NOT EXISTS publication (
 slot INTEGER PRIMARY KEY CHECK(slot=1), photo_id TEXT REFERENCES photos(id) ON DELETE SET NULL
);
INSERT OR IGNORE INTO publication(slot,photo_id) VALUES(1,NULL);
