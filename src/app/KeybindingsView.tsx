/**
 * UI 拉齐批 B9/B63：「键盘快捷键」面板（dockview 一格——VS Code Keyboard Shortcuts 编辑器形）。
 *
 * 壳薄脑厚：行投影/搜索过滤住 keybindingsPage.ts（纯逻辑可单测）；键位真源＝静态表＋
 * **用户覆盖层**（userKeymap.ts 台账——runtime〔resolveKeybinding〕/palette/本页三处同一颗读，
 * ⛔ 三幅面孔）。B63 编辑流：
 *   · 改绑＝行尾铅笔 → 捕获态（「按下新键位，Esc 取消」——window keydown capture 相，
 *     acceleratorFromEvent 事件→串〔Esc/纯修饰＝未定〕）→ conflictsWith 有效集查撞
 *     （撞＝**拒绑报名字**〔⛔ 静默覆盖——父会话「绑同一键要提示」〕，留捕获态等下一颗键）
 *     → setKeybindingOverride 落档；
 *   · 恢复默认＝行尾 ⟲（覆盖行才画）＋页头「全部恢复默认」（有覆盖才画）；
 *   · scope:'local' 行＝铅笔上锁（Monaco 内建绑定族——真主人在 Monaco，改了显示说谎）。
 * 行刷新＝本地 tick 重投影（档在外壳改不了，⛔ 订阅——只有本页会写它）。
 */
