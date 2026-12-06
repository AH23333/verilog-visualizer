/**
 * 批次 A1：命令注册表纯逻辑单测（node 直跑，⛔ DOM/react——注册表是后续所有 UI 能力的底座，
 * 解析/冲突/过滤/裁决/投影五面都得钉死在纯函数层）。
 *
 * 钉的面：
 *   a 加速器解析（Mod 平台展开、F 键/符号键、大小写归一、坏串抛）；
 *   b 键事件判定（四修饰键全等——多按 Alt 不触发，与旧手写链同语义）；
 *   c 展示格式化（mac 符号形 ⌘/⇧、win Ctrl+ 形——palette 右栏与菜单尾注同一把尺）；
 *   d 注册纪律（重复 id 抛、同键同 whenKey 无优先级差＝冲突抛）；
 *   e 解析裁决（scope:'local' 不入全局、when 假不触发、priority 高者先）；
 *   f 菜单投影（order 升序、分节线独立项、首/尾悬空线摘除、勾态）；
 *   g 名册完整性（IDE_COMMANDS 三平台可解析、无冲突、A2 的 settings.open 在册、editor.save 标局部）。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getActiveNotices, dismissNotice } from '../../src/app/noticeService';
import {
  parseAccelerator, matchesKeyEvent, formatAccelerator, effectiveAccelerator, currentPlatform,
  type KeyEventLike,
} from '../../src/app/commands/keybindings';
import {
  registerCommands, resetCommandsForTest, getCommand, listVisible,
  resolveKeybinding, detectConflicts, menuProjections, runCommand,
  type CommandDef, type CommandContext,
} from '../../src/app/commands/registry';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';
import { toPaletteItems } from '../../src/app/commands';

/** 键事件构造器（四修饰键缺省全 false——只写要按的）。 */
const ev = (key: string, m: { ctrl?: boolean, meta?: boolean, alt?: boolean, shift?: boolean } = {}): KeyEventLike => ({
  key, ctrlKey: !!m.ctrl, metaKey: !!m.meta, altKey: !!m.alt, shiftKey: !!m.shift,
});

