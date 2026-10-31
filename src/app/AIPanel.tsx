/**
 * R376／#202：壳右栏 AI 面板（assistant-ui 全套——R354 用户裁决②转正）。
 *
 * 通道：custom runtime＝useLocalRuntime 的 ChatModelAdapter——用户发话 → getAgentHost().run()
 * （两壳既有桥面：VS Code 经 RPC agentRun、桌面经 Rust spawn；⛔ 新开第二套启动路）→
 * NDJSON AgentEvent 逐颗喂进消息块（TextAssistantMessagePart）→ yield 全量快照给 LocalRuntime
 * （dist 实读：local-thread-runtime-core.js 把每次 yield 的 content 拼在 initialContent〔空〕后面
 * ＝全量快照即替换语义）。流式 markdown＝@assistant-ui/react-markdown 的 MarkdownTextPrimitive；
 * 工具调用卡＝MessagePrimitive.Parts 的 tools.Fallback 现成组件位（⛔ 手搓第二套消息渲染）。
 *
 * ⚠ 两张脸：画布上的浮动 ChatPanel（src/canvas/ChatPanel.tsx）与本面板是**同一 agent 通道的两张脸**
 * ——都吃 agentHost.ts 的同一套 AgentEvent（NDJSON 六型翻译对表 ChatPanel 的 onEvent 分支），
 * 本刀是壳内新面非替换（ChatPanel 原样保留）；底部「打开空白画布」钮＝去另一张脸的真通道。
 *
 * 诚实边界（照 statusDock 的读数风格——⛔ 编谎）：
 *  · 浏览器预览窗没有 agent 运行时（getAgentHost()＝browser 档）→ 直说＋输入面停用——⛔ 假输入框；
 *  · status 读不出 / 宿主没报 agent 段 → 把「问不出」本身上屏（statusDock 同款）；
 *  · agent 跑失败 → 失败原句以 ⚠ 文本进流（ChatPanel 同款）；无事件就无字（⛔ 假流式）；
 *  · 未知 type 的事件静默落过（ChatPanel 同款口径——认得六型翻六型，认不出的⛔ 编内容）。
 *
 * HITL：审批仍走既有浮卡（desktop.ts 模块尾自装的 approvalClient——agent 写面要人点头的正主 UI，
 * 全窗可见故挂 DOM 不挂 React 树）。本面板只放一颗「在途审批 N」状态行**指向**那套（浮卡在屏幕
 * 右下角），⛔ 在这里重做第二套审批 UI（⛔ bridgeAgentApproval 调用点、⛔ data-vv-approval 卡）。
 * 刷新纪律照 statusDock：起手一次＋审批卡上下（op=approval）＋agent 一轮收尾（op=agent
 * type=done/error）——⛔ 轮询（status 每读必进账 §9.5，定时轮询＝账本灌水）。
 *
 * 局限（本刀在册）：「停止」＝停本面板这轮的显示（abortSignal 断在渲染层）；agent 子进程照宿主
 * 语义跑完——agentHost 没有取消通道（ChatPanel 连停止钮都没有，同一局限）。file_edit 的 diff
 * 预览卡（改前/改后对照）＝P2 尾巴，本轮先出内容卡。
 * 依赖：@assistant-ui/react 0.15.32＋@assistant-ui/react-markdown 0.14.24——两颗 peer 名单实读都
 * 写 `react ^18 || ^19`（本仓 React 19.1）＝官方兼容档，pnpm 装**未用 --force**（peer 零冲突）。
 * 样式：ide.css 在白名单外——本面板样式内联（引用 --ide-* 令牌，双主题自动跟随；ChatPanel 同族做法）。
 */
import { useCallback, useEffect, useState } from 'react';
import {
  AssistantRuntimeProvider,
  ComposerPrimitive,
  MessagePrimitive,
  ThreadPrimitive,
  useLocalRuntime,
  type ChatModelAdapter,
  type ChatModelRunOptions,
  type ChatModelRunResult,
  type ToolCallMessagePartProps,
} from '@assistant-ui/react';
import { MarkdownTextPrimitive } from '@assistant-ui/react-markdown';
import { getAgentHost, type AgentEvent } from '../lib/host/agentHost';
import { bridgeStatus, type ShellStatus } from '../lib/host/desktop';
import { t } from '../i18n';
import { requestIdeOpen } from './ideBus';

/** 消息块形状＝ChatModelRunResult 的 content 元素（从出口类型折出来——⛔ 再抄一份形状）。 */
type ChatPart = NonNullable<ChatModelRunResult['content']>[number];
type ChatToolPart = Extract<ChatPart, { type: 'tool-call' }>;