import { Fragment, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { IDockviewPanelProps } from 'dockview-react';
import { t } from '../i18n';
import { currentPlatform, effectiveAccelerators } from './commands/keybindings';
import { imeComposing } from './keyboardGuards';
import { filterKeybindings, projectKeybindings } from './keybindingsPage';
// B63：用户覆盖层台账与编辑流纯件（⛔ 组件里再写捕获/冲突判据）。
import {
  readUserKeymap, setKeybindingOverride, clearKeybindingOverride, clearAllKeybindingOverrides,
  acceleratorFromEvent, conflictsWith, type KeymapEntry,
} from './userKeymap';
// B63：冲突提示报名字要拿标题（注册表 id→title——行投影同源）。
import { allCommands } from './commands/registry';
// B30：复制命令 ID（写板复用 ExplorerOps 同一颗〔B5a 先例〕——⛔ 第二份 clipboard 写法）。
import { copyText } from './ExplorerOps';
import { showNotice } from './notice';
import { errorText } from './errorText';

/**
 * 两副脸同一颗主人（F12／U11）：dockview 开格形（`props.api` 在场）与设置壳第九族嵌入形
 * （⛔ dockview props——SettingsPanel 直接把本组件嵌进右栏）都走这里，⛔ 第二张表。
 * 因此 props 全可选：只有开格形拿得到可见性/激活事件。
 *
 * R1041：设置壳嵌入形把搜索框提到设置页顶部（与其它设置页同形）——此时 `query`/
 * `onQueryChange` 由外壳受控传入、`hideSearch` 摘掉这里那颗重复框；开格形仍自持 state。
 */
type KeybindingsViewProps = Partial<IDockviewPanelProps> & {
  query?: string;
  onQueryChange?: (query: string) => void;
  hideSearch?: boolean;
};

export default function KeybindingsView(props: KeybindingsViewProps = {}) {
  const [localQuery, setLocalQuery] = useState('');
  const query = props.query !== undefined ? props.query : localQuery;
  const setQuery = props.onQueryChange ?? setLocalQuery;
  const [tick, bump] = useReducer((n: number) => n + 1, 0);
  const searchRef = useRef<HTMLInputElement>(null);
  const [captureFor, setCaptureFor] = useState<string | null>(null);
  const [captureErr, setCaptureErr] = useState<string | null>(null);
  // 行＝渲染期现算（命令表 boot 后只读，⛔ 缓存出第二颗真源；覆盖档现读〔tick 只挡同渲染期重算〕）。
  const platform = useMemo(() => currentPlatform(), []);
  const overrides = useMemo(() => {
    // tick 是失效令牌：覆盖档由外部写盘改，组件靠 bump 逼这次重读；回调里显式读一下，
    // 让 exhaustive-deps 看见它确实是输入（⛔ 为消警告删依赖＝改完键位不刷新）。
    void tick;
    return readUserKeymap();
  }, [tick]);
  const rows = useMemo(() => filterKeybindings(projectKeybindings(platform, overrides), query), [platform, overrides, query]);
  const titleOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of allCommands()) m.set(d.id, d.title());
    return (id: string) => m.get(id) ?? id;
  }, []);
  // 有效集（冲突检测入料——覆盖赢默认的**生效**键位〔mac 覆盖也按本平台折〕；⛔ 拿默认表撞已摘的键）。
  // 49-2：一颗命令可能同时挂主键与 also 次键（如命令面板 Mod+Shift+P / F1）——冲突账必须逐颗展开，
  // 只取 effectiveAccelerator（主键）会让 F1 这类次键漏检，页面接受一个运行时必撞的绑定。
  const effectiveEntries = useMemo<readonly KeymapEntry[]>(() => allCommands().flatMap((d) => {
    const accs = overrides[d.id] !== undefined
      ? [overrides[d.id]]
      : (d.keybinding ? effectiveAccelerators(d.keybinding, platform) : []);
    return accs.filter((acc) => acc !== '').map((acc) => ({ id: d.id, acc }));
  }), [overrides, platform]);
  const anyOverride = Object.keys(overrides).length > 0;

  // 捕获态键盘流（capture 相——抢先全局处理器〔它正要被改的键也会被拦〕；Esc 取消、纯修饰等下一颗）。
  useEffect(() => {
    if (captureFor === null) return;
    const onKey = (e: KeyboardEvent) => {
      // R667ms：捕获态若正赶上输入法组合，229/组合键会被 acceleratorFromEvent 记成怪键，
      // 连按 Esc 取消候选都会退出捕获；先让路，由输入法消化这一拍。
      if (imeComposing(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const acc = acceleratorFromEvent(e);
      if (acc === null) {
        if (e.key === 'Escape') { setCaptureFor(null); setCaptureErr(null); }
        return;   // 纯修饰键＝还没敲完（⛔ 把 'Control' 当键名存）
      }
      const conflicts = conflictsWith(effectiveEntries, acc, platform, captureFor);
      if (conflicts.length > 0) {
        setCaptureErr(t('与「{names}」冲突——换个键，或 Esc 取消。', { names: conflicts.map(titleOf).join('、') }));
        return;
      }
      const stored = setKeybindingOverride(captureFor, acc);
      if (stored === 'invalid') {
        setCaptureErr(t('这个键位没法用作快捷键'));
        return;
      }
      if (stored === 'unpersisted') {
        // 49-1：写盘失败⛔ 退捕获装成功；留原地并给可重试失败脸（缓存也未提交）。
        setCaptureErr(t('快捷键没有保存：本地存储写入失败，请检查存储权限后重试。'));
        return;
      }
      setCaptureFor(null);
      setCaptureErr(null);
      bump();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [captureFor, effectiveEntries, platform, titleOf]);

  // R667vj：捕获态只该吃「改绑这颗钮」之后的键。旧形点搜索框/别的钮不退出捕获——
  // 下一颗字母仍被 capture 抢去写成快捷键，搜索框一个字都打不进。指针落到捕获钮之外即退。
  useEffect(() => {
    if (captureFor === null) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('[data-kb-capturing]')) return;
      setCaptureFor(null);
      setCaptureErr(null);
    };
    document.addEventListener('pointerdown', onDown, true);
    return () => document.removeEventListener('pointerdown', onDown, true);
  }, [captureFor]);

  // R521（G11）：捕获态是 window 级 keydown capture（抢**所有**键）——dockview 把这张脸
  // 切到背景后它照样抢（别的 tab 敲键被吃、想改的那颗键死锁在看不见的脸上）。面板不可见
  // /失活即退捕获：切走 tab＝onDidVisibilityChange(false)；同组点到邻面板＝
  // onDidActiveChange(false)。点本页的改绑铅笔前必先激活本面板（mousedown 先于 click），
  // 没有误退窗口。退＝清捕获与错误提示（⛔ 留半张脸）。
  useEffect(() => {
    if (captureFor === null) return;
    const exit = () => { setCaptureFor(null); setCaptureErr(null); };
    // 开格形才有 api（面板藏/失焦＝退出捕获，⛔ 看不见时还在吃键）；设置壳嵌入形⛔ dockview 事件，
    // 切族即整棵卸载＝同一件事由 unmount 收（⛔ 为嵌入形再造一套可见性判据）。
    const api = props.api;
    if (!api) return;
    const dVis = api.onDidVisibilityChange((e) => { if (!e.isVisible) exit(); });
    const dAct = api.onDidActiveChange((e) => { if (!e.isActive) exit(); });
    return () => { dVis.dispose(); dAct.dispose(); };
  }, [captureFor, props.api]);

  return (
    <div className="ide-kb" data-workbench-keybindings>
      {(!props.hideSearch || anyOverride) && (
        <div className="ide-kb-head">
          {!props.hideSearch && (
            <input
              ref={searchRef}
              className="ide-kb-search"
              data-workbench-keybindings-search
              type="text"
              value={query}
              placeholder={t('按名称或键位搜索快捷键')}
              title={t('按名称或键位搜索快捷键')}
              aria-label={t('按名称或键位搜索快捷键')}
              onChange={(e) => setQuery(e.target.value)}
            />
          )}
          {/* B63：覆盖层在位才画全清钮（⛔ 恒挂装饰——没覆盖时它没有事做）。 */}
          {anyOverride && (
            <button type="button" className="ide-kb-reset-all" data-workbench-keybindings-reset-all
              title={t('全部恢复默认')}
              onClick={() => {
                // 49-1：全部恢复默认写不进＝不 bump、不装成功；给错误脸留在原页。
                // ⚠ 结果串非空（'unpersisted' 也是真值）——⛔ 用 !result 判断。
                if (clearAllKeybindingOverrides() === 'unpersisted') {
                  showNotice(t('快捷键没有保存：本地存储写入失败，请检查存储权限后重试。'), { severity: 'error' });
                  return;
                }
                setCaptureFor(null);
                bump();
                searchRef.current?.focus();
              }}>
              {t('全部恢复默认')}
            </button>
          )}
        </div>
      )}
      <div className="ide-kb-body" data-workbench-keybindings-body>
        <table className="ide-kb-table">
          <caption className="vv-sr-only">{t('快捷键')}</caption>
          <thead>
            <tr>
              <th scope="col" className="ide-kb-col-title">{t('命令')}</th>
              <th scope="col" className="ide-kb-col-keys">{t('键位')}</th>
              <th scope="col" className="ide-kb-col-when">{t('何时')}</th>
              <th scope="col" className="ide-kb-col-cat">{t('类别')}</th>
              <th scope="col" className="ide-kb-col-act"><span className="vv-sr-only">{t('操作')}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-workbench-keybindings-row {...(r.overridden ? { 'data-workbench-keybindings-overridden': 'true' } : {})}>
                <th scope="row" className="ide-kb-col-title" title={r.id} aria-label={r.title}>
                  {r.title}
                  {/* B30：复制命令 ID（VS Code 快捷键页右键「Copy Command ID」的行内面——hover 显钮；
                      成功静默〔VS Code 同款〕，写板失败照实说〔⛔ 装成功〕）。 */}
                  <button type="button" className="ide-kb-copy" data-workbench-keybindings-copy
                    title={t('复制命令 ID（{id}）', { id: r.id })}
                    aria-label={t('复制命令 ID（{id}）', { id: r.id })}
                    onClick={() => { void copyText(r.id).catch((e) => showNotice(t('没能写进剪贴板：{msg}', { msg: errorText(e) }), { severity: 'error' })); }}>
                    <span className="codicon codicon-copy" aria-hidden="true" />
                  </button>
                </th>
                <td className="ide-kb-col-keys">
                  {captureFor === r.id ? (
                    <span className="ide-kb-capture" data-workbench-keybindings-capture
                      role="status" aria-live={captureErr ? 'assertive' : 'polite'} aria-atomic="true">
                      {captureErr ?? t('按下新键位，Esc 取消')}
                    </span>
                  ) : (
                    r.keys && <kbd>{r.keys.split('+').map((part, i, all) => (
                      <Fragment key={i}>
                        {part}{i < all.length - 1 ? '+' : ''}{i < all.length - 1 ? <wbr /> : null}
                      </Fragment>
                    ))}</kbd>
                  )}
                </td>
                <td className="ide-kb-col-when">{r.when}</td>
                <td className="ide-kb-col-cat">{r.category}</td>
                <td className="ide-kb-col-act">
                  {/* B63：改绑铅笔（local 族上锁——Monaco 内建绑定，真主人在 Monaco〔⛔ 改显示说谎〕）。 */}
                  {r.rebindable ? (
                    <button type="button" className="ide-kb-edit" data-workbench-keybindings-edit
                      data-kb-capturing={captureFor === r.id ? '' : undefined}
                      title={t('改绑键位')}
                      aria-label={t('改绑键位：{title}', { title: r.title })}
                      onClick={() => { setCaptureFor(captureFor === r.id ? null : r.id); setCaptureErr(null); }}>
                      <span className="codicon codicon-edit" aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="ide-kb-lock" data-workbench-keybindings-lock role="img"
                      title={t('Monaco 内建绑定，不可改')} aria-label={t('Monaco 内建绑定，不可改')}>
                      <span className="codicon codicon-lock" aria-hidden="true" />
                    </span>
                  )}
                  {/* B63：恢复默认（覆盖行才画——⛔ 给默认行摆没效果的钮）。 */}
                  {r.overridden && (
                    <button type="button" className="ide-kb-edit" data-workbench-keybindings-reset
                      title={t('恢复默认键位')}
                      aria-label={t('恢复默认键位：{title}', { title: r.title })}
                      onClick={(e) => {
                        const editBtn = e.currentTarget.parentElement?.querySelector<HTMLButtonElement>('[data-workbench-keybindings-edit]');
                        // 49-1：单行恢复默认写不进＝保留覆盖行与捕获态，给错误脸；⛔ 假装已恢复。
                        if (clearKeybindingOverride(r.id) === 'unpersisted') {
                          showNotice(t('快捷键没有保存：本地存储写入失败，请检查存储权限后重试。'), { severity: 'error' });
                          editBtn?.focus();
                          return;
                        }
                        if (captureFor === r.id) setCaptureFor(null);
                        bump();
                        editBtn?.focus();
                      }}>
                      <span className="codicon codicon-discard" aria-hidden="true" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr><td className="ide-kb-empty" colSpan={5} role="status">{t('没有匹配的快捷键。')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
