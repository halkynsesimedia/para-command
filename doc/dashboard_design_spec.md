# DASHBOARD DESIGN SPEC: PARA Komuta Merkezi

> **Tasarım amacı:** Standart bir not alma uygulaması yerine, kullanıcıyı doğrudan **karar almaya ve harekete geçmeye teşvik eden**, yüksek kontrastlı, koyu temalı bir komuta paneli tasarımı.
> **İlişkili belge:** Mimari ve PARA gerekçeleri için `GRAND_PLAN.md` dosyasına bak.

---

## 1. Tasarım İlkeleri

1. **Önce odak, sonra liste:** Ekran açıldığında tüm klasörler değil, yalnızca *bugünün kritik eylemleri* ve *karar bekleyen sayı* görünür.
2. **Tipografi bir arayüz öğesidir:** Dev beyaz ekran başlıkları (`BUGÜN.`, `ODAK.`, `INBOX.`) kullanıcının hangi bilişsel modda olduğunu 1 saniyede anlatır.
3. **Tek keskin aksiyon rengi:** Tüm arayüz nötr koyu antrasit ve beyaz tonlarındadır. Turuncu-kırmızı (`#ff5a36`) **yalnızca** aksiyon düğmelerinde (`Odaklan`, `Tamamla`, `+ Yakala`), aktif odak göstergelerinde ve imza nokta (`.`) vurgusunda kullanılır.
4. **Sayıları görsel ağırlığa çevir:** Zaman dağılımı kuru tablo yerine **topografik eşyükselti halkaları** (*Focus-map*) ile sezdirilir.
5. **Kapsamlı CSS izolasyonu:** Tüm stiller `.para-*` ön ekiyle yazılır; Obsidian'ın geri kalan teması ve eklentileri bozulmaz.

---

## 2. Renk ve Tipografi Tokenları (`styles.css`)

| Token / Kullanım | Değer | Açıklama |
| :--- | :--- | :--- |
| **Ana Zemin (Shell / Canvas)** | `#111113` | Derin antrasit / siyah komuta yüzeyi |
| **Derin Sahne (Sayaç / Harita)** | `#0d0d0f` | Tam odak gerektiren alt sahneler |
| **Kart Yüzeyi** | `#17171a` | Görev satırı, Inbox kartı, Inspector paneli |
| **Yükseltilmiş / Hover Yüzey** | `#1c1c20` | Menü ve buton hover durumu |
| **İnce Ayırıcı / Kenarlık** | `#232327` | Düşük gürültülü yapısal sınır |
| **Birincil Metin** | `#f4f4f2` | Başlıklar, aktif sekme metni, yüksek okunabilirlik |
| **İkincil Metin** | `#9e9ea6` | Meta bilgiler, alt başlıklar, süreler |
| **Soluk Metin / Etiket** | `#71717a` | Bölüm başlıkları, yer tutucular |
| **Tek Vurgu / CTA Rengi** | `#ff5a36` | `Odaklan`, `Tamamla`, imza nokta (`.`), aktif sayaç çentikleri |
| **Vurgu Hover / İkincil** | `#ff7e5f` | Küçük kategori etiketleri ve hover vurgusu |
| **Topografik Pasif Halka** | `#6e5138` | Seçili olmayan kümelerin sıcak bronz eşyükselti çizgileri |

**Tipografi Ölçeği:**
- **Ekran Başlığı (`BUGÜN.` / `ODAK.` / `INBOX.`):** `40px–46px`, `font-weight: 800`, `letter-spacing: -0.04em`
- **Sayaç Rakamı:** `64px` (`tabular-nums`), `font-weight: 800`
- **Kart / Görev Başlığı:** `14px–15px`, `font-weight: 600`
- **Meta / Etiket / Rozet:** `11px–12px`, `tabular-nums`, büyük harf etiketlerde `letter-spacing: 0.06em`

---

## 3. Yerleşim Mimarisi (Obsidian İçinde)

```text
┌────────────────────┬───────────────────────────────────────────────────┐
│  PARA SIDEBAR      │  PARA DASHBOARD (Ana ItemView)                    │
│  (ItemView - Sol)  │                                                   │
│                    │  [Bugün] [Odak Haritası] [Inbox (3)] [Sayaç]      │
│  ● PARA KOMUTA     │                                                   │
│                    │  BUGÜN.                      ~~~~~~~~~~           │
│  [+ Hızlı Yakala]  │  3 aktif proje · 3 karar    ~~~~~~~~~~ (SVG wave) │
│                    │                                                   │
│  • Bugün       [3] │  [Pzt] [Sal] [Çar] [Per] [Cum] [Cmt] [Paz 20]     │
│  • Odak Harit. [4] │                                                   │
│  • Inbox       [3] │  AJANDA · AKTİF ODAK                              │
│  • Odak Sayacı     │  ○ Fiyatlandırma kartı...   [Odaklan]             │
│                    │  ○ 6 km tempo koşusu        [Odaklan]             │
│  SABİT PROJELER    │                                                   │
│  - Web sitesi      │  [Bir düşünce yakala ve Inbox'a gönder...] [+]    │
│  - 10K hazırlığı   │                                                   │
└────────────────────┴───────────────────────────────────────────────────┘
```

---

## 4. Ekran Bazlı Tasarım Detayları

