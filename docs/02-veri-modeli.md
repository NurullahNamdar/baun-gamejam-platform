# 02 · Veri modeli ve ER diyagramları

> Tek kaynak: `packages/db/prisma/schema.prisma` ve migrasyonlar. Bu belge tasarımı ve gerekçeleri anlatır; şema değiştikçe güncellenir.

## 1. Genel kurallar

- **Birincil anahtar:** `id uuid` (UUIDv7, zamana göre sıralı). Herkese açık adreslerde ayrıca `slug` kullanılır.
- **Zaman:** Her tabloda `created_at` ve `updated_at` (`timestamptz`) bulunur. Durum değişen tablolarda ayrıca `*_at` alanları ve kimin yaptığını tutan `*_by` alanları vardır.
- **Para:** `numeric(12,2)`, para birimi TRY. Hesaplamalar Decimal ile yapılır, float kullanılmaz.
- **E-posta:** `citext` (büyük/küçük harf duyarsız unique).
- **Silme:** Kişisel veri dışında fiziksel silme yerine durum alanı kullanılır (`status`, `revoked_at`, `left_at`). Kişisel veri saklama politikası için §6'ya bakın.
- **Normalizasyon:** 3NF. Bilinçli istisnalar:
  - `application` başvuru anındaki profil bilgisinin **anlık görüntüsünü** tutar (öğrenci sonradan bölüm değiştirse bile başvuru o anki haliyle kalır).
  - `payout` tutar ve oran snapshot'ı tutar (tarife değişse de onaylı hakediş korunur).
  - `team_member.event_id` kısmi unique indeks için kopyalanmıştır (ekleme sırasında tutarlılığı servis doğrular).
- **Enum'lar** PostgreSQL enum tipi olarak tanımlanır ve `packages/shared` ile aynı adları taşır.

## 2. Alanlar ve ER diyagramları

Diyagramlar okunabilirlik için alanlara bölündü. Alanlar arası ilişkiler her diyagramın altında belirtilir.

### 2.1 Kimlik, roller, denetim

```mermaid
erDiagram
  USER ||--o| STUDENT_PROFILE : "sahip"
  USER ||--o{ SESSION : "açar"
  USER ||--o{ AUTH_TOKEN : "alır"
  USER ||--o{ EVENT_MEMBERSHIP : "rol alır"
  EVENT ||--o{ EVENT_MEMBERSHIP : "üyeleri"
  FACULTY ||--o{ DEPARTMENT : "içerir"
  DEPARTMENT ||--o{ STUDENT_PROFILE : ""
  USER ||--o{ AUDIT_LOG : "yapar"

  USER {
    uuid id PK
    citext email UK
    string password_hash "argon2id, null olabilir (aktivasyon bekliyor)"
    string full_name
    string phone
    bool is_active
    bool is_system_admin
    bool must_change_password
    timestamptz email_verified_at
    timestamptz last_login_at
  }
  STUDENT_PROFILE {
    uuid user_id PK, FK
    string student_no UK
    uuid department_id FK
    int class_year
    string github_username
    string portfolio_url
  }
  SESSION {
    uuid id PK
    uuid user_id FK
    string token_hash UK "SHA-256"
    timestamptz expires_at
    timestamptz idle_expires_at
    timestamptz revoked_at
    string ip_hash
    string user_agent
  }
  AUTH_TOKEN {
    uuid id PK
    uuid user_id FK "e-posta doğrulamada null"
    citext email
    enum purpose "EMAIL_VERIFY, ACTIVATION, PASSWORD_RESET"
    string token_hash UK
    int attempts
    timestamptz expires_at
    timestamptz used_at
  }
  EVENT_MEMBERSHIP {
    uuid id PK
    uuid event_id FK
    uuid user_id FK
    enum role "ORGANIZER, INSTRUCTOR, ASSISTANT, JURY, PARTICIPANT"
    uuid granted_by FK
    timestamptz revoked_at
    bool show_on_site "vitrinde ve arşivde gösterilsin mi"
    string public_title "ör. Unity eğitmeni"
    text public_bio
    uuid photo_file_id FK
  }
  FACULTY {
    uuid id PK
    string name UK
    bool is_active
  }
  DEPARTMENT {
    uuid id PK
    uuid faculty_id FK
    string name
    bool is_active
  }
  AUDIT_LOG {
    uuid id PK
    uuid actor_id FK
    uuid event_id FK
    string action "ör. application.accept"
    string entity_type
    uuid entity_id
    jsonb diff "maskelenmiş önce/sonra"
    string request_id
    string ip_hash
    timestamptz created_at
  }
```

- `EVENT_MEMBERSHIP`: `UNIQUE (event_id, user_id, role) WHERE revoked_at IS NULL`. Aynı kişi aynı etkinlikte hem eğitmen hem jüri olabilir.
- "Başvuru sahibi" ayrı bir rol kaydı değildir: o etkinlikte `application` kaydı olan kullanıcıdır. "Ziyaretçi" oturumsuz kullanıcıdır.

### 2.2 Etkinlik, aşamalar, tema

