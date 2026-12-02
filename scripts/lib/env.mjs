import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Minimal .env parser — avoids any dependency. */
export function loadEnv(envPath = path.join(root, '.env')) {
  if (!existsSync(envPath)) return {};
  const out = {};
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i < 1) continue;
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

export function config() {
  const file = loadEnv();
  const env = { ...file, ...process.env };
  const key = env.CG_API_KEY && env.CG_API_KEY !== 'your_key_here' ? env.CG_API_KEY : '';
  return {
    apiKey: key,
    base: env.CG_API_BASE || 'https://pro-api.coingecko.com/api/v3',
    header: env.CG_API_HEADER || 'x-cg-pro-api-key',
  };
}

export function requireKey() {
  const c = config();
  if (!c.apiKey) {
    throw new Error(
      'CG_API_KEY is missing. Create a .env file in the project root containing CG_API_KEY=<your key>.'
    );
  }
  return c;
}

export { root };