import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1026：寄存器端口关闭的极性与被前提挡住的勾选不再占 Tab 停点', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('端口关闭的极性下拉 tabIndex=-1，仍保留 aria-disabled', () => {
    expect(src).toContain('aria-disabled={!on[c.key] || undefined}');
    expect(src).toContain('tabIndex={on[c.key] ? undefined : -1}');
  });

  it('enable_srst 在前提不满足时同样退出 Tab 序', () => {
    expect(src).toContain('aria-disabled={!bothEnSrst || undefined}');
    expect(src).toContain('tabIndex={bothEnSrst ? undefined : -1}');
  });

  it('仍用短路 onChange 防程序化触发，不改成原生 disabled 导致夺焦', () => {
    expect(src).toContain('if (on[c.key]) setHigh(');
    expect(src).toContain('if (bothEnSrst) setEnableSrSt(e.target.checked);');
    expect(src).not.toContain('disabled={!on[c.key]}');
    expect(src).not.toContain('disabled={!bothEnSrst}');
  });
});