```mermaid
erDiagram
  EVENT ||--o{ EVENT_PHASE : "aşamaları"
  EVENT ||--o{ EVENT_THEME : "tema sürümleri"
  EVENT ||--o| EVENT_THEME : "yayındaki tema"
  EVENT ||--o{ FAQ_ITEM : ""
  EVENT ||--o| EVENT : "kopyalandığı"
  EVENT_THEME }o--o{ FILE_OBJECT : "logo, kapak, arka plan"

  EVENT {
    uuid id PK
    string slug UK "ör. gamejam-2026"
    string name
    int year
    enum status "DRAFT, PUBLISHED, ARCHIVED"
    text description_md
    string location
    string contact_email
    text rules_md
    jsonb settings "zod şemalı, bkz. §4"
    int settings_schema_version
    uuid published_theme_id FK
    uuid copied_from_event_id FK
    timestamptz published_at
    timestamptz archived_at
  }
  EVENT_PHASE {
    uuid id PK
    uuid event_id FK
    enum type "APPLICATION, TRAINING, JAM, RESULTS"
    timestamptz starts_at
    timestamptz ends_at
    bool is_public
  }
  EVENT_THEME {
    uuid id PK
    uuid event_id FK
    int version
    enum status "DRAFT, PUBLISHED, FROZEN"
    jsonb tokens "renkler, yazı tipi anahtarları"
    jsonb layout "ana sayfa bölüm sırası ve görünürlük"
    uuid logo_file_id FK
    uuid cover_file_id FK
    uuid background_file_id FK
    uuid created_by FK
  }
  FAQ_ITEM {
    uuid id PK
    uuid event_id FK
    string question
    text answer_md
    int sort_order
  }
```

- `EVENT_PHASE`: `UNIQUE (event_id, type)`, `CHECK (ends_at > starts_at)`.
- `EVENT_THEME`: `UNIQUE (event_id, version)`. `PUBLISHED` ve `FROZEN` sürümler güncellenemez; servis bunu reddeder ve bir DB trigger'ı ikinci kilit olarak çalışır.
- Aynı yılda birden fazla etkinlik olabilir: `year` alanı unique değildir.

### 2.3 Başvuru, değerlendirme, seçim, kabul

```mermaid
erDiagram
  EVENT ||--o{ APPLICATION_FORM_FIELD : "form alanları"
  EVENT ||--o{ APPLICATION : ""
  USER ||--o{ APPLICATION : "başvurur"
  APPLICATION ||--o{ APPLICATION_FIELD_VALUE : ""
  APPLICATION_FORM_FIELD ||--o{ APPLICATION_FIELD_VALUE : ""
  EVENT ||--o{ REVIEW_CRITERION : ""
  APPLICATION ||--o{ APPLICATION_REVIEW : "organizatör puanları"
  APPLICATION_REVIEW ||--o{ REVIEW_SCORE : ""
  REVIEW_CRITERION ||--o{ REVIEW_SCORE : ""
  APPLICATION ||--o| SELECTION_RESULT : ""
  EVENT ||--o{ QUOTA : "kategori kontenjanları"
  APPLICATION ||--o{ INVITATION : "davetler"
  APPLICATION }o--|| FILE_OBJECT : "transkript"

  APPLICATION_FORM_FIELD {
    uuid id PK
    uuid event_id FK
    string key
    string label
    enum type "TEXT, TEXTAREA, URL, SELECT, MULTISELECT, NUMBER"
    bool is_required
    bool is_system "zorunlu çekirdek alanlar silinemez"
    jsonb options
    int sort_order
    bool is_active
  }
  APPLICATION {
    uuid id PK
    uuid event_id FK
    uuid applicant_id FK
    enum category "PROGRAMMER, DESIGNER"
    enum status "DRAFT, SUBMITTED, WITHDRAWN, SELECTED, WAITLISTED, REJECTED, CONFIRMED, DECLINED"
    string full_name "snapshot"
    string student_no "snapshot"
    citext email "snapshot, doğrulanmış"
    string phone "snapshot"
    uuid faculty_id FK
    uuid department_id FK
    int class_year
    numeric gpa "0.00-4.00"
    uuid transcript_file_id FK
    string github_username
    string portfolio_url
    int prior_rejection_count "geçmiş etkinliklerden hesaplanır"
    timestamptz submitted_at
  }
  APPLICATION_FIELD_VALUE {
    uuid application_id PK, FK
    uuid field_id PK, FK
    jsonb value
  }
  REVIEW_CRITERION {
    uuid id PK
    uuid event_id FK
    string name
    numeric weight "toplam 100"
    int max_score
    int sort_order
  }
  APPLICATION_REVIEW {
    uuid id PK
    uuid application_id FK
    uuid reviewer_id FK
    enum status "DRAFT, SUBMITTED"
    text private_note "yalnızca organizatörler"
    timestamptz submitted_at
  }
  REVIEW_SCORE {
    uuid review_id PK, FK
    uuid criterion_id PK, FK
    numeric score
  }
  SELECTION_RESULT {
    uuid application_id PK, FK
    enum list "PRIMARY, WAITLIST, REJECTED"
    int rank
    numeric weighted_score
    numeric priority_bonus
    bool is_manual
    text manual_reason "manuel seçimde zorunlu"
    uuid decided_by FK
    timestamptz decided_at
  }
  QUOTA {
    uuid id PK
    uuid event_id FK
    enum category "PROGRAMMER, DESIGNER"
    int capacity
    int confirmed_count
  }
  INVITATION {
    uuid id PK
    uuid application_id FK
    int wave "1 = asil, 2+ = yedek turları"
    enum status "SENT, ACCEPTED, DECLINED, EXPIRED, CANCELLED"
    timestamptz expires_at
    timestamptz responded_at
  }
```

