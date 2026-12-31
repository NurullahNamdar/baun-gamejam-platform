# 02 · Veri modeli ve ER diyagramı

> Tek kaynak `apps/api/src/db/schema/` ve `apps/api/drizzle/` altındaki migrasyonlardır. 3. bölüm `pnpm --filter @gj/api belge` komutuyla çalışan veritabanından üretilir; elle düzenlenmez.

## 1. Kurallar

- **Anahtar:** `uuid`. Adreslerde görünen etkinlik ve oyunlarda ayrıca `slug` vardır. Tahmin edilemez kimlik tek başına koruma sayılmaz; yetki her istekte denetlenir.
- **Zaman:** `timestamptz`. **Para:** kuruş cinsinden tam sayı; kayan nokta kullanılmaz.
- **Durumlar** PostgreSQL enum tipidir ve `packages/shared/src/enums.ts` ile aynı adları taşır.
- **Normalizasyon:** 3NF. Bilinçli istisnalar:

| İstisna | Neden |
|---|---|
| `applications` ad, numara, bölüm, sınıf ve not ortalamasını kopyalar | Öğrenci sonradan bölüm değiştirse de başvuru o günkü haliyle kalır |
| `payouts` süre, oran ve tutarı saklar | Tarife değişse de onaylı hakediş değişmez |
| `team_members.event_id` | "Etkinlikte tek aktif takım" kısmi unique indeksi için gerekir |
| `quotas.confirmed_count` | Son kontenjanda yarışı tek satırlık koşullu güncellemeyle çözer |
| `events.settings` (JSONB) | Eşikler tek formdan yönetilir; `EventSettings` zod şeması dışında veri giremez |

## 2. Veritabanının kendi koruduğu kurallar

Servisteki kontrol atlansa bile aşağıdakiler veritabanında reddedilir:

- Bir kişi bir etkinliğe bir kez başvurur, bir kez oy verir, bir eğitimde bir kez yoklanır.
- Onaylanan kişi sayısı kontenjanı aşamaz (`CHECK`).
- Yayınlanan tema sürümü, onaylı hakediş, gönderilmiş jüri puanı ve kesin oyun sürümü değiştirilemez (tetikleyici).
- Hakediş düzeltmesi ve denetim kaydı yalnızca eklenir. Denetim kaydında hesap silinirse yalnızca kişi alanı boşalır.
- Aynı ekipman aynı saatte iki yere verilemez (`EXCLUDE`).

**Arşiv bütünlüğü:** arşivlenen etkinliğin teması `FROZEN` olur ve bütün yazma uç noktaları kapanır (tek istisna belge iptali). Yeni etkinlik eskisinden yalnızca yapılandırma **kopyalar**, kayıt paylaşmaz.

**Saklama:** transkriptler, sonuç tarihinden `retention.transcriptDays` gün sonra silinir (varsayılan 180); başvuru kaydı istatistik için kalır. Süresi geçen oturum 30, giriş denemesi 30, tek kullanımlık belirteç 7, gönderilmiş e-posta 90 gün sonra silinir.

## 3. Diyagramlar ve tablolar

<!-- otomatik:başla -->

Şemada **72 tablo**, 138 yabancı anahtar, 51 tekillik kuralı, 28 CHECK, 1 EXCLUDE kısıtı, 49 ek indeks ve 7 tetikleyici vardır. Sütun türünün sonundaki `?` boş bırakılabildiğini gösterir.

### 3.1 Kimlik, etkinlik ve altyapı

```mermaid
erDiagram
  faculties ||--o{ departments : "faculty_id"
  departments |o--o{ users : "department_id"
  users ||--o{ sessions : "user_id"
  users |o--o{ auth_tokens : "user_id"
  users |o--o{ files : "owner_id"
  events ||--o{ event_phases : "event_id"
  files |o--o{ event_themes : "cover_file_id"
  users |o--o{ event_themes : "created_by"
  events ||--o{ event_themes : "event_id"
  files |o--o{ event_themes : "logo_file_id"
  events ||--o{ faq_items : "event_id"
  events ||--o{ memberships : "event_id"
  users |o--o{ memberships : "granted_by"
  files |o--o{ memberships : "photo_file_id"
  users ||--o{ memberships : "user_id"
  users |o--o{ audit_logs : "actor_id"
  events |o--o{ audit_logs : "event_id"
  events |o--o{ email_templates : "event_id"
  events |o--o{ email_outbox : "event_id"
  faculties {
    uuid id PK
  }
  departments {
    uuid id PK
    uuid faculty_id FK
  }
  users {
    uuid id PK
    text email
    text student_no
    uuid department_id FK
  }
  sessions {
    uuid id PK
    uuid user_id FK
  }
  auth_tokens {
    uuid id PK
    uuid user_id FK
    text email
  }
  login_attempts {
    uuid id PK
    text email
  }
  files {
    uuid id PK
    uuid owner_id FK
  }
  events {
    uuid id PK
    text slug
    event_status status
  }
  event_phases {
    uuid id PK
    uuid event_id FK
  }
  event_themes {
    uuid id PK
    uuid event_id FK
    theme_status status
    uuid logo_file_id FK
    uuid cover_file_id FK
    uuid created_by FK
  }
  faq_items {
    uuid id PK
    uuid event_id FK
  }
  memberships {
    uuid id PK
    uuid event_id FK
    uuid user_id FK
    event_role role
    uuid granted_by FK
    uuid photo_file_id FK
  }
  audit_logs {
    uuid id PK
    uuid actor_id FK
    uuid event_id FK
  }
  email_templates {
    uuid id PK
    uuid event_id FK
  }
  email_outbox {
    uuid id PK
    uuid event_id FK
    outbox_status status
  }
  jobs {
    uuid id PK
    text kind
    job_status status
  }
```

