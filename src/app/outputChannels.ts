/**
 * UI 拉齐批 B62：输出多通道（VS Code Output 的 channel 选择器）——**「谁产生的输出」分路**
 * （纯逻辑＋模块台账，⛔ React/xterm 依赖，node 单测直跑）。
 *
 * 三路数据源（全**真**——⛔ 没有账的路硬造一路）：
 *  · 编译＝宿主 .vv/logs/compile.log 快照（bridgeCompileLogSnapshot—— BottomPanel 既有链，
 *    本颗不碰它，台账只管另两路与「显示哪路」）；
 *  · agent＝agentHost 的 NDJSON 事件流直采（onAgentEvent 模块订阅——AIPanel 同一条总线，
 *    ⛔ 第二套运行时）；事件 → 文本行由 formatAgentEvent 单点排版；
 *  · 系统＝noticeService 历史账（getNoticeHistory——通知中心同一本账，⛔ 再记一份）。
 * 台账口径：agent 路容量帽 256k（帽咬＝**头部截断＋明说**〔search.rs 同族纪律——⛔ 静默丢〕）；
 * 清路面貌照 VS Code「Clear Output」分路语义：编译＝视图级清（BottomPanel B51 既有）、
 * agent＝清本台账缓冲、系统＝⛔ 这里清（账本主人是通知中心——Bell 面板的「全部清除」才是它）。
 */
import { onAgentEvent, type AgentEvent } from '../lib/host/agentHost';
import { getNoticeHistory, type NoticeHistoryEntry } from './noticeService';

/** 通道词表（编译＝编译器留档／agent＝agent 运行输出／system＝系统通知）。 */
export type OutputChannel = 'compile' | 'agent' | 'system';

/** agent 事件 → 输出行（null＝不上屏〔approval 的交互卡是浮卡的事——本路只记跑得了的账〕）。
 *  排版纪律：text 增量原样（流式散文⛔ 加前缀炸行）；其余各带方括头＝跟散文分得开。 */
export function formatAgentEvent(e: AgentEvent): string | null {
  switch (e.type) {
    case 'text': return e.text ?? '';
    case 'tool_use': return `\n[tool] ${e.tool ?? ''}\n`;
    case 'shell': {
      const out = (e.stdout ?? '') + (e.stderr ? `\n[stderr] ${e.stderr}` : '');
      return `\n$ ${e.command ?? ''}\n${out}${e.exitCode !== undefined ? `\n(exit ${e.exitCode})\n` : '\n'}`;
    }
    case 'file_edit': return `[edit] ${e.path ?? ''}\n`;
    case 'error': return `[error] ${e.message ?? ''}\n`;
    case 'done': return '[done]\n';
    case 'approval': return null;   // 审批浮卡的脸在它自己家——输出路不剧透
    case 'rewound': return `[rewound] 检查点 #${e.cpId ?? '?'}${e.code ? `（恢复 ${e.code.restored}／移除 ${e.code.removed}）` : ''}${e.codeError ? `（恢复失败：${e.codeError}）` : ''}\n`;
    case 'session-bound':
    case 'branched': return null;
  }
}

/* ── agent 通道台账（懒装 tap——第一个读者/订阅者才接总线，⛔ import 即挂听） ── */

/** 容量帽（字节——UTF-8 字符界外截可能断多字节，显示侧流式解码兜〔termSession 同族〕；
 *  简化：按 string 长度计，截断处至多烂一个字符，帽话照实写在头部）。 */
const AGENT_CAP = 256 * 1024;
const TRIM_NOTE = '[更早的输出按容量帽截断]\n';

let agentBuf = '';
let agentTap: (() => void) | null = null;
const agentSubs = new Set<() => void>();

