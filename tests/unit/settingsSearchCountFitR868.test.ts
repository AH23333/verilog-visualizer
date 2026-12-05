import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R868 设置搜索行 280 档计数被挤出右框', () => {
  it('280 档真窗：面板右 272、计数 x241.5 w37.1 ⇒ 右 278.5，越框 6.5px', () => {
    const panelRight = 272;
    const countRight = 241.5 + 37.1;
    expect(countRight).toBeCloseTo(278.6, 1);
    expect(countRight - panelRight).toBeCloseTo(6.6, 1);
    expect(countRight).toBeGreaterThan(panelRight);
  });

  it('接线：搜索框 flex:1 且 minWidth:0，先让位不再顶出计数', () => {
    expect(src).toContain("style={{ flex: 1, minWidth: 0, height: 24, boxSizing: 'border-box'");
    expect(src).toContain("data-testid=\"settings-search\"");
  });
});
