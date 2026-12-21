# UX ROADMAP (v0.2): Derin PARA Deneyimi ve Akıcı Eylem Katmanı

> **Belge amacı:** `roadmap.md` içindeki M0–M9 çekirdek sürümler tamamlandıktan sonra tespit edilen **arayüz/etkileşim eksiklerini**, **Areas (Sorumluluk Alanları) komuta sayfası mimarisini** ve **günlük sürtünmeyi sıfırlayan UX geliştirmelerini** uygulanabilir kilometre taşlarına böler.
> **İlişkili belgeler:** Temel veri sözleşmesi için `roadmap.md`, ürün vizyonu için `grand_plan.md`, görsel dil için `dashboard_design_spec.md`.

---

## 1. Mimari Karar: `Area` Tıklanınca Neden Yalnızca Not Değil, "Alan Sayfası" Açılmalı?

### 1.1. Mevcut Sorun
Şu an `AREAS.` ekranı yalnızca bir giriş listesi gibi davranıyor ve bir alana (ör. *Sağlık*, *Ürün*, *Finans*) tıklandığında kullanıcıyı doğrudan ham `.md` dosyasına atıyor. Oysa:

1. **Zihinsel model kırılması:** `PROJELER.` ekranında bir projeye tıklamak **Proje Komuta Sayfasını** (`ProjectDetailView`) açarken, `AREAS.` ekranında başlığa tıklamak boş bir Markdown sekmesi açıyor.
2. **PARA metodolojisine aykırılık:** Tiago Forte'nin PARA sisteminde bir *Area* tekil bir metin belgesi değil; **sürekli belirli bir standartta tutulması gereken yaşam/iş sorumluluğu** ve o sorumluluğa hizmet eden **Projeler + Kaynaklar (Resources)** kümesinin çatı konteyneridir.
3. **İhmal körlüğü:** Hangi sorumluluk alanında hiç aktif proje kalmadığı, hangisine bu hafta hiç odak süresi (`spent`) ayrılmadığı veya o alana ait kaynak notlarının neler olduğu düz listede okunamıyor.

### 1.2. Tasarım Kuralı: Tutarlı Çift Katmanlı Gezinme

Tüm konteyner türlerinde (`Project` ve `Area`) aynı etkileşim kuralı geçerli olmalıdır:

- **Kart / Başlık tıklaması → Komuta Detay Görünümü (`ProjectDetailView` / `AreaDetailView`)**
- **`Ctrl/Cmd + Tık` veya sağ üstteki `Notu aç` / `Yana aç` düğmesi → Ham Markdown dosyası**
- *Resources* ve *Inbox* notları ise doğaları gereği içerik/okuma odaklı oldukları için tıklandığında notu (veya önizleme çekmecesini) açmaya devam eder.

### 1.3. Veri Sözleşmesi v2.1 Eki (`standard` alanı)

Projelerin bitiş çizgisi (`outcome`) vardır; Alanların bitiş çizgisi yoktur, **korunacak standardı (`standard`)** vardır. Geriye dönük %100 uyumlu olarak `para: area` notlarına isteğe bağlı tek bir YAML alanı eklenir:

```yaml
---
para: area
status: active
standard: Haftada en az 3 antrenman ve 7.5 saat uyku ortalaması
created: 2026-12-21
---
Serbest gövde: sorumluluk manifestosu, prensipler, rutin kontrol listeleri.
```

> **Senkron güvenliği:** Mevcut kural korunur; eklenti gövde metnine dokunmaz, `standard` alanını yalnızca `processFrontMatter` ile günceller. Gövde metni Alan sayfasında salt okunur özet (`excerpt`) olarak gösterilir.

---

## 2. Önceliklendirilmiş UX Geliştirme Alanları

