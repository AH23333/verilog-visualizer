/**
 * R441／#205 尺：工作台上下文上行通道（webview→宿主三面推送）——「现场是什么」交真相。
 * 修的谎：桌面工作台此前对宿主永远装死（sys.ctxSnapshot 的 activeEditor/lastTextUri/visibleTabs
 * 恒 null/[]）——agent 问「现在开着什么」，宿主答「什么都没有」＝过期假话（工作台明明在场）。
 * 修法＝上行通道：dockview 的事实随事件防抖推给宿主（⛔ 快照——发话那一刻 collect 现问），
 * 宿主折进 ctxSnapshot 三面；工作台缺席（boot 窗/重载窗/台架）＝旧诚实值照旧是真话。
 *
 * 三面形状＝扩展壳真相形（extension/src/toolsDomain.ts——两壳同键同语义的镜像尺）：
 *  · activeEditor:{path,languageId}|null——path＝根相对推入、宿主折绝对斜杠形（与 activeSandboxDoc.name 同形）；
 *  · lastTextUri:string|null——粘滞最近源码格（非 src 格抢焦点不清，workbenchFocus 同款粘性）；
 *  · visibleTabs:[{label,kind,active}]——kind 三值：'editor'（src: 格）／
 *    'custom:verilogViz.doc'（doc 格——镜像扩展壳 custom editor 的 viewType）／'other'（其余）。
 * label 剥 `● ` 脏前缀（syncDirtyTitle 契约——脏标记⛔ 混进给 agent 的页签名）。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { DockviewApi, IDockviewPanel } from 'dockview-react';
import { collectWorkbenchContext, createWorkbenchReporter, WORKBENCH_REPORT_DEBOUNCE_MS, type WorkbenchReporter } from '../../src/app/workbenchContextReport';
import { registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel, currentFocusDocument, revealInFocus, type SourceEditorEntry } from '../../src/app/workbenchFocus';
import type { WorkbenchCtxReport } from '../../src/lib/host/desktop';

/** 台架面板：collect 只吃 id/title/api.isActive 三颗（params 不进上下文）。 */
function fakeApi(specs: { id: string; title: string; active?: boolean }[]): DockviewApi {
  const panels: IDockviewPanel[] = specs.map((s) => ({
    id: s.id, title: s.title, params: {},
    api: { isActive: s.active ?? false },
  })) as unknown as IDockviewPanel[];
  return { panels, activePanel: panels.find((p) => p.api.isActive) ?? null } as unknown as DockviewApi;
}

/** 台账登记形（真跑 workbenchFocus——activeEditor/lastTextUri 两面的数据源）。 */
function entry(path: string, languageId?: string): SourceEditorEntry {
  return {
    path: () => path,
    selection: () => null,
    ...(languageId === undefined ? {} : { language: () => languageId }),
  };
}