/** ctx 构造器（方法记名进 calls——run 派发断言用）。 */
const mkCtx = (over: Partial<CommandContext> = {}): CommandContext & { calls: string[] } => {
  const calls: string[] = [];
  const rec = (name: string) => () => { calls.push(name); };
  return {
    projectRoot: null, sideOpen: false, auxOpen: false, panelOpen: false, sideView: 'explorer' as const,
    zenMode: false,                                  // B11：view.zenMode 勾态读数
    breadcrumbsOn: () => true,                         // B28：view.toggleBreadcrumbs 勾态读数（R666y（c22）现读函数形）
    openProject: rec('openProject'), reopenProject: rec('reopenProject'), newDoc: rec('newDoc'),
    toggleSide: rec('toggleSide'), toggleAux: rec('toggleAux'), togglePanel: rec('togglePanel'),
    toggleTerminal: rec('toggleTerminal'),           // P5-7：workbench.toggleTerminal
    toggleSearchView: rec('toggleSearchView'), openSearchView: rec('openSearchView'),
    'workbench.showSourceView': rec('showSourceView'), 'workbench.showSandboxView': rec('showSandboxView'), 'workbench.showOutlineView': rec('showOutlineView'),
    toggleTheme: rec('toggleTheme'), pickColorTheme: rec('pickColorTheme'),   // B74：workbench.colorTheme
    openBlankCanvas: rec('openBlankCanvas'), closeActivePanel: rec('closeActivePanel'),
    reloadActiveSource: rec('reloadActiveSource'),   // R423：editor.reload
    saveActiveSource: rec('saveActiveSource'),       // R666m（c10）：editor.save 菜单直呼臂
    gotoLine: rec('gotoLine'),                       // B1：editor.gotoLine〔Ctrl+G〕
    gotoSymbol: rec('gotoSymbol'),                   // B18：editor.gotoSymbol〔Ctrl+Shift+O⧗local〕
    gotoSymbolInWorkspace: rec('gotoSymbolInWorkspace'),   // B25：workbench.gotoSymbolInWorkspace〔Mod+T〕
    changeLanguageMode: rec('changeLanguageMode'),   // B2b：editor.changeLanguageMode
    changeIndentKind: rec('changeIndentKind'),       // B21：editor.changeIndentKind
    changeTabSize: rec('changeTabSize'),             // R1023：窄档状态栏替代入口
    changeEol: rec('changeEol'),                     // R1023
    changeEncoding: rec('changeEncoding'),           // R1023
    splitEditor: () => { calls.push('splitEditor'); },   // B3：分栏
    focusGroup: () => { calls.push('focusGroup'); },     // B3：组聚焦
    moveActivePanel: () => { calls.push('moveActivePanel'); },   // B3：组间移动
    reopenClosedEditor: rec('reopenClosedEditor'),   // B4a：重开已关编辑器
    reopenClosedEditorPick: rec('reopenClosedEditorPick'),   // B27：打开最近关闭…
    nextEditor: rec('nextEditor'),                   // B26：组内下一编辑器
    previousEditor: rec('previousEditor'),           // B26：组内上一编辑器
    navigateBack: rec('navigateBack'),               // B4b：后退
    navigateForward: rec('navigateForward'),         // B4b：前进
    toggleWordWrap: rec('toggleWordWrap'),           // B7b：自动换行
    toggleMinimap: rec('toggleMinimap'),             // B7b：缩略图
    toggleIndentGuides: rec('toggleIndentGuides'),   // B13：缩进参考线
    toggleStickyScroll: rec('toggleStickyScroll'),   // B13：黏着滚动
    fontZoomIn: rec('fontZoomIn'),                   // B7b：字体放大
    fontZoomOut: rec('fontZoomOut'),                 // B7b：字体缩小
    focusNextPart: rec('focusNextPart'),             // B8a：F6 正向
    focusPreviousPart: rec('focusPreviousPart'),     // B8a：Shift+F6 反向
    toggleZen: rec('toggleZen'),                     // B11：view.zenMode
    toggleBreadcrumbs: rec('toggleBreadcrumbs'),     // B28：view.toggleBreadcrumbs
    closeOtherEditors: rec('closeOtherEditors'),         // B16：关闭其他
    closeEditorsToTheRight: rec('closeEditorsToTheRight'),   // B16：关闭右侧
    closeAllEditors: rec('closeAllEditors'),             // B16：全部关闭
    windowZoomIn: rec('windowZoomIn'),                   // B20：放大
    windowZoomOut: rec('windowZoomOut'),                 // B20：缩小
    windowZoomReset: rec('windowZoomReset'),             // B20：重置缩放
    reloadWindow: rec('reloadWindow'),                   // B24：workbench.reloadWindow
    saveAllEditors: rec('saveAllEditors'),               // B37：workbench.saveAll
    undoCrossFileRename: rec('undoCrossFileRename'),     // B65：workbench.undoCrossFileRename
    runEditorAction: rec('runEditorAction'),             // B38：Monaco 内建动作执行臂
    openRecent: rec('openRecent'),                       // B45：project.openRecent
    toggleRenderWhitespace: rec('toggleRenderWhitespace'), // B47：显示空白字符
    toggleColumnSelection: rec('toggleColumnSelection'),   // B71：列选择模式
    canvasCmd: () => undefined, openPalette: () => undefined, openSettings: rec('openSettings'),
    openKeybindings: rec('openKeybindings'),           // B9：workbench.openKeyboardShortcuts
    windowControl: () => undefined,
    ...over, calls,
  };
};

const def = (over: Partial<CommandDef> & Pick<CommandDef, 'id'>): CommandDef => ({
  title: () => over.id,
  category: () => '测试',
  run: () => undefined,
  ...over,
});

describe('a 加速器解析（keybindings.parseAccelerator）', () => {
  it('Mod 按平台展开：win/linux＝Ctrl、mac＝Cmd', () => {
    expect(parseAccelerator('Mod+B', 'win32')).toEqual({ ctrl: true, meta: false, alt: false, shift: false, key: 'b' });
    expect(parseAccelerator('Mod+B', 'linux')).toEqual({ ctrl: true, meta: false, alt: false, shift: false, key: 'b' });
    expect(parseAccelerator('Mod+B', 'darwin')).toEqual({ ctrl: false, meta: true, alt: false, shift: false, key: 'b' });
  });
  it('Ctrl 跨平台恒 Ctrl（mac 覆盖串走 effectiveAccelerator）', () => {
    expect(parseAccelerator('Ctrl+F5', 'darwin').ctrl).toBe(true);
    expect(effectiveAccelerator({ base: 'Ctrl+S', mac: 'Cmd+S' }, 'darwin')).toBe('Cmd+S');
    expect(effectiveAccelerator({ base: 'Ctrl+S', mac: 'Cmd+S' }, 'win32')).toBe('Ctrl+S');
  });
  it('功能键/符号键/大小写归一（F7→f7、b/B 同键）', () => {
    expect(parseAccelerator('F7', 'win32').key).toBe('f7');
    expect(parseAccelerator('Mod+,', 'win32').key).toBe(',');
    expect(parseAccelerator('Mod+Shift+P', 'win32')).toEqual({ ctrl: true, meta: false, alt: false, shift: true, key: 'p' });
  });
  it('坏串即抛（未知修饰键/缺键——⛔ 静默吞掉带病名册）', () => {
    expect(() => parseAccelerator('Hyper+B', 'win32')).toThrow(/未知修饰键/);
    expect(() => parseAccelerator('Ctrl+', 'win32')).toThrow(/缺键/);
  });
});

