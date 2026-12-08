/**
 * R422 脏标签关闭守卫：关闭带未保存改动（标题 `● ` 前缀）的格前弹三选确认
 * （保存并关闭／不保存关闭／取消），⛔ 静默丢数据。
 *
 * 为什么不是 dockview 的 onWillClosePanel（工单原设想）：dockview 8.8.0 dist 实读——
 *   · DockviewPanelApi 只有 onDidAdd/onDidRemove/onDidChangeTitle 等事后事件，⛔ 任何
 *     可取消的 WillClose；DockviewComponent 有 onWillMutateLayout（事后通知、不带 panel、不可拦）。
 *   · 默认 tab 的 ×＝`.dv-default-tab-action` 上的 click 监听（bundle：`if (ev.defaultPrevented)
 *     return; params.api.close()`），tab 条键盘 Delete/Backspace 走 _closeTab → panel.api.close()。
 *   ⇒ 唯一拦截点＝宿主容器**捕获层**（先于目标自身监听触发）：脏格 preventDefault＋
 *     stopPropagation 后转本守卫；干净格原样放行（⛔ 自写第二套关格——收口仍是 dockview api.close()）。
 *
 * 脏真源：IdeShell SourcePanel 的 syncDirtyTitle（model.getVersionId() vs savedVersionIdRef）
 *   投到标题的 `● ` 前缀——本守卫读那颗投影，⛔ 另立第二份脏账。
 * 保存路径：逐字复用现成 Ctrl+S（window keydown 主人＝SourcePanel 自己）——focus 该格后派
 *   合成 Ctrl+S，轮询标题 ● 消失即落盘完成（⛔ 绕过保存账直写盘；保存不成＝不关＋如实报）。
 * 批量关闭（关闭全部/右侧/其他）：脏格逐个弹（一颗一 dialog），取消/保存失败＝中止整批
 *   （VS Code 语义：Cancel 停掉整个关闭操作），干净格直关不弹。
 */
import type { DockviewApi, IDockviewPanel } from 'dockview-react';
import { t } from '../i18n';
import { showNotice } from './notice';
import { claimEsc, escBelongsTo, releaseEsc } from './keyboardGuards';
// 批次④：与 quickInput 模态互斥——外部改动三选一（showPick，z2100）与本守卫 dialog（z40000）
// 同时出＝用户被夹住（焦点互抢、底下那张看不见还得答）。守卫侧两条腿：开自己前先等 quickInput 空闲；
// 合成 Ctrl+S 的等待轮询在用户正对着冲突框做决定时⛔ 计超时（误报「没能保存」）。
import { getActiveRequest, subscribeQuickInput } from './quickInput/quickInputService';
import { docPanelDirty, saveDocPanel } from './docDirty';

/** 脏真源在标题上的投影前缀（SourcePanel syncDirtyTitle 写、本守卫读）。 */
const DIRTY_MARK = '● ';
/** R667va：关闭守卫的 Esc 台账 id——dialogQueue 串行，屏上至多一颗。 */
const CLOSE_GUARD_ESC_ID = 'ide-close-guard';

export type CloseChoice = 'save' | 'discard' | 'cancel';
/** 收口执行器：调用方给（TabMenu 用 api.getPanel 重查防 dialog 等待期间格已变形），缺省＝dockview 直关。 */
export type CloseExecutor = (panel: IDockviewPanel) => void;

/** 该格是否有未保存改动（读标题 `● ` 投影——真源见文件头；UI-PENDING-61-2：
 *  壳内 `.djs` 文档格没有 Monaco model，脏态由 DocPanel 在 docDirty 登记）。 */
export function isDirtyPanel(panel: IDockviewPanel): boolean {
  return (panel.api.title ?? '').startsWith(DIRTY_MARK) || docPanelDirty(panel.id);
}

function panelName(panel: IDockviewPanel): string {
  // 审查顺带修：只剥**前缀**脏标记——⛔ 不限位 replace：文件名合法含「● 」时显示名被错咬。
  const title = panel.api.title ?? panel.id;
  return title.startsWith(DIRTY_MARK) ? title.slice(DIRTY_MARK.length) : title;
}

// ── 三选 dialog（纯 DOM 命令式——守卫被 dockview 捕获层与 TabMenu 两处复用，
//    ⛔ 走 React state 往返；皮与 approvalClient/statusDock 同族：内联样式＋--ide-* 令牌带回落）──

