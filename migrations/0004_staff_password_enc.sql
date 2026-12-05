-- Tambah kolom passwordEnc terenkripsi AES-GCM untuk tampilan & reset password oleh Admin
ALTER TABLE staff ADD COLUMN passwordEnc TEXT NOT NULL DEFAULT '';
