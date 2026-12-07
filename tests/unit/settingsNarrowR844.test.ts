import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R844：设置面窄宽不再把控件裁到壳外', () => {
  const src = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
  const css = (): string => readFileSync(resolve(process.cwd(), 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

  it('窗口/编辑器/当前值三排都允许换行，长键名可断', () => {
    const s = src();
    expect(s.match(/flexWrap: 'wrap'/g)?.length).toBeGreaterThanOrEqual(7);
    expect(s.match(/overflowWrap: 'anywhere'/g)?.length).toBe(21);
    expect(s).toContain("flex: '1 1 160px'");
    expect(s).toContain("marginLeft: 'auto'");
  });

  it('窄宽把分类栏折成顶部横条，内容独占剩余高（R946：纵排，内容自己滚）', () => {
    const s = src();
    const c = css();
    expect(s).toContain('className="ide-settings-body"');
    expect(s).toContain('className="ide-settings-content"');
    expect(s).not.toContain("width: '100%', minHeight: 24");
    expect(c).toContain('@media (max-width: 460px)');
    expect(c).toMatch(/\.ide-settings-pane \.ide-settings-body \{ flex-direction: column; flex-wrap: nowrap; \}/);
    expect(c).toMatch(/\[data-workbench-settings-cats\] \{[^}]*flex: none;[^}]*width: auto;/s);
    expect(c).toMatch(/\[data-workbench-settings-cats\] > button \{ width: auto; flex: 0 0 auto;/);
    expect(c).toMatch(/\.ide-settings-content \{ flex: 1 1 auto; min-height: 0; \}/);
  });
});