<details><summary>Tablolar (16)</summary>

#### faculties
`id` uuid, `name` text, `is_active` boolean

- Kurallar: `UNIQUE (name)`

#### departments
`id` uuid, `faculty_id` uuid, `name` text, `is_active` boolean

- Kurallar: `UNIQUE (faculty_id, name)`

#### users
`id` uuid, `email` text, `password_hash` text?, `full_name` text, `phone` text?, `student_no` text?, `department_id` uuid?, `class_year` integer?, `github_username` text?, `portfolio_url` text?, `is_active` boolean, `is_system_admin` boolean, `must_change_password` boolean, `email_verified_at` timestamptz?, `last_login_at` timestamptz?, `created_at` timestamptz, `updated_at` timestamptz

- Kurallar: `CHECK ((email = lower(email)))` · `UNIQUE (email)` · `UNIQUE (student_no)`

#### sessions
`id` uuid, `user_id` uuid, `token_hash` text, `csrf_token` text, `user_agent` text?, `created_at` timestamptz, `last_seen_at` timestamptz, `expires_at` timestamptz, `revoked_at` timestamptz?

- Kurallar: `UNIQUE (token_hash)`
- İndeksler: `(user_id) WHERE (revoked_at IS NULL)`

#### auth_tokens
`id` uuid, `user_id` uuid?, `email` text, `purpose` token_purpose, `token_hash` text, `attempts` integer, `created_at` timestamptz, `expires_at` timestamptz, `used_at` timestamptz?

- İndeksler: `(email, purpose)` · `(token_hash)`

#### login_attempts
`id` uuid, `email` text, `ip_hash` text, `success` boolean, `created_at` timestamptz

- İndeksler: `(email, created_at)` · `(ip_hash, created_at)`

#### files
`id` uuid, `bucket` file_bucket, `object_key` text, `original_name` text, `mime` text, `size_bytes` bigint, `sha256` text, `owner_id` uuid?, `thumb_key` text?, `created_at` timestamptz

- Kurallar: `CHECK ((size_bytes > 0))` · `UNIQUE (object_key)`
- İndeksler: `(owner_id)`

#### events
`id` uuid, `slug` text, `name` text, `year` integer, `status` event_status, `summary` text, `description_md` text, `rules_md` text, `location` text, `contact_email` text, `settings` jsonb, `copied_from_id` uuid?, `published_at` timestamptz?, `archived_at` timestamptz?, `created_at` timestamptz, `updated_at` timestamptz

- Kurallar: `CHECK ((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text))` · `UNIQUE (slug)`
- İndeksler: `(status, year)`

#### event_phases
`id` uuid, `event_id` uuid, `type` phase_type, `starts_at` timestamptz, `ends_at` timestamptz

- Kurallar: `CHECK ((ends_at > starts_at))` · `UNIQUE (event_id, type)`

#### event_themes
`id` uuid, `event_id` uuid, `version` integer, `status` theme_status, `tokens` jsonb, `layout` jsonb, `logo_file_id` uuid?, `cover_file_id` uuid?, `created_by` uuid?, `created_at` timestamptz, `published_at` timestamptz?

- Kurallar: `UNIQUE (event_id, version)` · `UNIQUE (event_id) WHERE (status = 'DRAFT'::theme_status)` · `UNIQUE (event_id) WHERE (status = ANY (ARRAY['PUBLISHED'::theme_status, 'FROZEN'::theme_status]))` · `tetikleyici event_themes_immutable`

#### faq_items
`id` uuid, `event_id` uuid, `question` text, `answer_md` text, `sort_order` integer

- İndeksler: `(event_id, sort_order)`

#### memberships
`id` uuid, `event_id` uuid, `user_id` uuid, `role` event_role, `granted_by` uuid?, `show_on_site` boolean, `public_title` text?, `public_bio` text?, `photo_file_id` uuid?, `created_at` timestamptz, `revoked_at` timestamptz?

- Kurallar: `UNIQUE (event_id, user_id, role) WHERE (revoked_at IS NULL)`
- İndeksler: `(user_id) WHERE (revoked_at IS NULL)`

