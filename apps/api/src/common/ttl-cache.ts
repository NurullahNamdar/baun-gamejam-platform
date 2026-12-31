/**
 * Kısa ömürlü süreç içi önbellek. Aynı anahtara eş zamanlı gelen istekler tek sorguyu paylaşır; hata önbelleğe alınmaz.
 * Yalnızca herkese açık, kişiye göre değişmeyen yanıtlar için kullanılır.
 */
export class TtlCache {
  private readonly entries = new Map<string, { value: Promise<unknown>; expires: number }>();
  constructor(private readonly ttlMs: number, private readonly maxEntries = 500) {}

  get<T>(key: string, load: () => Promise<T>): Promise<T> {
    if (this.ttlMs <= 0) return load();
    const hit = this.entries.get(key);
    if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;
    const value = load();
    value.catch(() => this.entries.delete(key));
    if (this.entries.size >= this.maxEntries) this.entries.clear();
    this.entries.set(key, { value, expires: Date.now() + this.ttlMs });
    return value;
  }
}
