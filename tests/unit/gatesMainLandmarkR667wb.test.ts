import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wb：门级台架补 main 地标与 h1', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/gates/GateHarness.tsx'), 'utf8');

  it('根是 main，首子级是读屏标题，活动栏仍在', () => {
    expect(src).toContain("<main aria-label={t('门级测试台')} style={{ display: 'flex', width: '100%', height: '100%' }}>");
    expect(src).toContain("<h1 className=\"vv-sr-only\">{t('门级测试台')}</h1>");
    expect(src).toContain('data-gate-activitybar');
    expect(src.lastIndexOf('</main>')).toBeGreaterThan(src.lastIndexOf('</div>'));
  });
});
