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


-- ===== KONTROLLER (sadece okur, hiçbir şeyi değiştirmez) =====

-- A. Tüm tablolarda rls_acik = true olmalı
select tablename, rowsecurity as rls_acik from pg_tables where schemaname = 'public' order by 1;

-- B. Policy listesi BOŞ olmalı (policy yok = anon/authenticated için tamamen kapalı; sunucu service_role ile geçer)
select tablename, policyname, roles, cmd from pg_policies where schemaname = 'public';

-- C. Sikke fonksiyonlarını sadece service_role (ve sahibi postgres) çağırabilmeli; anon/authenticated/PUBLIC görünmemeli
select p.proname as fonksiyon,
       p.prosecdef as security_definer, -- false olmalı
       coalesce(array_to_string(p.proacl, ', '), 'VARSAYILAN (herkes!)') as yetkiler
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('add_sikke', 'buy_cosmetic');

-- D. Yeni kolonlar eklendi mi? (4 satır)
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'profiles'
  and column_name in ('email_verified_at', 'verify_code_hash', 'verify_expires_at', 'verify_attempts');
