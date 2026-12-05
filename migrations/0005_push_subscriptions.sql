-- Tabel langganan Web Push Notification per perangkat pegawai
CREATE TABLE IF NOT EXISTS pushSubscriptions (
  id TEXT PRIMARY KEY,
  staffId TEXT NOT NULL,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  userAgent TEXT NOT NULL DEFAULT '',
  createdAt TEXT NOT NULL,
  updatedAt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_push_staff ON pushSubscriptions(staffId);
