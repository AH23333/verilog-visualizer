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

describe('R667kv：全仓 lucide 图标装饰性收口', () => {
  it('所有从 lucide-react 引入的图标实例都带 aria-hidden', () => {
    const root = resolve(process.cwd(), 'src');
    const bad: string[] = [];
    for (const p of walk(root)) {
      const s = readFileSync(p, 'utf8');
      const imported = s.match(/import\s*\{([^}]+)\}\s*from\s*['"]lucide-react['"]/);
      if (!imported) continue;
      for (const raw of imported[1].split(',')) {
        const icon = raw.trim().split(/\s+as\s+/).pop();
        if (!icon) continue;
        const tags = s.match(new RegExp(`<${icon}\\b[\\s\\S]*?/>`, 'g')) ?? [];
        for (const tag of tags) {
          if (!tag.includes('aria-hidden')) bad.push(`${p}: ${icon}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
