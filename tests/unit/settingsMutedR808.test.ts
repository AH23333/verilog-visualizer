import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R808：设置页计数与键名不再靠 opacity 压灰', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('三处 0.6 透明改成 text-secondary', () => {
    expect(s()).not.toContain('opacity: 0.6');
    expect(s()).toContain("color: 'var(--text-secondary)', marginLeft: 6");
    expect(s()).toContain("color: 'var(--text-secondary)', fontSize: 11, whiteSpace: 'nowrap'");
    expect(s()).toContain("color: 'var(--text-secondary)', fontWeight: 400");
  });
});