#### audit_logs
`id` uuid, `actor_id` uuid?, `event_id` uuid?, `action` text, `entity_type` text, `entity_id` text?, `detail` jsonb?, `request_id` text?, `created_at` timestamptz

- Kurallar: `tetikleyici audit_logs_append_only`
- İndeksler: `(entity_type, entity_id)` · `(event_id, created_at)`

#### email_templates
`id` uuid, `event_id` uuid?, `key` text, `subject` text, `body` text, `updated_at` timestamptz

- Kurallar: `UNIQUE NULLS NOT DISTINCT (event_id, key)`

#### email_outbox
`id` uuid, `event_id` uuid?, `to_email` text, `template_key` text, `subject` text, `body` text, `dedupe_key` text?, `related_type` text?, `related_id` uuid?, `status` outbox_status, `attempts` integer, `next_attempt_at` timestamptz, `last_error` text?, `created_at` timestamptz, `sent_at` timestamptz?

- Kurallar: `UNIQUE (dedupe_key)`
- İndeksler: `(related_type, related_id)` · `(status, next_attempt_at)`

#### jobs
`id` uuid, `kind` text, `payload` jsonb, `dedupe_key` text?, `status` job_status, `attempts` integer, `run_at` timestamptz, `last_error` text?, `created_at` timestamptz, `finished_at` timestamptz?

- Kurallar: `UNIQUE (dedupe_key)`
- İndeksler: `(status, run_at)`

</details>

### 3.2 Başvuru, seçim ve davet

```mermaid
erDiagram
  applications ||--o{ application_reviews : "application_id"
  review_criteria ||--o{ review_scores : "criterion_id"
  application_reviews ||--o{ review_scores : "review_id"
  applications ||--o{ selection_results : "application_id"
  applications ||--o{ invitations : "application_id"
  form_fields {
    uuid id PK
    uuid event_id FK
  }
  applications {
    uuid id PK
    uuid event_id FK
    uuid applicant_id FK
    category category
    application_status status
    text student_no
    text email
    uuid department_id FK
    uuid transcript_file_id FK
  }
  review_criteria {
    uuid id PK
    uuid event_id FK
  }
  application_reviews {
    uuid id PK
    uuid application_id FK
    uuid reviewer_id FK
    review_status status
  }
  review_scores {
    uuid review_id PK
    uuid criterion_id PK
  }
  selection_results {
    uuid application_id PK
    uuid decided_by FK
  }
  quotas {
    uuid id PK
    uuid event_id FK
    category category
  }
  invitations {
    uuid id PK
    uuid application_id FK
    invitation_status status
  }
  github_cache {
    text username PK
  }
```

<details><summary>Tablolar (9)</summary>

#### form_fields
`id` uuid, `event_id` uuid, `key` text, `label` text, `type` field_type, `is_required` boolean, `options` jsonb, `sort_order` integer, `is_active` boolean

- Kurallar: `UNIQUE (event_id, key)`
- Diğer alanlara bağlar: event_id → events

#### applications
`id` uuid, `event_id` uuid, `applicant_id` uuid, `category` category, `status` application_status, `full_name` text, `student_no` text, `email` text, `phone` text, `department_id` uuid, `class_year` integer, `gpa` numeric(3,2), `transcript_file_id` uuid?, `github_username` text?, `portfolio_url` text?, `answers` jsonb, `prior_rejections` integer, `submitted_at` timestamptz, `updated_at` timestamptz

- Kurallar: `CHECK (((class_year >= 1) AND (class_year <= 7)))` · `CHECK (((gpa >= (0)::numeric) AND (gpa <= (4)::numeric)))` · `UNIQUE (event_id, student_no)` · `UNIQUE (event_id, applicant_id)`
- İndeksler: `(event_id, status, category)` · `(student_no, status)`
- Diğer alanlara bağlar: applicant_id → users, department_id → departments, event_id → events, transcript_file_id → files

#### review_criteria
`id` uuid, `event_id` uuid, `name` text, `weight` numeric(5,2), `max_score` integer, `sort_order` integer

- Kurallar: `CHECK (((weight > (0)::numeric) AND (weight <= (100)::numeric)))` · `UNIQUE (event_id, name)`
- Diğer alanlara bağlar: event_id → events

#### application_reviews
`id` uuid, `application_id` uuid, `reviewer_id` uuid, `status` review_status, `private_note` text, `submitted_at` timestamptz?, `updated_at` timestamptz

- Kurallar: `UNIQUE (application_id, reviewer_id)`
- İndeksler: `(reviewer_id, status)`
- Diğer alanlara bağlar: reviewer_id → users

#### review_scores
`review_id` uuid, `criterion_id` uuid, `score` numeric(5,2)

- Kurallar: `CHECK ((score >= (0)::numeric))`

#### selection_results
`application_id` uuid, `list` selection_list, `rank` integer, `weighted_score` numeric(6,2), `priority_bonus` numeric(5,2), `is_manual` boolean, `manual_reason` text?, `decided_by` uuid?, `decided_at` timestamptz

