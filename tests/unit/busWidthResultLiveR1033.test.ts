import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1033：位宽方案结果行是 live region', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/BusWidthDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('结果行带 role=status 与 polite', () => {
    expect(src).toContain('data-bus-result="" role="status" aria-live="polite" aria-atomic="true"');
  });

  it('结果行仍固定在页脚上方', () => {
    expect(src).toContain("flex: 'none', margin: '8px 18px 12px'");
  });

  it('端口与组数文案未被语义改动', () => {
    expect(src).toContain("<span>{t('（端口 {ports}）', { ports })}</span>");
  });
});
