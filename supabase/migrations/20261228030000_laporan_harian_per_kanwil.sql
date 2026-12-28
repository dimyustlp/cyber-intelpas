-- =============================================================================
-- Laporan harian per kanwil: PDF dan angka wilayah masing-masing
-- =============================================================================
--
-- Setiap grup kanwil yang terdaftar di notifikasi_rute (tingkat 'kanwil',
-- aktif) menerima PDF berisi berita unit-unit di wilayahnya, dengan pesan
-- pengantar yang memuat angka wilayah saja. Grup pusat tetap menerima
-- laporan nasional seperti sebelumnya.
--
-- Berita masuk ke laporan sebuah kanwil bila unitnya berada di kanwil itu,
-- atau bila kanwil_asal-nya (hasil penduga wilayah) menunjuk kanwil itu.
--
-- Satu permintaan ke /api/laporan-harian untuk setiap kanwil, supaya satu
-- wilayah yang lambat tidak menghabiskan batas waktu wilayah lain.
-- =============================================================================

drop function if exists public.kirim_laporan_kanwil(text, text, text, date, boolean);

-- p_rincian dan p_nasional boleh diisi pemanggil yang sudah menghitungnya:
-- keduanya bahan nasional yang sama untuk semua kanwil, dan menghitungnya
-- ulang 33 kali memakan sekitar setengah menit per wilayah.
create or replace function public.kirim_laporan_kanwil(
  p_kanwil   text,
  p_chat_id  text,
  p_jenis    text    default 'harian',
  p_tanggal  date    default null,
  p_kirim    boolean default true,
  p_rincian  jsonb   default null,
  p_nasional jsonb   default null
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_jenis  text := case when p_jenis = 'mingguan' then 'mingguan' else 'harian' end;
  v_hari   date := coalesce(p_tanggal, (now() at time zone 'Asia/Jakarta')::date - 1);
  v_awal   date;
  v_lalu_awal date;
  v_token  text;
  v_berita jsonb;
  v_unit   jsonb;
  v_ikh    jsonb;
  v_bnd    jsonb;
  v_rinci  jsonb;
  v_nas    jsonb;
  v_pesan  text;
  v_id     bigint;
begin
  v_awal := case when v_jenis = 'mingguan' then v_hari - 6 else v_hari end;
  v_lalu_awal := v_awal - (v_hari - v_awal + 1);

  select decrypted_secret into v_token
    from vault.decrypted_secrets where name = 'SHEET_SYNC_TOKEN' limit 1;

  -- Berita wilayah pada periode laporan, dengan saringan yang sama dengan
  -- snapshot_laporan: bukan Tidak Valid/Diarsipkan, dalam lingkup.
  create temporary table if not exists _lap_kanwil (like public.berita) on commit drop;
  truncate _lap_kanwil;
  insert into _lap_kanwil
  select b.* from public.berita b
    left join public.upt u on u.nama_upt = b.nama_upt
   where b.deleted_at is null
     and coalesce(b.kategori, '') <> 'Di Luar Lingkup'
     and coalesce(b.status_verifikasi, '') not in ('Tidak Valid', 'Diarsipkan')
     and (u.kanwil = p_kanwil or b.kanwil_asal = p_kanwil)
     and b.created_at >= (v_awal::timestamp at time zone 'Asia/Jakarta')
     and b.created_at <  ((v_hari + 1)::timestamp at time zone 'Asia/Jakarta');

  select jsonb_build_object(
           'total',    count(*),
           'negatif',  count(*) filter (where sentimen = 'Negatif'),
           'positif',  count(*) filter (where sentimen = 'Positif'),
           'netral',   count(*) filter (where sentimen in ('Netral', 'Campuran')),
           'kritis',   count(*) filter (where urgensi = 'Kritis'),
           'tinggi',   count(*) filter (where urgensi = 'Tinggi'),
           'sedang',   count(*) filter (where urgensi = 'Sedang'),
           'rendah',   count(*) filter (where urgensi = 'Rendah'),
           'upt_tersorot', count(distinct nama_upt) filter (where coalesce(nama_upt, '') <> '' and nama_upt not ilike 'belum%' and nama_upt not ilike 'tidak%'),
           'media_unik',   count(distinct media),
           'belum_terpetakan', count(*) filter (where coalesce(nama_upt, '') = '' or nama_upt ilike 'belum%' or nama_upt ilike 'tidak%'))
    into v_ikh from _lap_kanwil;

  select jsonb_build_object('total', count(*), 'negatif', count(*) filter (where b.sentimen = 'Negatif'))
    into v_bnd
    from public.berita b left join public.upt u on u.nama_upt = b.nama_upt
   where b.deleted_at is null
     and coalesce(b.kategori, '') <> 'Di Luar Lingkup'
     and coalesce(b.status_verifikasi, '') not in ('Tidak Valid', 'Diarsipkan')
     and (u.kanwil = p_kanwil or b.kanwil_asal = p_kanwil)
     and b.created_at >= (v_lalu_awal::timestamp at time zone 'Asia/Jakarta')
     and b.created_at <  (v_awal::timestamp at time zone 'Asia/Jakarta');

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'judul', judul, 'ringkasan', ringkasan, 'media', media,
           'platform', platform, 'link', link, 'nama_upt', nama_upt,
           'kategori', kategori, 'subkategori', subkategori,
           'subkategori_kode', subkategori_kode, 'sentimen', sentimen,
           'urgensi', urgensi, 'status_verifikasi', status_verifikasi,
           'tanggal_publikasi', tanggal_publikasi, 'created_at', created_at)), '[]'::jsonb)
    into v_berita from _lap_kanwil;

  select coalesce(jsonb_agg(jsonb_build_object(
           'nama_upt', nama_upt, 'jenis_upt', jenis_upt, 'kanwil', kanwil, 'provinsi', provinsi)), '[]'::jsonb)
    into v_unit from public.upt where aktif and kanwil = p_kanwil;

  -- Rincian negatif nasional, disaring ke wilayah ini.
  with semua as (
    select coalesce(p_rincian, public.rincian_negatif_laporan(v_awal, v_hari, 2000)) r
  ), pilih as (
    select e from semua, jsonb_array_elements(r -> 'publikasi') e where e ->> 'kanwil' = p_kanwil
  )
  select jsonb_build_object(
           'periode', jsonb_build_object('mulai', v_awal, 'selesai', v_hari),
           'jumlah', (select count(*) from pilih),
           'diambil', (select count(*) from pilih),
           'batas', 2000,
           'publikasi', coalesce((select jsonb_agg(e) from pilih), '[]'::jsonb))
    into v_rinci;

  -- Grup kanwil hanya menerima angka wilayahnya sendiri (permintaan pemilik
  -- sistem 28 Desember 2026). Angka nasional tidak dicantumkan.
  v_pesan := format(E'<b>Laporan %s Wilayah</b>\n%s\n%s\n\n'
                    '<b>Publikasi:</b> %s\n'
                    '• Negatif: %s (kritis %s, tinggi %s)\n'
                    '• Netral/Campuran: %s\n'
                    '• Positif: %s\n'
                    '<b>UPT tersorot:</b> %s\n\n'
                    '%s',
                    case when v_jenis = 'mingguan' then 'Mingguan' else 'Harian' end,
                    public.esc_html(p_kanwil),
                    case when v_jenis = 'mingguan'
                         then to_char(v_awal, 'DD-MM-YYYY') || ' s.d. ' || to_char(v_hari, 'DD-MM-YYYY')
                         else to_char(v_hari, 'DD-MM-YYYY') end,
                    v_ikh ->> 'total', v_ikh ->> 'negatif', v_ikh ->> 'kritis', v_ikh ->> 'tinggi',
                    v_ikh ->> 'netral', v_ikh ->> 'positif', v_ikh ->> 'upt_tersorot',
                    case when (v_ikh ->> 'total')::int > 0
                         then 'Rincian berita negatif wilayah ada di PDF terlampir.'
                         else 'Tidak ada publikasi tentang unit di wilayah ini pada periode tersebut.' end);

  select net.http_post(
    url     := 'https://www.trans-siber.id/api/laporan-harian',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-token', v_token),
    body    := jsonb_build_object(
      'jenis', v_jenis, 'hari', v_hari, 'awal', v_awal, 'kirim', p_kirim,
      'oleh', 'Penjadwal Wilayah', 'wilayah', p_kanwil,
      'tujuan', jsonb_build_array(p_chat_id),
      'snapshot', jsonb_build_object('ikhtisar', v_ikh, 'pembanding', v_bnd),
      'rincian', v_rinci, 'pesan', v_pesan, 'berita', v_berita, 'unit', v_unit),
    timeout_milliseconds := 120000
  ) into v_id;

  return v_id;
