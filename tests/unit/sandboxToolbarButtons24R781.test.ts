import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R781：沙盒工具条按钮 24px 点击地板', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxToolbar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('共享 sm 样式带 minHeight: 24', () => {
    const block = s().match(/const sm: CSSProperties = \{[\s\S]*?\n  \};/)?.[0] ?? '';
    expect(block).toContain('minHeight: 24');
  });

  it('调试条四颗钮各自带 minHeight: 24', () => {
    const src = s();
    expect((src.match(/padding: '4px (?:8|9|10)px', minHeight: 24/g) ?? []).length).toBeGreaterThanOrEqual(4);
  });
});
