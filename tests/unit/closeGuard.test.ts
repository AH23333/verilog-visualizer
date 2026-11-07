// 审查 C2：whenQuickInputIdle 超时兜底（closeGuard.ts）。旧形只等订阅通知——队首永不结算时
// Promise 永挂 ⇒ dialogQueue 卡死 ⇒ 脏格关闭守卫静默全灭。node 环境（quickInput 服务层纯逻辑无 DOM）。
import { describe, it, expect, vi, afterEach } from 'vitest';
import { whenQuickInputIdle, savePanelViaCtrlS, QUICK_INPUT_WEDGE_CAP_MS, nextTrapIndex } from '../../src/app/closeGuard';
import { showInput, getActiveRequest, finishRequest } from '../../src/app/quickInput/quickInputService';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const readSrc = (rel: string) => readFileSync(join(__dirname, '..', '..', rel), 'utf8');

/** savePanelViaCtrlS 的 window/KeyboardEvent 依赖在 node 环境打 stub（生产＝webview 恒有）。 */
function stubWindow(): void {
  vi.stubGlobal('window', { dispatchEvent: () => true, setTimeout: (fn: () => void, ms?: number) => setTimeout(fn, ms) });
  vi.stubGlobal('KeyboardEvent', class { constructor(public type: string, public init?: unknown) {} });
}
/** 假格（脏真源＝标题 ● 前缀——与生产同一颗判据）。 */
function fakePanel(title = '● a.v'): { id: string; api: { title: string }; focus: () => void } {
  return { id: 'p1', api: { title }, focus: () => {} };
}

describe('whenQuickInputIdle（审查 C2：超时兜底）', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('队空＝立即 true（⛔ 空转）', async () => {
    await expect(whenQuickInputIdle()).resolves.toBe(true);
  });

  it('队首结算＝true（订阅通知路径照旧）', async () => {
    void showInput({ prompt: 'x' });
    const p = whenQuickInputIdle();
    finishRequest(getActiveRequest()!, undefined);
    await expect(p).resolves.toBe(true);
  });

  it('队首永不结算＝30s 超时放行为 false（旧形＝永挂）', async () => {
    vi.useFakeTimers();
    void showInput({ prompt: 'stuck' });
    let settled: boolean | 'pending' = 'pending';
    void whenQuickInputIdle().then((v) => { settled = v; });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(settled, '没到点不抢跑').toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(settled, '30s 到点要放行（false＝超时）').toBe(false);
    const req = getActiveRequest();   // 清场：结算掉卡着的请求，⛔ 污染别的测试档
    if (req) finishRequest(req, undefined);
  });
});

describe('关闭守卫三选一：Tab 焦点陷阱＋关掉焦点归还（a11y）', () => {
  it('nextTrapIndex：三个按钮前后循环；焦点在框外时前进落首项/后退落末项；空集不拦', () => {
    expect(nextTrapIndex(0, 3, false)).toBe(1);
    expect(nextTrapIndex(1, 3, false)).toBe(2);
    expect(nextTrapIndex(2, 3, false)).toBe(0);        // 末项 Tab → 首项（⛔ 逃出遮罩）
    expect(nextTrapIndex(0, 3, true)).toBe(2);         // 首项 Shift+Tab → 末项
    expect(nextTrapIndex(2, 3, true)).toBe(1);
    expect(nextTrapIndex(-1, 3, false)).toBe(0);       // 焦点不在 dialog 内＝从地址栏切回
    expect(nextTrapIndex(-1, 3, true)).toBe(2);
    expect(nextTrapIndex(0, 0, false)).toBe(-1);       // 无焦点件＝调用方不 preventDefault
  });
  it('源码钉：Tab 监听挂在 overlay＋关掉还焦点给触发者（打破＝键盘焦点逃进遮罩后/关完落 body）', () => {
    const cg = readSrc('src/app/closeGuard.ts');
    expect(cg).toContain("overlay.addEventListener('keydown', onTab);");
    expect(cg).toContain("overlay.removeEventListener('keydown', onTab);");
    expect(cg).toContain('nextTrapIndex(focusables.indexOf(document.activeElement as HTMLElement), focusables.length, e.shiftKey)');
    expect(cg).toContain('const prevFocus = document.activeElement as HTMLElement | null;');
    expect(cg).toContain('document.contains(prevFocus)');
  });
});

describe('savePanelViaCtrlS 楔死天窗（④：人等框 ⛔ 永远等——帽到判楔死交失败）', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    const req = getActiveRequest();   // 清场（⛔ 污染别的测试档）
    if (req) finishRequest(req, undefined);
  });

  it('quickInput 楔死（队首永不结算）＝帽到交 false（旧形＝循环永不退、关闭整链永挂）', async () => {
    vi.useFakeTimers();
    stubWindow();
    void showInput({ prompt: 'stuck' });
    const panel = fakePanel();
    let settled: boolean | 'pending' = 'pending';
    void savePanelViaCtrlS(panel as never).then((v) => { settled = v; });
    await vi.advanceTimersByTimeAsync(QUICK_INPUT_WEDGE_CAP_MS + 4_900);
    expect(settled, '帽前不抢跑（保存真在等框）').toBe('pending');
    await vi.advanceTimersByTimeAsync(200);
    expect(settled, '帽到判楔死＝交失败（中止关闭＝保数据的安全方向）').toBe(false);
  });

  it('框结算＋落盘（标题 ● 摘了）＝ true（正常链路不被帽误伤）', async () => {
    vi.useFakeTimers();
    stubWindow();
    void showInput({ prompt: 'conflict' });
    const panel = fakePanel();
    let settled: boolean | 'pending' = 'pending';
    void savePanelViaCtrlS(panel as never).then((v) => { settled = v; });
    await vi.advanceTimersByTimeAsync(1_000);
    // 用户答完冲突框＋保存落盘（● 摘）——链照原义收口
    finishRequest(getActiveRequest()!, undefined);
    panel.api.title = 'a.v';
    await vi.advanceTimersByTimeAsync(200);
    expect(settled).toBe(true);
  });

  it('无框干等落盘不成＝5s 常理收口 false（⛔ 被帽误改成两分钟）', async () => {
    vi.useFakeTimers();
    stubWindow();
    const panel = fakePanel();
    let settled: boolean | 'pending' = 'pending';
    void savePanelViaCtrlS(panel as never).then((v) => { settled = v; });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(settled, '5s 未到不抢跑').toBe('pending');
    await vi.advanceTimersByTimeAsync(200);
    expect(settled).toBe(false);
  });

  it('楔死句＋帽在案（源码钉：措辞诚实、帽接线、en 键在册）', () => {
    const cg = readSrc('src/app/closeGuard.ts');
    expect(cg).toContain('QUICK_INPUT_WEDGE_CAP_MS = 120_000');
    expect(cg).toContain('if (Date.now() >= wedgeDeadline) {');
    expect(cg).toContain('一颗对话框两分钟没回应（疑似卡住）');
    const en = readSrc('src/i18n/en.ts');
    expect(en).toContain("'一颗对话框两分钟没回应（疑似卡住）——保存与关闭已取消，那份工作还在编辑器里；先处理那颗框，不行就重开窗口。'");
  });
});
