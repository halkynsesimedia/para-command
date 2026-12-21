# ROADMAP: PARA Komuta Merkezi — Görev Katmanı ve Odak Modu

> **Belge amacı:** `grand_plan.md` ve `dashboard_design_spec.md` arasındaki çelişkileri gidermek, **Proje → Görev → Odak seansı** katmanını tanımlamak ve geliştirmeyi her biri tek başına çalışır durumda teslim edilebilen kilometre taşlarına bölmek.
> **Öncelik:** Bu belge `grand_plan.md` ile çeliştiği yerlerde **bu belge geçerlidir**.
> **Sonraki faz (v0.2 UX & Area Detay Yol Haritası):** M0–M9 sonrası `AreaDetailView`, satır içi görev düzenleme, akıllı yakalama, sürükle-bırak planlayıcı ve Geri Al (Undo) adımları için `ux_roadmap.md` dosyasına bak.

---

## 0. Kuzey Yıldızı

> Eklenti bir not tarayıcısı değil, bir **karar ve eylem panelidir**. Her ekran şu sorulardan birine cevap verir:
> **"Şimdi ne yapmalıyım?"**, **"Neye karar vermem gerekiyor?"**, **"Neler takılı kaldı?"**

Bundan üç tasarım kuralı çıkıyor:

1. **Her aktif projenin bir sonraki görevi olmalı.** Açık görevi olmayan proje "takılı" sayılır ve panelde kırmızıyla işaretlenir.
2. **Her görev tek tıkla odak seansına dönüşebilmeli.** Panelde "Odaklan" düğmesi her yerde bulunur.
3. **Klasör ağacı arayüzde hiç görünmez.** Dosyalar yalnızca depolama katmanıdır; bütün gruplama YAML üzerinden yapılır.

---

## 1. Çelişkiler ve Kararlar

| # | Çelişki | Karar |
| :- | :--- | :--- |
| C1 | Şemada görev kavramı yok, ama ajanda görev listeliyor. | Yeni **`type: task`** notları eklenir. Her görev, kendi frontmatter'ı olan ayrı bir `.md` dosyasıdır ve `project:` bağlantısı taşır. |
| C2 | Görevleri proje notunun içine checkbox olarak yazmak, "eklenti gövde metnine dokunmaz" kuralını bozar. | Görevler **ayrı dosya** olur. Eklenti dosyaları yalnızca **oluşturur**, sonrasında yalnızca `processFrontMatter` ile günceller. Bu yöntem senkron ve AI ajanı açısından güvenlidir. |
| C3 | `para: archive` ile `status: done` aynı anlamı iki farklı alanda taşıyor. | `para` = konteynerin PARA kategorisi, `status` = yaşam döngüsü. Proje tamamlanınca **ikisi birlikte** güncellenir (`status: done`, `para: archive`, `archived: tarih`). Görevlerin `para` alanı yoktur; görünürlüklerini projeden devralırlar. |
| C4 | "Görev / Proje yap" düğmesi iki farklı şeyi tek düğmede birleştiriyor. | Inbox'ta **iki ayrı aksiyon** olur: **Göreve çevir** (proje seçici açılır, toplam 2 tık) ve **Proje yap**. |
| C5 | Sayaçtaki "Tamamla → Arşiv" tek bir seansla bütün projeyi arşivliyor. | Seans bitişi ≠ görev bitişi ≠ proje bitişi. Sayaçtaki düğmeler: **Seansı bitir** ve **Görevi tamamla**. Bir projenin bütün görevleri bitince proje panelinde **"Projeyi kapat?"** önerisi çıkar. |
| C6 | Tasarım "Saat" gösteriyor, şemada saat alanı yok. | Görevlere isteğe bağlı **`time: HH:mm`** alanı eklenir. Saati olmayan görevler ajandada "Gün içinde" grubunda listelenir. |
| C7 | ODAK haritası "ayrılan dakika" kullanıyor, ama bu verinin kaynağı belli değil. | **`estimate`** (planlanan dakika) ve **`spent`** (seanslardan biriken gerçek dakika) görev düzeyinde tutulur, proje ve alan düzeyinde toplanır. Harita plan ile gerçekleşeni karşılaştırır. |
| C7b | Pomodoro süreleri sabit mi olacak? | Hazır profiller + **Özel** seçenek: *Klasik* 25/5/15 (varsayılan), *Derin* 50/10/30, *Kısa* 15/3/10. Özel profilde odak, kısa mola, uzun mola ve uzun molaya kadar seans sayısı elle girilir. Profil hem ayarlardan hem SAYAÇ ekranından seçilebilir. |
| C8 | Sayaç durumu nerede saklanacak? `data.json` Syncthing ile senkronlanıp çakışma yaratır. | Çalışan sayaç durumu **cihaza yerel** tutulur (`app.saveLocalStorage`). Sayaç tik saymaz, **bitiş zaman damgası** saklar; böylece görünüm kapansa da süre doğru kalır. Kalıcı sonuç, seans bitince göreve tek bir atomik yazımla işlenir. |
| C9 | Klasör düzeni ile YAML öncelikli yaklaşım çakışıyor; dış değişikliklerde otomatik taşıma senkron çakışması yaratabilir. | **Birinci kademe PARA klasörleri** kullanılır (bkz. 2.3). Kaynak doğruluk **YAML'dir**; klasör, onun düzenli bir yansımasıdır. Eklenti **kendi aksiyonlarında** dosyayı doğru klasöre taşır. AI ajanı veya başka bir araç YAML'i dışarıdan değiştirirse dosya **taşınmaz**; panelde "Yanlış klasörde" uyarısı ve **Düzelt** düğmesi çıkar. |
| C10 | "Obsidian açılınca dashboard gelsin" isteği kullanıcının kendi düzenini ezebilir. | Ayar açıksa ve dashboard zaten açık değilse ana alanda bir kez açılır. Ayar varsayılan olarak açık gelir. |
| C11 | Ağdan font yüklemek Obsidian kurallarına aykırı. | `var(--font-interface)` ve sistem font yığını kullanılır. Dev başlık etkisi font ağırlığı ve harf aralığıyla elde edilir. |
| C12 | Aynı ayrıştırma mantığı AI ajanının yazdığı "kirli" YAML ile kırılabilir. | Toleranslı bir **normalizer** yazılır: büyük/küçük harf farkı, `"[[Link]]"` ile düz metin, tarih biçimleri. Geçersiz değerler **sessizce düşmez**; panelde "Şema uyarısı" rozeti olarak görünür. |

