-- =============================================================================
-- Pendaftaran mandiri grup Telegram kanwil
-- =============================================================================
-- Admin kanwil memasukkan bot ke grupnya dan mengetik "/daftar <wilayah>".
-- Edge Function telegram-kirim (aksi 'daftar_otomatis') membaca kabar bot
-- setiap 5 menit, mencatat grupnya di notifikasi_rute dalam keadaan menunggu
-- persetujuan, dan mengabari pemilik sistem. Pemilik menyetujui dengan
-- membalas "/setujui <chat_id>" ke bot, atau dari halaman Integrasi.
--
-- telegram_kursor menyimpan nomor kabar terakhir yang sudah diproses tiap
-- bot, supaya satu perintah tidak dijawab dua kali.
-- =============================================================================

create table if not exists public.telegram_kursor (
  nama       text primary key,
  nilai      bigint not null default 0,
  diperbarui timestamptz not null default now()
);
alter table public.telegram_kursor enable row level security;
-- Tanpa kebijakan: hanya kunci layanan (Edge Function) yang bisa membaca dan menulis.

select cron.unschedule(jobname) from cron.job where jobname = 'daftar-grup-kanwil';
select cron.schedule('daftar-grup-kanwil', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://iprsfkuunuiepxjfyjmw.supabase.co/functions/v1/telegram-kirim',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-sync-token', (select decrypted_secret from vault.decrypted_secrets where name = 'SHEET_SYNC_TOKEN' limit 1)),
    body := '{"aksi":"daftar_otomatis"}'::jsonb,
    timeout_milliseconds := 30000)
$$);
