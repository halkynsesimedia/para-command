# GRAND PLAN: PARA-Native Obsidian Komuta Merkezi Eklentisi

> **Belge amacı:** Bu plan, sıfırdan geliştirilecek olan yeni Obsidian eklentisinin ürün vizyonunu, **PARA metodunun gerekçeli temellerini**, teknik mimarisini, host AI ajanı entegrasyonunu, senkronizasyon stratejisini ve geliştirme yol haritasını tek kaynakta toplar.
> **Tasarım referansı:** Ayrıntılı arayüz, renk, tipografi ve ekran davranışları için `DASHBOARD_DESIGN_SPEC.md` dosyasına bak.
> **Güncel yol haritası:** Görev katmanı, Pomodoro, veri sözleşmesi v2 ve kilometre taşları için `roadmap.md` dosyasına; v0.2 UX iyileştirmeleri ve `Area` komuta sayfası mimarisi için `ux_roadmap.md` dosyasına bak. Çelişki durumunda `roadmap.md` ve `ux_roadmap.md` geçerlidir.

---

## 1. Yönetici Özeti ve Temel Kararlar

| Karar Alanı | Seçilen Yaklaşım | Gerekçe |
| :--- | :--- | :--- |
| **Platform** | Obsidian (`obsidian-sample-plugin` tabanlı özel TypeScript eklentisi) | Notlar yerel `.md` dosyaları olarak kalır; veri kilitlenmesi (vendor lock-in) olmaz ve tam arayüz özgürlüğü sunar. |
| **Organizasyon Felsefesi** | PARA-native (Klasör yerine **YAML Frontmatter + Dinamik Görünümler**) | Bir not aynı anda hem *Projects* ekranında hem de bağlı olduğu *Area* panosunda görünebilmelidir. |
| **Görsel Kimlik** | Cesur koyu tema, dev tipografi (`BUGÜN.`, `ODAK.`, `INBOX.`), tek aksiyon rengi (`#ff5a36`) | Klasik dosya ağacı yerine **aksiyona ve odaklanmaya teşvik eden** kontrol paneli hissi verir. |
| **Arayüz Katmanı** | Özel `ItemView` **Sidebar** + Özel `ItemView` **Dashboard** | Standart eklenti yamaları (*Bases*, *Dataview*, *Triage*) yerine tek ve tutarlı bir komuta deneyimi sunar. |
| **AI Ajanı Entegrasyonu** | MCP'ye ihtiyaç duymadan doğrudan dosya okuma/yazma + `metadataCache.on("changed")` | Host cihazdaki AI ajanı Markdown ve YAML düzenlediğinde eklenti arayüzü anlık olarak güncellenir. |
| **Senkronizasyon** | **İşletim sistemi katmanında** (`Syncthing` / `Git` / `iCloud Drive`) | Obsidian Sync aboneliği yoktur; uygulama kapalıyken bile AI ajanının yaptığı değişiklikler diğer cihazlara aktarılır. |

---

## 2. PARA Metodunun Gerekçeleri ve Neden "PARA-Native" Olmalı?

Tiago Forte'nin *Building a Second Brain* kitabında ortaya koyduğu **PARA metodu**, dijital bilgiyi **konularına göre değil, eyleme geçirilebilirlik (actionability) düzeyine göre** sınıflandırır.

### 2.1. Dört Kategori ve Karar Testi

Her yeni not veya kayıt yukarıdan aşağıya tek bir soruyla test edilir ve ilk eşleştiği yere alınır:

1. **Projects (`project` — Projeler)**
   - **Tanım:** Belirli bir çıktısı ve bitiş tarihi (son teslim süresi) olan kısa vadeli aktif işler.
   - **Örnekler:** Web sitesi lansmanı, 10K koşu hazırlığı, ev taşıma, tez yazımı.
   - **Gerekçe:** İnsan beyni açık uçlu sorumluluklarda değil, sonu görünen somut hedeflerde aksiyon alır. Projeler günlük odaklanmanın birincil kaynağıdır.

