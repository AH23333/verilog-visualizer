/**
 * R666c（c4）：Edit 菜单族——审计在册轻罪「Edit 菜单族⛔」的兑现钉。
 *
 * 定罪（第二轮 D 档轻罪）：菜单栏只有 文件/查看/终端/帮助 四根——撤销/重做/剪切/复制/粘贴/全选
 * 只在编辑器内键位可达（palette 也没有这些项），查找/替换两颗 R531 已入命令册却无菜单落位。
 * VS Code 基线＝五根，Edit 居第二；课件用户不懂键位时整族功能等于不存在。
 *
 * 五维：
 *  ① Edit 根在场（TitleBar 渲染＋MenuId/MenuGroup 双型＋Alt+E 访问键⇔「编辑(E)」括注兑现）；
 *  ② 八颗全落 edit 组（六新颗 + find/replace 补落位）——执行走 runEditorAction/findReplace 现成通道
 *     （⛔ 假菜单项＝每颗都有真臂，R466 纪律）；
 *  ③ ⛔ 给 undo/redo/clipboard 挂全局键（树/搜索面焦点下 Ctrl+Z 翻活动格＝ surprising 新病；
 *     键位真相住 monaco 原生，菜单行不带假键面）；find/replace 的键另有 R531 零双触发裁量；
 *  ④ action id 有证人（undo/redo/selectAll＝editorExtensions.js:412/437/464・clipboard 三颗＝
 *     clipboard/browser/clipboard.js——runEditorAction 吃静默 no-op＝id 错＝菜单项永远点了没反应）；
 *  ⑤ ←→ 五根环（旧两对补丁形退役）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('R666c（c4）：Edit 菜单族五钉', () => {
  it('① Edit 根入列（渲染/双型/Alt+E）', () => {
    const tb = read('src/app/TitleBar.tsx');
    expect(tb, "MenuId 型在册（R666j 扩八值后 edit 仍居二）").toMatch(/export type MenuId = 'file' \| 'edit' \| 'selection' \| 'view' \| 'go' \| 'run' \| 'terminal' \| 'help';/);
    expect(tb, '菜单根渲染在场（文件之后查看之前＝VS Code 位序）').toContain("{menu('edit', t('编辑(E)'), editMenu)}");
    expect(tb, '投影吃名册（⛔ 本文件列菜单真相）').toContain("const editMenu: MenuEntry[] = toMenuEntries('edit', ctx);");
    expect(tb, 'Alt+E 访问键').toContain("if (e.key === 'e' || e.key === 'E') return 'edit';");
    expect(tb, 'titleRefs 槽全根在册（R666j 八槽——焦点归还的型账）').toMatch(/\{ file: null, edit: null, selection: null, view: null, go: null, run: null, terminal: null, help: null \}/);
    expect(read('src/app/commands/registry.ts'), 'MenuGroup 八组').toMatch(/export type MenuGroup = 'file' \| 'edit' \| 'selection' \| 'view' \| 'go' \| 'run' \| 'terminal' \| 'help';/);
  });

  it('② 八颗落 edit 组・执行全走现成真通道', () => {
    const d = read('src/app/commands/definitions.ts');
    for (const [id, action] of [
      ['editor.undo', "'undo'"], ['editor.redo', "'redo'"],
      ['editor.cut', "'editor.action.clipboardCutAction'"], ['editor.copy', "'editor.action.clipboardCopyAction'"],
      ['editor.paste', "'editor.action.clipboardPasteAction'"],
    ]) {
      const blk = d.slice(d.indexOf(`id: '${id}'`));
      expect(blk.length > 100, `② ${id} 入册`).toBe(true);
      expect(blk.slice(0, 320), `② ${id} 菜单落 edit 组`).toContain("menu: { group: 'edit'");
      expect(blk.slice(0, 320), `② ${id} 执行臂＝runEditorAction(${action})`).toContain(`ctx.runEditorAction(${action})`);
    }
    // R666j（c7）：selectAll 迁 Selection 根（VS Code 位序——Edit 没有全选，Selection 第一颗）。
    const sa = d.slice(d.indexOf("id: 'editor.selectAll'"));
    expect(sa.slice(0, 320), '② editor.selectAll 迁 selection 组').toContain("menu: { group: 'selection', order: 10 }");
    expect(sa.slice(0, 320), '② selectAll 执行臂不动').toContain("ctx.runEditorAction('editor.action.selectAll')");
    for (const id of ['editor.find', 'editor.replace']) {
      const blk = d.slice(d.indexOf(`id: '${id}'`));
      expect(blk.slice(0, 320), `② ${id} 补落 edit 菜单（键已在 R531 在册）`).toContain("menu: { group: 'edit'");
    }
  });

  it('③ 六新颗⛔ 全局键（Ctrl+Z 在树面翻活动格＝新病；键位真相住 monaco 原生）', () => {
    const d = read('src/app/commands/definitions.ts');
    for (const id of ['editor.undo', 'editor.redo', 'editor.cut', 'editor.copy', 'editor.paste', 'editor.selectAll']) {
      const blk = d.slice(d.indexOf(`id: '${id}'`), d.indexOf(`id: '${id}'`) + 320);
      expect(blk, `③ ${id} 不带 keybinding 声明`).not.toContain('keybinding');
    }
  });

  it('④ action id 证人在仓（node_modules 实读——id 错＝点了没反应的假菜单项）', () => {
    const ext = read('node_modules/monaco-editor/esm/vs/editor/browser/editorExtensions.js');
    expect(ext, 'undo id').toContain("id: 'undo',");
    expect(ext, 'redo id').toContain("id: 'redo',");
    expect(ext, 'selectAll id').toContain("id: 'editor.action.selectAll',");
    const clip = read('node_modules/monaco-editor/esm/vs/editor/contrib/clipboard/browser/clipboard.js');
    expect(clip, 'clipboard 三颗 id').toContain("id: 'editor.action.clipboardCutAction',");
    expect(clip).toContain("id: 'editor.action.clipboardCopyAction',");
    expect(clip).toContain("id: 'editor.action.clipboardPasteAction',");
  });

  it('⑤ ←→ 根环（R666j 八根照 VS Code 位序；旧两对补丁形退役）', () => {
    const tb = read('src/app/TitleBar.tsx');
    expect(tb, '环序主人').toContain("export const MENU_ORDER: readonly MenuId[] = ['file', 'edit', 'selection', 'view', 'go', 'run', 'terminal', 'help'];");
    expect(tb, '右邻/左邻同一条环').toContain("MENU_ORDER[(i + (e.key === 'ArrowRight' ? 1 : MENU_ORDER.length - 1)) % MENU_ORDER.length]");
    expect(tb, '旧两对补丁形⛔ 回潮').not.toContain("open === 'file' ? 'view'");
    expect(tb, 'terminal⇄help 特判⛔ 回潮').not.toContain("open === 'terminal' ? 'help'");
  });

  it('⑥ c5：close 族落 File 菜单（VS Code File>Close Editor/Close All——此前只 palette 可达）', () => {
    const d = read('src/app/commands/definitions.ts');
    const close = d.slice(d.indexOf("id: 'editor.close'"));
    expect(close.slice(0, 400), '关闭当前编辑器进 file 组（带分节线）').toContain("menu: { group: 'file', order: 50, separatorBefore: true }");
    const all = d.slice(d.indexOf("id: 'workbench.closeAllEditors'"));
    expect(all.slice(0, 320), '关闭所有编辑器紧随其下').toContain("menu: { group: 'file', order: 51 }");
    // 执行通道沿用现成臂（⛔ 假菜单项——run 未动＝closeActivePanel/closeAllEditors 真通道・
    // 脏格守卫住 closeGuard 同一颗）。
    expect(close.slice(0, 400)).toContain('ctx.closeActivePanel()');
    expect(all.slice(0, 320)).toContain('ctx.closeAllEditors()');
  });
});
