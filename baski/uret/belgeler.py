# Oyuncu rehberi, kural kitabi ve kutu etiketi. Kurallar RoomManager.ts ve gameInfo.ts ile ayni.
import math

import sanat as S

R = {k: f() for k, f in S.RESOURCE_ICONS.items()}


def ic(svg, size=4.2):
    return (f'<svg viewBox="0 0 100 100" style="width:{size}mm;height:{size}mm;display:inline-block;vertical-align:-.26em">{svg}</svg>')


def cost(*items):
    return ' '.join(f'<span style="white-space:nowrap;margin-right:.7mm"><b>{c}</b>{ic(R[k])}</span>' for c, k in items)


CSS = f"""
.a {{position:absolute;left:8mm;top:8mm;width:95mm;height:138mm;font:400 2.85mm/1.3 'Segoe UI',sans-serif;color:{S.INK}}}
.a h1 {{font:700 5.2mm/1 Cambria,serif;letter-spacing:.2mm;margin:0;color:{S.PAPER}}}
.a .hd {{display:flex;justify-content:space-between;align-items:center;background:{S.NAVY};color:{S.PAPER};padding:2mm 3mm;border-radius:1mm;margin-bottom:2.4mm}}
.a .hd span {{font:600 2.3mm Bahnschrift,sans-serif;letter-spacing:.35mm;color:#e3b63e}}
.a h2 {{font:700 2.75mm Bahnschrift,sans-serif;letter-spacing:.4mm;margin:2.5mm 0 1mm;color:{S.BURGUNDY};border-bottom:.25mm solid {S.GOLD};padding-bottom:.6mm}}
.a table {{width:100%;border-collapse:collapse}}
.a td,.a th {{padding:.75mm 1mm;border-bottom:.12mm solid #bdae8c;text-align:left}}
.a th {{font:600 2.3mm Bahnschrift,sans-serif;color:#5a5140}}
.a .c {{text-align:center}}
.a ol,.a ul {{margin:0;padding-left:3.6mm}} .a li {{margin-bottom:.45mm}}
.a p {{margin:0 0 .9mm}}
"""


def _wrap(svg, body):
    bg = S.rect(0, 0, 111, 154, S.PAPER) + S.rosette(55.5, 77, 60, S.GOLD, lobes=18, rings=6, sw=.08, opacity=.3)
    return svg(bg, 111, 154) + f'<style>{CSS}</style><div class="a">{body}</div>'


def aid_front(svg):
    rows = [
        (S.i_roadbar, 'Yol', cost((1, 'lumber'), (1, 'concrete')), '–', '15'),
        (S.i_house, 'Köy', cost((1, 'lumber'), (1, 'concrete'), (1, 'textile'), (1, 'food')), '+1', '5'),
        (S.i_city, 'Şehir', cost((2, 'food'), (3, 'diamond')), '+2', '4'),
        (S.i_card, 'Gelişim', cost((1, 'diamond'), (1, 'textile'), (1, 'food')), '?', '–'),
    ]
    trs = ''.join(f'<tr><td>{ic(f(), 4.6)} <b>{n}</b></td><td>{c}</td><td class="c">{v}</td><td class="c">{m}</td></tr>' for f, n, c, v, m in rows)
    return _wrap(svg, f"""
<div class="hd"><h1>CUMOR</h1><span>OYUNCU REHBERİ · 1</span></div>
<h2>SIRA SENDEYKEN</h2>
<ol><li><b>Zar at.</b> Sayısı gelen araziler, köşesinde binası olana üretir: köy 1, şehir 2.</li>
<li><b>Yap:</b> inşa et, ticaret yap, kart oyna (sıra serbest).</li>
<li><b>Sırayı devret.</b> Bu tur aldığın kartı ancak sonraki turunda oynarsın.</li></ol>
<h2>İNŞAAT</h2>
<table><tr><th></th><th>Maliyet</th><th class="c">VP</th><th class="c">Sınır</th></tr>{trs}</table>
<p style="margin-top:1mm">Şehir, köyün yerine geçer; köy taşı sana döner. İki bina arasında en az bir boş köşe olmalı. Yeni köy kendi yolunun ucuna kurulur. Yol, rakibin binasının üstünden devam edemez.</p>
<h2>ZAFER PUANI</h2>
<table>
<tr><td>Köy / Şehir</td><td class="c"><b>+1 / +2</b></td></tr>
<tr><td>Zafer Puanı kartı (gizli)</td><td class="c"><b>+1</b></td></tr>
<tr><td>En Uzun Yol (kesintisiz 5+ yol)</td><td class="c"><b>+2</b></td></tr>
<tr><td>Vergi Rekortmeni (3+ açık memur)</td><td class="c"><b>+2</b></td></tr>
<tr><td>Ekonomik Lider (kasada 33+ Altın)</td><td class="c"><b>+1</b></td></tr>
<tr><td>33 Altın öde, +1 VP pulu al (en çok 2 kez)</td><td class="c"><b>+1</b></td></tr>
</table>
<p style="margin-top:2mm;text-align:center;font:700 4mm Cambria,serif;color:{S.BURGUNDY}">Turunu 10 VP ile bitiren kazanır.</p>
""")


