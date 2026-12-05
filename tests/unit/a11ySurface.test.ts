/**
 * 批次③ a11y 面：菜单键盘裁决纯函数真跑 + 六颗改动文件的源码文本钉。
 *   ① menuNavIndex（TitleBar 导出）——↑↓ 环绕/Home/End/cur<0 特判/n<=0 拒动（行为尺，真跑）。
 *   ② 壳面 aria 钉（ideShell.test.ts 同族手法：read + stripComments + toContain——只咬可执行码，
 *      注释里写「aria-live」不算数）。焦点陷阱/归还、组合框 activedescendant、菜单链、
 *      tablist/tab/tabpanel、活动栏 aria-expanded、notice aria-live、SearchView aria-pressed。
 * 新建独立文件＝⛔ 动 ideShell.test.ts 共享夹具（spBody/opsCode 他刀在途，撞车面最小化）。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopInvoke: vi.fn(() => Promise.resolve(null)),
  isDesktopShell: vi.fn(() => false),
  bridgeStatus: vi.fn(() => Promise.resolve({ projectRoot: '' })),
}));

import { menuNavIndex } from '../../src/app/TitleBar';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `批次③ 文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

describe('menuNavIndex：菜单行键盘裁决（VS Code 行为——↑↓ 环绕、Home/End 首尾）', () => {
  it('①在场行：ArrowDown/Up 顺移环绕（末↓回 0、首↑到末）', () => {
    expect(menuNavIndex('ArrowDown', 0, 3)).toBe(1);
    expect(menuNavIndex('ArrowDown', 1, 3)).toBe(2);
    expect(menuNavIndex('ArrowDown', 2, 3)).toBe(0);
    expect(menuNavIndex('ArrowUp', 0, 3)).toBe(2);
    expect(menuNavIndex('ArrowUp', 1, 3)).toBe(0);
  });
  it('②cur<0（焦点不在行上）：ArrowDown→首行、ArrowUp→末行', () => {
    expect(menuNavIndex('ArrowDown', -1, 4)).toBe(0);
    expect(menuNavIndex('ArrowUp', -1, 4)).toBe(3);
  });
  it('③Home/End 直跳首尾', () => {
    expect(menuNavIndex('Home', 2, 5)).toBe(0);
    expect(menuNavIndex('End', 2, 5)).toBe(4);
  });
  it('④其余键 null＝不动；空菜单（n<=0）任何键都 null', () => {
    expect(menuNavIndex('a', 0, 3)).toBeNull();
    expect(menuNavIndex('Enter', 0, 3)).toBeNull();
    expect(menuNavIndex('ArrowDown', 0, 0)).toBeNull();
    expect(menuNavIndex('ArrowDown', 0, -1)).toBeNull();
  });
});

describe('批次③ a11y 源码钉：QuickInputLayer（归还+组合框+input 标注）', () => {
  const qi = stripComments(read('src/app/quickInput/QuickInputLayer.tsx'));
  it('焦点归还主人：首渲染记 activeElement、卸载才归还（⛔ effect 里记＝被弹框 autoFocus 污染）', () => {
    expect(qi).toContain('function useFocusReturn(id: number)');
    expect(qi).toContain('const prev = useRef<Element | null>(typeof document !== \'undefined\' ? document.activeElement : null);');
    expect(qi).toContain('if (el && document.contains(el) && typeof el.focus === \'function\') el.focus();');
    expect(qi, '三颗 View 都挂归还（按 req.id keyed——换请求＝重新记归还目标）').toContain('useFocusReturn(req.id)');
  });
  it('input 视图：label htmlFor + aria-invalid/aria-describedby + 错误 role=alert', () => {
    expect(qi).toContain('htmlFor="qi-input"');
    expect(qi).toContain('aria-invalid={error ? \'true\' : undefined}');
    expect(qi).toContain('aria-describedby={error ? \'qi-error\' : undefined}');
    expect(qi).toContain('role="alert"');
  });
  it('pick 视图：combobox→listbox 指认 + aria-activedescendant（焦点恒住输入框）+ option aria-selected', () => {
    expect(qi).toContain('role="combobox"');
    expect(qi).toContain('aria-expanded');
    expect(qi).toContain('aria-controls="qi-list"');
    expect(qi).toContain('aria-activedescendant');
    expect(qi).toContain('role="listbox"');
    expect(qi).toContain('role="option"');
    expect(qi).toContain('aria-selected={i === index}');
  });
});

describe('批次③ a11y 源码钉：TitleBar 菜单键盘链', () => {
  const tb = stripComments(read('src/app/TitleBar.tsx'));
  it('标题钮＝aria-haspopup=menu + aria-expanded；下拉＝role=menu + 项 role=menuitem/menuitemcheckbox + aria-checked + separator', () => {
    expect(tb).toContain('aria-haspopup="menu"');
    expect(tb).toContain('aria-expanded={open === id}');
    expect(tb).toContain('role="menu"');
    expect(tb).toContain("'menuitem' : 'menuitemcheckbox'");
    expect(tb).toContain('aria-checked={entry.checked}');
    expect(tb).toContain('role="separator"');
  });
  it('键盘链：开＝焦点进首行；Esc＝关且归还标题钮；←→＝开对面菜单；↑↓/Home/End＝menuNavIndex 移焦', () => {
    expect(tb).toContain(`dropRef.current?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus({ preventScroll: true })`);
    expect(tb).toContain('titleRefs.current[k]?.focus()');
    // R666c（c4）：两对对开形退役——五根（含 edit）后 ←→ 走 MENU_ORDER 环（左→右邻接循环＝VS Code 实况）。
    expect(tb, '←→＝MENU_ORDER 环').toContain("setOpen(MENU_ORDER[(i + (e.key === 'ArrowRight' ? 1 : MENU_ORDER.length - 1)) % MENU_ORDER.length])");
    expect(tb).toContain('menuNavIndex(e.key, rows.indexOf(document.activeElement as HTMLButtonElement), rows.length)');
  });
  it('图标钮可读名：command center + 窗控三颗 aria-label', () => {
    // R667rz：command center 的 aria-label 已升级为「窗口名，命令面板（Ctrl+Shift+P）」模板串
    //（标题栏可见名进可访问名，读屏先听后一句话），不再是光秃的命令面板标签。
    expect(tb).toContain('aria-label={`${windowTitle}，${t(\'命令面板（Ctrl+Shift+P）\')}`}');
    expect(tb).toContain('aria-label={t(\'最小化\')}');
    expect(tb).toContain('aria-label={t(\'最大化/还原\')}');
    expect(tb).toContain('aria-label={t(\'关闭\')}');
  });
});

describe('批次③ a11y 源码钉：IdeShell 活动栏 + BottomPanel + notice + SearchView', () => {
  const shell = stripComments(read('src/app/IdeShell.tsx'));
  it('活动栏：四路 toggle aria-expanded（展开态跟真状态），六颗 aria-label', () => {
    expect(shell).toContain("aria-label={t('资源管理器')} aria-expanded={sideVisible && sideView === 'explorer'}");
    expect(shell).toContain("aria-label={t('搜索')} aria-expanded={sideVisible && sideView === 'search'}");
    expect(shell).toContain("aria-label={t('AI 面板')} aria-expanded={auxOpen}");
    expect(shell).toContain("aria-label={t('面板')} aria-expanded={panelOpen}");
    expect(shell).toContain("data-ide-toggle-theme title={t('主题：{name}（点击切换）', { name: themeName })} aria-label={t('主题：{name}（点击切换）', { name: themeName })}");
    expect(shell, 'B8c 改判：齿轮＝「管理」菜单主入口（设置改由菜单项/Mod+,/文件菜单进——VS Code Manage 形）').toContain("data-workbench-open-gear");
    expect(shell, '齿轮钮 aria（haspopup＋expanded 跟真态）').toContain('aria-haspopup="menu" aria-expanded={!!gearMenu}');
  });

  const bp = stripComments(read('src/app/BottomPanel.tsx'));
  it('BottomPanel：tablist/tab/tabpanel 三件套 + aria-selected + ←→ 切 tab 移焦 + 刷新钮 aria-label', () => {
    expect(bp).toContain('role="tablist"');
    expect(bp).toContain('role="tab"');
    expect(bp).toContain("aria-selected={tab === 'problems'}");
    expect(bp).toContain("aria-selected={tab === 'output'}");
    expect(bp).toContain('aria-controls="vv-bp-problems-body"');
    expect(bp).toContain('aria-controls="vv-bp-output-body"');
    expect(bp).toContain('id="vv-bp-problems-body"');
    expect(bp).toContain('id="vv-bp-output-body"');
    expect(bp).toContain('role="tabpanel"');
    expect(bp).toContain('aria-labelledby="vv-bp-tab-problems"');
    expect(bp).toContain('aria-labelledby="vv-bp-tab-output"');
    expect(bp, '←→ 切 tab 并把焦点送进对面钮').toContain('tabRefs.current[next]?.focus()');
    expect(bp).toContain("title={t('刷新')} aria-label={t('刷新')}");
  });

  const nt = stripComments(read('src/app/notice.ts'));
  it('notice：栈容器持久 aria-live=polite（role 后挂不可靠的兜底）', () => {
    expect(nt).toContain(`root.setAttribute('aria-live', 'polite')`);
  });

  const sv = stripComments(read('src/app/SearchView.tsx'));
  it('SearchView：输入框 aria-label + 三开关 aria-label/aria-pressed', () => {
    expect(sv).toContain("aria-label={t('在文件中查找')}");
    expect(sv).toContain("aria-label={t('区分大小写')} aria-pressed={session.opts.caseSensitive}");
    expect(sv).toContain("aria-label={t('正则表达式')} aria-pressed={session.opts.regex}");
    expect(sv).toContain("aria-label={t('全词匹配')} aria-pressed={session.opts.wholeWord}");
  });
});

describe('批次③ a11y 源码钉：设置层与 AI 面板', () => {
  const sw = stripComments(read('src/app/SettingsWorkbench.tsx'));
  const shell = stripComments(read('src/app/IdeShell.tsx'));
  const ai = stripComments(read('src/app/AIPanel.tsx'));

  it('设置层有 dialog 语义与可聚焦根，打开后背景工作台退出 Tab 序', () => {
    expect(sw).toContain('role="dialog"');
    expect(sw).toContain("aria-label={t('设置')}");
    expect(sw).toContain('tabIndex={-1}');
    expect(shell).toContain("data-workbench-body data-side-location={sideRight ? 'right' : 'left'} inert={settingsOpen}");
    expect(shell).toContain("data-workbench-statusbar aria-label={t('状态栏')} inert={settingsOpen}");
  });

  it('设置层先把焦点收进来，搜索就绪后进入搜索框，关闭后归还原焦点', () => {
    expect(sw).toContain('root.focus()');
    expect(sw).toContain("root.querySelector<HTMLInputElement>('[data-testid=\"settings-search\"]')");
    expect(sw).toContain('if (search) search.select()');
    expect(sw).toContain('if (previous?.isConnected) previous.focus()');
    expect(sw).toContain('onCloseRef.current()');
  });

  it('AI 面板有区域名，composer 有稳定输入名', () => {
    expect(ai).toContain('role="region"');
    expect(ai).toContain("aria-label={t('AI 助手')}");
    expect(ai).toContain("aria-label={t('消息')}");
  });
});
