-- RLS DÜZELTMESİ: profiles, sessions, game_history, game_history_players, user_cosmetics tablolarında RLS kapalıydı.
-- Kapalıyken anon key'e sahip herkes şifre hash'lerini ve e-postaları okuyabilir, kendi sikke bakiyesini değiştirebilir.
--
-- ÖNCE KONTROL ET: Railway'de SUPABASE_SERVICE_ROLE_KEY tanımlı olmalı.
-- (Railway → servis → Deployments → son deploy'un logunda "⚠️ SUPABASE_SERVICE_ROLE_KEY yok" uyarısı GÖRÜNMEMELİ.)
-- Tanımlı değilse bu SQL sunucunun veritabanına erişimini keser: giriş, kayıt, mağaza durur.
--
-- Supabase SQL Editor'da çalıştır. Tek transaction: bir satır hata verirse hiçbiri uygulanmaz. Tekrar çalıştırmak zararsız.
BEGIN;

-- 1. RLS'i aç (policy yok = anon/authenticated için tamamen kapalı; sunucu service_role ile RLS'i atlar)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_history_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_cosmetics ENABLE ROW LEVEL SECURITY;

-- 2. İkinci kilit: istemci Supabase'e hiç doğrudan bağlanmıyor, anon/authenticated'ın tablo yetkisine gerek yok.
--    RLS ileride yanlışlıkla kapatılsa bile bu roller tabloya erişemez. Yeni tablolar da yetkisiz doğar.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;

COMMIT;

-- KONTROL: supabase_auth_hardening.sql'in sonundaki birleşik kontrol sorgusunu tekrar çalıştır.
-- Ek olarak bu sorgu HİÇ satır döndürmemeli (anon/authenticated'ın kalan tablo yetkisi):
-- select table_name, grantee, privilege_type from information_schema.role_table_grants
-- where table_schema = 'public' and grantee in ('anon', 'authenticated');

-- GERİ ALMA (sadece site bozulursa ve service_role key'i hemen ekleyemiyorsan):
-- GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated;
-- ALTER TABLE public.profiles DISABLE ROW LEVEL SECURITY;  -- (diğer 4 tablo için de)
