-- =============================================================================
-- STATUS: belum diterapkan. Diblokir saat hendak dijalankan lewat SQL Editor;
-- menunggu persetujuan pemilik sistem.
-- Pengerasan keamanan menurut Security Advisor Supabase (28 Desember 2026)
-- =============================================================================
--
-- Temuan awal: 0 galat, 58 peringatan. Tiga jenis yang ditutup di sini:
--
-- 1. Fungsi SECURITY DEFINER di skema public bisa dipanggil tanpa login
--    (peran anon). Aplikasi tidak pernah memanggil RPC sebelum masuk; satu-
--    satunya jalur sebelum login adalah Edge Function pantau-keamanan, yang
--    memakai kunci layanan. Hak EXECUTE untuk anon dan PUBLIC dicabut. Peran
--    authenticated dan service_role dipertahankan persis seperti sebelumnya:
--    fungsi yang memang sudah tertutup bagi authenticated tetap tertutup.
--    Fungsi pemicu (trigger) tidak terpengaruh, sebab pemicu berjalan tanpa
--    memeriksa hak EXECUTE pemanggilnya.
--
-- 2. Fungsi tanpa search_path tetap (esc_html, jam_wib, dan yang serupa)
--    dikunci ke `public, extensions, pg_temp` (extensions tetap ikut supaya fungsi
--    yang memakai pg_trgm atau unaccent tidak berubah perilaku).
--
-- 3. Kebijakan UPDATE dengan WITH CHECK (true) pada action_items,
--    case_recommendations, field_evidence, field_reports. Sebelumnya pengguna
--    yang boleh menyunting sebuah baris bisa mengubah baris itu menjadi milik
--    orang lain. Sekarang hasil suntingan harus tetap memenuhi syarat yang
--    sama dengan syarat menyunting, kecuali perubahan status laporan lapangan
--    oleh pembuatnya (draf → diajukan) yang memang alur normal.
-- =============================================================================

-- 1. Fungsi SECURITY DEFINER tidak terbuka untuk anon --------------------------
do $$
declare
  f record;
  boleh_auth boolean;
begin
  for f in
    select p.oid, p.oid::regprocedure as tanda
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and p.prokind = 'f'
  loop
    boleh_auth := has_function_privilege('authenticated', f.oid, 'EXECUTE');
    execute format('revoke execute on function %s from public, anon', f.tanda);
    if boleh_auth then
      execute format('grant execute on function %s to authenticated', f.tanda);
    end if;
    execute format('grant execute on function %s to service_role', f.tanda);
  end loop;
end $$;

-- Fungsi baru yang dibuat kemudian tidak lagi otomatis terbuka untuk anon.
alter default privileges in schema public revoke execute on functions from public, anon;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- 2. search_path tetap ----------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as tanda
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.prokind = 'f'
       and not exists (
         select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
       and not exists (
         select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s set search_path = public, extensions, pg_temp', f.tanda);
  end loop;
end $$;

-- 3. WITH CHECK pada kebijakan UPDATE ---------------------------------------------
alter policy action_items_update_assignee on public.action_items
  with check ((assigned_to = current_username()) or (assigned_role = current_role_name())
    or has_role(variadic array['evaluation_recommendation_analyst', 'media_intelligence_analyst', 'super_admin']));

alter policy case_recommendations_update on public.case_recommendations
  with check (has_role(variadic array['evaluation_recommendation_analyst', 'media_intelligence_analyst',
    'executive_decision_maker', 'super_admin']));

alter policy field_evidence_update on public.field_evidence
  with check ((uploaded_by = current_username())
    or has_role(variadic array['media_intelligence_analyst', 'super_admin']));

alter policy field_reports_update on public.field_reports
  with check ((submitted_by = current_username())
    or has_role(variadic array['media_intelligence_analyst', 'super_admin']));
