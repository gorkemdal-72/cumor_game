import { supabase } from '../supabase.js';
import { UUID_RE } from './SocialManager.js';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';

const CODE_TTL_MS = 15 * 60 * 1000;        // Sıfırlama/doğrulama kodu 15 dk geçerli
const CODE_RESEND_COOLDOWN_MS = 60 * 1000; // Aynı hesaba en fazla dakikada bir kod
const CODE_MAX_ATTEMPTS = 5;               // 5 yanlış denemede kod geçersiz olur
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const BCRYPT_COST = 12;
const REFERRAL_SIKKE = 50; // Davet ödülü: davet eden de gelen de ayrı ayrı alır
const REFERRAL_MAX = 20;   // Davet eden en fazla 20 arkadaşı için ödül alır (sahte hesap açıp sikke toplanmasın)
// Olmayan kullanıcıda da bcrypt çalışsın: cevap süresinden kayıtlı kullanıcı adları öğrenilemesin
const DUMMY_HASH = bcrypt.hashSync('cumor-olmayan-kullanici', BCRYPT_COST);

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
// ilike'ı joker karaktersiz (büyük/küçük harf duyarsız tam eşleşme) kullanmak için % _ \ kaçırılır
export const likeExact = (s: string) => s.replace(/[\\%_]/g, '\\$&');
// Giriş ve şifre sıfırlamada hesap araması: '@' varsa e-posta, yoksa kullanıcı adı.
// Harf duyarsız: eski hesaplarda kullanıcı adı/e-posta küçük harfe çevrilmeden kaydedilmiş olabilir
const identifierColumn = (key: string) => key.includes('@') ? 'email' : 'username';

// Oturum token'ı: istemciye rastgele 32 bayt verilir, veritabanında sadece SHA-256'sı tutulur
// (sessions.token UUID kolonu olduğu için hash'in ilk 16 baytı UUID biçiminde yazılır; şema değişmez)
export const sessionKey = (token: string) =>
  sha256(token).slice(0, 32).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
const isSessionToken = (token: unknown): token is string => typeof token === 'string' && /^[0-9a-f]{64}$/.test(token);

// 6 haneli tek kullanımlık kodlar profilde `${kind}_code_hash / _expires_at / _attempts` kolonlarında tutulur (düz kod saklanmaz)
type CodeKind = 'reset' | 'verify';

// Yeni kod üret ve hash'ini yaz; dakikada birden sık istenirse null döner
async function issueCode(userId: string, kind: CodeKind, prevExpiresAt: string | null): Promise<string | null> {
  const sentAt = prevExpiresAt ? new Date(prevExpiresAt).getTime() - CODE_TTL_MS : 0;
  if (Date.now() - sentAt < CODE_RESEND_COOLDOWN_MS) return null;
  const code = randomInt(100000, 1000000).toString();
  const { error } = await supabase.from('profiles').update({
    [`${kind}_code_hash`]: sha256(code),
    [`${kind}_expires_at`]: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    [`${kind}_attempts`]: 0,
  }).eq('id', userId);
  if (error) throw new Error('Kod şu an gönderilemiyor.');
  return code;
}

// Kodu kontrol et. Deneme hakkı karşılaştırmadan ÖNCE koşullu güncellemeyle düşülür:
// aynı anda atılan yüzlerce istek de 5 deneme sınırını aşamaz (sayacı ilk kapan geçer, diğerleri reddedilir)
async function consumeCode(row: any, kind: CodeKind, code: unknown, invalid: string): Promise<void> {
  const hash = row[`${kind}_code_hash`], expiresAt = row[`${kind}_expires_at`], used = row[`${kind}_attempts`] || 0;
  if (typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) throw new Error(invalid);
  if (!hash || !expiresAt || new Date(expiresAt).getTime() < Date.now() || used >= CODE_MAX_ATTEMPTS) throw new Error(invalid);

  const { data: claimed } = await supabase.from('profiles')
    .update({ [`${kind}_attempts`]: used + 1 })
    .eq('id', row.id).eq(`${kind}_attempts`, used)
    .select('id');
  if (!claimed?.length) throw new Error(invalid);

  if (!timingSafeEqual(Buffer.from(sha256(code.trim())), Buffer.from(hash))) {
    const left = CODE_MAX_ATTEMPTS - used - 1;
    throw new Error(left > 0 ? `Kod hatalı. ${left} deneme hakkın kaldı.` : invalid);
  }
}
const escapeHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

