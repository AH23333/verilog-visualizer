import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxExpandModal.tsx'), 'utf8');

describe('R667hr：内部电路布局中可播报', () => {
  it('加载层是 polite 状态区，转圈装饰对屏读隐藏', () => {
    const s = src();
    expect(s).toContain('<div role="status" aria-live="polite"');
    expect(s).toContain('<span aria-hidden="true" style={{ width: 14');
  });
});
