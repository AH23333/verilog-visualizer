import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (p.endsWith('.tsx')) out.push(p);
  }
  return out;
}

describe('R667ju：全仓 codicon 装饰性收口', () => {
  it('每个含 codicon 的 span 开标签都带 aria-hidden', () => {
    const root = resolve(process.cwd(), 'src');
    const bad: string[] = [];
    for (const p of walk(root)) {
      const s = readFileSync(p, 'utf8');
      s.split('\n').forEach((line, i) => {
        if (line.includes('<span') && line.includes('codicon') && !line.includes('aria-hidden')) {
          bad.push(`${p}:${i + 1}`);
        }
      });
    }
    expect(bad).toEqual([]);
  });
});
