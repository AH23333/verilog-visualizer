/**
 * R666v（c19）：View▸Appearance 五颗＋Go▸Problems 两颗入菜单（普查定罪批）。
 * 普查：九十七颗名册×菜单位覆盖全扫＝33 无位颗逐颗判——26 颗按域设计/hidden 内件无罪，
 * 7 颗定罪＝VS Code 标配菜单面失踪（外观族住 View▸Appearance、问题跳转住 Go▸Problems）。
 * 纪律：外观 toggle 的 checked 态读数臂不在册＝⛔ 假勾（菜单行照实无形，state-reader 另批）；
 * nextProblem/prevProblem scope:'local' 直呼入菜单＝c10 editor.save 同案（菜单不吃全局键路）。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registerCommands, resetCommandsForTest, menuDefs, type CommandContext } from '../../src/app/commands/registry';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';

const ROOT = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const noCtx = {} as CommandContext;

afterEach(() => resetCommandsForTest());

describe('R666v（c19）：外观五颗＋问题两颗四钉', () => {
  it('① view 组Appearance 族落位（52-56 升序紧跟主题组）', () => {
    registerCommands(IDE_COMMANDS);
    const ids = menuDefs('view', noCtx).map((d) => d.id);
    for (const want of ['editor.toggleWordWrap', 'editor.toggleMinimap', 'editor.toggleIndentGuides', 'editor.toggleStickyScroll', 'editor.toggleRenderWhitespace']) {
      expect(ids, `① ${want} 入列`).toContain(want);
    }
    const i = ids.indexOf('editor.toggleWordWrap');
    expect(ids.slice(i, i + 5), '① 五颗连续升序').toEqual([
      'editor.toggleWordWrap', 'editor.toggleMinimap', 'editor.toggleIndentGuides', 'editor.toggleStickyScroll', 'editor.toggleRenderWhitespace',
    ]);
    expect(ids.indexOf('editor.colorTheme') < i, '① 排主题组后').toBe(true);
  });

  it('② go 组 Problems 族（50sep/51・F8 链）', () => {
    registerCommands(IDE_COMMANDS);
    const ids = menuDefs('go', noCtx).map((d) => d.id);
    expect(ids, '② 下一问题入列').toContain('editor.nextProblem');
    expect(ids, '② 上一问题入列').toContain('editor.prevProblem');
    const d = read('src/app/commands/definitions.ts');
    expect(d, '② nextProblem sep 起组').toContain("menu: { group: 'go', order: 50, separatorBefore: true }");
  });

  it('③ 臂照旧真（toggle 腿/runEditorAction 腿一字未动）', () => {
    const d = read('src/app/commands/definitions.ts');
    for (const arm of ['ctx.toggleWordWrap()', 'ctx.toggleMinimap()', 'ctx.toggleIndentGuides()', 'ctx.toggleStickyScroll()', 'ctx.toggleRenderWhitespace()', "ctx.runEditorAction('editor.action.marker.next", "ctx.runEditorAction('editor.action.marker.prev"]) {
      expect(d, `③ ${arm}`).toContain(arm);
    }
  });

  it('④ ⛔ 假勾（c22 订正：外观五颗 checked 按在册预告转正挂臂，Problems 两颗照旧零形）', () => {
    for (const id of ['editor.toggleWordWrap', 'editor.toggleMinimap', 'editor.toggleIndentGuides', 'editor.toggleStickyScroll', 'editor.toggleRenderWhitespace']) {
      const def = IDE_COMMANDS.find((x) => x.id === id);
      expect(def?.isChecked, `④ ${id} checked 臂在册`).toBeTypeOf('function');
    }
    for (const id of ['editor.nextProblem', 'editor.prevProblem']) {
      const def = IDE_COMMANDS.find((x) => x.id === id);
      expect(def?.isChecked, `④ ${id} ⛔ 无读数臂的假勾`).toBeUndefined();
    }
  });
});
