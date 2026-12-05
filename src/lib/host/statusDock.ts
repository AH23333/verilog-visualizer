/**
 * 桌面壳的姿态角标（R195＝#110/#15 的最后一格）：屏幕左下角一行小字，说得出
 * "我在哪颗壳、闸账在不在场、桥听没听、有没有人欠着审批"——坑表原话："判别能力已经有了，
 * 缺的是把话说出来的那一格"。
 *
 * 形状与 approvalClient 同族：纯 DOM（⛔ 挂 React 树——三入口都要有，且挂载时机⛔ 看画布脸色）；
 * desktop.ts 模块尾自装（import 这颗桥的窗自动有角标）；与 desktop 的 import 环是惰性的
 * （模块体内只定义，bridgeStatus 在事件回调里才调）——approvalClient 同款先例已验。
 *
 * 刷新⛔ 轮询：status 每读必进账（§9.5），定时轮询＝账本灌水。三触发全是现成消息：
 * 起手一次 ＋ 审批卡上下（op=approval，在途数变了）＋ agent 一轮结束（op=agent type=done，桥起没起变了）。
 * 读失败把"问不出"本身说上屏（⛔ 沉默＝回到 #15 的老病）。
 */
import { subscribeLocale, t } from '../../i18n';
import { bridgeStatus, type ShellStatus } from './desktop';

let installed = false;
let host: HTMLElement | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
export const RETRY_DELAY_BASE_MS = 3000;
export const RETRY_DELAY_CAP_MS = 10000;
let retryDelay = RETRY_DELAY_BASE_MS;   // R473：失败重试退避（3s 起、×2、帽 10s；成功即清）
let consecutiveFailures = 0;
/** R938：最后一次读数与失败档——角标挂载早于语言定档，换档时得拿旧读数按新语言重画。 */
let lastStatus: ShellStatus | null = null;
let lastFailed = false;

/** R500：退避下一档（纯算子——先按当前档排枪、再升档；成功复位起档）。 */
export function nextRetryDelayMs(cur: number): number {
  return Math.min(cur * 2, RETRY_DELAY_CAP_MS);
}

function line(s: ShellStatus | null, failed: boolean): string {
  if (!s) return failed ? t('状态读不出（读取失败）') : t('正在识别运行环境…');
  const shell = s.shell === 'desktop' ? t('桌面版') : t('VS Code 版');
  const bridge = s.shell === 'desktop'
    ? (s.bridgeListening
        ? t('AI 桥接就绪') + (s.pendingApprovals > 0 ? ' ' + t('· 待你审批 {n}', { n: s.pendingApprovals }) : '')
        : t('AI 后台待命'))
    : (s.bridgeListening ? t('MCP 桥接已连接') : t('MCP 桥接未启动'));
  // R200／#116：工程那份 `.vv/api.json` 现在在桌面也真被读了——角标要说得出它动没动。
  // ⚠ 三档下落⛔ 糊成一句：没那份档＝一句⛔ 说；有档但⛔ 改生效字段＝"没改动"（⛔ 跟着 present 就说"已收窄"，那正是 #122）；
  //   有野字段＝那颗数得上屏（"我以为裁过了"与"其实⛔ 裁过"必须分得开）。
  const ov = s.override;
  const parts: string[] = [shell, bridge];
  // R434／#204：第三态单列一颗臂——⛔ 让它落进下面那句"没改动生效字段"（那份档明明写了收窄，
  // 只是这一枪读不动；把它说成"没改动"＝替用户把他的防线抹了）。
  if (ov?.readError) parts.push(t('工程配置文件读不出（按默认运行）'));
  else if (ov?.present) {
    if (ov.narrowed) {
      parts.push(ov.closedSurfaces.length
        ? t('已按工程配置关闭：{list}', { list: ov.closedSurfaces.join('/') })
        : t('已按工程配置收窄工具范围'));
    } else {
      parts.push(t('工程配置未改动默认范围'));
    }
    if (ov.rejects.length) parts.push(t('有 {n} 项设置无法识别', { n: ov.rejects.length }));
  }
  // R200／#117：账本写不进去曾经只往 stderr 说话，而发版形态下那颗 stderr⛔ 读者——这里给它一张脸。
  // ⚠ 只在 `lost > 0` 时开口：桌面的 `ready` 在首行账落盘前本就是 false（一枪一行直写、⛔ 缓冲），
  // 拿它当故障喊出去＝每天起手一句假警报（扩展壳那颗 `ready` 说的是"⛔ 开户"，两壳同名字面⛔ 同义）。
  const au = s.audit;
  if (au && au.lost > 0) parts.push(t('审计日志丢失 {n} 行', { n: au.lost }));
  return parts.join(' · ');
}

/** R938：只按当前语言重画（⛔ 再读一次 status—§9.5 每次读都进账）。 */
function paint(): void {
  if (!host) return;
  const text = line(lastStatus, lastFailed);
  host.textContent = text;
  // R940：窄档状态栏会把角标压出省略号（280 档英文 sw138/cw128）——文本与可访问名都留全句，
  // ⛔ 让读屏只听到「Runtime status」却听不到它到底在报什么。
  host.setAttribute('title', text);
  host.setAttribute('aria-label', text);
}