let toolSeq = 0;
/** 在途工具卡（result 缺席）里找同一 command 的那颗——shell 结果事件补进它（mock 的成对形状）。 */
function pendingToolIndex(parts: readonly ChatPart[], command: string): number {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (p.type === 'tool-call' && p.result === undefined && (p.args as { command?: unknown } | undefined)?.command === command) return i;
  }
  return -1;
}

/**
 * NDJSON AgentEvent → 消息块的翻译主人（六型照 ChatPanel 的 onEvent 分支对表——两张脸一个真源）：
 *  text＝流式增量（并入最后一块文本）・tool_use＝先出「在途」卡（tool-call part、result 缺席）・
 *  shell＝结果补进同 command 的在途卡（没有在途卡＝自成完成卡）・file_edit＝完成卡（内容先折 600 字）・
 *  error＝⚠ 文本进流・done＝无事（终态由 host.run 的 Promise resolve 收口）。
 */
function applyAgentEvent(parts: ChatPart[], e: AgentEvent): void {
  switch (e.type) {
    case 'text': {
      const last = parts[parts.length - 1];
      if (last?.type === 'text') parts[parts.length - 1] = { type: 'text', text: last.text + (e.text ?? '') };
      else parts.push({ type: 'text', text: e.text ?? '' });
      break;
    }
    case 'tool_use': {
      const tool: ChatToolPart = {
        type: 'tool-call',
        toolCallId: `tc${++toolSeq}`,
        toolName: e.tool ?? 'tool',
        args: { command: e.command ?? '' },
        argsText: JSON.stringify(e.command ?? ''),
        isPreliminary: true,
      };
      parts.push(tool);
      break;
    }
    case 'shell': {
      const command = e.command ?? '';
      const result = { command, stdout: e.stdout ?? '', stderr: e.stderr ?? '', exitCode: e.exitCode };
      const idx = pendingToolIndex(parts, command);
      if (idx >= 0) {
        const p = parts[idx];
        if (p.type === 'tool-call') parts[idx] = { ...p, result, isPreliminary: false };
      } else {
        parts.push({
          type: 'tool-call', toolCallId: `tc${++toolSeq}`, toolName: 'shell',
          args: { command }, argsText: JSON.stringify(command), result,
        });
      }
      break;
    }
    case 'file_edit': {
      const content = e.content ?? '';
      parts.push({
        type: 'tool-call', toolCallId: `tc${++toolSeq}`, toolName: 'file_edit',
        args: { path: e.path ?? '' }, argsText: JSON.stringify(e.path ?? ''),
        result: { path: e.path ?? '', content: content.length > 600 ? content.slice(0, 600) + '…' : content },
      });
      break;
    }
    case 'error': {
      parts.push({ type: 'text', text: `⚠ ${e.message ?? 'agent error'}` });
      break;
    }
    case 'done':
      break;
    default:
      break; // 未知 type：ChatPanel 同款——静默落过（⛔ 拿不认识的形状编内容）
  }
}

/** 取最后一颗用户消息的纯文本（composer 发出的就是它——喂给 host.run 的 prompt）。 */
function lastUserText(messages: ChatModelRunOptions['messages']): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== 'user') continue;
    return m.content.filter((p) => p.type === 'text').map((p) => ('text' in p ? p.text : '')).join('\n');
  }
  return '';
}

/**
 * custom runtime 桥（模块级常量——⛔ 每渲染换身份）：run() 是 async 生成器，
 * agent 事件由 onEvent 回调喂进 parts（dirty 记账），生成器在事件间让路并 yield 全量快照。
 * ⚠ yield 挂起期间 onEvent 仍会触发（wake 已被上一次 await 消费）——dirty 记账保证那些事件
 *   在下一轮循环被补 yield（⛔ 只靠 wake＝丢最后一拍事件）。
 * maxSteps: 1＝⛔ 自动续跑：agent 的工具卡由后端自己补结果（NDJSON 里 tool_use→shell 成对），
 *   本面板的 run 一轮＝一次 host.run（续跑语义属于 LocalRuntime 的 LLM 工具循环，不是这里的形状）。
 */