describe('R441／#205：collectWorkbenchContext（三面现读——纯函数案）', () => {
  afterEach(() => {
    unregisterSourceEditor('src:top.v');
    unregisterSourceEditor('src:adder.v');
    unregisterSourceEditor('src:other.v');
    setActiveSourcePanel('');
  });

  it('kind 映射：src:→editor・doc→custom:verilogViz.doc（扩展壳同形）・其余→other', () => {
    const api = fakeApi([
      { id: 'src:top.v', title: 'top.v', active: true },
      { id: 'doc', title: 'c.djs' },
      { id: 'canvas', title: '电路画布' },
      { id: 'welcome', title: '欢迎' },
      { id: 'ai', title: 'AI' },
      { id: 'workbench:keybindings', title: '键盘快捷方式' },
    ]);
    const ctx = collectWorkbenchContext(api);
    expect(ctx.visibleTabs.map((t) => t.kind), '六格 kind 逐格（镜像扩展壳三值）').toEqual([
      'editor', 'custom:verilogViz.doc', 'other', 'other', 'other', 'other',
    ]);
  });

  it('label 剥脏前缀（● ）、active 逐格镜像、顺序＝api.panels', () => {
    const api = fakeApi([
      { id: 'src:top.v', title: '● top.v', active: true },
      { id: 'canvas', title: '电路画布' },
    ]);
    const ctx = collectWorkbenchContext(api);
    expect(ctx.visibleTabs, '页签面逐字（label/kind/active）').toEqual([
      { label: 'top.v', kind: 'editor', active: true },
      { label: '电路画布', kind: 'other', active: false },
    ]);
  });

  it('activeEditor：活动 src 格在台账 ⇒ {path, languageId}；台账未注册（建格瞬态）⇒ null 照实', () => {
    registerSourceEditor('src:top.v', entry('top.v', 'verilog'));
    setActiveSourcePanel('src:top.v');
    const api = fakeApi([{ id: 'src:top.v', title: 'top.v', active: true }]);
    expect(collectWorkbenchContext(api).activeEditor, '活动编辑器＝台账现读').toEqual({ path: 'top.v', languageId: 'verilog' });
    // 台账缺 language 臂 ⇒ 'plaintext'（VS Code 同款兜底——语言那面 ⛔ 编更花哨的）
    registerSourceEditor('src:adder.v', entry('adder.v'));
    setActiveSourcePanel('src:adder.v');
    const adder = fakeApi([{ id: 'src:adder.v', title: 'adder.v', active: true }]);
    expect(collectWorkbenchContext(adder).activeEditor).toEqual({ path: 'adder.v', languageId: 'plaintext' });
    // 活动 src 格但台账没注册（建格瞬态/另一窗）⇒ null（⛔ 编一颗）
    const bare = fakeApi([{ id: 'src:other.v', title: 'other.v', active: true }]);
    expect(collectWorkbenchContext(bare).activeEditor, '未注册＝照实缺席').toBeNull();
  });

  it('activeEditor：活动格非 src（画布/AI/文档）⇒ null；lastTextUri＝粘滞最近源码格（非 src 抢焦点不清）', () => {
    registerSourceEditor('src:top.v', entry('top.v'));
    setActiveSourcePanel('src:top.v');
    const api = fakeApi([
      { id: 'src:top.v', title: 'top.v' },
      { id: 'canvas', title: '电路画布', active: true },
    ]);
    const ctx = collectWorkbenchContext(api);
    expect(ctx.activeEditor, '活动格是画布 ⇒ activeEditor 面 null（VS Code activeTextEditor 同语义——⛔ 粘性）').toBeNull();
    expect(ctx.lastTextUri, '粘滞文本面照念最近源码格（workbenchFocus 同款粘性）').toBe('top.v');
  });

  it('lastTextUri：本会话没开过源码格 ⇒ null 照实', () => {
    const api = fakeApi([{ id: 'welcome', title: '欢迎', active: true }]);
    const ctx = collectWorkbenchContext(api);
    expect(ctx.activeEditor).toBeNull();
    expect(ctx.lastTextUri, '没开过＝null 也是真话').toBeNull();
  });
});

describe('工作台焦点台账：活动源码格重建', () => {
  afterEach(() => {
    unregisterSourceEditor('src:rebuild.v');
    unregisterSourceEditor('src:closed.v');
    setActiveSourcePanel('');
  });

  it('同一格 cleanup→异步 register 不被误判成关格：快开后的 :行号／@符号仍认当前文件', async () => {
    const id = 'src:rebuild.v';
    const reveal = vi.fn();
    const entry = (text: string): SourceEditorEntry => ({
      path: () => 'rebuild.v', selection: () => null, text: () => text, revealLine: reveal,
    });
    registerSourceEditor(id, entry('旧装配'));
    setActiveSourcePanel(id);
    expect(currentFocusDocument()?.text).toBe('旧装配');

    unregisterSourceEditor(id);
    expect(currentFocusDocument()).toBeNull();
    await Promise.resolve();
    await Promise.resolve();
    registerSourceEditor(id, entry('新装配'));

    expect(currentFocusDocument()?.text).toBe('新装配');
    expect(revealInFocus(42)).toBe(true);
    expect(reveal).toHaveBeenCalledWith(42, undefined);
  });

  it('真关格先撤在册实例；切到另一源码格后旧 id 再注册不会复活活动身份', async () => {
    const id = 'src:closed.v';
    registerSourceEditor(id, { path: () => 'closed.v', selection: () => null, text: () => 'closed' });
    setActiveSourcePanel(id);
    unregisterSourceEditor(id);
    await Promise.resolve();

    expect(currentFocusDocument()).toBeNull();
    expect(revealInFocus(42)).toBe(false);
    setActiveSourcePanel('src:other.v');
    registerSourceEditor(id, { path: () => 'closed.v', selection: () => null, text: () => 'reopened' });
    expect(currentFocusDocument()).toBeNull();
  });
});