2. **Areas (`area` — Sorumluluk Alanları)**
   - **Tanım:** Bitiş tarihi olmayan, sürekli belirli bir standartta tutulması gereken yaşam ve iş sorumlulukları.
   - **Örnekler:** Sağlık, Finans, Ürün Geliştirme, Ekip Yönetimi.
   - **Gerekçe:** "Sağlıklı olmak" bitmez, dolayısıyla Proje değildir; "10K koşmak" ise tarihli olduğu için Projedir. İkisini ayırmak, *Projects* ekranının asla bitmeyen işlerle dolup motivasyon kırmasını önler.

3. **Resources (`resource` — Kaynaklar)**
   - **Tanım:** Şu an aktif bir projeye bağlı olmasa da ilgi duyulan, referans değeri taşıyan veya gelecekte kullanılabilecek bilgi havuzu.
   - **Örnekler:** Nefes ritmi makaleleri, arayüz tasarım notları, okuma özetleri, şablonlar.
   - **Gerekçe:** Aktif çalışma masasını temiz tutarken öğrenme ve ilham birikimini kaybetmemeyi sağlar. Yeni bir proje başladığında ilgili kaynaklar yeniden yüzeye çıkarılır (*resurfacing*).

4. **Archives (`archive` — Arşivler)**
   - **Tanım:** Diğer üç kategoride artık aktif olmayan, tamamlanmış, iptal edilmiş veya beklemeye alınmış her şey.
   - **Örnekler:** Tamamlanmış projeler, geçen yılki bütçe kayıtları, terk edilmiş fikirler.
   - **Gerekçe:** Hiçbir şeyi silme korkusu yaşamadan çalışma alanındaki zihinsel gürültüyü sıfırlar. Arşiv normal görünümlerde gizlidir ama ihtiyaç duyulduğunda anında aranabilir.

*(Yardımcı giriş noktası)* **Inbox (`inbox` — Gelen Kutusu)**
   - **Tanım:** Henüz karar verilmemiş ham yakalamaların geçici bekleme alanıdır.
   - **Gerekçe:** Yakalama (*capture*) ile sınıflandırma (*organize*) aynı anda yapıldığında sürtünme artar ve not alma alışkanlığı ölür. Inbox bu iki bilişsel modu birbirinden ayırır.

### 2.2. Klasik Klasörleme Neden Yetersiz Kalır?

- **Tek yer kısıtı:** Gerçek hayatta *"10K koşu hazırlığı"* hem aktif bir **Proje** hem de **Sağlık** *Alanının* parçasıdır. Klasör ağacı notu tek bir kutuya hapseder.
- **Statik yapı vs. dinamik yaşam döngüsü:** Bir not zamanla *Inbox → Resource → Project → Archive* geçişi yapar. Klasör taşımak manuel emek ve unutma riski taşır.
- **Klasör körlüğü:** Klasörler önem sırasını, son tarihi veya ne kadar zamandır dokunulmadığını göstermez.
- **Arşiv gürültüsü:** Arşiv klasörü her zaman göz önünde durduğunda arama ve dikkat kalitesini düşürür.

**Çözüm:** Veriyi diskte sade Markdown + YAML frontmatter olarak tutmak, ön yüzde ise kullanıcıya **ilişkisel, aksiyon odaklı ve yaşam döngüsünü otomatik yöneten bir kontrol paneli** sunmak.

---

## 3. Neden Mevcut Eklentiler Yerine Yeni Eklenti?

Mevcut ekosistemde (*PARA Navigator*, *PARA Workflower*, *PARA Review*, *Bases*, *QuickAdd*, *Triage*, *Homepage*, *Dataview*) işlevsel parçalar bulunur. Ancak:

1. Bu eklentiler birleştirildiğinde görsel bütünlük bozulur ve karmaşık ayar yükü doğar.
2. Referans videodaki (myCOR ONE tarzı) **yüksek kontrastlı tipografi, tek aksiyon rengi, topografik odak haritası, tam ekran sayaç modu ve tek tıkla Inbox triyajı** deneyimi standart eklenti birleştirmeleriyle elde edilemez.
3. `obsidian-sample-plugin` şablonu TypeScript, `esbuild`, `eslint` ve otomatik sürümleme ile bu katmanı temiz ve sürdürülebilir biçimde yazmaya uygundur.