const agentAdapter: ChatModelAdapter = {
  async *run({ messages, abortSignal }: ChatModelRunOptions) {
    const prompt = lastUserText(messages);
    const parts: ChatPart[] = [];
    let settled = false;
    let dirty = false;
    let wake: (() => void) | null = null;
    const done = (await getAgentHost())
      .run(prompt, {
        onEvent: (e: AgentEvent) => {
          applyAgentEvent(parts, e);
          dirty = true;
          wake?.();
        },
      })
      .then(() => { settled = true; wake?.(); })
      .catch((err: unknown) => {
        // 失败原句进流（ChatPanel 同款 ⚠ 前缀）——⛔ 静默吞（失败装没发生＝编谎的另一半）
        parts.push({ type: 'text', text: `⚠ ${err instanceof Error ? err.message : String(err)}` });
        settled = true;
        wake?.();
      });
    // 首帧空壳先落：发话后助手消息立刻在线程里（⛔ 等首事件才冒出来）
    yield { content: [], status: { type: 'running' } };
    while (!settled) {
      if (!dirty) await new Promise<void>((r) => { wake = r; });
      dirty = false;
      if (abortSignal.aborted) return; // 停止＝停显示；子进程照宿主语义跑完（头注「局限」）
      yield { content: [...parts], status: { type: 'running' } };
    }
    await done;
    // 收口防御：没等到结果的在途工具卡就地折成真话——⛔ 留 requires-action 僵尸挂在线程里
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.type === 'tool-call' && p.result === undefined) {
        parts[i] = { ...p, result: { why: t('这一轮在结果回来前就结束了。') }, isPreliminary: false };
      }
    }
    if (parts.length === 0) parts.push({ type: 'text', text: t('（这轮没有输出。）') });
    yield { content: [...parts], status: { type: 'complete', reason: 'stop' } };
  },
};

/* ── 渲染面（样式内联引用 --ide-* 令牌——ide.css 白名单外，见头注） ─────────────────────── */

const statusRowStyle: React.CSSProperties = {
  flex: 'none', padding: '6px 12px', fontSize: 11, lineHeight: 1.5,
  color: 'var(--ide-chrome-muted)', borderBottom: '1px solid var(--ide-border)',
};

/**
 * 状态行（statusDock 的读数风格搬进面板）：谁在答（宿主 agent 读数的 label——名字是数据⛔ 再
 * t() 一遍，ChatPanel 同款）＋在途审批 N 指路浮卡。读不出/没报都照真说——⛔ 编「已就绪」。
 */
function AgentStatusRow() {
  const [status, setStatus] = useState<ShellStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async (): Promise<void> => {
    try { setStatus(await bridgeStatus()); setFailed(false); } catch { setFailed(true); }
  }, []);
  // 起手一次（statusDock 同款三触发的第一颗）
  useEffect(() => { void refresh(); }, [refresh]);
  // 审批卡上下（op=approval）＋agent 一轮收尾（op=agent done/error）→ 刷新——⛔ 轮询（每读进账）
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      const d = ev.data as { vvh?: string; op?: string; event?: { type?: string } } | undefined;
      if (!d || d.vvh !== 'push') return;
      if (d.op === 'approval') void refresh();
      if (d.op === 'agent' && (d.event?.type === 'done' || d.event?.type === 'error')) void refresh();
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [refresh]);
  const agent = status?.agent ?? null;
  const speaker = agent ? (agent.rows.find((r) => r.id === agent.backend)?.label ?? agent.backend) : t('未知后端');
  const pending = status?.pendingApprovals ?? 0;
  return (
    <div style={statusRowStyle} data-workbench-ai-status>
      {failed
        ? t('agent 读数：问不出（status 读取失败）。')
        : status && !status.agent
          ? t('后端读数没报出来（宿主没这一段）。')
          : <>{t('助手')} · {speaker}</>}
      {pending > 0 && (
        <div data-workbench-ai-approvals style={{ marginTop: 2, color: '#f0a35e' }}>
          <span className="codicon codicon-shield" style={{ fontSize: 12, marginRight: 4 }} />
          {t('{n} 颗在途审批——审批浮卡在屏幕右下角，等人在那点头。', { n: pending })}
        </div>
      )}
    </div>
  );
}

/** 流式 markdown（@assistant-ui/react-markdown 的现成件——⛔ 手搓渲染器）。窄栏排版：标题降两档、
 *  代码块/表格在 300px 里横向滚；smooth 关掉＝到什么渲染什么（动画美化不冒充事件流）。 */
