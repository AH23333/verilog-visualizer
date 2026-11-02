/**
 * R381／#202：命令面板＋文件快开（VS Code 招牌件）——cmdk 1.1（Radix 系，账本 R359 预定的库）。
 *
 * 为什么有这颗文件：command center 自 R359 起是死的 div（title 自认「P1 接入 cmdk 后可用」）——
 * 用户北极星＝「仿制 VS Code 装上扩展后的效果」，命令面板是 VS Code 的招牌交互，⛔ 再死一版。
 *
 * 双模（VS Code 同款语义）：
 *   · commands 模（Ctrl+Shift+P）＝**只列真命令**（每颗 run 都接既有通道——⛔ 假菜单项，R359 在册教训）；
 *   · files 模（Ctrl+P）＝工程源码/文档清单快开（走 ideBus 既有四档，零新通道）。
 * Esc 关闭、上下导航、模糊过滤全由 cmdk 自带（⛔ 手搓键盘状态机）。
 */
import { Command } from 'cmdk';
import { t } from '../i18n';

/** 一颗可执行项：run 必须接既有真通道（⛔ 假动作）；keybinding 只作展示（真拦截在 IdeShell 全局键表）。 */
export interface PaletteItem {
  id: string;
  group: string;
  title: string;
  keybinding?: string;
  run: () => void;
}

export type PaletteMode = 'commands' | 'files';

/** 按分组聚合（cmdk 的 Group 要同名聚一颗；组序＝首现序——VS Code 的分组排序观感）。
 *  R421 测试面：从组件体提出成模块级纯函数（行为逐字不变），单测⛔ 起 DOM/cmdk 也能钉分组语义。 */
export function groupPaletteItems(items: PaletteItem[]): Array<{ name: string; items: PaletteItem[] }> {
  const groups: Array<{ name: string; items: PaletteItem[] }> = [];
  for (const item of items) {
    const g = groups.find((x) => x.name === item.group);
    if (g) g.items.push(item);
    else groups.push({ name: item.group, items: [item] });
  }
  return groups;
}

export default function CommandPalette(props: {
  open: boolean;
  mode: PaletteMode;
  commands: PaletteItem[];
  files: PaletteItem[];
  onClose: () => void;
}) {
  const items = props.mode === 'files' ? props.files : props.commands;
  const groups = groupPaletteItems(items);
  return (
    <Command.Dialog
      open={props.open}
      onOpenChange={(open) => { if (!open) props.onClose(); }}
      label={props.mode === 'files' ? t('转到文件') : t('命令面板')}
      className="vv-palette"
      data-workbench-palette={props.mode}
      loop
    >
      {/* 占位符随模换（VS Code 同款：> 开头＝命令、否则文件——这里由 mode 显式分） */}
      <Command.Input placeholder={props.mode === 'files' ? t('按名称转到文件…') : t('键入命令名…')} autoFocus />
      <Command.List>
        <Command.Empty>{t('没有匹配的项')}</Command.Empty>
        {groups.map((g) => (
          <Command.Group key={g.name} heading={g.name}>
            {g.items.map((item) => (
              <Command.Item
                key={item.id}
                value={`${item.group} ${item.title}`}
                onSelect={() => { props.onClose(); item.run(); }}
                data-workbench-palette-item={item.id}
              >
                <span className="vv-palette-title">{item.title}</span>
                {item.keybinding && <span className="vv-palette-kb">{item.keybinding}</span>}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
    </Command.Dialog>
  );
}
