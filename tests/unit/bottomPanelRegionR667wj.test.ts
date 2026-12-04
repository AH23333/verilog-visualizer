import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wj：底面板补 region 地标', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

  it('根带 region 与「面板」名，tablist/tabpanel 不变', () => {
    expect(src).toContain('data-workbench-panel-root role="region" aria-label={t(\'面板\')}');
    expect(src).toContain('role="tablist" aria-label={t(\'面板\')}');
    expect(src).toContain('data-workbench-output-filter-input');
  });
});