| Kod | Geliştirme Alanı | Çözülen Temel Sürtünme | Etki |
| :-: | :--- | :--- | :-: |
| **U1** | **Alan Komuta Sayfası (`AreaDetailView`)** | Areas'ın düz liste kalması; alan → proje → kaynak bağının kopuk olması | Çok Yüksek |
| **U2** | **Satır İçi Görev Düzenleme (`time`, `estimate`, `priority`, `due`)** | Şemada var olan saat/öncelik/süre alanlarını değiştirmek için YAML açma zorunluluğu | Çok Yüksek |
| **U3** | **`BUGÜN.` Akıllı Hızlı Ekleme (Not vs. Görev)** | Bugün yapılacak bir görevi eklemek için Inbox → Triyaj → Planla döngüsü (3–4 adım) | Yüksek |
| **U4** | **Proje Detay v2 (Düzenlenebilir Meta + Bağlı Kaynaklar)** | Proje oluşturulduktan sonra alan/tarih değiştirememe ve ilgili kaynakları görememe | Yüksek |
| **U5** | **Planlayıcı Sürükle-Bırak ve Zaman Blokları** | Görevleri günlere ve saat dilimlerine tek hamlede yerleştirememe | Orta–Yüksek |
| **U6** | **5 Saniyelik "Geri Al" (*Undo*) Ağı** | Tek tıkla arşivleme/bırakma/triyaj işlemlerinde hata yapma çekincesi | Orta–Yüksek |
| **U7** | **Mini Sayaç Kontrolleri ve Kompakt Yan Panel** | Not yazarken sayacı duraklatmak için dashboard'a dönme zorunluluğu | Orta |

---

## 3. Kilometre Taşları ve Uygulama Planı

```mermaid
flowchart LR
    U1["U1: Area Detay & Seçici"] --> U4["U4: Proje Detay v2"]
    U2["U2: Satır İçi Görev & Menü"] --> U3["U3: Akıllı Hızlı Ekleme"]
    U2 --> U5["U5: Planlayıcı Sürükle-Bırak"]
    U6["U6: Geri Al (Undo) Katmanı"] --> U7["U7: Mini Sayaç & Panel Cilası"]
```

Her kilometre taşı sonunda `npm run lint`, `npm run build` ve birim testleri sıfır hatayla geçmeli; her faz tek başına kullanılabilir olmalıdır.

---

### U1 — Alan Komuta Sayfası (`AreaDetailView`) ve Alan Seçici
**Amaç:** `AREAS.` bölümünü statik bir listeden, yaşam/iş sorumluluklarının yönetildiği tam teşekküllü bir PARA katmanına yükseltmek.

- [x] **Şema & Aksiyonlar:** `ContainerItem` tipine isteğe bağlı `standard?: string` alanını ekle (`schema.ts`); proje ve kaynaklara alan bağlama/değiştirme yardımcısını (`setContainerArea`) ekle (`actions.ts`).
- [x] **Zenginleştirilmiş `AREAS.` Kart/Liste Görünümü:**
  - Her alan satırında: `standard` alt başlığı (varsa), aktif/bekleyen proje sayısı, kaynak sayısı, bu hafta ayrılan odak süresi ve *"Aktif proje yok"* (ihmal/sessiz alan) rozeti.
  - Henüz `.md` dosyası açılmamış örtük alanları (*projelerde adı geçen `area` değerleri*) tek tıkla tam Alan sayfasına dönüştürme.
- [x] **`AreaDetailView` Ekranı:**
  - Üst çubuk: `← Areas`, sağda `Notu aç`, `Yana aç` ve `+ Bu alanda proje`.
  - Başlık + satır içi düzenlenebilir **Korunan standart (`standard`)** kartı + Alan notunun gövde özeti (`excerpt`).
  - Özet metrik şeridi: *Aktif proje*, *Açık görev*, *Bu hafta odak*, *Kaynak sayısı*.
  - **Bağlı Projeler** bölümü (ilerleme çubuklu kartlar + mevcut alansız projeyi bağlama + yeni proje oluşturma).
  - **Bağlı Kaynaklar (`Resources`)** bölümü (`+ Bu alana kaynak ekle` çubuğu + tek tıkla okuma veya projeye dönüştürme).
  - **Arşivlenmiş Projeler** daraltılabilir geçmiş bölümü.
- [x] **Otomatik Tamamlamalı Alan Seçici (`AreaPicker`):** `NewProjectModal` içinde düz metin kutusu yerine mevcut alanları öneren ve yeni alan yaratmaya izin veren seçici.
- **Bitti tanımı:** Kullanıcı bir sorumluluk alanına tıkladığında o alanın standardını, projelerini, kaynaklarını ve odak yükünü tek ekranda görüp yönetebiliyor.

