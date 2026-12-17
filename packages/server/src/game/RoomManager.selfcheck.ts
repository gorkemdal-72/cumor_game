// Hile/açık düzeltmelerinin kendi kendine testi. Çalıştır: npx tsx packages/server/src/game/RoomManager.selfcheck.ts
import assert from 'node:assert/strict';
import { GameStatus, ResourceType, BuildingType, settlementBlocker, type Building, PLAYER_PALETTE, MIN_COLOR_DISTANCE, colorDistance } from '@cumor/shared';
import { RoomManager } from './RoomManager.js';

function setup() {
  const room = new RoomManager('r1', 'Test');
  room.addPlayer('a', 'Ali', '#ff0000', 'user-a');
  room.addPlayer('b', 'Banu', '#1e88e5', 'user-b');
  room.addPlayer('c', 'Cem', '#fb8c00');
  const state = (room as any).room;
  state.status = GameStatus.PLAYING;
  state.activePlayerId = 'a';
  (room as any).hasRolled = true;
  const player = (id: string) => state.players.find((p: any) => p.id === id);
  return { room, state, player };
}

// 1. Bilinmeyen kaynak satarak bedava altın alınamaz
{
  const { room, player } = setup();
  assert.throws(() => room.tradeWithBank('a', 'x' as any), /Geçersiz kaynak/);
  assert.equal(player('a').resources[ResourceType.GOLD], 0);
}

// 2. Negatif, kesirli ve bilinmeyen takas miktarları reddedilir
{
  const { room } = setup();
  assert.throws(() => room.createP2PTrade('a', { [ResourceType.DIAMOND]: -5 }, {}), /Geçersiz miktar/);
  assert.throws(() => room.createP2PTrade('a', { [ResourceType.DIAMOND]: 1.5 }, {}), /Geçersiz miktar/);
  assert.throws(() => room.createP2PTrade('a', {}, { foo: 1 }), /Geçersiz kaynak/);
}

// 3. Eski hile kodu artık altın vermiyor
{
  const { room, player } = setup();
  room.createP2PTrade('a', {}, { lumber: 7, textile: 7, diamond: 7, concrete: 2, food: 2, gold: 2 });
  assert.equal(player('a').resources[ResourceType.GOLD], 0);
}

// 4. Teklif sonrası kaynağı harcanmışsa takas tamamlanamaz (eksiye düşme yok)
{
  const { room, player } = setup();
  player('a').resources[ResourceType.LUMBER] = 2;
  player('b').resources[ResourceType.FOOD] = 1;
  room.createP2PTrade('a', { [ResourceType.LUMBER]: 2 }, { [ResourceType.FOOD]: 1 });
  room.acceptP2PTrade('b');
  player('a').resources[ResourceType.LUMBER] = 0; // teklif sonrası harcadı
  assert.throws(() => room.finalizeP2PTrade('a', 'b'), /artık sende yok/);
  assert.equal(player('b').resources[ResourceType.FOOD], 1);
}

// 5. Geçerli takas hâlâ çalışıyor
{
  const { room, player } = setup();
  player('a').resources[ResourceType.LUMBER] = 2;
  player('b').resources[ResourceType.FOOD] = 1;
  room.createP2PTrade('a', { [ResourceType.LUMBER]: 2 }, { [ResourceType.FOOD]: 1 });
  room.acceptP2PTrade('b');
  room.finalizeP2PTrade('a', 'b');
  assert.equal(player('a').resources[ResourceType.FOOD], 1);
  assert.equal(player('b').resources[ResourceType.LUMBER], 2);
}

// 6. Admin kaynak verme geçersiz anahtarı reddeder, geçerliyi uygular
{
  const { room, player } = setup();
  assert.throws(() => room.adminGiveResources('b', { hack: 5 }), /Geçersiz kaynak/);
  room.adminGiveResources('b', { [ResourceType.GOLD]: 5 });
  assert.equal(player('b').resources[ResourceType.GOLD], 5);
}