Kritik kısıtlar:
- `APPLICATION`: `UNIQUE (event_id, applicant_id)`, `UNIQUE (event_id, student_no)` (AT-01); `CHECK (gpa BETWEEN 0 AND 4)`; `CHECK (class_year BETWEEN 1 AND 7)`.
- `QUOTA`: `UNIQUE (event_id, category)`, `CHECK (confirmed_count >= 0 AND confirmed_count <= capacity)` (AT-02).
- `INVITATION`: Kısmi unique `(application_id) WHERE status = 'SENT'`; bir başvurunun aynı anda tek açık daveti olur.
- `APPLICATION_REVIEW`: `UNIQUE (application_id, reviewer_id)`. Organizatörler birbirinin taslak puanını değiştiremez.
- **Önceki ret (AT-03):** `prior_rejection_count`, başvuru gönderilirken aynı `student_no` ile geçmiş etkinliklerdeki `REJECTED` başvurulardan hesaplanır. İndeks: `(student_no, status)`.

**Öğrenci doğrulama** (OBS varsayılmaz):
1. E-posta alan adı ayardaki izin listesinde olmalı (`ogr.balikesir.edu.tr`).
2. E-postanın yerel kısmı öğrenci numarasıyla eşleşmeli (ayardan kapatılabilir).
3. E-postaya giden 6 haneli kod girilmeli (`AUTH_TOKEN` EMAIL_VERIFY, deneme sınırlı).
4. Organizatör transkripti inceler.

### 2.4 Eğitim, yoklama, ücret ve hakediş

```mermaid
erDiagram
  EVENT ||--o{ TRAINING_SESSION : ""
  TRAINING_SESSION ||--o{ SESSION_STAFF : "eğitmen/yardımcı"
  USER ||--o{ SESSION_STAFF : ""
  TRAINING_SESSION ||--o{ MATERIAL : ""
  TRAINING_SESSION ||--o{ SESSION_QUESTION : ""
  SESSION_QUESTION ||--o{ SESSION_ANSWER : ""
  TRAINING_SESSION ||--o{ SESSION_FEEDBACK : ""
  TRAINING_SESSION ||--o{ ATTENDANCE : ""
  USER ||--o{ ATTENDANCE : ""
  ATTENDANCE ||--o{ ATTENDANCE_CHANGE : "geçmiş"
  TRAINING_SESSION ||--o{ QR_WINDOW : ""
  EVENT ||--o{ FEE_TARIFF : ""
  SESSION_STAFF ||--o| PAYOUT : ""
  PAYOUT ||--o{ PAYOUT_ADJUSTMENT : "düzeltmeler"

  TRAINING_SESSION {
    uuid id PK
    uuid event_id FK
    string title
    text description_md
    string location
    timestamptz starts_at
    timestamptz ends_at
    int planned_minutes
    enum status "SCHEDULED, CHANGED, CANCELLED, COMPLETED"
  }
  SESSION_STAFF {
    uuid id PK
    uuid session_id FK
    uuid user_id FK
    enum role "INSTRUCTOR, ASSISTANT"
    int actual_minutes "eğitmen beyanı"
    enum duration_status "NOT_SUBMITTED, SUBMITTED, APPROVED"
    uuid duration_approved_by FK
    timestamptz duration_approved_at
  }
  MATERIAL {
    uuid id PK
    uuid session_id FK
    uuid uploaded_by FK
    enum type "NOTE, SLIDE, PDF, SOURCE, VIDEO, LINK"
    string title
    uuid file_id FK
    string url
  }
  SESSION_QUESTION {
    uuid id PK
    uuid session_id FK
    uuid asked_by FK
    text body
  }
  SESSION_ANSWER {
    uuid id PK
    uuid question_id FK
    uuid answered_by FK
    text body
  }
  SESSION_FEEDBACK {
    uuid id PK
    uuid session_id FK
    uuid user_id FK
    int rating "1-5"
    text comment
  }
  ATTENDANCE {
    uuid id PK
    uuid session_id FK
    uuid user_id FK
    enum status "PRESENT, LATE, EXCUSED, ABSENT"
    enum method "QR, MANUAL"
    timestamptz checked_in_at
    uuid recorded_by FK
    text excuse_note
  }
  ATTENDANCE_CHANGE {
    uuid id PK
    uuid attendance_id FK
    enum old_status
    enum new_status
    uuid changed_by FK
    text reason
    timestamptz changed_at
  }
  QR_WINDOW {
    uuid id PK
    uuid session_id FK
    string secret_ref "HMAC anahtar sürümü"
    int rotate_seconds
    timestamptz opens_at
    timestamptz closes_at
    uuid opened_by FK
  }
  FEE_TARIFF {
    uuid id PK
    uuid event_id FK
    enum role "INSTRUCTOR, ASSISTANT"
    uuid user_id FK "kişiye özel, null olabilir"
    uuid session_id FK "eğitime özel, null olabilir"
    numeric hourly_rate
    timestamptz valid_from
    timestamptz valid_to
  }
  PAYOUT {
    uuid id PK
    uuid session_staff_id FK, UK
    int approved_minutes
    numeric hourly_rate_snapshot
    uuid tariff_id_snapshot
    numeric amount "snapshot"
    enum status "PENDING_PAYMENT, APPROVED, PAID"
    uuid approved_by FK
    timestamptz approved_at
    date paid_on
    text payment_note
  }
  PAYOUT_ADJUSTMENT {
    uuid id PK
    uuid payout_id FK
    int delta_minutes
    numeric delta_amount
    text reason "zorunlu"
    uuid created_by FK
    timestamptz created_at
  }
```