function MarkdownText() {
  return (
    <MarkdownTextPrimitive
      smooth={false}
      containerProps={{ style: { fontSize: 12.5, lineHeight: 1.55, overflowWrap: 'anywhere', margin: 0 } }}
      components={{
        h1: ({ node: _n, ...p }) => <h3 {...p} style={{ fontSize: 13.5, margin: '8px 0 4px' }} />,
        h2: ({ node: _n, ...p }) => <h4 {...p} style={{ fontSize: 13, margin: '8px 0 4px' }} />,
        h3: ({ node: _n, ...p }) => <h4 {...p} style={{ fontSize: 12.5, margin: '6px 0 3px' }} />,
        a: ({ node: _n, ...p }) => <a {...p} target="_blank" rel="noreferrer" style={{ color: 'var(--ide-link)' }} />,
        pre: ({ node: _n, ...p }) => (
          <pre {...p} style={{ background: 'var(--ide-input)', padding: 8, borderRadius: 6, overflowX: 'auto', fontSize: 12, margin: '4px 0' }} />
        ),
        table: ({ node: _n, ...p }) => <table {...p} style={{ borderCollapse: 'collapse', margin: '4px 0' }} />,
        th: ({ node: _n, ...p }) => <th {...p} style={{ border: '1px solid var(--ide-border-strong)', padding: '2px 6px' }} />,
        td: ({ node: _n, ...p }) => <td {...p} style={{ border: '1px solid var(--ide-border-strong)', padding: '2px 6px' }} />,
      }}
    />
  );
}