---

### U2 — Satır İçi Görev Düzenleme ve Bağlam Menüsü
**Amaç:** Markdown dosyasını açmadan görevlerin tüm planlama niteliklerini 1–2 tıkla değiştirebilmek.

- [x] **Aksiyon Katmanı:** `actions.ts` içine `updateTaskMeta(file, { time, estimate, priority, due, scheduled })` metodunu ekle.
- [x] **Hızlı Düzenleme Popover / Satır İçi Çip Kontrolleri (`taskRow.ts` & `TodayView.ts`):**
  - Görev satırında saat (`09:00` veya `+ Saat`), tahmini süre (`25d`) ve öncelik (`P1`–`P3` renkli nokta/etiket) alanlarını tıklanabilir yap.
  - Tek tıkla hazır süreler (`15 / 25 / 50 / 90 dk`) ve hızlı saat seçimi.
- [x] **Obsidian Yerel Sağ Tık Menüsü (`Menu`):**
  - Her görev satırına ve Planlayıcı kartına sağ tıklanınca: *Odaklan*, *Bugüne planla*, *Yarına ertele*, *Haftaya al*, *Planlamayı kaldır*, *Öncelik (Yüksek / Normal / Düşük)*, *Projeyi değiştir*, *Notu yeni bölmede aç*, *Bırak (Drop)*.
- **Bitti tanımı:** Bir görevin saati, tahmini süresi, önceliği ve tarihi hiçbir `.md` dosyası açılmadan panel üzerinden güncellenebiliyor.

---

### U3 — `BUGÜN.` Akıllı Hızlı Yakalama Çubuğu
**Amaç:** Düşünce yakalama (*Inbox*) ile doğrudan görev ekleme (*Task*) arasındaki 3 adımlık sürtünmeyi kaldırmak.

- [x] **Çift Modlu Yakalama Çubuğu (`captureBar.ts`):**
  - Varsayılan mod: **Inbox notu** (`Bir düşünce yakala…`).
  - Tek tıkla (veya `Tab` ile) geçiş yapılan **Görev modu**: seçili güne (`selectedDay`) doğrudan `type: task` oluşturur; yanında opsiyonel mini **Proje seçici hap** bulunur.
- [x] **Hafif Doğal Kısayol Ayrıştırması (İsteğe Bağlı Tokenlar):**
  - Görev modunda yazılan `Fiyatlandırma sayfasını test et 45dk 14:30 !1` ifadesinden süre (`estimate: 45`), saat (`time: "14:30"`) ve öncelik (`priority: 1`) tokenlarını otomatik ayıklayıp önizleme rozeti olarak gösterme.
- **Bitti tanımı:** `BUGÜN.` ekranından tek satır yazıp `Enter`'a basarak doğrudan bugünün ajandasına saatli/süreli görev düşürülebiliyor.

---

### U4 — Proje Detay v2 (`ProjectDetailView` Zenginleştirmesi)
**Amaç:** Proje detay ekranını yalnızca görev listesinden çıkarıp tam bir proje çalışma masasına dönüştürmek.

