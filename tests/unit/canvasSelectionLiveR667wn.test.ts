import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wn：画布选中数读屏播报', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/components/SandboxCanvas.tsx'), 'utf8');
  const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');

  it('根内有无名 live region，按 selCount 出中英词条', () => {
    expect(src).toContain('data-sandbox-selection-status=""');
    expect(src).toContain('role="status" aria-live="polite"');
    expect(src).toContain("t('已选中 {count} 个对象', { count: selCount })");
    expect(en).toContain("'已选中 {count} 个对象': '{count} object(s) selected'");
  });
});
