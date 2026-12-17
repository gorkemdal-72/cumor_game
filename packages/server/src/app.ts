import express, { Request, Response, NextFunction } from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { RoomManager } from './game/RoomManager.js';
import { GameStatus, COSMETICS_CATALOG } from '@cumor/shared';
import { AuthManager } from './auth/AuthManager.js';
import { HistoryManager } from './auth/HistoryManager.js';
import { SocialManager, UUID_RE } from './auth/SocialManager.js';

// Supabase başlat (import sırası önemli — ilk bu çalışmalı)
import './supabase.js';

const app = express();
app.set('trust proxy', 1); // Railway proxy desteği (önemli)
// Sadece kendi sitemiz: CLIENT_ORIGIN=https://alanadi.com (virgülle birden fazla). Tanımsızsa herkese açık kalır.
const allowedOrigins = process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',').map(s => s.trim()) : '*';
app.use(cors({ origin: allowedOrigins }));
app.use(express.json()); // REST body parsing

console.log('🏁 Server process starting...');
console.log('📝 ENV PORT value:', process.env.PORT);

const authManager = new AuthManager();
const historyManager = new HistoryManager();
const socialManager = new SocialManager();

app.get('/', (req, res) => {
  res.send('Server is running! 🚀');
});

app.get('/health', (req, res) => {
  res.status(200).send('OK');
});

// ======== DENEME SINIRI (brute force engeli) ========
// shortcut: bellek içi sayaç, tek sunucu instance'ı için yeterli; birden fazla instance olursa paylaşımlı (Redis) limiter'a geç
const attempts = new Map<string, { count: number; resetAt: number }>();
setInterval(() => { const now = Date.now(); for (const [k, v] of attempts) if (v.resetAt < now) attempts.delete(k); }, 10 * 60 * 1000);

const TOO_MANY = { success: false, message: 'Çok fazla deneme yaptınız, birkaç dakika sonra tekrar deneyin.' };

// true: bu anahtar için sınır aşıldı
function overLimit(key: string, max: number, windowMs: number) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  return ++entry.count > max;
}

function rateLimit(max: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) =>
    overLimit(`${req.path}:${req.ip}`, max, windowMs) ? res.status(429).json(TOO_MANY) : next();
}

// Authorization: Bearer <token> başlığından kullanıcıyı çöz
async function authFromHeader(req: Request) {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  return token ? authManager.verifyToken(token) : null;
}

// ======== REST API: HESAP SİSTEMİ ========