---

## 2. Veri Sözleşmesi v2

### 2.1. Konteyner notları (Project / Area / Resource / Archive / Inbox)

```yaml
---
para: project            # inbox | project | area | resource | archive
area: "[[Sağlık]]"       # project/resource için bağlı alan (link veya düz metin)
status: active           # active | waiting | done | dropped
due: 2026-12-30          # project için hedef tarih
outcome: 10K'yı 55 dk altında koşmak   # projenin "bitti" tanımı
created: 2026-12-21
archived: 2027-01-05     # yalnızca arşivlenince yazılır
---
```

### 2.2. Görev notları (yeni)

```yaml
---
type: task
project: "[[10K hazırlığı]]"   # zorunlu değil; boşsa "Projesiz görev" sayılır
status: todo             # todo | doing | done | dropped
scheduled: 2026-12-21    # hangi gün yapılacak (ajandayı besler)
time: "07:30"            # isteğe bağlı
due: 2026-12-24          # isteğe bağlı sert son tarih
estimate: 50             # planlanan dakika
pomodoros: 2             # tamamlanan seans sayısı (eklenti yazar)
spent: 50                # biriken gerçek dakika (eklenti yazar)
priority: 1              # 1 (yüksek) – 3 (düşük), isteğe bağlı
completed: 2026-12-21    # status: done olunca yazılır
created: 2026-12-21
---
Serbest gövde: notlar, bağlantılar, alt adımlar.
```

### 2.3. Klasör Düzeni (birinci kademe PARA)

```text
<vault>/
├── 0 Inbox/                      # para: inbox notları
│   └── Tasks/                    # projesiz görevler (karar bekleyen)
├── 1 Projects/
│   └── 10K hazırlığı/            # her proje kendi klasörü
│       ├── 10K hazırlığı.md      # proje notu (para: project)
│       └── Tasks/                # projenin görevleri (type: task)
├── 2 Areas/
│   └── Sağlık.md                 # para: area
├── 3 Resources/
│   └── Nefes ritmi.md            # para: resource
└── 4 Archive/
    └── 10K hazırlığı/            # arşivlenen proje klasörü (görevleriyle birlikte)
```

