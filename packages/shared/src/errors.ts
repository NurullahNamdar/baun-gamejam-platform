/** Hata kodu → HTTP durumu ve kullanıcıya gösterilecek Türkçe mesaj. İstemciye iç ayrıntı gitmez. */
export const ERRORS = {
  VALIDATION: [400, 'Gönderilen bilgiler geçerli değil.'],
  UNAUTHENTICATED: [401, 'Devam etmek için giriş yapın.'],
  INVALID_CREDENTIALS: [401, 'E-posta veya parola hatalı.'],
  FORBIDDEN: [403, 'Bu işlem için yetkiniz yok.'],
  CSRF: [403, 'Güvenlik doğrulaması başarısız. Sayfayı yenileyip tekrar deneyin.'],
  PASSWORD_CHANGE_REQUIRED: [403, 'Devam etmeden önce parolanızı değiştirin.'],
  NOT_FOUND: [404, 'Kayıt bulunamadı.'],
  CONFLICT: [409, 'Bu işlem mevcut kayıtla çakışıyor.'],
  RATE_LIMITED: [429, 'Çok fazla deneme yapıldı. Lütfen biraz bekleyin.'],
  INTERNAL: [500, 'Beklenmeyen bir hata oluştu.'],
  TOKEN_INVALID: [400, 'Bağlantı geçersiz, süresi dolmuş veya daha önce kullanılmış.'],
  EVENT_ARCHIVED: [409, 'Arşivlenmiş etkinlikte değişiklik yapılamaz.'],
  PHASE_CLOSED: [409, 'Bu işlem için belirlenen dönem açık değil.'],
  DEADLINE_PASSED: [409, 'Son tarih geçti.'],
  DUPLICATE_APPLICATION: [409, 'Bu etkinliğe zaten başvurunuz var.'],
  STUDENT_NOT_VERIFIED: [403, 'Başvuru için BAÜN öğrenci e-postanızı doğrulamalısınız.'],
  EMAIL_DOMAIN: [400, 'Yalnızca BAÜN öğrenci e-postası ile başvurulabilir.'],
  STUDENT_NO_MISMATCH: [400, 'E-posta adresi öğrenci numaranızla eşleşmiyor.'],
  QUOTA_FULL: [409, 'Bu kategoride kontenjan doldu.'],
  INVITATION_EXPIRED: [409, 'Davetin süresi dolmuş.'],
  WEIGHTS_INVALID: [400, 'Ağırlıkların toplamı 100 olmalı ve en düşük puan en yüksekten küçük olmalı.'],
  CRITERIA_LOCKED: [409, 'Değerlendirme başladığı için kriterler değiştirilemez.'],
  REVIEW_LOCKED: [409, 'Gönderilmiş değerlendirme değiştirilemez.'],
  FILE_TYPE: [400, 'Bu dosya türü kabul edilmiyor.'],
  FILE_TOO_LARGE: [413, 'Dosya izin verilen boyutu aşıyor.'],
  FILE_UNSAFE: [400, 'Dosya güvenlik kontrolünden geçemedi.'],
  STORAGE_QUOTA: [409, 'Depolama kotanız doldu.'],
  THEME_LOCKED: [409, 'Yayınlanmış tema değiştirilemez; yeni bir sürüm oluşturun.'],
  THEME_NOT_REVEALED: [403, 'Yarışma teması henüz açıklanmadı.'],
  QR_EXPIRED: [400, 'QR kodun süresi dolmuş. Ekrandaki yeni kodu okutun.'],
  ALREADY_CHECKED_IN: [409, 'Bu oturum için yoklamanız zaten alındı.'],
  PAYOUT_LOCKED: [409, 'Onaylanmış hakediş doğrudan değiştirilemez; düzeltme kaydı ekleyin.'],
  TARIFF_MISSING: [409, 'Bu kişi için geçerli bir ücret tarifesi yok.'],
  TEAM_RULES_UNSATISFIABLE: [409, 'Katılımcı sayısı takım kurallarını karşılamıyor.'],
  BUILD_FINALIZED: [409, 'Jüriye gönderilecek sürüm kesinleşti.'],
  RESULTS_HIDDEN: [403, 'Sonuçlar henüz açıklanmadı.'],
  VOTING_CLOSED: [409, 'Oylama açık değil.'],
  ALREADY_VOTED: [409, 'Bu etkinlikte oyunuzu kullandınız.'],
  OWN_TEAM_VOTE: [403, 'Kendi takımınıza oy veremezsiniz.'],
} as const satisfies Record<string, readonly [number, string]>;

export type ErrorCode = keyof typeof ERRORS;

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  requestId: string;
  fields?: Record<string, string>;
}