- `SESSION_STAFF`: `UNIQUE (session_id, user_id)`.
- **Ücret akışı:** Eğitmen gerçekleşen süreyi bildirir → organizatör onaylar (`duration_status = APPROVED`) → sistem tarifeyi seçer ve `PAYOUT` kaydını oran ve tutar snapshot'ıyla oluşturur (`PENDING_PAYMENT`) → organizatör ödemeyi onaylar (`APPROVED`) → ödenir (`PAID`, tarih ve açıklamayla).
- **Tarife seçim sırası:** kişi + eğitim → kişi → eğitim → rol varsayılanı. Sonradan tarife değişirse mevcut `PAYOUT` kayıtları etkilenmez (AT-16).
- **Düzeltme:** `APPROVED` ve `PAID` kayıtlar doğrudan güncellenmez; her düzeltme gerekçeli bir `PAYOUT_ADJUSTMENT` kaydı ve denetim kaydı oluşturur (AT-17).
- **Bütçe:** Kişi bazlı toplam süre ve hakediş, etkinlik bazlı toplam maliyet `PAYOUT + PAYOUT_ADJUSTMENT` üzerinden hesaplanır ve bütçeye `source = PAYOUT` olarak yansır.
- `ATTENDANCE`: `UNIQUE (session_id, user_id)` (AT-09).
- **QR token:** `{sessionId, windowId, iat, exp}`, HMAC-SHA256 ile imzalı. `exp` en fazla `rotate_seconds` saniye sonrasıdır. Süresi dolan token `QR_EXPIRED` hatası alır (AT-08). Geç kalma, `checked_in_at > starts_at + lateAfterMinutes` ise otomatik `LATE` olarak işaretlenir.
- **Devam oranı:** (PRESENT + LATE [+ EXCUSED, ayara göre]) / yapılan oturum sayısı. Eşik ve hesap kuralı ayardan gelir.

### 2.5 Yaratıcı girdiler, takımlar, Jam, oyunlar

```mermaid
erDiagram
  EVENT ||--o{ CREATIVE_INPUT_DEF : ""
  CREATIVE_INPUT_DEF ||--o{ CREATIVE_INPUT : ""
  USER ||--o{ CREATIVE_INPUT : ""
  EVENT ||--o{ TEAM : ""
  TEAM ||--o{ TEAM_MEMBER : ""
  USER ||--o{ TEAM_MEMBER : ""
  EVENT ||--o{ TEAM_GENERATION_RUN : ""
  TEAM ||--o{ TEAM_CHANGE : ""
  EVENT ||--o| JAM_THEME : ""
  EVENT ||--o{ JAM_EXTENSION : ""
  TEAM ||--o{ TEAM_TASK : ""
  TEAM ||--o{ DEVLOG : ""
  TEAM ||--o{ SUPPORT_TICKET : ""
  SUPPORT_TICKET ||--o{ TICKET_MESSAGE : ""
  TEAM ||--o| GAME : ""
  GAME ||--o{ GAME_BUILD : "sürümler"
  GAME ||--o{ GAME_SCREENSHOT : ""
  GAME ||--o{ GAME_CREDIT : "üyeler ve görevleri"

  CREATIVE_INPUT_DEF {
    uuid id PK
    uuid event_id FK
    string key
    string label
    enum type "CONCEPT, COLOR, SENTENCE, TEXT"
    int count "ör. 2 kavram"
    int sort_order
    timestamptz deadline
  }
  CREATIVE_INPUT {
    uuid id PK
    uuid def_id FK
    uuid user_id FK
    int idx
    string value "renk ise #RRGGBB"
  }
  TEAM {
    uuid id PK
    uuid event_id FK
    string name
    string slug
    uuid logo_file_id FK
    text bio_md
  }
  TEAM_MEMBER {
    uuid id PK
    uuid team_id FK
    uuid event_id FK "kısmi unique için"
    uuid user_id FK
    enum role "PROGRAMMER, DESIGNER"
    timestamptz joined_at
    timestamptz left_at
    text left_reason
  }
  TEAM_GENERATION_RUN {
    uuid id PK
    uuid event_id FK
    bigint seed
    jsonb rules_snapshot
    jsonb result
    enum status "PREVIEW, COMMITTED, DISCARDED"
    uuid created_by FK
    timestamptz committed_at
  }
  TEAM_CHANGE {
    uuid id PK
    uuid team_id FK
    uuid user_id FK
    enum action "ADD, REMOVE, MOVE_IN, MOVE_OUT"
    text reason "manuel değişiklikte zorunlu"
    uuid changed_by FK
  }
  JAM_THEME {
    uuid event_id PK, FK
    string title
    text description_md
    timestamptz reveal_at
  }
  JAM_EXTENSION {
    uuid id PK
    uuid event_id FK
    uuid team_id FK "null = herkese"
    timestamptz new_deadline
    text reason
    uuid granted_by FK
  }
  TEAM_TASK {
    uuid id PK
    uuid team_id FK
    string title
    uuid assignee_id FK
    enum status "TODO, DOING, DONE"
  }
  DEVLOG {
    uuid id PK
    uuid team_id FK
    uuid author_id FK
    string title
    text body_md "sanitize edilerek render"
  }
  SUPPORT_TICKET {
    uuid id PK
    uuid team_id FK
    uuid opened_by FK
    uuid assignee_id FK
    string subject
    enum status "OPEN, IN_PROGRESS, RESOLVED"
  }
  TICKET_MESSAGE {
    uuid id PK
    uuid ticket_id FK
    uuid author_id FK
    text body
  }
  GAME {
    uuid id PK
    uuid event_id FK
    uuid team_id FK, UK
    string slug UK
    string title
    text description_md
    string genre
    string engine
    string_array technologies
    uuid cover_file_id FK
    string video_url
    string github_url
    text how_to_play_md
    enum publish_status "DRAFT, PENDING_APPROVAL, PUBLISHED"
    uuid published_by FK
    timestamptz published_at
  }
  GAME_BUILD {
    uuid id PK
    uuid game_id FK
    int version_no
    text notes
    uuid build_file_id FK "indirilebilir paket"
    string html5_prefix "games kovasındaki yol"
    string download_url
    uuid created_by FK
    timestamptz created_at "DB zamanı"
    bool is_final
    timestamptz finalized_at
  }
  GAME_SCREENSHOT {
    uuid id PK
    uuid game_id FK
    uuid file_id FK
    int sort_order
  }
  GAME_CREDIT {
    uuid id PK
    uuid game_id FK
    uuid user_id FK
    string role_text
  }
```

