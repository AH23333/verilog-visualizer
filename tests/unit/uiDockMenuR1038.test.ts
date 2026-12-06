/**
 * R1038：欢迎页关掉后 AI 成唯一面板被拉满整行，measureRow 的 aiW≈窗口宽 ⇒ fitSideColumn
 * 把侧栏判 starved（全屏也报「窗口太窄」）；同时标题栏下拉首帧 left/top=0 在左上角闪一下。
 * B＝源码钉（⛔ DOM：dockview 分账与 portal 首帧归真窗台架）。
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(process.cwd());
const tsx = readFileSync(join(root, 'src/app/TitleBar.tsx'), 'utf8').replace(/\r\n/g, '\n');
const shell = readFileSync(join(root, 'src/app/IdeShell.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(join(root, 'src/app/ide.css'), 'utf8').replace(/\r\n/g, '\n');

function between(src: string, start: string, end: string): string {
  const a = src.indexOf(start);
  const b = src.indexOf(end, a + start.length);
  expect(a, `missing start: ${start}`).toBeGreaterThanOrEqual(0);
  expect(b, `missing end: ${end}`).toBeGreaterThan(a);
  return src.slice(a, b);
}

describe('R1038：AI 空场/唯一面板不得把编辑区吃满', () => {
  it('空场补开先立/复用空编辑组，AI 仍是 referenceGroup 右侧 320 坞', () => {
    const block = between(shell, 'const addAuxPanel = (dock: DockviewApi): void => {', '\n};');
    expect(block).toContain('const host = dock.groups[0] ?? dock.addGroup();');
    expect(block).toContain('referenceGroup: host');
    expect(block).toContain('initialWidth: AI_PANEL_WIDTH');
    expect(block).not.toContain('dock.addPanel(base);');
  });

  it('AI 成唯一面板时补回空编辑组并收回用户坞宽（关欢迎页这一路也接住）', () => {
    const block = between(shell, '// R1038：关掉最后一个编辑面板', '}, [api, auxTick]);');
    expect(block).toContain('api.panels.length !== 1');
    expect(block).toContain('api.groups.length !== 1');
    expect(block).toContain("api.addGroup({ direction: 'left', referencePanel: ai.id })");
    expect(block).toContain('setSize({ width: aiUserWRef.current || AI_PANEL_WIDTH })');
  });

  it('新编辑面板落回空编辑组，不再在 AI 左侧裂第三组', () => {
    const block = between(shell, 'const editorPanelPosition = (): { position: AddPanelPositionOptions } | null => {', '\n  };');
    expect(block).toContain('g.panels.length === 0');
    expect(block).toContain('referenceGroup: emptyHost');
  });
});

describe('R1038：标题栏二级菜单先定位后露面', () => {
  it('下拉缺省 visibility:hidden，定位写完才置 visible', () => {
    const block = between(css, '.tb-dropdown {', '}');
    expect(block).toContain('visibility: hidden;');
    const place = between(tsx, 'const place = (): void => {', '\n    };');
    const topAt = place.indexOf('el.style.top');
    const visAt = place.indexOf("el.style.visibility = 'visible'");
    expect(topAt).toBeGreaterThan(-1);
    expect(visAt).toBeGreaterThan(topAt);
  });
});