let dialogQueue: Promise<unknown> = Promise.resolve();
// 批次④：本守卫 dialog 在场标志（消费端＝IdeShell 的 watch 对账腿——它开着时⛔ 再摆三选一）。
let dialogVisible = false;
export function isCloseGuardDialogOpen(): boolean { return dialogVisible; }

/** quickInput 队列空闲才放行（队首结算后 getActiveRequest 回 null＝下一颗也没排着）。
 *  审查 C2：加超时兜底——旧形只等订阅通知，队首若因渲染面异常永不结算（QuickInputLayer 没挂上/
 *  崩了），这颗 Promise 永挂 ⇒ dialogQueue 卡死 ⇒ **后续所有脏格关闭守卫静默失效**（点 × 没反应）。
 *  交回 false＝等到超时也没空闲（调用方继续流程并如实告知——关闭守卫的职责是保数据，
 *  不是陪一颗死框永远等下去）。 */
const QUICK_INPUT_IDLE_TIMEOUT_MS = 30_000;
export function whenQuickInputIdle(timeoutMs: number = QUICK_INPUT_IDLE_TIMEOUT_MS): Promise<boolean> {
  if (!getActiveRequest()) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    const un = subscribeQuickInput(() => {
      if (!getActiveRequest()) { clearTimeout(timer); un(); resolve(true); }
    });
    const timer = setTimeout(() => { un(); resolve(false); }, timeoutMs);
  });
}

/** Tab 焦点环的下一格（纯函数，node 单测可跑）：activeIndex<0＝焦点不在本 dialog 内（用户从
 *  地址栏/别处切回），前进落首项、后退落末项；count<=0＝无焦点件（交回 -1＝调用方不拦 Tab）。 */
export function nextTrapIndex(activeIndex: number, count: number, backward: boolean): number {
  if (count <= 0) return -1;
  if (activeIndex < 0) return backward ? count - 1 : 0;
  return backward ? (activeIndex - 1 + count) % count : (activeIndex + 1) % count;
}

/** 串行弹问（两脏格同被点 × ＝两 dialog 排队，⛔ 叠罗汉；批次④：排队腿先等 quickInput 空闲——
 *  外部改动冲突框开着时本 dialog⛔ 压上去）。 */
function askDirtyClose(name: string): Promise<CloseChoice> {
  const run = dialogQueue.then(async () => {
    const idle = await whenQuickInputIdle();
    // 超时仍继续弹（保数据是守卫的本职），但要如实说「刚才有颗框等它不 answer」——⛔ 静默压栈。
    if (!idle) showNotice(t('另一个对话框 30 秒没回应，已照常弹出关闭确认——若它还挂在屏幕上，请重开窗口。'), { severity: 'warn' });
    return openDialog(name);
  });
  dialogQueue = run.catch(() => undefined);
  return run;
}

