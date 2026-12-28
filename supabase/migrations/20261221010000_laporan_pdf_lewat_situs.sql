-- =============================================================================
-- Laporan harian dan mingguan PDF lewat bot Telegram — dijalankan ulang
-- =============================================================================
--
-- Kenapa laporan PDF berhenti terbit
--
-- Penjadwal `telegram-laporan-harian` dan `telegram-laporan-mingguan` masih
-- memanggil alamat proyek Supabase lama (ffcebfslmnhivravwhvm). Sejak basis
-- data pindah ke proyek iprsfkuunuiepxjfyjmw, panggilan itu tidak pernah
-- sampai, dan tidak ada satu pun pesan galat yang terlihat dari aplikasi.
--
-- Jalur baru
--
--   pg_cron 05.30 WIB
--     → public.kirim_laporan_berkala('harian' | 'mingguan')
--         menghimpun bahan laporan di dalam basis data (ikhtisar, rincian
--         berita negatif, pesan ringkas, baris berita, data induk UPT)
--     → POST https://www.trans-siber.id/api/laporan-harian
--         (fungsi peladen di Vercel, ikut terpasang setiap kali situs terbit)
--         menyusun PDF dengan modul yang sama dengan Edge Function laporan-harian
--     → Edge Function telegram-kirim (proyek baru)
--         memeriksa token, lalu mengirim pesan + PDF lewat bot.
--
-- Tujuan kirim: semua grup aktif di telegram_targets ditambah obrolan pribadi
-- pemilik sistem (kolom app_users.telegram_chat_pribadi, yang juga dipakai
-- ringkasan login). Tidak ada nilai rahasia yang tertulis di sini; token
-- diambil dari Vault seperti penjadwal lain.
--
-- Uji seketika (mengirim laporan kemarin sekarang juga):
--   select public.kirim_laporan_berkala('harian');
-- Lihat jawabannya beberapa detik kemudian:
--   select id, status_code, left(content, 600) from net._http_response
--    order by id desc limit 3;
-- =============================================================================

