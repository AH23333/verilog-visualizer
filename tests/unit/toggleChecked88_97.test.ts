/** 88-1／97-1：R666y 勾态族两颗漏颗——列选择模式与切换终端的菜单勾态。
 *  @vitest-environment node */
import { afterEach, describe, expect, it } from 'vitest';
import { IDE_COMMANDS } from '../../src/app/commands/definitions';
import { menuDefs, registerCommands, resetCommandsForTest, type CommandContext } from '../../src/app/commands/registry';

function ctx(over: Partial<CommandContext>): CommandContext {
  return {
    projectRoot: '/x', sideOpen: false, auxOpen: false, panelOpen: false,
    sideView: 'explorer', zenMode: false, breadcrumbsOn: () => true,
    ...over,
  } as CommandContext;
}

function checked(group: 'selection' | 'view', id: string, over: Partial<CommandContext>): boolean | undefined {
  const c = ctx(over);
  return menuDefs(group, c).find((d) => d.id === id)?.isChecked?.(c);
}

afterEach(() => resetCommandsForTest());

describe('88-1／97-1 勾态族补漏颗', () => {
  it('列选择模式：读数臂在场＝菜单勾；缺席/关＝不勾', () => {
    registerCommands(IDE_COMMANDS);
    expect(checked('selection', 'editor.toggleColumnSelection', { columnSelectionOn: () => true })).toBe(true);
    expect(checked('selection', 'editor.toggleColumnSelection', { columnSelectionOn: () => false })).toBe(false);
    expect(checked('selection', 'editor.toggleColumnSelection', {}), '读数臂缺席＝不假勾').toBe(false);
  });

  it('切换终端：只有面板开且停在 terminal tab 才勾（问题/输出 tab ⛔ 冒充）', () => {
    registerCommands(IDE_COMMANDS);
    expect(checked('view', 'workbench.toggleTerminal', { panelOpen: true, terminalOpen: true })).toBe(true);
    expect(checked('view', 'workbench.toggleTerminal', { panelOpen: true, terminalOpen: false })).toBe(false);
    expect(checked('view', 'workbench.toggleTerminal', { panelOpen: true })).toBe(false);
    expect(checked('view', 'workbench.toggleTerminal', { panelOpen: false, terminalOpen: true })).toBe(false);
  });
});
