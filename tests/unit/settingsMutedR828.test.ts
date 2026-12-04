import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R828：设置页搜索计数与空态不再叠透明度', () => {
  it('两处 11/12px 小字改用 text-secondary 实色，不用 opacity', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).not.toMatch(/settings-search-count" role="status" style=\{\{ opacity: 0\.7/);
    expect(s).not.toMatch(/settings-search-empty" role="status" style=\{\{ opacity: 0\.7/);
    expect(s).toContain("settings-search-count\" id=\"settings-search-count\" role=\"status\" style={{ color: 'var(--text-secondary)'");
    expect(s).toContain("settings-search-empty\" role=\"status\" style={{ color: 'var(--text-secondary)'");
  });
});