- `CREATIVE_INPUT`: `UNIQUE (def_id, user_id, idx)`.
- **Yaratıcı girdi görünürlüğü:** Takım `COMMITTED` olana kadar yalnızca sahibi görür; sonra yalnızca aynı aktif takımın üyeleri görür. Organizatör her zaman görür.
- `TEAM_MEMBER`: Kısmi unique `(event_id, user_id) WHERE left_at IS NULL`.
- **Takım üretimi:** Ayardaki dağılım (ör. 2 programcı + 1 tasarımcı, 8 takım) önce fizibilite kontrolünden geçer. Katılımcı sayısı yetmezse `TEAM_RULES_UNSATISFIABLE` döner ve takım üretilmez (AT-10). Sonuç tohumlu rastgele ve dengeli üretilir (ör. puan dağılımı), önce `PREVIEW` olarak gösterilir, onaylanınca tek transaction ile `TEAM` ve `TEAM_MEMBER` kayıtlarına yazılır.
- **Takım yetkisi** her istekte aktif üyelikten türetilir; ayrılan üye anında erişimini kaybeder (AT-12).
- `JAM_THEME` **yalnızca** `now() >= reveal_at` ise ya da istek sahibi organizatörse sorgulanır. Diğer durumlarda API alanı hiç döndürmez (AT-11).
- `GAME_BUILD`: `UNIQUE (game_id, version_no)`; kısmi unique `(game_id) WHERE is_final`. Yeni sürüm yalnızca `now() <= etkin son tarih` iken eklenebilir. Etkin son tarih, ayardaki son tarih ile varsa `JAM_EXTENSION` kayıtlarının en geç olanıdır (AT-13). Kesinleşen sürüm değiştirilemez.

### 2.6 Jüri, ödüller, halkın favorisi

```mermaid
erDiagram
  EVENT ||--o{ JURY_CRITERION : ""
  EVENT ||--o{ JURY_EVALUATION : ""
  USER ||--o{ JURY_EVALUATION : "jüri"
  GAME ||--o{ JURY_EVALUATION : ""
  JURY_EVALUATION ||--o{ JURY_SCORE : ""
  JURY_CRITERION ||--o{ JURY_SCORE : ""
  EVENT ||--o{ AWARD_CATEGORY : ""
  AWARD_CATEGORY ||--o{ AWARD : ""
  GAME ||--o{ AWARD : ""
  GAME ||--o{ PUBLIC_VOTE : ""
  USER ||--o{ PUBLIC_VOTE : ""

  JURY_CRITERION {
    uuid id PK
    uuid event_id FK
    string name
    numeric min_score
    numeric max_score
    numeric weight
    int sort_order
  }
  JURY_EVALUATION {
    uuid id PK
    uuid event_id FK
    uuid jury_id FK
    uuid game_id FK
    uuid build_id FK "kesinleşen sürüm"
    enum status "DRAFT, SUBMITTED"
    text feedback_md
    timestamptz submitted_at
  }
  JURY_SCORE {
    uuid evaluation_id PK, FK
    uuid criterion_id PK, FK
    numeric score
  }
  AWARD_CATEGORY {
    uuid id PK
    uuid event_id FK
    string name
    enum source "JURY, PUBLIC_VOTE, MANUAL"
    int places
  }
  AWARD {
    uuid id PK
    uuid category_id FK
    uuid game_id FK
    int place
    numeric final_score
    text tie_break_note
  }
  PUBLIC_VOTE {
    uuid id PK
    uuid event_id FK
    uuid game_id FK
    uuid voter_id FK
    string ip_hash
    timestamptz created_at
  }
```

