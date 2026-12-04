import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/IOPanel.tsx'), 'utf8');

describe('R667tp：输入面板逐位开关不再嵌在 button 角色里', () => {
  it('单位行仍是具名 button 角色，Enter/空格切整条', () => {
    const s = src();
    expect(s).toContain("role={interactive ? (bitCells ? 'group' : 'button') : undefined}");
    expect(s).toContain("if (e.key === 'Enter' || e.key === ' ')");
    expect(s).toContain("if (e.target !== e.currentTarget || !interactive || bitCells) return");
  });

  it('多位行降为 group（无 tabIndex/整行点击），位格是各自 button + aria-pressed', () => {
    const s = src();
    expect(s).toContain("tabIndex={interactive && !bitCells ? 0 : undefined}");
    expect(s).toContain("onClick={() => { if (interactive && !bitCells) host.toggleInput(it.id); }}");
    expect(s).toContain('aria-pressed={b === \'1\'}');
    expect(s).toContain('data-io-bit={`${it.id}:${bitIndex}`}');
    expect(s, '外层是 role=button 又嵌真 button＝nested-interactive').not.toContain("role={interactive ? 'button' : undefined}");
  });
});