describe('b 键事件判定（matchesKeyEvent）', () => {
  it('四修饰键全等：Ctrl+B 命中；多按 Alt 不命中；mac Cmd 不命中 win 绑定', () => {
    const b = parseAccelerator('Mod+B', 'win32');
    expect(matchesKeyEvent(b, ev('b', { ctrl: true }))).toBe(true);
    expect(matchesKeyEvent(b, ev('B', { ctrl: true }))).toBe(true);   // 大小写归一（Shift 未按时 e.key 也可能是大写）
    expect(matchesKeyEvent(b, ev('b', { ctrl: true, alt: true }))).toBe(false);
    expect(matchesKeyEvent(b, ev('b', { meta: true }))).toBe(false);
  });
  it('Shift 参与区分（Mod+Shift+P ≠ Mod+P——palette 双模的键界）', () => {
    const sp = parseAccelerator('Mod+Shift+P', 'win32');
    const p = parseAccelerator('Mod+P', 'win32');
    expect(matchesKeyEvent(sp, ev('P', { ctrl: true, shift: true }))).toBe(true);
    expect(matchesKeyEvent(p, ev('p', { ctrl: true }))).toBe(true);
    expect(matchesKeyEvent(p, ev('P', { ctrl: true, shift: true }))).toBe(false);
  });
  it('F7 单键＝裸键（带任何修饰都不触发）', () => {
    const f7 = parseAccelerator('F7', 'win32');
    expect(matchesKeyEvent(f7, ev('F7'))).toBe(true);
    expect(matchesKeyEvent(f7, ev('F7', { ctrl: true }))).toBe(false);
  });
});

describe('c 展示格式化（formatAccelerator）', () => {
  it('win/linux 走 Ctrl+ 形；mac 走符号无加号', () => {
    expect(formatAccelerator({ base: 'Mod+B' }, 'win32')).toBe('Ctrl+B');
    expect(formatAccelerator({ base: 'Mod+Shift+P' }, 'win32')).toBe('Ctrl+Shift+P');
    expect(formatAccelerator({ base: 'Mod+,' }, 'win32')).toBe('Ctrl+,');
    expect(formatAccelerator({ base: 'Ctrl+F5' }, 'win32')).toBe('Ctrl+F5');
    expect(formatAccelerator({ base: 'F7' }, 'win32')).toBe('F7');
    expect(formatAccelerator({ base: 'Mod+B' }, 'darwin')).toBe('⌘B');
    expect(formatAccelerator({ base: 'Mod+Shift+P' }, 'darwin')).toBe('⇧⌘P');
  });
});

describe('d 注册纪律（registerCommands）', () => {
  beforeEach(() => resetCommandsForTest());
  it('重复 id＝抛（⛔ 静默覆盖——唯一真源的底线）', () => {
    registerCommands([def({ id: 'a.b' })]);
    expect(() => registerCommands([def({ id: 'a.b' })])).toThrow(/id 重复/);
  });
  it('同键同 whenKey 无优先级差＝冲突抛；给了 whenKey 区分场景则放行', () => {
    expect(() => registerCommands([
      def({ id: 'x.one', keybinding: { base: 'Mod+K' }, run: () => undefined }),
      def({ id: 'x.two', keybinding: { base: 'Mod+K' }, run: () => undefined }),
    ])).toThrow(/键位冲突/);
    expect(() => registerCommands([
      def({ id: 'x.one', keybinding: { base: 'Mod+K' }, whenKey: 'A', when: () => false, run: () => undefined }),
      def({ id: 'x.two', keybinding: { base: 'Mod+K' }, whenKey: 'B', run: () => undefined }),
    ])).not.toThrow();
  });
  it('同键不同 priority＝放行（裁决交给 resolveKeybinding）', () => {
    expect(() => registerCommands([
      def({ id: 'x.low', keybinding: { base: 'Mod+K' }, priority: 0, run: () => undefined }),
      def({ id: 'x.high', keybinding: { base: 'Mod+K' }, priority: 10, run: () => undefined }),
    ])).not.toThrow();
  });
});

