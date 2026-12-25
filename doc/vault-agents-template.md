# AGENTS.md — PARA Komuta Merkezi Vault Yönergesi

> Bu dosyayı **Obsidian vault kök dizinine** `AGENTS.md` adıyla yerleştirin.
> Host cihazdaki AI ajanlarının **`para-command`** eklentisiyle çakışmadan, doğru klasör yapısında ve canlı arayüzle (Bugün, Projects, Areas, Resources, Archive, Odak Haritası, Planlayıcı, Dot-Matrix Widget'lar) tam uyumlu çalışmasını sağlar.

---

## 1. Hızlı Karar Ağacı (Tiago Forte PARA Testi)

Yeni bir not veya bilgi kaydederken yukarıdan aşağıya ilk eşleşen kategoriyi seç (**konusuna göre değil, nerede kullanılacağına göre**):

| Sıra | Soru | `para` / `type` | Hedef Klasör |
| :-: | :--- | :--- | :--- |
| 1 | Somut bitiş tarihi/çıktısı olan aktif bir işin **tekil adımı** mı? | `type: task` | `1 Projects/<Proje>/Tasks/` |
| 2 | Belirli bir çıktısı (`outcome`) ve bitiş çizgisi olan aktif iş mi? | `para: project` | `1 Projects/<Ad>/<Ad>.md` |
| 3 | Bitiş tarihi olmayan, sürekli belirli bir **standartta (`standard`)** tutulan sorumluluk mu? | `para: area` | `2 Areas/` |
| 4 | İleride tekrar kullanılacak şablon, araştırma veya referans bilgi mi? | `para: resource` | `3 Resources/` |
| 5 | Tamamlanmış, iptal edilmiş veya artık aktif olmayan bir kayıt mı? | `para: archive` | `4 Archive/` |
| 6 | Henüz karar verilmemiş ham fikir veya projesiz görev mi? | `para: inbox` / `type: task` | `0 Inbox/` (görevse `0 Inbox/Tasks/`) |

---

## 2. Klasör Düzeni (Birinci Kademe PARA)

```text
<vault>/
├── 0 Inbox/                      # para: inbox notları (karar bekleyen)
│   └── Tasks/                    # projesiz görevler (type: task, project boş)
├── 1 Projects/
│   └── <Proje Adı>/              # her proje kendi alt klasöründe
│       ├── <Proje Adı>.md        # proje konteyner notu (para: project)
│       └── Tasks/                # projenin görevleri (type: task)
├── 2 Areas/                      # para: area (sorumluluk alanları)
├── 3 Resources/                  # para: resource (damıtılabilir kaynak havuzu)
└── 4 Archive/                    # arşivlenen tekil notlar ve proje klasörleri
```

> **Not:** Eklentide klasör adları ayarlardan değiştirilebilir; varsayılanlar yukarıdaki gibidir. Kaynak doğruluk **her zaman YAML frontmatter'dır**, klasör onun düzenli yansımasıdır.

---

## 3. YAML Frontmatter Veri Sözleşmesi

Tüm bağlantılar (`area`, `project`) çift tırnak içinde `"[[Not Adı]]"`, tüm tarihler `YYYY-MM-DD`, tüm saatler çift tırnak içinde `"HH:mm"`, tüm süreler dakika cinsinden **tam sayı** olarak yazılır.

### 3.1. Proje (`para: project`) — `1 Projects/<Ad>/<Ad>.md`

```yaml
---
para: project
area: "[[Ürün]]"                 # bağlı sorumluluk alanı (isteğe bağlı)
status: active                   # active | waiting | done | dropped
due: 2026-12-30                  # hedef tarih (isteğe bağlı)
outcome: Fiyatlandırma sayfasını yayına almak   # bitti tanımı (önerilir)
created: 2026-12-21
---
## İlgili kaynaklar ve geçmiş

- [[Eski Benzer Proje]]
- [[Web Tasarım Şablonu]]
```

> **Kickoff kuralı:** Yeni bir proje açmadan önce `3 Resources/` ve `4 Archive/` içinde ilgili notları ara; eşleşenleri yeni proje notunun gövdesinde `## İlgili kaynaklar ve geçmiş` altında wikilink olarak bağla.

### 3.2. Görev (`type: task`) — `1 Projects/<Proje>/Tasks/<Görev>.md`

```yaml
---
type: task
project: "[[Web]]"               # isteğe bağlı (boşsa scheduled/due/area/repeat/parent varsa bağımsız görev sayılır)
area: "[[Ürün]]"                 # isteğe bağlı sorumluluk alanı (proje gerektirmeyen rutinler/ayak işleri için)
parent: "[[Ana Görev]]"          # isteğe bağlı üst görev (alt görev / bağımlılık takibi için)
repeat: weekly                   # isteğe bağlı: daily | weekdays | weekly | biweekly | monthly
status: todo                     # todo | doing | done | dropped
scheduled: 2026-12-21            # ajanda ve Planlayıcı günü (isteğe bağlı)
time: "14:30"                    # tırnak içinde "HH:mm" (Planlayıcı zaman dilimini belirler)
due: 2026-12-24                  # sert son tarih (isteğe bağlı)
estimate: 45                     # planlanan süre, dakika (tam sayı)
pomodoros: 0                     # eklenti yazar — sıfırlama / düşürme
spent: 0                         # eklenti yazar (dk) — sıfırlama / düşürme
priority: 2                      # 1 (P1 yüksek) | 2 (P2 normal) | 3 (P3 düşük)
completed: 2026-12-21            # yalnızca status: done olduğunda (veya repeat ilerletildiğinde) yaz
created: 2026-12-21
---
Serbest gövde: alt adımlar, bağlantılar, notlar.
```

> **Önemli:** Görevlerin `para:` alanı **yoktur**; görünürlüklerini bağlı oldukları projeden devralırlar.
> - **Bağımsız görevler:** `project` boş olsa bile `scheduled`, `due`, `area`, `repeat` veya `parent` alanlarından biri doluysa görev `Inbox`'a düşmez; normal görev olarak **Bugün** ve **Planlayıcı**'da görünür.
> - **Tekrarlayan görevler (`repeat`):** Eklenti `repeat` tanımlı bir görevi tamamladığında kapatmak yerine `completed: bugün` yazar ve `scheduled` (varsa `due`) tarihini sonraki tekrarına (`daily`, `weekdays`, `weekly`, `biweekly`, `monthly`) otomatik taşır. Türkçe eş anlamlılar (`günlük`, `hafta içi`, `haftalık`, `2 haftada bir`, `aylık`) da desteklenir.
> - **Alt görevler (`parent`):** `parent: "[[Ana Görev]]"` tanımlanan görevler ana görevin satırında `tamamlanan/toplam alt` rozetiyle takip edilir.
> - **Zaman dilimleri:** Planlayıcı `time` değerine göre görevi otomatik gruplar: `<12:00` Sabah · `12:00–14:59` Öğle · `15:00–17:59` Öğleden sonra · `>=18:00` Akşam · boşsa Gün içinde.

### 3.3. Sorumluluk Alanı (`para: area`) — `2 Areas/<Alan>.md`

```yaml
---
para: area
status: active
standard: Haftada en az 3 antrenman ve 7.5 saat uyku ortalaması
created: 2026-12-21
---
Serbest gövde: prensipler, rutinler, kalite standartları.
```

> Projenin `outcome` (bitiş çizgisi) alanı vardır; **Alanın `standard` (korunan standart)** alanı vardır.

### 3.4. Kaynak (`para: resource`) — `3 Resources/<Kaynak>.md`

```yaml
---
para: resource
status: active
area: "[[Sağlık]]"               # bağlı alan (isteğe bağlı; boşsa Alansız havuz)
distill: raw                     # raw | summary | evergreen (CODE Damıtma aşaması)
created: 2026-12-21
---
Serbest gövde: alıntılar, özetler, şablonlar.
```

- `distill: raw` → **Ham** (yeni kaydedilmiş not)
- `distill: summary` → **Özetlendi** (işlenmiş, öne çıkarılmış)
- `distill: evergreen` → **Çekirdek** (şablon / tekrar tekrar kullanılan en değerli kaynak)

### 3.5. Arşiv (`para: archive`) — `4 Archive/`

```yaml
---
para: archive
status: done                     # done | dropped
area: "[[Ürün]]"                 # varsa önceki alan bağını koru
archived: 2026-12-21             # arşivlendiği tarih (YYYY-MM-DD)
created: 2026-12-01
---
```

### 3.6. Gelen Kutusu (`para: inbox`) — `0 Inbox/`

```yaml
---
para: inbox
created: 2026-12-21
---
Ham düşünce, fikir veya bağlantı.
```

---

## 4. Arayüz Davranışı (AI Değişikliklerinin Görsel Etkisi)

Eklenti `metadataCache.on("changed")` dinlediği için yaptığın her dosya değişikliği Obsidian arayüzüne **anlık** yansır:

- **Takılı proje uyarısı:** `para: project` + `status: active` olan bir projede açık (`todo`/`doing`) görev kalmazsa **Takılı** olarak kırmızıyla işaretlenir. (Tüm görevler `done` ise **Tamamlandı / Projeyi kapat** önerisi çıkar.)
- **Gecikme uyarısı:** Açık görevde `scheduled < bugün` veya `due < bugün` ise `BUGÜN.` ekranında **Gecikenler** bandına düşer.
- **Dot-Matrix widget & nabız:**
  - `completed` tarihi girilen görevler **Seri** odometresini ve yeşil tikli gün kapsülünü besler.
  - Açık/gecikmiş görev sayısı `BUGÜN.` üst nabız matrisindeki **kırmızı** noktaları artırır; `spent` ve `done` arttıkça **yeşil** noktalar çoğalır.
  - `Projects` skor kartı ve dot-matrix ızgara otomatik olarak `done / toplam` oranını hesaplar (`%100` → yeşil, takılı/acil teslim ≤3 gün → kırmızı, normal aktif → sarı).
- **Klasik `next_action` kaldırılmıştır:** Yazma; eklenti projenin *Sonraki görevini* açık görevler arasından otomatik seçer (`doing` → `scheduled` → `time` → `priority` → `created`).

---

## 5. AI Ajanı İçin Güvenli Çalışma Kuralları (Yap / Yapma)

**Yap**
- Mevcut notlarda **yalnızca YAML frontmatter** güncelle; kullanıcı açıkça istemedikçe gövde metnine dokunma.
- Yeni görevleri her zaman `1 Projects/<Proje>/Tasks/` altında **ayrı `.md` dosyası** olarak oluştur.
- Bir projeyi kapatırken (`para: archive`, `status: done` veya `dropped`, `archived: YYYY-MM-DD`) **önce proje klasöründe ileride işe yarayabilecek şablon/taslak/araştırma notlarını `3 Resources/` altına kurtarmayı** değerlendir (`para: resource`, `status: active`, projenin `area` bağını koru).
- Mevcut bir `resource` notunu yeni bir projede kullanırken silme/dönüştürme — proje notunun gövdesinde `[[Kaynak Adı]]` ile bağla; kaynak `3 Resources/` içinde kalsın.
- `distill` değerini yalnızca kullanıcı özetlediğinde veya şablonlaştırdığında `summary` / `evergreen` olarak yükselt.

**Yapma**
- Proje notunun gövdesine `- [ ]` checkbox listesi ekleme (görevler ayrı `type: task` dosyasıdır).
- `pomodoros` veya `spent` sayaç alanlarını sıfırlama veya küçültme (yalnızca eklenti artırır).
- `next_action` alanı üretme (kullanımdan kalktı).
- Dışarıdan YAML güncellerken eski/bilinmeyen dosya yollarını zorla yeniden adlandırma; yanlış klasörde kalan dosyalar eklentinin **Sistem sağlığı** panelinde kullanıcıya **Düzelt** önerisi olarak gösterilir.
- `.obsidian/workspace*.json` veya eklentinin yerel `localStorage` sayaç durumuna dokunma.
