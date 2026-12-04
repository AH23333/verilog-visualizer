import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667gb：层次结构「查看内部电路」可键盘进入', () => {
  it('入口是真按钮并带可读名，不再是 div onClick', () => {
    const s = src();
    expect(s).toContain('aria-label={t(\'查看内部电路…\')}');
    expect(s).toContain('<button type="button" onClick={() => setInnerCell(c)}');
    expect(s, '旧 div 入口还在').not.toContain('<div onClick={() => setInnerCell(c)}');
  });
});
