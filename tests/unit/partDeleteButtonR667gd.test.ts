import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667gd：部件删除键可键盘聚焦且报部件名', () => {
  it('part-delete 是真按钮，不再是 span', () => {
    const s = read('src/components/SandboxSidebar.tsx');
    expect(s).toContain('<button type="button" onClick={(e) => { e.stopPropagation(); handleDeleteGate(g); }} data-testid="part-delete"');
    expect(s).toContain('aria-label={deleteGateId === g.id ? t(\'确认删除部件「{name}」\', { name: g.name }) : t(\'删除部件「{name}」\', { name: g.name })}');
    expect(s, '旧 span 删除键还在').not.toContain('<span onClick={(e) => { e.stopPropagation(); handleDeleteGate(g); }} data-testid="part-delete"');
  });

  it('英文表有带名删除句', () => {
    expect(read('src/i18n/en.ts')).toContain('\'删除部件「{name}」\'');
  });
});