- Kurallar: `CHECK (((NOT is_manual) OR (length(TRIM(BOTH FROM manual_reason)) > 0)))`
- Diğer alanlara bağlar: decided_by → users

#### quotas
`id` uuid, `event_id` uuid, `category` category, `capacity` integer, `confirmed_count` integer

- Kurallar: `CHECK (((confirmed_count >= 0) AND (confirmed_count <= capacity)))` · `UNIQUE (event_id, category)`
- Diğer alanlara bağlar: event_id → events

#### invitations
`id` uuid, `application_id` uuid, `status` invitation_status, `sent_at` timestamptz, `expires_at` timestamptz, `responded_at` timestamptz?

- Kurallar: `UNIQUE (application_id) WHERE (status = 'SENT'::invitation_status)`
- İndeksler: `(status, expires_at)`

#### github_cache
`username` text, `data` jsonb, `fetched_at` timestamptz

</details>

### 3.3 Eğitim, yoklama ve hakediş

```mermaid
erDiagram
  trainings ||--o{ training_staff : "training_id"
  trainings ||--o{ materials : "training_id"
  trainings ||--o{ training_questions : "training_id"
  trainings ||--o{ training_feedback : "training_id"
  trainings ||--o{ qr_windows : "training_id"
  trainings ||--o{ attendance : "training_id"
  attendance ||--o{ attendance_changes : "attendance_id"
  trainings |o--o{ fee_tariffs : "training_id"
  training_staff ||--o{ payouts : "staff_id"
  payouts ||--o{ payout_adjustments : "payout_id"
  trainings {
    uuid id PK
    uuid event_id FK
    session_status status
  }
  training_staff {
    uuid id PK
    uuid training_id FK
    uuid user_id FK
    staff_role role
    uuid approved_by FK
  }
  materials {
    uuid id PK
    uuid training_id FK
    uuid uploaded_by FK
    uuid file_id FK
  }
  training_questions {
    uuid id PK
    uuid training_id FK
    uuid asked_by FK
    uuid answered_by FK
  }
  training_feedback {
    uuid id PK
    uuid training_id FK
    uuid user_id FK
  }
  qr_windows {
    uuid id PK
    uuid training_id FK
    uuid opened_by FK
  }
  attendance {
    uuid id PK
    uuid training_id FK
    uuid user_id FK
    attendance_status status
    uuid recorded_by FK
  }
  attendance_changes {
    uuid id PK
    uuid attendance_id FK
    uuid changed_by FK
  }
  fee_tariffs {
    uuid id PK
    uuid event_id FK
    staff_role role
    uuid user_id FK
    uuid training_id FK
  }
  payouts {
    uuid id PK
    uuid staff_id FK
    integer amount_kurus
    payout_status status
    uuid approved_by FK
  }
  payout_adjustments {
    uuid id PK
    uuid payout_id FK
    uuid created_by FK
  }
```

<details><summary>Tablolar (11)</summary>

#### trainings
`id` uuid, `event_id` uuid, `title` text, `description_md` text, `location` text, `starts_at` timestamptz, `ends_at` timestamptz, `status` session_status, `created_at` timestamptz, `updated_at` timestamptz

- Kurallar: `CHECK ((ends_at > starts_at))`
- İndeksler: `(event_id, starts_at)`
- Diğer alanlara bağlar: event_id → events

#### training_staff
`id` uuid, `training_id` uuid, `user_id` uuid, `role` staff_role, `actual_minutes` integer?, `duration_status` duration_status, `approved_by` uuid?, `approved_at` timestamptz?

- Kurallar: `CHECK (((actual_minutes IS NULL) OR ((actual_minutes >= 1) AND (actual_minutes <= 1440))))` · `UNIQUE (training_id, user_id)`
- İndeksler: `(user_id)`
- Diğer alanlara bağlar: approved_by → users, user_id → users

#### materials
`id` uuid, `training_id` uuid, `uploaded_by` uuid?, `type` material_type, `title` text, `file_id` uuid?, `url` text?, `created_at` timestamptz

- Kurallar: `CHECK (((file_id IS NULL) <> (url IS NULL)))`
- İndeksler: `(training_id)`
- Diğer alanlara bağlar: file_id → files, uploaded_by → users

#### training_questions
`id` uuid, `training_id` uuid, `asked_by` uuid, `body` text, `answer` text?, `answered_by` uuid?, `answered_at` timestamptz?, `created_at` timestamptz

- İndeksler: `(training_id, created_at)`
- Diğer alanlara bağlar: answered_by → users, asked_by → users

#### training_feedback
`id` uuid, `training_id` uuid, `user_id` uuid, `rating` integer, `comment` text, `created_at` timestamptz

- Kurallar: `CHECK (((rating >= 1) AND (rating <= 5)))` · `UNIQUE (training_id, user_id)`
- Diğer alanlara bağlar: user_id → users

#### qr_windows
`id` uuid, `training_id` uuid, `opened_by` uuid?, `opens_at` timestamptz, `closes_at` timestamptz