function openDialog(name: string): Promise<CloseChoice> {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.setAttribute('data-vv-close-guard', '');
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', t('未保存的改动'));
    overlay.style.cssText =
      'position:fixed;inset:0;z-index:40000;display:flex;align-items:center;justify-content:center;' +
      'background:rgba(0,0,0,.45);font:13px -apple-system,"Segoe UI","Microsoft YaHei",sans-serif;';
    const box = document.createElement('div');
    box.style.cssText =
      'box-sizing:border-box;min-width:min(340px,calc(100vw - 16px));max-width:min(560px,calc(100vw - 16px));padding:14px 16px;border-radius:6px;' +
      'background:var(--ide-chrome,#12151c);border:1px solid var(--ide-border,#2c313c);' +
      'color:var(--ide-chrome-fg,#d8dee9);box-shadow:0 8px 28px rgba(0,0,0,.5);';
    const msg = document.createElement('div');
    msg.style.cssText = 'line-height:1.5;margin-bottom:14px;word-break:break-all;';
    msg.textContent = t('{name} 有未保存的改动，关闭前要先保存吗？', { name });
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
    const mkBtn = (label: string, primary: boolean): HTMLButtonElement => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText =
        'padding:4px 12px;border-radius:3px;cursor:pointer;font:inherit;' +
        (primary
          ? 'background:var(--ide-accent,#3a7afe);border:1px solid var(--ide-accent,#3a7afe);color:#fff;'
          : 'background:transparent;border:1px solid var(--ide-border,#2c313c);color:var(--ide-chrome-fg,#d8dee9);');
      return b;
    };
    // 焦点归还主人（与 quickInput 同口径）：⛔ 记在 effect 里记——这里在弹框 append 前抓，
    // 关掉后原件还在文档才还（触发钮可能已随关格消失＝跳过）。
    const prevFocus = document.activeElement as HTMLElement | null;
    const finish = (choice: CloseChoice): void => {
      releaseEsc(CLOSE_GUARD_ESC_ID);
      document.removeEventListener('keydown', onEsc, true);
      overlay.removeEventListener('keydown', onTab);
      overlay.remove();
      dialogVisible = false;
      if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') prevFocus.focus();
      resolve(choice);
    };
    const onEsc = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return;
      // R667va：也进全场 Esc 台账——更上层后开的消费者（外部改动三选一等）在时，这颗归它。
      if (!escBelongsTo(CLOSE_GUARD_ESC_ID)) return;
      e.preventDefault();
      e.stopPropagation();
      finish('cancel');
    };
    const saveBtn = mkBtn(t('保存并关闭'), true);
    const discardBtn = mkBtn(t('不保存关闭'), false);
    const cancelBtn = mkBtn(t('取消'), false);
    // Tab 焦点陷阱（a11y：aria-modal 的承诺——⛔ 逃到遮罩后的应用里；与 QuickInputLayer::trapTab 同源语义）。
    const focusables: HTMLElement[] = [saveBtn, discardBtn, cancelBtn];
    const onTab = (e: KeyboardEvent): void => {
      if (e.key !== 'Tab') return;
      e.preventDefault();
      const next = nextTrapIndex(focusables.indexOf(document.activeElement as HTMLElement), focusables.length, e.shiftKey);
      if (next >= 0) focusables[next].focus();
    };
    saveBtn.addEventListener('click', () => finish('save'));
    discardBtn.addEventListener('click', () => finish('discard'));
    cancelBtn.addEventListener('click', () => finish('cancel'));
    row.append(saveBtn, discardBtn, cancelBtn);
    box.append(msg, row);
    overlay.append(box);
    claimEsc(CLOSE_GUARD_ESC_ID);
    document.addEventListener('keydown', onEsc, true);
    overlay.addEventListener('keydown', onTab);
    document.body.appendChild(overlay);
    dialogVisible = true;
    saveBtn.focus();
  });
}

// ── 保存：复用 Ctrl+S 真路径（⛔ 直写盘旁路）──

/** focus 该格→派合成 Ctrl+S（SourcePanel 的 window keydown 主人收货落盘）→轮询标题 ● 消失。
 *  批次④：保存链可能摆出外部改动三选一（save 语境）——用户还在框前做决定时⛔ 计超时
 *  （5s 到点误报「没能保存」，答完却真存了＝两张皮）；框结算后（保存成/中止）再按常理收口。
 *  ⚠ 但「人等框」也要有天窗：quickInput 楔死（层没挂上/崩了＝队首永不结算）时
 *  getActiveRequest 恒真 ⇒ 旧循环永不退 ⇒ 保存与关闭**永远等**（静默卡死——探针纪要那颗病）。
 *  帽＝QUICK_INPUT_WEDGE_CAP_MS：到顶判楔死，如实报错并交失败（中止关闭＝保数据的安全方向）。
 *  正常人对着冲突框做决定到不了这颗帽。B37 起 export：「全部保存」命令的批量算子复用这同一颗。 */
