/**
 * R667c（c25・IDE 基线）：VS Code 菜单对照补位——三颗在册无门的命令补上鼠标门。
 *
 * 定罪（全量名册 100 颗/77 挂点 实抽对账）：VS Code 有三个常驻行的位置本产品空缺——
 *   ① 查看(View) 根首行「命令面板…」：本产品只有 Help▸命令面板（c12 补的），查看根没有；
 *   ② 编辑(Edit) 根「在文件中查找」(Ctrl+Shift+F)：search.focus 在册有键位、无菜单；
 *   ③ 转到(Go) 根「转到文件…」(Ctrl+P)：workbench.paletteFiles 在册有键位、无菜单。
 * 鼠标党（学生/课件场景不记键位）在菜单面摸不到这三个入口。
 *
 * 机制：menu 原为**单点**（一根菜单一个位）。命令面板要同时在 查看 与 帮助，不得复制定义
 * （id 是键位/palette/冲突裁决的主键——复制＝一命令两真源）。故加 `menuAlso` 多点挂载，
 * 投影按 group 各取对位那份（order/separatorBefore 都吃本根那份）。
 *
 * 钉：
 *  ① menuAlso 机制在册（类型字段＋menuPlacementOf 导出＋menuDefs/menuProjections 全走对位）；
 *  ② 查看根首行＝「命令面板」，且 ▶ 仍留在 Help15（c12 承诺⛔ 挪走）；
 *  ③ 编辑根「在文件中查找」位次 32（替换 31 之后）＋键位窗 Ctrl+Shift+F；
 *  ④ 转到根「转到文件」位次 19（前进 11 之后、转到符号 20 之前）＋键位窗 Ctrl+P；
 *  ⑤ ⛔ 复制定义：两 id 各只一份；
 *  ⑥ 八根 row 账 80 颗（77＋3 个新挂点）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  registerCommands, resetCommandsForTest, menuProjections, menuPlacementOf, allCommands, type CommandContext,
} from '../../src/app/commands/registry';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

function ctx(): CommandContext {
  return {
    projectRoot: '/x', sideOpen: false, auxOpen: false, panelOpen: false,
    sideView: 'explorer', zenMode: false, breadcrumbsOn: () => true,
  } as CommandContext;
}
const labels = (g: never) => menuProjections(g, ctx()).filter((x) => !x.separator).map((x) => x.label);

describe('R667c（c25）：菜单对照三补位', () => {
  it('① menuAlso 机制在册——多点挂载走对位投影（⛔ 第二份投影链）', () => {
    const r = read('src/app/commands/registry.ts');
    expect(r, '① CommandDef 多点字段').toContain('menuAlso?: readonly MenuPlacement[];');
    expect(r, '① 对位解析导出').toContain('export function menuPlacementOf(');
    expect(r, '① menuDefs 走对位').toContain('filter((d) => menuPlacementOf(d, group) !== undefined && isEnabled(d, ctx))');
    expect(r, '① 排序走对位').toContain('menuPlacementOf(a, group)?.order ?? 0');
    expect(r, '① 分节线走对位').toContain('menuPlacementOf(d, group)?.separatorBefore');
  });

  it('② 查看根首行＝命令面板；Help15 仍在（c12 承诺⛔ 挪走）', () => {
    registerCommands(IDE_COMMANDS);
    expect(labels('view' as never)[0], '② 查看首行').toBe('命令面板');
    const help = labels('help' as never);
    expect(help, '② Help 仍列命令面板').toContain('命令面板');
    const d = allCommands().find((x) => x.id === 'workbench.paletteCommands')!;
    expect(menuPlacementOf(d, 'help')?.order, '② Help 位 15 原样').toBe(15);
    expect(menuPlacementOf(d, 'view')?.order, '② 查看位 5（10 资源管理器之前）').toBe(5);
    resetCommandsForTest();
  });

  it('③ 编辑根「在文件中查找」＝替换之后、键位窗 Ctrl+Shift+F', () => {
    registerCommands(IDE_COMMANDS);
    const rows = menuProjections('edit' as never, ctx());
    const flat = rows.filter((x) => !x.separator);
    expect(flat.map((x) => x.label).slice(-2), '③ 末两行').toEqual(['替换', '在文件中查找']);
    expect(flat[flat.length - 1].accelerator, '③ 键位窗').toBe('Ctrl+Shift+F');
    resetCommandsForTest();
  });

  it('④ 转到根「转到文件」＝前进之后、转到符号之前、键位窗 Ctrl+P', () => {
    registerCommands(IDE_COMMANDS);
    const flat = menuProjections('go' as never, ctx()).filter((x) => !x.separator);
    const idx = flat.findIndex((x) => x.label === '转到文件');
    expect(idx, '④ 在册').toBeGreaterThan(-1);
    expect(flat[idx - 1].label, '④ 前一行').toBe('前进');
    expect(flat[idx + 1].label, '④ 后一行').toBe('转到符号…');
    expect(flat[idx].accelerator, '④ 键位窗').toBe('Ctrl+P');
    resetCommandsForTest();
  });

  it('⑤ ⛔ 复制定义——两 id 各只一份（多挂点靠 menuAlso，⛔ 造第二主人）', () => {
    const src = read('src/app/commands/definitions.ts');
    for (const id of ['workbench.paletteCommands', 'workbench.paletteFiles']) {
      expect(src.split(`id: '${id}'`).length - 1, `⑤ ${id} 定义份数`).toBe(1);
    }
  });

  it('⑥ 八根 row 账＝80 颗（c25 实读：77＋3 个新挂点）', () => {
    registerCommands(IDE_COMMANDS);
    let total = 0;
    for (const g of ['file', 'edit', 'selection', 'view', 'go', 'run', 'terminal', 'help']) {
      total += menuProjections(g as never, ctx()).filter((x) => !x.separator).length;
    }
    expect(total, '⑥ 八根合计 row').toBe(80);
    resetCommandsForTest();
  });
});