- İndeksler: `(training_id, closes_at)`
- Diğer alanlara bağlar: opened_by → users

#### attendance
`id` uuid, `training_id` uuid, `user_id` uuid, `status` attendance_status, `method` attendance_method, `checked_in_at` timestamptz?, `recorded_by` uuid?, `note` text, `created_at` timestamptz

- Kurallar: `UNIQUE (training_id, user_id)`
- İndeksler: `(user_id)`
- Diğer alanlara bağlar: recorded_by → users, user_id → users

#### attendance_changes
`id` uuid, `attendance_id` uuid, `old_status` attendance_status?, `new_status` attendance_status, `changed_by` uuid?, `reason` text, `created_at` timestamptz

- İndeksler: `(attendance_id)`
- Diğer alanlara bağlar: changed_by → users

#### fee_tariffs
`id` uuid, `event_id` uuid, `role` staff_role, `user_id` uuid?, `training_id` uuid?, `hourly_rate_kurus` integer, `updated_at` timestamptz

- Kurallar: `CHECK ((hourly_rate_kurus >= 0))` · `UNIQUE NULLS NOT DISTINCT (event_id, role, user_id, training_id)`
- Diğer alanlara bağlar: event_id → events, user_id → users

#### payouts
`id` uuid, `staff_id` uuid, `approved_minutes` integer, `hourly_rate_kurus` integer, `amount_kurus` integer, `status` payout_status, `approved_by` uuid?, `approved_at` timestamptz?, `paid_on` date?, `payment_note` text, `created_at` timestamptz

- Kurallar: `CHECK (((approved_minutes > 0) AND (amount_kurus >= 0)))` · `UNIQUE (staff_id)` · `tetikleyici payouts_locked`
- Diğer alanlara bağlar: approved_by → users

#### payout_adjustments
`id` uuid, `payout_id` uuid, `delta_minutes` integer, `delta_kurus` integer, `reason` text, `created_by` uuid?, `created_at` timestamptz

- Kurallar: `CHECK ((length(TRIM(BOTH FROM reason)) > 0))` · `tetikleyici payout_adjustments_append_only`
- İndeksler: `(payout_id)`
- Diğer alanlara bağlar: created_by → users

</details>

### 3.4 Yaratıcı girdi, takım, Jam ve oyun

```mermaid
erDiagram
  creative_defs ||--o{ creative_inputs : "def_id"
  teams ||--o{ team_members : "team_id"
  teams ||--o{ team_changes : "team_id"
  teams |o--o{ jam_extensions : "team_id"
  teams ||--o{ team_tasks : "team_id"
  teams ||--o{ devlogs : "team_id"
  teams ||--o{ tickets : "team_id"
  tickets ||--o{ ticket_messages : "ticket_id"
  teams ||--o{ games : "team_id"
  games ||--o{ game_builds : "game_id"
  creative_defs {
    uuid id PK
    uuid event_id FK
  }
  creative_inputs {
    uuid id PK
    uuid def_id FK
    uuid user_id FK
  }
  teams {
    uuid id PK
    uuid event_id FK
    uuid logo_file_id FK
  }
  team_members {
    uuid id PK
    uuid team_id FK
    uuid event_id FK
    uuid user_id FK
    category role
  }
  team_runs {
    uuid id PK
    uuid event_id FK
    run_status status
    uuid created_by FK
  }
  team_changes {
    uuid id PK
    uuid event_id FK
    uuid team_id FK
    uuid user_id FK
    uuid changed_by FK
  }
  jam_themes {
    uuid event_id PK
  }
  jam_extensions {
    uuid id PK
    uuid event_id FK
    uuid team_id FK
    uuid granted_by FK
  }
  team_tasks {
    uuid id PK
    uuid team_id FK
    uuid assignee_id FK
    task_status status
  }
  devlogs {
    uuid id PK
    uuid team_id FK
    uuid author_id FK
  }
  tickets {
    uuid id PK
    uuid team_id FK
    uuid opened_by FK
    uuid assignee_id FK
    ticket_status status
  }
  ticket_messages {
    uuid id PK
    uuid ticket_id FK
    uuid author_id FK
  }
  games {
    uuid id PK
    uuid event_id FK
    uuid team_id FK
    text slug
    uuid cover_file_id FK
    game_status status
    uuid published_by FK
  }
  game_builds {
    uuid id PK
    uuid game_id FK
    uuid file_id FK
    uuid created_by FK
  }
```

<details><summary>Tablolar (14)</summary>

#### creative_defs
`id` uuid, `event_id` uuid, `label` text, `type` creative_type, `count` integer, `sort_order` integer

- Kurallar: `CHECK (((count >= 1) AND (count <= 10)))`
- İndeksler: `(event_id)`
- Diğer alanlara bağlar: event_id → events

#### creative_inputs
`id` uuid, `def_id` uuid, `user_id` uuid, `idx` integer, `value` text, `updated_at` timestamptz