describe('R441／#205：createWorkbenchReporter（150ms 尾沿防抖・stop＝取消挂起＋推清槽）', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('fire＝尾沿防抖：窗内连拍合流一推，窗前零推；推的＝当下现读', () => {
    const push = vi.fn<(ctx: WorkbenchCtxReport | null) => void>();
    const api = fakeApi([{ id: 'welcome', title: '欢迎', active: true }]);
    const r: WorkbenchReporter = createWorkbenchReporter(api, push);
    r.fire();
    r.fire();
    r.fire();
    expect(push, '窗前零推（防抖窗内合流）').not.toHaveBeenCalled();
    vi.advanceTimersByTime(WORKBENCH_REPORT_DEBOUNCE_MS);
    expect(push, '窗到一推（三连拍合流成一颗）').toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith(expect.objectContaining({
      visibleTabs: [{ label: '欢迎', kind: 'other', active: true }],
    }));
  });

  it('fire 后再 fire：上一窗已推 ⇒ 新窗再推（⛔ 挂起槽卡死——活动格切换连拍两窗）', () => {
    const push = vi.fn<(ctx: WorkbenchCtxReport | null) => void>();
    const api = fakeApi([{ id: 'welcome', title: '欢迎', active: true }]);
    const r = createWorkbenchReporter(api, push);
    r.fire();
    vi.advanceTimersByTime(WORKBENCH_REPORT_DEBOUNCE_MS);
    expect(push).toHaveBeenCalledTimes(1);
    r.fire();
    vi.advanceTimersByTime(WORKBENCH_REPORT_DEBOUNCE_MS);
    expect(push, '第二窗照推（推完的槽照得起下一拍）').toHaveBeenCalledTimes(2);
  });

  it('stop＝取消挂起＋推 null（工作台离场清槽——旧上下文留宿主＝下一发 ctxSnapshot 过期假话）', () => {
    const push = vi.fn<(ctx: WorkbenchCtxReport | null) => void>();
    const api = fakeApi([{ id: 'welcome', title: '欢迎', active: true }]);
    const r = createWorkbenchReporter(api, push);
    r.fire();
    r.stop();
    vi.advanceTimersByTime(WORKBENCH_REPORT_DEBOUNCE_MS);
    expect(push, '挂起的那拍被取消（⛔ 离场后又冒一颗旧读数）').toHaveBeenCalledTimes(1);
    expect(push, '离场＝清槽推送').toHaveBeenCalledWith(null);
  });

  it('stop 后再 fire＝新拍照推（卸载重挂/换根场景——StrictMode 双挂安全）', () => {
    const push = vi.fn<(ctx: WorkbenchCtxReport | null) => void>();
    const api = fakeApi([{ id: 'welcome', title: '欢迎', active: true }]);
    const r = createWorkbenchReporter(api, push);
    r.stop();
    r.fire();
    vi.advanceTimersByTime(WORKBENCH_REPORT_DEBOUNCE_MS);
    expect(push).toHaveBeenCalledTimes(2);
    expect(push, '末颗＝新拍照（⛔ 停在清槽上装死）').toHaveBeenLastCalledWith(expect.objectContaining({ activeEditor: null }));
  });
});
