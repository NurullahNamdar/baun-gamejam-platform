---
paths:
  - "apps/web/**/*"
---

# Web kuralları (Next.js App Router)

## Yapı
- Rota grupları: `(vitrin)` etkinlik vitrini ve arşiv (Katman 2), `(panel)` rol bazlı paneller (Katman 1), `(auth)` giriş/aktivasyon/sıfırlama.
- Varsayılan Server Component. Etkileşim gereken parçalar `"use client"` ile küçük tutulur.
- Veri: sunucu tarafında `lib/api` tipli istemcisiyle (çerez aktarımı), istemci tarafında TanStack Query. Doğrudan veritabanına erişim yok.
- Özellik kodu `src/features/<modül>/` altında; paylaşılan bileşenler `src/components/{ui,panel,vitrin}`.

## Tasarım
- Token'lar `docs/05-tasarim-sistemi.md`'den gelir: kabuk `src/theme/shell.css`, vitrin teması çalışma anında `event_theme.tokens`'tan CSS değişkeni olarak.
- Renkleri bileşen içine sabit yazma; Tailwind sınıfları CSS değişkenlerine bağlıdır.
- Turkuaz `#31B7BC` açık zeminde metin olarak kullanılmaz; bağlantı ve turkuaz metin `--link` (`#0E7C80`).
- Pixelify Sans yalnızca rakam ve ASCII etiketlerde.
- Yeni ekran yaparken `docs/tasarim/taslaklar/` içindeki ilgili taslağa bak.

## Kullanılabilirlik ve erişilebilirlik
- Her veri ekranında yükleniyor (iskelet), boş, hata (`requestId` ile) ve başarı durumu vardır.
- Kritik işlemler onay penceresi ister; geri alınamazsa açıkça yazar.
- Formlar: react-hook-form + `packages/shared` zod şeması; her alanın görünür `<label>`'ı; hata `aria-invalid` + `aria-describedby`; sunucu hatası ilgili alana bağlanır.
- Mobil öncelikli: başvuru ve QR yoklama ekranları önce 390 px genişlikte tasarlanır. Dokunma hedefi en az 44 px.
- Klavye ile tam kullanım, görünür odak halkası, sayfa başına tek `h1`.
- Kullanıcıya görünen her metin Türkçe; hata kodları `src/lib/errors.ts` içinde Türkçe mesaja çevrilir.

## Güvenlik
- `dangerouslySetInnerHTML` yasak. Markdown içerik `react-markdown` + `rehype-sanitize` (izin listesi) ile render edilir.
- İstemciye yalnızca `NEXT_PUBLIC_` önekli, gizli olmayan değişkenler gider.
- CSP nonce'lu; satır içi script yok. Harici kaynaklar yalnızca izin listesinde.
- HTML5 oyunlar yalnızca `GameFrame` bileşeniyle açılır: ayrı origin, `sandbox="allow-scripts allow-pointer-lock"`, **`allow-same-origin` asla eklenmez**.
- Yetkiye göre menü/buton gizlemek yalnızca kullanılabilirlik içindir; asıl kontrol API'dedir.

## Performans
- Görseller `next/image` ile, uygun `sizes` değeriyle. Yazı tipleri `next/font`.
- Büyük listeler sunucu tarafında sayfalanır; ağır bileşenler (grafik, canlı duvar, renk seçici) dinamik yüklenir.
- Dosya yüklemede ilerleme çubuğu gösterilir.
