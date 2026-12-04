/**
 * R531 闸（16 号档「浮层与键盘」批四刀——U7/U10/U12/U13）：
 *  U7 禅双 Esc 计票让路：zen 的 window capture 先于一切 Esc 消费者执行，defaultPrevented
 *   此刻恒假（「已被消费」判不到）——只能判先验在场：keyboardGuards 的 Esc 台账
 *   （escUnclaimed）＋MRU 循环在场（cycleIndex）双让路；⛔ 旧形照单全收＝面板/通知中心
 *   关掉的下一颗 Esc 还在给禅计数。
 *  U10 editor.find/replace 全局形：焦点在 Monaco 内时 standalone 键位命中即
 *   preventDefault＋stopPropagation（standaloneServices.js 实读）＝全局表收不到、零双
 *   触发；焦点在外＝focusActiveEditor 回焦再 runActionInFocus 开内建框（动作 id 实读
 *   findModel.js:49/57）。B80 旧负钉（「壳层 ⛔ 吞 Ctrl+F/H」）前提被实锤推翻，已改口。
 *  U12 搜索命中 listbox：旧形每命中一颗 <button>＝命中帽 200 时侧栏 200+ Tab 停靠点；
 *   新形 listbox/option＋roving tabindex（恒一个停靠点）＋↑↓/Enter/Space/F4 导航。
 *  U13 Esc 连坐：bell/settings/quickInput/ContextMenu 的 Esc 监听全带
 *   escBelongsTo 守卫（在场台账最后报到者＝最顶层）；palette 只报到
 *   （cmdk 自带收框 ⛔ 双监听）；会话内审批与回溯不抢 Esc/浮层栈。
 * 尺法：台账/步进/焦点臂判官行为级（真 import 真跑）＋名册行为（resolveKeybinding/
 *  runCommand）＋浮层文件接线钉＋会话内收件箱反钉（node 无 jsdom——stripComments 后 toContain／计数）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { claimEsc, releaseEsc, escBelongsTo, escUnclaimed } from '../../src/app/keyboardGuards';
import { stepHitCursor } from '../../src/app/SearchView';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel, focusActiveEditor,
} from '../../src/app/workbenchFocus';
import { getCommand, resolveKeybinding, runCommand, detectConflicts } from '../../src/app/commands/registry';
import { ensureCommandsRegistered } from '../../src/app/commands';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';
import { currentPlatform, type KeyEventLike } from '../../src/app/commands/keybindings';

ensureCommandsRegistered();
// 台账是模块级单例——用例尾清场（⛔ 留脏账给别家；release 不在账＝no-op，清场恒安全）。
afterEach(() => { for (const id of ['a', 'b', 'c', 'u7', 'ide-settings', 'ide-titlebar-menu']) releaseEsc(id); });

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const count = (src: string, re: RegExp): number => (src.match(re) ?? []).length;
const ev = (key: string, m: { ctrl?: boolean, meta?: boolean, alt?: boolean, shift?: boolean } = {}): KeyEventLike => ({
  key, ctrlKey: !!m.ctrl, metaKey: !!m.meta, altKey: !!m.alt, shiftKey: !!m.shift,
});

// ─────────────────────────── U13：Esc 在场台账（判官行为） ───────────────────────────

describe('R531·U13：Esc 台账判官（claimEsc/releaseEsc/escBelongsTo/escUnclaimed）', () => {
  it('① 空账：escUnclaimed()＝true、escBelongsTo 恒 false（账空≠归我——⛔ 拿它当旁路）', () => {
    expect(escUnclaimed()).toBe(true);
    expect(escBelongsTo('a')).toBe(false);
  });

  it('② 报到序＝堆叠序：最后报到者＝最顶层（escBelongsTo 只认它）', () => {
    claimEsc('a');
    expect(escBelongsTo('a')).toBe(true);
    claimEsc('b');   // b 后开＝b 在顶
    expect(escBelongsTo('b')).toBe(true);
    expect(escBelongsTo('a')).toBe(false);
  });

  it('③ 销账：release 顶层＝次顶层接位（堆叠序不塌）；release 不在账者＝no-op', () => {
    claimEsc('a'); claimEsc('b');
    releaseEsc('b');
    expect(escBelongsTo('a')).toBe(true);
    releaseEsc('zzz');   // 不在账——安全 no-op
    expect(escBelongsTo('a')).toBe(true);
  });

  it('④ 报到幂等：同 id 双报到不叠账（重挂序安全）', () => {
    claimEsc('a'); claimEsc('a');
    releaseEsc('a');
    expect(escUnclaimed(), 'a 只报了一次＝销一次即空（叠账会剩一颗幽灵）').toBe(true);
  });

  it('⑤ release 先于 claim 的重挂序：release-claim-release 恒安全（QuickInput 换请求族）', () => {
    releaseEsc('b');   // 上一请求的 cleanup 晚到/先到都不得炸
    claimEsc('b');
    releaseEsc('b');
    expect(escUnclaimed()).toBe(true);
  });

  it('⑥ R561 两级出口：下拉开在设置页之上＝顶（在场账翻面）；销账后设置页重新接位', () => {
    // 真机现读的那颗病：设置面开着・「文件」下拉浮在它上面・一颗 Esc 把两层一起关掉。
    // 这一格只管**在场账**那一维（zen 的 window capture 先于目标触发，只认它）；同一颗事件里
    // 底下那层⛔ 连坐＝靠 onMenuKeys 就地消费，那一半的证据在 r-f12 [7f]（真页真按键）。
    claimEsc('ide-settings');                      // SettingsWorkbench 挂载报到
    expect(escBelongsTo('ide-settings')).toBe(true);
    claimEsc('ide-titlebar-menu');                 // 下拉后开＝更上层
    expect(escBelongsTo('ide-titlebar-menu'), '下拉在场＝最顶').toBe(true);
    expect(escBelongsTo('ide-settings'), '下拉在场时设置页⛔ 认这颗 Esc（连坐那一路的形状）').toBe(false);
    releaseEsc('ide-titlebar-menu');               // 下拉关＝effect 清理销账
    expect(escBelongsTo('ide-settings'), '下一颗 Esc 才轮到设置页——出口没被卡住').toBe(true);
    releaseEsc('ide-settings');
    expect(escUnclaimed(), '两层都收完＝账清').toBe(true);
  });
});

// ─────────────────────────── U7：zen 双 Esc 计票让路 ───────────────────────────

describe('R531·U7：zen 双 Esc 计票让路（IdeShell 源码钉）', () => {
  const shellRaw = read('src/app/IdeShell.tsx');
  const zenBlock = shellRaw.slice(shellRaw.indexOf('lastZenEscRef'), shellRaw.indexOf('lastZenEscRef') + 900);

  it('① 守卫在场：escUnclaimed＋cycleIndex 双让路（消费者在场/MRU 循环开＝这颗 Esc 不进计票）', () => {
    expect(zenBlock, '双让路守卫（在台账与循环两本账上让路）').toContain('if (!escUnclaimed() || cycleIndex() >= 0) return;');
  });

  it('② 顺序钉：让路在 isDoubleEsc 之前（先判「这颗归不归禅」，再谈连击窗口）', () => {
    expect(zenBlock.indexOf('escUnclaimed()'), '让路在前').toBeGreaterThanOrEqual(0);
    expect(zenBlock.indexOf('escUnclaimed()'), '让路在连击判定之前').toBeLessThan(zenBlock.indexOf('isDoubleEsc('));
  });

  it('③ import 面：escUnclaimed 从判官册进（⛔ 自写台账第二真源）', () => {
    expect(stripComments(shellRaw), 'import 判官').toContain("import { monacoWidgetInput, escUnclaimed, imeComposing } from './keyboardGuards';");
  });
});

// ─────────────────────────── U10：editor.find/replace 全局形 ───────────────────────────

describe('R531·U10：focusActiveEditor 台账（回焦先决臂）', () => {
  afterEach(() => { unregisterSourceEditor('src:u10'); setActiveSourcePanel(''); });

  it('① 活动格有 focus 臂＝执行并回 true（SourcePanel 注册面的新臂）', () => {
    const calls: string[] = [];
    registerSourceEditor('src:u10', { path: () => 'a.v', selection: () => null, focus: () => { calls.push('focus'); } });
    setActiveSourcePanel('src:u10');
    expect(focusActiveEditor()).toBe(true);
    expect(calls).toEqual(['focus']);
  });

  it('② 无活动格／格无臂＝false（命令侧照实说「没有活动源码编辑器」的判据）', () => {
    setActiveSourcePanel('');
    expect(focusActiveEditor()).toBe(false);
    registerSourceEditor('src:u10', { path: () => 'a.v', selection: () => null });   // 无 focus 臂
    setActiveSourcePanel('src:u10');
    expect(focusActiveEditor()).toBe(false);
  });
});

describe('R531·U10：名册钉（editor.find/editor.replace——B80 旧负钉改口后的新契约）', () => {
  it('① 键位形：find＝Mod+F；replace＝Mod+H（mac＝Mod+Alt+F）', () => {
    const find = getCommand('editor.find');
    const replace = getCommand('editor.replace');
    expect(find).toBeTruthy();
    expect(replace).toBeTruthy();
    expect(find!.keybinding).toEqual({ base: 'Mod+F' });
    expect(replace!.keybinding).toEqual({ base: 'Mod+H', mac: 'Mod+Alt+F' });
    expect(find!.scope, '全局形（焦点在 Monaco 内时 standalone 键位自吃＝零双触发）').not.toBe('local');
  });

  it('② run 臂：ctx.findReplace（find/replace 两形）同形（IdeShell ctx 臂＝回焦＋内建动作）', () => {
    const src = stripComments(read('src/app/commands/definitions.ts'));
    expect(src).toContain("run: (ctx) => ctx.findReplace?.('find')");
    expect(src).toContain("run: (ctx) => ctx.findReplace?.('replace')");
  });

  it('③ IdeShell ctx 臂：回焦在前、内建动作在后；无活动格照实说（B38 同族纪律）', () => {
    const shell = stripComments(read('src/app/IdeShell.tsx'));
    expect(shell, 'ctx 臂在册').toContain('findReplace: (mode) => {');
    const block = shell.slice(shell.indexOf('findReplace: (mode) => {'), shell.indexOf('findReplace: (mode) => {') + 500);
    expect(block.indexOf('focusActiveEditor(fb)'), '先回焦（R666i・fb＝画布先占幕的活动文档兜底料）').toBeGreaterThanOrEqual(0);
    expect(block.indexOf('focusActiveEditor(fb)'), '回焦在 runAction 之前（⛔ 开进「上次焦点」的错格）')
      .toBeLessThan(block.indexOf('runActionInFocus('));
    expect(block, 'find 动作 id 实读（findModel.js:49）').toContain("mode === 'find' ? 'actions.find'");
    expect(block, 'replace 动作 id 实读（findModel.js:57）').toContain("'editor.action.startFindReplaceAction'");
  });

  it('④ 注册臂：SourcePanel 台账注册带 focus 臂（ed.focus()）', () => {
    const shell = stripComments(read('src/app/IdeShell.tsx'));
    expect(shell, '注册面新臂').toMatch(/focus: \(\) => \{ ed\?\.focus\(\); \},/);
  });
});

describe('R531·U10：resolveKeybinding 行为（全局键裁决——真注册表真跑）', () => {
  it('① Ctrl+F → editor.find；Ctrl+H → editor.replace（win 形）', () => {
    const p = currentPlatform();
    expect(resolveKeybinding(ev('f', { ctrl: true }), {} as never, p)?.id).toBe('editor.find');
    expect(resolveKeybinding(ev('h', { ctrl: true }), {} as never, p)?.id).toBe('editor.replace');
  });

  it('② 多修饰键不触发（与既有键位纪律同款——AltGr/Shift 加持＝别的键）', () => {
    expect(resolveKeybinding(ev('f', { ctrl: true, alt: true }), {} as never, currentPlatform())).toBeNull();
    expect(resolveKeybinding(ev('f', { ctrl: true, shift: true }), {} as never, currentPlatform())?.id).toBe('search.focus');
  });

  it('③ runCommand 派发：editor.find → ctx.findReplace（find 形——假 ctx 记名）', () => {
    const calls: Array<'find' | 'replace'> = [];
    runCommand('editor.find', { findReplace: (m: 'find' | 'replace') => { calls.push(m); } } as never);
    expect(calls).toEqual(['find']);
  });

  it('④ 冲突账干净：IDE_COMMANDS 含新两颗仍三平台零冲突（Mod+F/H 与 search.focus 的 Shift+F 分离）', () => {
    for (const p of ['win32', 'linux', 'darwin'] as const) {
      expect(detectConflicts(IDE_COMMANDS, p), `${p} 冲突账空`).toEqual([]);
    }
  });
});

// ─────────────────────────── U12：搜索命中 listbox ───────────────────────────

describe('R531·U12：stepHitCursor 纯算子（命中行键盘导航）', () => {
  it('① 未进列表首步：↓ 落首项、↑ 落尾项（cursor=-1＝还没进去）', () => {
    expect(stepHitCursor(-1, 5, 1)).toBe(0);
    expect(stepHitCursor(-1, 5, -1)).toBe(4);
  });

  it('② 环绕步进：到底回绕（VS Code 结果集同款）', () => {
    expect(stepHitCursor(4, 5, 1)).toBe(0);
    expect(stepHitCursor(0, 5, -1)).toBe(4);
    expect(stepHitCursor(2, 5, 1)).toBe(3);
  });

  it('③ 空集恒 -1（结果换代/全折叠后的夹界由 render 期做，这颗只管步进）', () => {
    expect(stepHitCursor(0, 0, 1)).toBe(-1);
    expect(stepHitCursor(-1, 0, -1)).toBe(-1);
  });

  it('④ 单项集环绕恒 0（↓ 与 ↑ 都回唯一那颗）', () => {
    expect(stepHitCursor(0, 1, 1)).toBe(0);
    expect(stepHitCursor(0, 1, -1)).toBe(0);
  });
});

describe('R531·U12：SearchView listbox 源码钉', () => {
  const sv = stripComments(read('src/app/SearchView.tsx'));

  it('① 命中清单＝listbox（aria-label＋activedescendant＋data 锚）', () => {
    expect(sv, 'listbox 本体').toContain('role="listbox"');
    expect(sv, '清单读数锚').toContain('data-workbench-search-list');
    expect(sv, '当前命中报屏（aria-activedescendant）').toContain('aria-activedescendant={hitCur >= 0 ? `ide-search-opt-${hitCur}` : undefined}');
    expect(sv, 'i18n 键').toContain("aria-label={t('搜索结果')}");
  });

  it('② 命中行＝option（roving tabindex——恒一个 Tab 停靠点；⛔ 旧形每命中一颗 button）', () => {
    expect(sv, 'option 本体').toContain('role="option"');
    expect(sv, '选中态报屏').toContain('aria-selected={optIndex === hitCur}');
    expect(sv, 'roving tabindex（cursor 或首项持有唯一停靠点）').toContain('tabIndex={optIndex === (hitCur >= 0 ? hitCur : 0) ? 0 : -1}');
  });

  it('③ 键盘导航：↑↓ 步进／Enter·Space 开命中（互让钮键）／F4＝下一命中带跳行', () => {
    expect(sv, '箭头步进').toMatch(/e\.key === 'ArrowDown' \|\| e\.key === 'ArrowUp'/);
    expect(sv, 'Enter/Space 让路钮与输入框（button 的 Enter 是原生 click）').toContain("closest?.('button,input')");
    expect(sv, 'F4/Shift+F4 同键分流').toContain('e.shiftKey ? -1 : 1');
    expect(sv, 'IME 组合态整颗短路（onListKey 首行）').toMatch(/onListKey[\s\S]{0,200}imeComposing\(e\.nativeEvent\)/);
  });

  it('④ 点击同路：option onClick 记 cursor＋开命中（点击后 ↑↓ 从点击处续走）', () => {
    expect(sv, '点击记 cursor＋开命中同一拍').toContain('onClick={() => { setHitCursor(optIndex); onOpenHit(g.file, h.line, h.col); }}');
  });

  it('⑤ 悬空选中夹界：cursor 指向已消失的命中＝回 -1（结果换代/折叠后 ⛔ 悬空）', () => {
    expect(sv).toContain('const hitCur = hitCursor >= 0 && hitCursor < visibleHits.length ? hitCursor : -1;');
  });
});

// ─────────────────────────── U13：浮层接线钉＋会话内审批/回溯反钉 ───────────────────────────

describe('R531·U13：Esc 接线钉（浮层消费者的报到/守卫＋会话内交互不抢 Esc）', () => {
  const sb = stripComments(read('src/app/StatusBar.tsx'));
  const sw = stripComments(read('src/app/SettingsWorkbench.tsx'));
  const qi = stripComments(read('src/app/quickInput/QuickInputLayer.tsx'));
  const menu = stripComments(read('src/components/ContextMenu.tsx'));
  const pal = stripComments(read('src/app/CommandPalette.tsx'));
  const cp = stripComments(read('src/app/CheckpointInbox.tsx'));
  const ap = stripComments(read('src/lib/host/approvalClient.ts'));
  const inbox = stripComments(read('src/app/AgentApprovalInbox.tsx'));
  const tb = stripComments(read('src/app/TitleBar.tsx'));

  it('① StatusBell（通知中心）：开面板报到＋Esc 守卫', () => {
    expect(sb).toContain("claimEsc('ide-status-bell')");
    expect(sb).toContain("releaseEsc('ide-status-bell')");
    expect(sb, 'Esc 守卫（更顶层后开＝让路）').toContain("e.key === 'Escape' && escBelongsTo('ide-status-bell')");
  });

  it('② SettingsWorkbench（设置页）：挂载报到＋Esc 守卫', () => {
    expect(sw).toContain("claimEsc('ide-settings')");
    expect(sw).toContain("releaseEsc('ide-settings')");
    // R667tf：设置页 Esc 补了 IME 组合态守卫（中文输入中 Esc 只取消候选，不关设置页）。
    expect(sw, 'Esc 守卫').toContain("e.key === 'Escape' && !imeComposing(e) && escBelongsTo('ide-settings')");
  });

  it('③ QuickInputLayer（三模浮层）：ActiveView 挂载报到×1＋三模 Esc 点守卫×3', () => {
    expect(count(qi, /claimEsc\('ide-quickinput'\)/g), '报到一颗（ActiveView——三模共用）').toBe(1);
    expect(count(qi, /escBelongsTo\('ide-quickinput'\)/g), '守卫三处（input/confirm/pick 三模各自的 Esc 点）').toBe(3);
  });

  it('④ ContextMenu（右键/壳菜单）：useId 报到（多菜单并存各报各的）＋Esc 守卫', () => {
    expect(menu).toMatch(/const escId = useId\(\);/);
    expect(menu).toContain('claimEsc(escId)');
    expect(menu).toContain('releaseEsc(escId)');
    expect(menu, 'Esc 守卫').toContain("e.key === 'Escape' && escBelongsTo(escId)");
  });

  it('⑤ CommandPalette（命令面板）：开期报到——⛔ 挂自己 Esc 监听（cmdk 自带收框＝双监听双关）', () => {
    expect(pal).toContain("claimEsc('ide-command-palette')");
    expect(pal).toContain("releaseEsc('ide-command-palette')");
    expect(count(pal, /Escape/g), 'palette 源码零自写 Esc（收框归 cmdk 内建）——反钉').toBe(0);
    expect(count(pal, /escBelongsTo/g), 'palette 无守卫（模态序保证恒最后报到；cmdk 不经台账）——反钉').toBe(0);
  });

  it('⑥ CheckpointInbox（会话内回溯）：region＋显式收起，⛔ 抢 Esc 或接浮层栈', () => {
    expect(cp, '会话内语义').toContain('role="region"');
    expect(cp, '收件箱锚').toContain('data-vv-cp-inbox=""');
    expect(cp, '不抢 Esc').not.toContain('claimEsc(');
    expect(cp, '不接 overlayStack').not.toContain('pushOverlay(');
  });

  it('⑦ AgentApprovalInbox（会话内审批）：非模态 group，不报到 Esc 也不接浮层栈', () => {
    expect(inbox, '会话内语义').toContain('role="group"');
    expect(inbox, '收件箱锚').toContain('data-vv-approval-inbox={surfaceId}');
    expect(inbox, 'React 卡面不抢 Esc').not.toContain('claimEsc(');
    expect(inbox, 'React 卡面不接 overlayStack').not.toContain('pushOverlay(');
    expect(ap, '审批宿主层不再有旧 DOM 键盘路径').not.toContain('claimEsc(');
    expect(ap, '审批宿主层不再有旧 DOM 浮层路径').not.toContain('pushOverlay(');
  });

  it('⑧ TitleBar 下拉（R561 补的第八颗）：开＝报到・关＝销账・自己那颗 Esc 带守卫', () => {
    expect(tb, '在册名＝台账那一个名字（⛔ 各写各的 id＝两本账）').toContain("const TB_MENU_ESC_ID = 'ide-titlebar-menu';");
    expect(tb, '下拉开＝报到').toContain('claimEsc(TB_MENU_ESC_ID)');
    expect(tb, '下拉关＝销账（effect 清理——第二颗 Esc 才轮得到底下那层）').toContain('releaseEsc(TB_MENU_ESC_ID)');
    expect(count(tb, /claimEsc\(TB_MENU_ESC_ID\)/g), '报到恰一颗（四族菜单共用 open 那一颗状态）').toBe(1);
    expect(count(tb, /escBelongsTo\(TB_MENU_ESC_ID\)/g), '守卫恰一颗（下拉内那颗 Esc 出口）').toBe(1);
    // 在场账只管「谁在场」，同一颗事件里底下那层⛔ 连坐要靠就地消费——r-f12 [7f] 首跑现读＝只报到
    // 不消费时，React 把销账 effect 赶在冒泡到 window 之前跑完，两层还是一起关。
    expect(tb, 'Escape 分支里真消费这一颗（preventDefault＋stopPropagation 同拍）')
      .toMatch(/e\.key === 'Escape'[\s\S]{0,360}e\.preventDefault\(\);[\s\S]{0,40}e\.stopPropagation\(\);/);
  });
});
