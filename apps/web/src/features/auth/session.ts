/** Yalnızca site içi yollar kabul edilir; dış adrese yönlendirme (open redirect) yapılamaz. */
export const safeNext = (value: string | undefined | null, fallback = '/panel') => (value && /^\/(?![/\\])/.test(value) ? value : fallback);
/** Oturum değişince sunucu bileşenleri ve önbellek baştan yüklenir. */
export const enter = (next: string) => { window.location.assign(next); };