- Klasör adları ayarlardan değiştirilebilir; varsayılanlar yukarıdaki gibidir.
- **Proje arşivlenince** proje klasörü görevleriyle birlikte `4 Archive/` altına taşınır (`fileManager.renameFile`, böylece bağlantılar güncellenir).
- **Inbox → Göreve çevir:** not `1 Projects/<Proje>/Tasks/` altına taşınır; `para` silinir, `type: task` ve `project` yazılır.
- **Inbox → Proje yap:** `1 Projects/<Ad>/<Ad>.md` olarak taşınır.
- **Inbox → Kaynak / Arşiv:** `3 Resources/` veya `4 Archive/` altına taşınır.
- Görevin hangi projeye ait olduğunu klasör değil, **`project:` alanı** belirler. Klasör yalnızca düzen içindir.

**Türetilmiş kurallar (dosyaya yazılmaz, eklentide hesaplanır):**
- Görevin alanı = projesinin alanı.
- Projesi `archive` veya `done` olan görevler aktif görünümlerden gizlenir.
- Bir projenin **ilerlemesi** = biten görev sayısı / iptal edilmemiş görev sayısı.
- **Sonraki görev** = projenin `todo/doing` durumundaki görevleri arasında önce `doing`, sonra `scheduled`, sonra `priority`, sonra `created` sırasına göre ilk görev.
- `next_action` alanı **kaldırılır**; yerini "sonraki görev" alır. Eski notlarda `next_action` varsa salt okunur gösterilir.

---

## 3. Ekran Seti (Kontrol Paneli)

| Kısayol | Ekran | Cevapladığı soru | Ana içerik |
| :-: | :--- | :--- | :--- |
| 1 | **BUGÜN.** | Şimdi ne yapmalıyım? | Hafta şeridi, saatli ve saatsiz görevler, gecikenler, "Odaklan" düğmeleri, hızlı yakalama |
| 2 | **PROJELER.** | Projelerim nerede duruyor? | Proje kartları: ilerleme çubuğu, son tarihe kalan gün, sonraki görev, takılı/eski uyarısı |
| 3 | **INBOX.** | Neye karar vermem gerekiyor? | Triyaj kartları: Göreve çevir / Proje yap / Kaynak yap / Arşivle |
| 4 | **ODAK.** | Zamanım nereye gidiyor? | Alan ve proje bazında topografik harita (plan ve gerçekleşen), inspector |
| 5 | **SAYAÇ** | Tek bir şeye odaklan | Pomodoro halkası, görev bağlamı, seans ve mola döngüsü |
| — | **Proje detayı** | Bu proje için ne kaldı? | Outcome, görev listesi (sıralanabilir), görev ekleme, bağlı kaynaklar, "Projeyi kapat" |

Sidebar sabit kalır: Hızlı yakala, ekranlar ve canlı rozetleri, sabitlenmiş projeler, alt kısımda çalışan sayaç göstergesi.

---

## 4. Proaktif Mekanikler

| Mekanik | Tetik | Panelde görünüşü |
| :--- | :--- | :--- |
| **Takılı proje** | Aktif proje + açık görev yok | Kartta kırmızı "Sonraki görev yok" etiketi ve **+ Görev ekle** düğmesi |
| **Eski proje** | Aktif proje + N gündür (varsayılan 14) hiçbir görevine dokunulmamış | Soluk kart + "Devam / Beklet / Arşivle" seçenekleri |
| **Gecikme** | `due` veya `scheduled` < bugün ve görev bitmemiş | BUGÜN ekranının en üstünde "Gecikenler" bandı: **Bugüne al / Yeniden planla / Bırak** |
| **WIP sınırı** | Aktif proje sayısı > sınır (varsayılan 7) | PROJELER başlığında uyarı; yeni proje oluştururken "birini beklet" önerisi |
| **Inbox baskısı** | Inbox > 0 | Sidebar rozeti; Inbox > 10 olunca rozet vurgu rengine geçer |
| **Günü planla** | O gün için planlanmış görev yok | BUGÜN ekranında "Bugün için 3 görev seç" kartı; sonraki görevlerden önerir |
| **Haftalık gözden geçirme** | Haftanın seçilen günü | Rehberli akış: Inbox'ı sıfırla, takılı projeler, eski projeler, gelecek haftanın planı |

