/**
 * R666w（c20）：Run 根导出族三颗——画布导出从「右键/工具条/palette 可达」补齐菜单面。
 * 普查余账：canvas.exportSvg/exportJson/exportNetlist 系学生日常交付流（画图→导 SVG 交作业），
 * 菜单栏失踪＝鼠标党摸不到正门；bindings.audit＝调面向⛔ 入菜单（反钉守形）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { registerCommands, resetCommandsForTest, menuDefs, type CommandContext } from '../../src/app/commands/registry';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';

const noCtx = {} as CommandContext;

afterEach(() => resetCommandsForTest());

describe('R666w（c20）：Run 根导出族三钉', () => {
  it('① 导出三颗 run30sep/31/32 连排（分节线隔仿真段）', () => {
    registerCommands(IDE_COMMANDS);
    const ids = menuDefs('run', noCtx).map((d) => d.id);
    expect(ids, '① 三颗入列').toEqual(expect.arrayContaining(['canvas.exportSvg', 'canvas.exportJson', 'canvas.exportNetlist']));
    const i = ids.indexOf('canvas.exportSvg');
    expect(ids.slice(i, i + 3), '① 连排序').toEqual(['canvas.exportSvg', 'canvas.exportJson', 'canvas.exportNetlist']);
    expect(i, '① 排 simStep(run21) 后').toBeGreaterThan(ids.indexOf('canvas.simStep'));
  });

  it('② 臂腿照旧真（canvasCmd 单通道一字未动）', () => {
    for (const cmd of ['exportSvg', 'exportJson', 'exportNetlist']) {
      const def = IDE_COMMANDS.find((x) => x.id === `canvas.${cmd}`);
      expect(def, `② ${cmd} 在册`).toBeTruthy();
      let hit = '';
      def!.run({ canvasCmd: (c: string) => { hit = c; } } as never);
      expect(hit, `② ${cmd} 走 canvasCmd`).toBe(cmd);
    }
  });

  it('③ bindings.audit＝调面向 ⛔ 误入菜单（本批裁决守形）', () => {
    registerCommands(IDE_COMMANDS);
    for (const g of ['run', 'file', 'view', 'help'] as const) {
      expect(menuDefs(g, noCtx).some((d) => d.id === 'bindings.audit'), `③ ${g} 根⛔ audit`).toBe(false);
    }
  });
});
