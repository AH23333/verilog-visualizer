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
import { t } from '../../i18n';
import { bridgeStatus, type ShellStatus } from './desktop';

let installed = false;
let host: HTMLElement | null = null;

function line(s: ShellStatus | null, failed: boolean): string {
  if (!s) return failed ? t('姿态读数：问不出（status 读取失败）') : t('正在问宿主我在哪颗壳…');
  const shell = s.shell === 'desktop' ? t('桌面壳') : t('VS Code 壳');
  const gates = s.gatesPresent ? t('闸账在场') : t('闸账缺席');
  const bridge = s.shell === 'desktop'
    ? (s.bridgeListening
        ? t('桥在听') + (s.pendingApprovals > 0 ? ' ' + t('· 在途审批 {n}', { n: s.pendingApprovals }) : '')
        : t('桥待 agent 起'))
    : (s.bridgeListening ? t('MCP 桥在听') : t('MCP 桥未起'));
  // R200／#116：工程那份 `.vv/api.json` 现在在桌面也真被读了——角标要说得出它动没动。
  // ⚠ 三档下落⛔ 糊成一句：没那份档＝一句⛔ 说；有档但⛔ 改生效字段＝"没改动"（⛔ 跟着 present 就说"已收窄"，那正是 #122）；
  //   有野字段＝那颗数得上屏（"我以为裁过了"与"其实⛔ 裁过"必须分得开）。
  const ov = s.override;
  const parts: string[] = [shell, gates, bridge];
  // R434／#204：第三态单列一颗臂——⛔ 让它落进下面那句"没改动生效字段"（那份档明明写了收窄，
  // 只是这一枪读不动；把它说成"没改动"＝替用户把他的防线抹了）。
  if (ov?.readError) parts.push(t('那份档在场但读不成'));
  else if (ov?.present) {
    if (ov.narrowed) {
      parts.push(ov.closedSurfaces.length
        ? t('工程关掉了端点 {list}', { list: ov.closedSurfaces.join('/') })
        : t('工程裁窄了工具面'));
    } else {
      parts.push(t('工程那份档没改动生效字段'));
    }
    if (ov.rejects.length) parts.push(t('那份档有 {n} 颗没认', { n: ov.rejects.length }));
  }
  // R200／#117：账本写不进去曾经只往 stderr 说话，而发版形态下那颗 stderr⛔ 读者——这里给它一张脸。
  // ⚠ 只在 `lost > 0` 时开口：桌面的 `ready` 在首行账落盘前本就是 false（一枪一行直写、⛔ 缓冲），
  // 拿它当故障喊出去＝每天起手一句假警报（扩展壳那颗 `ready` 说的是"⛔ 开户"，两壳同名字面⛔ 同义）。
  const au = s.audit;
  if (au && au.lost > 0) parts.push(t('审计丢账 {n} 行', { n: au.lost }));
  return parts.join(' · ');
}

async function refresh(): Promise<void> {
  if (!host) return;
  try {
    const s = await bridgeStatus();
    host.textContent = line(s, false);
    host.dataset.vvStatus = 'ok';
  } catch {
    host.textContent = line(null, true);
    host.dataset.vvStatus = 'fail';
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
    // R372：壳内（IdeShell 有 22px 状态栏）角标抬到状态栏之上——原 bottom:8px 恰好压住『工程目录：…』
    // 那行字（审查 P2-3）；画布/文档独立页没有状态栏，原位不动。
    const inShell = document.body.dataset.ideShell === '1';
    // R422：硬编码色换 --ide-* 令牌（壳内由 installThemeTokens 注入；画布/文档页无这些变量→回落原值）。
    host.style.cssText = 'position:fixed;left:10px;bottom:' + (inShell ? '30px' : '8px') + ';z-index:2200;font:11px/1.4 system-ui,-apple-system,sans-serif;'
      + 'color:var(--ide-chrome-muted,#8b93a3);background:var(--ide-chrome,rgba(18,21,28,.72));border:1px solid var(--ide-border,#2c313c);border-radius:6px;padding:3px 9px;'
      + 'pointer-events:none;user-select:none;opacity:.85';
    host.textContent = t('正在问宿主我在哪颗壳…');
    document.body.appendChild(host);
    void refresh();
    // 三触发：审批卡上下＋agent 事件流（done 后桥多半起了）；message 形状与 agentHost 同款过滤
    window.addEventListener('message', (ev: MessageEvent) => {
      const d = ev.data as { vvh?: string, op?: string, event?: { type?: string } } | undefined;
      if (!d || d.vvh !== 'push') return;
      if (d.op === 'approval') void refresh();
      if (d.op === 'agent' && (d.event?.type === 'done' || d.event?.type === 'error')) void refresh();
    });
  };
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true });
}