/** 装 tap（幂等——⛔ 重复挂听）。 */
function ensureAgentTap(): void {
  if (agentTap !== null) return;
  agentTap = onAgentEvent((e) => {
    const line = formatAgentEvent(e);
    if (line === null || line === '') return;
    agentBuf += line;
    if (agentBuf.length > AGENT_CAP) agentBuf = TRIM_NOTE + agentBuf.slice(agentBuf.length - (AGENT_CAP - TRIM_NOTE.length));
    for (const fn of agentSubs) fn();
  });
}

/** 读 agent 通道全文（首读装 tap——⛔ 还没人看就开始记）。 */
export function agentChannelText(): string {
  ensureAgentTap();
  return agentBuf;
}

/** 订阅 agent 通道更新（BottomPanel 挂载期——回执＝退订）。 */
export function subscribeAgentChannel(fn: () => void): () => void {
  ensureAgentTap();
  agentSubs.add(fn);
  return () => { agentSubs.delete(fn); };
}

/** 清 agent 通道缓冲（Clear Output 的 agent 路语义——⛔ 动宿主〔会话照跑，只是这边重新记〕）。 */
export function clearAgentChannel(): void {
  agentBuf = '';
  for (const fn of agentSubs) fn();
}

/** 系统通道全文（noticeService 历史账现排——`[时:分] [severity] 文本`；⛔ 再记一份副本）。 */
export function systemChannelText(entries: readonly NoticeHistoryEntry[]): string {
  const hhmm = (at: number): string => {
    const d = new Date(at);
    const p = (n: number): string => String(n).padStart(2, '0');
    return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };
  return entries.map((e) => `[${hhmm(e.at)}] [${e.severity}] ${e.text}`).join('\n');
}

/** 系统通道直读（BottomPanel 的现读口——历史账主人仍在 noticeService）。 */
export function readSystemChannel(): string {
  return systemChannelText(getNoticeHistory());
}

/** 测试面：清台账（⛔ 生产路径调用）。 */
export function resetAgentChannelForTest(): void {
  agentBuf = '';
  if (agentTap !== null) { agentTap(); agentTap = null; }
  agentSubs.clear();
}

/* ── 用户反馈⑤（2026-11-16）：编译直播通道（in-flight 编译的 yosysLog 流） ──────────────
 * 缺陷单：编译日志只在画布自己的抽屉里（用户原话「.v 编译仍不在终端显示而在自己面板」）——
 * 「运行」钮一按，底面板 Output tab（编译路）流式直播。台账＝模块级（BottomPanel 随 panelOpen
 * 挂/卸——关面板期间不丢流，agentChannel 同形先例）；发布面＝useHostCompile 的
 * (yosysLog, compiling) 全文（画布抽屉原样不动——standalone 页唯一日志脸）。让位规则住
 * BottomPanel（档案前进且不在编译＝直播让位——.vv/logs 留档是跨窗正本，本窗直播 ⛔ 装新）。 */

let liveBuf = '';
let liveRunning = false;
const liveSubs = new Set<() => void>();

/** 发布直播（useHostCompile 每拍全文＋在编旗——订户跟着翻脸）。 */
export function publishCompileLive(text: string, running: boolean): void {
  liveBuf = text;
  liveRunning = running;
  for (const fn of liveSubs) fn();
}

/** 读直播全文（BottomPanel 随开现值）。 */
export function compileLiveText(): string {
  return liveBuf;
}

/** 读在编旗（让位规则的「不在编译」判据）。 */
export function compileLiveRunning(): boolean {
  return liveRunning;
}

/** 订阅直播更新（BottomPanel 挂载期——回执＝退订）。 */
export function subscribeCompileLive(fn: () => void): () => void {
  liveSubs.add(fn);
  return () => { liveSubs.delete(fn); };
}

/** 清直播（档案让位那拍——BottomPanel refresh 的 advanced && !running 分支）。 */
export function clearCompileLive(): void {
  liveBuf = '';
  for (const fn of liveSubs) fn();
}

/** 测试面：清台账（⛔ 生产路径调用）。 */
export function resetCompileLiveForTest(): void {
  liveBuf = '';
  liveRunning = false;
  liveSubs.clear();
}