describe('e 键位解析与裁决（resolveKeybinding）', () => {
  beforeEach(() => resetCommandsForTest());
  it('scope:\'local\' 不入全局（Ctrl+S 归 SourcePanel——⛔ 双触发）', () => {
    registerCommands([def({ id: 'editor.save', keybinding: { base: 'Mod+S' }, scope: 'local', run: () => undefined })]);
    expect(resolveKeybinding(ev('s', { ctrl: true }), mkCtx(), 'win32')).toBeNull();
  });
  it('when 假＝不触发（project.reopen 无工程时 Ctrl+… 让位）', () => {
    registerCommands([def({ id: 'x.conditional', keybinding: { base: 'Mod+K' }, when: (c) => !!c.projectRoot, run: () => undefined })]);
    expect(resolveKeybinding(ev('k', { ctrl: true }), mkCtx(), 'win32')).toBeNull();
    expect(resolveKeybinding(ev('k', { ctrl: true }), mkCtx({ projectRoot: 'D:/p' }), 'win32')?.id).toBe('x.conditional');
  });
  it('同键共存按 priority 降序裁决', () => {
    registerCommands([
      def({ id: 'x.low', keybinding: { base: 'Mod+K' }, priority: 0, run: () => undefined }),
      def({ id: 'x.high', keybinding: { base: 'Mod+K' }, priority: 10, run: () => undefined }),
    ]);
    expect(resolveKeybinding(ev('k', { ctrl: true }), mkCtx(), 'win32')?.id).toBe('x.high');
  });
  it('run 派发经 ctx（命中即执行对应动作）', () => {
    const c = mkCtx();
    registerCommands([def({ id: 'view.explorer', keybinding: { base: 'Mod+B' }, run: (ctx) => ctx.toggleSide() })]);
    const cmd = resolveKeybinding(ev('b', { ctrl: true }), c, 'win32');
    cmd?.run(c);
    expect(c.calls).toEqual(['toggleSide']);
  });
  it('listVisible：hidden 不列、when 假不列', () => {
    registerCommands([
      def({ id: 'x.shown' }),
      def({ id: 'x.hidden', hidden: true }),
      def({ id: 'x.conditional', when: (c) => !!c.projectRoot }),
    ]);
    const ids = listVisible(mkCtx()).map((d) => d.id);
    expect(ids).toEqual(['x.shown']);
    expect(listVisible(mkCtx({ projectRoot: 'D:/p' })).map((d) => d.id)).toEqual(['x.shown', 'x.conditional']);
  });
  it('runCommand：未知 id/when 假＝false；可用＝执行并 true', () => {
    const c = mkCtx();
    registerCommands([def({ id: 'x.act', run: (ctx) => ctx.openSettings() })]);
    expect(runCommand('x.missing', c)).toBe(false);
    expect(runCommand('x.act', c)).toBe(true);
    expect(c.calls).toEqual(['openSettings']);
  });
});

describe('f 菜单投影（menuProjections）', () => {
  beforeEach(() => resetCommandsForTest());
  it('order 升序＋separatorBefore＝独立分节线项（TitleBar .tb-sep 的形状）', () => {
    registerCommands([
      def({ id: 'm.c', menu: { group: 'file', order: 30 }, title: () => 'C' }),
      def({ id: 'm.a', menu: { group: 'file', order: 10 }, title: () => 'A' }),
      def({ id: 'm.b', menu: { group: 'file', order: 20, separatorBefore: true }, title: () => 'B' }),
    ]);
    const out = menuProjections('file', mkCtx());
    expect(out.map((e) => e.label)).toEqual(['A', '', 'B', 'C']);
    expect(out[1].separator).toBe(true);
  });
  it('首项分节线跳过＋when 滤空后的尾悬空线摘除', () => {
    registerCommands([
      def({ id: 'm.lead', menu: { group: 'view', order: 10, separatorBefore: true }, title: () => 'L' }),
      def({ id: 'm.mid', menu: { group: 'view', order: 20 }, title: () => 'M' }),
      def({ id: 'm.tail', menu: { group: 'view', order: 30, separatorBefore: true }, when: () => false, title: () => 'T' }),
    ]);
    const out = menuProjections('view', mkCtx());
    expect(out.map((e) => e.label)).toEqual(['L', 'M']);
  });
  it('勾态＝isChecked(ctx)（与活动栏/键位同一颗 bool）', () => {
    registerCommands([def({ id: 'm.t', menu: { group: 'view', order: 10 }, isChecked: (c) => c.sideOpen, title: () => 'T' })]);
    expect(menuProjections('view', mkCtx({ sideOpen: true }))[0].checked).toBe(true);
    expect(menuProjections('view', mkCtx({ sideOpen: false }))[0].checked).toBe(false);
  });
});