- Kurallar: `UNIQUE (def_id, user_id, idx)`
- İndeksler: `(user_id)`
- Diğer alanlara bağlar: user_id → users

#### teams
`id` uuid, `event_id` uuid, `name` text, `bio` text, `logo_file_id` uuid?, `github_url` text?, `created_at` timestamptz

- Kurallar: `UNIQUE (event_id, name)`
- Diğer alanlara bağlar: event_id → events, logo_file_id → files

#### team_members
`id` uuid, `team_id` uuid, `event_id` uuid, `user_id` uuid, `role` category, `joined_at` timestamptz, `left_at` timestamptz?

- Kurallar: `UNIQUE (event_id, user_id) WHERE (left_at IS NULL)`
- İndeksler: `(team_id)`
- Diğer alanlara bağlar: event_id → events, user_id → users

#### team_runs
`id` uuid, `event_id` uuid, `seed` integer, `result` jsonb, `status` run_status, `created_by` uuid?, `created_at` timestamptz, `committed_at` timestamptz?

- İndeksler: `(event_id, created_at)`
- Diğer alanlara bağlar: created_by → users, event_id → events

#### team_changes
`id` uuid, `event_id` uuid, `team_id` uuid, `user_id` uuid, `action` team_change_action, `reason` text, `changed_by` uuid?, `created_at` timestamptz

- Kurallar: `CHECK ((length(TRIM(BOTH FROM reason)) > 0))`
- İndeksler: `(event_id, created_at)`
- Diğer alanlara bağlar: changed_by → users, event_id → events, user_id → users

#### jam_themes
`event_id` uuid, `title` text, `description_md` text, `reveal_at` timestamptz

- Diğer alanlara bağlar: event_id → events

#### jam_extensions
`id` uuid, `event_id` uuid, `team_id` uuid?, `new_deadline` timestamptz, `reason` text, `granted_by` uuid?, `created_at` timestamptz

- İndeksler: `(event_id)`
- Diğer alanlara bağlar: event_id → events, granted_by → users

#### team_tasks
`id` uuid, `team_id` uuid, `title` text, `assignee_id` uuid?, `status` task_status, `created_at` timestamptz

- İndeksler: `(team_id)`
- Diğer alanlara bağlar: assignee_id → users

#### devlogs
`id` uuid, `team_id` uuid, `author_id` uuid, `title` text, `body_md` text, `created_at` timestamptz

- İndeksler: `(team_id, created_at)`
- Diğer alanlara bağlar: author_id → users

#### tickets
`id` uuid, `team_id` uuid, `opened_by` uuid, `assignee_id` uuid?, `subject` text, `status` ticket_status, `created_at` timestamptz

- İndeksler: `(status)` · `(team_id)`
- Diğer alanlara bağlar: assignee_id → users, opened_by → users

#### ticket_messages
`id` uuid, `ticket_id` uuid, `author_id` uuid, `body` text, `created_at` timestamptz

- İndeksler: `(ticket_id, created_at)`
- Diğer alanlara bağlar: author_id → users

#### games
`id` uuid, `event_id` uuid, `team_id` uuid, `slug` text, `title` text, `description_md` text, `genre` text, `engine` text, `technologies` text[], `how_to_play` text, `video_url` text?, `github_url` text?, `cover_file_id` uuid?, `screenshot_ids` uuid[], `credits` jsonb, `status` game_status, `published_by` uuid?, `published_at` timestamptz?, `updated_at` timestamptz

- Kurallar: `UNIQUE (slug)` · `UNIQUE (team_id)`
- İndeksler: `(event_id, status)`
- Diğer alanlara bağlar: cover_file_id → files, event_id → events, published_by → users

#### game_builds
`id` uuid, `game_id` uuid, `version_no` integer, `notes` text, `file_id` uuid?, `html5_path` text?, `download_url` text?, `created_by` uuid?, `created_at` timestamptz, `is_final` boolean, `finalized_at` timestamptz?

- Kurallar: `CHECK (((file_id IS NOT NULL) OR (download_url IS NOT NULL)))` · `UNIQUE (game_id, version_no)` · `UNIQUE (game_id) WHERE is_final` · `tetikleyici game_builds_final`
- Diğer alanlara bağlar: created_by → users, file_id → files

</details>

### 3.5 Jüri, ödül ve oylama

```mermaid
erDiagram
  jury_criteria ||--o{ jury_scores : "criterion_id"
  jury_evaluations ||--o{ jury_scores : "evaluation_id"
  award_categories ||--o{ awards : "category_id"
  jury_criteria {
    uuid id PK
    uuid event_id FK
  }
  jury_evaluations {
    uuid id PK
    uuid event_id FK
    uuid jury_id FK
    uuid game_id FK
    review_status status
  }
  jury_scores {
    uuid evaluation_id PK
    uuid criterion_id PK
  }
  award_categories {
    uuid id PK
    uuid event_id FK
  }
  awards {
    uuid id PK
    uuid category_id FK
    uuid game_id FK
  }
  public_votes {
    uuid id PK
    uuid event_id FK
    uuid game_id FK
    uuid voter_id FK
  }
```

