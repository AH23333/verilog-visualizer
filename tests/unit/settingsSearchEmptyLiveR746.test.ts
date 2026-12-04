import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R746：设置搜索空态进入 live region', () => {
  it('搜不到时「没有匹配」被播报，而不是静默留白', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/data-testid="settings-search-empty" role="status"/);
  });
});