describe('g 名册完整性（IDE_COMMANDS——批次 A1+A2 落地的账）', () => {
  it('id 唯一', () => {
    const ids = IDE_COMMANDS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('三平台键位全可解析＋零冲突（⛔ 带病名册上岗）', () => {
    for (const p of ['win32', 'darwin', 'linux'] as const) {
      for (const d of IDE_COMMANDS) {
        const kb = d.keybinding;
        if (kb) expect(() => parseAccelerator(effectiveAccelerator(kb, p), p), d.id).not.toThrow();
      }
      expect(detectConflicts(IDE_COMMANDS, p), `冲突@${p}`).toEqual([]);
    }
  });
  it('boot 注册可用（重复注册保护走 index.ensureCommandsRegistered 的幂等旗）', () => {
    resetCommandsForTest();
    registerCommands(IDE_COMMANDS);
    expect(getCommand('view.panel')?.id).toBe('view.panel');
    expect(() => registerCommands(IDE_COMMANDS)).toThrow(/id 重复/);
  });
  it('A2：settings.open 在册（Mod+,・global・不 hidden・菜单落 file 组）', () => {
    resetCommandsForTest();
    registerCommands(IDE_COMMANDS);
    const s = getCommand('settings.open');
    expect(s?.keybinding?.base).toBe('Mod+,');
    expect(s?.scope).toBeUndefined();
    expect(s?.hidden).toBeUndefined();
    expect(s?.menu?.group).toBe('file');
    const c = mkCtx();
    resolveKeybinding(ev(',', { ctrl: true }), c, currentPlatform())?.run(c);
    expect(c.calls).toEqual(['openSettings']);
  });
  it('backlog §2 尾巴：bindings.audit 在册（电路类・⛔ 键位・run 走 canvasCmd 广播缝）', () => {
    resetCommandsForTest();
    registerCommands(IDE_COMMANDS);
    const a = getCommand('bindings.audit');
    expect(a, 'bindings.audit 在册').toBeTruthy();
    expect(a?.category()).toBe('电路');
    expect(a?.keybinding).toBeUndefined();
    const cmds: string[] = [];
    runCommand('bindings.audit', mkCtx({ canvasCmd: (cmd) => { cmds.push(cmd); } }));
    expect(cmds).toEqual(['auditBindings']);
  });
  it('W1/R401：canvas.compile 在册（全局键 Mod+F5・palette 可达・run 走 canvasCmd 广播缝）', () => {
    resetCommandsForTest();
    registerCommands(IDE_COMMANDS);
    const c = getCommand('canvas.compile');
    expect(c, 'canvas.compile 在册').toBeTruthy();
    expect(c?.category()).toBe('电路');
    expect(c?.keybinding?.base).toBe('Mod+F5');
    expect(c?.scope).toBeUndefined();          // 全局键——焦点不在画布格也打得到（W1 的正主）
    expect(c?.hidden).toBeUndefined();         // ⛔ 藏——palette 是 W1 的全局入口
    const cmds: string[] = [];
    runCommand('canvas.compile', mkCtx({ canvasCmd: (cmd) => { cmds.push(cmd); } }));
    expect(cmds).toEqual(['compile']);
    // palette 投影真出这颗（全局可达的最终脸；title/键位按平台格式化——zh 缺省档）
    const items = toPaletteItems(mkCtx(), 'win32');
    const byId = new Map(items.map((i) => [i.id, i]));
    expect(byId.get('canvas.compile')?.title).toBe('编译并展示');
    expect(byId.get('canvas.compile')?.keybinding).toBe('Ctrl+F5');
  });
  it('W1 顺带核：canvas.simStep F7 全局键＋canvas.simToggle 在册（run 同走 canvasCmd 缝）', () => {
    resetCommandsForTest();
    registerCommands(IDE_COMMANDS);
    expect(getCommand('canvas.simStep')?.keybinding?.base).toBe('F7');
    expect(getCommand('canvas.simStep')?.scope).toBeUndefined();
    expect(getCommand('canvas.simToggle')?.keybinding).toBeUndefined();   // 与扩展壳同款：不给默认键
    const cmds: string[] = [];
    runCommand('canvas.simStep', mkCtx({ canvasCmd: (cmd) => { cmds.push(cmd); } }));
    runCommand('canvas.simToggle', mkCtx({ canvasCmd: (cmd) => { cmds.push(cmd); } }));
    expect(cmds).toEqual(['simStep', 'simToggle']);
  });
  it('editor.save＝局部作用域登记（全局处理器⛔ 拦它——closeGuard 合成 Ctrl+S 依赖 SourcePanel 监听）', () => {
    resetCommandsForTest();
    registerCommands(IDE_COMMANDS);
    expect(getCommand('editor.save')?.scope).toBe('local');
    expect(resolveKeybinding(ev('s', { ctrl: true }), mkCtx(), 'win32')).toBeNull();
  });
  it('palette 投影：真标题/分组/键位格式化齐（zh 缺省档）', () => {
    resetCommandsForTest();
    registerCommands(IDE_COMMANDS);
    const items = toPaletteItems(mkCtx(), 'win32');
    const byId = new Map(items.map((i) => [i.id, i]));
    expect(byId.get('view.explorer')?.keybinding).toBe('Ctrl+B');
    expect(byId.get('settings.open')?.group).toBe('首选项');
    expect(byId.get('settings.open')?.title).toBe('设置');
    expect(byId.has('workbench.paletteCommands'), 'hidden 命令不列').toBe(false);
    expect(byId.has('project.reopen'), '无工程时 when 假不列').toBe(false);
    expect(byId.has('project.open')).toBe(true);
  });
});

// 审查修：命令抛异常 ⛔ 静默（keydown 路径 preventDefault 已先吃默认行为＝用户视角快捷键失灵）。
// runCommand 统一 catch＋error notice（带命令 id）；菜单 action／palette run 两投影收敛同一颗。
describe('h 命令异常兜底（runCommand try/catch＋notice 上报）', () => {
  afterEach(() => { for (const n of getActiveNotices()) dismissNotice(n.id); });
  it('run 抛异常 → 返回 false＋error notice 带命令 id＋⛔ 上抛', () => {
    resetCommandsForTest();
    registerCommands([def({ id: 'boom.cmd', run: () => { throw new Error('炸点证据'); } })]);
    expect(runCommand('boom.cmd', mkCtx())).toBe(false);
    const hits = getActiveNotices().filter((n) => n.severity === 'error' && n.text.includes('boom.cmd') && n.text.includes('炸点证据'));
    expect(hits.length, '异常必须落 error notice（⛔ 只进控制台）').toBe(1);
  });
  it('异常不影响后续命令（后一颗照常派发）', () => {
    resetCommandsForTest();
    const calls: string[] = [];
    registerCommands([
      def({ id: 'boom.first', run: () => { throw new Error('x'); } }),
      def({ id: 'ok.second', run: () => { calls.push('ok.second'); } }),
    ]);
    runCommand('boom.first', mkCtx());
    expect(runCommand('ok.second', mkCtx())).toBe(true);
    expect(calls).toEqual(['ok.second']);
  });
  it('菜单 action 与 palette run 两投影同走 runCommand（异常也落 notice）', () => {
    resetCommandsForTest();
    registerCommands([def({
      id: 'boom.menu', menu: { group: 'file' }, run: () => { throw new Error('菜单臂'); },
    })]);
    const ctx = mkCtx();
    menuProjections('file', ctx).find((p) => p.action)?.action?.();
    expect(getActiveNotices().some((n) => n.text.includes('boom.menu')), '菜单 action 必须收敛 runCommand').toBe(true);
    toPaletteItems(ctx, 'win32').find((i) => i.id === 'boom.menu')?.run();
    // 两次同文案同 severity＝N2 去重路径（重入重计时不新开）＝仍 1 颗在场即证两投影都进了
    // runCommand 的 catch（若直调 d.run 裸奔，异常会把本测试炸成 unhandled）。
    expect(getActiveNotices().filter((n) => n.text.includes('boom.menu')).length, 'palette run 必须收敛 runCommand').toBe(1);
  });
  it('未注册 id → false 且⛔ 误报 notice', () => {
    resetCommandsForTest();
    expect(runCommand('no.such', mkCtx())).toBe(false);
    expect(getActiveNotices().length).toBe(0);
  });
});