// 7. Ban hesap id'sine de uygulanır (yenileyip geri girilemez)
{
  const { room, state } = setup();
  state.status = GameStatus.LOBBY;
  state.hostId = 'a';
  room.banPlayer('a', 'b');
  assert.ok(room.isBanned('user-b'));
}

// 8. Oyuncu adı/rengi doğrulanır
{
  const room = new RoomManager('r2', 'Test');
  assert.throws(() => room.addPlayer('x', '   ', '#ff0000'), /Takma ad/);
  assert.throws(() => room.addPlayer('x', 'Ali', 'mor' as any), /Geçersiz renk/);
}

// 9. Host ayrılınca yeni host atanır
{
  const { room, state } = setup();
  state.status = GameStatus.LOBBY;
  state.hostId = 'a';
  room.removePlayer('a');
  assert.equal(state.hostId, 'b');
}

// 10. Sıradaki oyuncu oyundan çıkarılırsa sıra bir sonrakine geçer (oyun kilitlenmez)
{
  const { room, state } = setup();
  room.removePlayer('a');
  assert.equal(state.activePlayerId, 'b');
}

// 11. Oyuncu düşünce sıra atlanmaz, oylama başlar; çoğunluk "bitir" derse en yüksek puanlı kazanır
{
  const { room, state } = setup();
  room.adminSetVP('c', 6);
  room.disconnectPlayer('b');
  room.endTurn('a');
  assert.equal(state.activePlayerId, 'b'); // sıra düşen oyuncuda bekler
  assert.ok(state.disconnectVote);
  assert.equal(room.endVotesNeeded(), 2); // 2 bağlı oyuncu → ikisi de onaylamalı
  assert.equal(room.castDisconnectVote('a', true), false);
  assert.throws(() => room.castDisconnectVote('b', true), /Oy veremezsin/);
  assert.equal(room.castDisconnectVote('c', true), true);
  assert.equal(state.status, GameStatus.FINISHED);
  assert.equal(state.winnerId, 'c');
  assert.equal(state.endReason, 'vote');
}

// 11b. Düşen oyuncu geri dönerse oylama iptal olur
{
  const { room, state } = setup();
  room.disconnectPlayer('b');
  room.castDisconnectVote('a', true);
  room.reconnectPlayer('user-b', 'b2');
  assert.equal(state.disconnectVote, null);
}

// 12. Sadece turunu bitiren kazanır; oyun bitince hamle yapılamaz
{
  const { room, state } = setup();
  room.adminSetVP('b', 12); // b'nin puanı yüksek ama sıra a'da
  room.endTurn('a');
  assert.equal(state.status, GameStatus.PLAYING);
  assert.equal(state.activePlayerId, 'b');
  room.endTurn('b');
  assert.equal(state.status, GameStatus.FINISHED);
  assert.equal(state.winnerId, 'b');
  assert.throws(() => room.rollDice('c'), /Sıra sende değil/);
}

// 13. Admin VP ayarı tur sonu yeniden hesaplamada kaybolmaz
{
  const { room, player } = setup();
  room.adminSetVP('c', 4);
  room.endTurn('a');
  assert.equal(player('c').victoryPoints, 4);
}

// 14. Köy kuralı (sunucu doğrular, istemci yeşil köşeleri bununla gösterir)
{
  const town: Building = { id: 't', type: BuildingType.SETTLEMENT, ownerId: 'b', coord: { q: 0, r: 0, vertexIndex: 0 } };
  const road: Building = { id: 'r', type: BuildingType.ROAD, ownerId: 'a', coord: { q: 0, r: 0, edgeIndex: 1 } }; // köşe 1–2
  const at = (vertexIndex: number) => ({ q: 0, r: 0, vertexIndex });
  assert.match(settlementBlocker([town], at(0), 'a', false)!, /dolu/);
  assert.match(settlementBlocker([town], at(1), 'a', false)!, /Çok yakın/);
  assert.match(settlementBlocker([town], at(2), 'a', true)!, /yolunla bağlantı yok/);
  assert.equal(settlementBlocker([town, road], at(2), 'a', true), null);
  assert.equal(settlementBlocker([town], at(3), 'a', false), null); // kurulumda yol gerekmez
}

