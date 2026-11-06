/**
 * UI 拉齐批 B9：「键盘快捷键」面板（dockview 一格——VS Code Keyboard Shortcuts 编辑器形的只读版）。
 *
 * 壳薄脑厚：行投影/搜索过滤住 keybindingsPage.ts（纯逻辑可单测），本组件只管输入框与表渲染。
 * 数据链＝allCommands() 注册表现读（命令注册在 boot 期 ensureCommandsRegistered——本格打开时必已在册）；
 * 语言换档走入口根 LocaleLive 整树重渲染（t() 渲染期当次翻译，⛔ 本组件再订阅）。
 *
 * 只读诚实脸：VS Code 原页能双击改绑定，本页**只读**（自定义键位是另一块——键位真源要升成
 * 「静态表＋用户覆盖层」才有得改），页头明说，⛔ 摆假编辑动作。
 */
import { useMemo, useState } from 'react';
import type { IDockviewPanelProps } from 'dockview-react';
import { t } from '../i18n';
import { currentPlatform } from './commands/keybindings';
import { filterKeybindings, projectKeybindings } from './keybindingsPage';
// B30：复制命令 ID（写板复用 ExplorerOps 同一颗〔B5a 先例〕——⛔ 第二份 clipboard 写法）。
import { copyText } from './ExplorerOps';
import { showNotice } from './notice';

/** 宿主那句失败串原样上屏（ExplorerOps why 同款——裁 160）。 */
const why = (e: unknown): string => String((e as Error)?.message || e).slice(0, 160);

export default function KeybindingsView(_props: IDockviewPanelProps) {
  const [query, setQuery] = useState('');
  // 行＝渲染期现算（命令表 boot 后只读，⛔ 缓存出第二颗真源；useMemo 只挡同渲染期重算）。
  const platform = useMemo(() => currentPlatform(), []);
  const rows = useMemo(() => filterKeybindings(projectKeybindings(platform), query), [platform, query]);
  return (
    <div className="ide-kb" data-workbench-keybindings>
      <div className="ide-kb-head">
        <input
          className="ide-kb-search"
          data-workbench-keybindings-search
          type="text"
          value={query}
          placeholder={t('按名称或键位搜索快捷键')}
          aria-label={t('按名称或键位搜索快捷键')}
          onChange={(e) => setQuery(e.target.value)}
        />
        <p className="ide-kb-note">{t('只读视图——自定义键位暂不支持。')}</p>
      </div>
      <div className="ide-kb-body">
        <table className="ide-kb-table">
          <thead>
            <tr>
              <th className="ide-kb-col-title">{t('命令')}</th>
              <th className="ide-kb-col-keys">{t('键位')}</th>
              <th className="ide-kb-col-when">{t('何时')}</th>
              <th className="ide-kb-col-cat">{t('类别')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-workbench-keybindings-row>
                <td className="ide-kb-col-title" title={r.id}>
                  {r.title}
                  {/* B30：复制命令 ID（VS Code 快捷键页右键「Copy Command ID」的行内面——hover 显钮；
                      成功静默〔VS Code 同款〕，写板失败照实说〔⛔ 装成功〕）。 */}
                  <button type="button" className="ide-kb-copy" data-workbench-keybindings-copy
                    title={t('复制命令 ID（{id}）', { id: r.id })}
                    aria-label={t('复制命令 ID（{id}）', { id: r.id })}
                    onClick={() => { void copyText(r.id).catch((e) => showNotice(t('没能写进剪贴板：') + why(e), { severity: 'error' })); }}>
                    <span className="codicon codicon-copy" />
                  </button>
                </td>
                <td className="ide-kb-col-keys">{r.keys && <kbd>{r.keys}</kbd>}</td>
                <td className="ide-kb-col-when">{r.when}</td>
                <td className="ide-kb-col-cat">{r.category}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td className="ide-kb-empty" colSpan={4}>{t('没有匹配的快捷键。')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
