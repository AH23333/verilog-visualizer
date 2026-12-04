import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R734：内部电路弹窗面包屑与缩放钮回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxExpandModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('面包屑、顶层、四颗缩放钮都不再用 1px 竖内边距', () => {
    const s = src();
    expect(s).not.toContain("padding: '1px 6px'");
    expect(s).not.toContain("padding: '1px 5px'");
    expect(s).not.toContain("padding: '1px 7px'");
    expect((s.match(/minHeight: 24/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('自动整理布局勾选行本身也不低于 24px', () => {
    expect(src()).toContain("gap: 4, minHeight: 24, cursor: 'pointer'");
  });
});
