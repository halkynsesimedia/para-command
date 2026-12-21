# PARA Command Center (`para-command`) — MVP

**Yazar:** Babamurat Usmanov  
**Sürüm:** `0.1.0` (MVP) · **Minimum Obsidian:** `1.8.7` · **Masaüstü & Mobil uyumlu**

Obsidian'ı pasif bir klasör ağacından çıkarıp **Tiago Forte PARA metodolojisini uçtan uca uygulayan, proaktif, aksiyon ve odak odaklı bir komuta merkezine** dönüştüren yerel-öncelikli eklenti.

---

## Hızlı Kurulum (Takım Arkadaşları İçin — Kod Derlemeden)

Hazır kurulum paketinden (`para-command-vault-kurulum.zip` veya `release/` klasöründen):

1. `para-command` klasörünü (`main.js`, `manifest.json`, `styles.css`) vault'unuzun eklenti dizinine kopyalayın:
   ```text
   <Vault>/.obsidian/plugins/para-command/
   ├── main.js
   ├── manifest.json
   └── styles.css
   ```
2. *(Önerilen — AI Ajan Desteği)* Paketteki `AGENTS.md` dosyasını vault'unuzun **ana kök dizinine** (`<Vault>/AGENTS.md`) kopyalayın. Böylece Claude Code, Cursor, Antigravity veya Codex vault içinde not/proje/görev oluştururken eklentinin YAML ve klasör şemasına %100 uyar.
3. Obsidian'ı yeniden yükleyin (`Ctrl/Cmd + R`) ve **Settings → Community plugins** altından **PARA Command Center** eklentisini etkinleştirin.

---

## Geliştirici & AI Ajan Kurulumu (Kaynak Koddan)

Gereksinim: **Node.js 18+** ve **npm**.

```bash
npm install
npm test                                      # 31 birim testi çalıştırır
npm run lint                                  # eslint-plugin-obsidianmd kontrolü
npm run build                                 # tsc + production main.js üretimi
npm run install:vault -- /yol/VaultKlasoru    # Eklentiyi ve AGENTS.md'yi vault'a kurar
```

Canlı geliştirme (watch) modu için:

```bash
npm run dev
```

---

## Öne Çıkan MVP Özellikleri

### 1. Altı Birincil PARA Modülü (`1` – `6`)
- **BUGÜN. (`1`)** — Görev yoğunluğu ve odak süresine göre renk değiştiren **Hero Dot-Matrix durum alanı**, 4 canlı **Canvas 2D Dot-Matrix widget** (*İlerleme*, canlı *Odak*, *Seri*, *PARA dağılımı*), dikey kapsül hafta şeridi, gecikenler için tek tıkla triyaj, *Ajanda / Tamamlanan / Dikkat* sekmeleri ve çift modlu (*Not / Görev*) akıllı yakalama çubuğu.
- **INBOX. (`2`)** — Gelen `para: inbox` notları ve projesiz görevler için tek tıkla veya klavyeyle triyaj: *Göreve çevir (`t`)*, *Proje yap (`p`)*, *Alana bağla (`l`)*, *Kaynak yap (`r`)*, sağa hizalı güvenli *Arşivle (`a`) / Bırak*.
- **PROJECTS. (`3`)** — 4 canlı **Canvas 2D Dot-Matrix proje widget'ı** (*Kapasite*, *İlerleme*, *Nabız*, *Teslim*), görev tamamlama oranını 60 noktalı matrisle gösteren **Split Dot-Matrix Proje Skor Kartları**, WIP sınırı (`7`), Kickoff sırasında ilgili kaynakları yüzeye çıkaran yeni proje sihirbazı, **Proje Detay** ekranı (düzenlenebilir durum/alan/bitiş çipleri, yan bölmede not açma, ilgili kaynaklar rafı) ve bilgi kurtarma adımlı **Projeyi kapat** akışı.
- **AREAS. (`4`)** — `para: area` sorumluluk alanları, örtük alan algılama (tek tıkla resmileştirme) ve tam kapsamlı **Alan Komuta Ekranı** (*Sürdürülecek standart*, bağlı aktif projeler, olgunluk rozetli bağlı kaynaklar, alan geçmişi).
- **RESOURCES. (`5`)** — Bilgi kütüphanesi yönetimi: olgunluk aşamaları (**Ham → Özet → Çekirdek** / Progressive Summarization), alan filtreleme, *Liste / Alana göre* gruplama, `X projede` aktif kullanım rozeti ve kaynağı yerinden taşımadan projeye bağlayan **Projede kullan** aksiyonu.
- **ARCHIVE. (`6`)** — Canlı arama, tür filtresi (*Tümü / Proje / Görev / Kaynak / Alan*) ve tek tıkla ilgili PARA klasörüne **Geri yükle**.