- `JURY_EVALUATION`: `UNIQUE (jury_id, game_id)`. Yalnızca sahibi düzenleyebilir; `SUBMITTED` olduktan sonra değiştirilemez (AT-14).
- **Kriter kaydı tek transaction'da doğrulanır:** ağırlıklar toplamı 100, `min < max`, değerlendirme başladıktan sonra kriterler kilitli. Hatalı ağırlıklar reddedilir (AT-15). Puanlar `[min, max]` aralığında olmalıdır.
- **Nihai puan:** Her jürinin ağırlıklı puanının ortalaması. Eşitlik kuralı sırası ayardan gelir (ör. belirli bir kriterde yüksek puan → daha erken kesinleştirme → organizatör kararı). Sonuçlar `results_publish_at` zamanından önce yalnızca organizatöre görünür.
- `PUBLIC_VOTE`: `UNIQUE (event_id, voter_id)` (kişi başı bir oy; ayar kategori başına oya da çevrilebilir). Ayrıca IP başına hız sınırı ve şüpheli oy işareti var (AT-24).

### 2.7 Duyuru, bildirim, medya

```mermaid
erDiagram
  EVENT ||--o{ ANNOUNCEMENT : ""
  USER ||--o{ NOTIFICATION : ""
  EVENT ||--o{ EMAIL_TEMPLATE : "etkinliğe özel kopya"
  EMAIL_OUTBOX }o--o| EMAIL_TEMPLATE : ""
  EVENT ||--o{ MEDIA_ALBUM : ""
  MEDIA_ALBUM ||--o{ MEDIA_ITEM : ""
  USER ||--o{ MEDIA_ITEM : "yükler"
  MEDIA_ITEM ||--o{ MEDIA_LIKE : ""
  MEDIA_ITEM ||--o{ MEDIA_COMMENT : ""
  MEDIA_ITEM ||--o{ MEDIA_TAG : ""
  USER ||--o{ CONTENT_REPORT : "bildirir"

  ANNOUNCEMENT {
    uuid id PK
    uuid event_id FK "null = genel"
    string title
    text body_md
    enum_array target_roles
    timestamptz publish_at
    bool send_email
    uuid created_by FK
  }
  NOTIFICATION {
    uuid id PK
    uuid user_id FK
    string type
    string title
    string link
    jsonb data
    timestamptz read_at
  }
  EMAIL_TEMPLATE {
    uuid id PK
    uuid event_id FK "null = sistem varsayılanı"
    string key "ör. application.received"
    string subject
    text body_md "izinli değişkenler"
  }
  EMAIL_OUTBOX {
    uuid id PK
    citext to_email
    string template_key
    jsonb payload
    enum status "PENDING, SENDING, SENT, FAILED"
    int attempts
    timestamptz next_attempt_at
    text last_error "kişisel veri içermez"
    string related_type
    uuid related_id
    timestamptz sent_at
  }
  MEDIA_ALBUM {
    uuid id PK
    uuid event_id FK
    string title
    enum visibility "PUBLIC, EVENT"
  }
  MEDIA_ITEM {
    uuid id PK
    uuid event_id FK
    uuid album_id FK
    uuid uploader_id FK
    enum kind "PHOTO, VIDEO"
    uuid file_id FK
    uuid thumb_file_id FK
    text caption
    enum visibility "PUBLIC, EVENT"
    enum moderation "VISIBLE, HIDDEN, REMOVED"
    bool on_live_wall
  }
  MEDIA_LIKE {
    uuid item_id PK, FK
    uuid user_id PK, FK
  }
  MEDIA_COMMENT {
    uuid id PK
    uuid item_id FK
    uuid author_id FK
    text body
    enum moderation "VISIBLE, HIDDEN, REMOVED"
  }
  MEDIA_TAG {
    uuid id PK
    uuid item_id FK
    uuid user_id FK
    uuid team_id FK
  }
  CONTENT_REPORT {
    uuid id PK
    enum target_type "MEDIA_ITEM, MEDIA_COMMENT, DEVLOG"
    uuid target_id
    uuid reporter_id FK
    text reason
    enum status "OPEN, ACTIONED, DISMISSED"
    uuid resolved_by FK
  }
```

- Hatırlatmalar (`reminders` kuyruğu) ayrı tablo istemez. Aşama tarihlerinden ve ayarlardan hesaplanır; gönderilenler, tekrar göndermeyi önlemek için `notification` ve `email_outbox` üzerinden takip edilir (`related_type/related_id` + tür ile tekilleştirme).

### 2.8 Sertifika, sponsor, bütçe, envanter, görevler, dosyalar