def aid_back(svg):
    rows = [('food', 'Gıda', 1), ('lumber', 'Kereste', 1), ('concrete', 'Beton', 2), ('textile', 'Tekstil', 2), ('diamond', 'Elmas', 3)]
    trs = ''.join(f'<tr><td>{ic(R[k])} {n}</td><td class="c"><b>{p}</b></td><td class="c">{p * 2}</td><td class="c">{p * 2 + 1}</td><td class="c">{p * 2 + 2}</td></tr>' for k, n, p in rows)
    return _wrap(svg, f"""
<div class="hd"><h1>CUMOR</h1><span>OYUNCU REHBERİ · 2</span></div>
<h2>BANKA (ÖNCE ZAR AT) · ALTIN FİYATLARI</h2>
<table><tr><th>Kaynak</th><th class="c">Satış</th><th class="c">Al: o arazide<br>şehrin var</th><th class="c">Al: o arazide<br>köyün var</th><th class="c">Al:<br>diğer</th></tr>{trs}</table>
<p style="margin-top:1mm">Oyuncularla takas: sırası gelen oyuncu teklif eder, kabul edenlerden birini seçer.</p>
<h2>ALTIN GELİRİ</h2>
<p><b>Yol geliri:</b> Zar gelen arazinin kenarında yolun var, köşesinde binan yoksa arazi başına <b>3 Altın</b> al.</p>
<h2>ZAR 7 GELİRSE</h2>
<ul><li>Kimse üretmez.</li>
<li>8+ kaynağı olan yarısını kaybeder (aşağı yuvarla): solundaki oyuncu elinden kapalı çeker.</li>
<li>20+ Altını olan altınının yarısını kaybeder.</li>
<li>Zarı atan Vergi Memurunu taşır, oradaki bir rakipten kapalı 1 kaynak çeker (kaynağı yoksa 2 Altın).</li></ul>
<h2>ENKAZ</h2>
<p>Enkaz o kenarı kapatır. Tamir et: eski sahibi <b>1 Kereste</b>; başkası <b>1 Kereste + 1 Beton + 2 Altın</b> öder ve yol onun olur.</p>
<h2>VERGİ MEMURU</h2>
<p>Durduğu arazi üretmez. Çalmak için rakibin o arazide köyü veya şehri olmalı; yol yetmez.</p>
""")


def _hexpts(cx, cy, flat):
    r = flat / math.sqrt(3)
    return [(cx + r * math.cos(math.pi / 3 * i - math.pi / 6), cy + r * math.sin(math.pi / 3 * i - math.pi / 6)) for i in range(6)]


