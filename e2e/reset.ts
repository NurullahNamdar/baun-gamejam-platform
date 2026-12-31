import { execFileSync } from 'node:child_process';
import path from 'node:path';

export default function reset(): void {
  if (process.env.E2E_SKIP_RESET) return;
  execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../apps/api/dist/db/seed.js')], { stdio: 'inherit' });
}
