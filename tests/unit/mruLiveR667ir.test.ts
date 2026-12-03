import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667ir：MRU 选中项可播报', () => {
  it('屏外 polite 状态区报当前目标', () => {
    const s = read('src/app/MruOverlay.tsx');
    expect(s).toContain('<div role="status" aria-live="polite"');
    expect(s).toContain('切换到：{title}');
    expect(read('src/i18n/en.ts')).toContain('\'切换到：{title}\'');
  });
});
