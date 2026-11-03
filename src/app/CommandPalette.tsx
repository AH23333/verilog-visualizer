/**
 * R381／#202：命令面板＋文件快开（VS Code 招牌件）——cmdk 1.1（Radix 系，账本 R359 预定的库）。
 *
 * 为什么有这颗文件：command center 自 R359 起是死的 div（title 自认「P1 接入 cmdk 后可用」）——
 * 用户北极星＝「仿制 VS Code 装上扩展后的效果」，命令面板是 VS Code 的招牌交互，⛔ 再死一版。
 *
 * 双模（VS Code 同款语义）：
 *   · commands 模（Ctrl+Shift+P）＝**只列真命令**（每颗 run 都接既有通道——⛔ 假菜单项，R359 在册教训）；
 *   · files 模（Ctrl+P）＝真实文件树快开（批次②：数据源＝quickOpen 走树清单，走 ideBus 既有档，零新通道）。
 * Esc 关闭、上下导航由 cmdk 自带（⛔ 手搓键盘状态机）。
 *
 * 批次②改判（过滤/排序从 cmdk 缺省收回自家）：cmdk 缺省 filter 是子串打分、且每拍对**全部挂载项**
 * 重扫——与自家 fuzzyScore/MRU 无涉，大清单还⛔ 全量塞 DOM。现在：`shouldFilter={false}`＋受控
 * Input＋防抖（QUICKOPEN_DEBOUNCE_MS）＋`rankQuickOpenItems`（模糊+MRU+渲染预算 300）——
 * 每敲一键只重排已缓存清单的分数（⛔ 全量重扫 DOM/⛔ 重走树），挂载恒 ≤ 预算帽。
 * isChecked 上脸（勾态＝codicon-check，TitleBar 菜单同款手法——⛔ toggle 命令在面板里哑装不知道）。
 */
import { Command } from 'cmdk';
import { useEffect, useState } from 'react';
import { t } from '../i18n';
import { QUICKOPEN_DEBOUNCE_MS, QUICKOPEN_RENDER_CAP, rankQuickOpenItems } from './quickOpen';

/** 一颗可执行项：run 必须接既有真通道（⛔ 假动作）；keybinding 只作展示（真拦截在 IdeShell 全局键表）。 */
export interface PaletteItem {
  id: string;
  group: string;
  title: string;
  keybinding?: string;
  /** toggle 类命令的勾态（registry.isChecked 投影——palette 呈现的真数据）。 */
  checked?: boolean;
  /** MRU 权重（数据源侧烘好；rank 与 fuzzyScore 同池——见 quickOpen.ts）。 */
  weight?: number;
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
  /** 截断/盘点中的诚实话（数据源侧按 truncatedReason 组句——⛔ 面板装完整）。 */
  notice?: string;
  onClose: () => void;
}) {
  // 受控查询＋防抖落定值：敲键只动 query，rank 吃 settled（每 120ms 才真重排一次）。
  const [query, setQuery] = useState('');
  const [settled, setSettled] = useState('');
  useEffect(() => {
    if (!props.open) { setQuery(''); setSettled(''); return; }
    const h = setTimeout(() => setSettled(query), QUICKOPEN_DEBOUNCE_MS);
    return () => clearTimeout(h);
  }, [query, props.open]);
  const items = props.mode === 'files' ? props.files : props.commands;
  const ranked = rankQuickOpenItems(items, settled, QUICKOPEN_RENDER_CAP);
  const groups = groupPaletteItems(ranked);
  return (
    <Command.Dialog
      open={props.open}
      onOpenChange={(open) => { if (!open) props.onClose(); }}
      label={props.mode === 'files' ? t('转到文件') : t('命令面板')}
      className="vv-palette"
      data-workbench-palette={props.mode}
      shouldFilter={false}
      loop
    >
      {/* 占位符随模换（VS Code 同款：> 开头＝命令、否则文件——这里由 mode 显式分） */}
      <Command.Input value={query} onValueChange={setQuery} placeholder={props.mode === 'files' ? t('按名称转到文件…') : t('键入命令名…')} autoFocus />
      <Command.List>
        <Command.Empty>{t('没有匹配的项')}</Command.Empty>
        {groups.map((g) => (
          <Command.Group key={g.name} heading={g.name}>
            {g.items.map((item) => (
              <Command.Item
                key={item.id}
                value={item.id}
                onSelect={() => { props.onClose(); item.run(); }}
                data-workbench-palette-item={item.id}
                {...(item.checked ? { 'data-workbench-palette-checked': 'true' } : {})}
              >
                {/* 勾态槽恒挂载（VS Code 菜单同款占位法——⛔ 勾不勾两行文字错位）。 */}
                <span className={'vv-palette-check' + (item.checked ? ' codicon codicon-check' : '')} aria-hidden="true" />
                <span className="vv-palette-title">{item.title}</span>
                {item.keybinding && <span className="vv-palette-kb">{item.keybinding}</span>}
              </Command.Item>
            ))}
          </Command.Group>
        ))}
      </Command.List>
      {props.notice && <div className="vv-palette-notice" data-workbench-quickopen-notice>{props.notice}</div>}
    </Command.Dialog>
  );
}
