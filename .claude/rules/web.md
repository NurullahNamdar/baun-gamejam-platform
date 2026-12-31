---
paths:
  - "apps/web/**/*"
---

# Web kuralları

- Sayfa dosyası ince; ekran `src/features/<ad>/` içinde. Vitrin sunucu bileşeni, panel istemci bileşeni.
- Veri: sunucuda `serverApi`, istemcide `useApi` ve `<Load>`. Yazma `useSubmit` veya `api()`; ardından `useRefresh()`.
- Etkinlik ekranında `useEvent()`: `api`, `base`, `can(izin)`, `archived`. Arşivde yazma düğmesi gösterilmez.
- Bileşenler `src/ui/index.tsx`. Renk sabit yazılmaz, token kullanılır. Turkuaz `#31B7BC` açık zeminde metin olmaz (`text-link`).
- Yükleniyor, boş, hata ve başarı durumu her ekranda vardır; geri alınamaz iş `Confirm` ister.
- Sayfada tek `h1`, her alanın görünür etiketi, 390 px'te taşma yok. `erisilebilirlik.spec.ts` yeni ekranı kapsamalı.
- Kullanıcı metni HTML olarak basılmaz; Markdown `lib/markdown.tsx` ile.
