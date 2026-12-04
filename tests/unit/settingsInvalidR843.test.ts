import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R843：被拒的设置控件向读屏报 invalid 并挂上理由', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('三型控件都接受 invalid/describedBy 并落到 DOM', () => {
    const src = s();
    expect(src).toContain('function Control({ spec, v, busy, commit, label, invalid, describedBy }');
    expect(src.match(/aria-invalid=\{invalid \|\| undefined\}/g)?.length).toBe(3);
    expect(src.match(/aria-describedby=\{describedBy\}/g)?.length).toBe(3);
  });

  it('错误行有固定 id，调用点只在 rs 时接上', () => {
    const src = s();
    expect(src).toContain('id={`set-err-${k}`}');
    expect(src).toContain('invalid={!!rs} describedBy={rs ? `set-err-${k}` : undefined}');
  });
});
