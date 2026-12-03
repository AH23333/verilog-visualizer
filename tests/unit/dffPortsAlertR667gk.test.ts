import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8');

describe('R667gk：寄存器配置非法输入会被屏读立即报出', () => {
  it('错误行在有错时升级为 alert 实时区', () => {
    const s = src();
    expect(s).toContain("role={err ? 'alert' : undefined}");
    expect(s).toContain("aria-live={err ? 'assertive' : undefined}");
  });
});
