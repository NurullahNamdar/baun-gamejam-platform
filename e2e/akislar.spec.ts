import { expect, test } from '@playwright/test';
import { decodeQr, loginAs, newSession, PDF, readCode, watch, zip } from './helpers';

const STUDENT = '202412340001', EMAIL = `${STUDENT}@ogr.balikesir.edu.tr`;

test('ziyaretçi oyunu sandbox içinde oynar ve e-postayla bir kez oy verir', async ({ page }) => {
  const problems = watch(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Kampta öğren');
  await page.getByRole('link', { name: /Ters Yüz/ }).first().click();
  await page.getByRole('button', { name: 'Oyna: Ters Yüz' }).click();
  const frame = page.locator('iframe');
  await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-pointer-lock');
  expect(new URL((await frame.getAttribute('src'))!).origin).not.toBe(new URL(page.url()).origin);
  const game = page.frameLocator('iframe');
  await expect(game.locator('canvas')).toBeVisible();
  // Oyun kodu oturum çerezine ve ana sayfaya erişemez.
  const isolated = await (await frame.elementHandle())!.contentFrame().then((f) => f!.evaluate(() => { const r: string[] = []; try { r.push(document.cookie); } catch { r.push('çerez kapalı'); } try { r.push(parent.document.title); } catch { r.push('ana sayfa kapalı'); } return r; }));
  expect(isolated).toEqual(['çerez kapalı', 'ana sayfa kapalı']);

  const voter = 'ziyaretci@ornek.test';
  await page.getByRole('link', { name: 'E-postayla oy ver' }).click();
  await page.getByLabel(/^E-posta/).fill(voter);
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  await page.getByLabel('6 haneli kod').fill(await readCode(page, voter));
  await page.getByLabel('Ad soyad').fill('Ziyaretçi Deneme');
  await page.getByRole('button', { name: 'Doğrula ve devam et' }).click();
  await page.getByRole('button', { name: 'Bu oyuna oy ver' }).click();
  await expect(page.getByText('Oyunu bu oyuna verdin.')).toBeVisible();
  await page.goto('/oyun/ikiz-2026');
  await expect(page.getByText('Bu etkinlikte oyunu kullandın.')).toBeVisible();
  expect(problems).toEqual([]);
});

test('öğrenci başvurur, günceller; ikinci başvuru açılmaz', async ({ page }) => {
  await page.goto('/etkinlik/baun-game-jam-2027/basvuru');
  await page.getByLabel('Öğrenci e-postan').fill(EMAIL);
  await page.getByRole('button', { name: 'Kod gönder' }).click();
  await page.getByLabel('6 haneli kod').fill(await readCode(page, EMAIL));
  await page.getByLabel('Ad soyad').fill('Deneme Öğrenci');
  await page.getByRole('button', { name: 'Doğrula ve devam et' }).click();
  await expect(page.getByLabel('Öğrenci numarası')).toHaveValue(STUDENT);
  await page.getByLabel('Telefon').fill('0555 000 00 00');
  await page.getByLabel('Bölüm').selectOption({ label: 'Bilgisayar Mühendisliği' });
  await page.getByLabel('Sınıf').selectOption('3');
  await page.getByLabel('Genel not ortalaması').fill('3,15');
  await page.getByLabel(/^Transkript/).setInputFiles({ name: 'zararli.pdf', mimeType: 'application/pdf', buffer: Buffer.from('MZ bu bir PDF değil') });
  await page.getByLabel(/Katılım motivasyonu/).fill('Bitmiş bir oyun çıkarmak istiyorum.');
  await page.getByRole('button', { name: 'Başvurumu gönder' }).click();
  await expect(page.getByText('Bu dosya türü kabul edilmiyor.')).toBeVisible();
  await page.getByLabel(/^Transkript/).setInputFiles({ name: 'transkript.pdf', mimeType: 'application/pdf', buffer: PDF });
  await page.getByRole('button', { name: 'Başvurumu gönder' }).click();
  await expect(page.getByText('Başvurun alındı.')).toBeVisible();
  await page.getByRole('button', { name: 'Düzenle' }).click();
  await page.getByLabel('Genel not ortalaması').fill('3,40');
  await page.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
  await expect(page.getByText('3,40')).toBeVisible();
  await page.goto('/etkinlik/baun-game-jam-2027/basvuru');
  await expect(page.getByText('Bu etkinliğe zaten başvurdun.')).toBeVisible();
});

test('organizatör adayı puanlar; puan listede görünür', async ({ page }) => {
  await loginAs(page, 'organizator');
  await page.goto('/panel/baun-game-jam-2027/basvurular');
  await page.getByPlaceholder('Ad veya öğrenci numarası ara').fill('Deneme Öğrenci');
  await page.getByRole('button', { name: 'Deneme Öğrenci' }).click();
  for (const name of ['Transkript', 'GitHub', 'Portfolyo', 'Motivasyon']) await page.getByRole('slider', { name: new RegExp(name) }).fill('8');
  await page.getByRole('button', { name: 'Puanı onayla' }).click();
  await expect(page.getByText('Puan onaylandı')).toBeVisible();
  await expect(page.getByRole('row', { name: /Deneme Öğrenci/ })).toContainText('80');
});

test('takımlar önce ön izlenir, onaylanınca katılımcı kendi takımını görür', async ({ page, browser }) => {
  await loginAs(page, 'organizator');
  await page.goto('/panel/kis-kampi-2027/takimlar');
  await page.getByRole('button', { name: 'Takımları üret' }).click();
  await expect(page.getByText(/Tohum \d+/)).toBeVisible();
  const member = await newSession(browser, 'katilimci');
  await member.page.goto('/panel/kis-kampi-2027/takimim');
  await expect(member.page.getByText('Takımın henüz belli değil')).toBeVisible();
  await page.getByRole('button', { name: 'Takımları onayla' }).click();
  await page.getByRole('button', { name: 'Onayla', exact: true }).click();
  await expect(page.getByText('Takımlar oluşturuldu', { exact: true })).toBeVisible();
  await member.page.reload();
  await expect(member.page.getByRole('heading', { level: 1 })).toContainText(/Takım \d/);
  await member.context.close();
});

test('eğitmen QR açar, katılımcı ekrandaki kodu okutur; ikinci okutma reddedilir', async ({ page, browser }) => {
  await loginAs(page, 'egitmen');
  await page.goto('/panel/kis-kampi-2027/egitimler');
  await page.getByRole('link', { name: /Prototip günü/ }).click();
  await page.getByRole('link', { name: 'QR yoklama' }).click();
  await page.getByRole('button', { name: '10 dakika aç' }).click();
  await expect(page.getByRole('img', { name: 'Yoklama QR kodu' })).toBeVisible();
  const url = await decodeQr(page);
  const student = await newSession(browser, 'katilimci');
  await student.page.goto(url);
  await expect(student.page.getByText('Yoklaman alındı')).toBeVisible();
  await student.page.goto(url);
  await expect(student.page.getByText(/yoklamanız zaten alındı/)).toBeVisible();
  await expect(page.getByText('1kişi yoklama verdi')).toBeVisible({ timeout: 40_000 });
  await student.context.close();
});

test('takım HTML5 oyun yükler ve jüriye kesinleştirir; jüri puanlar ve kilitlenir', async ({ page, browser }) => {
  await loginAs(page, 'katilimci');
  await page.goto('/panel/yilbasi-jami-2026/takimim');
  await page.getByLabel('Oyun paketi (ZIP)').setInputFiles({ name: 'esik.zip', mimeType: 'application/zip', buffer: zip({ 'index.html': '<!doctype html><title>Eşik</title><h1>Eşik oyunu</h1>', '../kacak.html': 'x' }) });
  await page.getByRole('button', { name: 'Yeni sürüm yükle' }).click();
  await expect(page.getByText('Dosya güvenlik kontrolünden geçemedi.')).toBeVisible();
  await page.getByLabel('Oyun paketi (ZIP)').setInputFiles({ name: 'esik.zip', mimeType: 'application/zip', buffer: zip({ 'index.html': '<!doctype html><title>Eşik</title><h1>Eşik oyunu</h1>' }) });
  await page.getByLabel('Sürüm notu').fill('Tarayıcı sürümü');
  await page.getByRole('button', { name: 'Yeni sürüm yükle' }).click();
  await expect(page.getByText('Sürüm 2 yüklendi, tarayıcıda oynanabilir')).toBeVisible();
  await page.getByRole('listitem').filter({ hasText: 'Tarayıcı sürümü' }).getByRole('button', { name: 'Jüriye kesinleştir' }).click();
  await page.getByRole('button', { name: 'Kesinleştir', exact: true }).click();
  await expect(page.getByText('Oyununuz jüriye kesinleşti')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yeni sürüm yükle' })).toHaveCount(0);

  const jury = await newSession(browser, 'juri');
  await jury.page.goto('/panel/yilbasi-jami-2026/juri');
  await jury.page.getByRole('button', { name: /^Eşik (Bekliyor|Taslak|Gönderildi)/ }).click();
  await jury.page.getByRole('button', { name: 'Oyna: Eşik' }).click();
  await expect(jury.page.frameLocator('iframe').getByRole('heading', { name: 'Eşik oyunu' })).toBeVisible();
  for (const name of ['Oynanış', 'Temaya', 'Görsel', 'Teknik']) await jury.page.getByRole('slider', { name: new RegExp(name) }).fill('9');
  await jury.page.getByLabel('Yazılı geri bildirim').fill('Fikir çok net.');
  await jury.page.getByRole('button', { name: 'Gönder', exact: true }).click();
  await jury.page.getByRole('dialog').getByRole('button', { name: 'Gönder' }).click();
  await jury.page.getByRole('button', { name: /^Eşik (Bekliyor|Taslak|Gönderildi)/ }).click();
  await expect(jury.page.getByText('Gönderildi, kilitli')).toBeVisible();
  await jury.context.close();
});

test('süre onayı hakedişi oluşturur; ödeme ve düzeltme kaydı görünür', async ({ page }) => {
  await loginAs(page, 'organizator');
  await page.goto('/panel/kis-kampi-2027/hakedisler');
  await page.getByRole('button', { name: 'Süreyi onayla' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Onayla' }).click();
  await expect(page.getByText('Süre onaylandı, tutar hesaplandı')).toBeVisible();
  await page.getByRole('button', { name: /^Ödeme/ }).click();
  await page.getByRole('button', { name: 'Düzeltme' }).first().click();
  await page.getByLabel(/Fark/).fill('-15');
  await page.getByLabel('Gerekçe').fill('Ara süresi düşüldü');
  await page.getByRole('button', { name: 'Düzeltmeyi ekle' }).click();
  await expect(page.getByText(/Ara süresi düşüldü/)).toBeVisible();
});

test('belge iner, doğrulanır; iptal edilince geçersiz görünür', async ({ page, browser }) => {
  await loginAs(page, 'katilimci');
  await page.goto('/panel/belgelerim');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'PDF indir' }).first().click()]);
  expect(download.suggestedFilename()).toMatch(/^BAUN-GJ-2025-\d{6}\.pdf$/);
  await page.getByRole('link', { name: 'Doğrulama sayfası' }).first().click();
  await expect(page.getByRole('heading', { name: 'Belge geçerli' })).toBeVisible();
  await expect(page.getByText('Mert K.')).toBeVisible();
  const organizer = await newSession(browser, 'organizator');
  await organizer.page.goto('/panel/baun-game-jam-2025/belgeler');
  await organizer.page.getByRole('row', { name: download.suggestedFilename().replace('.pdf', '') }).getByRole('button', { name: 'İptal et' }).click();
  await organizer.page.getByLabel('İptal gerekçesi').fill('Yanlış düzenlendi');
  await organizer.page.getByRole('button', { name: 'Belgeyi iptal et' }).click();
  await expect(organizer.page.getByText('Belge iptal edildi')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Belge iptal edilmiş' })).toBeVisible();
  await organizer.context.close();
});

test('tema taslağı yayındaki sayfayı değiştirmez, yayınlanınca yalnızca o etkinlik değişir', async ({ page }) => {
  await loginAs(page, 'organizator');
  const headline = async (slug: string) => { await page.goto(`/etkinlik/${slug}`); return page.getByRole('heading', { level: 1 }).innerText(); };
  const archived = await headline('baun-game-jam-2025');
  await page.goto('/panel/baun-game-jam-2027/tema');
  await page.getByLabel('Slogan').fill('Yeni slogan denemesi');
  await page.getByRole('button', { name: 'Taslağı kaydet' }).click();
  await expect(page.getByText('Taslak kaydedildi, yayındaki sayfa değişmedi')).toBeVisible();
  expect(await headline('baun-game-jam-2027')).not.toContain('Yeni slogan');
  await page.goto('/panel/baun-game-jam-2027/tema');
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yayınla' }).click();
  await expect(page.getByText('Yeni tema yayında')).toBeVisible();
  await expect(async () => expect(await headline('baun-game-jam-2027')).toContain('Yeni slogan')).toPass({ timeout: 25_000 });
  expect(await headline('baun-game-jam-2025')).toBe(archived);
});

test('yönetici yeni etkinliği eskisinin ayarlarından açar ve yayınlar', async ({ page }) => {
  await loginAs(page, 'yonetici');
  await page.goto('/panel/yonetim');
  await page.getByRole('button', { name: 'Yeni etkinlik' }).click();
  await page.getByLabel('Etkinlik adı').fill('BAÜN Bahar Jam’i 2028');
  await page.getByLabel('Yıl').fill('2028');
  await page.getByLabel('Ayarları kopyala').selectOption({ label: 'BAÜN Game Jam 2027' });
  await page.getByRole('button', { name: 'Taslak oluştur' }).click();
  await expect(page).toHaveURL(/bahar-jam-i-2028\/ayarlar/);
  await page.getByRole('button', { name: 'Yayınla', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Yayınla' }).click();
  await expect(page.getByText('Etkinlik yayında')).toBeVisible();
  await page.goto('/etkinlik/baun-bahar-jam-i-2028');
  await expect(page.getByText('BAÜN Bahar Jam’i 2028').first()).toBeVisible();
});

test('yetkisiz kişi adresi yazarak panele giremez', async ({ page }) => {
  await page.goto('/panel/kis-kampi-2027/hakedisler');
  await expect(page).toHaveURL(/\/giris\?sonra=/);
  await loginAs(page, 'egitmen');
  await page.goto('/panel/kis-kampi-2027/hakedisler');
  await expect(page.getByText('Bu işlem için yetkiniz yok.')).toBeVisible();
  const { status } = await page.evaluate(async () => { const r = await fetch('/api/v1/events/kis-kampi-2027/payouts'); return { status: r.status }; });
  expect(status).toBe(403);
  await page.goto('/panel/baun-game-jam-2099');
  await expect(page.getByText('Bu bölüm haritada yok')).toBeVisible();
});