// KAYIT
app.post('/api/register', rateLimit(5, 60 * 60 * 1000), async (req, res) => {
  try {
    const { username, password, email, ref } = req.body;
    const result = await authManager.register(username, password, email, ref);
    res.json({ success: true, ...result });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

// GİRİŞ
app.post('/api/login', rateLimit(10, 15 * 60 * 1000), async (req, res) => {
  try {
    const { username, password } = req.body;
    // IP sınırına ek olarak hesap başına sınır: farklı IP'lerden tek hesaba şifre denemesi
    if (typeof username === 'string' && overLimit(`login-account:${username.trim().toLowerCase()}`, 20, 15 * 60 * 1000)) {
      return res.status(429).json(TOO_MANY);
    }
    const result = await authManager.login(username, password);
    res.json({ success: true, ...result });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

// ŞİFREMİ UNUTTUM 1/2: kod gönder. Cevap her zaman aynı (hangi e-postaların kayıtlı olduğu öğrenilemesin)
app.post('/api/forgot', rateLimit(5, 15 * 60 * 1000), async (req, res) => {
  if (!process.env.BREVO_API_KEY) {
    return res.status(503).json({ success: false, message: 'Şifre sıfırlama şu an kullanılamıyor. Lütfen bir admin ile iletişime geç.' });
  }
  try {
    await authManager.requestPasswordReset(req.body?.identifier);
  } catch (e: any) {
    console.error('Şifre sıfırlama kodu gönderilemedi:', e?.message || e);
  }
  // Aynı hesaba dakikada bir kod gider (e-postayla isteyip hemen kullanıcı adıyla tekrar istemek de buna girer); kullanıcıya söyle
  res.json({ success: true, message: 'Bu bilgilerle kayıtlı bir hesap varsa e-postasına 6 haneli kod gönderdik. Gelen kutunu (ve spam klasörünü) kontrol et. Son 1 dakika içinde zaten kod istediysen yeni kod gönderilmez; önceki e-postadaki kodu kullan.' });
});

// ŞİFREMİ UNUTTUM 2/2: kod + yeni şifre
app.post('/api/reset-password', rateLimit(10, 15 * 60 * 1000), async (req, res) => {
  try {
    const { identifier, code, newPassword } = req.body || {};
    await authManager.resetPassword(identifier, code, newPassword);
    res.json({ success: true, message: 'Şifren değişti! Yeni şifrenle giriş yapabilirsin.' });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

// ÇIKIŞ: Token'ı sunucuda da geçersiz kıl
app.post('/api/logout', async (req, res) => {
  const token = req.header('authorization')?.replace(/^Bearer\s+/i, '');
  if (token) await authManager.logout(token).catch(e => console.error('Logout error:', e));
  res.json({ success: true });
});

// E-POSTA DOĞRULAMA (giriş yapmış kullanıcı; sikke satın almadan önce zorunlu)
app.post('/api/verify-email/send', rateLimit(5, 15 * 60 * 1000), async (req, res) => {
  try {
    const me = await authFromHeader(req);
    if (!me) return res.status(401).json({ success: false, message: 'Giriş yapmalısınız' });
    await authManager.requestEmailVerification(me.userId);
    res.json({ success: true, message: 'Doğrulama kodu e-postana gönderildi. Kod 15 dakika geçerli.' });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

app.post('/api/verify-email', rateLimit(10, 15 * 60 * 1000), async (req, res) => {
  try {
    const me = await authFromHeader(req);
    if (!me) return res.status(401).json({ success: false, message: 'Giriş yapmalısınız' });
    await authManager.verifyEmail(me.userId, req.body?.code);
    res.json({ success: true, message: 'E-postan doğrulandı.' });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

// PROFİL (gizlilik kontrollü: giriş zorunlu; görülemeyen profilde sadece ad + ilişki döner)
app.get('/api/profile/:userId', async (req, res) => {
  try {
    const viewer = await authFromHeader(req);
    if (!viewer) return res.status(401).json({ success: false, message: 'Giriş yapmalısınız' });
    const access = await socialManager.access(viewer.userId, req.params.userId);
    if (!access) return res.status(404).json({ success: false, message: 'Kullanıcı bulunamadı' });

    let profile = null;
    if (access.canView) {
      const full = await authManager.getUserProfile(req.params.userId);
      // Sikke bakiyesi sadece sahibine görünür
      profile = full && access.relation !== 'self' ? { ...full, sikke: undefined } : full;
    }
    res.json({ success: true, access, profile });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

// OYUN GEÇMİŞİ (profille aynı gizlilik kuralı)
app.get('/api/history/:userId', async (req, res) => {
  try {
    const viewer = await authFromHeader(req);
    if (!viewer) return res.status(401).json({ success: false, message: 'Giriş yapmalısınız' });
    const access = await socialManager.access(viewer.userId, req.params.userId);
    if (!access) return res.status(404).json({ success: false, message: 'Kullanıcı bulunamadı' });
    if (!access.canView) return res.status(403).json({ success: false, message: 'Bu profil gizli' });
    const history = await historyManager.getUserHistory(req.params.userId);
    res.json({ success: true, history });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// ======== SOSYAL: OYUNCU ARAMA, ARKADAŞLIK, GİZLİLİK ========
// Hepsi giriş ister; route'lar aynı kalıbı kullanır
const social = (handler: (userId: string, req: Request) => Promise<any>) => async (req: Request, res: Response) => {
  try {
    const me = await authFromHeader(req);
    if (!me) return res.status(401).json({ success: false, message: 'Giriş yapmalısınız' });
    res.json({ success: true, ...(await handler(me.userId, req)) });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
};

app.get('/api/users/search', social(async (_me, req) => ({ users: await socialManager.searchUsers(String(req.query.q || '')) })));
app.get('/api/friends', social(async me => socialManager.list(me)));
app.post('/api/friends/request', social(async (me, req) => ({ message: await socialManager.sendRequest(me, req.body?.userId) })));
app.post('/api/friends/respond', social(async (me, req) => ({ message: await socialManager.respond(me, req.body?.userId, req.body?.accept === true) })));
app.post('/api/friends/remove', social(async (me, req) => ({ message: await socialManager.remove(me, req.body?.userId) })));
app.post('/api/profile/visibility', social(async (me, req) => {
  await socialManager.setVisibility(me, req.body?.visibility);
  return { message: 'Profil görünürlüğü güncellendi.' };
}));

// ADMİN YAP/KALDIR
app.post('/api/set-admin', async (req, res) => {
  try {
    const { token, targetUserId, makeAdmin } = req.body;
    const auth = await authManager.verifyToken(token);
    if (!auth) return res.status(401).json({ success: false, message: 'Geçersiz token' });
    const msg = await authManager.setAdmin(auth.userId, targetUserId, makeAdmin);
    res.json({ success: true, message: msg });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

// KULLANICI ARA (admin paneli için)
app.get('/api/search-users', async (req, res) => {
  try {
    const auth = await authFromHeader(req);
    if (!auth?.isAdmin) return res.status(403).json({ success: false, message: 'Admin yetkisi gerekli' });
    const query = ((req.query.q as string) || '').replace(/[%_]/g, ''); // LIKE joker karakterlerini temizle
    const users = await authManager.searchUsers(query);
    res.json({ success: true, users });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// ======== MAĞAZA (STORE) ========
import { supabase } from './supabase.js';

app.get('/api/store/catalog', (req, res) => {
  res.json({ success: true, catalog: COSMETICS_CATALOG });
});

app.get('/api/user/cosmetics/:userId', async (req, res) => {
  try {
    const { data, error } = await supabase.from('user_cosmetics').select('cosmetic_id').eq('user_id', req.params.userId);
    if (error) throw error;
    const ownedIds = data.map(d => d.cosmetic_id);
    res.json({ success: true, ownedIds });
  } catch (e: any) {
    res.status(500).json({ success: false, message: e.message });
  }
});

app.post('/api/store/buy', async (req, res) => {
  try {
    const { token, cosmeticId } = req.body;
    const auth = await authManager.verifyToken(token);
    if (!auth) return res.status(401).json({ success: false, message: 'Geçersiz token' });

    const item = COSMETICS_CATALOG.find(c => c.id === cosmeticId);
    if (!item) throw new Error("Eşya bulunamadı");

    if (item.price === 0) throw new Error("Ücretsiz eşya satın alınamaz.");

    // Bakiye kontrolü + düşme + eşya ekleme tek transaction'da (supabase_security.sql → buy_cosmetic)
    const { error: buyError } = await supabase.rpc('buy_cosmetic', {
      p_user_id: auth.userId,
      p_cosmetic_id: item.id,
      p_cosmetic_type: item.type,
      p_price: auth.isAdmin ? 0 : item.price // Admin: sınırsız sikke, her şey ücretsiz
    });
    if (buyError) throw new Error(buyError.message || "Satın alma başarısız.");

    res.json({ success: true, message: 'Satın alma başarılı!' });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

app.post('/api/user/equip', async (req, res) => {
  try {
    const { token, cosmeticId, type } = req.body;
    const auth = await authManager.verifyToken(token);
    if (!auth) return res.status(401).json({ success: false, message: 'Geçersiz token' });

    // Tür katalogdan doğrulanır (istemcinin gönderdiği type'a güvenme)
    const item = COSMETICS_CATALOG.find(c => c.id === cosmeticId && c.type === type);
    if (!item) throw new Error("Eşya bulunamadı");
    if (item.price > 0) {
       const { data: existing } = await supabase.from('user_cosmetics').select('id').eq('user_id', auth.userId).eq('cosmetic_id', cosmeticId).maybeSingle();
       if (!existing) throw new Error("Bu eşyaya sahip değilsiniz!");
    }

    const column = type === 'building' ? 'equipped_building' : type === 'avatar' ? 'equipped_avatar' : null;
    if (column) {
       const { error } = await supabase.from('profiles').update({ [column]: cosmeticId }).eq('id', auth.userId);
       if (error) {
         console.error('equip:', error.message);
         // Sütun yoksa migration çalıştırılmamıştır (supabase_avatars.sql)
         throw new Error(error.message.includes(column) ? `Veritabanında ${column} sütunu yok (yönetici supabase_avatars.sql çalıştırmalı).` : "Kuşanma başarısız!");
       }
    }

    res.json({ success: true, message: 'Tasarım kuşanıldı!' });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

// ADMİN: Kullanıcıya sikke hediye et (supabase_admin_sikke.sql → add_sikke)
app.post('/api/admin/give-sikke', async (req, res) => {
  try {
    const { token, targetUserId, amount } = req.body;
    const auth = await authManager.verifyToken(token);
    if (!auth?.isAdmin) return res.status(403).json({ success: false, message: 'Admin yetkisi gerekli' });
    if (typeof targetUserId !== 'string' || !targetUserId) throw new Error('Kullanıcı seçilmedi.');
    if (!Number.isInteger(amount) || amount < 1 || amount > 100000) throw new Error('Miktar 1 ile 100000 arasında tam sayı olmalı.');

    const { data: newBalance, error } = await supabase.rpc('add_sikke', { p_user_id: targetUserId, p_amount: amount });
    if (error) throw new Error(error.message);
    res.json({ success: true, message: `${amount} sikke gönderildi! Yeni bakiye: ${newBalance}`, newBalance });
  } catch (e: any) {
    res.status(400).json({ success: false, message: e.message });
  }
});

// ======== SOCKET.IO ========

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: false
  }
});

const rooms = new Map<string, RoomManager>();
const playerRoomMap = new Map<string, string>(); // socketId -> roomId
const userSocketMap = new Map<string, string>();  // userId -> socketId
const socketUserMap = new Map<string, { userId: string; isAdmin: boolean }>(); // socketId -> user info

// Disconnect timeout'ları (5 dk sonra oyundan kaldır)
const disconnectTimers = new Map<string, NodeJS.Timeout>(); // userId -> timer

// OYUN BİTİŞİ: sonucu ve istatistikleri bir kez kaydet (end_turn ve kopma sonrası otomatik tur bitişi kullanır)
async function saveIfFinished(room: RoomManager) {
  const gameState = room.getGameState();
  if (gameState.status !== GameStatus.FINISHED || (room as any).isSaved) return;
  (room as any).isSaved = true; // Sadece bir kez kaydetmek için
  const durationMinutes = Math.floor((Date.now() - room.gameStartTime) / 60000) || 1; // En az 1 dk
  
  const playersForHistory = gameState.players.map(p => ({
      userId: p.userId || undefined, 
      username: p.name,
      color: p.color,
      vp: p.victoryPoints || 0,
      isWinner: p.id === gameState.winnerId,
      gameStats: p.gameStats || { sabotagesUsed: 0, robbedByTaxCollector: 0, tradesMade: 0 },
      awards: { gaddar: false, sanssiz: false, borsa: false }
  }));

  // Ödülleri hesapla
  let maxSabotage = 0, maxRobbed = 0, maxTrades = 0;
  for (const p of playersForHistory) {
      if (p.gameStats.sabotagesUsed > maxSabotage) maxSabotage = p.gameStats.sabotagesUsed;
      if (p.gameStats.robbedByTaxCollector > maxRobbed) maxRobbed = p.gameStats.robbedByTaxCollector;
      if (p.gameStats.tradesMade > maxTrades) maxTrades = p.gameStats.tradesMade;
  }

  for (const p of playersForHistory) {
      if (maxSabotage > 0 && p.gameStats.sabotagesUsed === maxSabotage) p.awards.gaddar = true;
      if (maxRobbed > 0 && p.gameStats.robbedByTaxCollector === maxRobbed) p.awards.sanssiz = true;
      if (maxTrades > 0 && p.gameStats.tradesMade === maxTrades) p.awards.borsa = true;
  }

  const winner = gameState.players.find(p => p.id === gameState.winnerId);
  
  // Giriş yapmış oyuncuları filtrele
  const loggedInPlayers = playersForHistory.filter(p => p.userId);
  
  if (winner) {
      // 1) Oyun geçmişini kaydet (bağımsız try-catch, hata olursa istatistikleri engellemez)
      try {
          if (loggedInPlayers.length > 0) {
              await historyManager.saveGameResult(
                  room.name,
                  loggedInPlayers as any,
                  winner.userId || null, // Misafir kazanan: winner_id null (kolon nullable)
                  winner.name,
                  durationMinutes
              );
          }
      } catch (historyErr: any) {
          console.error("❌ Oyun geçmişi kayıt hatası:", historyErr?.message || historyErr);
      }

      // 2) Her oyuncunun profil istatistiklerini güncelle (bağımsız, yukarıdaki hatadan etkilenmez)
      for (const p of loggedInPlayers) {
          try {
              await authManager.updateStats(p.userId!, p.isWinner, p.vp, durationMinutes, p.awards);
              console.log(`📊 İstatistik güncellendi: ${p.username} (VP: ${p.vp}, Kazandı: ${p.isWinner})`);
          } catch (statsErr: any) {
              console.error(`❌ İstatistik güncelleme hatası (${p.username}):`, statsErr?.message || statsErr);
          }
      }

      // 3) Davetle gelen oyuncu ilk oyununu bitirdiyse ikisine de sikke (bir kez verilir)
      for (const p of loggedInPlayers) {
          const reward = await authManager.grantReferralReward(p.userId!);
          if (!reward) continue;
          const mySock = userSocketMap.get(p.userId!), inviterSock = userSocketMap.get(reward.inviterId);
          if (mySock) io.to(mySock).emit('system_alert', { message: `🎁 Davet ödülü: ilk oyununu bitirdin, ${reward.amount} sikke kazandın! Seni davet eden arkadaşın da kazandı.` });
          if (inviterSock && reward.inviterPaid) io.to(inviterSock).emit('system_alert', { message: `🎁 Davet ettiğin ${p.username} ilk oyununu bitirdi: ${reward.amount} sikke kazandın!` });
      }
  }
}

// Oylama veya zaman aşımıyla biten oyun: kaydet, herkese gönder, düşmüş oyuncuları bitmiş odadan temizle
function finishGameAndCleanup(roomId: string, room: RoomManager) {
  io.to(roomId).emit('game_state_update', room.getGameState());
  saveIfFinished(room)
    .catch(e => console.error('Kayıt hatası:', e))
    .finally(() => {
      for (const p of room.getGameState().players.filter(p => p.disconnected)) room.removePlayer(p.id);
      if (room.isEmpty()) rooms.delete(roomId);
      io.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));
    });
}

// Token doğrulama middleware'de: connection handler'ı async olursa, doğrulama sürerken gelen eventler (reconnect_to_game) kaybolur
io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token as string;
  socket.data.auth = null;
  // Misafir anahtarı: tarayıcının ürettiği UUID; sadece kendi koltuğuna geri dönmeye yarar (hesapla karışmaz)
  const guestId = socket.handshake.auth?.guestId;
  socket.data.guestId = typeof guestId === 'string' && UUID_RE.test(guestId) ? guestId : null;
  if (token) {
    try {
      socket.data.auth = await authManager.verifyToken(token);
    } catch (e) {
      console.error('Auth error:', e);
    }
  }
  next();
});

io.on('connection', (socket) => {
  console.log(`🔌 Yeni bağlantı: ${socket.id}`);

  const authInfo: { userId: string; isAdmin: boolean } | null = socket.data.auth;
  const guestId: string | null = authInfo ? null : socket.data.guestId;

  if (authInfo) {
    userSocketMap.set(authInfo.userId, socket.id);
    socketUserMap.set(socket.id, authInfo);
    console.log(`✅ Auth: ${authInfo.userId} (admin: ${authInfo.isAdmin})`);
  }
  const reconnectKey = authInfo?.userId ?? guestId;
  if (reconnectKey) {
    // Reconnect timer varsa iptal et
    const timer = disconnectTimers.get(reconnectKey);
    if (timer) {
      clearTimeout(timer);
      disconnectTimers.delete(reconnectKey);
      console.log(`⏱️ Disconnect timer iptal: ${reconnectKey}`);
    }
  }

  // Auth bilgisini client'a gönder
  socket.emit('auth_info', authInfo ? { userId: authInfo.userId, isAdmin: authInfo.isAdmin } : null);
  socket.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));

  // RECONNECT: Sayfa yenileme sonrası eski oyuna geri bağlan
  socket.on('reconnect_to_game', async () => {
    if (!authInfo && !guestId) return socket.emit('no_active_game');

    // userId (veya misafir anahtarı) ile aktif oda bul
    for (const [roomId, room] of rooms) {
      if (room.getGameState().status === GameStatus.FINISHED) continue; // Bitmiş oyuna geri sokma
      const player = authInfo ? room.findPlayerByUserId(authInfo.userId) : room.findPlayerByGuestId(guestId!);
      if (player) {
        // Eski socket'ten yeni socket'e geç
        const reconnected = authInfo ? room.reconnectPlayer(authInfo.userId, socket.id) : room.reconnectGuest(guestId!, socket.id);
        if (reconnected) {
          playerRoomMap.set(socket.id, roomId);
          socket.join(roomId);
          socket.emit('join_success');
          socket.emit('reconnected', { roomId });
          io.to(roomId).emit('game_state_update', room.getGameState());
          io.to(roomId).emit('system_alert', { message: `${player.name} geri bağlandı! 🔄` });
          console.log(`🔄 Reconnect başarılı: ${player.name} → oda ${roomId}`);
          return;
        }
      }
    }
    // Oyun bulunamadıysa bildir
    socket.emit('no_active_game');
  });

  socket.on('create_room', async (data) => {
    try {
      const roomId = Math.random().toString(36).substr(2, 9);
      const newRoom = new RoomManager(roomId, data.roomName, data.password);
      
      let equippedBuilding = 'default', equippedAvatar = 'default';
      if (authInfo?.userId) {
          const profile = await authManager.getUserProfile(authInfo.userId);
          if (profile) ({ equippedBuilding, equippedAvatar } = profile);
      }

      const colorNotice = newRoom.addPlayer(socket.id, data.playerName, data.playerColor, authInfo?.userId, equippedBuilding, equippedAvatar, guestId ?? undefined);
      rooms.set(roomId, newRoom);
      playerRoomMap.set(socket.id, roomId);
      socket.join(roomId);
      socket.emit('join_success');
      io.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));
      io.to(roomId).emit('game_state_update', newRoom.getGameState());
      if (colorNotice) socket.emit('color_notice', { message: colorNotice });
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('join_room', async (data) => {
    try {
      const room = rooms.get(data.roomId);
      if (!room) throw new Error("Oda bulunamadı!");
      if (room.isBanned(socket.id) || (reconnectKey && room.isBanned(reconnectKey))) throw new Error("Bu odadan atıldınız!");

      // RECONNECT KONTROLÜ: Kullanıcı zaten odada mı? (authInfo.userId ile kontrol)
      if (reconnectKey) {
        const existingPlayer = authInfo ? room.findPlayerByUserId(authInfo.userId) : room.findPlayerByGuestId(guestId!);
        if (existingPlayer) {
          // Evet, kullanıcı zaten var -> Reconnect yap
          const reconnected = authInfo ? room.reconnectPlayer(authInfo.userId, socket.id) : room.reconnectGuest(guestId!, socket.id);
          if (reconnected) {
            playerRoomMap.set(socket.id, data.roomId);
            socket.join(data.roomId);
            socket.emit('join_success');
            socket.emit('reconnected', { roomId: data.roomId });
            io.to(data.roomId).emit('game_state_update', room.getGameState());
            io.to(data.roomId).emit('system_alert', { message: `${existingPlayer.name} geri bağlandı! 🔄` });
            return; // Normal join işlemini atla
          }
        }
      }

      if (room.password && room.password !== data.password) throw new Error("Yanlış şifre!");

      // Normal Join
      let equippedBuilding = 'default', equippedAvatar = 'default';
      if (authInfo?.userId) {
          const profile = await authManager.getUserProfile(authInfo.userId);
          if (profile) ({ equippedBuilding, equippedAvatar } = profile);
      }

      const colorNotice = room.addPlayer(socket.id, data.playerName, data.playerColor, authInfo?.userId, equippedBuilding, equippedAvatar, guestId ?? undefined);
      playerRoomMap.set(socket.id, data.roomId);
      socket.join(data.roomId);
      socket.emit('join_success');
      io.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));
      io.to(data.roomId).emit('game_state_update', room.getGameState());
      if (colorNotice) socket.emit('color_notice', { message: colorNotice });
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // BEKLEME ODASINDA RENK DEĞİŞTİRME (oyun başlayınca reddedilir)
  socket.on('change_color', (data: { color: unknown }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      const room = roomId ? rooms.get(roomId) : undefined;
      if (!room) return;
      room.changeColor(socket.id, data?.color);
      io.to(roomId!).emit('game_state_update', room.getGameState());
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // DÜŞEN OYUNCU OYLAMASI: { end: true } = oyunu bitir, { end: false } = beklemeye devam
  socket.on('vote_end_game', (data: { end: boolean }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      const room = roomId ? rooms.get(roomId) : undefined;
      if (!roomId || !room) return;
      const ended = room.castDisconnectVote(socket.id, data?.end === true);
      if (ended) {
        io.to(roomId).emit('system_alert', { message: '🗳️ Oylama sonucu oyun bitirildi. En yüksek puanlı oyuncu kazandı.' });
        finishGameAndCleanup(roomId, room);
      } else {
        io.to(roomId).emit('game_state_update', room.getGameState());
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // ODADAN AYRIL (Lobide veya oyun bittikten sonra)
  socket.on('leave_room', () => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        const status = room.getGameState().status;
        if (status !== GameStatus.LOBBY && status !== GameStatus.FINISHED) throw new Error("Oyun sürerken odadan ayrılamazsın!");
        room.removePlayer(socket.id);
        if (room.isEmpty()) rooms.delete(roomId);
        else io.to(roomId).emit('game_state_update', room.getGameState());
      }
      socket.leave(roomId);
      playerRoomMap.delete(socket.id);
      io.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // ODAYI KAPAT (Sadece Host)
  socket.on('close_room', () => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        if (room.getGameState().hostId !== socket.id) throw new Error("Sadece oda sahibi odayı kapatabilir!");

        // Odadaki herkese bildir ve lobiye at
        io.to(roomId).emit('room_closed', { message: "Oda sahibi odayı kapattı." });
        io.to(roomId).emit('game_state_update', { ...room.getGameState(), status: GameStatus.LOBBY }); // Garanti olsun

        // Socket odalarından çıkar (istemci tarafı da sayfayı yenilemeli veya lobiye dönmeli)
        const socketsInRoom = io.sockets.adapter.rooms.get(roomId);
        if (socketsInRoom) {
          for (const sId of socketsInRoom) {
            const s = io.sockets.sockets.get(sId);
            if (s) {
              s.leave(roomId);
              playerRoomMap.delete(sId);
            }
          }
        }

        rooms.delete(roomId);
        io.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));
        console.log(`🗑️ Oda kapatıldı: ${roomId}`);
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('start_game', () => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        const message = room.startGame(socket.id);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
        io.to(room.getRoomInfo().id).emit('system_alert', { message });
        io.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('build_settlement', (coords: { q: number, r: number, vertexIndex: number }) => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) { room.buildSettlement(socket.id, coords); io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState()); }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // YENİ: ŞEHİR KURMA LISTENER
  socket.on('upgrade_to_city', (coords: { q: number, r: number, vertexIndex: number }) => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        room.upgradeSettlement(socket.id, coords);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
      }
    } catch (e: any) {
      socket.emit('error_message', { message: e.message });
    }
  });

  // 1. Hırsız Taşıma İsteği
  socket.on('move_robber', (coords: { q: number, r: number }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        const victims = room.moveRobber(socket.id, coords);
        io.to(roomId).emit('game_state_update', room.getGameState());
        if (victims.length === 0) {
          io.to(roomId).emit('system_alert', { message: "Vergi Memuru yerleşti ama ceza kesecek kimse yok." });
        } else {
          socket.emit('robber_victims', { victims });
        }
      }
    } catch (e: any) {
      socket.emit('error_message', { message: e.message });
    }
  });

  // 2. Kurban Seçimi ve Soygun
  socket.on('rob_player', (data: { victimId: string }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        const result = room.robPlayer(socket.id, data.victimId);
        io.to(roomId).emit('game_state_update', room.getGameState());
        socket.emit('system_alert', { message: `Başarılı! ${result.victimName}'den ${result.stolenMessage} el koydun.` });
        socket.broadcast.to(roomId).emit('system_alert', { message: `${result.thiefName}, Vergi Memuru ile ${result.victimName} oyuncusuna ${result.stolenMessage} ceza kesti!` });
      }
    } catch (e: any) {
      socket.emit('error_message', { message: e.message });
    }
  });

  socket.on('buy_card', () => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        room.buyDevelopmentCard(socket.id);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
        socket.emit('system_alert', { message: "🃏 Gelişim kartı aldın! Bir sonraki turunda oynayabilirsin (Zafer Puanı kartı gizli sayılır, rakipler görmez)." });
      }
    } catch (e: any) {
      socket.emit('error_message', { message: e.message });
    }
  });

  // KART OYNAMA
  socket.on('play_card', (data: { cardType: any, targetResource?: any }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        const message = room.playDevelopmentCard(socket.id, data.cardType, data.targetResource);
        io.to(roomId).emit('game_state_update', room.getGameState());
        if (message) {
          socket.emit('system_alert', { message });
          const playerName = room.getGameState().players.find(p => p.id === socket.id)?.name || 'Bir oyuncu';
          socket.broadcast.to(roomId).emit('system_alert', { message: `${playerName}, ${data.cardType} kartını oynadı!` });
        }
      }
    } catch (e: any) {
      socket.emit('error_message', { message: e.message });
    }
  });

  socket.on('sabotage_road', (coords: { q: number, r: number, edgeIndex: number }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        room.sabotageRoad(socket.id, coords);
        io.to(roomId).emit('game_state_update', room.getGameState());
        io.to(roomId).emit('system_alert', { message: "BİR YOL SABOTE EDİLDİ! 🚧🔥" });
      }
    } catch (e: any) {
      socket.emit('error_message', { message: e.message });
    }
  });

  // ENKAZ TAMİR
  socket.on('repair_debris', (coords: { q: number, r: number, edgeIndex: number }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        room.repairDebris(socket.id, coords);
        io.to(roomId).emit('game_state_update', room.getGameState());
        io.to(roomId).emit('system_alert', { message: "Enkaz temizlendi ve yol yeniden inşa edildi! 🔧" });
      }
    } catch (e: any) {
      socket.emit('error_message', { message: e.message });
    }
  });

  socket.on('build_road', (coords) => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) { room.buildRoad(socket.id, coords); io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState()); }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('roll_dice', () => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        const result = room.rollDice(socket.id);
        io.to(room.getRoomInfo().id).emit('dice_result', result);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('end_turn', async () => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        room.endTurn(socket.id);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
        await saveIfFinished(room);
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // --- TİCARET HANDLERS ---
  socket.on('trade_with_bank', (data) => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        const msg = room.tradeWithBank(socket.id, data.resource);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
        socket.emit('system_alert', { message: msg });
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('buy_black_market', (data) => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        const msg = room.buyFromBlackMarket(socket.id, data.resource);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
        socket.emit('system_alert', { message: msg });
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('buy_victory_point', () => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        const msg = room.buyVictoryPoint(socket.id);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
        io.to(room.getRoomInfo().id).emit('system_alert', { message: msg });
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // DISCONNECT: Oyundan atma yerine "disconnected" işaretle
  socket.on('disconnect', () => {
    const roomId = playerRoomMap.get(socket.id);
    const userInfo = socketUserMap.get(socket.id);

    if (roomId) {
      const room = rooms.get(roomId);
      if (room) {
        const name = room.getGameState().players.find(p => p.id === socket.id)?.name || 'Bir oyuncu';
        const wasRemoved = room.disconnectPlayer(socket.id);

        if (wasRemoved) {
          // Lobide: normal sil
          if (room.isEmpty()) rooms.delete(roomId);
          else {
            io.to(roomId).emit('game_state_update', room.getGameState());
            io.to(roomId).emit('system_alert', { message: `${name} odadan ayrıldı.` });
          }
        } else {
          // Oyunda: sıra geçmez, oyun bekler. Bağlı oyuncular "bitir" oylayabilir; 5 dk içinde dönmezse oyun biter
          io.to(roomId).emit('game_state_update', room.getGameState());
          io.to(roomId).emit('system_alert', { message: `🔌 ${name} oyundan düştü. 5 dk içinde dönmezse oyun biter ve en yüksek puanlı kazanır. İsterseniz oylamayla hemen bitirebilirsiniz.` });

          const timerKey = reconnectKey || socket.id; // Anahtarsız (eski istemci) misafir geri dönemez ama oylama/süre yine işler
          const timer = setTimeout(() => {
            disconnectTimers.delete(timerKey);
            const currentRoom = rooms.get(roomId);
            if (!currentRoom) return;
            const state = currentRoom.getGameState();
            const stillGone = state.players.some(p => p.disconnected);
            if (!stillGone || state.status === GameStatus.FINISHED || state.status === GameStatus.LOBBY) return;
            currentRoom.endGameByHighestScore('timeout');
            io.to(roomId).emit('system_alert', { message: `⏱️ ${name} 5 dakika içinde dönmedi. Oyun bitti, en yüksek puanlı oyuncu kazandı.` });
            finishGameAndCleanup(roomId, currentRoom);
          }, RoomManager.DISCONNECT_TIMEOUT_MS);
          disconnectTimers.set(timerKey, timer);
        }
        io.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));
      }
      playerRoomMap.delete(socket.id);
    }

    // Cleanup socket maps
    if (userInfo) {
      socketUserMap.delete(socket.id);
      // userSocketMap'ten silme — reconnect için userId mapping'i kalmalı
    }
  });

  socket.on('create_p2p_offer', (data) => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        room.createP2PTrade(socket.id, data.give, data.want);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('accept_p2p_offer', () => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        room.acceptP2PTrade(socket.id);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('finalize_p2p_offer', (data) => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        room.finalizeP2PTrade(socket.id, data.partnerId);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
        socket.emit('system_alert', { message: "Ticaret tamamlandı! 🤝" });
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('cancel_p2p_offer', () => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        room.cancelP2PTrade(socket.id);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  socket.on('roll_dice_start', () => {
    try {
      const room = rooms.get(playerRoomMap.get(socket.id)!);
      if (room) {
        const message = room.rollStartDice(socket.id);
        io.to(room.getRoomInfo().id).emit('game_state_update', room.getGameState());
        // Her atış zar panelinde zaten görünüyor; bildirimi sadece eşitlikte ve sıralama belirlenince gönder (spam olmasın)
        if (room.getGameState().status !== GameStatus.ROLLING_FOR_START || message.includes('Eşitlik')) {
          io.to(room.getRoomInfo().id).emit('system_alert', { message });
        }
        io.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // CHAT SİSTEMİ
  let lastChatAt = 0;
  socket.on('send_chat_message', (data: { text: string }) => {
    try {
      const text = typeof data?.text === 'string' ? data.text.trim().slice(0, 300) : '';
      if (!text || Date.now() - lastChatAt < 500) return; // Boş mesaj ve spam engeli
      lastChatAt = Date.now();
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        const player = room.getGameState().players.find(p => p.id === socket.id);
        if (player) {
          io.to(roomId).emit('chat_message', {
            senderId: player.id,
            senderName: player.name,
            text,
            color: player.color,
            timestamp: Date.now()
          });
        }
      }
    } catch (e) { console.error("Chat error", e); }
  });

  // BAN SİSTEMİ
  socket.on('ban_player', (data: { targetId: string }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        const bannedName = room.banPlayer(socket.id, data.targetId);
        io.to(data.targetId).emit('banned_from_room', { message: `Oda sahibi sizi odadan attı!` });
        const targetSocket = io.sockets.sockets.get(data.targetId);
        if (targetSocket) {
          targetSocket.leave(roomId);
        }
        playerRoomMap.delete(data.targetId);
        io.to(roomId).emit('game_state_update', room.getGameState());
        io.to(roomId).emit('system_alert', { message: `${bannedName} odadan atıldı! 🚫` });
        io.emit('room_list_update', Array.from(rooms.values()).map(r => r.getRoomInfo()));
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // TÜCCAR KARTI: Bankadan kaynak seçme
  socket.on('trader_pick_resource', (data: { resource: any }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        const msg = room.traderPickResource(socket.id, data.resource);
        io.to(roomId).emit('game_state_update', room.getGameState());
        socket.emit('system_alert', { message: msg });
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // ADMİN: Kaynak ekleme/silme — artık hesap bazlı admin kontrolü
  socket.on('admin_give_resources', (data: { targetId: string, resources: any }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        // Sadece hesap adminleri (oda sahibi değil)
        if (!socketUserMap.get(socket.id)?.isAdmin) throw new Error("Admin yetkisi gerekli!");

        const msg = room.adminGiveResources(data.targetId, data.resources);
        io.to(roomId).emit('game_state_update', room.getGameState());
        socket.emit('system_alert', { message: msg });
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });

  // ADMİN: VP ayarlama
  socket.on('admin_set_vp', (data: { targetId: string, vp: number }) => {
    try {
      const roomId = playerRoomMap.get(socket.id);
      if (!roomId) return;
      const room = rooms.get(roomId);
      if (room) {
        if (!socketUserMap.get(socket.id)?.isAdmin) throw new Error("Admin yetkisi gerekli!");

        const msg = room.adminSetVP(data.targetId, data.vp);
        io.to(roomId).emit('game_state_update', room.getGameState());
        socket.emit('system_alert', { message: msg });
      }
    } catch (e: any) { socket.emit('error_message', { message: e.message }); }
  });
});

const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3001;
// @ts-ignore
httpServer.listen(PORT, "0.0.0.0", () => console.log(`🚀 Server 0.0.0.0:${PORT} adresinde çalışıyor!`));