---

## 4. Sistem Mimarisi ve Veri Sözleşmesi

### 4.1. Dosya ve Modül Yapısı

```text
my-para-plugin/
├── manifest.json
├── package.json
├── esbuild.config.mjs
├── styles.css                      # Yalnızca .para-* kapsamlı tasarım sistemi
└── src/
    ├── main.ts                     # Eklenti yaşam döngüsü, komutlar, ribbon, layout init
    ├── types.ts                    # ParaKind, ParaItem, ayarlar ve şema sabitleri
    ├── data/
    │   ├── vaultIndex.ts           # MetadataCache okuma, gruplama ve reaktif olay dinleyicileri
    │   └── actions.ts              # processFrontMatter, hızlı yakalama, proje->arşiv otomasyonu
    ├── views/
    │   ├── ParaSidebarView.ts      # Özel sol/sağ gezinme ve canlı sayaç paneli (ItemView)
    │   ├── ParaDashboardView.ts    # Ana komuta merkezi (ItemView)
    │   └── components/
    │       ├── TodayView.ts        # BUGÜN. ekranı + hafta şeridi + ajanda + hızlı yakalama
    │       ├── FocusMapView.ts     # ODAK. ekranı + etkileşimli SVG topografik harita + inspector
    │       ├── InboxView.ts        # INBOX. ekranı + tek tıkla triyaj satırları
    │       └── TimerView.ts        # Dikkat dağıtmayan dairesel odak sayacı
    └── settings/
        └── ParaSettingTab.ts       # Klasör senkron tercihi, odak süresi, görünüm ayarları
```

### 4.2. YAML Frontmatter Veri Şeması (AI Ajanı + Eklenti Sözleşmesi)

Hem kullanıcı hem de host cihazdaki AI ajanı bu sade şemaya uyarak not oluşturur ve günceller:

```yaml
---
para: project        # inbox | project | area | resource | archive
area: Ürün           # Bağlı olduğu sorumluluk alanı (ör: Ürün, Sağlık, Finans)
status: active       # active | waiting | done
due: 2026-12-30      # YYYY-MM-DD (özellikle project için)
minutes: 45          # Planlanan odak süresi (dk)
next_action: Fiyatlandırma kartını yayına al
created: 2026-12-21
---
```

**Hibrit klasör opsiyonu:** Eklenti varsayılan olarak klasör taşımadan yalnızca YAML üzerinden çalışır. Ayarlardan açılırsa `para` değeri değiştiğinde notu otomatik olarak `00_Inbox/`, `01_Projects/`, `02_Areas/`, `03_Resources/`, `04_Archives/` klasörlerine de taşır (`app.fileManager.renameFile`).

### 4.3. Obsidian API Eşlemesi

- **Görünümler:** `registerView` + `ItemView` (Özel Sidebar ve Dashboard sekmeleri)
- **Canlı İndeks:** `app.vault.getMarkdownFiles()` + `app.metadataCache.getFileCache(file)?.frontmatter`
- **Reaktif Güncelleme:** `this.registerEvent(this.app.metadataCache.on("changed", ...))` ile dışarıdan (AI ajanından) yapılan değişiklikler saniyesinde yansır
- **Güvenli Metadata Yazımı:** `app.fileManager.processFrontMatter(file, fm => { ... })`
- **Hızlı Yakalama:** `app.vault.create(...)` + `addRibbonIcon` + `addCommand`

---

## 5. AI Ajanı ve İşletim Sistemi Katmanında Senkronizasyon Stratejisi

### 5.1. Problem
AI ajanı aynı host cihazda çalışarak Markdown dosyalarını doğrudan düzenlemektedir. Obsidian Sync aboneliği bulunmadığı ve Obsidian uygulaması her zaman açık olmadığı için uygulama içi senkronizasyon eklentileri (*Remotely Save* vb.) değişiklikleri diğer cihazlara iletememektedir.

