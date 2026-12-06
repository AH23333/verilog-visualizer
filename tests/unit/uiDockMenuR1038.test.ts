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

describe('R1040：关欢迎页后 AI 自动填充，不留空编辑组', () => {
  it('空场补开＝AI 唯一组铺满；⛔ 再立空宿主组', () => {
    const block = between(shell, 'const addAuxPanel = (dock: DockviewApi): void => {', '\n};');
    expect(block).toContain('dock.addPanel({ ...base, initialWidth: AI_PANEL_WIDTH });');
    expect(block).not.toContain('addGroup()');
    expect(block).not.toContain('referenceGroup');
  });

  it('空编辑区时侧栏预算把 AI 当正文（aiW 记 0），⛔ 判 starved', () => {
    const block = between(shell, 'const sideFit = useMemo(() => {', '}, [editorEmpty, rowMeasure, sideWidth]);');
    expect(block).toContain('const aiObserved = editorEmpty ? 0 :');
    expect(block).toContain('return fitSideColumn(');
  });

  it('AI 唯一时清掉右坞 max 并铺满侧栏以外；⛔ 闪回 320', () => {
    const block = between(shell, 'if (editorEmpty) {', 'const userW = aiUserWRef.current || aiW;');
    expect(block).toContain('Number.MAX_SAFE_INTEGER');
    expect(block).toContain('const fullWidth = Math.max(AI_PANEL_MIN_WIDTH, rowMeasure.iw - rowMeasure.abW - sideFit.width);');
    expect(block).toContain('setSize({ width: fullWidth })');
  });

  it('新编辑面板落 AI 左侧，AI 回右坞（⛔ 找空宿主组的旧路）', () => {
    const block = between(shell, 'const editorPanelPosition = (): { position: AddPanelPositionOptions } | null => {', '\n  };');
    expect(block).toContain("referencePanel: AI_PANEL_ID, direction: 'left'");
    expect(block).not.toContain('emptyHost');
    expect(block).not.toContain('referenceGroup');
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
