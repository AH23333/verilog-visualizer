/**
 * B80 闸：编辑器内查找/替换（Monaco findController 装配钉）。
 *
 * 实锤在案（B80 调研）：findController 全仓只被 editor.main.js 引入，本壳 Monaco 装载链走的是
 * editor.api.js——Ctrl+F/Ctrl+H 建格即死（产物捆里 find-widget/StartFindAction 零痕迹扫证）。
 * 修＝loadMonaco 显式 import findController.js（引入即注册 FindController＋默认键位族）。
 *
 * 语义分界（⛔ 混账）：编辑器内＝**当前文件**（Monaco 原生部件）；全局＝**工程**（SearchView→
 * bridgeSearchInProject，B69 族——replaceInProject/预览/撤销都在那边）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

describe('B80 ①：装配钉（findController 进 Monaco 装载链）', () => {
  it('loadMonaco 显式引入 findController（⛔ 靠 editor.main 代装——本壳装的是 editor.api.js）', () => {
    const sh = readFile('src/app/IdeShell.tsx');
    // 行首裸 import 形（⛔ 注释影——「// await import(...)」也含字面量，反向自证实咬过）；
    // specifier 走包 exports 形（monaco-editor/editor/contrib/*→esm/vs/*——⛔ 裸写 esm/vs 撞 exports 墙）
    expect(sh).toMatch(/\n\s*await import\('monaco-editor\/editor\/contrib\/find\/browser\/findController\.js'\);/);
    expect(sh).toContain('B80');
  });
  it('P84：loadMonaco 显式引入 folding（B80 同族病——editor.api.js 不带 folding ⇒ 三路全哑〔真机三连实证〕）', () => {
    const sh = readFile('src/app/IdeShell.tsx');
    // 行首裸 import 形（⛔ 注释影）；折叠面 2026-11-08 真机体检：Ctrl+Shift+[／Ctrl+K Ctrl+0／
    // gutter 箭头在没这颗 import 时全灭（margin 零箭头、零折叠区）。
    expect(sh).toMatch(/\n\s*await import\('monaco-editor\/editor\/contrib\/folding\/browser\/folding\.js'\);/);
    expect(sh).toContain('P84');
  });
  it('R531·U10 改口：壳层键位表收编 Ctrl+F/Ctrl+H 为「焦点在外」的回焦路（旧负钉退役）', () => {
    // B80 旧负钉（「壳层键位表 ⛔ 吞 Ctrl+F/Ctrl+H」）防的是全局键抢走编辑器内查找——R531·U10
    // （16 号档 P3）实锤推翻其前提：焦点在 Monaco 内时 standalone 键位命中即
    // preventDefault＋stopPropagation（node_modules monaco-editor/esm/vs/editor/standalone/
    // browser/standaloneServices.js 实读），全局命令处理器根本收不到＝零抢走、零双触发。
    // 16 号档审计项 U10 反向成立：焦点在**外**（侧栏/终端/树）时 Mod+F 无人收＝命令哑键——
    // 修＝注册 editor.find/editor.replace（global），执行臂先 focusActiveEditor 回焦再开内建框。
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs, 'editor.find＝Mod+F（VS Code 同款）').toContain("keybinding: { base: 'Mod+F' }");
    expect(defs, 'editor.replace＝Mod+H（mac Mod+Alt+F）').toContain("keybinding: { base: 'Mod+H', mac: 'Mod+Alt+F' }");
    expect(defs, '两条命令的执行臂同形（findReplace 臂）').toContain("run: (ctx) => ctx.findReplace?.('find')");
    expect(defs, '两条命令的执行臂同形（findReplace 臂）').toContain("run: (ctx) => ctx.findReplace?.('replace')");
  });
  it('P84：folding.js 原生面在册（引入即活的依据——FoldingController＋Fold 动作族自注册）', () => {
    const folding = readFile('node_modules/monaco-editor/esm/vs/editor/contrib/folding/browser/folding.js');
    expect(folding).toContain('class FoldingController extends Disposable');
    expect(folding).toContain('class FoldAction extends FoldingAction');
    expect(folding).toContain('class UnfoldAction extends FoldingAction');
    expect(folding).toContain('registerInstantiatedEditorAction');
  });
});

describe('B80 ②：Monaco 原生读数钉（上游部件/键位在册——引入即活的依据）', () => {
  const find = readFile('node_modules/monaco-editor/esm/vs/editor/contrib/find/browser/findController.js');
  it('查找 Ctrl+F／替换 Ctrl+H（mac＝Ctrl+Alt+F）默认键位在册', () => {
    expect(find).toContain('2048 /* KeyMod.CtrlCmd */ | 36 /* KeyCode.KeyF */');
    expect(find).toContain('2048 /* KeyMod.CtrlCmd */ | 38 /* KeyCode.KeyH */');
    expect(find).toContain('2048 /* KeyMod.CtrlCmd */ | 512 /* KeyMod.Alt */ | 36 /* KeyCode.KeyF */');
  });
  it('导航（F3/Shift+F3）＋替换全部（Ctrl+Alt+Enter）＋Esc 关部件在册', () => {
    expect(find).toContain('61 /* KeyCode.F3 */');
    expect(find).toContain('1024 /* KeyMod.Shift */ | 61 /* KeyCode.F3 */');
    expect(find).toContain('2048 /* KeyMod.CtrlCmd */ | 512 /* KeyMod.Alt */ | 3 /* KeyCode.Enter */');
    expect(find).toContain('9 /* KeyCode.Escape */');
  });
  it('FindController 以 Eager 注册为编辑器贡献（建格即在场）＋Find 动作族注册', () => {
    expect(find).toContain('registerEditorContribution(CommonFindController.ID, FindController, 0 /* EditorContributionInstantiation.Eager */)');
    expect(find).toContain('registerEditorAction(StartFindWithArgsAction)');
    expect(find).toContain('registerEditorAction(StartFindWithSelectionAction)');
  });
});

describe('B80 ③：语义分界钉（编辑器内＝当前文件·Monaco 原生；全局＝工程·SearchView）', () => {
  it('全局搜索的域＝工程（SearchView 走 bridgeSearchInProject——⛔ 与编辑器内当前文件混账）', () => {
    const sv = readFile('src/app/SearchView.tsx');
    expect(sv).toContain('bridgeSearchInProject');
  });
  it('全局搜索键位＝Ctrl+Shift+F（与编辑器内 Ctrl+F/Ctrl+H 分层不撞）', () => {
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs).toContain("keybinding: { base: 'Mod+Shift+F' }");
    expect(defs).toContain("id: 'search.focus'");
  });
});

function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}
