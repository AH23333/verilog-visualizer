import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R810：底部面板与外壳面板区不重名', () => {
  const read = (p: string): string => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

  it('外壳 section 用「底部面板」，内层 region 保留「面板」', () => {
    expect(read('src/app/IdeShell.tsx')).toContain('id="vv-bottom-panel" data-workbench-panel-area aria-label={t(\'底部面板\')}');
    expect(read('src/app/BottomPanel.tsx')).toContain("role=\"region\" aria-label={t('面板')}");
    expect(read('src/i18n/en.ts')).toContain("'底部面板': 'Bottom Panel'");
  });
});