create or replace function public.kirim_laporan_berkala(
  p_jenis   text    default 'harian',
  p_tanggal date    default null,
  p_kirim   boolean default true,
  p_oleh    text    default null
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_jenis   text := case when p_jenis = 'mingguan' then 'mingguan' else 'harian' end;
  v_hari    date := coalesce(p_tanggal, (now() at time zone 'Asia/Jakarta')::date - 1);
  v_awal    date;
  v_berita  jsonb;
  v_unit    jsonb;
  v_tujuan  jsonb := '[]'::jsonb;
  v_pribadi jsonb := '[]'::jsonb;
  v_token   text;
  v_id      bigint;
begin
  v_awal := case when v_jenis = 'mingguan' then v_hari - 6 else v_hari end;

  select decrypted_secret into v_token
    from vault.decrypted_secrets where name = 'SHEET_SYNC_TOKEN' limit 1;
  if coalesce(v_token, '') = '' then
    raise exception 'Secret SHEET_SYNC_TOKEN belum ada di Vault.';
  end if;

  -- Baris berita dipotong menurut waktu tangkap (created_at, zona Jakarta),
  -- sama dengan snapshot_laporan dan rincian_negatif_laporan, supaya angka di
  -- kepala PDF dan batang di lembar infografis berasal dari himpunan yang sama.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', b.id, 'judul', b.judul, 'ringkasan', b.ringkasan, 'media', b.media,
           'platform', b.platform, 'link', b.link, 'nama_upt', b.nama_upt,
           'kategori', b.kategori, 'subkategori', b.subkategori,
           'subkategori_kode', b.subkategori_kode, 'sentimen', b.sentimen,
           'urgensi', b.urgensi, 'status_verifikasi', b.status_verifikasi,
           'tanggal_publikasi', b.tanggal_publikasi, 'created_at', b.created_at)), '[]'::jsonb)
    into v_berita
    from (select * from public.berita
           where deleted_at is null
             and created_at >= (v_awal::timestamp at time zone 'Asia/Jakarta')
             and created_at <  ((v_hari + 1)::timestamp at time zone 'Asia/Jakarta')
           order by created_at
           limit 2000) b;

  select coalesce(jsonb_agg(jsonb_build_object(
           'nama_upt', nama_upt, 'jenis_upt', jenis_upt, 'kanwil', kanwil, 'provinsi', provinsi)), '[]'::jsonb)
    into v_unit
    from public.upt where aktif;

  select coalesce(jsonb_agg(distinct chat_id), '[]'::jsonb) into v_tujuan
    from public.telegram_targets
   where is_active
     and (report_types is null or v_jenis = any(report_types));

  -- Obrolan pribadi pemilik sistem. Dibungkus sendiri: bila kolomnya belum
  -- ada, laporan tetap berangkat ke grup.
  begin
    execute $q$select coalesce(jsonb_agg(distinct telegram_chat_pribadi), '[]'::jsonb)
                 from public.app_users
                where pemilik_sistem and aktif and telegram_chat_pribadi is not null$q$
      into v_pribadi;
  exception when others then
    v_pribadi := '[]'::jsonb;
  end;

  select coalesce(jsonb_agg(distinct t), '[]'::jsonb) into v_tujuan
    from (select jsonb_array_elements_text(v_tujuan) t
          union select jsonb_array_elements_text(v_pribadi)) s;

  select net.http_post(
    url     := 'https://www.trans-siber.id/api/laporan-harian',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-token', v_token),
    body    := jsonb_build_object(
      'jenis',    v_jenis,
      'hari',     v_hari,
      'awal',     v_awal,
      'kirim',    p_kirim,
      'oleh',     coalesce(p_oleh, case when v_jenis = 'mingguan' then 'Penjadwal Mingguan' else 'Penjadwal Harian' end),
      'tujuan',   v_tujuan,
      'snapshot', public.snapshot_laporan(v_awal, v_hari),
      'rincian',  public.rincian_negatif_laporan(v_awal, v_hari, 400),
      'pesan',    case when v_jenis = 'harian' then public.pesan_harian_telegram(v_hari) end,
      'berita',   v_berita,
      'unit',     v_unit
    ),
    timeout_milliseconds := 120000
  ) into v_id;

  return v_id;
end;
$$;

revoke all on function public.kirim_laporan_berkala(text, date, boolean, text) from public, anon, authenticated;

comment on function public.kirim_laporan_berkala(text, date, boolean, text) is
  'Menghimpun bahan laporan harian/mingguan lalu meminta www.trans-siber.id/api/laporan-harian menyusun PDF dan mengirimkannya lewat telegram-kirim. Mengembalikan id permintaan pg_net.';

-- Penjadwal: 05.30 WIB = 22.30 UTC. Mingguan setiap Senin 05.30 WIB (Minggu
-- 22.30 UTC), merangkum Senin sampai Minggu sebelumnya.
select cron.unschedule(jobname) from cron.job
 where jobname in ('telegram-laporan-harian', 'telegram-laporan-mingguan');

select cron.schedule('telegram-laporan-harian',  '30 22 * * *',
  $$select public.kirim_laporan_berkala('harian')$$);
select cron.schedule('telegram-laporan-mingguan', '30 22 * * 0',
  $$select public.kirim_laporan_berkala('mingguan')$$);

-- Penjadwal lain yang masih menunjuk proyek lama dialihkan ke proyek baru.
do $$
declare r record;
begin
  for r in select jobid, command from cron.job where command like '%ffcebfslmnhivravwhvm%' loop
    perform cron.alter_job(r.jobid,
      command := replace(r.command, 'ffcebfslmnhivravwhvm', 'iprsfkuunuiepxjfyjmw'));
  end loop;
end $$;
