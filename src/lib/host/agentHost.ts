/**
 * Agent 宿主抽象：把"跑一个现成 coding agent 子进程、流式回传事件"这件事从具体宿主抽出来——
 * 与 `ProjectHost` 同源（见 host.ts 文件头那套约束）。
 *
 * 当前两种实现：
 *  · `vscodeAgentHost`  经现有 RPC（vvh:'req' method:'agentRun'/'agentConfig'）让 Extension Host 用
 *                       child_process spawn；流式事件经 push（vvh:'push' op:'agent'）回传，本文件统一收口。
 *  · `browserAgentHost` 浏览器里没有 agent 运行时 → 一律 reject（和 browserHost 同口径）。
 *
 * 未来 Tauri 壳只要加 `tauriAgentHost`（经 invoke 调 Rust 起的 agent），getAgentHost 加一个分支即可。
 */
import type { HostId } from './host';
import { HostUnsupported } from './host';
import { rpc } from './vscodeHost';
import { desktopAgentTestConnection, isDesktopShell } from './desktop';

export type AgentBackend = 'mock' | 'aider' | 'claude' | 'opencode';

export interface AgentConfig {
  /** Aider: 模型名或本地端点（如 http://localhost:11434）；Claude: --model 旗（2026-11-23 起臂上真接） */
  model?: string | null;
  apiKey?: string | null;
  /** 自定义网关：Claude 吃 ANTHROPIC_BASE_URL，opencode 吃 vv-custom provider 的 baseURL。
   *  null＝清（set_config merge 语义：缺席=继承、显式 null=清、有值=设）。 */
  baseUrl?: string | null;
  /** 权限档名：Claude 六档；opencode 只认 default／bypassPermissions（完全访问仅限本工程）。
   *  与 baseUrl 同颗 merge 语义：缺席＝继承、显式 null＝清；名单外值的回落由 Rust 决定。 */
  permissionMode?: string | null;
  /** ⚠ 这里⛔ 有 `command`（R200／#139）：那颗会把线上来的一串送进 `spawn()` 的可执行位。
   *  两壳都关掉了这条路（扩展 `dispatch.ts` 拒、桌面 `agent.rs::set_config` 拒），
   *  类型上再留着＝给调用方一颗"能填而填了就报错"的键。要换路径：宿主进程环境里设 VV_AIDER_BIN／VV_CLAUDE_BIN。 */
}

export type AgentEventType =
  | 'text'          // 一段自由文本（流式增量）
  | 'tool_use'      // 将要调用某工具（如 shell / file_edit）
  | 'shell'         // 一次 shell 命令的执行结果
  | 'file_edit'     // 改动了一个项目文件
  | 'error'         // 运行出错
  | 'done'          // 本轮结束
  | 'approval'      // 权限问询（opencode permission.updated；交互归当前会话内审批卡）
  | 'session-bound' // opencode 模型会话已选定；本地线程落绑定，⛔ 当助手正文
  | 'rewound'       // 回滚落定（批②第二块：opencode 会话 revert＋代码面恢复合并上屏；消费归检查点坞，⛔ run 流）
  | 'branched';     // 编辑/重新生成的边界 fork 已落定（消费归消息操作，⛔ run 流）

export interface AgentEvent {
  sessionId: string;
  type: AgentEventType;
  text?: string;        // text
  tool?: string;        // tool_use
  command?: string;     // shell
  stdout?: string;      // shell
  stderr?: string;      // shell
  exitCode?: number;    // shell
  path?: string;        // file_edit 相对路径
  content?: string;     // file_edit 内容（或片段）
  old?: string;         // file_edit 改前全文（F11·15 号档甲：sidecar 的 session.diff 真源一直在发——契约补列）
  toolCallId?: string;  // tool_use/shell/file_edit（F2/F4·15 号档乙：opencode 的 callID——配对真源，
                        // 同 command 并发也不串卡；缺席（mock/claude 臂）＝消费端合成 id＋按 command 旧形状配对）
  message?: string;     // error；done（R1：错误轮的 result 文案——失败脸，exitCode!=0 时渲染）
  usage?: unknown;      // done（F1：result 帧的 token 用量原样带上——纯加法，⛔ 消费方才读）
  costUsd?: number;     // done（F1：result 帧的 total_cost_usd——同上）
  subtype?: string;     // done（R1：result 帧原样——success/error_max_turns/error_during_execution）
  approvalId?: string;  // approval（opencode permissionId——应答走 agent_oc_reply，⛔ agentApproval RPC）
  title?: string;       // approval（opencode 给的人话标题）
  pattern?: string;     // approval（被问询的路径/命令模式）
  facts?: unknown;      // approval（折 shared/approvalFacts 形状——认不出＝kind:'none' 卡照出）
  cpId?: number;        // rewound（哪颗检查点；仅代码档的代码恢复事件也带）
  newOcSessionId?: string; // branched（边界 fork 出的新模型会话）
  userOrdinal?: number; // rewound/branched（目标用户消息的 1 基序号）
  code?: { restored: number; removed: number }; // rewound（代码面恢复读数；缺席＝本会话档没碰盘）
  codeError?: string;   // rewound（代码面恢复失败——会话已退但代码没盖回，必须可读上屏）
  context?: string;     // error（'revert'＝会话回滚失败；'branch'＝编辑／重新生成 fork 失败——Rust 靠它清对应挂账）
  localThreadId?: string; // session-bound/rewound：本地会话身份，迟到事件不冒领别线程
  ocSessionId?: string;   // session-bound/rewound/approval：opencode 模型会话身份
}