export const QUICK_INPUT_WEDGE_CAP_MS = 120_000;
export async function savePanelViaCtrlS(panel: IDockviewPanel): Promise<boolean> {
  // UI-PENDING-61-2：壳内 .djs 文档格没有 Monaco，Ctrl+S 合成链没人接；走 DocApp 自己的
  // 「把最新正文交给宿主并等 saved 回执」保存代理。⛔ 让文档格假存成后关闭。
  const docSave = saveDocPanel(panel.id);
  if (docSave) return docSave;
  panel.focus();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true }));
  let deadline = Date.now() + 5000;
  const wedgeDeadline = deadline + QUICK_INPUT_WEDGE_CAP_MS;
  while (Date.now() < deadline || getActiveRequest()) {
    if (!isDirtyPanel(panel)) return true;
    if (getActiveRequest()) {
      if (Date.now() >= wedgeDeadline) {
        showNotice(t('一颗对话框两分钟没回应（疑似卡住）——保存与关闭已取消，那份工作还在编辑器里；先处理那颗框，不行就重开窗口。'), { severity: 'error' });
        return false;
      }
      deadline = Math.max(deadline, Date.now() + 5000);
    }
    await new Promise((r) => window.setTimeout(r, 80));
  }
  return !isDirtyPanel(panel);
}

/** B37：「全部保存」批量算子——逐个走同一颗保存臂（顺序串行：合成 Ctrl+S 认活动格，
 *  并发＝焦点互抢全存错格）；一颗失败＝中止并如实报（批量关闭同族纪律〔VS Code 同款
 *  失败即停〕），存成的计数交回（壳侧「存了 n 颗」的实话料）。 */
export async function saveAllDirty(
  panels: readonly IDockviewPanel[],
  saveOne: (panel: IDockviewPanel) => Promise<boolean> = savePanelViaCtrlS,
): Promise<{ saved: number; failed?: string }> {
  let saved = 0;
  for (const panel of panels) {
    if (!(await saveOne(panel))) {
      showNotice(t('没能保存「{name}」——其余的没动。', { name: panelName(panel) }), { severity: 'error' });
      return { saved, failed: panel.id };
    }
    saved += 1;
  }
  return { saved };
}

// ── 对外：批量关闭（逐个脏格弹问；取消/保存不成＝中止整批）──

/** 关窗前的统一脏格确认：逐个弹问；保存失败/取消＝交 false（窗口保持打开）。
 *  与 closePanelsGuarded 共用同一套 askDirtyClose/savePanelViaCtrlS，⛔ 第二套三选一。 */
export async function confirmDirtyPanels(panels: readonly IDockviewPanel[]): Promise<boolean> {
  for (const panel of panels) {
    if (!isDirtyPanel(panel)) continue;
    const choice = await askDirtyClose(panelName(panel));
    if (choice === 'cancel') return false;
    if (choice === 'save' && !(await savePanelViaCtrlS(panel))) {
      showNotice(t('没能保存——已取消关闭窗口（编辑器里那份还在）。'), { severity: 'error' });
      return false;
    }
  }
  return true;
}

export async function closePanelsGuarded(
  panels: IDockviewPanel[],
  close: CloseExecutor = (p) => p.api.close(),
): Promise<void> {
  // UI-138：先问完所有脏格、确认无取消/保存失败，再统一关闭——后段取消不能把前段格吞掉。
  if (!(await confirmDirtyPanels(panels))) return;
  for (const panel of panels) close(panel);
}

// ── 接线：dockview × 钮与 tab 条键盘关闭的捕获层拦截（IdeShell 在 onReady 附近装一次）──

function panelOfTabEl(api: DockviewApi, el: Element): IDockviewPanel | undefined {
  const tab = el.closest('.dv-tab');
  const id = tab ? (tab as HTMLElement).dataset.tabPanelId : undefined;
  return id ? api.getPanel(id) : undefined;
}

export function installCloseGuard(api: DockviewApi, host: HTMLElement): () => void {
  const onClick = (e: MouseEvent): void => {
    const tgt = e.target as Element | null;
    const action = tgt?.closest?.('.dv-default-tab-action');
    if (!action) return;
    const panel = panelOfTabEl(api, action);
    if (!panel || !isDirtyPanel(panel)) return;
    e.preventDefault();
    e.stopPropagation();
    void closePanelsGuarded([panel]);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return;
    const tgt = e.target as Element | null;
    if (!tgt?.closest?.('.dv-tab')) return;
    const panel = panelOfTabEl(api, tgt);
    if (!panel || !isDirtyPanel(panel)) return;
    e.preventDefault();
    e.stopPropagation();
    void closePanelsGuarded([panel]);
  };
  host.addEventListener('click', onClick, true);
  host.addEventListener('keydown', onKey, true);
  return () => {
    host.removeEventListener('click', onClick, true);
    host.removeEventListener('keydown', onKey, true);
  };
}