Bildirimler yalnızca panel içinde gösterilir; araya giren `Notice` mesajı sadece sayaç bitişinde çıkar.

---

## 5. Pomodoro Durum Makinesi

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Focus: Odaklan (görev seçili)
    Focus --> Paused: Duraklat
    Paused --> Focus: Devam
    Focus --> SessionEnd: süre doldu / Seansı bitir
    SessionEnd --> ShortBreak: seans sayısı < 4
    SessionEnd --> LongBreak: her 4. seansta
    ShortBreak --> Focus: Devam (aynı görev)
    LongBreak --> Focus: Devam
    ShortBreak --> Idle: Bitir
    LongBreak --> Idle: Bitir
    Focus --> TaskDone: Görevi tamamla
    TaskDone --> Idle
```

- **SessionEnd** anında göreve tek bir `processFrontMatter` yazımı yapılır: `pomodoros += 1`, `spent += geçen dakika`, gerekirse `status: doing`.
- **TaskDone** anında: `status: done`, `completed: bugün`. Projenin açık görevi kalmadıysa "Projeyi kapat?" önerisi kuyruğa alınır.
- Süreler profil ile seçilir (C7b): *Klasik* 25/5/15, *Derin* 50/10/30, *Kısa* 15/3/10 veya *Özel*. Uzun molaya kadar seans sayısı varsayılan 4'tür ve değiştirilebilir.
- Durum yerel olarak `{ taskPath, phase, endsAt, pausedRemaining, cycle }` şeklinde saklanır. Obsidian yeniden açıldığında sayaç kaldığı yerden devam eder.
- Durum çubuğunda kalan süre ve görev adı görünür; tıklanınca SAYAÇ ekranı açılır.

---

## 6. Kilometre Taşları

Her kilometre taşının sonunda `npm run build` ve `npm run lint` temiz geçer ve eklenti gerçek bir vault'ta yüklenip denenebilir.

### M0 — Temizlik ve İskelet
- [x] Manifest: `id: para-command`, ad, açıklama, `minAppVersion` belirlenir.
- [x] Şablon kodu temizlenir; `src/` klasör yapısı kurulur (`data/`, `views/`, `ui/`, `settings/`, `utils/`).
- [x] Ayarlar iskeleti: PARA klasör adları, açılışta dashboard, pomodoro profili ve özel süreler, WIP sınırı (7), eski proje eşiği (14 gün).
- **Bitti tanımı:** Eklenti boş bir dashboard sekmesi açıyor ve ayarlar kaydediliyor.

### M1 — Veri Katmanı
- [x] `types.ts`: `ParaKind`, `ProjectItem`, `TaskItem`, `SchemaIssue`.
- [x] `schema.ts`: toleranslı normalizer. Obsidian'dan bağımsız saf fonksiyon olarak yazılır, böylece test edilebilir.
- [x] `vaultIndex.ts`: başlangıçta tek tarama; `metadataCache` olaylarından `changed`, `vault` olaylarından `rename`/`delete` dinlenir; artımlı güncelleme yapılır; abonelere 150 ms debounce ile `onChange` yayılır.
- [x] `selectors.ts`: bugünün görevleri, gecikenler, proje ilerlemesi, sonraki görev, takılı/eski projeler.
- [x] `paths.ts`: PARA klasör düzeni (2.3), beklenen konum hesabı ve "yanlış klasörde" tespiti.
- [x] `actions.ts`: yakala, göreve çevir, proje oluştur, görev oluştur, görev durumunu değiştir, projeyi kapat, arşivle ve gerektiğinde doğru klasöre taşı.
- **Bitti tanımı:** Bir YAML alanı dışarıdan (ör. terminalden) değiştirildiğinde indeks 1 saniye içinde güncelleniyor.

### M2 — Kabuk ve Tasarım Sistemi
- [x] `ParaDashboardView` sekme yönlendirmesi; `ParaSidebarView`.
- [x] `styles.css` içinde `.para-*` tokenları ve temel bileşenler (başlık, kart, rozet, birincil/ikincil düğme, boş durum).
- [x] Açılışta dashboard (C10); dar bölmede tek sütun düzeni.
- **Bitti tanımı:** Sidebar ile 5 ekran arasında geçiş yapılıyor ve rozetler canlı güncelleniyor.

### M3 — Yakalama ve INBOX.
- [x] Hızlı yakala: sidebar düğmesi, komut ve BUGÜN'deki yakalama çubuğu.
- [x] Triyaj kartları ve proje seçici (`FuzzySuggestModal`, içinde "+ Yeni proje" seçeneği).
- [x] Boş Inbox durumu.
- **Bitti tanımı:** Bir fikir en fazla 2 tıkla bir projenin görevi oluyor.

### M4 — PROJELER. ve Görev Katmanı
- [x] Proje kartları: ilerleme, kalan gün, sonraki görev, takılı/eski etiketi.
- [x] Proje detay ekranı: outcome, görev listesi, satır içi görev ekleme, tamamlama ve planlama (bugün/yarın/tarih).
- [x] Projeyi kapatma akışı (C5).
- **Bitti tanımı:** Bir proje oluşturuluyor, görevleri ekleniyor ve kapatılıp arşive düşüyor; bu süreçte dosya ağacına hiç gerek kalmıyor.

### M5 — BUGÜN.
- [x] Hero alanı ve özet sayaçlar; hafta şeridi (gün seçilince ajanda o güne geçer).
- [x] Ajanda: Gecikenler bandı, saatli görevler, "Gün içinde" grubu.
- [x] "Günü planla" kartı.
- **Bitti tanımı:** Güne bu ekrandan başlanıp bütün günlük kararlar burada verilebiliyor.

### M6 — Odak Modu (Pomodoro)
- [x] `focus/timer.ts`: durum makinesi (saf fonksiyon) ve `endsAt` tabanlı zamanlama.
- [x] SAYAÇ ekranı: 48 çentikli halka, görev bağlamı, kontroller.
- [x] Seans yazımı (C8), durum çubuğu göstergesi, bitiş bildirimi.
- [x] Her yerdeki "Odaklan" düğmelerinin sayaca bağlanması.
- **Bitti tanımı:** Bir seans tamamlanınca görevin `pomodoros` ve `spent` alanları artıyor; Obsidian yeniden başlatılsa da sayaç doğru devam ediyor.

### M7 — ODAK. Haritası
- [x] Alan ve proje kümeleri için SVG eşyükselti halkaları; yarıçap `estimate`, dolgu yoğunluğu `spent` ile ölçeklenir.
- [x] Zaman filtresi: bu hafta / bu ay / tümü.
- [x] Inspector: toplamlar, bağlı görevler, sonraki görev, "Bu odakta başlat".
- **Bitti tanımı:** Planlanan ile gerçekleşen arasındaki fark tek bakışta okunuyor.

### M8 — Proaktif Katman
- [x] Eski proje, WIP sınırı ve gecikme aksiyonları (bölüm 4).
- [x] Haftalık gözden geçirme akışı.
- [x] Şema uyarıları paneli (C12).
- **Bitti tanımı:** Panel, kullanıcı sormadan takılı ve unutulmuş işleri öne çıkarıyor.

### M9 — Cila ve Yayın
- [x] Klavye kısayolları (1–5, Space, p/r/a/t).
- [x] Mobil ve dar ekran testi; erişilebilirlik (odak halkaları, `aria-label`).
- [x] AI ajanı için vault kökünde `AGENTS.md` şema yönergesi (bu belgenin 2. bölümü).
- [x] README, sürüm `0.1.0`, yerel yayın artefaktları (`main.js`, `manifest.json`, `styles.css`).

```mermaid
flowchart LR
    M0 --> M1 --> M2 --> M3 --> M4 --> M5 --> M6 --> M7 --> M8 --> M9
    M4 -. "görev verisi" .-> M6
    M6 -. "spent verisi" .-> M7
```

> [!NOTE]
> M0–M4 birlikte **kullanılabilir MVP**'yi oluşturur. M6 (Pomodoro), M5'ten bağımsız olarak M4'ün hemen ardından da yapılabilir.

---

## 7. Kapsam Dışı (Şimdilik)

- Notların gövdesindeki `- [ ]` satırlarını görev olarak okumak. İleride **salt okunur içe aktarma** olarak eklenebilir.
- Tekrarlayan görevler (M9'dan sonra değerlendirilecek).
- Çok cihazlı çalışan sayaç senkronu (sayaç bilerek cihaza yereldir).
- Takvim entegrasyonları ve ağ erişimi gerektiren her şey.