### 4.1. Özel Sidebar (`ParaSidebarView`)
- **Marka Başlığı:** Kırmızı nokta (`8px` daire) + `PARA KOMUTA`.
- **Birincil Aksiyon:** Tam genişlikte `#ff5a36` **`+ Hızlı Yakala`** butonu. Tıklandığında `para: inbox` YAML'li yeni Markdown dosyası oluşturup açar.
- **Canlı Sayaçlı Menü:** *Bugün*, *Odak Haritası*, *Inbox*, *Odak Sayacı*. Sağdaki rozet sayıları `metadataCache` üzerinden canlı hesaplanır.
- **Sabit Projeler:** `para: project` ve `status != done` olan en fazla 5 aktif proje; tıklandığında ilgili `.md` dosyasını açar.

### 4.2. Ekran 1 — `BUGÜN.` (Günlük Komuta Ekranı)
- **Hero Alanı:** Solda dev `BUGÜN.` başlığı ve özet sayaçlar (`tamamlandı`, `karar bekliyor`), sağda ince turuncu-kırmızı çizgilerden oluşan **prosedürel SVG dalga grafiği**.
- **Haftalık Gün Şeridi:** 7 günlük yatay şerit; bulunulan gün yüksek kontrastlı beyaz (`#f4f4f2`) hap olarak öne çıkar.
- **Ajanda / Aktif Odak Listesi:** Her satırda:
  - Dairesel tamamlama kutucuğu (tamamlandığında SVG tik ikonu + üstü çizili metin)
  - Başlık + alt meta satırı (`Saat · Süre · Alan`)
  - Sağda keskin **`Odaklan`** (`#ff5a36`) düğmesi — doğrudan *Sayaç* ekranını o görevle başlatır.
- **Hızlı Yakalama Çubuğu:** Alt kısımda tek satırlık giriş alanı (`Enter` veya `+ Yakala` ile doğrudan *Inbox* kaydı üretir).

### 4.3. Ekran 2 — `ODAK.` (Topografik Odak Haritası)
- **İki Sütunlu Bölünmüş Düzen** (dar ekranda tek sütuna iner):
  - **Sol Sahne (SVG Topografik Harita):** Her *Area / Proje kümesi* çevresinde eşyükselti halkaları (elips) çizer. Halkaların yoğunluğu/çapı ayrılan toplam dakikayı temsil eder. Aktif seçilen küme `#ff5a36` ile aydınlanır; diğerleri `#6e5138` bronz tonda kalır.
  - **Sağ Inspector Paneli:** Seçili kümenin:
    1. Toplam ayrılan süresi ve kayıt sayısı
    2. **Kanıt / Bağlı Notlar** listesi (tıklandığında ilgili notu açar)
    3. **Sonraki Adım** kartı
    4. **`Bu odakta başlat`** aksiyon düğmesi

### 4.4. Ekran 3 — `INBOX.` (Hızlı Triyaj Listesi)
- Amaç listeyi büyütmek değil **sıfırlamaktır**.
- Her kartta başlık, kaynak/tarih bilgisi, kısa gövde özeti ve doğrudan aksiyon satırı bulunur:
  - **`Görev / Proje yap`** (`#ff5a36` birincil): `para: project` olarak işaretler ve *Bugün* ajandasına alır.
  - **`Kaynak yap`** (ikincil): `para: resource` olarak işaretler.
  - **`İşlendi → Arşiv`** (ikincil): `para: archive` ve `status: done` yapar, Inbox sayısını düşürür.
- Inbox tamamen boşaldığında kesik çizgili sade tebrik/boş durum kutusu gösterilir.

### 4.5. Ekran 4 — `SAYAÇ` (Dikkat Dağıtmayan Derin Odak)
- `#0d0d0f` derin siyah sahne üzerinde tüm dikkat tek göreve toplanır:
  - Üstte görev alanı etiketi (`#ff7e5f`, büyük harf) ve görev başlığı.
  - Ortada **48 çentikli dairesel SVG geri sayım halkası**; geçen zamana göre çentikler `#ff5a36` renginden `#2e2e35` rengine söner. Merkezde `tabular-nums` geri sayım (`25:00`).
  - Altta yalnızca 3 sade kontrol: **`Sıfırla`**, **`Başlat / Duraklat`**, **`Tamamla`** (`#ff5a36` — görevi tamamlayıp *Bugün* ekranına döner veya isteğe bağlı *Arşiv*'e taşır).

---

## 5. Etkileşim ve Mikro-Davranış Kuralları

- **Sıfır Emoji Kuralı:** Tüm arayüzde emoji yerine küçük, tek renkli SVG çizgi ikonları (ör. tik işareti) veya net metin etiketleri kullanılır.
- **Reaktif Güncelleme:** Dosya sisteminde herhangi bir `.md` dosyası değiştiğinde (kullanıcı veya AI ajanı tarafından), tüm rozetler, listeler ve harita düğümleri yeniden çizilir.
- **Mobil ve Dar Bölme Uyumu:** Obsidian'da bölünmüş ekran (split pane) daraldığında `hero-row` ve `map-grid` otomatik olarak tek sütunlu dikey düzene geçer.
- **Klavye Kısayolları (Faz 2 Hedefi):**
  - `1–4`: Sekmeler arası geçiş (*Bugün / Odak / Inbox / Sayaç*)
  - `Space`: Sayaçta başlat / duraklat
  - `p` / `r` / `a`: Seçili Inbox öğesini *Proje / Kaynak / Arşiv* yap
