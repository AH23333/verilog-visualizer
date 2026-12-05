import { type ComponentProps, type CSSProperties, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import '@vscode/codicons/dist/codicon.css';
import { getAgentHost, type AgentBackend, type AgentConfig, type AgentEvent } from '../lib/host/agentHost';
import { bridgeStatus, desktopInvoke, type AgentReadout } from '../lib/host/desktop';
import { errorLine, approvalPointerLine, doneFailureLine } from '../app/agentEventLines';   // F22：两脸共用翻译件（句子/i18n 键一份主人）
import { AgentComposerControls } from '../app/AgentComposerControls';
import { AgentConnectionConfig } from '../app/AgentConnectionConfig';
import { useAgentAttachments } from '../app/useAgentAttachments';
import { useAgentConnection } from '../app/useAgentConnection';
import { AGENT_STOP_CHECKING, AGENT_STOP_CONFIRMING, AGENT_STOP_INACTIVE, AGENT_STOP_RECOVER, AGENT_STOP_RETRY, AGENT_STOP_UNCONFIRMED, useAgentStop } from '../app/useAgentStop';
import { approvalResponseLabel, claimApprovalSurface, getInlineApprovalSnapshot, onApprovalSettled, subscribeInlineApprovals, type ApprovalSettledInfo } from '../lib/host/approvalClient';
import { AgentApprovalInbox } from '../app/AgentApprovalInbox';
import { AgentToolCard, type AgentToolResult } from '../app/AgentToolCard';
import { subscribeWriteReview, writeReviewVersion } from '../app/writeReviewLedger';   // R590／#19：门面写审阅面的账（两张脸同一份账）
import { chatReviewFace } from './chatReviewFace';
import { t } from '../i18n';   // i18n：中文原文即键（I18N_DESIGN §二）；差闸 v4 盯上屏直出
import { errorText } from '../app/errorText';
import { imeComposing } from '../app/keyboardGuards';

export interface Msg {
  role: 'user' | 'agent';
  text: string;
  speaker?: string;
  kind?: 'text' | 'tool';
  toolName?: string;
  toolCallId?: string;
  command?: string;
  path?: string;
  result?: AgentToolResult;
  pending?: boolean;
  isError?: boolean;
  isAwaitingApproval?: boolean;
  approvalId?: string;
  approvalTitle?: string;
}

/** R958：历史行用发送时钉住的 speaker；只有旧消息没钉住时才回落到当前后端。 */
export function messageSpeaker(message: Msg, current: string): string {
  return message.speaker ?? current;
}
interface AgentModel { id: string; label: string; connected: boolean; isDefault: boolean }
interface AgentModelsReadout {
  models: AgentModel[];
  defaultModel: string;
  modelsError: string;
  sidecarUp: boolean;
}

type ComposerControlsProps = ComponentProps<typeof AgentComposerControls>;
type PermissionMode = ComposerControlsProps['permissionMode'];
type ModelSelection = ComposerControlsProps['model'];
type ChatAgentReadout = AgentReadout & { permissionMode?: PermissionMode };
type ChatAgentConfig = AgentConfig & { permissionMode?: PermissionMode };

/** 审批结算只翻匹配 id 的指路线；消费后摘掉 id，重复广播＝原样返回（不追加、不改写）。 */
export function settleApprovalMessage(log: Msg[], info: ApprovalSettledInfo): Msg[] {
  const index = log.findIndex((m) => m.kind !== 'tool' && m.approvalId === info.approvalId);
  const waitingTool = log.some((msg) => msg.kind === 'tool' && msg.isAwaitingApproval && msg.approvalId === info.approvalId);
  if (index < 0 && !waitingTool) return log;
  const next = waitingTool
    ? log.map((msg) => msg.kind === 'tool' && msg.isAwaitingApproval && msg.approvalId === info.approvalId
      ? { ...msg, isAwaitingApproval: false }
      : msg)
    : log.slice();
  if (index < 0) return next;
  const msg = next[index];
  next[index] = {
    ...msg,
    text: `✓ ${t('审批已应答：{title}（{response}）。', { title: msg.approvalTitle ?? '', response: approvalResponseLabel(info.response) })}\n`,
    approvalId: undefined,
    approvalTitle: undefined,
  };
  return next;
}

/** 工具事件与 AIPanel 同口径配对：有 id 认 id，旧 mock/Claude shell 才按命令回填。 */
export function applyChatToolEvent(log: Msg[], e: AgentEvent): Msg[] {
  if (e.type === 'tool_use') {
    return [...log, {
      role: 'agent', kind: 'tool', text: t('调用工具 {tool}…', { tool: e.tool ?? 'tool' }),
      toolName: e.tool ?? 'tool', toolCallId: e.toolCallId, command: e.command, pending: true,
    }];
  }
  if (e.type !== 'shell' && e.type !== 'file_edit') return log;
  const command = e.command ?? '';
  const path = e.path ?? '';
  const result: AgentToolResult = e.type === 'shell'
    ? { stdout: e.stdout ?? '', stderr: e.stderr ?? '', exitCode: e.exitCode }
    : { path, content: e.content ?? '', old: e.old ?? '' };
  let index = -1;
  for (let i = log.length - 1; i >= 0; i--) {
    const msg = log[i];
    if (msg.kind !== 'tool' || !msg.pending) continue;
    if (e.toolCallId) {
      if (msg.toolCallId === e.toolCallId) { index = i; break; }
    } else if (e.type === 'shell' && msg.command === command) { index = i; break; }
  }
  const completed: Msg = {
    role: 'agent', kind: 'tool', toolName: e.type === 'shell' ? 'shell' : 'file_edit',
    toolCallId: e.toolCallId, command, path, result, pending: false,
    isError: e.type === 'shell' && typeof e.exitCode === 'number' && e.exitCode !== 0,
    text: e.type === 'shell' ? `$ ${command}` : t('编辑文件 {path}', { path }),
  };
  if (index < 0) return [...log, completed];
  const next = log.slice();
  next[index] = {
    ...next[index], ...completed,
    isAwaitingApproval: next[index].isAwaitingApproval,
    approvalId: next[index].approvalId,
  };
  return next;
}

export function applyChatApproval(log: Msg[], e: AgentEvent, approvalId = e.approvalId ? 'oc-' + e.approvalId : undefined): Msg[] {
  if (e.type !== 'approval') return log;
  const tool = e.tool ?? '';
  if (!tool) return log;
  let index = -1;
  for (let i = log.length - 1; i >= 0; i--) {
    const msg = log[i];
    if (msg.kind !== 'tool' || msg.approvalId) continue;
    if (msg.toolName === tool || msg.command === tool || msg.command?.startsWith(`${tool} →`)) { index = i; break; }
  }
  if (index < 0) return log;
  const next = log.slice();
  next[index] = { ...next[index], isAwaitingApproval: true, approvalId };
  return next;
}

export function applyChatInlineApproval(log: Msg[], approvalId: string, tool: string): Msg[] {
  return applyChatApproval(log, { sessionId: '', type: 'approval', tool }, approvalId);
}

/** 轮终没有结果的在途卡就地收口，避免永远显示“运行中…”。 */
export function settlePendingChatTools(log: Msg[]): Msg[] {
  return log.map((msg) => msg.kind === 'tool' && msg.pending && !msg.isAwaitingApproval
    ? { ...msg, pending: false, result: { why: t('这一轮在结果回来前就结束了。'), incomplete: true } }
    : msg);
}

/** 共用 controls 在壳里吃 --ide-*；独立画布没有 ide.css/主题注入，这里只补同名令牌，不改它的视觉语义。 */
const chatTokenStyle = {
  '--ide-chrome-fg': 'var(--vv-fg-chrome, var(--vscode-editor-foreground, #ddd))',
  '--ide-chrome-muted': 'var(--vv-fg-chrome-muted, var(--vscode-descriptionForeground, #aaa))',
  '--ide-border-strong': 'var(--vv-border-strong, var(--vscode-input-border, #555))',
  '--ide-border': 'var(--vv-border, var(--vscode-panel-border, #333))',
  '--ide-list-hover': 'var(--vv-bg-list-hover, var(--vscode-list-hoverBackground, #333))',
  '--ide-list-active': 'var(--vv-bg-list-active, var(--vscode-list-activeSelectionBackground, #094771))',
  '--ide-list-inactive-sel': 'var(--vv-bg-list-inactive-sel, var(--vscode-list-inactiveSelectionBackground, #37373d))',
  '--ide-menu': 'var(--vv-bg-menu, var(--vscode-menu-background, #252526))',
  '--ide-menu-border': 'var(--vv-border-menu, var(--vscode-menu-border, #454545))',
  '--ide-shadow': 'var(--vv-shadow, 0 4px 16px rgba(0, 0, 0, 0.5))',
  '--ide-error': 'var(--vv-error, var(--vscode-errorForeground, #f44))',
  '--ide-accent': 'var(--vv-accent, var(--vscode-focusBorder, #007fd4))',
  '--ide-input': 'var(--vv-bg-input, var(--vscode-input-background, #252526))',
  '--ide-editor-fg': 'var(--vv-fg-editor, var(--vscode-editor-foreground, #ddd))',
} as CSSProperties;
const composerTokenStyle: CSSProperties = { display: 'contents', ...chatTokenStyle };

/**
 * agent 对话面板：发 prompt → 经 getAgentHost().run 把请求送宿主后端 spawn 的 agent，
 * 流式 AgentEvent 实时渲染。后端（Extension Host / Rust）负责真正跑 agent 与落盘。
 *
 * R200／#115：抬头与每一行的名字改吃**宿主真值**（`status.agent`）。此前这里恒定写"AI 助手"、
 * 每行前缀逐字写 `AI:`，而 `AgentHost.configure` 在 `src/**` 零调用点＝两壳只能跑 mock 罐头——
 * 屏幕上那句话是假的。顺带把"选哪颗后端"这颗入口放进面板（名册与可用性＝`shared/agentBackends.json` 那份主人，
 * 跑不动的选项⛔ 藏起来而是摆出来并说得出为什么：他那条"⛔ 让用户去装/去重启"的规矩＝程序自己说清楚）。
 *
 * R513（15 号档甲 F21/F22·休眠脸族）：
 *  · F21 run 可停＋卸载即停：每轮 AbortController 进 host.run 第 4 参（停止/卸载当场摘订阅＋resolve，
 *    ⛔ 悬挂到轮终）；停止钮按当前 sessionId 调 desktopAgentAbort（诚实三态＋诊断——AIPanel 同款）；
 *    卸载（关浮球）＝停轮——本面板无线程持久化（重开即白纸），
 *    关门放跑＝这轮输出永久无头（F1 同款病）。停了不是失败了：⏹ 已停止行（AIPanel 徽章同句同键）。
 *  · F22 事件面对表落后（休眠 rot）：configure cast 用 AgentBackend 真型（旧字面量缺 'opencode'）；
 *    tool_use/approval/done 三分支补齐（句子主人＝agentEventLines 两脸共用件——⛔ 再抄一遍）；
 *    顺刀：流内增量在工具边界丢字（旧形 `buf = ''` 直接蒸发——agent 先说一段再调工具，那段话没了）。
 */
export default function ChatPanel({ onClose }: { onClose: () => void }) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Msg[]>([]);
  const [stream, setStream] = useState('');
  const [agent, setAgent] = useState<ChatAgentReadout | null>(null);
  const [projectRoot, setProjectRoot] = useState('');
  const [models, setModels] = useState<AgentModel[]>([]);
  const [modelsError, setModelsError] = useState('');
  const [configOpen, setConfigOpen] = useState(false);
  // R725：配置面板里那颗「收起」点了会把自己卸载——焦点必须交给一个仍在场的落点，
  // 否则键盘用户直接掉回 body。回消息输入框是同一块 composer 的稳定入口。
  const composerInputRef = useRef<HTMLInputElement>(null);
  const [modelDraft, setModelDraft] = useState('');
  const { attachments, addFile, addPath, remove, clear, error: attachmentError } = useAgentAttachments();
  const connection = useAgentConnection({ agent, refresh: () => refreshAgent() });
  const permissionMode = agent?.permissionMode ?? 'default';
  const scrollRef = useRef<HTMLDivElement>(null);
  const [following, setFollowing] = useState(true);
  // R590（#19）：门面写的逐块审阅面吃的是**账的变化**（推送常晚于卡到位那一族），故整面板订阅一次
  // 版本号＝每一行重问一遍认领（认领臂见 chatReviewFace.tsx；⛔ 在 .map 里逐颗挂钩子＝违反 hooks 规则）。
  // 这颗数同时落在 data-vv-chat-review-epoch 上＝真窗/测试可验「账一变这张脸真的重渲染」。
  const reviewEpoch = useSyncExternalStore(subscribeWriteReview, writeReviewVersion, writeReviewVersion);
  const runCtlRef = useRef<AbortController | null>(null);   // F21：在飞轮的停止柄
  const offApprovalSettledRef = useRef<(() => void) | null>(null);
  const agentStop = useAgentStop();
  agentStop.setLocalCancel(() => runCtlRef.current?.abort());

  useEffect(() => () => {
    offApprovalSettledRef.current?.();
    offApprovalSettledRef.current = null;
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (el && following) el.scrollTop = el.scrollHeight;
  }, [log, stream, following]);

  function followLatest(): void {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    setFollowing(true);
  }

  // 起手问一次，切换后再问一次（⛔ 轮询：`status` 每读必进账 §9.5，与角标同一口径）
  const refreshAgent = useCallback(async (): Promise<void> => {
    try {
      const status = await bridgeStatus();
      setAgent(status.agent ?? null);
      setProjectRoot(status.projectRoot ?? '');
    } catch { setAgent(null); setProjectRoot(''); }
  }, []);
  useEffect(() => { void refreshAgent(); }, [refreshAgent]);
  useEffect(() => {
    agentStop.controller.setScope(projectRoot);
  }, [agentStop.controller, projectRoot, agentStop.state.phase]);

  // 模型名册两条到达路：sidecar ready 推送＋面板后开时补握缓存；非桌面壳没有这条 invoke。
  const refreshModels = useCallback(async (): Promise<void> => {
    try {
      const roster = await desktopInvoke<AgentModelsReadout>('agent_oc_models');
      if (roster) { setModels(roster.models ?? []); setModelsError(roster.modelsError ?? ''); }
    } catch { /* 非桌面壳＝名册空着照实说 */ }
  }, []);
  useEffect(() => { void refreshModels(); }, [refreshModels]);
  useEffect(() => {
    const onMsg = (ev: MessageEvent): void => {
      const data = ev.data as { vvh?: string; op?: string; models?: AgentModel[]; modelsError?: string } | undefined;
      if (data?.vvh !== 'push' || data.op !== 'agentModels') return;
      setModels(data.models ?? []);
      setModelsError(data.modelsError ?? '');
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);
  useEffect(() => { setModelDraft(agent?.model ?? ''); }, [agent?.model]);

  /** 抬头与每行前缀用那颗真值；读不到（老宿主/没那段读数）时说"不知道"，⛔ 退回写"AI"。 */
  const backendLabel = (id: string, label: string) => id === 'opencode' ? 'opencode' : id === 'mock' ? t('罐头演示（mock）') : label;
  const speaker = agent ? backendLabel(agent.backend, agent.rows.find((r) => r.id === agent.backend)?.label ?? agent.backend) : t('未知 AI 服务');

  /** F21：点击停止只负责同步取消本地流；后端回执/重试/卸载停止全部归共享状态机。 */
  function stopRun(): void {
    runCtlRef.current?.abort();
  }

  /** 首次回执未确认后的重试仍打同一 session；重试拿到 killed 才补「已停止」行。 */
  async function retryStop(): Promise<void> {
    if (agentStop.controller.getState().phase !== 'unconfirmed') return;
    const outcome = await agentStop.controller.stop();
    if (outcome === 'killed') setLog((l) => [...l, { role: 'agent', text: `⏹ ${t('已停止')}`, speaker }]);
    else console.debug('[ai] agent_oc_abort 回执非真杀：', outcome);
  }

  async function recoverStop(): Promise<void> {
    const state = await agentStop.controller.recover();
    if (state === 'clear') setLog((l) => [...l, { role: 'agent', text: `⏹ ${t(AGENT_STOP_INACTIVE)}`, speaker }]);
  }

  async function switchBackend(id: string): Promise<void> {
    try {
      // F22：cast 用 AgentBackend 真型——旧字面量 'mock'|'aider'|'claude' 缺 'opencode'（名册有、类型没有＝说谎的窄化）。
      await (await getAgentHost()).configure(id as AgentBackend, { model: null, apiKey: null, baseUrl: null, permissionMode: null });
      await refreshAgent();
      setLog((l) => [...l, { role: 'agent', text: t('已切到 {name}（本窗口内有效）', { name: backendLabel(id, agent?.rows.find((r) => r.id === id)?.label ?? id) }), speaker }]);
    } catch (err) {
      setLog((l) => [...l, { role: 'agent', text: `⚠ ${t('切换 AI 服务失败：{msg}', { msg: errorText(err) })}`, speaker }]);
    }
  }

  async function changeModel(value: ModelSelection): Promise<void> {
    if (!agent) return;
    const model = String(value ?? '').trim();
    try {
      await (await getAgentHost()).configure(agent.backend as AgentBackend, { model: model || null });
      await refreshAgent();
      setLog((l) => [...l, { role: 'agent', text: model ? t('模型记为 {m}（下一轮生效）', { m: model }) : t('模型已恢复默认（下一轮生效）'), speaker }]);
    } catch (err) {
      setLog((l) => [...l, { role: 'agent', text: `⚠ ${t('切换模型失败：{msg}', { msg: errorText(err) })}`, speaker }]);
    }
  }

  async function changePermission(value: PermissionMode): Promise<void> {
    if (!agent) return;
    try {
      const config: ChatAgentConfig = { permissionMode: value };
      await (await getAgentHost()).configure(agent.backend as AgentBackend, config);
      await refreshAgent();
    } catch (err) {
      setLog((l) => [...l, { role: 'agent', text: `⚠ ${t('切换权限失败：{msg}', { msg: errorText(err) })}`, speaker }]);
    }
  }

  async function send() {
    const text = input.trim();
    if (!text || busy || runCtlRef.current || !agentStop.controller.canSend()) return;
    const runSpeaker = speaker;
    const ctl = new AbortController();
    runCtlRef.current = ctl;
    const context = attachments.length > 0 ? { focus: null, tree: null, refs: attachments } : undefined;
    setInput('');
    clear();
    setLog((l) => [...l, { role: 'user', text }]);
    setBusy(true);
    let buf = '';
    /** 流内增量落账（F22 顺刀：旧形工具边界 `buf = ''` 直接丢字——agent 先说一段再调工具，那段话蒸发；
     *  AIPanel 的 parts 全保留，行面没理由丢）。 */
    const flush = (): void => {
      if (buf) { setLog((l) => [...l, { role: 'agent', text: buf, speaker: runSpeaker }]); buf = ''; }
      setStream('');
    };
    try {
      const host = await getAgentHost();
      if (ctl.signal.aborted) return;
      if (!agentStop.controller.track(ctl.signal)) return;
      const offApprovalSettled = onApprovalSettled((info) => {
        setLog((l) => settleApprovalMessage(l, info));
      });
      const existingInlineApprovals = new Set(getInlineApprovalSnapshot().map((record) => record.opts.id));
      const pairInlineApprovals = (): void => {
        setLog((current) => {
          let next = current;
          for (const record of getInlineApprovalSnapshot()) {
            const approvalId = record.opts.id;
            if (existingInlineApprovals.has(approvalId) || approvalId.startsWith('oc-')
              || (record.phase !== 'pending' && record.phase !== 'replying')
              || next.some((msg) => msg.kind === 'tool' && msg.approvalId === approvalId)) continue;
            next = applyChatInlineApproval(next, approvalId, record.opts.tool);
          }
          return next;
        });
      };
      const offInlineApprovals = subscribeInlineApprovals(pairInlineApprovals);
      pairInlineApprovals();
      offApprovalSettledRef.current = () => {
        offApprovalSettled();
        offInlineApprovals();
      };
      const running = host.run(text, {
        onEvent: (e: AgentEvent) => {
          // F22：七型对表 AIPanel 的 applyAgentEvent（句子主人＝agentEventLines 共用件）；rewound
          // 消费归检查点坞 ⛔ run 流（AgentEvent 契约注）；未知 type 静默落过（两脸同款口径——认不出的⛔ 编内容）。
          if (e.type === 'text') { buf += e.text || ''; setStream(buf); }
          else if (e.type === 'tool_use' || e.type === 'shell' || e.type === 'file_edit') {
            flush();
            setLog((l) => applyChatToolEvent(l, e));
          } else if (e.type === 'error') {
            flush();
            setLog((l) => [...l, { role: 'agent', text: errorLine(e), speaker: runSpeaker }]);
          } else if (e.type === 'approval') {
            flush();
            setLog((l) => [...applyChatApproval(l, e), {
              role: 'agent', text: approvalPointerLine(e), speaker: runSpeaker,
              approvalId: 'oc-' + e.approvalId, approvalTitle: e.title ?? e.tool ?? '',
            }]);
          } else if (e.type === 'done') {
            flush();
            const line = doneFailureLine(e);
            if (line) setLog((l) => [...l, { role: 'agent', text: line, speaker: runSpeaker }]);
          }
          pairInlineApprovals();
        },
      }, context, ctl.signal);   // F21：abortSignal 进场——停止/卸载当场摘订阅＋resolve（⛔ 悬挂到轮终）
      agentStop.controller.updateSession(ctl.signal);
      await running;
      if (buf) { setLog((l) => [...l, { role: 'agent', text: buf, speaker: runSpeaker }]); setStream(''); }
      if (ctl.signal.aborted) {
        const outcome = await agentStop.controller.result();
        if (outcome === 'killed') setLog((l) => [
          ...l.map((m) => m.kind === 'tool' && m.isAwaitingApproval ? { ...m, isAwaitingApproval: false } : m),
          { role: 'agent', text: `⏹ ${t('已停止')}`, speaker: runSpeaker },
        ]);
        else console.debug('[ai] agent_oc_abort 回执非真杀：', outcome);
      }
    } catch (err) {
      setLog((l) => [...l, { role: 'agent', text: `⚠ ${t('AI 助手遇到错误：{msg}', { msg: errorText(err) })}`, speaker: runSpeaker }]);
    } finally {
      offApprovalSettledRef.current?.();
      offApprovalSettledRef.current = null;
      agentStop.controller.release(ctl.signal);
      if (runCtlRef.current === ctl) runCtlRef.current = null;
      setLog((l) => settlePendingChatTools(l));
      setBusy(false);
      setStream('');
    }
  }

  return (
    <div
      role="region"
      aria-label={t('AI 助手')}
      aria-busy={busy}
      onPointerDownCapture={() => claimApprovalSurface('chatpanel')}
      onFocusCapture={() => claimApprovalSurface('chatpanel')}
      style={{
        ...chatTokenStyle,
        // R867：360 定宽在 320/280 画布档左溢（320 实测 x−48、右 312，头半截连同输入框一起出屏）；
        // 夹到容器减 16（左右各 8），宽档仍 360 不变。
        position: 'absolute', right: 8, top: 56, bottom: 8, width: 'min(360px, calc(100% - 16px))', minWidth: 0, boxSizing: 'border-box', zIndex: 50,
        display: 'flex', flexDirection: 'column',
        background: 'var(--vscode-editor-background, #1e1e1e)',
        color: 'var(--vscode-editor-foreground, #ddd)',
        border: '1px solid var(--vscode-panel-border, #333)',
        borderRadius: 8, overflow: 'hidden',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, minWidth: 0, padding: '6px 10px', borderBottom: '1px solid var(--vscode-panel-border, #333)' }}>
        {/* ：抬头念的是真在答的那颗，⛔ 恒定写"AI 助手"（名册里那颗 label 是数据，⛔ 再 t() 一遍） */}
        <span title={speaker} style={{ flex: '1 1 0', minWidth: 0, fontWeight: 600, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t('助手')} · {speaker}</span>
        <select
          aria-label={t('切换 AI 服务')}
          title={agent ? backendLabel(agent.backend, agent.rows.find((r) => r.id === agent.backend)?.label ?? agent.backend) : t('在读…')}
          value={agent?.backend ?? ''}
          aria-disabled={!agent || busy || !agentStop.controller.canSend() || undefined}
          onChange={(e) => { if (agent && !busy && agentStop.controller.canSend()) void switchBackend(e.target.value); }}
          style={{ flex: '0 0 110px', minWidth: 0, fontSize: 12, background: 'var(--vscode-input-background, #3c3c3c)', color: 'var(--vscode-input-foreground, #ddd)', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 4, opacity: !agent || busy || !agentStop.controller.canSend() ? 0.55 : 1, cursor: !agent || busy || !agentStop.controller.canSend() ? 'default' : 'pointer' }}
        >
          {!agent && <option value="">{t('在读…')}</option>}
          {(agent?.rows ?? []).map((r) => (
            <option key={r.id} value={r.id} disabled={!r.available} title={r.available ? r.why : `${r.why}｜${t('本机没找到 {bin}（或设 {env}）', { bin: r.bin, env: r.envKey })}`}>
              {backendLabel(r.id, r.label)}{r.available ? '' : ` · ${t('本机没找到')}`}
            </option>
          ))}
        </select>
        <button type="button" aria-label={t('关闭')} onClick={onClose} style={{ flex: 'none', width: 24, height: 24, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'transparent', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: 14 }}>✕</button>
      </div>
      <div data-chat-transient-note role="note" style={{ flex: 'none', padding: '4px 10px', fontSize: 11, lineHeight: 1.4, color: 'var(--vscode-descriptionForeground, #aaa)', borderBottom: '1px solid var(--vscode-panel-border, #333)', background: 'var(--vscode-textBlockQuote-background, var(--vscode-sideBar-background, #252526))' }}>
        {t('临时会话：关闭后清空；需要保存历史与完整工具审阅，请使用工作台 AI 面板。')}
      </div>
      <div
        ref={scrollRef}
        data-vv-chat-review-epoch={reviewEpoch}
        role="log"
        aria-live="polite"
        aria-relevant="additions text"
        onScroll={() => {
          const el = scrollRef.current;
          if (el) setFollowing(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
        }}
        style={{ flex: 1, overflow: 'auto', padding: 10, fontSize: 13, lineHeight: 1.5 }}
      >
        {!following && (
          <button type="button" data-chat-follow-latest onClick={followLatest} style={{ position: 'sticky', top: 8, float: 'right', zIndex: 1, padding: '3px 8px', minHeight: 24, border: '1px solid var(--vscode-input-border, #555)', borderRadius: 12, background: 'var(--vscode-sideBar-background, #252526)', color: 'inherit', cursor: 'pointer', fontSize: 11 }}>
            {t('回到底部')}
          </button>
        )}
        {log.map((m, i) => m.kind === 'tool' ? (
          <AgentToolCard
            key={i}
            toolName={m.toolName ?? 'tool'}
            args={{ command: m.command, path: m.path }}
            result={m.result}
            isPreliminary={m.pending}
            isError={m.isError}
            isAwaitingApproval={m.isAwaitingApproval}
            diffReview={chatReviewFace(m, i)}   // R590／#19：门面写那张卡补上逐块审阅面（与工作台 AI 面板同形状同本体）
          />
        ) : (
          <div key={i} style={{ margin: m.role === 'user' ? '10px 0 8px' : '4px 0 8px', whiteSpace: 'pre-wrap' }}>
            {m.role === 'user' ? (
              <div style={{ display: 'inline-block', maxWidth: '92%', padding: '5px 9px', borderRadius: '4px 10px 10px 10px', background: 'var(--vscode-list-inactiveSelectionBackground, #37373d)', color: 'var(--vscode-editor-foreground, #ddd)' }}>
                <span style={{ display: 'block', marginBottom: 2, fontSize: 11, color: 'var(--vscode-textLink-foreground, #4af)' }}>{t('你')}</span>
                {m.text}
              </div>
            ) : (
              <><span style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground, #aaa)' }}>{messageSpeaker(m, speaker)}:</span>{' '}{m.text}</>
            )}
          </div>
        ))}
        {stream && <div style={{ whiteSpace: 'pre-wrap', opacity: 0.85, margin: '4px 0 8px' }}><span style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground, #aaa)' }}>{speaker}:</span> {stream}</div>}
        <AgentApprovalInbox surfaceId="chatpanel" />
      </div>
      <div style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderTop: '1px solid var(--vscode-panel-border, #333)' }}>
        {agentStop.state.phase === 'confirming' && (
          <div role="status" data-workbench-ai-stop-confirming style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground, #aaa)' }}>{t(AGENT_STOP_CONFIRMING)}</div>
        )}
        {agentStop.state.phase === 'checking' && (
          <div role="status" data-workbench-ai-stop-checking style={{ fontSize: 11, color: 'var(--vscode-descriptionForeground, #aaa)' }}>{t(AGENT_STOP_CHECKING)}</div>
        )}
        {agentStop.state.phase === 'unconfirmed' && (
          <div data-workbench-ai-stop-unconfirmed style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--vscode-errorForeground, #f44)' }}>
            <span role="alert" style={{ flex: '1 1 180px' }}>{t(AGENT_STOP_UNCONFIRMED)}</span>
            <button type="button" data-workbench-ai-stop-retry onClick={() => { void retryStop(); }}
              style={{ flex: 'none', minHeight: 24, padding: '0 7px', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3, background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 11 }}>
              {t(AGENT_STOP_RETRY)}
            </button>
            <button type="button" data-workbench-ai-stop-recover onClick={() => { void recoverStop(); }}
              style={{ flex: 'none', minHeight: 24, padding: '0 7px', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3, background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 11 }}>
              {t(AGENT_STOP_RECOVER)}
            </button>
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
          <input
            ref={composerInputRef}
            data-chat-composer-input
            aria-label={t('消息')}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !imeComposing(e.nativeEvent)) void send(); }}
            placeholder={busy ? t('运行中…') : t('问点什么，或让它改代码…')}
            title={busy ? t('运行中…') : t('问点什么，或让它改代码…')}
            readOnly={busy || !agentStop.controller.canSend()}
            aria-disabled={busy || !agentStop.controller.canSend() || undefined}
            style={{
              flex: 1, minWidth: 0, padding: '4px 8px', fontSize: 13,
              background: 'var(--vscode-input-background, #3c3c3c)',
              color: 'var(--vscode-input-foreground, #ddd)',
              border: '1px solid var(--vscode-input-border, #555)', borderRadius: 4,
              opacity: busy || !agentStop.controller.canSend() ? 0.7 : 1,
            }}
          />
          <button type="button" onClick={() => { if (!busy && agentStop.controller.canSend()) void send(); }} aria-disabled={busy || !agentStop.controller.canSend() || undefined} style={{ flex: 'none', minHeight: 24, padding: '4px 12px', border: 'none', borderRadius: 4, cursor: busy || !agentStop.controller.canSend() ? 'default' : 'pointer', background: 'var(--vscode-button-background, #0e639c)', color: 'var(--vscode-button-foreground, #fff)', opacity: busy || !agentStop.controller.canSend() ? 0.55 : 1 }}>
            {t('发送')}
          </button>
          {/* F21：停止钮——按当前轮次的 sessionId 请求宿主终止进程。 */}
          {busy && (
            <button type="button"
              onClick={() => { if (agentStop.state.phase !== 'confirming') void stopRun(); }}
              aria-disabled={agentStop.state.phase === 'confirming' || undefined}
              title={t('停止')}
              style={{ flex: 'none', minHeight: 24, padding: '4px 12px', border: 'none', borderRadius: 4, cursor: agentStop.state.phase === 'confirming' ? 'default' : 'pointer', background: 'var(--vscode-button-secondaryBackground, #3a3d41)', color: 'var(--vscode-button-foreground, #fff)', opacity: agentStop.state.phase === 'confirming' ? 0.55 : 1 }}
            >
              ⏹ {t('停止')}
            </button>
          )}
        </div>
        <div style={composerTokenStyle}>
          <AgentComposerControls
            backend={agent?.backend ?? ''}
            model={agent?.model ?? null}
            models={agent?.backend === 'opencode' ? models : []}
            modelsError={agent?.backend === 'opencode' ? modelsError : ''}
            permissionMode={permissionMode}
            disabled={busy || !agent || !agentStop.controller.canSend()}
            attachments={attachments}
            onAddFile={addFile}
            onAddPath={addPath}
            onRemove={remove}
            onModelChange={(value) => void changeModel(value)}
            onPermissionChange={(value) => void changePermission(value)}
            onManageModels={() => { void refreshModels(); setConfigOpen(true); }}
          />
        </div>
        {configOpen && (
          <div data-workbench-ai-config="" id="vv-chat-ai-config" role="region" aria-label={t('API 配置')} style={{ display: 'flex', flexDirection: 'column', gap: 5, padding: 7, border: '1px solid var(--vscode-panel-border, #333)', borderRadius: 4, background: 'var(--vscode-sideBar-background, #252526)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button type="button" data-workbench-ai-config-toggle="" aria-expanded="true" aria-controls="vv-chat-ai-config" aria-label={t('收起 API 配置')} title={t('收起 API 配置')} onClick={() => { setConfigOpen(false); requestAnimationFrame(() => composerInputRef.current?.focus()); }}
                style={{ flex: 'none', minHeight: 24, padding: '0 7px', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 4, background: 'transparent', color: 'inherit', cursor: 'pointer', fontSize: 11 }}>
                <span className="codicon codicon-settings" style={{ fontSize: 11, marginRight: 3 }} aria-hidden="true" />{t('API 配置')}
              </button>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--vscode-descriptionForeground, #aaa)', fontSize: 11 }}>
                {agent?.backend === 'mock' ? t('当前只是演示，不会连接真实 AI。') : t('模型与连接设置')}
              </span>
            </div>
            {agent && agent.backend !== 'aider' && (
              <AgentConnectionConfig
                providers={connection.providers}
                draft={connection.draft}
                models={models}
                modelsError={modelsError}
                apiKeyPresent={connection.apiKeyPresent}
                disabled={busy}
                onDraftChange={connection.setDraft}
                onTest={connection.test}
                onSave={connection.save}
              />
            )}
            {agent?.backend === 'aider' && (
              <>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                  <span style={{ flex: 'none', color: 'var(--vscode-descriptionForeground, #aaa)' }}>{t('模型')}</span>
                  <input data-workbench-ai-model="" value={modelDraft} list="vv-chat-oc-models" readOnly={busy} aria-disabled={busy || undefined}
                    placeholder={t('Aider 模型名或本地服务地址（留空＝使用 Aider 默认）')}
                    onChange={(e) => { if (!busy) setModelDraft(e.target.value); }}
                    onBlur={() => { if (modelDraft.trim() !== (agent.model ?? '')) void changeModel(modelDraft.trim() || null); }}
                    onKeyDown={(e) => {
                      if (imeComposing(e.nativeEvent)) return;
                      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setModelDraft(agent.model ?? ''); return; }
                      if (e.key === 'Enter' && !imeComposing(e.nativeEvent)) { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
                    }}
                    style={{ flex: 1, minWidth: 0, height: 24, boxSizing: 'border-box', padding: '2px 6px', fontSize: 11, background: 'var(--vscode-input-background, #3c3c3c)', color: 'var(--vscode-input-foreground, #ddd)', border: '1px solid var(--vscode-input-border, #555)', borderRadius: 3 }} />
                </label>
                <datalist id="vv-chat-oc-models" />
              </>
            )}
          </div>
        )}
        {attachmentError && (
          <div role="alert" style={{ color: 'var(--vscode-errorForeground, #f44)', fontSize: 11, overflowWrap: 'anywhere' }}>
            {String(attachmentError)}
          </div>
        )}
      </div>
    </div>
  );
}
