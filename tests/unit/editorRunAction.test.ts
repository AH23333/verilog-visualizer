/**
 * UI 拉齐批 B38 闸：Monaco 内建动作上册（转到括号/全部折叠/展开全部）——
 *  ① 台账 runActionInFocus（有臂执行回 true／无活动格回 false／无臂回 false）；
 *  ② 名册钉（三命令在册／jumpToBracket scope:local 带键位〔Monaco 已绑⛔全局拦〕／fold 两颗⛔键位〔chord〕）；
 *  ③ 接线钉（SourcePanel runAction 臂＝getAction().run()／ctx 臂无格照实说／en 键）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel, runActionInFocus,
} from '../../src/app/workbenchFocus';
import { getCommand } from '../../src/app/commands/registry';
import { ensureCommandsRegistered } from '../../src/app/commands';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

ensureCommandsRegistered();
afterEach(() => { unregisterSourceEditor('src:b38'); setActiveSourcePanel(''); });

describe('B38 ①：runActionInFocus 台账', () => {
  const fake = { path: () => 'a.v', selection: () => null };
  it('活动格有臂＝执行并回 true（actionId 原样下行）', () => {
    const calls: string[] = [];
    registerSourceEditor('src:b38', { ...fake, runAction: (id) => { calls.push(id); } });
    setActiveSourcePanel('src:b38');
    expect(runActionInFocus('editor.foldAll')).toBe(true);
    expect(calls).toEqual(['editor.foldAll']);
  });
  it('无活动格／格无臂＝false（命令侧照实说的判据）', () => {
    setActiveSourcePanel('');
    expect(runActionInFocus('editor.foldAll')).toBe(false);
    registerSourceEditor('src:b38', fake);   // 无 runAction 臂
    setActiveSourcePanel('src:b38');
    expect(runActionInFocus('editor.foldAll')).toBe(false);
  });
});

describe('B38 ②：名册钉', () => {
  it('jumpToBracket＝scope:local 带键位 Mod+Shift+\\（Monaco 已内建绑定⛔全局拦）', () => {
    const d = getCommand('editor.jumpToBracket');
    expect(d).toBeTruthy();
    expect(d!.scope).toBe('local');
    expect(d!.keybinding).toEqual({ base: 'Mod+Shift+\\' });
  });
  it('foldAll/unfoldAll＝palette-only（原键 chord＝诚实不挂）＋run 走 runEditorAction', () => {
    const fold = getCommand('editor.foldAll');
    const unfold = getCommand('editor.unfoldAll');
    expect(fold).toBeTruthy();
    expect(unfold).toBeTruthy();
    expect(fold!.keybinding).toBeUndefined();
    expect(unfold!.keybinding).toBeUndefined();
    const src = readFile('src/app/commands/definitions.ts');
    expect(src).toContain("run: (ctx) => ctx.runEditorAction('editor.foldAll'),");
    expect(src).toContain("run: (ctx) => ctx.runEditorAction('editor.unfoldAll'),");
    expect(src).toContain("run: (ctx) => ctx.runEditorAction('editor.action.jumpToBracket'),");
  });
});

describe('B38 ③：接线钉', () => {
  it('SourcePanel runAction 臂＝getAction().run()（⛔ 壳里再摸 editor）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('runAction: (actionId) => { const a = ed?.getAction(actionId); if (a) void a.run(); },');
    expect(shell).toContain('runActionInFocus(actionId, activeDocPathForFallback())');
    expect(shell).toContain("showNotice(t('没有活动源码编辑器。'), { severity: 'warn' });");
  });
  it('workbenchFocus 接口臂＋台账函数在场', () => {
    const focus = readFile('src/app/workbenchFocus.ts');
    expect(focus).toContain('runAction?: (actionId: string) => void;');
    expect(focus).toContain('export function runActionInFocus(actionId: string, fallbackPath?: string): boolean {');
  });
  it('en 键在场（全部折叠/展开全部复用树节现键——⛔ 重复登记）', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'转到括号': 'Go to Bracket',");
    expect(en).toContain("'没有活动源码编辑器。': 'No active source editor.',");
    expect(en).toContain("'全部折叠':");
    expect(en).toContain("'展开全部':");
  });
});

describe('B44 ④：转到下一个/上一个问题（F8/Shift+F8）', () => {
  it('双命令在册＝scope:local＋VS Code 同款键位（Monaco 已内建绑定⛔全局拦）', () => {
    const next = getCommand('editor.nextProblem');
    const prev = getCommand('editor.prevProblem');
    expect(next).toBeTruthy();
    expect(prev).toBeTruthy();
    expect(next!.scope).toBe('local');
    expect(prev!.scope).toBe('local');
    expect(next!.keybinding).toEqual({ base: 'F8' });
    expect(prev!.keybinding).toEqual({ base: 'Shift+F8' });
  });
  it('run 走 InFiles 变体（VS Code F8 语义＝跨文件漫游）＋en 键', () => {
    const src = readFile('src/app/commands/definitions.ts');
    expect(src).toContain("run: (ctx) => ctx.runEditorAction('editor.action.marker.nextInFiles'),");
    expect(src).toContain("run: (ctx) => ctx.runEditorAction('editor.action.marker.prevInFiles'),");
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'转到下一个问题': 'Go to Next Problem',");
    expect(en).toContain("'转到上一个问题': 'Go to Previous Problem',");
  });
});

describe('B52 ⑤：选择到括号（Select to Bracket）', () => {
  it('在册＝scope:local＋Shift+Alt+\\（Monaco 已内建绑定⛔全局拦）＋run 走内建 action', () => {
    const d = getCommand('editor.selectToBracket');
    expect(d).toBeTruthy();
    expect(d!.scope).toBe('local');
    expect(d!.keybinding).toEqual({ base: 'Shift+Alt+\\' });
    const src = readFile('src/app/commands/definitions.ts');
    expect(src).toContain("run: (ctx) => ctx.runEditorAction('editor.action.selectToBracket'),");
  });
  it('en 键在册', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'选择到括号': 'Select to Bracket',");
  });
});