```mermaid
erDiagram
  EVENT ||--o{ CERTIFICATE_TEMPLATE : ""
  EVENT ||--o{ CERTIFICATE_RULE : ""
  USER ||--o{ CERTIFICATE : ""
  CERTIFICATE }o--o| AWARD : ""
  EVENT ||--o{ SPONSOR : ""
  SPONSOR ||--o{ SPONSOR_CONTRIBUTION : ""
  EVENT ||--o{ BUDGET_CATEGORY : ""
  BUDGET_CATEGORY ||--o{ BUDGET_ENTRY : ""
  EQUIPMENT ||--o{ EQUIPMENT_ASSIGNMENT : ""
  EVENT ||--o{ MEAL_PLAN : ""
  EVENT ||--o{ ORG_TASK : ""
  USER ||--o{ FILE_OBJECT : "yükler"

  CERTIFICATE_TEMPLATE {
    uuid id PK
    uuid event_id FK
    enum type "PARTICIPANT, INSTRUCTOR, ASSISTANT, JURY, AWARD"
    text html_template "izinli değişkenler"
    uuid background_file_id FK
  }
  CERTIFICATE_RULE {
    uuid id PK
    uuid event_id FK
    enum type
    jsonb conditions "ör. min devam yüzdesi, final teslim var"
  }
  CERTIFICATE {
    uuid id PK
    uuid event_id FK
    uuid user_id FK
    enum type
    uuid award_id FK
    string serial_no UK "BAUN-GJ-2026-000123"
    string verify_code UK "tahmin edilemez"
    enum status "VALID, REVOKED"
    uuid pdf_file_id FK
    timestamptz issued_at
    timestamptz revoked_at
    text revoke_reason
  }
  SPONSOR {
    uuid id PK
    uuid event_id FK
    string name
    uuid logo_file_id FK
    string url
    string tier
  }
  SPONSOR_CONTRIBUTION {
    uuid id PK
    uuid sponsor_id FK
    enum kind "CASH, IN_KIND"
    numeric amount
    text description
  }
  BUDGET_CATEGORY {
    uuid id PK
    uuid event_id FK
    string name
    enum direction "INCOME, EXPENSE"
  }
  BUDGET_ENTRY {
    uuid id PK
    uuid event_id FK
    uuid category_id FK
    numeric amount
    date entry_date
    text description
    enum source "MANUAL, PAYOUT, SPONSOR"
    uuid source_id
  }
  EQUIPMENT {
    uuid id PK
    string name
    string serial_no UK
    string kind
    bool is_active
  }
  EQUIPMENT_ASSIGNMENT {
    uuid id PK
    uuid equipment_id FK
    uuid event_id FK
    uuid team_id FK
    uuid user_id FK
    string workspace "masa/oda"
    timestamptz from_at
    timestamptz to_at
  }
  MEAL_PLAN {
    uuid id PK
    uuid event_id FK
    date day
    string meal
    int headcount
    text notes
  }
  ORG_TASK {
    uuid id PK
    uuid event_id FK
    string title
    uuid assignee_id FK
    enum status "TODO, DOING, DONE"
    date due_on
  }
  FILE_OBJECT {
    uuid id PK
    enum bucket "PRIVATE, PUBLIC, GAMES"
    string object_key UK
    string mime
    bigint size_bytes
    string sha256
    string original_name "temizlenmiş"
    uuid owner_id FK
    enum scan_status "PENDING, CLEAN, INFECTED, SKIPPED"
  }
```

- **Sertifika doğrulama:** Her PDF'te belge numarası ve doğrulama sayfasına giden bir QR kod bulunur. `GET /verify/:code` herkese açıktır. Yalnızca ad-soyad (kısaltılmış), belge türü, etkinlik ve geçerlilik durumunu döner. `REVOKED` belge "geçersiz" olarak gösterilir (AT-22).
- **Otomatik tanımlama:** Kurallar (`CERTIFICATE_RULE`) değerlendirilir, uygun kişilere `CERTIFICATE` kaydı açılır ve PDF üretimi kuyruğa eklenir.
- `EQUIPMENT_ASSIGNMENT`: Aynı ekipmanın zaman aralıkları çakışamaz (`EXCLUDE USING gist`, `btree_gist` eklentisiyle).

## 3. İndeksler (özet)

| Tablo | İndeks | Amaç |
|---|---|---|
| `application` | `(event_id, status, category)`, `(student_no, status)` | Filtreleme, önceki ret tespiti |
| `application_review` | `(reviewer_id, status)` | "Puanlamam" ilerlemesi |
| `attendance` | `(user_id)`, `(session_id, status)` | Devam oranı |
| `team_member` | `(user_id) WHERE left_at IS NULL` | Takım yetkisi |
| `game_build` | `(game_id, created_at DESC)` | Sürüm geçmişi |
| `jury_evaluation` | `(event_id, status)` | Eksik değerlendirme takibi |
| `notification` | `(user_id, read_at, created_at DESC)` | Okunmamışlar |
| `media_item` | `(event_id, moderation, created_at DESC)` | Galeri ve canlı duvar |
| `email_outbox` | `(status, next_attempt_at)` | Worker taraması |
| `audit_log` | `(entity_type, entity_id)`, `(event_id, created_at DESC)` | Denetim |
| `session` | `(user_id) WHERE revoked_at IS NULL` | Oturum iptali |

