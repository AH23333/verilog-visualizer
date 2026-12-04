import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R724：子电路折叠箭头回到 24px 点击地板', () => {
  const read = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('箭头按钮 24×24，不再 12×16', () => {
    const s = read();
    expect(s).toContain("width: 24, height: 24,");
    expect(s).not.toContain("width: 12, height: 16,");
  });

  it('行内边距让位，行高不被撑回旧值', () => {
    expect(read()).toContain("display: 'flex', alignItems: 'center', gap: 4, padding: '0 6px'");
  });
});