<details><summary>Tablolar (6)</summary>

#### jury_criteria
`id` uuid, `event_id` uuid, `name` text, `min_score` integer, `max_score` integer, `weight` numeric(5,2), `sort_order` integer

- Kurallar: `CHECK (((min_score < max_score) AND (weight > (0)::numeric) AND (weight <= (100)::numeric)))` · `UNIQUE (event_id, name)`
- Diğer alanlara bağlar: event_id → events

#### jury_evaluations
`id` uuid, `event_id` uuid, `jury_id` uuid, `game_id` uuid, `status` review_status, `feedback` text, `submitted_at` timestamptz?, `updated_at` timestamptz

- Kurallar: `UNIQUE (jury_id, game_id)` · `tetikleyici jury_evaluations_locked`
- İndeksler: `(event_id, status)`
- Diğer alanlara bağlar: event_id → events, game_id → games, jury_id → users

#### jury_scores
`evaluation_id` uuid, `criterion_id` uuid, `score` numeric(5,2)

- Kurallar: `tetikleyici jury_scores_guard`

#### award_categories
`id` uuid, `event_id` uuid, `name` text, `source` award_source, `places` integer, `sort_order` integer

- Kurallar: `CHECK (((places >= 1) AND (places <= 10)))` · `UNIQUE (event_id, name)`
- Diğer alanlara bağlar: event_id → events

#### awards
`id` uuid, `category_id` uuid, `game_id` uuid, `place` integer, `score` numeric(8,2)?, `note` text

- Kurallar: `UNIQUE (category_id, game_id)` · `UNIQUE (category_id, place)`
- Diğer alanlara bağlar: game_id → games

#### public_votes
`id` uuid, `event_id` uuid, `game_id` uuid, `voter_id` uuid, `ip_hash` text, `suspicious` boolean, `created_at` timestamptz

- Kurallar: `UNIQUE (event_id, voter_id)`
- İndeksler: `(event_id, ip_hash)` · `(game_id)`
- Diğer alanlara bağlar: event_id → events, game_id → games, voter_id → users

</details>

### 3.6 Duyuru, medya, belge ve organizasyon

```mermaid
erDiagram
  media_albums |o--o{ media_items : "album_id"
  media_items ||--o{ media_likes : "item_id"
  media_items ||--o{ media_comments : "item_id"
  media_items ||--o{ media_tags : "item_id"
  media_comments |o--o{ content_reports : "comment_id"
  media_items ||--o{ content_reports : "item_id"
  equipment ||--o{ equipment_assignments : "equipment_id"
  announcements {
    uuid id PK
    uuid event_id FK
    uuid created_by FK
  }
  notifications {
    uuid id PK
    uuid user_id FK
  }
  media_albums {
    uuid id PK
    uuid event_id FK
  }
  media_items {
    uuid id PK
    uuid event_id FK
    uuid album_id FK
    uuid uploader_id FK
    media_kind kind
    uuid file_id FK
  }
  media_likes {
    uuid item_id PK
    uuid user_id PK
  }
  media_comments {
    uuid id PK
    uuid item_id FK
    uuid author_id FK
  }
  media_tags {
    uuid id PK
    uuid item_id FK
    uuid user_id FK
    uuid team_id FK
  }
  content_reports {
    uuid id PK
    uuid item_id FK
    uuid comment_id FK
    uuid reporter_id FK
    report_status status
    uuid resolved_by FK
  }
  certificate_templates {
    uuid id PK
    uuid event_id FK
  }
  certificates {
    uuid id PK
    uuid event_id FK
    uuid user_id FK
    uuid award_id FK
    text serial_no
    certificate_status status
  }
  sponsors {
    uuid id PK
    uuid event_id FK
    uuid logo_file_id FK
    integer amount_kurus
  }
  budget_entries {
    uuid id PK
    uuid event_id FK
    text category
    integer amount_kurus
    uuid created_by FK
  }
  equipment {
    uuid id PK
    text kind
    text serial_no
  }
  equipment_assignments {
    uuid id PK
    uuid equipment_id FK
    uuid event_id FK
    uuid team_id FK
  }
  meal_plans {
    uuid id PK
    uuid event_id FK
  }
  org_tasks {
    uuid id PK
    uuid event_id FK
    uuid assignee_id FK
    task_status status
  }
```

<details><summary>Tablolar (16)</summary>

#### announcements
`id` uuid, `event_id` uuid?, `title` text, `body` text, `target_roles` event_role[], `publish_at` timestamptz, `send_email` boolean, `dispatched_at` timestamptz?, `created_by` uuid?, `created_at` timestamptz

- İndeksler: `(event_id, publish_at)`
- Diğer alanlara bağlar: created_by → users, event_id → events

#### notifications
`id` uuid, `user_id` uuid, `title` text, `body` text, `link` text?, `dedupe_key` text?, `created_at` timestamptz, `read_at` timestamptz?

