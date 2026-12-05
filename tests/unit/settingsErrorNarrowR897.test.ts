import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R897：设置读不成时 320 档右列只剩 86px', () => {
  it('窄宽壳收成一列、壳 TOC 退场，cfg 缺席时不再留 200px 空栅格', () => {
    const c = css();
    expect(c).toMatch(/@media \(max-width: 460px\) \{[\s\S]*?\.ide-settings-shell \{ grid-template-columns: minmax\(0, 1fr\); \}[\s\S]*?\.ide-settings-shell \.ide-settings-toc \{ display: none; \}/);
  });

  it('关闭钮不被标题压扁，锁 24×24 并靠右', () => {
    const s = src();
    expect(s).toContain("data-testid=\"settings-close\" style={{ flex: 'none', marginLeft: 'auto', width: 24, height: 24");
  });

  it('读不成错误串与保存脚注都能在窄框内断行', () => {
    const s = src();
    expect(s).toContain("aria-live={err ? 'assertive' : 'polite'} style={{ padding: 10, minWidth: 0, overflowWrap: 'anywhere' }}");
    expect(s).toContain("style={{ ...sec, minWidth: 0, overflowWrap: 'anywhere', opacity: 0.8 }}");
  });
});
