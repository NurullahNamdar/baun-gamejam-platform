/** Sistem varsayılanları. Organizatör her birini etkinliğe özel değiştirebilir (email_templates). */
export const MAIL_TEMPLATES = {
  'auth.code': {
    label: 'Giriş kodu', vars: ['kod'],
    subject: 'BAÜN Game Jam doğrulama kodunuz: {{kod}}',
    body: 'Merhaba,\n\nDoğrulama kodunuz: {{kod}}\n\nKod 10 dakika geçerlidir ve bir kez kullanılabilir. Bu isteği siz yapmadıysanız e-postayı dikkate almayın.',
  },
  'auth.reset': {
    label: 'Parola sıfırlama', vars: ['ad', 'baglanti'],
    subject: 'Parola sıfırlama bağlantınız',
    body: 'Merhaba {{ad}},\n\nParolanızı bu bağlantıdan yenileyebilirsiniz:\n{{baglanti}}\n\nBağlantı 1 saat geçerlidir ve bir kez kullanılabilir.',
  },
  'auth.activation': {
    label: 'Hesap etkinleştirme', vars: ['ad', 'baglanti'],
    subject: 'Hesabınızı etkinleştirin',
    body: 'Merhaba {{ad}},\n\nBAÜN Game Jam Platformu hesabınız açıldı. Parolanızı belirlemek için:\n{{baglanti}}\n\nBağlantı 72 saat geçerlidir ve bir kez kullanılabilir.',
  },
  'application.received': {
    label: 'Başvuru alındı', vars: ['ad', 'etkinlik', 'baglanti'],
    subject: '{{etkinlik}}: başvurunuz alındı',
    body: 'Merhaba {{ad}},\n\n{{etkinlik}} başvurunuzu aldık. Başvuru süresi bitene kadar bilgilerinizi güncelleyebilirsiniz:\n{{baglanti}}\n\nDeğerlendirme sonucunu yine e-postayla bildireceğiz.',
  },
  'application.accepted': {
    label: 'Kabul daveti', vars: ['ad', 'etkinlik', 'kategori', 'sonTarih', 'baglanti'],
    subject: '{{etkinlik}}: kabul edildiniz',
    body: 'Merhaba {{ad}},\n\nTebrikler! {{etkinlik}} için {{kategori}} olarak kabul edildiniz. Hesabınızı etkinleştirip katılımınızı onaylayın:\n{{baglanti}}\n\nSon yanıt tarihi: {{sonTarih}}. Bu tarihe kadar yanıt vermezseniz yeriniz yedek adaya geçer.',
  },
  'application.waitlisted': {
    label: 'Yedek liste', vars: ['ad', 'etkinlik'],
    subject: '{{etkinlik}}: yedek listedesiniz',
    body: 'Merhaba {{ad}},\n\n{{etkinlik}} için yedek listeye alındınız. Yer açılırsa size e-postayla davet göndereceğiz.',
  },
  'application.rejected': {
    label: 'Başvuru sonucu', vars: ['ad', 'etkinlik'],
    subject: '{{etkinlik}}: başvuru sonucunuz',
    body: 'Merhaba {{ad}},\n\nBu yıl size yer ayıramadık. Başvurunuz için teşekkür ederiz. Gelecek etkinlikte yeniden başvurursanız bu başvurunuz öncelik puanı olarak dikkate alınır.',
  },
  'announcement': {
    label: 'Duyuru', vars: ['ad', 'etkinlik', 'baslik', 'metin'],
    subject: '{{etkinlik}}: {{baslik}}',
    body: 'Merhaba {{ad}},\n\n{{metin}}',
  },
  'reminder': {
    label: 'Hatırlatma', vars: ['ad', 'etkinlik', 'baslik', 'metin', 'baglanti'],
    subject: '{{etkinlik}}: {{baslik}}',
    body: 'Merhaba {{ad}},\n\n{{metin}}\n\n{{baglanti}}',
  },
} as const;
export type MailTemplateKey = keyof typeof MAIL_TEMPLATES;