### 2. Araçlar Alt Menüsü (`Araçlar`)
- **Odak haritası** — Planlanan (`estimate`) ve gerçekleşen (`spent`) süreleri karşılaştıran etkileşimli SVG topografik harita ve sağ denetçi paneli.
- **Planlayıcı** — Sürükle-bırak destekli 7 günlük dikey kapsül şeridi, 5 zaman dilimi kovası (*Sabah, Öğle, Öğleden sonra, Akşam, Gün içinde*), günlük kapasite aşım uyarısı ve *Tarihi kaldır* bırakma alanı.
- **Sayaç** — 48 çentikli dairesel Pomodoro halkası (*Klasik 25/5/15*, *Derin 50/10/30*, *Kısa 15/3/10*, *Özel*) ve sol menü altında her ekrandan erişilen canlı mini sayaç kontrolü. Tamamlanan oturum seçili görevin `spent` dakikasına otomatik yazılır.
- **Haftalık gözden geçirme** — 5 adımlı sihirbaz: *Inbox sıfırla → Takılı projeler → Eski projeler → İhmal edilen alanlar → Gelecek hafta*.
- **Sistem sağlığı** — Yanlış klasörde kalan notlar için tek tıkla *Düzelt*, şema uyarıları ve tüm görevleri bitmiş projeler için arşivleme önerisi.

### 3. Akıllı Etkileşim & Güvenlik Katmanı
- **Akıllı Yakalama Çubuğu:** `Tab` ile **Not / Görev** modu geçişi; görev modunda `Raporu gönder 45dk 14:30 !1` yazıldığında süre, saat ve öncelik otomatik ayrıştırılır.
- **Geri Al (Undo) Koruması:** Arşivleme, klasör taşıma, tamamlama ve triyaj işlemlerinden sonra 5,5 saniyelik **Geri al** bildirimi + `Ctrl/Cmd + Z` desteği (10 adımlı yığın).
- **Sağ Tık Görev Menüsü & Hızlı Düzenle:** Her görev satırında sağ tık veya `⋯` menüsüyle tarih, saat, süre, öncelik ve proje değiştirme.
- **Yan Bölmede Açma:** Herhangi bir proje, görev veya kaynak satırına `Ctrl/Cmd + Alt + Tık` (veya orta tık) ile notu panelin yanında açma.

---

## Birinci Kademe PARA Klasör Düzeni

```text
<Vault>/
├── AGENTS.md                # AI ajanları için vault şema ve iş akışı kılavuzu
├── 0 Inbox/
│   └── Tasks/               # Projesiz hızlı görevler
├── 1 Projects/
│   └── <Proje Adı>/
│       ├── <Proje Adı>.md   # para: project
│       └── Tasks/           # type: task
├── 2 Areas/                 # para: area
├── 3 Resources/             # para: resource
└── 4 Archive/               # Arşivlenen notlar ve proje klasörleri
```

Tüm klasör yolları, WIP sınırı, günlük kapasite dakikası ve Pomodoro profilleri **Settings → PARA Command Center** ekranından özelleştirilebilir.

---

## Klavye Kısayolları

| Kısayol | İşlev |
| :--- | :--- |
| `1` – `6` | Birincil görünümler (*Bugün / Inbox / Projects / Areas / Resources / Archive*) |
| `Ctrl/Cmd + K` | Hızlı PARA arama modalı (aktif öğeler arşivden önce sıralanır) |
| `Ctrl/Cmd + Z` | Son PARA işlemini geri al (Undo) |
| `Tab` *(Yakalama çubuğunda)* | *Not* ↔ *Görev* yakalama modu arasında geçiş |
| `Esc` | Proje/Alan detayından veya aktif alt araç görünümünden çıkış |
| `Space` | *Sayaç* ekranında başlat / duraklat |
| `j` / `k` (veya `↓` / `↑`) | *Inbox* listesinde kayıt seçimi |
| `t` / `p` / `l` / `r` / `a` | Seçili *Inbox* öğesini *Görev / Proje / Alana bağla / Kaynak / Arşiv* yap |
| `Ctrl/Cmd + Alt + Tık` | Notu yan bölmede (split pane) aç |

---

## Gizlilik & Senkronizasyon (Syncthing / Git / Obsidian Sync)

- **%100 Çevrimdışı:** Hiçbir ağ çağrısı, telemetri veya harici CDN/font bağlantısı içermez.
- **Çakışmasız Senkronizasyon:** Çalışan Pomodoro sayacı, aktif sekme ve filtre durumları cihaza özel `localStorage` içinde saklanır; Markdown dosyaları yalnızca gerçek kullanıcı aksiyonlarında güncellenir.