## 4. Etkinlik ayarları şeması (`event.settings`)

```ts
// packages/shared/src/settings/event-settings.ts
export const EventSettingsV1 = z.object({
  schemaVersion: z.literal(1),
  application: z.object({
    allowedEmailDomains: z.array(z.string()).min(1),          // ["ogr.balikesir.edu.tr"]
    emailLocalPartMustEqualStudentNo: z.boolean(),
    studentNoPattern: z.string(),                               // regex
    transcriptMaxMb: z.number().int().positive().max(10),
    transcriptMimeTypes: z.array(z.string()),                   // ["application/pdf"]
  }),
  selection: z.object({
    priorityClassYears: z.array(z.number().int()),              // [2, 3]
    priorityClassBonus: z.number().min(0),
    priorRejectionBonus: z.number().min(0),
    tieBreakers: z.array(z.enum(["GPA", "SUBMITTED_AT", "CLASS_YEAR"])),
    invitationResponseHours: z.number().int().positive(),
    autoInviteWaitlist: z.boolean(),
  }),
  attendance: z.object({
    requiredPercent: z.number().min(0).max(100),                // 80
    lateAfterMinutes: z.number().int().min(0),
    excusedCountsAsPresent: z.boolean(),
    qrRotateSeconds: z.number().int().min(10).max(300),
    warnBelowPercent: z.number().min(0).max(100),
  }),
  teams: z.object({
    teamCount: z.number().int().positive(),                     // 8
    composition: z.object({ PROGRAMMER: z.number().int().min(0), DESIGNER: z.number().int().min(0) }),
    balanceBy: z.enum(["NONE", "SELECTION_SCORE", "CLASS_YEAR"]),
  }),
  jam: z.object({
    submissionDeadline: z.coerce.date(),
    allowLateSubmissionMinutes: z.number().int().min(0),        // genelde 0
    html5MaxMb: z.number().int().positive(),
  }),
  results: z.object({
    publishAt: z.coerce.date(),
    tieBreakers: z.array(z.string()),
    publicVote: z.object({ enabled: z.boolean(), opensAt: z.coerce.date(), closesAt: z.coerce.date(), votesPerVoter: z.number().int().min(1) }),
  }),
  storage: z.object({ userQuotaMb: z.number().int(), teamQuotaMb: z.number().int() }),
  retention: z.object({ transcriptDeleteDaysAfterEventEnd: z.number().int().min(0) }),
});
```

Kontenjanlar `quota`, aşama tarihleri `event_phase`, tema açıklama zamanı `jam_theme.reveal_at` tablolarında tutulur. Ayar şeması değiştiğinde `schemaVersion` artar ve eski kayıtlar migrasyonla yükseltilir.

## 5. Arşiv bütünlüğü
- `ARCHIVED` durumundaki etkinliğe ait kayıtlara yazma isteği servis katmanında `EVENT_ARCHIVED` (409) ile reddedilir. Tüm yazma uç noktaları ortak `EventWritableGuard`'dan geçer.
- Arşiv sayfası yalnızca `Public*Dto` alanlarını gösterir: takım ve oyun adları, katılımcıların ad-soyadı (ayardan gizlenebilir), sonuçlar, herkese açık medya. Öğrenci numarası, e-posta, telefon, GNO, transkript, notlar, ücretler ve iletişim bilgileri arşivde **hiçbir zaman** yer almaz.
- Tema `FROZEN`, varlık dosyaları içerik özetiyle adlandırıldığı için yeni etkinlikler eski sayfaları değiştiremez.

## 6. Kişisel veri ve saklama
- Transkriptler, etkinlik bitiminden `retention.transcriptDeleteDaysAfterEventEnd` gün sonra worker tarafından silinir. Silme denetim kaydına yazılır.
- Kullanıcı hesabını silmek isterse kişisel alanlar anonimleştirilir (`full_name` → "Silinmiş kullanıcı", e-posta ve telefon temizlenir). Arşivdeki oyun ve sonuç kayıtları bütünlük için korunur.
- Geliştirme ve test ortamlarında yalnızca `packages/db/seed` içindeki sentetik veri kullanılır.

## 7. Seed (örnek veri) planı
Doküman en az üç etkinlik istiyor:

| Etkinlik | Durum | İçerik |
|---|---|---|
| GameJam I · geçmiş yıl | `ARCHIVED` | Donmuş tema, takımlar, oyunlar, kazananlar, medya |
| GameJam II · 2025 | `PUBLISHED`, tamamlanmış (sonuçlar açık) | Yapısı gerçek etkinlikle aynı (16 programcı + 8 tasarımcı, 8 takım, 2+1), kişiler sentetik |
| Bahar Kampı · 2026 | `PUBLISHED`, eğitim veya Jam aşamasında | Oturumlar, yoklamalar, hakedişler, teslimler sürüyor |
| GameJam III · 2026 | `PUBLISHED`, başvuru açık | Form, başvurular, değerlendirme |

Demo hesapları: rol başına en az bir hesap. Parolalar yalnızca seed çıktısında ve teslim belgesinde yer alır, kodda tutulmaz.
