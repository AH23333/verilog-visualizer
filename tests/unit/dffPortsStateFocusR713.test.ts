import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R713：寄存器端口配置状态变化不夺焦', () => {
  it('端口极性下拉在端口关闭时改 aria-disabled 并短路', () => {
    expect(src).toContain('aria-disabled={!on[c.key] || undefined}');
    expect(src).toContain('tabIndex={on[c.key] ? undefined : -1}');
    expect(src).toContain('if (on[c.key]) setHigh(');
    expect(src).not.toContain('disabled={!on[c.key]}');
  });

  it('「使能也管住同步复位」勾选在前提不满足时改 aria-disabled 并短路', () => {
    expect(src).toContain('aria-disabled={!bothEnSrst || undefined}');
    expect(src).toContain('tabIndex={bothEnSrst ? undefined : -1}');
    expect(src).toContain('if (bothEnSrst) setEnableSrSt(e.target.checked);');
    expect(src).not.toContain('disabled={!bothEnSrst}');
  });
});
