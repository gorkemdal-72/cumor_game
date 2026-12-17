-- DAVET ÖDÜLÜ: davet linkiyle kayıt olan, ilk oyununu bitirince kendisi ve davet eden 50'şer sikke alır.
-- Supabase SQL Editor'da bir kez çalıştır. (add_sikke fonksiyonu supabase_admin_sikke.sql'den gelir.)
alter table public.profiles add column if not exists referred_by uuid references public.profiles(id) on delete set null;
alter table public.profiles add column if not exists referral_rewarded boolean not null default false;

-- Davet edenin kaç ödüllü daveti olduğu hızlı sayılsın
create index if not exists profiles_referred_by_idx on public.profiles (referred_by) where referral_rewarded;
