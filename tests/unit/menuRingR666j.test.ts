/**
 * R666j（c7・IDE 基线）：VS Code 菜单环对照——Selection/Go/Run 三根入列。
 *
 * 定罪（c4 同族第二轮）：菜单栏只有 文件/编辑/查看/终端/帮助 五根——全选/列选择/括号选中、
 * 后退前进/转到符号·工程符号·行·括号/上一格下一格、重编译/仿真启停·单步 十四颗命令全在册
 * （键位/palette 可达），菜单面却整族失踪。VS Code 基线＝File/Edit/Selection/View/Go/Run/
 * Terminal/Help 八根；课件用户不懂键位时这批功能在菜单上等于不存在。
 *
 * 七钉：
 *  ① 八环型账（MenuId/MenuGroup 双型 + MENU_ORDER + titleRefs 八槽 + 三根渲染位序）；
 *  ② Alt+S/G/R 访问键（menuAccessKey 三行 ⇔ 渲染括注 ⇔ en 词条三方对账）；
 *  ③ Selection 三颗落位・selectAll 从 edit 迁出（旧 group:'edit',order:23 退役）；
 *  ④ Go 八颗落位・三个分节组（转到族/括号/切格）；
 *  ⑤ Run 三颗落位・仿真族分节（本产品 Run＝画布编译/仿真域）；
 *  ⑥ ⛔ 假菜单项——十四颗执行臂全引现成 ctx 方法（与键位/palette 同一条通道）；
 *  ⑦ 菜单行不带键面（c4 形照旧——键位真相住 keybinding 名册，⛔ 菜单列发明第二套呈现）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerCommands, resetCommandsForTest, menuProjections, type CommandContext } from '../../src/app/commands/registry';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

describe('R666j（c7）：Selection/Go/Run 三根八环钉', () => {
  it('① 八环型账——双型/环序/titleRefs/渲染位序全对上 VS Code 序', () => {
    const tb = read('src/app/TitleBar.tsx');
    expect(tb, 'MenuId 八值').toContain("export type MenuId = 'file' | 'edit' | 'selection' | 'view' | 'go' | 'run' | 'terminal' | 'help';");
    expect(tb, 'MENU_ORDER 八环').toContain("export const MENU_ORDER: readonly MenuId[] = ['file', 'edit', 'selection', 'view', 'go', 'run', 'terminal', 'help'];");
    expect(read('src/app/commands/registry.ts'), 'MenuGroup 八组').toContain("export type MenuGroup = 'file' | 'edit' | 'selection' | 'view' | 'go' | 'run' | 'terminal' | 'help';");
    expect(tb, 'titleRefs 八槽（Esc 焦点归还的型账——漏槽＝ts 红，此钉防改型偷工）').toContain('{ file: null, edit: null, selection: null, view: null, go: null, run: null, terminal: null, help: null }');
    // 渲染位序＝VS Code 基线：Selection 居 edit 后 view 前；Go 居 view 后 run 前；Run 居 run 后 terminal 前。
    for (const [id, label, proj] of [
      ['selection', '选择(S)', 'selectionMenu'],
      ['go', '转到(G)', 'goMenu'],
      ['run', '运行(R)', 'runMenu'],
    ]) {
      expect(tb, `① ${id} 根渲染`).toContain(`{menu('${id}', t('${label}'), ${proj})}`);
      expect(tb, `① ${id} 投影吃名册`).toContain(`const ${proj}: MenuEntry[] = toMenuEntries('${id}', ctx);`);
    }
    const order = ['edit', 'selection', 'view', 'go', 'run', 'terminal'].map((id) => tb.indexOf(`{menu('${id}',`));
    expect(order.every((i) => i >= 0), '六根在场').toBe(true);
    expect(order.every((v, i) => i === 0 || v > order[i - 1]), '渲染次序＝环序切片').toBe(true);
  });

  it('② Alt+S/G/R 访问键⇔括注⇔en 词条三方对账', () => {
    const tb = read('src/app/TitleBar.tsx');
    for (const [k, id] of [['s', 'selection'], ['g', 'go'], ['r', 'run']]) {
      expect(tb, `menuAccessKey Alt+${k.toUpperCase()}`).toContain(`if (e.key === '${k}' || e.key === '${k.toUpperCase()}') return '${id}';`);
    }
    const en = read('src/i18n/en.ts');
    for (const [zh, kw] of [['选择(S)', 'Selection'], ['转到(G)', 'Go'], ['运行(R)', 'Run']]) {
      expect(en, `en 词条「${zh}」`).toContain(`'${zh}': '${kw}',`);
    }
  });

  it('③ Selection 三颗落位・selectAll 迁出 edit（旧位退役）', () => {
    const d = read('src/app/commands/definitions.ts');
    expect(d, '旧账 group edit order23 ⛔ 回潮').not.toContain("menu: { group: 'edit', order: 23 }");
    const at = (id: string) => d.slice(d.indexOf(`id: '${id}'`));
    expect(at('editor.selectAll').slice(0, 320), '③ selectAll→selection10').toContain("menu: { group: 'selection', order: 10 }");
    expect(at('editor.toggleColumnSelection').slice(0, 320), '③ 列选择→selection20').toContain("menu: { group: 'selection', order: 20 }");
    expect(at('editor.selectToBracket').slice(0, 320), '③ 括号选中→selection30').toContain("menu: { group: 'selection', order: 30 }");
  });

  it('④ Go 八颗落位・三个分节组（VS Code：后退前进｜转到族｜括号｜切格）', () => {
    const d = read('src/app/commands/definitions.ts');
    const at = (id: string) => d.slice(d.indexOf(`id: '${id}'`));
    const expectMenu = (id: string, frag: string) => expect(at(id).slice(0, 360), `④ ${id}`).toContain(`menu: { group: 'go', ${frag} }`);
    expectMenu('workbench.navigateBack', 'order: 10');
    expectMenu('workbench.navigateForward', 'order: 11');
    expectMenu('editor.gotoSymbol', "order: 20, separatorBefore: true");
    expectMenu('workbench.gotoSymbolInWorkspace', 'order: 21');
    expectMenu('editor.gotoLine', 'order: 22');
    expectMenu('editor.jumpToBracket', "order: 30, separatorBefore: true");
    expectMenu('workbench.previousEditor', "order: 40, separatorBefore: true");
    expectMenu('workbench.nextEditor', 'order: 41');
  });

  it('⑤ Run 三颗落位・仿真族分节（画布编译/仿真＝本产品 Run 域）', () => {
    const d = read('src/app/commands/definitions.ts');
    const at = (id: string) => d.slice(d.indexOf(`id: '${id}'`));
    expect(at('canvas.compile').slice(0, 360), '⑤ compile→run10').toContain("menu: { group: 'run', order: 10 }");
    expect(at('canvas.simToggle').slice(0, 360), '⑤ simToggle→run20 分节').toContain("menu: { group: 'run', order: 20, separatorBefore: true }");
    expect(at('canvas.simStep').slice(0, 360), '⑤ simStep→run21').toContain("menu: { group: 'run', order: 21 }");
    expect(d, '⑤ compile 键位在册未动（Mod+F5）').toContain("keybinding: { base: 'Mod+F5' }");
  });

  it('⑥ ⛔ 假菜单项——十四颗执行臂＝现成 ctx 方法（与键位/palette 同通道）', () => {
    const d = read('src/app/commands/definitions.ts');
    const arm = (id: string) => d.slice(d.indexOf(`id: '${id}'`)).match(/run: \(ctx\) => ctx\.(?:[A-Za-z.]+|'[^']+'|[^,]+?),\r?\n/);
    const truth: Record<string, string> = {
      'editor.selectAll': "ctx.runEditorAction('editor.action.selectAll')",
      'editor.toggleColumnSelection': 'ctx.toggleColumnSelection()',
      'editor.selectToBracket': "ctx.runEditorAction('editor.action.selectToBracket')",
      'workbench.navigateBack': 'ctx.navigateBack()',
      'workbench.navigateForward': 'ctx.navigateForward()',
      'editor.gotoSymbol': 'ctx.gotoSymbol()',
      'workbench.gotoSymbolInWorkspace': 'ctx.gotoSymbolInWorkspace()',
      'editor.gotoLine': 'ctx.gotoLine()',
      'editor.jumpToBracket': "ctx.runEditorAction('editor.action.jumpToBracket')",
      'workbench.previousEditor': 'ctx.previousEditor()',
      'workbench.nextEditor': 'ctx.nextEditor()',
      'canvas.compile': "ctx.canvasCmd('compile')",
      'canvas.simToggle': "ctx.canvasCmd('simToggle')",
      'canvas.simStep': "ctx.canvasCmd('simStep')",
    };
    for (const [id, call] of Object.entries(truth)) {
      expect(d, `⑥ ${id} 臂＝${call}`).toContain(call);
      expect(arm(id), `⑥ ${id} 菜单位块内 run 在场`).not.toBeNull();
    }
  });

  it('⑦ 菜单行键面纪律（c13 反转订正：accelerator 列合法——键位腿住 menuProjections 单颗主人；⛔ TitleBar 手写键串回潮）', () => {
    const tb = read('src/app/TitleBar.tsx');
    expect(tb, '行渲染＝label 主文＋投影派生键窗（⛔ 发明第二份键面）').toContain('{entry.label}');
    expect(tb.replace(/\r\n/g, '\n'), '键窗只吃 entry.accelerator（投影字段，⛔ 本地拼串）').toContain('{entry.accelerator}');
    expect(tb, '⛔ TitleBar 硬编码键串').not.toMatch(/'Ctrl\+|⌘/);
    const d = read('src/app/commands/definitions.ts');
    for (const id of ['editor.undo', 'editor.redo', 'editor.selectAll']) {
      const blk = d.slice(d.indexOf(`id: '${id}'`), d.indexOf(`id: '${id}'`) + 360);
      expect(blk, `⑦ ${id} 仍⛔ 全局键（键位住 monaco 原生）`).not.toContain('keybinding');
    }
  });

  it('⑧ 八根今形总账（rows×seps＝c23 实读现值——加颗批漏订幕验尺时此钉先红＝幕验账在册化）', () => {
    registerCommands(IDE_COMMANDS);
    const ctx = { projectRoot: '/x', sideOpen: false, auxOpen: false, panelOpen: false, sideView: 'explorer', zenMode: false, breadcrumbsOn: () => true } as CommandContext;
    const truth: Record<string, [number, number]> = {
      file: [16, 3], edit: [7, 2], selection: [3, 0], view: [28, 3],
      go: [10, 4], run: [6, 2], terminal: [2, 1], help: [5, 1],
    };
    for (const [g, [rows, seps]] of Object.entries(truth)) {
      const items = menuProjections(g as never, ctx);
      expect(items.filter((x) => !x.separator).length, `⑧ ${g} rows`).toBe(rows);
      expect(items.filter((x) => x.separator).length, `⑧ ${g} seps`).toBe(seps);
    }
    resetCommandsForTest();
  });

  it('⑨ 账注对齐（c23）：八环扩形后 src ⛔「四颗菜单」旧字样（账面一致纪律）', () => {
    for (const f of ['src/app/TitleBar.tsx', 'src/app/ide.css', 'src/app/commands/index.ts', 'src/app/commands/registry.ts']) {
      expect(read(f), `⑨ ${f}`).not.toContain('四颗菜单');
      expect(read(f), `⑨ ${f} ⛔ 四值枚举旧注`).not.toContain('file/view/terminal/help');
    }
  });
});
