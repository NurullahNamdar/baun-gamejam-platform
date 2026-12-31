---
name: faz
description: Faz planındaki bir fazı başlatır ve yürütür (hazırlık → plan → onay → uygulama → doğrulama raporu). Kullanım /faz 3
argument-hint: "[faz-numarası]"
disable-model-invocation: true
---

# Faz $ARGUMENTS

Bu fazı `docs/00-faz-plani.md` ve `CLAUDE.md` kurallarına göre yürüt. Adımları sırayla izle; onay noktalarında dur.

## 1. Hazırlık (kod yazmadan)
1. Durumu kontrol et: `git status` temiz mi, `main` üzerinde misin? Önceki fazın etiketi (`v0.<önceki>.0`) var mı? Yoksa bunu bana söyle ve devam etmeden onay iste (Faz 0 için etiket aranmaz).
2. Oku:
   - `docs/00-faz-plani.md` → Faz $ARGUMENTS bölümü (kapsam, kabul testleri, doğrulama) ve §4 "bitti" tanımı
   - `docs/02-veri-modeli.md` → bu fazın tabloları, kısıtları, indeksleri
   - `docs/03-yetki-matrisi.md` → bu fazın izin satırları ve kaynak sahipliği kuralları
   - `docs/01-mimari.md` → ilgili çapraz konular ve §8'deki AT satırları
   - `docs/05-tasarim-sistemi.md` ve ilgili taslak (`docs/tasarim/taslaklar/`)
   - Önceki fazların `docs/savunma/` notları (mevcut desenleri tekrar kullanmak için)
3. `faz-$ARGUMENTS/<kısa-ad>` dalını aç.

## 2. Plan (onay noktası)
Plan modunda şu başlıklarla bir plan sun ve **onayımı bekle**:
- **Kapsam özeti:** doküman maddeleri ve bu fazda yapılmayacaklar
- **Veritabanı:** yeni/değişen modeller, elle eklenecek SQL kısıtları, migrasyon adı
- **API:** uç noktalar (yöntem, yol, izin anahtarı, istek/yanıt şeması, hata kodları)
- **Arka plan işleri:** kuyruklar ve işler
- **Arayüz:** ekranlar, rotalar, bileşenler, durumlar (yükleniyor/boş/hata/başarı)
- **Testler:** AT'ler (adıyla), yetki tablosu satırları, birim testleri, E2E senaryoları
- **Seed:** eklenecek sentetik veri
- **Riskler ve açık sorular:** dokümanda olmayan ya da belirsiz kurallar. Uydurma; sor.
- **Uygulama sırası:** küçük, ayrı commit'lenebilir adımlar

## 3. Uygulama
- Onaylanan sırayla ilerle. Her adımda: kod → test → `pnpm typecheck` ve ilgili testler → commit (Conventional Commits, Türkçe açıklama).
- Önce veri modeli ve migrasyon, sonra shared şemalar, sonra API ve testleri, sonra arayüz, en son E2E.
- Planı değiştirmen gerekirse dur, nedenini söyle, onay al.
- Yeni bir mimari karar çıkarsa `docs/kararlar/` altına ADR yaz.

## 4. Doğrulama raporu (onay noktası)
Hepsini çalıştır ve sonuçlarını özetle:
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, gerekirse `pnpm test:e2e`
- Temiz veritabanında `pnpm db:reset && pnpm db:seed`
- Faz $ARGUMENTS'in doğrulama listesindeki her madde için: nasıl doğruladın, sonuç ne (komut çıktısı, test adı ya da benim elle denemem gereken adımlar)
- §4 "bitti" tanımındaki her madde: ✓ / ✗ ve açıklama

Sonra güncelle:
- `docs/savunma/faz-$ARGUMENTS.md` (şablon: `docs/savunma/README.md`)
- Şema değiştiyse `docs/02-veri-modeli.md`; izin değiştiyse `docs/03-yetki-matrisi.md`; komutlar değiştiyse `CLAUDE.md`
- `CHANGELOG.md` taslak girdisi

**Dur.** Elle denemem gereken adımları numaralı liste olarak ver ve onayımı bekle. Fazı kapatma, PR'ı birleştirme, etiket atma; bunlar `/faz-kapat $ARGUMENTS` ile yapılır.