// Şifre kuralı: kayıt ve şifre sıfırlama aynı kuralı kullanır
function assertStrongPassword(password: unknown): asserts password is string {
  if (typeof password !== 'string' || password.length < 8) throw new Error('Şifre en az 8 karakter olmalı!');
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) throw new Error('Şifre en az bir harf ve bir rakam içermelidir!');
}

// Brevo ile e-posta gönder; gönderilemezse hata fırlatır (sessizce "gönderildi" demesin)
async function sendEmail(to: string, name: string, subject: string, htmlContent: string) {
  const apiKey = process.env.BREVO_API_KEY?.trim(); // Panele yapıştırırken gelen boşluk/satır sonu "Key not found" yaptırmasın
  if (!apiKey) throw new Error('E-posta servisi yapılandırılmamış (BREVO_API_KEY yok).');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'Accept': 'application/json', 'Content-Type': 'application/json', 'api-key': apiKey },
    body: JSON.stringify({ sender: { name: 'CUMOR', email: 'gorkemdal.72@gmail.com' }, to: [{ email: to, name }], subject, htmlContent }),
  });
  if (!res.ok) throw new Error(`Brevo ${res.status}: ${await res.text()}`);
}

// 6 haneli kodu öne çıkaran ortak e-posta şablonu
const codeEmail = (title: string, intro: string, code: string, footer: string) => `
  <div style="font-family: sans-serif; text-align: center; padding: 20px;">
    <h2>${title}</h2>
    <p>${intro}</p>
    <div style="font-size: 32px; font-weight: bold; letter-spacing: 5px; color: #b45309; padding: 20px; background: #fffbeb; display: inline-block; border-radius: 8px; margin: 15px 0;">${code}</div>
    <p style="margin-top: 20px; font-size: 12px; color: #666;">${footer}</p>
  </div>`;

export interface UserProfile {
  id: string;
  username: string;
  isAdmin: boolean;
  gamesPlayed: number;
  gamesWon: number;
  totalVP: number;
  totalPlaytimeMinutes: number;
  createdAt: number;
  sikke: number;
  equippedBuilding: string;
  equippedAvatar: string;
  emailVerified?: boolean; // Sikke satın almak için gerekli
  awardGaddar?: number;
  awardSanssiz?: number;
  awardBorsa?: number;
}

export class AuthManager {

  // KAYIT: Yeni hesap oluştur
  async register(username: string, password: string, email: string, ref?: unknown): Promise<{ success: boolean; message: string; userId?: string }> {
    const trimmed = typeof username === 'string' ? username.trim() : '';
    // Sadece harf/rakam/_ : e-postadaki HTML enjeksiyonunu ve Supabase .or() filtre enjeksiyonunu kapatır
    if (!/^[\p{L}\p{N}_]{2,20}$/u.test(trimmed)) throw new Error('Kullanıcı adı 2-20 karakter olmalı ve sadece harf, rakam veya _ içermeli!');
    
    // Şifre gücü kontrolü: En az 8 karakter, harf ve rakam içermeli
    assertStrongPassword(password);
    // E-posta format kontrolü (düzgün regex ile)
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!email || !emailRegex.test(email.trim())) {
        throw new Error('Geçerli bir e-posta adresi girin! (örn: kullanici@mail.com)');
    }

    // Kullanıcı adı veya email kontrolü
    const { data: existingUser } = await supabase
        .from('profiles')
        .select('id')
        .or(`username.eq.${trimmed.toLowerCase()},email.eq.${email.toLowerCase()}`)
        .limit(1);
        