export interface AgentSessionBinding {
  localThreadId: string;
  sessionMode: 'new' | 'resume' | 'latest';
  ocSessionId?: string;
}

export interface AgentHandlers {
  onEvent?: (e: AgentEvent) => void;
}

export interface AgentTestConnectionResult {
  ok: boolean;
  status?: number;
  message?: string;
  models?: string[];
}

export interface AgentHost {
  readonly id: HostId;
  configure(backend: AgentBackend, config: AgentConfig): Promise<void>;
  /** 真实远端 HTTPS 连接测试；浏览器与 VS Code 扩展宿主没有该桌面能力。 */
  testConnection(backend: AgentBackend, config: AgentConfig): Promise<AgentTestConnectionResult>;
  /** 跑一轮 agent：spawn 子进程、把 prompt 喂进去、流式事件经 onEvent 回传，结束后 Promise resolve。
   *  `context`（块⑤·工作现场随行）：结构化现场（当前文件/选区/工程树；Rust 侧补最近改动段）——
   *  整颗挂进 agentRun args 透传（protocol.rs/agent.rs 整颗 clone 链），opencode 臂的 sidecar
   *  排版进 prompt 尾部；缺席＝没采（开关管），⛔ 带空壳。claude/aider/mock 臂不读这颗字段。
 *  `signal`（R497 P0-6）：abort 当场摘订阅＋Promise **resolve**（⛔ reject——「停了」不是
 *  「失败了」；调用方的 cancelled 脸自己画）。旧行为＝订阅等下一颗事件才摘，停止后永远
 *  不来事件＝调用方 `await` 悬挂到关窗（wb-found 34 号 P0-6）。
 *  `signal` 进场即 aborted＝一轮不起跑（F12·15 号档甲：rpc 不发＝后端零动作），当场 resolve。 */
  run(prompt: string, handlers?: AgentHandlers, context?: unknown, signal?: AbortSignal, binding?: AgentSessionBinding): Promise<void>;
}

// ── SPA 侧事件订阅：统一收口 push op:'agent' ──
type Sub = (e: AgentEvent) => void;
const subs = new Set<Sub>();
let installed = false;
function ensureInstalled(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('message', (ev: MessageEvent) => {
    const d = ev.data as { vvh?: string; op?: string; event?: AgentEvent } | undefined;
    if (!d || d.vvh !== 'push' || d.op !== 'agent' || !d.event) return;
    for (const s of subs) s(d.event);
  });
}
/** 返回取消订阅函数 */
export function onAgentEvent(cb: Sub): () => void {
  ensureInstalled();
  subs.add(cb);
  return () => { subs.delete(cb); };
}

// 配置变更只通知同窗各读取面刷新，不携带也不授予任何权限；权威状态仍由 Rust 按工程根保管。
const agentConfigSubs = new Set<() => void>();
export function onAgentConfigChanged(cb: () => void): () => void {
  agentConfigSubs.add(cb);
  return () => { agentConfigSubs.delete(cb); };
}
export function notifyAgentConfigChanged(): void {
  for (const cb of [...agentConfigSubs]) cb();
}

let seq = 0;
function newSessionId(): string {
  seq += 1;
  return `s${Date.now().toString(36)}${seq}`;
}

const runSessions = new WeakMap<AbortSignal, string>();

/** 停止钮按 sessionId 收口真进程时取这颗身份；终态/取消/发话失败即摘，⛔ 误杀下一轮。 */
export function agentSessionId(signal: AbortSignal | undefined): string | undefined {
  return signal ? runSessions.get(signal) : undefined;
}

/** run 流的事件过滤（唯一主人）：本轮 sid 才收；**例外＝空 sid 的 error 放行**——
 *  sidecar 启动期错误（server 起即夭/握手未成）发生在它读到 prompt 之前，天然空 sid
 *  （sidecar/opencode-agent.mjs 头注在册），Rust 侧 last_sid 回填也只能回填「上一轮的」——
 *  首轮就夭＝无轮可填。不过滤放行＝「opencode server 退出（code…）：MODULE_NOT_FOUND…」那句
 *  原因整颗被丢，用户只看到 sidecar 死了、看不到为什么（2026-11-06 DT-2 探针 D 路实锤）。
 *  形状零改动（sessionId 键照样在、值照样空串）——松的只是「谁有资格进这轮」。
 *  证人＝tests/unit/agentHostFilter.test.ts（含反向自证钉：text 型空 sid 照丢）。 */
export function acceptsRunEvent(sessionId: string, e: Pick<AgentEvent, 'sessionId' | 'type'>): boolean {
  if (e.sessionId === sessionId) return true;
  return e.type === 'error' && !e.sessionId;
}

