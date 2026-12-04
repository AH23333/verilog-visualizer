import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R833：快捷键表补屏幕阅读器标题', () => {
  it('table 内有 sr-only caption', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/KeybindingsView.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('<caption className="vv-sr-only">{t(\'快捷键\')}</caption>');
  });
});
