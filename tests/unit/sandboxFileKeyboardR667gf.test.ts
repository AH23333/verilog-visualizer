import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gf：沙盒文件树行可键盘打开', () => {
  it('文件行具名、可 Tab、Enter/空格打开，子钮不冒泡', () => {
    const s = read('src/components/SandboxFileTree.tsx');
    expect(s).toContain('aria-label={t(\'打开文件「{name}」\', { name: f.name })}');
    expect(s).toContain("if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(f); }");
    expect(s).toContain('if (e.target !== e.currentTarget) return;');
    expect(read('src/i18n/en.ts')).toContain('\'打开文件「{name}」\'');
  });
});