/**
 * R497 P0-6 → F10（15 号档甲·路由）修订：空 sid 的 error（sidecar 启动期死亡句）
 * **广播全部在飞轮**。R497 旧形「只投最新活跃轮」修的是互相冒充（同一条错误进每个轮
 * 的流），代价是 F10 这头：并发轮在飞＋sidecar 启动即死＝早登记的轮等不到 done/error
 * 无超时，spinner 挂死到手动停止。两害相权：后端一颗、agentRun 不带 backend 参（并发
 * 轮默认同后端）——sidecar 启动期死亡对所有在飞轮都是致命的，投放全部＝正确归属而
 * ⛔ 冒充；挂死到手动停止＝不可收口。acceptsRunEvent 的例外放行（acceptsRunEvent 本体
 * ⛔ 动——agentHostFilter.test.ts 钉）就是广播的通路：每个在飞轮的订阅都收得到，各自
 * resolve（F3 单通道收口）。事件之后才起跑的轮天然收不到（订阅后注册）——⛔ 追补。
 * 证人＝tests/unit/agentHostAbort.test.ts ③。
 */

// ── VS Code 实现 ──
const vscodeAgentHost: AgentHost = {
  id: 'vscode',
  async configure(backend, config) {
    await rpc<void>('agentConfig', { backend, config });
    notifyAgentConfigChanged();
  },
  async testConnection(backend, config) {
    if (!isDesktopShell()) throw new HostUnsupported('testConnection', 'vscode');
    return desktopAgentTestConnection(backend, config);
  },
  run(prompt, handlers, context, signal, binding) {
    const sessionId = newSessionId();
    return new Promise<void>((resolve, reject) => {
      // F12（15 号档甲·F12）：进场即 aborted＝监听挂在 abort 派发之后（DOM 语义：永不触发）＋
      // rpc 照发＝后端无头整轮跑完全程（文件真改、检查点真记），调用方屏上却报「已停止」。
      // 当场收口：不挂订阅、rpc 一发不出，resolve（「停了」不是「失败了」——与 onAbort 同口径）。
      if (signal?.aborted) { resolve(); return; }
      if (signal) runSessions.set(signal, sessionId);
      const finish = (): void => {
        if (signal) runSessions.delete(signal);
        off();
        resolve();
      };
      const off = onAgentEvent((e) => {
        if (!acceptsRunEvent(sessionId, e)) return;
        // F10（15 号档甲·路由）：空 sid 的 error 不再挑轮（R497「只投最新」闸已摘）——
        // 广播全部在飞轮（见上块注释）；本轮 sid 的事件照旧只进本轮。
        handlers?.onEvent?.(e);
        // F3（15 号档乙·错误单通道）：done 与 error 都 resolve 收口——error 的事件已进流（消费端
        // 流里那行 ⚠ 就是它渲染的），旧形这里再 reject＝消费端 .catch 把同一句再推一遍（AIPanel
        // 的 .catch 与 ChatPanel 的 catch 同构：两头各双渲染）。失败的显示通道唯一＝事件流；
        // rpc 级失败（事件没进过流）才走下面 rpc 那支的 reject——那条路的 .catch 推 ⚠ 是它自己
        // 的单通道另一半。
        if (e.type === 'done' || e.type === 'error') finish();
      });
      // P0-6：真中断的悬挂根——abort 当场摘订阅＋resolve（⛔ reject：「停了」不是「失败了」，
      // 调用方的 cancelled 脸自己画）；调用方 await 的 Promise 不再等下一颗事件才醒。
      const onAbort = (): void => { finish(); };
      signal?.addEventListener('abort', onAbort, { once: true });
      rpc<void>('agentRun', {
        sessionId,
        prompt,
        ...(context === undefined ? {} : { context }),
        ...(binding === undefined ? {} : {
          localThreadId: binding.localThreadId,
          sessionMode: binding.sessionMode,
          ...(binding.ocSessionId ? { ocSessionId: binding.ocSessionId } : {}),
        }),
      }).catch((err) => {
        if (signal) runSessions.delete(signal);
        signal?.removeEventListener('abort', onAbort);
        off();
        reject(err instanceof Error ? err : new Error(String(err)));
      });
    });
  },
};

// ── 浏览器实现 ──
const browserAgentHost: AgentHost = {
  id: 'browser',
  configure() { return Promise.reject(new HostUnsupported('configure', 'browser')); },
  testConnection() { return Promise.reject(new HostUnsupported('testConnection', 'browser')); },
  run() { return Promise.reject(new HostUnsupported('run', 'browser')); },
};

let cached: { id: HostId; host: AgentHost } | null = null;
export async function getAgentHost(): Promise<AgentHost> {
  const id: HostId =
    (typeof window !== 'undefined' && typeof (window as any).acquireVsCodeApi === 'function') ? 'vscode' : 'browser';
  if (cached && cached.id === id) return cached.host;
  const host: AgentHost = id === 'vscode' ? vscodeAgentHost : browserAgentHost;
  cached = { id, host };
  return host;
}
