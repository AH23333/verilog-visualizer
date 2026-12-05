import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R737：设置与姿态面板控件回到 24px 点击地板', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('关闭✕/恢复默认/只看已修改/分类行都不低于 24px', () => {
    const s = src();
    expect(s).toContain("data-testid=\"settings-close\" style={{ flex: 'none', marginLeft: 'auto', width: 24, height: 24");
    expect(s).toContain("data-testid={`set-reset-${k}`}");
    expect(s).toContain("width: 24, height: 24, display: 'grid'");
    expect(s).toContain("minHeight: 24, border: 'none'");
    expect(s).toContain("minHeight: 24, fontSize: 11");
  });

  it('搜索框/数值框/枚举下拉都抬到 24px', () => {
    const s = src();
    expect(s).toContain('height: 24, boxSizing:');
    expect(s).toContain("height: 24, background: 'var(--vscode-dropdown-background");
    expect((s.match(/height: 24, fontSize: 'var\(--vscode-font-size/g) ?? []).length).toBe(2);
  });
});