### 5.2. Karar: OS Katmanında Senkronizasyon

| Cihaz Kombinasyonu | Seçenek | Kurulum Notu |
| :--- | :--- | :--- |
| Host + Diğer PC / Mac / Android | **Syncthing** | Bulutsuz, anlık, ücretsiz. `.stignore` içine `.obsidian/workspace.json` ve `.obsidian/workspace-mobile.json` eklenir. |
| Tamamı Apple (Mac + iPhone/iPad) | **iCloud Drive** | Vault `iCloud Drive/Obsidian/` altına alınır, Mac'te *Keep Downloaded* açılır. |
| Tüm cihazlar + Tam geri alma | **Özel Git Repo** | Host'ta dosya değişikliğinde veya periyodik `git add/commit/push`; AI hatalarına karşı tam sürüm güvenliği. |

### 5.3. Çakışma Önleme Kuralları
- **Aynı dosyaya eşzamanlı yazım riski:** Eklenti yalnızca `processFrontMatter` ile atomik başlık güncellemesi yapar; gövde metnine dokunmaz.
- **UI durumu ayrımı:** Timer çalışma durumu, aktif sekme gibi geçici arayüz durumları Markdown dosyalarına değil eklentinin yerel belleğine / `loadData()` alanına yazılır.

---

## 6. Uygulama Yol Haritası (Fazlar)

### Faz 1 — Çekirdek İskelet (MVP)
- [ ] `obsidian-sample-plugin` deposunu klonla ve `manifest.json` kimliğini güncelle.
- [ ] `types.ts`, `vaultIndex.ts` ve `actions.ts` veri katmanını kur.
- [ ] `ParaSidebarView` ve `ParaDashboardView` görünümlerini kaydet; `BUGÜN.` ve `INBOX.` sekmelerini çalışır hâle getir.
- [ ] `metadataCache.on("changed")` bağlantısıyla dış değişikliklerin canlı yansıdığını doğrula.

### Faz 2 — Cesur Tasarım ve Odak Deneyimi
- [ ] `DASHBOARD_DESIGN_SPEC.md` içindeki renk, tipografi ve boşluk tokenlarını `styles.css` içine uygula.
- [ ] **`ODAK.`** sekmesine etkileşimli SVG topografik eşyükselti haritası ve sağ detay paneli (*Kanıt / Bağlı Notlar + Sonraki Adım*) ekle.
- [ ] **`SAYAÇ`** sekmesine dairesel çentikli canlı geri sayım sayacı ve `Tamamla → Arşiv` otomasyonunu ekle.

### Faz 3 — Otomasyon ve İleri Özellikler
- [ ] Proje tamamlandığında ilgili şablon/kaynak notlarını *Resources*'a ayırma sihirbazı.
- [ ] Belirli süre dokunulmayan *Project/Resource* notları için sessiz arşiv önerisi.
- [ ] İsteğe bağlı sürükle-bırak haftalık planlayıcı (`Planner`) ve klavye-öncelikli hızlı triyaj kısayolları.
- [ ] AI ajanı için vault kökünde kısa bir `AGENTS.md` şema yönergesi.

---

## 7. Başarı Kriterleri (Tamamlanma Tanımı)

- Obsidian açıldığında kullanıcı dosya ağacıyla değil doğrudan **PARA Komuta Merkezi** ile karşılanır.
- Yeni bir fikir tek tıkla **Inbox**'a düşer ve en fazla iki tıkla *Project*, *Resource* veya *Archive* olarak sınıflandırılır.
- Host cihazdaki AI ajanı bir Markdown dosyasında `para` veya `due` alanını değiştirdiğinde, Obsidian arayüzü manuel yenileme gerekmeden güncellenir.
- Obsidian masaüstü uygulaması kapalıyken bile yapılan değişiklikler işletim sistemi katmanındaki senkronizasyonla diğer cihazlarda görünür.