/** 工具调用卡（tools.Fallback 现成组件位——toolName 分流图标，pending/结果/退出码照真念）。 */
function AgentToolCard(props: ToolCallMessagePartProps) {
  const { toolName, args, result, isPreliminary, isError } = props;
  const arg = args as { command?: unknown; path?: unknown } | undefined;
  const command = typeof arg?.command === 'string' ? arg.command : '';
  const path = typeof arg?.path === 'string' ? arg.path : '';
  const res = (result ?? null) as { stdout?: string; stderr?: string; exitCode?: number; content?: string; path?: string; why?: string } | null;
  const pending = isPreliminary === true || result === undefined;
  const detail = res ? [res.stdout, res.stderr].filter(Boolean).join('\n') || res.content || res.why || '' : '';
  const shown = detail.length > 600 ? detail.slice(0, 600) + '…' : detail;
  const icon = toolName === 'file_edit' ? 'codicon-file-code' : toolName === 'shell' ? 'codicon-terminal' : 'codicon-tools';
  return (
    <div data-workbench-ai-tool={toolName}
      style={{ border: '1px solid var(--ide-border-strong)', borderRadius: 6, margin: '4px 0', fontSize: 12, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '3px 8px', background: 'var(--ide-list-hover)', flexWrap: 'wrap' }}>
        <span className={'codicon ' + icon} style={{ fontSize: 13, flex: 'none' }} />
        <span style={{ fontWeight: 600 }}>{toolName}</span>
        {pending && <span style={{ color: 'var(--ide-chrome-muted)' }}>{t('运行中…')}</span>}
        {isError && <span style={{ color: 'var(--ide-error)' }}>⚠</span>}
        {typeof res?.exitCode === 'number' && <span style={{ color: 'var(--ide-chrome-muted)' }}>{t('退出码 {n}', { n: res.exitCode })}</span>}
      </div>
      {(command || path) && (
        <div style={{ padding: '3px 8px', fontFamily: "Consolas, 'Cascadia Mono', monospace", whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          {command ? `$ ${command}` : t('编辑文件 {path}', { path })}
        </div>
      )}
      {shown && (
        <pre style={{ margin: 0, padding: '3px 8px', borderTop: '1px solid var(--ide-border)', maxHeight: 120, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: "Consolas, 'Cascadia Mono', monospace", fontSize: 11.5 }}>
          {shown}
        </pre>
      )}
    </div>
  );
}

const userRowStyle: React.CSSProperties = {
  margin: '8px 0 2px', alignSelf: 'flex-end', maxWidth: '92%',
  background: 'var(--ide-list-inactive-sel)', borderRadius: 8, padding: '5px 10px', fontSize: 12.5,
};
const assistantRowStyle: React.CSSProperties = { margin: '2px 0 8px', alignSelf: 'flex-start', maxWidth: '100%' };
const runningHintStyle: React.CSSProperties = { color: 'var(--ide-chrome-muted)', fontSize: 12.5 };

/** 用户消息（默认 Text 件＝p＋pre-line——真文字，⛔ 手搓）。 */
function UserMessage() {
  return (
    <MessagePrimitive.Root style={userRowStyle}>
      <MessagePrimitive.Parts />
    </MessagePrimitive.Root>
  );
}

/** 助手消息：Text＝流式 markdown・工具卡＝tools.Fallback・首帧空壳＝运行中提示（真在跑才画）。
 *  MessagePrimitive.Error＝runtime 层错误的兜底脸（adapter 已把 host 失败折成 ⚠ 文本——这颗是
 *  渲染层自己的保险，⛔ 静默白格）。 */
function AssistantMessage() {
  return (
    <MessagePrimitive.Root style={assistantRowStyle}>
      <MessagePrimitive.Parts
        components={{
          Text: MarkdownText,
          tools: { Fallback: AgentToolCard },
          Empty: () => <p style={runningHintStyle}>{t('运行中…')}</p>,
        }}
      />
      <div style={{ color: 'var(--ide-error)', fontSize: 12.5, margin: '4px 0' }}>
        <MessagePrimitive.Error />
      </div>
    </MessagePrimitive.Root>
  );
}

/** 输入面：Send（空串/运行中＝现成件自动停用）＋Cancel（不在跑＝现成件不画）。浏览器预览＝停用＋
 *  占位句说真话（⛔ 假输入框——点了也发不出的摆设）。 */
function ComposerRow({ noHost }: { noHost: boolean }) {
  return (
    <ComposerPrimitive.Root style={{ flex: 'none', display: 'flex', gap: 6, padding: 8, borderTop: '1px solid var(--ide-border)', alignItems: 'flex-end' }}>
      <ComposerPrimitive.Input
        autoFocus
        minRows={1}
        maxRows={6}
        disabled={noHost}
        placeholder={noHost ? t('这扇窗没有 agent 运行时（浏览器预览）——要真跑 agent 用桌面壳或 VS Code 壳。') : t('问点什么，或让它改代码…')}
        style={{ flex: 1, minWidth: 0, resize: 'none', padding: '4px 8px', fontSize: 12.5, fontFamily: 'inherit', background: 'var(--ide-input)', color: 'var(--ide-editor-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 4 }}
      />
      <ComposerPrimitive.Send
        style={{ flex: 'none', padding: '4px 12px', border: 'none', borderRadius: 4, cursor: 'pointer', fontSize: 12.5, background: 'var(--ide-accent)', color: 'var(--ide-accent-fg)' }}
      >
        {t('发送')}
      </ComposerPrimitive.Send>
      <ComposerPrimitive.Cancel
        title={t('停止')}
        style={{ flex: 'none', padding: '4px 10px', border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: 'pointer', fontSize: 12.5, background: 'transparent', color: 'var(--ide-chrome-fg)' }}
      >
        <span className="codicon codicon-debug-stop" style={{ fontSize: 13 }} />
      </ComposerPrimitive.Cancel>
    </ComposerPrimitive.Root>
  );
}

/**
 * 壳右栏 AI 面板本体。布局：状态行（flex none）→ 线程（flex 1 min-height 0）→ 输入面（flex none）
 * → 去画布通道钮（flex none——同一 agent 通道另一张脸的入口）。
 */
export default function AIPanel() {
  const runtime = useLocalRuntime(agentAdapter, { maxSteps: 1 });
  // 浏览器预览窗＝browser 档（getAgentHost 收口的主人说了算——⛔ 自己摸 __TAURI__/acquireVsCodeApi）
  const [noHost, setNoHost] = useState(false);
  useEffect(() => { void getAgentHost().then((h) => setNoHost(h.id === 'browser')); }, []);
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div data-workbench-ai-panel style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <AgentStatusRow />
        {noHost && (
          <p data-workbench-ai-nohost style={{ flex: 'none', margin: 0, padding: '6px 12px', fontSize: 11.5, color: 'var(--ide-error)' }}>
            {t('这扇窗没有 agent 运行时（浏览器预览）——要真跑 agent 用桌面壳或 VS Code 壳。')}
          </p>
        )}
        <ThreadPrimitive.Root style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <ThreadPrimitive.Viewport autoScroll style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '0 12px 4px', display: 'flex', flexDirection: 'column' }}>
            <ThreadPrimitive.Empty>
              <p style={{ ...runningHintStyle, padding: '8px 0' }}>{t('问点什么，或让它改代码…')}</p>
            </ThreadPrimitive.Empty>
            <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
          </ThreadPrimitive.Viewport>
          <ComposerRow noHost={noHost} />
        </ThreadPrimitive.Root>
        {/* 画布上的浮动 ChatPanel＝同一 agent 通道的另一张脸（头注「两张脸」）——这颗钮开那一格。 */}
        <button className="ide-aux-btn" data-workbench-open-canvas
          onClick={() => requestIdeOpen({ kind: 'canvas', src: null })}>
          <span className="codicon codicon-link" />{t('打开空白画布（AI 助手在线）')}
        </button>
      </div>
    </AssistantRuntimeProvider>
  );
}