// 15. Renk uzaklığı (CIEDE2000) ve hazır palet
{
  assert.ok(Math.abs(colorDistance('#ff0000', '#0000ff') - 52.88) < 0.05); // bilinen referans değer
  assert.ok(Math.abs(colorDistance('#000000', '#ffffff') - 100) < 0.01);
  for (const a of PLAYER_PALETTE) for (const b of PLAYER_PALETTE)
    if (a !== b) assert.ok(colorDistance(a.color, b.color) >= MIN_COLOR_DISTANCE, `${a.name}-${b.name} çok yakın`);
}

// 16. Yakın renkle giren oyuncu engellenmez, boştaki ilk hazır renk verilir; bekleme odasında renk değişir
{
  const room = new RoomManager('r2', 'Renk');
  assert.equal(room.addPlayer('a', 'Ali', '#FF0000'), null);
  const notice = room.addPlayer('b', 'Banu', '#f00a0a'); // kırmızıya çok yakın
  const state = (room as any).room;
  assert.match(notice!, /Ali oyuncusunun rengine çok yakın/);
  assert.equal(state.players[0].color, '#ff0000'); // küçük harfe çevrilir
  assert.equal(state.players[1].color, '#1e88e5'); // ilk boş hazır renk (kırmızı dolu)
  assert.throws(() => room.addPlayer('c', 'Cem', 'red'), /Geçersiz renk/);
  assert.throws(() => room.addPlayer('c', 'Cem', '#12345'), /Geçersiz renk/);

  assert.throws(() => room.changeColor('b', '#fe0101'), /Ali oyuncusunun rengine çok yakın/);
  assert.throws(() => room.changeColor('b', 'javascript:alert(1)'), /Geçersiz renk/);
  room.changeColor('b', '#2ECC71');
  assert.equal(state.players[1].color, '#2ecc71');
  room.changeColor('a', '#ff0101'); // kendi rengine yakın olması sorun değil
  state.status = GameStatus.PLAYING;
  assert.throws(() => room.changeColor('a', '#fdd835'), /Oyun başladı/);
}

// 17. Misafir anahtarıyla geri dönme; anahtar oyun durumunda (herkese giden veride) görünmez; atılan misafir dönemez
{
  const room = new RoomManager('r3', 'Misafir');
  const key = '11111111-2222-4333-8444-555555555555';
  room.addPlayer('h', 'Host', '#ff0000', 'user-h');
  room.addPlayer('g1', 'Misafir', '#1e88e5', undefined, 'default', 'default', key);
  room.addPlayer('x', 'Üçüncü', '#fb8c00');
  const state = (room as any).room;
  state.status = GameStatus.PLAYING;
  state.activePlayerId = 'g1';
  state.buildings.push({ id: 'b', type: BuildingType.ROAD, ownerId: 'g1', coord: { q: 0, r: 0, edgeIndex: 0 } });
  assert.ok(!JSON.stringify(room.getGameState()).includes(key));
  room.disconnectPlayer('g1');
  assert.equal(room.reconnectGuest('99999999-2222-4333-8444-555555555555', 'g2'), false);
  assert.equal(room.reconnectGuest('user-h', 'g2'), false); // hesap kimliğiyle misafir koltuğu alınamaz
  assert.equal(room.reconnectGuest(key, 'g2'), true);
  assert.equal(state.activePlayerId, 'g2');
  assert.equal(state.buildings[0].ownerId, 'g2');
  assert.equal(state.players[1].disconnected, false);
  room.banPlayer('h', 'g2');
  assert.ok(room.isBanned(key));
  assert.equal(room.findPlayerByGuestId(key), undefined);
}

console.log('✅ RoomManager selfcheck: tüm kontroller geçti');
