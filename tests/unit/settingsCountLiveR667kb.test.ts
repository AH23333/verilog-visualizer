import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');

describe('R667kb：设置筛选读数即时播报', () => {
  it('搜索计数为 status，收窄不再静默', () => {
    expect(src()).toContain('data-testid="settings-search-count" id="settings-search-count" role="status"');
  });
});