end;
$$;

revoke all on function public.kirim_laporan_kanwil(text, text, text, date, boolean, jsonb, jsonb) from public, anon, authenticated;

-- Satu pemanggil untuk penjadwal: laporan nasional ke grup pusat, lalu satu
-- laporan wilayah untuk setiap grup kanwil aktif.
create or replace function public.kirim_laporan_semua(p_jenis text default 'harian')
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  v_n integer := 0;
  v_hari date := (now() at time zone 'Asia/Jakarta')::date - 1;
  v_awal date := case when p_jenis = 'mingguan' then v_hari - 6 else v_hari end;
  v_rincian jsonb;
  v_nasional jsonb;
begin
  perform public.kirim_laporan_berkala(p_jenis);
  v_n := 1;
  if exists (select 1 from public.notifikasi_rute where aktif and tingkat = 'kanwil') then
    v_rincian  := public.rincian_negatif_laporan(v_awal, v_hari, 2000);
  end if;
  for r in select distinct kanwil, chat_id from public.notifikasi_rute
            where aktif and tingkat = 'kanwil' and kanwil is not null and chat_id is not null loop
    perform public.kirim_laporan_kanwil(r.kanwil, r.chat_id, p_jenis, null, true, v_rincian, v_nasional);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke all on function public.kirim_laporan_semua(text) from public, anon, authenticated;

select cron.unschedule(jobname) from cron.job
 where jobname in ('telegram-laporan-harian', 'telegram-laporan-mingguan');
select cron.schedule('telegram-laporan-harian',  '30 22 * * *', $$select public.kirim_laporan_semua('harian')$$);
select cron.schedule('telegram-laporan-mingguan', '30 22 * * 0', $$select public.kirim_laporan_semua('mingguan')$$);
