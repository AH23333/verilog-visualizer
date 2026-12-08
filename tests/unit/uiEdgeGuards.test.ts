/**
 * R516 闸（zcode-found 16 号档 U 面 P2·键盘/输入边缘六刀）：
 *  U1 IME 组合态短路：Chromium 组合态 Enter/Esc 照常派发 keydown 且 isComposing=true——
 *   六锚（QuickInput×3／SearchView×3／BottomPanel／ContextMenu／SandboxToolbar）只判
 *   e.key 会把「确认候选/取消候选」当「提交/取消整个框」（受控 value 此刻还是拼音串）。
 *   判官唯一：keyboardGuards.imeComposing（isComposing＋keyCode 229 双判——VS Code 同款）。
 *  U3 Monaco 小部件让路：粘贴接管 capture 住整个编辑器 host，find/rename 框内 Ctrl+V 会被
 *   executeEdits 落进代码正文——monacoWidgetInput 判官（INPUT 或非 inputarea 的 TEXTAREA）
 *   在 preventDefault 前让路，原生命令归 widget。
 *  U6 Ctrl+S 修饰键对齐：Alt/Shift 在枪上＝别的键（AltGr 报 ctrl+alt）——注册表只认纯
 *   Ctrl/Cmd+S，修饰键在＝让枪。
 *  U2 statusKnown 死锁双臂：轮询 effect 非桌面早退支也拨 statusKnown（⛔ 浏览器/扩展宿主
 *   永挂「加载中」脸）＋4 秒 kill 计时器到点补 reload（无壳臂拨 statusKnown——实现头注承诺
 *   的「4 秒后回静态树」此前只兑了一半）。
 *  U4 窄窗收拢沿判定／U5 落位参数主人：两钉随刀改口在 ideShell.test.ts（I5a 批——旧形
 *   已失咬，改口即改尺）。
 * 尺法：判官行为级（真 import 真跑）＋六文件接线钉（node 无 jsdom——matchAll 计数）＋
 *  IdeShell 四刀钉（stripComments 后 toContain／顺序断言）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

import { imeComposing, monacoWidgetInput } from '../../src/app/keyboardGuards';

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const count = (src: string, re: RegExp): number => (src.match(re) ?? []).length;

describe('R516·U1：imeComposing 判官（isComposing＋keyCode 229 双判）', () => {
  it('① 组合态 isComposing=true → 短路（确认候选的 Enter/Esc 归输入法）', () => {
    expect(imeComposing({ isComposing: true, keyCode: 13 }), 'Enter 确认候选拍').toBe(true);
    expect(imeComposing({ isComposing: true, keyCode: 27 }), 'Esc 取消候选拍').toBe(true);
  });

  it('② 老 Chromium 只报 keyCode 229 → 短路（isComposing 兜底判）', () => {
    expect(imeComposing({ isComposing: false, keyCode: 229 }), '229＝组合态键码').toBe(true);
    expect(imeComposing({ keyCode: 229 }), 'isComposing 字段缺席（结构类型可选）＝229 仍咬').toBe(true);
  });

  it('③ 普通键 → 放行（⛔ 组合外 Enter/Esc 被误吞＝输入框提交不了）', () => {
    expect(imeComposing({ isComposing: false, keyCode: 13 }), '普通 Enter').toBe(false);
    expect(imeComposing({ isComposing: false, keyCode: 27 }), '普通 Esc').toBe(false);
  });

  it('④ 字段全缺席（非键盘事件形状）→ 放行（判官只收窄不放大）', () => {
    expect(imeComposing({}), '裸事件对象').toBe(false);
  });
});

describe('R516·U3：monacoWidgetInput 判官（Monaco 小部件输入面让路）', () => {
  const el = (tagName: string, classes: readonly string[] = []): EventTarget =>
    ({ tagName, classList: { contains: (c: string) => classes.includes(c) } }) as unknown as EventTarget;

  it('① widget 的 <input>（find 框/rename 框）→ 让路', () => {
    expect(monacoWidgetInput(el('INPUT')), 'Monaco find/rename 框是 INPUT').toBe(true);
  });

  it('② 主输入面 textarea.inputarea → 不让（要粘的那颗）', () => {
    expect(monacoWidgetInput(el('TEXTAREA', ['inputarea'])), '编辑器正文 IME 面').toBe(false);
  });

  it('③ 其余 TEXTAREA → 让路（widget 内嵌文本域/未知面归原生命令）', () => {
    expect(monacoWidgetInput(el('TEXTAREA')), '无名 TEXTAREA').toBe(true);
  });

  it('④ 非 Element 面（null/document）→ 不让（判官只认输入面形状）', () => {
    expect(monacoWidgetInput(null), 'target 为 null').toBe(false);
    expect(monacoWidgetInput({} as unknown as EventTarget), '无 tagName 的面（document 等）').toBe(false);
  });
});

describe('R516·U1：六锚接线钉（imeComposing(e.nativeEvent)——React 事件不透传 isComposing）', () => {
  const quick = stripComments(read('src/app/quickInput/QuickInputLayer.tsx'));
  const search = stripComments(read('src/app/SearchView.tsx'));
  const bottom = stripComments(read('src/app/BottomPanel.tsx'));
  const menu = stripComments(read('src/components/ContextMenu.tsx'));
  const sandbox = stripComments(read('src/components/SandboxToolbar.tsx'));

  it('① QuickInputLayer 三拍：panel Esc／input Enter／pick onKey 整颗短路', () => {
    expect(count(quick, /imeComposing\(e\.nativeEvent\)/g), '三处接线（⛔ 漏一处＝那一拍吞候选确认）').toBe(3);
    // R531·U13 改口：import 面扩（Esc 台账接线），判官仍从 keyboardGuards 进。
    expect(quick, 'import 判官（quickInput 子目录相对路径）').toContain("imeComposing, claimEsc, escBelongsTo, releaseEsc } from '../keyboardGuards';");
  });

  it('② SearchView 三拍：查询框 Enter／include Enter／exclude Enter', () => {
    // R531·U12 改口：命中清单 listbox 化多一拍（onListKey 组合态短路）——三拍变四拍。
    expect(count(search, /imeComposing\(e\.nativeEvent\)/g), '四处接线（组合态 Enter ⛔ 发枪检索／组合态 ↑↓ ⛔ 误走命中）').toBe(4);
    expect(search, 'import 判官').toContain("import { imeComposing } from './keyboardGuards';");
  });

  it('③ BottomPanel 一拍：查找框 Enter 步进／Esc 清词', () => {
    expect(count(bottom, /imeComposing\(e\.nativeEvent\)/g), '一处接线').toBe(1);
    expect(bottom, 'import 判官').toContain("import { imeComposing } from './keyboardGuards';");
  });

  it('④ ContextMenu 两拍：行内重命名／通用内联输入，各自组合态短路', () => {
    // R667sp：菜单里现有两颗内联输入（行内重命名 + 通用 InlineInput），各挂一拍；
    // 两拍都必须在，⛔ 一颗漏＝拼音串当新名落盘。按两处接线钉，不是重复接线。
    expect(count(menu, /imeComposing\(e\.nativeEvent\)/g), '两处接线（行内重命名／通用内联输入）').toBe(2);
    // R531·U13 改口：import 面扩（Esc 台账接线 useId 报到/守卫），判官仍从 keyboardGuards 进。
    expect(menu, 'import 判官（components → app）').toContain("imeComposing, claimEsc, escBelongsTo, releaseEsc } from '../app/keyboardGuards';");
  });

  it('⑤ SandboxToolbar 一拍：存门框 Enter／Esc', () => {
    expect(count(sandbox, /imeComposing\(e\.nativeEvent\)/g), '一处接线').toBe(1);
    expect(sandbox, 'import 判官（components → app）').toContain("import { imeComposing } from '../app/keyboardGuards';");
  });

  it('⑥ 反钉：六锚文件 ⛔ 自写 isComposing 判（判官唯一——各写一遍＝迟早漂）', () => {
    for (const [name, src] of [['QuickInputLayer', quick], ['SearchView', search], ['BottomPanel', bottom], ['ContextMenu', menu], ['SandboxToolbar', sandbox]] as const) {
      expect(src.includes('isComposing'), `${name} 绕开判官自写 IME 判`).toBe(false);
    }
    expect(stripComments(read('src/app/keyboardGuards.ts')), '双判本体只在判官册（isComposing===true＋229）').toContain('e.isComposing === true || e.keyCode === 229');
  });
});

describe('R516·U3/U6/U2：IdeShell 三刀钉（粘贴让路／Ctrl+S 修饰键／statusKnown 双臂）', () => {
  const shell = stripComments(read('src/app/IdeShell.tsx'));
  const guardSrc = read('src/app/IdeShell.tsx');

  it('① U3：onPasteKey 在 preventDefault 前让路 widget 输入面（顺序钉——让晚了＝照旧落正文）', () => {
    const block = guardSrc.slice(guardSrc.indexOf('const onPasteKey'), guardSrc.indexOf('const onPasteKey') + 1200);
    const guardAt = block.indexOf('if (monacoWidgetInput(e.target)) return;');
    const preventAt = block.indexOf('e.preventDefault();');
    expect(guardAt, 'widget 让路判在场（monacoWidgetInput）').toBeGreaterThanOrEqual(0);
    expect(preventAt, 'preventDefault 在场').toBeGreaterThanOrEqual(0);
    expect(guardAt, '让路在拦下**之前**').toBeLessThan(preventAt);
    expect(shell, 'import 判官（R531·U13 改口：import 面扩进 escUnclaimed——zen 双击计票让路面）')
      .toContain("import { monacoWidgetInput, escUnclaimed, imeComposing } from './keyboardGuards';");
  });

  it('② U6：Ctrl+S 枪让 Alt/Shift 修饰（AltGr 报 ctrl+alt 双修饰——注册表只认纯 Ctrl/Cmd+S）', () => {
    const saveBlock = guardSrc.slice(guardSrc.indexOf('// R370：Ctrl+S 存盘'), guardSrc.indexOf('// R370：Ctrl+S 存盘') + 1400);
    const sCheck = saveBlock.indexOf("e.key.toLowerCase() !== 's'");
    const modGuard = saveBlock.indexOf('if (e.altKey || e.shiftKey) return;');
    const inputLet = saveBlock.indexOf("tgt.tagName === 'INPUT'");
    expect(modGuard, '修饰键让枪在场').toBeGreaterThanOrEqual(0);
    expect(modGuard, '修饰键判在 s 判之后（先认准是 S 再谈修饰）').toBeGreaterThan(sCheck);
    expect(modGuard, '修饰键判在 INPUT 让路之前（⛔ 拿到 INPUT 焦点先跑了）').toBeLessThan(inputLet);
    expect(count(shell, /e\.altKey \|\| e\.shiftKey\) return;/g), '该形只此一处（⛔ 别的键 handler 蹭同串）').toBe(1);
  });

  it('③ U2-A：轮询 effect 非桌面早退支拨 statusKnown（⛔ 浏览器/扩展宿主永挂「加载中」脸）', () => {
    const pollBlock = guardSrc.slice(guardSrc.indexOf('桥面读数'), guardSrc.indexOf('桥面读数') + 1200);
    expect(pollBlock, '早退支带放行枪（setStatusKnown(true)——reload 无壳臂同款）')
      .toContain('if (!isDesktopShell()) { setSources(EMPTY_SOURCES); setDocs(EMPTY_DOCS); setStatusKnown(true); return; }');
  });

  it('④ U2-B：4 秒 kill 到点补 reload（「4 秒后回静态树」承诺的另一半——此前只 clearInterval）', () => {
    expect(shell, 'kill 计时器带无壳补发（reload 无壳臂拨 statusKnown）')
      .toContain('const kill = setTimeout(() => { clearInterval(poll); if (!getVsCodeApiOrNull()) reload(); }, 4000);');
  });
});