def board_diagram(rows, flat=16):
    r = flat / math.sqrt(3)
    W = max(rows) * flat + 4
    H = (len(rows) - 1) * 1.5 * r + 2 * r + 4
    out = ''
    for i, c in enumerate(rows):
        for j in range(c):
            x = W / 2 + (j - (c - 1) / 2) * flat
            y = 2 + r + i * 1.5 * r
            out += S.poly(_hexpts(x, y, flat - .5), '#d9c79c', S.INK, .25)
    return f'<svg viewBox="0 0 {S.n(W)} {S.n(H)}" style="width:{S.n(W * .58)}mm;height:{S.n(H * .58)}mm">{out}</svg>'


def rulebook():
    box = (f'<table class="k"><tr><th>Parça</th><th>Sette</th><th>3-4 kişide</th></tr>'
           '<tr><td>Arazi</td><td>37</td><td>19</td></tr><tr><td>Sayı pulu</td><td>34</td><td>18</td></tr>'
           '<tr><td>Gelişim kartı</td><td>45</td><td>30</td></tr></table>')
    return f"""<!doctype html><html lang="tr"><meta charset="utf-8"><style>
@page {{size:210mm 297mm;margin:12mm 13mm 11mm}}
*{{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
html,body{{margin:0;padding:0}}
body{{font:400 9.9pt/1.33 Cambria,Georgia,serif;color:{S.INK}}}
.cover{{height:268mm;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;break-after:page}}
.cover h1{{font:700 54pt Cambria,serif;letter-spacing:4mm;margin:6mm 0 2mm;color:{S.NAVY}}}
.cover p{{font:400 14pt Bahnschrift,sans-serif;letter-spacing:.6mm;color:{S.BURGUNDY};margin:0}}
.cols{{column-count:2;column-gap:7mm}}
h2{{font:700 13pt Bahnschrift,sans-serif;color:{S.BURGUNDY};letter-spacing:.2mm;margin:4mm 0 1.6mm;padding-bottom:.8mm;border-bottom:.4mm solid {S.GOLD};break-after:avoid}}
h3{{font:700 10.2pt Bahnschrift,sans-serif;margin:2.6mm 0 .6mm;break-after:avoid}}
p{{margin:0 0 1.7mm}} ul,ol{{margin:0 0 1.8mm;padding-left:4.6mm}} li{{margin-bottom:.7mm}}
table{{width:100%;border-collapse:collapse;margin:1mm 0 2mm;font-size:9.4pt;break-inside:avoid}}
td,th{{padding:.8mm 1mm;border-bottom:.15mm solid #bdae8c;text-align:left}} th{{font:600 8.4pt Bahnschrift,sans-serif;color:#5a5140}}
.d{{text-align:center;margin:1.5mm 0;break-inside:avoid;font:400 8.4pt Bahnschrift,sans-serif;color:#5a5140}}
.c{{text-align:center}} .note{{background:#f4ecdc;padding:2mm 2.6mm;border-left:.8mm solid {S.GOLD};margin:2mm 0;break-inside:avoid;font-size:9.6pt}}
</style><body>
<div class="cover">
<svg viewBox="0 0 120 120" style="width:96mm;height:96mm">{S.rosette(60, 60, 58, S.GOLD, lobes=20, rings=10, sw=.14, opacity=.75)}{S.circle(60, 60, 26, '#fff', S.GOLD, .5)}{S.place(S.i_officer(), 39, 37, 42)}</svg>
<h1>CUMOR</h1><p>İNŞA ET · TAKAS ET · KAZAN</p><p style="margin-top:4mm;font-size:11pt">3-5 oyuncu · Kural kitabı</p></div>
<div class="cols">
<h2>Amaç</h2>
<p>Cumor adasında yollar açıp köyler ve şehirler kuruyor, kaynak ve altın biriktiriyorsun. <b>Turunu 10 Zafer Puanı (VP) ile bitiren oyuncu kazanır.</b></p>

<h2>Kutudakiler</h2>
<ul><li>37 arazi: 8 Tarla, 8 Orman, 7 Tepe, 7 Mera, 4 Dağ, 3 Çöl</li>
<li>34 sayı pulu; Enkaz, Kartel ve +1 VP pulları</li>
<li>Kaynak kartları: Gıda, Kereste, Beton, Tekstil, Elmas</li>
<li>45 gelişim kartı ve 2 başarı kartı</li>
<li>Altınlar: 1, 5 ve 10'luk</li>
<li>Oyuncu başına 15 yol, 5 köy, 4 şehir</li>
<li>1 Vergi Memuru taşı, 2 zar, oyuncu rehberleri</li></ul>
<p>Yedek parçalar da sette bulunur, bunları kutuda ayrı tut.</p>

<h2>Kurulum</h2>
<h3>1. Parçaları ayır</h3>
<p>Üzerinde <b>"5" işareti</b> olan arazi, sayı pulu ve gelişim kartları sadece 5 kişilik oyunda kullanılır.</p>
{box}
<h3>2. Haritayı kur</h3>
<p>Arazileri kapalı karıştırıp diz. Sayı pullarını karıştırıp çöl dışındaki her araziye birer tane koy. Vergi Memurunu bir çöle koy.</p>
<div class="d">{board_diagram([3, 4, 5, 4, 3])}<br>3-4 oyuncu: 19 arazi (yaklaşık 40×37 cm)</div>
<div class="d">{board_diagram([4, 5, 6, 7, 6, 5, 4])}<br>5 oyuncu: 37 arazi (yaklaşık 56×51 cm)</div>
<h3>3. Bankayı aç</h3>
<p>Kaynak kartlarını türlerine göre, altınları değerlerine göre ayır. Gelişim destesini karıştırıp kapalı koy. Başarı kartlarını yanına koy. Herkes <b>8 Altın</b> alır.</p>
<h3>4. Başlangıç sırası</h3>
<p>Herkes iki zar atar, en yüksek atan başlar ve sıra azalan zara göre gider. Eşitlikte eşit olanlar kendi arasında tekrar atar.</p>
<h3>5. İlk köyler</h3>
<ul><li>Birinci tur: sırayla herkes 1 köy ve ona bitişik 1 yol koyar.</li>
<li>İkinci tur: ters sırayla herkes 1 köy ve ona bitişik 1 yol daha koyar.</li>
<li><b>İkinci köyün</b> değdiği her araziden bankadan 1 kaynak al (çöl vermez).</li>
<li>Köyler arasında en az bir boş köşe olmalı, ama kurulumda köy yola bağlı olmak zorunda değil.</li></ul>
<p>Oyuna ilk sıradaki oyuncu başlar.</p>

<h2>Tur Akışı</h2>
<h3>1. Zar at</h3>
<p>İki zar at. Sayısı gelen ve üstünde Vergi Memuru olmayan her arazi üretir:</p>
<ul><li>Köşesinde <b>köy</b> olan 1, <b>şehir</b> olan 2 kaynak alır.</li>
<li><b>Yol geliri:</b> arazinin kenarında yolun varsa ve köşesinde binan yoksa, o arazi için 3 Altın alırsın (yol sayısı fark etmez).</li></ul>
<h3>2. İnşa et, ticaret yap, kart oyna</h3>
<p>Bunları istediğin sırayla ve istediğin kadar yap. Gelişim kartlarını zardan önce de oynayabilirsin.</p>
<h3>3. Sırayı devret</h3>
<p>10 VP'ye ulaştıysan turunu bitirince kazanırsın. Başkasının turunda kazanılmaz.</p>

<h2>İnşaat</h2>
<table><tr><th>Yapı</th><th>Maliyet</th><th class="c">VP</th><th class="c">Sınır</th></tr>
<tr><td>Yol</td><td>1 Kereste, 1 Beton</td><td class="c">–</td><td class="c">15</td></tr>
<tr><td>Köy</td><td>1 Kereste, 1 Beton, 1 Tekstil, 1 Gıda</td><td class="c">1</td><td class="c">5</td></tr>
<tr><td>Şehir</td><td>2 Gıda, 3 Elmas</td><td class="c">2</td><td class="c">4</td></tr>
<tr><td>Gelişim kartı</td><td>1 Elmas, 1 Tekstil, 1 Gıda</td><td class="c">?</td><td class="c">–</td></tr></table>
<ul><li><b>Yol:</b> Bir kenara, kendi yoluna veya binana bağlı kurulur. Rakibin binasının üstünden devam edemez.</li>
<li><b>Köy:</b> Bir köşeye, kendi yolunun ucuna kurulur. İki bina arasında en az bir boş köşe olmalı.</li>
<li><b>Şehir:</b> Kendi köyünün yerine geçer, köy taşı sana döner.</li></ul>

<h2>Ticaret</h2>
<h3>Oyuncularla takas</h3>
<p>Sırası gelen oyuncu teklif yapar, kabul edenlerden birini seçip takası tamamlar. Altın da takas edilebilir.</p>
<h3>Bankaya satış (ihracat)</h3>
<p>Önce zar atmış olmalısın. 1 Gıda veya Kereste = 1 Altın, 1 Beton veya Tekstil = 2 Altın, 1 Elmas = 3 Altın.</p>
<h3>Karaborsa (bankadan alış)</h3>
<p>Önce zar atmış olmalısın. Fiyat: <b>satış fiyatı × 2 + konum vergisi</b>. O kaynağın bir arazisinin köşesinde şehrin varsa +0, köyün varsa +1, ikisi de yoksa +2.</p>
<table><tr><th>Kaynak</th><th class="c">Şehir</th><th class="c">Köy</th><th class="c">Diğer</th></tr>
<tr><td>Gıda, Kereste</td><td class="c">2</td><td class="c">3</td><td class="c">4</td></tr>
<tr><td>Beton, Tekstil</td><td class="c">4</td><td class="c">5</td><td class="c">6</td></tr>
<tr><td>Elmas</td><td class="c">6</td><td class="c">7</td><td class="c">8</td></tr></table>

<h2>Zar 7 Gelirse</h2>
<ol><li>Kimse üretmez.</li>
<li>8 veya daha çok kaynağı (Altın sayılmaz) olan herkes yarısını kaybeder, aşağı yuvarlanır. Solundaki oyuncu elinden kapalı çeker, kartlar bankaya döner.</li>
<li>20 veya daha çok Altını olan, altınının yarısını kaybeder (aşağı yuvarlanır).</li>
<li>Zarı atan Vergi Memurunu istediği araziye taşır ve orada köyü veya şehri olan bir rakibin elinden kapalı 1 kaynak çeker. Rakipte kaynak yoksa en fazla 2 Altın alır.</li></ol>

<h2>Gelişim Kartları</h2>
<p>Satın aldığın kartı o tur oynayamazsın; ertesi turundan itibaren oynarsın. Bir turda kaç kart oynanacağının sınırı yok.</p>
<ul><li><b>Vergi Memuru:</b> Memuru taşı, rakipten kaynak çek. Kart önünde açık kalır.</li>
<li><b>Sabotaj:</b> Bir rakip yolunu kaldır, Enkaz pulu koy. Yol taşı sahibine döner.</li>
<li><b>Yol Sigortası:</b> Elinde durur. Yoluna sabotaj gelince göster, ikisi de harcanır ve yol kalır.</li>
<li><b>Kartel:</b> Sıra sana dönene kadar sadece senin binaların üretir. Rakipler zardan hiçbir şey almaz, yol altını dağıtılmaz.</li>
<li><b>Mühendis:</b> Hemen 2 yolu ücretsiz kur.</li>
<li><b>Tüccar:</b> Bankadan istediğin 3 kaynağı bedava al (Altın hariç).</li>
<li><b>Mercator:</b> Bir kaynak türü söyle. Her rakip ondan 2 tane verir; 1 tanesi varsa 1 kaynak + 1 Altın, hiç yoksa 2 Altın verir (Altını yetmiyorsa elindeki kadar).</li>
<li><b>Zafer Puanı:</b> Gizli tut, +1 VP. Oynanmaz.</li></ul>

<h2>Enkaz</h2>
<p>Sabotajdan kalan Enkaz o kenarı kapatır, üstüne yeni yol kurulamaz. Sırası gelen oyuncu tamir edebilir:</p>
<ul><li>Eski sahibi: 1 Kereste.</li><li>Başkası: 1 Kereste + 1 Beton + 2 Altın. Yol artık onundur.</li></ul>

<h2>Zafer Puanı</h2>
<table><tr><td>Köy</td><td class="c"><b>+1</b></td></tr><tr><td>Şehir</td><td class="c"><b>+2</b></td></tr>
<tr><td>Zafer Puanı kartı</td><td class="c"><b>+1</b></td></tr>
<tr><td>En Uzun Yol</td><td class="c"><b>+2</b></td></tr><tr><td>Vergi Rekortmeni</td><td class="c"><b>+2</b></td></tr>
<tr><td>Ekonomik Lider: kasada 33+ Altın</td><td class="c"><b>+1</b></td></tr>
<tr><td>33 Altın öde, puan satın al (en çok 2)</td><td class="c"><b>+1</b></td></tr></table>
<ul><li><b>En Uzun Yol:</b> Kesintisiz en az 5 yolu olan ilk oyuncu kartı alır. Başkası daha uzun yol yaparsa kartı devralır. Sahibi 5 yolun altına düşerse kart en uzun yola (en az 5) geçer.</li>
<li><b>Vergi Rekortmeni:</b> En az 3 Vergi Memuru kartı açan ilk oyuncu alır. Başkası daha fazla açarsa devralır.</li>
<li><b>Ekonomik Lider:</b> Birden çok oyuncu aynı anda sahip olabilir. Altının 33'ün altına düşerse puan gider.</li>
<li><b>Satın alınan puan</b> kalıcıdır: 33 Altını öde, önüne bir +1 VP pulu koy.</li></ul>
<div class="note"><b>Puan takibi:</b> Herkes kendi puanını sayar, sorulunca açık puanını söyler. Altınlar açıkta durur.</div>
</div></body></html>"""


