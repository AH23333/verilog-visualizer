import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R797：全局按钮 24px 地板兜底', () => {
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

  it('普通按钮统一 min-height 24', () => {
    expect(css()).toMatch(/button:not\(\[data-io-bit\]\) \{\s*min-height: 24px;\s*\}/);
  });

  it('IOPanel 位格不被全局规则撑大', () => {
    const s = css();
    const rule = s.slice(s.indexOf('button:not([data-io-bit])'), s.indexOf('button:not([data-io-bit])') + 80);
    expect(rule).toContain('min-height: 24px');
    expect(s).toContain('[data-io-bit]::after');
  });
});