async function refresh(): Promise<void> {
  if (!host) return;
  migrateIntoStatusbar();
  try {
    const s = await bridgeStatus();
    lastStatus = s;
    lastFailed = false;
    paint();
    host.dataset.vvStatus = 'ok';
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }   // R473：成功即停重试
    retryDelay = RETRY_DELAY_BASE_MS;   // R500：成功即复位起档（旧形到过帽后永远 10s 起跳）
    consecutiveFailures = 0;
  } catch {
    consecutiveFailures += 1;
    // 启动时桥可能晚一拍；首读未落读先保持识别中，连续失败才把故障说成定论。
    const failed = consecutiveFailures >= 2;
    lastStatus = null;
    lastFailed = failed;
    paint();
    host.dataset.vvStatus = failed ? 'fail' : 'waiting';
    // R473（#202 用户报障①）：boot 期首读失败后原形永不重试＝"问不出"恒挂（直调 status 早已
    // 成功——桥晚到一拍而已）。退避重试：3s 起、逐次 ×2、帽 10s；成功即清（⛔ 桥起来还挂着 fail）。
    if (!retryTimer) {
      // R500：先按当前档排枪、再升档——旧形「先翻倍后排枪」＝首跑 6s，与「3s 起」对不上（wb34§4）。
      retryTimer = setTimeout(() => { retryTimer = null; void refresh(); }, retryDelay);
      retryDelay = nextRetryDelayMs(retryDelay);
    }
  }
}

/** R473：壳内角标搬进状态栏当末段（fixed 浮层在左下恰好盖住侧栏节尾注行＝遮挡出格）——
 *  状态栏是 React 树，外来节点可能被对账收走 ⇒ 每次 refresh 检查在不在（不在＝重新认亲）；
 *  独立页（doc/index）没有状态栏＝保持原浮层位。选择器/文本/textContent 语义一颗不动
 *  （r195 活闸照读 data-vv-status）。 */
function migrateIntoStatusbar(): void {
  if (!host) return;
  const inShell = document.body.dataset.ideShell === '1';
  const sb = inShell ? document.querySelector('[data-workbench-statusbar]') : null;
  if (sb) {
    if (host.parentElement !== sb) {
      host.style.cssText = 'font:11px/1.4 system-ui,-apple-system,sans-serif;'
        + 'color:var(--ide-chrome-muted,#8b93a3);margin-left:10px;max-width:420px;'
        + 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;pointer-events:none;user-select:none';
      sb.appendChild(host);
      host.setAttribute('role', 'status');
    }
  } else if (!host.style.position) {
    // 独立页／状态栏还没挂出来：原浮层位（R372 的抬升口径原样；R967 状态栏 24px ⇒ 24+8＝32）
    const shellNow = document.body.dataset.ideShell === '1';
    host.style.cssText = 'position:fixed;left:10px;bottom:' + (shellNow ? '32px' : '8px') + ';z-index:2200;font:11px/1.4 system-ui,-apple-system,sans-serif;'
      + 'color:var(--ide-chrome-muted,#8b93a3);background:var(--ide-chrome,rgba(18,21,28,.72));border:1px solid var(--ide-border,#2c313c);border-radius:6px;padding:3px 9px;'
      + 'pointer-events:none;user-select:none;';
    host.setAttribute('role', 'complementary');
    if (host.parentElement !== document.body) document.body.appendChild(host);
  }
}

export function installStatusDock(): void {
  if (installed || typeof window === 'undefined') return;
  // R422：这枚角标是开发调试浮层（VS Code 没有这种东西）——生产构建⛔ 上屏。
  // ⚠ 活闸 r195-status-dock-gate 走 vite dev server（import.meta.env.DEV＝true），不受此闸影响。
  if (!import.meta.env.DEV) return;
  installed = true;
  const mount = () => {
    if (!document.body || host) return;
    host = document.createElement('div');
    host.setAttribute('data-vv-status', '');
    host.setAttribute('role', 'status');
    host.setAttribute('aria-label', t('运行环境状态'));
    host.textContent = t('正在识别运行环境…');
    // R938：角标本体不在 React 树里，语言换档没人替它翻面——订阅同一颗置档广播，
    // 拿最后一次读数按新语言重画（文本＋aria-label 同一条路）。
    subscribeLocale(() => paint());
    migrateIntoStatusbar();
    // R667qg：boot 期状态栏还没挂出来，上面这次搬家必然落空——旧形首读失败要等 3s 退避
    // 重试才再搬，角标就歪在左下压着侧栏节尾注（R473 要修的那一格）。挂个一次性
    // MutationObserver，状态栏一进树就搬；搬进 footer 即断开，15s 未出现也收枪
    //（⛔ 常驻观察整棵树）。boot 时 body 的 data-ide-shell 还没写，不能拿它当开闸条件。
    if (typeof MutationObserver !== 'undefined') {
      let stopTimer: ReturnType<typeof setTimeout> | null = null;
      const mo = new MutationObserver(() => {
        migrateIntoStatusbar();
        if (host?.parentElement?.matches('[data-workbench-statusbar]')) {
          if (stopTimer) clearTimeout(stopTimer);
          mo.disconnect();
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
      stopTimer = setTimeout(() => mo.disconnect(), 15000);
    }
    void refresh();
    // 三触发：审批卡上下＋agent 事件流（done 后桥多半起了）；message 形状与 agentHost 同款过滤。
    // R473 加一腿：fsChanged（任意 push op）也刷——绑定/存盘那族事件常伴桥状态变化，且它是
    // 桥活性最便宜的心跳（status 每读必进账的顾虑由退避重试的"成功即停"兜住，⛔ 灌水）。
    window.addEventListener('message', (ev: MessageEvent) => {
      const d = ev.data as { vvh?: string, op?: string, event?: { type?: string } } | undefined;
      if (!d || d.vvh !== 'push') return;
      if (d.op === 'approval' || d.op === 'fsChanged' || d.op === 'configChanged') void refresh();
      if (d.op === 'agent' && (d.event?.type === 'done' || d.event?.type === 'error')) void refresh();
    });
  };
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true });
}



