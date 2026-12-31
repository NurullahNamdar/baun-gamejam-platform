---
name: faz-kapat
description: Doğrulaması onaylanmış bir fazı kapatır (son kontroller, PR, birleştirme, sürüm etiketi). Kullanım /faz-kapat 3
argument-hint: "[faz-numarası]"
disable-model-invocation: true
---

# Faz $ARGUMENTS'i kapat

Yalnızca doğrulama raporunu onayladıysam çalıştır. Onay vermediysem dur ve sor.

1. Son kontrol: `pnpm lint`, `pnpm typecheck`, `pnpm test` yeşil; `git status` temiz; gitleaks temiz.
2. Belgeler güncel mi kontrol et: `docs/savunma/faz-$ARGUMENTS.md`, `CHANGELOG.md`, gerekiyorsa `docs/02`, `docs/03`, `CLAUDE.md`.
3. Dalı uzak depoya gönder ve `main`'e PR aç. GitHub CLI (`gh`) kuruluysa onunla aç; değilse PR başlığını ve açıklamasını hazırla, adımları bana ver.
   - Başlık: `Faz $ARGUMENTS: <ad>`
   - Açıklama: kapsam, karşılanan AT'ler, doğrulama özeti, bilinen sınırlılıklar
4. CI yeşilse PR'ı birleştir (merge commit; geçmiş görünsün). Birleştirmeden önce bana sor.
5. `main`'i çek, `v0.$ARGUMENTS.0` etiketini at ve gönder. `CHANGELOG.md` girdisini kesinleştir.
6. Bir sonraki fazı **başlatma**. Yalnızca hangi fazın sırada olduğunu ve o fazda dikkat edilecek 2–3 noktayı söyle.