def box_label():
    W, H, B = 297, 210, 13
    w, h = W - 2 * B, H - 2 * B
    a = S.rect(0, 0, W, H, '#fff')
    a += f'<clipPath id="kutu"><rect x="{B - 3}" y="{B - 3}" width="{w + 6}" height="{h + 6}"/></clipPath>'
    a += S.rect(B - 3, B - 3, w + 6, h + 6, S.NAVY)
    a += f'<g clip-path="url(#kutu)">{S.rosette(W / 2, 72, 150, S.GOLD, lobes=30, rings=14, sw=.16, opacity=.5)}</g>'
    a += S.rect(B + 6, B + 6, w - 12, h - 12, 'none', 2, S.GOLD, .7)
    a += S.circle(W / 2, 66, 31, S.NAVY, S.GOLD, .7) + S.place(S.i_officer('#e4bf6a', '#f4dc96', S.VERMILION), W / 2 - 21, 45, 42)
    a += S.rect(W / 2 - 74, 106, 148, 66, S.NAVY, 3, S.GOLD, .4)
    a += S.text(W / 2, 137, 'CUMOR', 32, '#f6e6b0', S.SERIF, 700, spacing=5)
    a += S.text(W / 2, 150, 'İNŞA ET · TAKAS ET · KAZAN', 6, '#e4bf6a', S.SANS, 600, spacing=1.4)
    a += S.text(W / 2, 162, '3-5 OYUNCU', 5, S.PAPER, S.SANS, 400, spacing=1)
    marks = ''
    for x in (B, W - B):
        marks += S.line(x, 3, x, 8, '#000', .12) + S.line(x, H - 8, x, H - 3, '#000', .12)
    for y in (B, H - B):
        marks += S.line(3, y, 8, y, '#000', .12) + S.line(W - 8, y, W - 3, y, '#000', .12)
    return (f'<!doctype html><html lang="tr"><meta charset="utf-8"><style>@page{{size:{W}mm {H}mm;margin:0}}html,body{{margin:0}}'
            f'*{{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style><body>'
            f'<svg viewBox="0 0 {W} {H}" style="display:block;width:{W}mm;height:{H}mm">{a}{marks}</svg></body></html>')
