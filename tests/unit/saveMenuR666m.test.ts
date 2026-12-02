/**
 * R666m（c10・IDE 基线）：File 根「保存」族补全——editor.save 菜单直呼臂＋Revert 落位。
 *
 * 定罪（c4 批在册观察「editor.save 菜单位」兑现）：VS Code File 第一公民＝Save(Ctrl+S)→
 * Save As→Save All→Revert；本产品菜单 File 根另存为/全部保存都在，**「保存当前文件」却
 * 失踪**——那颗 scope:'local'・run:()=>undefined・hidden，与 closeGuard 合成 Ctrl+S 纠缠
 * （全局派发⛔ 吃它＝双触发）。真相：纠缠只在**键路**；菜单/palette 直呼不吃全局 keydown
 * ＝给一颗真 run 臂（走台账摸格，与 Ctrl+S 同一颗主人 saveDirtyNow）即可入列，零双触发。
 *
 * 钉面：
 *  ① editor.save 真形：run＝ctx.saveActiveSource・menu file28（紧邻 saveAs29/saveAll30）・
 *     scope local＋keybinding 保留（键路双触发反钉）・⛔ 旧 no-op 臂回潮；
 *  ② editor.reload 落 file31（VS Code Revert 同位；⛔ 顺手发键——盘上重读有脏拦，键不键另账）；
 *  ③ saveInFocus 主人＝pickFocusEntry（c6 兜底同一把尺），无臂/无格＝false 不水化；
 *  ④ IdeShell 接线三点对上（entry.save＝saveDirtyNow 同一颗・ctx 臂・B38 句子照实说）；
 *  ⑤ 行为真调：注册带臂格→saveInFocus 派到・清账形 fallback 命中・查无 path＝false。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel, saveInFocus } from '../../src/app/workbenchFocus';
import { registerCommands, resetCommandsForTest } from '../../src/app/commands/registry';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';
import { toPaletteItems } from '../../src/app/commands';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('R666m（c10）：保存族菜单直呼五钉', () => {
  const hits: string[] = [];
  afterEach(() => { unregisterSourceEditor('src:m1.v'); unregisterSourceEditor('src:m2.v'); setActiveSourcePanel(''); hits.length = 0; });
  it('① editor.save 真形（臂/位/local 保留・旧 no-op 退役）', () => {
    const d = read('src/app/commands/definitions.ts');
    const blk = d.slice(d.indexOf("id: 'editor.save'"), d.indexOf("id: 'editor.save'") + 520);
    expect(blk, '① run＝ctx.saveActiveSource（⛔ no-op 假臂回潮）').toContain('run: (ctx) => ctx.saveActiveSource()');
    expect(blk, '① 旧 no-op ⛔ 回潮').not.toContain('run: () => undefined');
    expect(blk, '① 落 file28（saveAs29 之前＝VS Code Save 居首）').toContain("menu: { group: 'file', order: 28 }");
    expect(blk, '① scope:local 保留（键路住格内监听＝⛔ 全局双触发）').toContain("scope: 'local'");
    expect(blk, '① Mod+S 键声明不漂').toContain("keybinding: { base: 'Mod+S' }");
  });

  it('①b unhide（c11）——palette 列这颗・键位照主键格式化（⛔ 假臂时代遮羞布回潮）', () => {
    resetCommandsForTest();
    registerCommands(IDE_COMMANDS);
    const save = toPaletteItems({} as never, 'win32').find((i) => i.id === 'editor.save');
    expect(save, '①b palette 有 File: Save 同位行').toBeTruthy();
    expect(save?.title, '①b 题面').toBe('保存当前文件');
    expect(save?.keybinding, '①b 键位窗＝主键同尺（win32 Mod→Ctrl）').toBe('Ctrl+S');
    const d = read('src/app/commands/definitions.ts');
    const blk = d.slice(d.indexOf("id: 'editor.save'"), d.indexOf("id: 'editor.save'") + 560);
    expect(blk, '①b hidden ⛔ 回潮').not.toContain('hidden: true');
    expect(blk, '①b scope local 保留（unhide≠入全局键路）').toContain("scope: 'local'");
    resetCommandsForTest();
  });

  it('② editor.reload 落 file31（Revert 同位）', () => {
    const d = read('src/app/commands/definitions.ts');
    const blk = d.slice(d.indexOf("id: 'editor.reload'"), d.indexOf("id: 'editor.reload'") + 400);
    expect(blk, '② menu file31').toContain("menu: { group: 'file', order: 31 }");
    expect(blk, '② 臂不动（reloadActiveSource 现成）').toContain('ctx.reloadActiveSource()');
  });

  it('③ saveInFocus 主人＝台账（⛔ 摸 DOM 焦点・无臂＝false）', () => {
    const wf = read('src/app/workbenchFocus.ts');
    const fn = wf.slice(wf.indexOf('export function saveInFocus'), wf.indexOf('export function saveInFocus') + 260);
    expect(fn, '③ 吃 pickFocusEntry 主人（c6 兜底同尺）').toContain('pickFocusEntry(fallbackPath)');
    expect(fn, '③ 无臂＝false 不水化').toContain('if (!ed?.save) return false;');
    const ctx = read('src/app/commands/registry.ts');
    expect(ctx, '③ CommandContext 型在册').toContain('saveActiveSource(): void;');
  });

  it('④ IdeShell 接线三点（同一颗主人・B38 照实说）', () => {
    const sh = read('src/app/IdeShell.tsx');
    expect(sh, '④ entry.save＝saveDirtyNow（⛔ 抄第二份落盘链）').toContain('save: () => saveDirtyNow()');
    expect(sh, '④ ctx 臂走 saveInFocus＋c6 兜底尺').toContain('saveActiveSource: () => { if (!saveInFocus(activeDocPathForFallback()))');
    expect(sh, '④ 无格照实说（B38 句子同族）').toContain("showNotice(t('没有活动源码编辑器。'), { severity: 'warn' })");
    expect(sh, '④ import 主人在场').toContain('saveInFocus');
  });

  it('⑤ 行为真调——派到真臂・画布先占兜底命中・查无/无臂不水化', () => {
    const fake = (p: string, withSave = true) => ({
      path: () => p, selection: () => null,
      save: withSave ? async () => { hits.push(p); } : undefined,
    });
    // activeId 命中老账路
    registerSourceEditor('src:m1.v', fake('m1.v') as never);
    setActiveSourcePanel('src:m1.v');
    expect(saveInFocus(), '⑤ 命中派到').toBe(true);
    expect(hits, '⑤ 真臂吃到（⛔ 空转回 true）').toEqual(['m1.v']);
    // 清账形 fallback（c6 幕形复刻）
    hits.length = 0;
    setActiveSourcePanel('');
    expect(saveInFocus('m1.v'), '⑤ 画布先占兜底命中').toBe(true);
    expect(hits, '⑤ 兜底派到真格').toEqual(['m1.v']);
    expect(saveInFocus('nope.v'), '⑤ 查无 path＝false 照实说').toBe(false);
    // 无臂格＝false（格在但没 save 腿——⛔ 有格就 true 的水化）
    hits.length = 0;
    registerSourceEditor('src:m2.v', fake('m2.v', false) as never);
    setActiveSourcePanel('src:m2.v');
    expect(saveInFocus(), '⑤ 无臂＝false').toBe(false);
    unregisterSourceEditor('src:m1.v');
  });
});
