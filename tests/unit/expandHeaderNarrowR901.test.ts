import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/components/SandboxExpandModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R901：内部电路长名把关闭钮挤出面板', () => {
  it('抬头可收缩、标题任意断行，关闭钮锁 24×24 不参与挤压', () => {
    const s = source();
    expect(s).toContain("gap: 6, minWidth: 0,");
    expect(s).toContain("flex: '1 1 auto', minWidth: 0, overflowWrap: 'anywhere'");
    expect(s).toContain("flex: 'none', width: 24, height: 24, boxSizing: 'border-box'");
  });

  it('长实例名仍有处可读：expand-title 文案与面包屑按钮没被省掉', () => {
    const s = source();
    expect(s).toContain('data-testid="expand-title"');
    expect(s).toContain('crumbLabel(s)');
    expect(s).toContain("aria-label={t('返回第 {n} 层「{name}」'");
  });
});
