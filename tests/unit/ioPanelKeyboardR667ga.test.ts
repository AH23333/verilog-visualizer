import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/IOPanel.tsx'), 'utf8');

describe('R667ga：输入面板逐位开关键盘可达', () => {
  it('行是具名 button 角色，Enter/空格切整条；位格是真 button 且报按下态', () => {
    const s = src();
    expect(s).toContain("role={interactive ? 'button' : undefined}");
    expect(s).toContain("if (e.key === 'Enter' || e.key === ' ')");
    expect(s).toContain('aria-pressed={b === \'1\'}');
    expect(s).toContain('data-io-bit={`${it.id}:${bitIndex}`}');
    expect(s, '外层仍是 button＝位格 button 嵌 button').not.toContain('<button\n      key={it.id}');
  });
});
