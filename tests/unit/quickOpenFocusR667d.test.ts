/**
 * R667d（c26·快速打开局部深挖）：焦点归位＋整屏翻页＋悬停反馈。
 *
 * 定罪（桌面活壳 CDP 实拍，探针 r667d-probe1..5）：
 *  ① Esc 掀走 ⇒ `document.activeElement` 落 BODY（连开单前的编辑器 textarea 都不还）——键盘从此打空；
 *  ② 快开选中开档 ⇒ 焦点停在资源树/标签（role=treeitem）或 body，⛔ 编辑器；用户接着敲字一字不进；
 *     点外关闭同①（Radix 关闭补焦在「原主已卸载」时落 body，正是这条缺口的现场）。
 *  ③ 鼠标悬停行零反馈（只有键盘选中态上色——cmdk 不把 hover 写进 aria-selected）；
 *  ④ PageDown/PageUp 零反应（cmdk 只认 ↑↓/Home/End，VS Code 快开可整屏翻）。
 *
 * 修形：
 *  ① IdeShell 开单前记焦点主人，Esc/点外（onDismiss）还给原主；原主卸载⇒活动编辑器；
 *  ② PaletteItem.focusEditorAfter（只挂「导航进编辑器」项：快开文件/行/符号/工程符号）
 *     选中后 setTimeout(0) 交还活动编辑器（排在 Radix 补焦之后）；命令项⛔ 抢焦；
 *  ③ 行 hover 吃同一颗 --ide-list-hover；disabled 状态行降色且⛔ 吃 hover；
 *  ④ PageUp/PageDown 走 pagedIndex（首尾夹紧⛔ 绕回），行数＝可视高÷首行实高。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pagedIndex } from '../../src/app/quickOpen';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('R667d（c26）：快开焦点/翻页/悬停', () => {
  it('① pagedIndex：整屏落点首尾夹紧（⛔ 绕回）', () => {
    expect(pagedIndex(0, 100, 15, 1), '首页下翻').toBe(15);
    expect(pagedIndex(90, 100, 15, 1), '尾页夹紧').toBe(99);
    expect(pagedIndex(5, 100, 15, -1), '上翻夹紧 0').toBe(0);
    expect(pagedIndex(-1, 100, 15, 1), '无选中＝从首行起算').toBe(15);
    expect(pagedIndex(50, 1, 15, 1), '单行清单').toBe(0);
    expect(pagedIndex(0, 0, 15, 1), '空清单 -1').toBe(-1);
    expect(pagedIndex(10, 20, 0, 1), '行高算崩（0）至少走 1').toBe(11);
  });

  it('② 壳侧：开单记原主＋onDismiss 还焦（卸载⇒活动编辑器）', () => {
    const s = read('src/app/IdeShell.tsx');
    // R667sw：开单前优先记「触发者」（工具条/菜单那颗按钮），没有触发者才退回 activeElement；
    // 从菜单开单时 activeElement 已是菜单项，直接记它会把焦点还给已卸载的菜单。
    expect(s, '开单前记 activeElement（触发者优先）').toContain('paletteReturnFocus.current = trigger ?? (a instanceof HTMLElement ? a : null);');
    expect(s, '掀走还原主').toContain('if (prev && prev.isConnected && prev !== document.body && prev !== document.documentElement) { prev.focus(); return; }');
    expect(s.replace(/\r\n/g, '\n'), '原主没了⇒编辑器').toContain('focusActiveEditor();\n    }, 0);');
    expect(s, 'onDismiss 接线').toContain('onDismiss={dismissPalette}');
    expect(s, '快开文件项挂交焦').toContain('focusEditorAfter: true,   // R667d（c26）');
  });

  it('③ 面板侧：focusEditorAfter 只落「导航进编辑器」项，命令项⛔ 抢焦', () => {
    const p = read('src/app/CommandPalette.tsx');
    expect(p, '字段在册').toContain('focusEditorAfter?: boolean;');
    expect(p, '行项挂点（行后紧跟 run）').toMatch(/focusEditorAfter: true,\r?\n\s+run: \(\) => \{/);
    expect((p.match(/focusEditorAfter: true,/g) || []).length, '挂点＝行 1＋文件行 1＋符号 2＋工程符号 1（壳侧文件另计）').toBe(5);
    expect(p, '选中后走有界补位窗').toContain('if (item.focusEditorAfter) repairFocusAfterNav();');
    expect(p, '补位只补「丢了」的态（body/documentElement/dockview tab）').toContain("|| a.getAttribute('role') === 'treeitem' || a.getAttribute('role') === 'tab'");
    expect(p, '⛔ 命令项全局抢焦（只按字段）').not.toContain('props.onClose(); focusActiveEditor()');
  });

  it('④ PageUp/PageDown 接上 cmdk 输入框（行数按实高算＋选中滚进视口）', () => {
    const p = read('src/app/CommandPalette.tsx');
    expect(p, '键名').toContain("if (e.key !== 'PageDown' && e.key !== 'PageUp') return;");
    expect(p, '落点走纯函数').toContain('pagedIndex(cur, selectableIds.length, rows, e.key === \'PageDown\' ? 1 : -1)');
    expect(p, '行数实高').toContain("const rows = Math.max(1, Math.floor((list?.clientHeight ?? 340) / Math.max(1, rowH)));");
    expect(p, '输入框接线').toContain('onKeyDown={onInputKeyDown}');
    expect(p, '选中滚进视口（受控换颗 cmdk 不滚）').toContain("el?.scrollIntoView({ block: 'nearest' });");
  });

  it('⑤ 悬停高亮＋状态行不可锤的视觉', () => {
    const css = read('src/app/ide.css');
    expect(css, 'hover 上色').toContain('.vv-palette [cmdk-item]:hover { background: var(--ide-list-hover); }');
    expect(css, 'disabled 降色').toContain(".vv-palette [cmdk-item][aria-disabled='true'] { color: var(--ide-chrome-muted); cursor: default; }");
    expect(css, 'disabled ⛔ 吃 hover').toContain(".vv-palette [cmdk-item][aria-disabled='true']:hover { background: transparent; }");
  });
});
