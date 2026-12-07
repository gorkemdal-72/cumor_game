-- KİMLİK DOĞRULAMA SIKILAŞTIRMA + RLS KONTROLÜ
-- Supabase SQL Editor'da çalıştır. Tekrar çalıştırmak zararsız. Kod bu SQL'den önce de sonra da çalışır;
-- sadece "e-posta doğrulama" bu kolonlar eklenene kadar "şu an yapılamıyor" der.

-- 1. E-posta doğrulama (sikke satın almadan önce zorunlu olacak).
--    is_verified kullanılmıyor: doğrulama kapalıyken herkes true ile kaydedildi, güvenilir değil.
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS verify_code_hash TEXT,
ADD COLUMN IF NOT EXISTS verify_expires_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS verify_attempts INTEGER NOT NULL DEFAULT 0;

-- Not: oturum token'ları artık hash'lenerek saklanıyor (kod tarafında, şema değişmeden).
-- Eski oturumlar geçersiz; herkes bir kez yeniden giriş yapar. İstersen eski satırları sil:
-- DELETE FROM public.sessions;


-- ===== KONTROL (sadece okur; SQL Editor sadece son sorgunun sonucunu gösterdiği için hepsi tek sorguda) =====
-- Beklenen:
--   A_rls       : her tabloda sonuc = true
--   B_policy    : HİÇ satır olmamalı (policy yok = anon/authenticated için tamamen kapalı; sunucu service_role ile geçer)
--   C_fonksiyon : secdef=false; yetkide sadece postgres ve service_role. "anon", "authenticated", "=X/" (PUBLIC) ya da "VARSAYILAN" görünmemeli
--   D_kolon     : 4 satır
select 'A_rls' as kontrol, tablename::text as ad, rowsecurity::text as sonuc
from pg_tables where schemaname = 'public'
union all
select 'B_policy', tablename || '.' || policyname, cmd
from pg_policies where schemaname = 'public'
union all
select 'C_fonksiyon', p.proname::text,
       'secdef=' || p.prosecdef || ' yetki=' || coalesce(array_to_string(p.proacl, ', '), 'VARSAYILAN (herkes!)')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('add_sikke', 'buy_cosmetic')
union all
select 'D_kolon', column_name::text, 'var'
from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
  and column_name in ('email_verified_at', 'verify_code_hash', 'verify_expires_at', 'verify_attempts')
order by 1, 2;
