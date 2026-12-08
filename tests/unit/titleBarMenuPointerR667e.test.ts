/**
 * R667e（c27）：标题栏菜单「指针-键盘合流」的源码钉。
 *   ① 悬停行＝焦点跟到该行（旧形只上色、Enter 跑首行＝跑错命令）。
 *   ② 开着单扫过邻根＝换单（旧形 hover 不换，必须再点一下）。
 *   ③ Tab/Shift+Tab＝收单回触发钮（旧形焦点在行间走、浮层照悬）。
 *   ④ 菜单项执行完焦点丢到 body ⇒ 还开单前主人 / 活动源码格 / 触发钮（⛔ 键盘悬空）。
 * 手法同 a11ySurface：read + stripComments 只咬可执行码。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('@tauri-apps/api/window', () => ({ getCurrentWindow: vi.fn() }));
vi.mock('../../src/lib/host/desktop', () => ({
  desktopInvoke: vi.fn(() => Promise.resolve(null)),
  isDesktopShell: vi.fn(() => false),
  bridgeStatus: vi.fn(() => Promise.resolve({ projectRoot: '' })),
}));

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');
const stripComments = (s: string): string => s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const tb = stripComments(read('src/app/TitleBar.tsx'));

describe('R667e ① 悬停行＝焦点跟到该行', () => {
  it('菜单项挂 onMouseEnter→currentTarget.focus()（Enter 才跑用户指着的那条）', () => {
    expect(tb, '悬停移焦缺席').toContain('onMouseEnter={(e) => { e.currentTarget.focus({ preventScroll: true }); }}');
  });
});

describe('R667e ② 开着单扫过邻根＝换单', () => {
  it('根钮 onMouseEnter 只在「已开着别的单」时切（无单悬停⛔ 凭空开）', () => {
    expect(tb).toContain('onMouseEnter={() => { if (open && open !== id) setOpen(id); }}');
  });
});

describe('R667e ③ Tab/Shift+Tab 收单回触发钮', () => {
  it('Tab 分支：preventDefault＋stopPropagation＋关单＋还焦', () => {
    const tab = tb.slice(tb.indexOf("if (e.key === 'Tab') {"), tb.indexOf("if (e.key === 'ArrowLeft'"));
    expect(tab, 'Tab 分支缺席').not.toBe('');
    expect(tab).toContain('e.preventDefault();');
    expect(tab).toContain('e.stopPropagation();');
    expect(tab).toContain('setOpen(null);');
    expect(tab).toContain('titleRefs.current[k]?.focus();');
  });
  it('两条出口（Esc/Tab）都还焦触发钮——恰两颗', () => {
    expect(tb.match(/titleRefs\.current\[k\]\?\.focus\(\);/g)?.length, 'Esc 与 Tab 各一颗').toBe(2);
  });
});

describe('R667e ④ 菜单项执行后还焦（⛔ 落 body）', () => {
  it('开单前记主人：非 body/根/标题栏自己（点击在 pointerdown 记、Alt 在 setOpen 前记）', () => {
    expect(tb).toContain('const returnFocusRef = useRef<HTMLElement | null>(null);');
    expect(tb).toContain("el !== document.body && el !== document.documentElement && !el.closest('.ide-titlebar')");
    expect(tb).toContain('onPointerDown={rememberReturnFocus}');
    expect(tb.match(/rememberReturnFocus\(\);/g)?.length, 'Alt 路径＋点击路径各一次').toBeGreaterThanOrEqual(2);
  });
  it('动作自接焦点⇒不动；仍 body⇒原主/活动格/触发钮三级兜底', () => {
    const at = tb.indexOf('const restoreFocusAfterMenuAction');
    const fn = tb.slice(at, tb.indexOf('useEffect(() => {', at));
    expect(fn, '还焦臂缺席').not.toBe('');
    expect(fn).toContain('if (now && now !== document.body && now !== document.documentElement) return;');
    expect(fn).toContain('if (back?.isConnected) { back.focus(); return; }');
    expect(fn).toContain('if (!focusActiveEditor() && trigger?.isConnected) trigger.focus();');
  });
  it('项点击：先取触发钮快照→关单→跑动作→还焦', () => {
    expect(tb).toContain('const trigger = titleRefs.current[id];');
    expect(tb).toContain('restoreFocusAfterMenuAction(trigger);');
  });
});