    if (existingUser && existingUser.length > 0) {
        throw new Error('Bu kullanıcı adı veya e-posta zaten alınmış!');
    }

    // Kayıtta e-posta doğrulaması istenmez; sikke satın almadan önce istenir (requestEmailVerification)
    const { data: newUser, error: insertError } = await supabase
        .from('profiles')
        .insert({
            email: email.toLowerCase(),
            username: trimmed.toLowerCase(),
            display_name: trimmed,
            password_hash: await bcrypt.hash(password, BCRYPT_COST),
        })
        .select('id')
        .single();

    if (insertError || !newUser) {
        console.error("Supabase Insert Error:", insertError);
        throw new Error('Kayıt olurken bir hata oluştu.');
    }

    // Davet linkiyle geldiyse davet edeni kaydet. Ayrı güncelleme: supabase_referral.sql çalıştırılmamışsa kayıt yine olur
    if (typeof ref === 'string' && UUID_RE.test(ref) && ref !== newUser.id) {
      const { error } = await supabase.from('profiles').update({ referred_by: ref }).eq('id', newUser.id);
      if (error) console.error('Davet kaydı yapılamadı:', error.message);
    }

    console.log(`✅ Kayıt: ${trimmed}`);
    return { success: true, message: "Kayıt başarılı! Şimdi giriş yapabilirsiniz.", userId: newUser.id };
  }

  // DAVET ÖDÜLÜ: davetle gelen oyuncu ilk oyununu bitirince bir kez verilir.
  // Hak önce koşullu güncellemeyle kapılır: aynı anda iki çağrı gelse de ödül iki kez verilmez.
  async grantReferralReward(userId: string): Promise<{ amount: number; inviterId: string; inviterPaid: boolean } | null> {
    const { data: claimed, error } = await supabase.from('profiles')
      .update({ referral_rewarded: true })
      .eq('id', userId).eq('referral_rewarded', false).not('referred_by', 'is', null)
      .select('referred_by');
    if (error || !claimed?.length) return null; // davetle gelmemiş, ödül alınmış veya SQL çalıştırılmamış
    const inviterId: string = claimed[0].referred_by;

    const { count } = await supabase.from('profiles').select('id', { count: 'exact', head: true })
      .eq('referred_by', inviterId).eq('referral_rewarded', true);
    const inviterPaid = (count ?? 0) <= REFERRAL_MAX;
    for (const target of inviterPaid ? [userId, inviterId] : [userId]) {
      const { error: rpcError } = await supabase.rpc('add_sikke', { p_user_id: target, p_amount: REFERRAL_SIKKE });
      if (rpcError) console.error(`❌ Davet ödülü verilemedi (${target}):`, rpcError.message);
    }
    console.log(`🎁 Davet ödülü: ${userId} ve ${inviterPaid ? inviterId : '(davet eden sınırda)'} +${REFERRAL_SIKKE}`);
    return { amount: REFERRAL_SIKKE, inviterId, inviterPaid };
  }

  // GİRİŞ: Kullanıcı adı VEYA e-posta ile oturum aç
  async login(username: string, password: string): Promise<{ token: string; userId: string; isAdmin: boolean; username: string }> {
    if (typeof username !== 'string' || typeof password !== 'string') throw new Error('Kullanıcı adı veya şifre hatalı!');
    const trimmed = username.trim().toLowerCase();

    const { data: userDoc, error } = await supabase
        .from('profiles')
        .select('*')
        .ilike(identifierColumn(trimmed), likeExact(trimmed))
        .single();

    // Tek tip hata: "kullanıcı yok" ile "şifre yanlış" ayrımı kayıtlı kullanıcıları ele veriyordu
    if (error || !userDoc) {
        await bcrypt.compare(password, DUMMY_HASH);
        throw new Error('Kullanıcı adı veya şifre hatalı!');
    }

    const isValid = await bcrypt.compare(password, userDoc.password_hash);
    if (!isValid) throw new Error('Kullanıcı adı veya şifre hatalı!');

    // Eski (düşük maliyetli) hash'i şifre elimizdeyken güncelle; başarısız olursa giriş yine olur
    if (bcrypt.getRounds(userDoc.password_hash) < BCRYPT_COST) {
        const { error: rehashError } = await supabase.from('profiles')
            .update({ password_hash: await bcrypt.hash(password, BCRYPT_COST) }).eq('id', userDoc.id);
        if (rehashError) console.error('Rehash hatası:', rehashError.message);
    }

    // Oturum oluştur (DB'ye token'ın kendisi değil hash'i yazılır)
    const token = randomBytes(32).toString('hex');
    const { error: sessionError } = await supabase.from('sessions').insert({ token: sessionKey(token), user_id: userDoc.id });
    if (sessionError) throw new Error('Oturum açılamadı, tekrar dene.');
    // Süresi dolmuş eski oturumları temizle
    supabase.from('sessions').delete().eq('user_id', userDoc.id).lt('created_at', new Date(Date.now() - SESSION_TTL_MS).toISOString())
        .then(({ error: e }) => { if (e) console.error('Oturum temizleme hatası:', e.message); });

    console.log(`✅ Giriş: ${trimmed}`);
    return { token, userId: userDoc.id, isAdmin: userDoc.is_admin || false, username: userDoc.display_name || userDoc.username };
  }

  // E-POSTA DOĞRULAMA 1/2: giriş yapmış kullanıcının e-postasına kod gönder (sikke satın almadan önce zorunlu)
  async requestEmailVerification(userId: string): Promise<void> {
      const { data: u, error } = await supabase.from('profiles')
          .select('email, username, display_name, email_verified_at, verify_expires_at').eq('id', userId).single();
      // Kolon yoksa supabase_auth_hardening.sql çalıştırılmamıştır
      if (error || !u) throw new Error('E-posta doğrulama şu an yapılamıyor.');
      if (u.email_verified_at) throw new Error('E-postan zaten doğrulanmış.');

      const code = await issueCode(userId, 'verify', u.verify_expires_at);
      if (!code) throw new Error('Yeni kod için bir dakika bekle.');

      const name = u.display_name || u.username;
      await sendEmail(u.email, name, 'CUMOR - E-Posta Doğrulama Kodun', codeEmail(
          `Merhaba ${escapeHtml(name)},`,
          'E-postanı doğrulamak için aşağıdaki 6 haneli kodu kullan. Kod 15 dakika geçerli.',
          code,
          'Bu isteği sen yapmadıysan bu e-postayı dikkate alma.'));
  }

  // E-POSTA DOĞRULAMA 2/2
  async verifyEmail(userId: string, code: unknown): Promise<void> {
      const invalid = 'Kod hatalı veya süresi dolmuş. Yeni kod isteyebilirsin.';
      const { data: u } = await supabase.from('profiles')
          .select('id, verify_code_hash, verify_expires_at, verify_attempts').eq('id', userId).single();
      if (!u) throw new Error(invalid);
      await consumeCode(u, 'verify', code, invalid);

      const { error } = await supabase.from('profiles').update({
          email_verified_at: new Date().toISOString(),
          verify_code_hash: null,
          verify_expires_at: null,
          verify_attempts: 0,
      }).eq('id', userId);
      if (error) throw new Error('Doğrulama kaydedilemedi, tekrar dene.');
      console.log(`✅ E-posta doğrulandı: ${userId}`);
  }
  
  private async findByIdentifier(identifier: unknown) {
    if (typeof identifier !== 'string' || !identifier.trim()) throw new Error('E-posta veya kullanıcı adı gerekli.');
    const key = identifier.trim().toLowerCase();
    const { data, error } = await supabase
        .from('profiles')
        .select('id, email, username, display_name, reset_code_hash, reset_expires_at, reset_attempts')
        .ilike(identifierColumn(key), likeExact(key))
        .maybeSingle();
    if (error) throw new Error('Sıfırlama şu an yapılamıyor.');
    return data;
  }

  // ŞİFREMİ UNUTTUM 1/2: hesabın e-postasına 6 haneli kod gönder.
  // Hesap yoksa da aynı cevap döner (kayıtlı e-postalar öğrenilemesin); çağıran yer her durumda aynı mesajı gösterir.
  async requestPasswordReset(identifier: unknown): Promise<void> {
    const user = await this.findByIdentifier(identifier);
    if (!user) return;

    // Yeni kod çok sık istenmesin (mail kutusunu doldurma / Brevo kotası); sessizce dön, hesabın varlığı belli olmasın
    const code = await issueCode(user.id, 'reset', user.reset_expires_at);
    if (!code) return;

    const name = user.display_name || user.username;
    await sendEmail(user.email, name, 'CUMOR - Şifre Sıfırlama Kodun', codeEmail(
        `Merhaba ${escapeHtml(name)},`,
        'Şifreni sıfırlamak için aşağıdaki 6 haneli kodu kullan. Kod 15 dakika geçerli.',
        code,
        'Bu isteği sen yapmadıysan bu e-postayı dikkate alma; şifren değişmez.'));
    console.log(`📧 Şifre sıfırlama kodu gönderildi: ${user.id}`);
  }

  // ŞİFREMİ UNUTTUM 2/2: kod doğruysa yeni şifreyi kaydet ve tüm oturumları kapat
  async resetPassword(identifier: unknown, code: unknown, newPassword: unknown): Promise<void> {
    const invalid = 'Kod hatalı veya süresi dolmuş. Yeni kod isteyebilirsin.';
    assertStrongPassword(newPassword);

    const user = await this.findByIdentifier(identifier);
    if (!user) throw new Error(invalid);
    await consumeCode(user, 'reset', code, invalid);

    const { error } = await supabase.from('profiles').update({
        password_hash: await bcrypt.hash(newPassword, BCRYPT_COST),
        reset_code_hash: null,
        reset_expires_at: null,
        reset_attempts: 0,
    }).eq('id', user.id);
    if (error) throw new Error('Şifre güncellenemedi.');

    // Şifre değişti: çalınmış olabilecek eski oturumlar dahil hepsini kapat
    await supabase.from('sessions').delete().eq('user_id', user.id);
    console.log(`🔑 Şifre sıfırlandı: ${user.id}`);
  }

  // TOKEN DOĞRULAMA: Token geçerli mi kontrol et (30 günden eski oturumlar geçersiz)
  async verifyToken(token: string): Promise<{ userId: string; isAdmin: boolean } | null> {
    // Eski biçim (düz UUID) token'lar da burada elenir: o oturumlar bir kez yeniden giriş ister
    if (!isSessionToken(token)) return null;
    const key = sessionKey(token);

    const { data: sessionDoc } = await supabase
        .from('sessions')
        .select('user_id, created_at')
        .eq('token', key)
        .single();

    if (!sessionDoc) return null;
    if (Date.now() - new Date(sessionDoc.created_at).getTime() > SESSION_TTL_MS) {
        await supabase.from('sessions').delete().eq('token', key);
        return null;
    }

    const { data: userDoc } = await supabase
        .from('profiles')
        .select('is_admin')
        .eq('id', sessionDoc.user_id)
        .single();
        
    if (!userDoc) return null;

    return { userId: sessionDoc.user_id, isAdmin: userDoc.is_admin || false };
  }

  // PROFİL: Kullanıcı bilgilerini getir
  async getUserProfile(userId: string): Promise<UserProfile | null> {
    const { data: d, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();
        
    if (error || !d) return null;

    return {
      id: d.id,
      username: d.display_name || d.username,
      isAdmin: d.is_admin || false,
      gamesPlayed: d.games_played || 0,
      gamesWon: d.games_won || 0,
      totalVP: d.total_vp || 0,
      totalPlaytimeMinutes: d.total_playtime_minutes || 0,
      createdAt: new Date(d.created_at).getTime(),
      sikke: d.sikke || 0,
      equippedBuilding: d.equipped_building || 'default',
      equippedAvatar: d.equipped_avatar || 'default',
      emailVerified: !!d.email_verified_at,
      awardGaddar: d.award_gaddar || 0,
      awardSanssiz: d.award_sanssiz || 0,
      awardBorsa: d.award_borsa || 0
    };
  }

  // ADMİN YAPMA/KALDIRMA: Sadece adminler çağırabilir
  async setAdmin(requesterId: string, targetUserId: string, makeAdmin: boolean): Promise<string> {
    const { data: requester } = await supabase.from('profiles').select('is_admin').eq('id', requesterId).single();
    
    if (!requester || !requester.is_admin) {
      throw new Error('Bu işlem için admin yetkisi gerekli!');
    }

    const { data: target, error } = await supabase.from('profiles').select('display_name, username').eq('id', targetUserId).single();
    if (error || !target) throw new Error('Hedef kullanıcı bulunamadı!');

    await supabase.from('profiles').update({ is_admin: makeAdmin }).eq('id', targetUserId);
    
    const targetName = target.display_name || target.username;
    return makeAdmin
      ? `${targetName} artık Admin! ⭐`
      : `${targetName} admin olmaktan çıkarıldı.`;
  }

  // KULLANICI ARA: İsme göre arama (admin paneli için)
  async searchUsers(query: string): Promise<UserProfile[]> {
    const { data: docs } = await supabase
        .from('profiles')
        .select('*')
        .ilike('username', `${query.toLowerCase()}%`)
        .limit(10);
        
    if (!docs) return [];

    return docs.map((d: any) => ({
        id: d.id,
        username: d.display_name || d.username,
        isAdmin: d.is_admin || false,
        gamesPlayed: d.games_played || 0,
        gamesWon: d.games_won || 0,
        totalVP: d.total_vp || 0,
        totalPlaytimeMinutes: d.total_playtime_minutes || 0,
        createdAt: new Date(d.created_at).getTime(),
        sikke: d.sikke || 0,
        equippedBuilding: d.equipped_building || 'default',
        equippedAvatar: d.equipped_avatar || 'default'
    }));
  }

  // İSTATİSTİK GÜNCELLE (Supabase rpc veya iki sorgu)
  async updateStats(userId: string, won: boolean, vp: number, playtimeMinutes: number, awards?: {gaddar: boolean, sanssiz: boolean, borsa: boolean}): Promise<void> {
    if (!userId || userId.trim() === '') {
      console.warn("⚠️ updateStats: userId boş, güncelleme yapılmadı.");
      return;
    }

    const { data: d, error: selectError } = await supabase.from('profiles').select('games_played, games_won, total_vp, total_playtime_minutes, sikke, award_gaddar, award_sanssiz, award_borsa').eq('id', userId).single();
    if (selectError) {
      console.error(`❌ updateStats SELECT hatası (${userId}):`, selectError.message);
      return;
    }
    if (!d) return;
    
    const sikkeEarned = won ? 10 : 2;

    const { error: updateError } = await supabase.from('profiles').update({
        games_played: (d.games_played || 0) + 1,
        games_won: (d.games_won || 0) + (won ? 1 : 0),
        total_vp: (d.total_vp || 0) + vp,
        total_playtime_minutes: (d.total_playtime_minutes || 0) + playtimeMinutes,
        sikke: (d.sikke || 0) + sikkeEarned,
        award_gaddar: (d.award_gaddar || 0) + (awards?.gaddar ? 1 : 0),
        award_sanssiz: (d.award_sanssiz || 0) + (awards?.sanssiz ? 1 : 0),
        award_borsa: (d.award_borsa || 0) + (awards?.borsa ? 1 : 0)
    }).eq('id', userId);

    if (updateError) {
      console.error(`❌ updateStats UPDATE hatası (${userId}):`, updateError.message);
    }
  }

  // ÇIKIŞ
  async logout(token: string): Promise<void> {
    if (!isSessionToken(token)) return;
    await supabase.from('sessions').delete().eq('token', sessionKey(token));
  }
}