- [x] **Düzenlenebilir Başlık Rozetleri:**
  - `Aktif / Beklemede` durum çipi (tıkla → değiştir).
  - `Alan` çipi (`+ Alan bağla` veya mevcut alanı değiştir → `AreaPicker` / ilgili `AreaDetailView`'a git).
  - `Hedef tarih (due)` çipi (tıkla → tarih seçici / temizle).
- [x] **Proje Notu Önizleme & Yan Bölmede Açma:**
  - Proje `.md` dosyasının gövde özetini (`excerpt`) veya ilk birkaç satırını `Outcome` kartının altında katlanabilir not özeti olarak gösterme.
  - **`Yana aç`** (`workspace.getLeaf('split')`) butonu ile sol tarafta görevleri yönetirken sağ tarafta proje notunu yazabilme.
- [x] **İlgili Kaynaklar Rafı:**
  - Projenin bağlı olduğu `Area` altındaki `para: resource` notlarını sayfanın altında *"İlgili kaynaklar"* olarak listeleme.
- **Bitti tanımı:** Bir projenin alanı, teslim tarihi, not gövdesi ve referans kaynakları proje detay ekranından ayrılmadan yönetilebiliyor.

---

### U5 — Planlayıcı (`PLANLAYICI.`) Sürükle-Bırak ve Zaman Dilimleri
**Amaç:** Haftalık ve günlük bloklamayı görsel ve zahmetsiz hâle getirmek.

- [x] **Gün Şeridine Sürükle-Bırak:**
  - Sol `Plansız` listesindeki veya sağ zaman çizelgesindeki bir görev kartını üstteki 7 günlük şeritte herhangi bir güne sürükleyip bırakınca `scheduled` alanını o güne güncelleme (bırakma hedefi vurgusu ile).
- [x] **Zaman Dilimi Yuvaları (Time Buckets):**
  - Sağ sütunu **Sabah (`09:00`)**, **Öğle (`13:00`)**, **Öğleden sonra (`16:00`)**, **Akşam (`19:00`)** ve **Gün içinde (saatsiz)** yuvalarına ayırma.
  - Kartı ilgili yuvaya bırakınca hem `scheduled` hem varsayılan `time` değerini atama; `Plansız` sütununa geri sürükleyince planlamayı kaldırma.
- [x] **Kapasite Göstergesi:**
  - Günlük toplam planlanan dakika makul eşiği (ör. `6s` / ayarlardan belirlenebilir) aştığında sağ üstte nazik **aşırı yükleme uyarısı** gösterme.
- **Bitti tanımı:** Haftalık planlama yalnızca fareyle sürükle-bırak (veya mevcut tek tık butonlarla) saniyeler içinde tamamlanabiliyor.

---

### U6 — Güvenli Eylem Ağı: 5 Saniyelik "Geri Al" (*Undo Toast*)
**Amaç:** Hızlı triyaj ve tek tuş kısayollarını (`t`, `p`, `r`, `a`) hata korkusu olmadan kullanabilmek.

- [x] **Tersinir İşlem Kaydı (`UndoManager`):**
  - `ParaActions` içinde dosya taşıma ve frontmatter yamalarından hemen önce `{ previousPath, currentPath, previousFrontmatter }` kaydını bellekte tutan tek adımlı (veya son 10 işlemlik) geri alma yığını.
- [x] **Etkileşimli Bildirim + Kısayol:**
  - Arşivleme, bırakma, göreve/projeye/kaynağa çevirme ve tamamlama sonrasında özel durum çubuğu / panel içi toast üzerinde **`Geri al`** düğmesi (5 sn görünür) ve dashboard odaklıyken `Ctrl/Cmd + Z` kısayolu.
- **Bitti tanımı:** Yanlışlıkla arşivlenen veya bırakılan bir Inbox notu/görev tek tıkla eski klasörüne ve eski YAML durumuna eksiksiz dönüyor.

---

### U7 — Not Yazarken Mini Sayaç Kontrolleri ve Kompakt Yan Panel
**Amaç:** Dashboard kapalıyken ve kullanıcı Markdown notu yazarken bile komuta merkezinin yardımcı kalması.

- [x] ** Yan Panel Mini Sayaç Kontrolleri (`railNav.ts`):**
  - Sol alttaki aktif sayaç satırında görev adını (kısaltılmış), geri sayımı, **Duraklat / Devam (`⏯`)** butonunu ve **Kapat (`×`)** butonunu yan yana sunma.
- [x] **Kompakt / Dar Yan Panel Uyumu:**
  - Obsidian sol bölmesi daraltıldığında (`container-type: inline-size` `< 150px`) metin etiketlerini gizleyip yalnızca ikonları ve sayı rozetlerini ortalayan **Mini Rail** moduna geçiş.
- [x] **Evrensel Yeni Sekme / Bölme Davranışı:**
  - Eklentideki tüm not/görev başlıklarında `Ctrl/Cmd + Tık` (ve orta tık) ile yeni sekmede, `Ctrl/Cmd + Alt + Tık` ile yan bölmede (*split*) açma standardı.
- **Bitti tanımı:** Kullanıcı bir proje notunda yazı yazarken sekme değiştirmeden sol alttan Pomodoro'yu duraklatıp devam ettirebiliyor ve paneli daralttığında arayüz kırılmadan ikon şeridine dönüşüyor.
