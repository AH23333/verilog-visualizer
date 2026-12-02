/**
 * 批次 A1：命令注册表的壳侧门面（boot 注册幂等＋三处消费的投影：palette／菜单／键位解析）。
 *
 * 消费面：IdeShell（全局 keydown＋paletteCommands 数据源＋ctx）、TitleBar（两级菜单派生）。
 * 投影全在渲染期调（t() 当次翻译＋formatAccelerator 按平台格式化）——⛔ 模块装载期冻结译文。
 */
import type { PaletteItem } from '../CommandPalette';
import {
  type CommandContext, type MenuProjection, type MenuGroup,
  registerCommands, listVisible, menuProjections, runCommand, getCommand,
} from './registry';
import { type Platform, currentPlatform, formatAccelerator, type KeyBindingSpec } from './keybindings';
// B63：用户键位覆盖层台账（⛔ 环——userKeymap 只引 keybindings 纯件）。
import { readUserKeymap } from '../userKeymap';
// B78：命令 MRU 读账与加分（记账点在 registry.runCommand——三路口径唯一）。
import { readCmdMru, cmdMruWeight } from '../paletteMru';
import { IDE_COMMANDS } from './definitions';

let booted = false;
/** boot 注册（幂等——StrictMode 双挂/重复 import 都 no-op；真重复 id 在首次注册已按纪律抛）。 */
export function ensureCommandsRegistered(): void {
  if (booted) return;
  registerCommands(IDE_COMMANDS);
  booted = true;
}

/** palette 数据源投影：可见命令 → PaletteItem（分组名/标题已翻译，键位按平台格式化；
 *  批次②：isChecked 也上 palette 脸——勾态⛔ 只住菜单，面板里 toggle 命令同款呈现〔VS Code 行为〕）。
 *  B63：键位显示＝生效串（用户覆盖赢默认——palette 写的与全局处理器拦的同一幅面孔⛔ 两幅）。
 *  B78：weight 烘命令 MRU（空查询＝最近使用排前；非空＝温和抬手〔mruWeight 纪律〕）。 */
export function toPaletteItems(ctx: CommandContext, platform: Platform = currentPlatform()): PaletteItem[] {
  const overrides = readUserKeymap();
  const mru = readCmdMru();
  return listVisible(ctx).map((d) => {
    const acc: KeyBindingSpec | null = overrides[d.id] !== undefined
      ? { base: overrides[d.id] }   // 覆盖串（'Mod+X' 形——包成 spec 与默认同路格式化）
      : (d.keybinding ?? null);
    return {
      id: d.id,
      group: d.category(),
      title: d.title(),
      ...(acc !== null ? { keybinding: formatAccelerator(acc, platform) } : {}),
      ...(d.isChecked ? { checked: d.isChecked(ctx) } : {}),
      weight: cmdMruWeight(d.id, mru),
      // 审查修：收敛 runCommand——run 抛异常统一 catch＋error notice（⛔ 直调 d.run 裸奔）。
      run: () => runCommand(d.id, ctx),
    };
  });
}

/** R532·U9：单命令键帽投影（空编辑区引导层四颗键帽——⛔ 手写 'Ctrl+P' 平台串〔mac 上 Ctrl 假脸〕）。
 *  默认键位与用户覆盖同路解析（palette 写的与这里写的同一幅面孔——toPaletteItems 键位腿的单颗形），
 *  按平台格式化。命令查无/无键位＝null（消费端自兜）。 */
export function commandAcceleratorLabel(id: string, platform: Platform = currentPlatform()): string | null {
  const d = getCommand(id);
  if (!d) return null;
  const overrides = readUserKeymap();
  const acc: KeyBindingSpec | null = overrides[id] !== undefined ? { base: overrides[id] } : (d.keybinding ?? null);
  return acc !== null ? formatAccelerator(acc, platform) : null;
}

/** TitleBar 菜单投影（八根——R466 四颗・R666j（c7）扩满 file/edit/selection/view/go/run/terminal/help；
 *  勾态/分节线/when 过滤都在 registry 那颗纯函数里）。 */
export function toMenuEntries(group: MenuGroup, ctx: CommandContext, platform: Platform = currentPlatform()): MenuProjection[] {
  return menuProjections(group, ctx, platform);
}

export { currentPlatform, formatAccelerator };
export { resolveKeybinding, runCommand, getCommand, allCommands, detectConflicts, isEnabled } from './registry';
export type { CommandContext, CommandDef, MenuProjection } from './registry';
export type { KeyBindingSpec, Platform } from './keybindings';
