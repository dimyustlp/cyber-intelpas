-- =============================================================================
-- Antrean telaah: pengingat pagi dan arsip berita lama berurgensi rendah
-- =============================================================================
--
-- Keadaan 28 Desember 2026: sekitar 55 ribu berita berstatus Belum Ditelaah,
-- 32 ribu di antaranya berurgensi Rendah dan sudah lebih dari 14 hari. Antrean
-- sebesar itu membuat lencana Kasus Intelijen selalu "99+" dan berita yang
-- benar-benar perlu ditelaah tenggelam.
--
-- Arsip memakai status baru "Arsip Telaah", BUKAN "Diarsipkan". Status
-- "Diarsipkan" dikecualikan dari seluruh hitungan (dasbor, laporan, peta),
-- sehingga mengarsipkan 32 ribu berita dengan status itu akan mengubah angka
-- historis. "Arsip Telaah" hanya mengeluarkan berita dari antrean telaah;
-- berita itu tetap dihitung di semua statistik, dan bisa dikembalikan kapan
-- saja dengan mengubah statusnya.
--
-- Atas persetujuan pemilik sistem (28 Desember 2026).
-- =============================================================================

create or replace function public.arsipkan_telaah_lama(p_batas integer default 5000)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_n integer;
begin
  with sasaran as (
    select id from public.berita
     where deleted_at is null
       and urgensi = 'Rendah'
       and (status_verifikasi is null or status_verifikasi = 'Belum Ditelaah')
       and created_at < now() - interval '14 days'
     order by created_at
     limit p_batas
     for update skip locked
  )
  update public.berita b
     set status_verifikasi = 'Arsip Telaah', updated_at = now()
    from sasaran s
   where b.id = s.id;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.arsipkan_telaah_lama(integer) from public, anon, authenticated;

-- Pengingat pagi -------------------------------------------------------------
create or replace function public.kirim_pengingat_telaah(p_chat_id text default null)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_token text := (select decrypted_secret from vault.decrypted_secrets where name = 'SHEET_SYNC_TOKEN' limit 1);
  v_url   text := 'https://iprsfkuunuiepxjfyjmw.supabase.co/functions/v1/telegram-kirim';
  v_total integer; v_kritis integer; v_tinggi integer; v_sedang integer; v_baru integer;
  v_daftar text;
  v_teks text;
begin
  select count(*),
         count(*) filter (where urgensi = 'Kritis'),
         count(*) filter (where urgensi = 'Tinggi'),
         count(*) filter (where urgensi = 'Sedang'),
         count(*) filter (where created_at >= now() - interval '24 hours')
    into v_total, v_kritis, v_tinggi, v_sedang, v_baru
    from public.berita
   where deleted_at is null
     and coalesce(kategori, '') <> 'Di Luar Lingkup'
     and (status_verifikasi is null or status_verifikasi in ('Belum Ditelaah', 'Perlu Koreksi'));

  select string_agg(format('%s. [%s] %s — %s', n, urgensi, public.esc_html(left(judul, 110)),
                           public.esc_html(coalesce(nullif(nama_upt, 'Belum Teridentifikasi'), 'unit belum dikenali'))), E'\n')
    into v_daftar
    from (select row_number() over () n, * from (
            select urgensi, judul, nama_upt from public.berita
             where deleted_at is null
               and coalesce(kategori, '') <> 'Di Luar Lingkup'
               and (status_verifikasi is null or status_verifikasi in ('Belum Ditelaah', 'Perlu Koreksi'))
               and urgensi in ('Kritis', 'Tinggi')
               and created_at >= now() - interval '7 days'
             order by case urgensi when 'Kritis' then 1 else 2 end, created_at desc
             limit 5) x) y;

  v_teks := format(E'<b>Pengingat antrean telaah</b>\n%s\n\n'
                   'Menunggu telaah: <b>%s</b> berita\n'
                   'Kritis %s · Tinggi %s · Sedang %s\n'
                   'Masuk 24 jam terakhir: %s\n',
                   to_char(now() at time zone 'Asia/Jakarta', 'DD-MM-YYYY HH24.MI "WIB"'),
                   v_total, v_kritis, v_tinggi, v_sedang, v_baru);
  if v_daftar is not null then
    v_teks := v_teks || E'\n<b>Prioritas 7 hari terakhir</b>\n' || v_daftar || E'\n';
  end if;
  v_teks := v_teks || E'\nBuka: https://www.trans-siber.id/#siklus-kasus';

  return net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-token', v_token),
    -- Tanpa chat_id: seluruh grup aktif di telegram_targets. Dengan chat_id:
    -- hanya obrolan itu (dipakai untuk uji coba).
    body := jsonb_build_object('aksi', 'kirim', 'teks', v_teks, 'jenis', 'laporan',
                               'pemicu', 'scheduled', 'oleh', 'Pengingat Telaah')
            || case when p_chat_id is not null then jsonb_build_object('chat_id', p_chat_id) else '{}'::jsonb end,
    timeout_milliseconds := 30000);
end $$;

revoke all on function public.kirim_pengingat_telaah(text) from public, anon, authenticated;

-- Jadwal ---------------------------------------------------------------------
select cron.unschedule(jobname) from cron.job
 where jobname in ('arsip-telaah-lama', 'pengingat-telaah-pagi');

-- Setiap jam menguras 5.000 baris; tumpukan lama habis dalam sehari, sesudah
-- itu hanya berita yang baru melewati 14 hari.
select cron.schedule('arsip-telaah-lama', '17 * * * *', $$select public.arsipkan_telaah_lama(5000)$$);
-- 07.00 WIB = 00.00 UTC.
select cron.schedule('pengingat-telaah-pagi', '0 0 * * *', $$select public.kirim_pengingat_telaah()$$);
