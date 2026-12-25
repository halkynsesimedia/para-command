# PARA Command Center (`para-command`)

**Yazar:** Babamurat Usmanov  
**Sürüm:** `0.1.0` · **Minimum Obsidian:** `1.8.7` · **Masaüstü & Mobil uyumlu**

Obsidian'ı pasif bir klasör ağacından çıkarıp **Tiago Forte PARA metodolojisini uçtan uca uygulayan, bento kokpit mimarili, aksiyon ve odak odaklı bir komuta merkezine** dönüştüren yerel-öncelikli eklenti.

---

## Hızlı Kurulum (Kod Derlemeden)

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
npm test                                      # 37 birim testi çalıştırır
npm run lint                                  # eslint-plugin-obsidianmd (0 hata / 0 uyarı)
npm run build                                 # tsc + production main.js üretimi
npm run install:vault -- /yol/VaultKlasoru    # Eklentiyi ve AGENTS.md'yi vault'a kurar
```

Canlı geliştirme (watch) modu için:

```bash
npm run dev
```

Dağıtım paketi oluşturmak için:

```bash
npm run package:mvp
```

---

## Tasarım & Arayüz Mimarisi

- **Birleşik Bento Kokpit (`1180px` genişlik):** Odak sayacı (`timer`) dışındaki tüm ana görünümler tek bir ortak genişlikte, ortak **4'lü KPI şeridi (`kpiStrip.ts`)** ve `14px` köşeli `.para-bento-card` diliyle açılır.
- **Koyu & Açık Tema Uyumu:** Tüm bileşenler `.para-ui.para-ui.para-ui` özgüllüğünde yalıtılmıştır; Obsidian çekirdeği veya topluluk temaları kart, buton ve girdi stillerini ezmez. `.theme-light` için özel kontrast renkleri tanımlıdır.
- **Duyarlı (Responsive) Yapı:** `@container` kurallarıyla dar panellerde tek sütuna iner. Üstteki **dikey tarih kapsül şeridi (`weekStrip.ts`)** `ResizeObserver` ile pencere genişliğine göre **5 ila 17 gün** arasında otomatik ölçeklenir (`64px` genişlik, `10px` aralık, seçili gün her zaman ortada).

---

## Öne Çıkan Özellikler

### 1. Altı Birincil PARA Modülü (`1` – `6`)

- **BUGÜN. (`1`)** — 2 sütunlu Bento kokpit:
  - Üstte **4'lü KPI şeridi** (*Günlük ilerleme*, *Aktif projeler / WIP*, *Günlük yük*, *Odak & seri*).
  - **Sol sütun:** Tek tıkla **Tamamla / Odaklan** aksiyonlu **Sıradaki odak** kartı + en acil 4 aktif projeyi yatay çubuklar ve toplam **SVG tamamlanma halkası** ile gösteren **Proje ilerlemesi** kartı.
  - **Sağ sütun:** Pencereye duyarlı **dikey tarih şeridi**, *Ajanda / Tamamlanan / Dikkat* sekmeleri, gecikenler için tek tıkla triyaj ve satır içi hızlı düzenleme.
  - **Alt bant:** Gecikmiş, sürüyor, `P1` ve bugünkü görevleri listeleyen **Öncelikli işler** tablosu (*Görev · Proje / Alan / Bağımsız · Durum · Odak/Süre*) ve isteğe bağlı **4'lü Canvas 2D Dot-Matrix widget** şeridi (`showDotWidgets`).
  - Altta çift modlu (*Not / Görev*) akıllı yakalama çubuğu.

- **INBOX. (`2`)** — **4'lü KPI şeridi** (*Bekleyen karar*, *Gelen notlar*, *Projesiz görev*, *Gelen dosyalar*) ve Bento panellere ayrılmış triyaj ekranı:
  - Gelen `para: inbox` notları, hiçbir bağı olmayan açık görevler ve **Markdown dışı dosyalar** (PDF, görsel, belge) için tek tıkla veya klavyeyle karar: *Göreve çevir (`t`)*, *Proje yap (`p`)*, *Alana bağla (`l`)*, *Kaynak yap (`r`)*, sağa hizalı güvenli *Arşivle (`a`) / Bırak*.

- **PROJELER. (`3`)** — **4'lü KPI şeridi** (*Aktif / WIP*, *Toplam ilerleme*, *Takılı projeler*, *Eski / arşivlik*), **4 canlı Dot-Matrix proje widget'ı**, görev tamamlama oranını 60 noktalı matrisle gösteren **Split Dot-Matrix Proje Skor Kartları**, WIP sınırı (`7`), ilgili kaynakları yüzeye çıkaran yeni proje sihirbazı, **Proje Detay** ekranı (düzenlenebilir durum/alan/bitiş çipleri, yan bölmede not açma, ilgili kaynaklar rafı) ve **Projeyi kapat** akışı.

- **ALANLAR. (`4`)** — Tıklanabilir filtreli **4'lü KPI şeridi** (*Canlı alanlar*, *İhmal edilen*, *Örtük / sahipsiz*, *Haftalık odak*), `para: area` sorumluluk alanları, örtük alan algılama (tek tıkla resmileştirme) ve **Alan Komuta Ekranı** (*Sürdürülecek standart*, bağlı aktif projeler, olgunluk rozetli bağlı kaynaklar ve ek dosyalar).

- **KAYNAKLAR. (`5`)** — Tıklanabilir filtreli **4'lü KPI şeridi** (*Toplam kaynak*, *Çekirdek / evergreen*, *PDF & görsel*, *Alansız kaynak*), çok formatlı bilgi kütüphanesi (*Notlar / PDF & belge / Görseller / Tablo & medya*), olgunluk aşamaları (**Ham → Özet → Çekirdek**), sürükle-bırak dosya içe aktarma, **Liste / Kart** görünümü, *Özet notu* eşleştirme ve **Projede kullan** aksiyonu.

- **ARŞİV. (`6`)** — Canlı arama, tür filtresi (*Tümü / Proje / Görev / Kaynak / Alan*) ve tek tıkla ilgili PARA klasörüne **Geri yükle**.

### 2. Araçlar Alt Menüsü

- **Planlayıcı** — **4'lü KPI şeridi** (*Kapasite yükü*, *Planlı görev*, *Plansız kuyruk*, *Tamamlanan*), adaptif sürükle-bırak **dikey tarih şeridi**, sol sütunda filtrelenebilir **Plansız kuyruk** (boşken hızlı yakalama yönlendirmeli) ve sağ sütunda iç içe kutu kalabalığı olmayan **ince alt çizgili (hairline) 5 zaman dilimi satırı** (*Sabah, Öğle, Öğleden sonra, Akşam, Gün içinde*). Görev blokları tek satırda saat, tamamlama halkası, başlık, proje/alan etiketi, süre ve *plansıza al / odaklan* aksiyonlarını gösterir.
- **Odak haritası** — Planlanan (`estimate`) ve gerçekleşen (`spent`) süreleri karşılaştıran etkileşimli SVG topografik harita ve sağ denetçi paneli.
- **Sayaç** — 48 çentikli dairesel Pomodoro halkası (*Klasik 25/5/15*, *Derin 50/10/30*, *Kısa 15/3/10*, *Özel*) ve sol menü altında her ekrandan erişilen canlı mini sayaç kontrolü. Tamamlanan oturum seçili görevin `spent` dakikasına otomatik yazılır.
- **Haftalık gözden geçirme** — 5 adımlı sihirbaz: *Inbox sıfırla → Takılı projeler → Eski projeler → İhmal edilen alanlar → Gelecek hafta*.
- **Sistem sağlığı** — Yanlış klasörde kalan notlar için tek tıkla *Düzelt*, şema uyarıları ve tüm görevleri bitmiş projeler için arşivleme önerisi.

### 3. Bağımsız, Tekrarlayan ve Alt Görevler

*Fatura öde*, *Haftada 3 antrenman* veya *Dişçi randevusu al* gibi rutin ve bağımsız işler artık `Inbox`'ı şişirmeden doğrudan akışta yönetilir:

- **Bağımsız & Alan Bağlı Görevler:** Projesi (`project`) olmayan bir açık görev **`scheduled`**, **`due`**, **`area`**, **`repeat`** veya **`parent`** bilgisine sahipse otomatik olarak **bağımsız görev** (`isStandaloneTask`) sayılır ve `Inbox` sayacına eklenmez. `Bugün`, `Planlayıcı` ve **Öncelikli işler** tablosunda proje adı yoksa alan adını (`area: "[[Finans]]"`), o da yoksa **`Bağımsız`** etiketini gösterir.
- **Tekrarlayan Görevler (`repeat`):** `daily`, `weekdays` (hafta sonlarını atlar), `weekly`, `biweekly` ve `monthly` (ay sonu taşma korumalı) sıklıkları — Türkçe eş anlamlılarıyla (`günlük`, `hafta içi`, `haftalık`, `2 haftada bir`, `aylık`) — desteklenir. Tekrarlayan bir görev tamamlandığında kapanmak yerine `completed: bugün` kaydedip `scheduled` (ve varsa `due`) tarihini **sonraki tekrarına** otomatik taşır (`Ctrl/Cmd + Z` ile geri alınabilir).
- **Alt Görevler (`parent`):** `parent: "[[Ana Görev]]"` wikilink bağlantısı olan görevler ana görevin satırında **`tamamlanan/toplam alt`** rozetiyle gösterilir.
- **Hızlı Düzenle Modalı (`TaskQuickEditModal`):** Tarih, saat, süre ve önceliğe ek olarak doğrudan **`Alan (opsiyonel)`**, **`Tekrar (opsiyonel)`** ve **`Üst görev (opsiyonel)`** seçicileri içerir (Undo destekli).
- Yalnızca **ne projesi, ne alanı, ne tarihi, ne tekrarı, ne de üst görevi** olan açık görevler `Inbox`'ta karar bekleyenler listesinde yer alır.

### 4. Akıllı Etkileşim & Güvenlik Katmanı

- **Akıllı Yakalama Çubuğu:** `Tab` ile **Not / Görev** modu geçişi; görev modunda `Raporu gönder 45dk 14:30 !1` yazıldığında süre, saat ve öncelik otomatik ayrıştırılır.
- **Geri Al (Undo) Koruması:** Arşivleme, klasör taşıma, tamamlama, alan/tarih güncelleme ve triyaj işlemlerinden sonra **Geri al** bildirimi + `Ctrl/Cmd + Z` desteği (10 adımlı yığın).
- **Sağ Tık Görev Menüsü:** Her görev satırında sağ tık veya `⋯` menüsüyle tarih, saat, süre, öncelik ve proje değiştirme.
- **Yan Bölmede Açma:** Herhangi bir proje, görev veya kaynak satırına `Ctrl/Cmd + Alt + Tık` (veya orta tık) ile notu panelin yanında açma.

---

## Birinci Kademe PARA Klasör Düzeni

```text
<Vault>/
├── AGENTS.md                # AI ajanları için vault şema ve iş akışı kılavuzu
├── 0 Inbox/
│   └── Tasks/               # Karar bekleyen projesiz görevler
├── 1 Projects/
│   └── <Proje Adı>/
│       ├── <Proje Adı>.md   # para: project
│       └── Tasks/           # type: task
├── 2 Areas/                 # para: area (isteğe bağlı alana bağlı bağımsız görevler)
├── 3 Resources/             # para: resource (+ PDF, görsel, belge ekleri)
└── 4 Archive/               # Arşivlenen notlar ve proje klasörleri
```

Tüm klasör yolları, WIP sınırı, günlük kapasite dakikası, `showDotWidgets` tercihi ve Pomodoro profilleri **Settings → PARA Command Center** ekranından özelleştirilebilir.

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
