/**
 * R666l（c9・IDE 基线）：View 根补位——外观缩放三颗＋编辑器布局八颗。
 *
 * 定罪（c7 同族病・第三轮对照）：View 根在册十三颗（外观区/面板/主题/zen/面包屑），但
 * window.zoomIn/zoomOut/zoomReset（Mod+=/−/0）、editor.splitRight（Mod+\）/splitDown、
 * workbench.focusGroup1/2/3（Mod+1/2/3）、editor.moveToNextGroup/moveToPreviousGroup
 * ——十颗键全在册却菜单面失踪。VS Code 基线＝View 根有「编辑器布局」与「外观缩放」段；
 * 课件用户不懂键位＝分栏/聚焦/缩放菜单上摸不到。
 *
 * 钉面：
 *  ① 缩放三颗落 view 70-72（70 分节线＝VS Code Appearance Zoom 组形）；
 *  ② 布局八颗落 view 60-66（60 分节线＝Editor Layout 组形）；
 *  ③ ⛔ 假菜单项——十颗执行臂引现成 ctx 方法（键/palette/菜单同通道）；
 *  ④ 键位声明随位不漂（zoom 三颗 Mod 系・focusGroup Mod+1/2/3・splitRight Mod+\）；
 *  ⑤ 全名册 view 组 order 零重号（排序主人账——两颗挤同位＝菜单序说谎）；
 *  ⑥ 词面撞账：「放大/缩小」与画布右键菜单同词＝不同处所按现状记账（⛔ 本批改名渗palette 钉）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const d = read('src/app/commands/definitions.ts');
const at = (id: string) => d.slice(d.indexOf(`id: '${id}'`));

describe('R666l（c9）：View 根十颗补位钉', () => {
  it('① 外观缩放三颗落位（70 分节＝组形）', () => {
    expect(at('window.zoomIn').slice(0, 360), '① zoomIn→view70 分节').toContain("menu: { group: 'view', order: 70, separatorBefore: true }");
    expect(at('window.zoomOut').slice(0, 360), '① zoomOut→view71').toContain("menu: { group: 'view', order: 71 }");
    expect(at('window.zoomReset').slice(0, 360), '① zoomReset→view72').toContain("menu: { group: 'view', order: 72 }");
  });

  it('② 编辑器布局八颗落位（60 分节＝组形）', () => {
    expect(at('editor.splitRight').slice(0, 380), '② splitRight→view60 分节').toContain("menu: { group: 'view', order: 60, separatorBefore: true }");
    expect(at('editor.splitDown').slice(0, 380), '② splitDown→view61').toContain("menu: { group: 'view', order: 61 }");
    for (const [n, order] of [[1, 62], [2, 63], [3, 64]] as const) {
      expect(at(`workbench.focusGroup${n}`).slice(0, 380), `② focusGroup${n}→view${order}`).toContain(`menu: { group: 'view', order: ${order} }`);
    }
    expect(at('editor.moveToNextGroup').slice(0, 380), '② moveNext→view65').toContain("menu: { group: 'view', order: 65 }");
    expect(at('editor.moveToPreviousGroup').slice(0, 380), '② movePrev→view66').toContain("menu: { group: 'view', order: 66 }");
  });

  it('③ ⛔ 假菜单项——执行臂全引现成 ctx 方法', () => {
    for (const [id, call] of [
      ['window.zoomIn', 'ctx.windowZoomIn()'], ['window.zoomOut', 'ctx.windowZoomOut()'], ['window.zoomReset', 'ctx.windowZoomReset()'],
      ['editor.splitRight', "ctx.splitEditor('right')"], ['editor.splitDown', "ctx.splitEditor('down')"],
      ['workbench.focusGroup1', 'ctx.focusGroup(1)'], ['workbench.focusGroup2', 'ctx.focusGroup(2)'], ['workbench.focusGroup3', 'ctx.focusGroup(3)'],
      ['editor.moveToNextGroup', "ctx.moveActivePanel('right')"], ['editor.moveToPreviousGroup', "ctx.moveActivePanel('left')"],
    ]) {
      expect(d, `③ ${id} 臂＝${call}`).toContain(call);
    }
  });

  it('④ 键位声明随位不漂', () => {
    expect(d, '④ zoomIn Mod+=').toContain("keybinding: { base: 'Mod+=' }");
    expect(d, '④ zoomOut Mod+-').toContain("keybinding: { base: 'Mod+-' }");
    expect(d, '④ zoomReset Mod+0').toContain("keybinding: { base: 'Mod+0' }");
    expect(d, '④ splitRight Mod+\\').toContain("keybinding: { base: 'Mod+\\\\' }");
    expect(d, '④ focusGroup1 Mod+1').toContain("keybinding: { base: 'Mod+1' }");
  });

  it('⑤ 全名册 view 组 order 零重号', () => {
    const orders = IDE_COMMANDS
      .filter((c) => c.menu?.group === 'view')
      .map((c) => c.menu?.order ?? -1);
    expect(orders.length, '⑤ view 组颗数（13 旧＋10 新＋R666v 外观五颗）').toBe(28);
    const dup = orders.filter((v, i) => orders.indexOf(v) !== i);
    expect(dup, `⑤ 重号：${dup.join(',')}`).toEqual([]);
  });

  it('⑥ 词面撞账入册——zoom 三颗题名字面照旧（⛔ 本批改名・账在注里）', () => {
    const zoomTitles = ['window.zoomIn', 'window.zoomOut', 'window.zoomReset'].map((id) => at(id).slice(0, 200));
    expect(zoomTitles.every((b) => /title: \(\) => t\('(放大|缩小|重置缩放)'\)/.test(b)), '⑥ 题名零漂').toBe(true);
  });
});