- Kurallar: `UNIQUE (user_id, dedupe_key)`
- İndeksler: `(user_id, read_at, created_at)`
- Diğer alanlara bağlar: user_id → users

#### media_albums
`id` uuid, `event_id` uuid, `title` text, `created_at` timestamptz

- Kurallar: `UNIQUE (event_id, title)`
- Diğer alanlara bağlar: event_id → events

#### media_items
`id` uuid, `event_id` uuid, `album_id` uuid?, `uploader_id` uuid?, `kind` media_kind, `file_id` uuid, `caption` text, `alt_text` text, `visibility` visibility, `moderation` moderation, `created_at` timestamptz

- İndeksler: `(event_id, moderation, created_at)`
- Diğer alanlara bağlar: event_id → events, file_id → files, uploader_id → users

#### media_likes
`item_id` uuid, `user_id` uuid

- Diğer alanlara bağlar: user_id → users

#### media_comments
`id` uuid, `item_id` uuid, `author_id` uuid, `body` text, `moderation` moderation, `created_at` timestamptz

- İndeksler: `(item_id, created_at)`
- Diğer alanlara bağlar: author_id → users

#### media_tags
`id` uuid, `item_id` uuid, `user_id` uuid?, `team_id` uuid?

- Kurallar: `CHECK (((user_id IS NULL) <> (team_id IS NULL)))` · `UNIQUE NULLS NOT DISTINCT (item_id, user_id, team_id)`
- Diğer alanlara bağlar: team_id → teams, user_id → users

#### content_reports
`id` uuid, `item_id` uuid, `comment_id` uuid?, `reporter_id` uuid, `reason` text, `status` report_status, `resolved_by` uuid?, `created_at` timestamptz

- Kurallar: `UNIQUE NULLS NOT DISTINCT (item_id, comment_id, reporter_id)`
- İndeksler: `(status)`
- Diğer alanlara bağlar: reporter_id → users, resolved_by → users

#### certificate_templates
`id` uuid, `event_id` uuid, `type` certificate_type, `title` text, `body` text, `signatory` text, `min_attendance` integer?, `require_final_build` boolean

- Kurallar: `UNIQUE (event_id, type)`
- Diğer alanlara bağlar: event_id → events

#### certificates
`id` uuid, `event_id` uuid, `user_id` uuid, `type` certificate_type, `award_id` uuid?, `serial_no` text, `verify_code` text, `status` certificate_status, `snapshot` jsonb, `issued_at` timestamptz, `revoked_at` timestamptz?, `revoke_reason` text?

- Kurallar: `CHECK (((status = 'VALID'::certificate_status) OR (length(TRIM(BOTH FROM revoke_reason)) > 0)))` · `UNIQUE NULLS NOT DISTINCT (event_id, user_id, type, award_id)` · `UNIQUE (serial_no)` · `UNIQUE (verify_code)`
- Diğer alanlara bağlar: award_id → awards, event_id → events, user_id → users

#### sponsors
`id` uuid, `event_id` uuid, `name` text, `url` text?, `tier` text, `logo_file_id` uuid?, `support_kind` support_kind, `amount_kurus` integer, `support_note` text, `sort_order` integer

- Kurallar: `CHECK ((amount_kurus >= 0))` · `UNIQUE (event_id, name)`
- Diğer alanlara bağlar: event_id → events, logo_file_id → files

#### budget_entries
`id` uuid, `event_id` uuid, `direction` budget_direction, `category` text, `amount_kurus` integer, `entry_date` date, `description` text, `created_by` uuid?

- Kurallar: `CHECK ((amount_kurus > 0))`
- İndeksler: `(event_id, entry_date)`
- Diğer alanlara bağlar: created_by → users, event_id → events

#### equipment
`id` uuid, `name` text, `kind` text, `serial_no` text, `is_active` boolean

- Kurallar: `UNIQUE (serial_no)`

#### equipment_assignments
`id` uuid, `equipment_id` uuid, `event_id` uuid, `team_id` uuid?, `workspace` text, `from_at` timestamptz, `to_at` timestamptz

- Kurallar: `CHECK ((to_at > from_at))` · `EXCLUDE USING gist (equipment_id WITH =, tstzrange(from_at, to_at) WITH &&)`
- İndeksler: `(event_id)`
- Diğer alanlara bağlar: event_id → events, team_id → teams

#### meal_plans
`id` uuid, `event_id` uuid, `day` date, `meal` text, `headcount` integer, `note` text

- Kurallar: `CHECK ((headcount > 0))` · `UNIQUE (event_id, day, meal)`
- Diğer alanlara bağlar: event_id → events

#### org_tasks
`id` uuid, `event_id` uuid, `title` text, `assignee_id` uuid?, `status` task_status, `due_on` date?, `created_at` timestamptz

- İndeksler: `(event_id, status)`
- Diğer alanlara bağlar: assignee_id → users, event_id → events

</details>

<!-- otomatik:bitir -->
