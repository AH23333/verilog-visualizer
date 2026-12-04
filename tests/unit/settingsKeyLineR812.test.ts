import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R812：设置行英文键名不再被 opacity 压到 4.06:1', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('键名副题改 text-secondary，不叠透明度', () => {
    expect(s()).toContain("color: 'var(--text-secondary)', fontSize: '0.92em', marginTop: 2");
    expect(s()).not.toContain('opacity: 0.55, fontSize');
  });
});
