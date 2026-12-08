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
 * HITL：审批由共享 React 审批收件箱直接内嵌当前会话；两张脸按焦点认领同一份审批记录，
 * 回执仍只经 approvalClient 的既有桥路送出。
 * 刷新纪律照 statusDock：起手一次＋审批卡上下（op=approval）＋agent 一轮收尾（op=agent
 * type=done/error）——⛔ 轮询（status 每读必进账 §9.5，定时轮询＝账本灌水）。
 *
 * 停止语义（块⑥起）：停止钮把当前 sessionId 交给 agent_oc_abort，由宿主终止对应进程树；
 * 未拿到真杀回执时只记诊断，不把命令受理冒充进程已死。
 *
 * R377／#202（R376 在册的两条 P2 尾巴收掉）：
 *  · 后端下拉搬进面板头（「谁在答」行旁）——名册/可用性照实念 status.agent.rows（agentBackends.json
 *    那份真源的宿主读数），切换走 ChatPanel 同款既有通道 `getAgentHost().configure(id, {})`（RPC
 *    `agentConfig`；桌面 Rust 侧 protocol.rs:2718 → agent.rs::set_config——扩展壳 R344 起两臂摘除、
 *    browser 档 reject，本面板只挂在桌面壳）。切换真语义（agent.rs 实读）：普通连接设置按工程根与
 *    后端持久保存，`CURRENT` 另存本窗口选择与权限同意，**每轮 spawn 时现读**（本窗口按过的 > 已保存
 *    连接设置 > 工程档点名的 > 内置 mock）——所以切换是「下一轮生效」⛔ 热切：正在跑的那轮子进程
 *    照旧跑完，下一轮起才用新后端；完全访问同意只在本窗口有效，重启后必须重新确认。
 *    刷新纪律：起手一次＋审批卡上下＋agent 一轮收尾之外，**切换成功后再读一次**（ChatPanel 同款
 *    「切换后再问一次」）——⛔ 轮询（status 每读必进账 §9.5）。
 *  · 工具活动统一走共享紧凑卡：默认只显示单行摘要，所有工具都可展开/收起完整详情；
 *    file_edit 全文原样进 result，展开后保留 200KB 诚实渲染帽。源码域路径由 isVerilogPath
 *    守门，DiffReviewCard 只在事件确实带旧文时出现。
 * 依赖：@assistant-ui/react 0.15.32＋@assistant-ui/react-markdown 0.14.24——两颗 peer 名单实读都
 * 写 `react ^18 || ^19`（本仓 React 19.1）＝官方兼容档，pnpm 装**未用 --force**（peer 零冲突）。
 * 样式：ide.css 在白名单外——本面板样式内联（引用 --ide-* 令牌，双主题自动跟随；ChatPanel 同族做法）。
 */
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  ActionBarPrimitive,
  AssistantRuntimeProvider,
  AuiIf,
  ComposerPrimitive,
  MessagePrimitive,
  QueueItemPrimitive,
  ThreadPrimitive,
  useAui,
  useAuiState,
  useLocalRuntime,
  useMessageQuote,
  type Attachment,
  type ChatModelAdapter,
  type ChatModelRunOptions,
  type ChatModelRunResult,
  type ToolCallMessagePartProps,
} from '@assistant-ui/react';
import { MarkdownTextPrimitive, memoizeMarkdownComponents } from '@assistant-ui/react-markdown';
import remarkGfm from 'remark-gfm';
import { agentSessionId, getAgentHost, onAgentEvent, type AgentBackend, type AgentEvent } from '../lib/host/agentHost';
import { errorLine, approvalPointerLine, doneFailureLine } from './agentEventLines';   // F22：两脸共用翻译件
import { errorText } from './errorText';
import { bridgeStatus, bridgeChildrenOf, desktopInvoke, desktopAgentAbort, type ShellStatus } from '../lib/host/desktop';
import { isVerilogPath } from '../../shared/verilogDomain';
import { t } from '../i18n';
import { claimEsc, escBelongsTo, imeComposing, releaseEsc } from './keyboardGuards';
import { threadFaceTitle } from './aiThreadFace';
import { threadMenuNext } from './aiMenuNav';
import { stripLegacyAssistantPreamble } from './aiLegacyText';
import DiffReviewCard from './DiffReviewCard';                 // Agent 地基线·批②第一块：逐块 diff 审阅
import { useFacadeReview } from './writeReviewLedger';          // R585（A 方案）：门面写认领审阅面（宿主写前算好、成功后推）
import { CheckpointDock } from './CheckpointDock';             // Agent 地基线·批②第二块：检查点三档回滚
import { branchAppendMessage, branchEventBelongsToRequest, regenerationTarget, truncateAtUserOrdinal, userOrdinalForMessage, type BranchRequestIdentity } from './checkpointRewind';
import { AgentApprovalInbox } from './AgentApprovalInbox';
import { AgentToolCard as SharedAgentToolCard, type AgentToolResult } from './AgentToolCard';
import { aiThreadStorage, subscribeAiThreadReset, subscribeAiThreadPersistWarn, subscribeAiThreads, type AiThreadList, type AiThreadSessionBinding } from './threadStore';
import { deleteCurrentThread, forkCurrentThread } from './threadMutations';
import { approvalResponseLabel, claimApprovalSurface, getInlineApprovalSnapshot, onApprovalSettled, subscribeInlineApprovals } from '../lib/host/approvalClient';
import { requestIdeOpen } from './ideBus';
import { useTransientNote } from '../hooks/useTransientNote';   // R424 批次①：行内 transient 唯一实现
import { collectAgentContext, isContextInjectEnabled, setContextInjectEnabled } from './agentContext';   // 块⑤：工作现场随行（采集＋开关）
import { AgentComposerControls } from './AgentComposerControls';
import { AI_PANEL_FULL_SCROLL_H, fitAiPanelCompactW, fitAiPanelVertical } from './aiPanelFit';   // R594：矮窗竖向账（纯函数）・R626：窄坞横向账
import { AgentConnectionConfig } from './AgentConnectionConfig';
import { useAgentConnection } from './useAgentConnection';
import { readAgentContextAttachment, useAgentAttachments, type AgentAttachment } from './useAgentAttachments';
import { useAgentComposerDraft } from './useAgentComposerDraft';
import {
  AGENT_STOP_CHECKING, AGENT_STOP_CONFIRMING, AGENT_STOP_INACTIVE, AGENT_STOP_RECOVER, AGENT_STOP_RETRY, AGENT_STOP_UNCONFIRMED,
  createAgentStopController, useAgentStop, type AgentStopController, type AgentStopState,
} from './useAgentStop';

/** 消息块形状＝ChatModelRunResult 的 content 元素（从出口类型折出来——⛔ 再抄一份形状）。 */
type AssistantPart = NonNullable<ChatModelRunResult['content']>[number];
type ChatToolPart = Extract<AssistantPart, { type: 'tool-call' }> & {
  isAwaitingApproval?: boolean;
  approvalId?: string;
};
type ChatPart = Exclude<AssistantPart, { type: 'tool-call' }> | ChatToolPart;
type PanelRuntime = ReturnType<typeof useLocalRuntime>;

/**
 * F5（15 号档甲·id）：事件没带 toolCallId（mock/claude 臂）时的合成 id。旧形 `tc${++toolSeq}`
 * 是模块级计数器：重开窗从 0 重新发号，灌回的历史带着上窗的 tc1..tcN（现无症状——配对只查本
 * 消息内；哪天启用全局索引就是跨重启串卡）。修法＝窗种随机（UUID 真源 crypto.randomUUID；
 * 非安全上下文退时间戳+随机——crashRecovery.ts 同款兜底）：每窗的合成 id 天然不与历史撞号，
 * `tc` 前缀形状照旧（「合成」与「事件自带」肉眼可分）。
 */
function nextToolCallId(): string {
  try {
    return `tc${crypto.randomUUID()}`;
  } catch {
    return `tc${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
/** 在途工具卡（result 缺席）的配对主人（F2/F4·15 号档乙）：事件带 toolCallId（opencode 臂——
 *  callID 真源）＝按 id 配对（同 command 并发也不串卡）；缺席（mock/claude 臂）＝退回 command
 *  字符串配对（旧形状——串行臂没有错配面）。 */
function pendingToolIndex(parts: readonly ChatPart[], e: AgentEvent): number {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (p.type !== 'tool-call' || p.result !== undefined) continue;
    if (e.toolCallId) { if (p.toolCallId === e.toolCallId) return i; }
    else if ((p.args as { command?: unknown } | undefined)?.command === (e.command ?? '')) return i;
  }
  return -1;
}

function approvalToolIndex(parts: readonly ChatPart[], e: AgentEvent): number {
  const tool = e.tool ?? '';
  if (!tool) return -1;
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    if (p.type !== 'tool-call' || p.approvalId) continue;
    const command = (p.args as { command?: unknown } | undefined)?.command;
    if (p.toolName === tool || command === tool || (typeof command === 'string' && command.startsWith(`${tool} →`))) return i;
  }
  return -1;
}

/**
 * NDJSON AgentEvent → 消息块的翻译主人（七型对表 ChatPanel 的 onEvent 分支——两张脸一个真源；
 *  error/approval/done 三句的主人＝agentEventLines 共用件〔F22·15 号档甲〕，⛔ 在两脸各自内联）：
 *  text＝流式增量（并入最后一块文本）・tool_use＝先出「在途」卡（tool-call part、result 缺席）・
 *  shell＝结果补进配对命中的在途卡（toolCallId 真源；缺席＝command 配对——mock 的成对形状；
 *  都没命中＝自成完成卡）・file_edit＝带 toolCallId 时回填在途卡（F2·15 号档乙：opencode 的
 *  edit 首发是 tool_use，completed 只发 file_edit——不回填＝每次编辑轮多一张谎言收口卡），
 *  无 id＝完成卡（全文进 result，折 600 字的默认脸归卡面——R377 起）・error＝⚠ 文本进流・
 *  done＝错误轮带 ⚠ 文案（R1：exitCode!=0＋message＝失败脸；成功轮无事——终态由 host.run 的 Promise resolve 收口）。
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
        // F2/F4：事件带 toolCallId（opencode 的 callID）就当真源用；缺席（mock/claude 臂）＝合成 id。
        toolCallId: e.toolCallId || nextToolCallId(),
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
      const idx = pendingToolIndex(parts, e);
      if (idx >= 0) {
        const p = parts[idx];
        if (p.type === 'tool-call') parts[idx] = { ...p, result, isPreliminary: false };
      } else {
        parts.push({
          type: 'tool-call', toolCallId: e.toolCallId || nextToolCallId(), toolName: 'shell',
          args: { command }, argsText: JSON.stringify(command), result,
        });
      }
      break;
    }
    case 'file_edit': {
      // R377：全文原样进 result（R376 在这里截 600＝「展开全文」就成了假全文——折页收口归卡面）。
      // F2（15 号档乙）：带 toolCallId（opencode 臂）＝回填**在途 tool_use 卡**——edit 首发是
      // tool_use（tool='edit'），completed 只发 file_edit；不回填＝每次编辑轮多一张没人认领的
      // 收口卡，在途那张被收口防御折成「这一轮在结果回来前就结束了。」的谎言。两张卡收一张。
      // 无 id（mock 路径）＝自成完成卡（旧形状零回归）。
      const path = e.path ?? '';
      const result = { path, content: e.content ?? '', old: e.old ?? '' };
      const idx = e.toolCallId ? pendingToolIndex(parts, e) : -1;
      if (idx >= 0) {
        const p = parts[idx];
        if (p.type === 'tool-call') {
          parts[idx] = { ...p, toolName: 'file_edit', args: { path }, argsText: JSON.stringify(path), result, isPreliminary: false };
        }
      } else {
        parts.push({
          type: 'tool-call', toolCallId: e.toolCallId || nextToolCallId(), toolName: 'file_edit',
          args: { path }, argsText: JSON.stringify(path), result,
        });
      }
      break;
    }
    case 'error': {
      // R500（wb34§4）：尾换行＝后续正文另起一行（approval 臂同款——⛔ 错误行与正文粘连）。
      // F22（15 号档甲）：句子主人＝agentEventLines（两脸共用件——ChatPanel 行面同句同兜底）。
      parts.push({ type: 'text', text: `${errorLine(e)}\n` });
      break;
    }
    case 'approval': {
      const approvalId = e.approvalId ? 'oc-' + e.approvalId : '';
      const idx = approvalToolIndex(parts, e);
      if (idx >= 0) {
        const p = parts[idx];
        if (p.type === 'tool-call') parts[idx] = { ...p, isAwaitingApproval: true, approvalId };
      }
      // opencode 权限问询在流内留一行说明，操作卡由 AgentApprovalInbox 原位呈现。
      // 尾换行＝后续 text 增量自然另起一行。
      // F22：句子主人＝agentEventLines（两脸共用件——ChatPanel 行面同句）。
      parts.push({ type: 'text', text: approvalPointerLine(e) });
      break;
    }
    case 'done': {
      // R1（15 号档乙）：错误轮的 done 带文案（exitCode!=0＋message＝后端 result 帧原话——
      // 额度尽/断网安静收场的那族）；零文案＝⛔ 编一句冒充（文案缺席时收口防御另给「（这轮没有输出。）」）。
      // F22：判据与句子主人＝agentEventLines（两脸共用件——ChatPanel 行面同判据同句）。
      const line = doneFailureLine(e);
      if (line) parts.push({ type: 'text', text: line });
      break;
    }
    default:
      break; // 未知 type：ChatPanel 同款——静默落过（⛔ 拿不认识的形状编内容）
  }
}

/** 取最后一颗用户消息的纯文本；引用块随 composer 元数据落在这颗消息上，必须一并交给模型。 */
function lastUserText(messages: ChatModelRunOptions['messages']): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role !== 'user') continue;
    const text = m.content.filter((p) => p.type === 'text').map((p) => ('text' in p ? p.text : '')).join('\n');
    const quote = m.metadata.custom.quote;
    if (!quote || typeof quote !== 'object') return text;
    const quotedText = (quote as { text?: unknown }).text;
    if (typeof quotedText !== 'string' || !quotedText.trim()) return text;
    const quoted = `引用内容：\n${quotedText}`;
    return text ? `${quoted}\n\n${text}` : quoted;
  }
  return '';
}

function lastUserAttachments(messages: ChatModelRunOptions['messages']): AgentAttachment[] {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role !== 'user') continue;
    return message.attachments.flatMap((attachment) => {
      const ref = readAgentContextAttachment(attachment);
      return ref ? [ref] : [];
    });
  }
  return [];
}

/**
 * custom runtime 桥（模块级常量——⛔ 每渲染换身份）：run() 是 async 生成器，
 * agent 事件由 onEvent 回调喂进 parts（dirty 记账），生成器在事件间让路并 yield 全量快照。
 * ⚠ yield 挂起期间 onEvent 仍会触发（wake 已被上一次 await 消费）——dirty 记账保证那些事件
 *   在下一轮循环被补 yield（⛔ 只靠 wake＝丢最后一拍事件）。
 * maxSteps: 1＝⛔ 自动续跑：agent 的工具卡由后端自己补结果（NDJSON 里 tool_use→shell 成对），
 *   本面板的 run 一轮＝一次 host.run（续跑语义属于 LocalRuntime 的 LLM 工具循环，不是这里的形状）。
 * 生成器本体抽成导出函数 agentAdapterRun（返回型精确到 AsyncGenerator——ChatModelAdapter.run
 * 的契约返回是「Promise | AsyncGenerator」联合，测试要咬真生成器就得有精确型），⛔ as 收窄。
 * 导出＝给 tests/unit/aiPanelAbortRace.test.ts 咬真生成器（F1·15 号档甲：取消落在采集窗内
 * ＝整轮无头执行的竞态闸——行为级尺要真跑 run，⛔ 只读源断言）。
 */
export async function* agentAdapterRun(
  { messages, abortSignal }: ChatModelRunOptions,
  stop?: AgentStopController,
): AsyncGenerator<ChatModelRunResult, void> {
    const controller = stop ?? createAgentStopController();
    const prompt = lastUserText(messages);
    // F1 前置检查①（15 号档甲·F1）：进场已 aborted＝一枪不发直接收——host.run 不调＝后端零
    // 动作（spawn/检查点/审批卡一颗不冒）；aborted 轮的 yield 本就会被 runtime 丢弃
    // （dist 实读：for-await 每拍顶部查 aborted），return 即 cancelled 空壳收场（徽章由 runtime 画）。
    if (abortSignal.aborted || !controller.canSend()) return;
    const localThreadId = aiThreadStorage.scopeId;
    const binding = await aiThreadStorage.getSessionBinding(localThreadId) ?? { localThreadId, sessionMode: 'latest' as const };
    if (abortSignal.aborted || aiThreadStorage.scopeId !== localThreadId) return;
    // refs 只属于最后一颗用户消息；输入框后续增删与 Edit/Regenerate 重跑都改不到这份快照。
    const refs = lastUserAttachments(messages);
    // 块⑤：工作现场随行——开关开＝采一份（当前文件/选区＋工程树；Rust 侧补最近改动段），
    // 显式附件合并进 refs。开关关且没有附件＝context 字段缺席；附件在场＝只带 refs，⛔ 带空现场。
    let context: unknown;
    if (isContextInjectEnabled() || refs.length > 0) {
      try {
        const collected = isContextInjectEnabled()
          ? await collectAgentContext(bridgeChildrenOf)
          : { focus: null, tree: null };
        context = { ...collected, ...(refs.length > 0 ? { refs } : {}) };
      } catch {
        context = refs.length > 0 ? { focus: null, tree: null, refs } : undefined;
      }
    }
    // F1 前置检查②（15 号档甲·F1）：采集窗＝监听注册前唯一的大窗口 await（200 文件/120 目录）。
    // 旧病＝取消落窗内：abort 已派发后才挂监听（DOM 语义：永不触发）→ host.run 照发 → 首帧
    // yield 即被 runtime return() 收掉 → abort 分支整段跳过 → agent_oc_abort 永不发出＝整轮
    // 无头执行（文件真改、检查点真记、审批卡照弹），屏上却报「已停止」。本检查到监听注册
    // 之间是同步块（无穿插窗）——查过即闭合。
    if (abortSignal.aborted || aiThreadStorage.scopeId !== localThreadId) return;
    const parts: ChatPart[] = [];
    let settled = false;
    let dirty = false;
    // 56-1：done 的失败终态要独立于后端是否附带 message——exitCode 是唯一事实源。
    let finalExitCode: number | null = null;
    // 2026-11-07 块二：轮次死亡旗——settled/abort 之后**晚到的事件一律不收**（垂死进程/管道缓冲里的
    // 迟发 tool_use 落进共享 parts＝没人再折它＝新僵尸卡「运行中…」永远挂屏上，① 复跑实锤）。
    let dead = false;
    let wake: (() => void) | null = null;
    // 块⑥：共享停止状态机已在采集前登记；这里只负责唤醒泊在事件间的生成器。
    // 本地 abort 立即生效，但「已停止」徽章必须等共享状态机拿到 killed 回执。
    abortSignal.addEventListener('abort', () => { wake?.(); }, { once: true });
    const host = await getAgentHost();
    // getAgentHost 也可能异步；停止落在这一窗时不能继续无头 spawn，也尚未挂审批订阅。
    if (abortSignal.aborted) {
      dead = true;
      return;
    }
    // 真正 spawn 前同步登记，且此后到 host.run 之间没有 await：共享监听器先于 host 监听器，
    // sessionId 仍在 WeakMap 时发给停止桥。未注入 controller 的独立调用保留原桥接表达式。
    const abortRef: { p: Promise<boolean> | null } = { p: null };
    if (!controller.track(abortSignal, stop ? undefined : () => {
      abortRef.p ??= desktopAgentAbort(agentSessionId(abortSignal));
      return abortRef.p;
    })) return;
    // F9（15 号档甲·存档）：流内审批指路线（「⚠ 等待审批：…」落盘存档）的回收账——approvalId →
    // 指路线在 parts 里的落位＋标题。结算广播（会话内卡 settle.ok——应答落地那一刻）一到＝原位翻成
    // 已应答脸（旧形应答后无人回收，重开窗满屏过期指路）。结算即销账（Map.delete）——停止按拒
    // 翻转只碰真没答过的那批。
    const approvalLines = new Map<string, { index: number; title: string; approvalId: string }>();
    const existingInlineApprovals = new Set(getInlineApprovalSnapshot().map((record) => record.opts.id));
    const pairedInlineApprovals = new Set<string>();
    const pairInlineApprovals = (): void => {
      let changed = false;
      for (const record of getInlineApprovalSnapshot()) {
        const approvalId = record.opts.id;
        if (existingInlineApprovals.has(approvalId) || pairedInlineApprovals.has(approvalId) || approvalId.startsWith('oc-')
          || (record.phase !== 'pending' && record.phase !== 'replying')) continue;
        const idx = approvalToolIndex(parts, {
          sessionId: agentSessionId(abortSignal) ?? '', type: 'approval', tool: record.opts.tool,
        });
        if (idx < 0) continue;
        const p = parts[idx];
        if (p.type !== 'tool-call') continue;
        parts[idx] = { ...p, isAwaitingApproval: true, approvalId };
        pairedInlineApprovals.add(approvalId);
        changed = true;
      }
      if (changed) { dirty = true; wake?.(); }
    };
    const offApprovalSettled = onApprovalSettled((info) => {
      let changed = false;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (p.type === 'tool-call' && p.approvalId === info.approvalId) {
          parts[i] = { ...p, isAwaitingApproval: false };
          changed = true;
        }
      }
      const rec = approvalLines.get(info.approvalId);
      if (rec) {
        approvalLines.delete(info.approvalId);
        const p = parts[rec.index];
        if (p?.type === 'text') {
          parts[rec.index] = { type: 'text', text: `✓ ${t('审批已应答：{title}（{response}）。', { title: rec.title, response: approvalResponseLabel(info.response) })}\n` };
          changed = true;
        }
      }
      if (!changed) return;
      dirty = true;
      wake?.();
    });
    const offInlineApprovals = subscribeInlineApprovals(pairInlineApprovals);
    pairInlineApprovals();
    const done = host
      .run(prompt, {
        onEvent: (e: AgentEvent) => {
          if (dead) return;   // 轮次已死——迟发事件收进来就是新僵尸卡（⛔ 静默折成"还在跑"）
          if (e.type === 'session-bound') {
            if (e.sessionId === agentSessionId(abortSignal) && e.localThreadId === localThreadId && e.ocSessionId) {
              void aiThreadStorage.bindOcSession(localThreadId, binding, e.ocSessionId);
            }
            return;
          }
          applyAgentEvent(parts, e);
          if (e.type === 'done') finalExitCode = typeof e.exitCode === 'number' ? e.exitCode : 1;
          pairInlineApprovals();
          // F9：带 approvalId 的审批问询＝流内刚推的那行指路线入账（落位＝parts 尾——applyAgentEvent
          // approval 臂只推这一块）。没 id（旧臂）＝内联卡都没有、也无结算可等，不入账。
          if (e.type === 'approval' && e.approvalId) {
            const approvalId = 'oc-' + e.approvalId;
            approvalLines.set(approvalId, { index: parts.length - 1, title: e.title ?? e.tool ?? '', approvalId });
          }
          dirty = true;
          wake?.();
        },
      }, context, abortSignal, binding)
      // R497 P0-6：abortSignal 进 host.run——abort 当场摘订阅＋resolve 本 Promise（旧行为：
      // 订阅挂着等下一颗事件才醒，停止后永远不来事件＝await done 悬挂到关窗）。resolve 而非
      // reject＝「停了」不是「失败了」（cancelled 徽章由 runtime 画，⛔ ⚠ 失败行冒充）。
      .then(() => { dead = true; settled = true; wake?.(); })
      .catch((err: unknown) => {
        // 失败原句进流（ChatPanel 同款 ⚠ 前缀）——空原因落「未知原因」，长原因截 160。
        parts.push({ type: 'text', text: `⚠ ${t('AI 助手遇到错误：{msg}', { msg: errorText(err) })}` });
        dead = true;
        settled = true;
        wake?.();
      });
    // host.run 同步建档后立刻补 sessionId；用户 abort 时共享状态机不必依赖 WeakMap 存活。
    controller.updateSession(abortSignal);
    // 首帧空壳先落：发话后助手消息立刻在线程里（⛔ 等首事件才冒出来）
    yield { content: [], status: { type: 'running' } };
    while (!settled) {
      if (!dirty) await new Promise<void>((r) => { wake = r; });
      dirty = false;
      if (abortSignal.aborted) {
        // 块⑥：回执只为「没杀成不许装杀成」（2s 帽⛔ 挂住收尾）；⛔ 再 yield/push——aborted 后
        // 全被 runtime 丢弃（dist 实读 L953-962）。徽章由 AssistantMessage 按 cancelled 态画。
        const outcome = await controller.result();
        if (outcome !== 'killed') console.debug('[ai] agent_oc_abort 回执非真杀：', outcome);
        // 2026-11-07 块二（真机 vv-interrupt 实锤）：在途工具卡就地折成真话——aborted 后⛔ 再 yield
        // （runtime 丢弃），但 `parts` 的元素与已交付的 `[...parts]` 共享**对象引用**，cancelled 那拍
        // 整树重渲染（StoppedBadge 同拍）照得见；⛔ 换新元素＝已交付的仍是旧对象＝僵尸「运行中…」
        // 永远挂在屏上（而轮次其实已停——屏上撒谎那族）。句子与收口防御同一句（⛔ 第二份文案）。
        for (const p of parts) {
          if (p.type === 'tool-call' && p.result === undefined && !p.isAwaitingApproval) {
            // 内容类型是 readonly（交付后不该改）——这一支恰恰是**交付前那拍**的就地结算，破例走显式可变视图
            const w = p as { result?: unknown; isPreliminary?: boolean };
            w.result = { why: t('这一轮在结果回来前就结束了。'), incomplete: true };
            w.isPreliminary = false;
          }
        }
        dead = true;   // 轮次已死——这拍之后迟发的事件一律不收（否则就是没人折的新僵尸卡）
        // F9：真杀成（killed）＝后端把未答审批按「拒」结算（approval.rs：agent_oc_abort 时 PENDING
        // 全表 deny）——没答过的指路线就地翻真话（共享引用改写——aborted 后 ⛔ 再 yield，已交付那帧
        // 的元素对象与 parts 同源，翻写照得见）。没杀成（no-channel/timeout）＝审批还在桥侧等超时
        // 自拒——指路线的「等待审批」仍是真话，⛔ 谎称已按拒结算。
        if (outcome === 'killed') {
          for (const tool of parts) {
            if (tool.type !== 'tool-call' || !tool.isAwaitingApproval) continue;
            const w = tool as { isAwaitingApproval?: boolean; result?: unknown; isPreliminary?: boolean };
            w.isAwaitingApproval = false;
            if (w.result === undefined) {
              w.result = { why: t('这一轮在结果回来前就结束了。'), incomplete: true };
              w.isPreliminary = false;
            }
          }
          for (const rec of approvalLines.values()) {
            const p = parts[rec.index];
            if (p && p.type === 'text') {
              const w = p as { text?: string };
              w.text = `⚠ ${t('审批未应答——停止时按拒绝处理（{title}）。', { title: rec.title })}\n`;
            }
          }
        }
        offApprovalSettled();
        offInlineApprovals();
        controller.release(abortSignal);
        return;
      }
      yield { content: [...parts], status: { type: 'running' } };
    }
    await done;
    // 收口防御：没等到结果的在途工具卡就地折成真话——⛔ 留 requires-action 僵尸挂在线程里
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.type === 'tool-call' && p.result === undefined && !p.isAwaitingApproval) {
        parts[i] = { ...p, result: { why: t('这一轮在结果回来前就结束了。'), incomplete: true }, isPreliminary: false };
      }
    }
    if (parts.length === 0) parts.push({ type: 'text', text: t('（这轮没有输出。）') });
    offApprovalSettled();   // F9：轮次收口＝结算订阅退订（迟到结算不翻已存档的指路线——residual 在档）
    offInlineApprovals();
    controller.release(abortSignal);
    // 56-1：失败轮⛔ 标成 complete；exitCode 缺席按失败算（后端只发 done 不带码时不能装成功）。
    yield finalExitCode === null || finalExitCode === 0
      ? { content: [...parts], status: { type: 'complete', reason: 'stop' } }
      : { content: [...parts], status: { type: 'incomplete', reason: 'error' } };
}

/** 薄壳：assistant-ui 的 useLocalRuntime 只认 ChatModelAdapter 面。 */
function agentAdapterFor(stop: AgentStopController): ChatModelAdapter {
  return { run: (options) => agentAdapterRun(options, stop) };
}

/* ── 渲染面（样式内联引用 --ide-* 令牌——ide.css 白名单外，见头注） ─────────────────────── */

/**
 * 块⑤：现场随行开关（状态行第三颗钮）。真源＝agentContext.ts 的 localStorage 台账（adapter run
 * 那一刻现读——模块级常量没有 React state）；这里的 state 只是重渲染拍子（⛔ 当真源＝别处改了
 * 这格不知道）。
 */
function ContextToggle() {
  const [on, setOn] = useState<boolean>(() => isContextInjectEnabled());
  return (
    <button type="button"
      data-workbench-ai-context-toggle
      aria-pressed={on}
      onClick={() => { const v = !isContextInjectEnabled(); setContextInjectEnabled(v); setOn(v); }}
      title={on
        ? t('已带上工作上下文：发话时附当前文件/选区/工程树清单。点我关掉。')
        : t('不带工作上下文：发话只送你的话。点我打开。')}
      style={{
        flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 3, padding: '3px 6px', minHeight: 24,
        fontSize: 11, fontFamily: 'inherit', cursor: 'pointer',
        // R667bw：原先只靠 opacity 0.55 区分开关，真窗里两颗几乎一个样——用户看不出上下文开没开。
        // 开＝强调色边框/文字＋勾，关＝灰边＋斜杠；title 仍说清带不带什么。
        color: on ? 'var(--ide-link)' : 'var(--ide-chrome-fg)',
        background: on ? 'color-mix(in srgb, var(--ide-link) 12%, transparent)' : 'transparent',
        border: `1px solid ${on ? 'var(--ide-link)' : 'var(--ide-border-strong)'}`,
        borderRadius: 4,
      }}
    >
      <span className={`codicon ${on ? 'codicon-check' : 'codicon-circle-slash'}`} style={{ fontSize: 12 }} aria-hidden="true" />
      {t('上下文')}
    </button>
  );
}

interface AgentRoster {
  models: { id: string; label: string; connected: boolean; isDefault: boolean }[];
  defaultModel: string;
  modelsError: string;
  sidecarUp: boolean;
}

/** 状态行与 composer 共用同一份宿主读数；名册仍只由 sidecar 推送/补握，⛔ 本地编模型。 */
function useAgentPanelState() {
  const [status, setStatus] = useState<ShellStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [roster, setRoster] = useState<AgentRoster>({ models: [], defaultModel: '', modelsError: '', sidecarUp: false });
  const [modelErr, setModelErr] = useState('');
  const { note, flashNote, holdNote } = useTransientNote();
  const refresh = useCallback(async (): Promise<void> => {
    try { setStatus(await bridgeStatus()); setFailed(false); } catch { setFailed(true); }
  }, []);
  // 起手一次＋名册补握（非桌面壳没有这条 invoke——catch 掉留空名册照实说）。
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    let live = true;
    void desktopInvoke<AgentRoster>('agent_oc_models')
      .then((r) => { if (live && r) setRoster(r); })
      .catch(() => { /* 非桌面壳＝这条 invoke 不在场，名册空着照实说 */ });
    return () => { live = false; };
  }, []);
  // 审批卡上下＋agent 一轮收尾＋名册推送/模型错误——事件驱动，⛔ 轮询。
  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      const d = ev.data as { vvh?: string; op?: string; event?: { type?: string; context?: string; message?: string }; models?: { id: string; label: string; connected: boolean; isDefault: boolean }[]; defaultModel?: string; modelsError?: string } | undefined;
      if (!d || d.vvh !== 'push') return;
      if (d.op === 'approval') void refresh();
      if (d.op === 'agent' && (d.event?.type === 'done' || d.event?.type === 'error')) void refresh();
      if (d.op === 'agentModels') setRoster({ models: d.models ?? [], defaultModel: d.defaultModel ?? '', modelsError: d.modelsError ?? '', sidecarUp: true });
      if (d.op === 'agent' && d.event?.type === 'error' && d.event.context === 'model') setModelErr(d.event.message ? errorText(d.event.message, 240) : '');
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [refresh]);
  return { status, failed, roster, setRoster, modelErr, setModelErr, refresh, note, flashNote, holdNote };
}

const statusRowStyle: React.CSSProperties = {
  // R594：状态行是固定链里最肥的一块（真窗 1440×300 量到 86px・读数型内容）——矮窗吃一颗
  // `--ai-status-cap`（正本 aiPanelFit.ts・高窗＝none＝改前一字不动），超出部分行内自滚，
  // ⛔ 让它把 composer 顶出坞底（那颗就是本批真红：FORM 底 340 ＞ 坞底 278）。
  flex: 'none', padding: '6px 12px', fontSize: 11, lineHeight: 1.5,
  maxHeight: 'var(--ai-status-cap, none)', overflowY: 'auto',
  color: 'var(--ide-chrome-muted)', borderBottom: '1px solid var(--ide-border)',
};

/**
 * 状态行（statusDock 的读数风格搬进面板）：谁在答（宿主 agent 读数的 label——名字是数据⛔ 再
 * t() 一遍，ChatPanel 同款）＋后端下拉（R377 从 ChatPanel 搬进来——名册/可用性照实念，
 * 跑不动的选项⛔ 藏起来而是摆出来说清为什么）＋在途审批 N 指路浮卡。读不出/没报都照真说——
 * ⛔ 编「已就绪」。
 */
function AgentStatusRow({ state, configOpen, onConfigOpenChange, busy, short }: {
  state: ReturnType<typeof useAgentPanelState>;
  configOpen: boolean;
  onConfigOpenChange(open: boolean): void;
  busy: boolean;
  /** R667wy：矮坞（<420）时与第二行「当前只是演示…」重复的那张大警示卡让位。 */
  short: boolean;
}) {
  const { status, failed, roster, modelErr, setModelErr, refresh, note, flashNote, holdNote } = state;
  const agent = status?.agent ?? null;
  const statusNote = failed
    ? t('暂时读不到 AI 服务状态，请稍后重试。')
    : status && !status.agent
      ? t('模型信息暂时读不到。')
      : null;
  const currentBackend = agent?.rows.find((r) => r.id === agent.backend);
  // R667am：旧 Rust 名册仍可能把「（Agent 主运行时）」塞进 label——上屏只认后端名，
  // 主运行时事实留在 option 的 title/why 里；新名册本身已收成 opencode。
  const backendLabel = (id: string, label: string) => id === 'opencode' ? 'opencode' : id === 'mock' ? t('罐头演示（mock）') : label;
  const currentBackendName = currentBackend ? backendLabel(currentBackend.id, currentBackend.label) : '';
  const pending = status?.pendingApprovals ?? 0;
  const connection = useAgentConnection({ agent, refresh });
  // R377：换后端＝ChatPanel 同款既有通道 `configure(id, {})`（RPC agentConfig——真语义见头注：
  // 桌面 Rust 侧每轮 spawn 现读，切换对下一轮生效）。成功后**再读一次 status**（ChatPanel 的
  // 「切换后再问一次」同款——「谁在答」由真值刷新，⛔ 本地先改 state 假装切成了）。
  const switchBackend = async (id: string): Promise<void> => {
    const name = backendLabel(id, agent?.rows.find((r) => r.id === id)?.label ?? id);
    try {      // 换后端＝按 backend 回退：交 `{}`＝缺席继承那颗后端自己的旧配置——切走再切回，模型/密钥/
    // 端点照旧回来；没配过的新后端＝全默认。权限同意只继承当前窗口，不跨重启恢复。
      await (await getAgentHost()).configure(id as AgentBackend, {});
      await refresh();
      flashNote(t('已切到 {name}（设置已保存）', { name }));
    } catch (err) {
      holdNote(`⚠ ${t('切换 AI 服务失败：{msg}', { msg: errorText(err) })}`);
    }
  };
  // Agent 地基线：模型框（⛔ 靠环境变量）——写进 configure 的 config.model（Rust CURRENT 每轮
  // spawn 现读＝下一轮生效）；当前值念 status.agent.model（真值，⛔ 本地 state 冒充）。
  const [modelDraft, setModelDraft] = useState('');
  useEffect(() => { setModelDraft(agent?.model ?? ''); }, [agent?.model]);
  const applyModel = async (): Promise<void> => {
    if (!agent) return;
    const v = modelDraft.trim();
    try {
      // merge 语义（2026-11-23 用户报障②）：清空要**显式 null**——交 `{}` 现在＝"没点这颗字段"＝继承旧值。
      await (await getAgentHost()).configure(agent.backend as AgentBackend, v ? { model: v } : { model: null });
      await refresh();
      flashNote(v ? t('模型记为 {m}（下一轮生效）', { m: v }) : t('模型已恢复默认（下一轮生效）'));
    } catch (err) {
      holdNote(`⚠ ${t('切换模型失败：{msg}', { msg: errorText(err) })}`);
    }
  };
  // 块④：模型族错误的出路钮——清回空配置＝sidecar 解析序落回内嵌默认（DEFAULT_MODEL，ready 的
  // defaultModel 随行的就是那颗的显示面）；⛔ 在这里再硬编码一份默认字符串（漂移同族病）。
  const revertModel = async (): Promise<void> => {
    if (!agent) return;
    try {
      // merge 语义随迁（2026-11-23 报障②）：出路钮的"清"＝显式 null——交 `{}` 现在＝全继承＝什么也没清。
      await (await getAgentHost()).configure(agent.backend as AgentBackend, { model: null });
      await refresh();
      setModelErr('');
      flashNote(t('已恢复内置默认模型（下一轮生效）'));
    } catch (err) {
      holdNote(`⚠ ${t('切换模型失败：{msg}', { msg: errorText(err) })}`);
    }
  };
  return (
    <div style={statusRowStyle} data-workbench-ai-status>
      {/* 读状态失败是独立回执，⛔ 跟「后端/上下文/API」抢同一行——否则窄坞里下拉会被挤成
          二十几像素。回执行在上，控制行独占下一行。 */}
      {statusNote && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, marginBottom: 4 }}>
          {/* R896：320/360 坞宽 170 时这颗只剩 146/149px，195px 的失败文案被省略号截尾；
              省略号没有悬停全称＝鼠标用户读不到「请稍后重试」的后半句。title 补全称。 */}
          <span role="status" title={statusNote} style={{ flex: '1 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {statusNote}
          </span>
          {/* R667cg：状态读失败时文案让用户「稍后重试」，但面板没有重试入口——只能切栏/重载。
              这里补一颗真刷新钮，与状态行同一颗 refresh 主人。 */}
          <button
            type="button"
            data-workbench-ai-status-retry
            onClick={() => void refresh()}
            style={{ flex: 'none', minHeight: 24, padding: '0 7px', fontSize: 11, background: 'transparent', color: 'var(--ide-chrome-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit' }}
          >
            {t('重试')}
          </button>
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'nowrap' }}>
        {/* 后端名只由下拉念一次（R667am：旧形文本与下拉各念一遍同一身份）。 */}
        <span style={{ flex: 'none', fontSize: 11, color: 'var(--ide-chrome-muted)' }}>{t('AI 服务')}</span>
        <select
          data-workbench-ai-backend
          aria-label={t('切换 AI 服务')}
          value={agent?.backend ?? ''}
          aria-disabled={!agent || busy || undefined}
          onChange={(e) => { if (agent && !busy) void switchBackend(e.target.value); }}
          title={`${currentBackendName ? `${currentBackendName} — ` : ''}${busy
            ? t('AI 服务：正在跑一轮，结束后再切换（当前轮照旧跑完）。')
            : !agent
              ? t('AI 服务：还在读取可用后端…')
              : t('切换 AI 服务（下一轮生效）。')}`}
          style={{ flex: '0 1 160px', minWidth: 0, maxWidth: '55%', fontSize: 11, padding: '1px 4px', height: 24, boxSizing: 'border-box', background: 'var(--ide-input)', color: 'var(--ide-editor-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 4, opacity: !agent || busy ? 0.55 : 1 }}
        >
          {!agent && <option value="">{t('在读…')}</option>}
          {(agent?.rows ?? []).map((r) => (
            <option key={r.id} value={r.id} title={r.available ? r.why : `${r.why}｜${t('本机没找到 {bin}（或设 {env}）', { bin: r.bin, env: r.envKey })}`}>
              {backendLabel(r.id, r.label)}{r.available ? '' : ` · ${t('本机没找到')}`}
            </option>
          ))}
        </select>
        {/* 块⑤：现场随行开关（默认开；localStorage 台账在 agentContext.ts——⛔ 这颗 state 当真源，
            它只是渲染拍子）。开＝发话采工作现场随行；关＝prompt 只带用户的话（context 字段缺席）。 */}
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: 'none' }}>
          <ContextToggle />
          <button
            type="button"
            data-workbench-ai-config-toggle
            aria-expanded={configOpen && !!agent}
            aria-controls={configOpen && agent ? (agent.backend === 'aider' ? 'vv-ai-config-aider' : 'vv-ai-config-native') : undefined}
            aria-disabled={busy || !agent || undefined}
            onClick={() => { if (!busy && agent) onConfigOpenChange(!configOpen); }}
            style={{ flex: 'none', padding: '3px 9px', minHeight: 24, fontSize: 11.5, background: configOpen && agent ? 'var(--ide-list-inactive-sel)' : 'transparent', color: 'var(--ide-chrome-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: busy || !agent ? 'default' : 'pointer', opacity: busy || !agent ? 0.55 : 1, fontFamily: 'inherit' }}
          >
            <span className="codicon codicon-settings" style={{ fontSize: 12, marginRight: 4 }} aria-hidden="true" />
            {t('API 配置')}
          </button>
        </span>
      </div>
      <div style={{ marginTop: 2, minWidth: 0, color: 'var(--ide-chrome-muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {agent?.backend === 'mock' ? t('当前只是演示，不会连接真实 AI。') : agent?.apiKeyPresent ? t('密钥已设') : t('模型与连接设置')}
      </div>
      {agent?.backend === 'mock' && !short && (
        <div data-workbench-ai-demo-warning style={{ marginTop: 4, padding: '5px 7px', color: 'color-mix(in srgb, var(--ide-chrome-fg) 84%, transparent)', background: 'var(--ide-list-inactive-sel)', borderRadius: 4 }}>
          {t('演示模式只返回预设内容，不能回答你的工程问题。选择真实的 AI 服务；可复用命令行工具已有的登录状态，或按需配置 API。')}
        </div>
      )}
      {currentBackend && !currentBackend.available && agent?.backend !== 'mock' && (
        <div data-workbench-ai-backend-unavailable role="alert" style={{ marginTop: 3, color: 'var(--ide-error)', overflowWrap: 'anywhere' }}>
          {t('本机还没找到 {bin}。可先保存配置，或设置 {env} 后重试。', { bin: currentBackend.bin, env: currentBackend.envKey })}
        </div>
      )}
      {configOpen && agent && agent.backend !== 'aider' && (
        <div id="vv-ai-config-native" style={{ marginTop: 4 }}>
          <AgentConnectionConfig
            providers={connection.providers}
            draft={connection.draft}
            models={roster.models}
            modelsError={roster.modelsError}
            apiKeyPresent={connection.apiKeyPresent}
            onDraftChange={connection.setDraft}
            onTest={connection.test}
            onSave={connection.save}
          />
        </div>
      )}
      {configOpen && agent?.backend === 'aider' && (
        <div id="vv-ai-config-aider" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 3 }}>
        <span style={{ flex: 'none', color: 'var(--ide-chrome-muted)' }}>{t('模型')}</span>
        <input
          data-workbench-ai-model
          aria-label={t('Aider 模型名或本地服务地址')}
          value={modelDraft}
          readOnly={!agent}
          aria-disabled={!agent || undefined}
          placeholder={t('Aider 模型名或本地服务地址（留空＝使用 Aider 默认）')}
          title={t('填写 Aider 的模型名或本地服务地址；留空则使用 Aider 自带的默认模型。')}
          onChange={(e) => { if (!agent) return; setModelDraft(e.target.value); setModelErr(''); }}
          onBlur={() => {
            // F7（15 号档甲·噪声）：blur 无变化也发 configure＋status＝纯噪声（Enter 路 R497 已收敛，
            // blur 路没收）。判据＝草稿对 status 真值（agent.model）——失败重试不伤：configure 失败
            // 后 agent.model 没动，草稿仍异于它，再 blur 照发重试。
            if (modelDraft.trim() !== (agent?.model ?? '')) void applyModel();
          }}
          onKeyDown={(e) => {
            // R667wu：组合态 Esc 是收候选窗，⛔ 撤销草稿/阻断事件。
            if (imeComposing(e.nativeEvent)) return;
            // R667vq：Esc＝撤销这次输入（回去 status 真值），不 blur——blur 会把草稿提交。
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setModelDraft(agent?.model ?? ''); setModelErr(''); return; }
            // R667na：模型名可能含中文；组合态 Enter 是确认候选，⛔ 当失焦提交。
            if (e.key === 'Enter' && !imeComposing(e.nativeEvent)) { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
          }}
          style={{ flex: '1 1 auto', minWidth: 0, height: 24, boxSizing: 'border-box', fontSize: 11, padding: '1px 6px', background: 'var(--ide-input)', color: 'var(--ide-editor-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 4 }}
        />
      </div>
      )}
      {/* 模型族错误的出路钮：错误原句在流里，这里给「怎么爬出来」的一键。 */}
      {modelErr && agent?.backend === 'opencode' && (
        <div data-workbench-ai-model-error style={{ marginTop: 2, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span role="alert" style={{ flex: '1 1 auto', minWidth: 0, color: 'var(--ide-error)', overflowWrap: 'anywhere' }}>
            {t('模型不可达：{msg}', { msg: modelErr })}
          </span>
          <button type="button"
            data-workbench-ai-model-revert
            onClick={() => void revertModel()}
            title={t('清空模型设置＝使用内置默认模型')}
            style={{ flex: 'none', minHeight: 24, padding: '0 8px', fontSize: 11, background: 'transparent', color: 'var(--ide-chrome-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit' }}
          >
            {roster.defaultModel ? t('恢复默认（{m}）', { m: roster.defaultModel }) : t('恢复内置默认模型')}
          </button>
        </div>
      )}
      {pending > 0 && (
        <div data-workbench-ai-approvals role="status" style={{ marginTop: 2, color: 'var(--vv-fg-ai-approval)' }}>
          <span className="codicon codicon-shield" style={{ fontSize: 12, marginRight: 4 }} aria-hidden="true" />
          {t('{n} 项待你审批——请在当前会话内处理。', { n: pending })}
        </div>
      )}
      {note && <div role={note.startsWith('⚠') ? 'alert' : 'status'} style={{ marginTop: 2, overflowWrap: 'anywhere', color: note.startsWith('⚠') ? 'var(--ide-error)' : 'var(--ide-chrome-muted)' }}>{note}</div>}
    </div>
  );
}

/** F23（15 号档甲·性能）：markdown components 提模块级**恒定身份**——旧形是 MarkdownText()
 *  JSX 里的内联字面量：每拍 render 造新对象＋新箭头函数，MarkdownRenderer（memo(ReactMarkdown)）
 *  的浅比逐键比函数身份⇒每拍必失败＝整棵 markdown 子树重挂，流式期间每 token 一拍全量重渲染。
 *  修＝memoizeMarkdownComponents（包内现成件，此前没接上）：模块级造一次，且每颗组件按块
 *  memo（按 hast 节点深比）——流式追加只重渲染变块，稳定身份逐块复用。内层组件不接 `node`
 *  （包的 WithoutNode 包装层已剥——react-markdown 递下来的 hast 节点在 memo 比较面用掉）。 */
const markdownComponents = memoizeMarkdownComponents({
  h1: (p) => <h3 {...p} style={{ fontSize: 13.5, margin: '8px 0 4px' }} />,
  h2: (p) => <h4 {...p} style={{ fontSize: 13, margin: '8px 0 4px' }} />,
  h3: (p) => <h4 {...p} style={{ fontSize: 12.5, margin: '6px 0 3px' }} />,
  a: (p) => <a {...p} target="_blank" rel="noreferrer" style={{ color: 'var(--ide-link)' }} />,
  pre: (p) => (
    <pre {...p} style={{ background: 'var(--ide-input)', padding: 8, borderRadius: 6, overflowX: 'auto', fontSize: 12, margin: '4px 0' }} />
  ),
  table: (p) => (
    <div style={{ overflowX: 'auto', maxWidth: '100%', margin: '4px 0' }}>
      <table {...p} style={{ borderCollapse: 'collapse', minWidth: '100%' }} />
    </div>
  ),
  th: (p) => <th {...p} style={{ border: '1px solid var(--ide-border-strong)', padding: '2px 6px' }} />,
  td: (p) => <td {...p} style={{ border: '1px solid var(--ide-border-strong)', padding: '2px 6px' }} />,
});
/** 容器参同 F23：恒定身份（旧形每拍新对象＝同样的浅比失败面）。 */
const markdownContainerProps: { style: React.CSSProperties } = { style: { fontSize: 12.5, lineHeight: 1.55, overflowWrap: 'anywhere', margin: 0 } };
/** GFM 表格/删除线/任务列表等扩展语法：react-markdown 默认只吃 CommonMark，
 *  不挂 remark-gfm 时 `| a | b |` 会落成普通段落，表格永远不生成 `<table>`。
 *  数组同样保持模块级恒定身份，避免流式每拍重建插件列表。 */
const markdownRemarkPlugins = [remarkGfm];

/** 流式 markdown（@assistant-ui/react-markdown 的现成件——⛔ 手搓渲染器）。窄栏排版：标题降两档、
 *  代码块/表格在 300px 里横向滚；smooth 关掉＝到什么渲染什么（动画美化不冒充事件流）；
 *  components/containerProps 用模块级恒定身份（F23——渲染拍间的浅比要过得了）。 */
function MarkdownText() {
  return (
    <MarkdownTextPrimitive
      smooth={false}
      preprocess={stripLegacyAssistantPreamble}
      remarkPlugins={markdownRemarkPlugins}
      containerProps={markdownContainerProps}
      components={markdownComponents}
    />
  );
}

/** assistant-ui 工具 part 到共享紧凑卡的适配层；diff 与源码打开仍只属于工作台面。 */
function AgentToolCard(props: ToolCallMessagePartProps) {
  const arg = props.args as { path?: unknown } | undefined;
  const res = (props.result ?? null) as AgentToolResult | null;
  const path = typeof arg?.path === 'string' ? arg.path : res?.path ?? '';
  const hasDiff = props.toolName === 'file_edit'
    && typeof res?.old === 'string' && res.old.length > 0
    && typeof res.content === 'string' && res.old.length + res.content.length <= 200000;
  // R585（A 方案）：门面写（MCP 那三颗 fs.writeTextFile／fs.appendTextFile／host.restoreSnapshot）
  // 的逐块审阅面——认领宿主**写前**算好、成功后经 `op:'writeReview'` 递来的那一份（主人＝
  // writeReviewLedger）。判据⛔ 是工具名：opencode 把这颗叫 `verilog-visualizer_tools_call`，
  // 门面颗名只在 stdout 的落点串里——配对真源＝那颗落点串与回包同形（卡面 stdout 念的就是回包）。
  // 认领长在**这张已存在**的卡上（`diffReview` 槽），⛔ 为它另起一张卡（file_edit 那条纪律同款）。
  const facade = useFacadeReview(res, String((props as { toolCallId?: unknown }).toolCallId ?? ''));
  const reviewPath = path || facade?.rel || '';
  const isAwaitingApproval = (props as ToolCallMessagePartProps & { isAwaitingApproval?: boolean }).isAwaitingApproval === true;
  return (
    <SharedAgentToolCard
      {...props}
      isAwaitingApproval={isAwaitingApproval}
      diffReview={hasDiff
        ? <DiffReviewCard path={path} oldText={res?.old ?? ''} content={res?.content ?? ''} />
        : facade
          ? <DiffReviewCard path={facade.rel} oldText={facade.old} content={facade.new} />
          : undefined}
      onOpenSource={isVerilogPath(reviewPath) ? (target) => requestIdeOpen({ kind: 'src', path: target }) : undefined}
      openSourcePath={reviewPath || undefined}
    />
  );
}

/** R603／#43（真窗 r603-flow3 案·240 档）：这颗原来⛔ 带 overflowWrap——用户打一行 270 字
 *  连续长 token（`inline code` 落 white-space:pre・行不可折），整条越气泡右缘被 Viewport
 *  裁没＝肉眼不可达（抄得到但看不见）。overflow-wrap 是继承属性：落这颗＝内部 code/span
 *  全吃到，长串在气泡内任意点折行。助手侧不吃这刀（markdownContainerProps 自有
 *  overflowWrap:anywhere・代码块走 pre overflowX:auto 横滚＝R599 豁免家法形⛔ 动）。 */
const userRowStyle: React.CSSProperties = {
  margin: '10px 0 2px', alignSelf: 'flex-end', maxWidth: '88%',
  background: 'var(--ide-list-inactive-sel)', borderRadius: '4px 10px 10px 10px', padding: '5px 11px', fontSize: 12.5,
  overflowWrap: 'anywhere',
};
const assistantRowStyle: React.CSSProperties = { margin: '2px 0 10px', alignSelf: 'flex-start', maxWidth: '100%' };
const runningHintStyle: React.CSSProperties = { color: 'var(--ide-chrome-muted)', fontSize: 12.5 };
const messageActionStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: 'none',
  width: 24, height: 24, padding: 0, border: '1px solid var(--ide-border)', borderRadius: 4,
  background: 'transparent', color: 'var(--ide-chrome-fg)', cursor: 'pointer', fontFamily: 'inherit',
};

type MessageQuote = { text: string; messageId: string };
// 消息操作在 Composer scope 外，引用写入必须走线程 runtime。
const MessageQuoteContext = createContext<((quote: MessageQuote) => void) | null>(null);

/** 消息时间：今天只报时分，跨天补月日；坏时间＝不画（⛔ 编一个假时刻）。 */
function messageTimeParts(value: Date | string | number | undefined | null): { label: string; full: string; iso: string } | null {
  if (value === undefined || value === null || value === '') return null;
  const at = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(at.getTime())) return null;
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  const hm = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const sameDay = at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth() && at.getDate() === now.getDate();
  const sameYear = at.getFullYear() === now.getFullYear();
  return {
    label: sameDay ? hm : sameYear ? `${at.getMonth() + 1}月${at.getDate()}日 ${hm}` : `${at.getFullYear()}年${at.getMonth() + 1}月${at.getDate()}日 ${hm}`,
    full: at.toLocaleString(),
    iso: at.toISOString(),
  };
}

/** 消息时间读取面：assistant-ui 的 message.createdAt 是 Date，历史存档经 JSON 后可能是字符串。 */
function MessageTime({ value, align }: { value: Date | string | number | undefined | null; align: 'start' | 'end' }) {
  const parts = messageTimeParts(value);
  if (!parts) return null;
  return (
    <time
      data-workbench-ai-message-time=""
      dateTime={parts.iso}
      title={parts.full}
      style={{
        flex: 'none', alignSelf: 'center', marginLeft: align === 'end' ? 2 : 4, marginRight: align === 'start' ? 2 : 0,
        fontSize: 10.5, lineHeight: '24px', color: 'var(--ide-chrome-muted)', whiteSpace: 'nowrap',
      }}
    >
      {parts.label}
    </time>
  );
}

interface MessageBranchValue {
  runtime: PanelRuntime;
  available: boolean;
  busy: boolean;
  blockedReason?: string;
  edit(messageId: string, text: string): boolean;
  regenerate(messageId: string): boolean;
}
const MessageBranchContext = createContext<MessageBranchValue | null>(null);

/**
 * R667tm：AI 对话流此前是个裸 div（ThreadPrimitive.Viewport 自带 DOM 无 role/aria-live）——
 * 读屏用户发完问题后收不到「回答开始了/答案到了」的任何提示，只能自己 Tab 回消息区翻。
 * 补 role=log＋polite 活区：流式期间 aria-busy 压住逐 token 播报，一轮结束才把整段结果读一遍。
 */
function AiThreadViewport({ children }: { children: ReactNode }) {
  const running = useAuiState((s) => s.thread.isRunning);
  // R667wy（c644）：矮坞里视口被压到 4–19px＝对话记录不可读；保 64px 地板，
  // 不够的竖向账交给坞根 `overflowY:auto`（vfit.rootScroll 全档矮窗已开）。
  return (
    <ThreadPrimitive.Viewport autoScroll role="log" aria-live="polite" aria-relevant="additions text"
      aria-busy={running || undefined} aria-label={t('对话记录')}
      style={{ flex: '1 1 auto', minHeight: 64, overflowY: 'auto', padding: '0 12px 4px', display: 'flex', flexDirection: 'column' }}>
      {children}
    </ThreadPrimitive.Viewport>
  );
}

type BranchBinding = AiThreadSessionBinding & { ocSessionId: string };
interface PendingBranch extends BranchRequestIdentity {
  settled: boolean;
  warningTimer: ReturnType<typeof setTimeout>;
  timeoutTimer: ReturnType<typeof setTimeout>;
  binding: BranchBinding;
  root: string;
  messageId: string;
  text: string;
}

function branchRequestId(): string {
  try { return `branch-${crypto.randomUUID()}`; }
  catch { return `branch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`; }
}

/** 编辑/重新生成：后端先按用户边界 fork，落定后才截本地历史并绑定新会话重跑。 */
function useMessageBranch(
  runtime: PanelRuntime,
  available: boolean,
  flashNote: (note: string) => void,
  holdNote: (note: string) => void,
  blockedReason?: string,
): MessageBranchValue & { busy: boolean } {
  const pendingRef = useRef<PendingBranch | null>(null);
  const branchTimersRef = useRef<{ warning: ReturnType<typeof setTimeout>; timeout: ReturnType<typeof setTimeout> } | null>(null);
  const [busy, setBusy] = useState(false);

  const finishBranch = useCallback(async (request: PendingBranch, newOcSessionId: string) => {
    try {
      if (aiThreadStorage.scopeId !== request.localThreadId || runtime.thread.getState().isRunning) {
        throw new Error(t('会话已变化或已有任务在运行，当前历史没有改动。'));
      }
      const repo = runtime.thread.export();
      const out = truncateAtUserOrdinal(repo, request.userOrdinal);
      const source = repo.messages.find((it) => it.message.id === request.messageId)?.message;
      if (!out.cut || !source || source.role !== 'user') {
        throw new Error(t('当前会话已找不到目标用户消息，历史没有改动。'));
      }
      const appendMessage = branchAppendMessage(source, request.text, out.repo.headId ?? null);
      // 截枝后的仓与新绑定同笔落盘；避免中途崩溃留下「短历史＋旧模型会话」。
      const bound = await aiThreadStorage.bindOcSession(request.localThreadId, request.binding, newOcSessionId, out.repo);
      if (!bound || aiThreadStorage.scopeId !== request.localThreadId) {
        throw new Error(t('模型对应的会话已变化，当前历史没有改动。'));
      }
      runtime.thread.import(out.repo);
      await aiThreadStorage.saveNow(out.repo);
      runtime.thread.append(appendMessage);
      pendingRef.current = null;
      clearTimeout(request.warningTimer);
      clearTimeout(request.timeoutTimer);
      setBusy(false);
      flashNote(t('已从第 {n} 条消息前新建分支，正在重新生成。', { n: request.userOrdinal }));
    } catch (e) {
      if (pendingRef.current === request) pendingRef.current = null;
      clearTimeout(request.warningTimer);
      clearTimeout(request.timeoutTimer);
      setBusy(false);
      holdNote(`⚠ ${t('编辑/重新生成失败：{msg}', { msg: errorText(e, 200) })}`);
    }
  }, [runtime, flashNote, holdNote]);

  useEffect(() => onAgentEvent((e) => {
    const request = pendingRef.current;
    if (!request) return;
    if (branchEventBelongsToRequest(e, request, 'branched') && e.newOcSessionId) {
      request.settled = true;
      pendingRef.current = null;
      void finishBranch(request, e.newOcSessionId);
    } else if (branchEventBelongsToRequest(e, request, 'error')) {
      request.settled = true;
      pendingRef.current = null;
      clearTimeout(request.warningTimer);
      clearTimeout(request.timeoutTimer);
      setBusy(false);
      holdNote(`⚠ ${t('编辑/重新生成失败：{msg}', { msg: errorText(e, 200) })}`);
    }
  }), [finishBranch, holdNote]);

  useEffect(() => () => {
    if (branchTimersRef.current) {
      clearTimeout(branchTimersRef.current.warning);
      clearTimeout(branchTimersRef.current.timeout);
    }
    if (pendingRef.current) {
      pendingRef.current.settled = true;
      clearTimeout(pendingRef.current.warningTimer);
      clearTimeout(pendingRef.current.timeoutTimer);
    }
    pendingRef.current = null;
  }, []);

  const start = useCallback((messageId: string, replacement?: string): boolean => {
    if (!available || pendingRef.current || busy) return false;
    if (blockedReason) {
      holdNote(`⚠ ${blockedReason}`);
      return false;
    }
    const repo = runtime.thread.export();
    const editOrdinal = replacement === undefined ? null : userOrdinalForMessage(repo, messageId);
    const target = replacement === undefined
      ? regenerationTarget(repo, messageId)
      : editOrdinal === null ? null : { messageId, ordinal: editOrdinal };
    if (!target) {
      holdNote(`⚠ ${replacement === undefined ? t('当前没有可重新生成的用户消息。') : t('当前会话已找不到要编辑的用户消息。')}`);
      return false;
    }
    const source = repo.messages.find((it) => it.message.id === target.messageId)?.message;
    const text = replacement ?? source?.content.map((part) => part.type === 'text' ? part.text : '').join('\n') ?? '';
    if (!text.trim()) {
      holdNote(`⚠ ${t('消息内容不能为空。')}`);
      return false;
    }
    if (replacement !== undefined && text === source?.content.map((part) => part.type === 'text' ? part.text : '').join('\n')) return false;
    setBusy(true);
    let request: PendingBranch | null = null;
    let timedOut = false;
    const warningTimer = setTimeout(() => {
      if (request && pendingRef.current === request) holdNote(`⚠ ${t('会话分支 15 秒还没完成——仍在等待，当前历史不会提前改动。')}`);
    }, 15000);
    const timeoutTimer = setTimeout(() => {
      if (request?.settled) return;
      timedOut = true;
      if (request) {
        request.settled = true;
        clearTimeout(request.warningTimer);
        if (pendingRef.current === request) pendingRef.current = null;
      }
      clearTimeout(warningTimer);
      setBusy(false);
      holdNote(`⚠ ${t('会话分支 30 秒还没完成——已停止等待，可重试；当前历史没有改动。')}`);
    }, 30000);
    branchTimersRef.current = { warning: warningTimer, timeout: timeoutTimer };
    void (async () => {
      try {
        const localThreadId = aiThreadStorage.scopeId;
        const binding = await aiThreadStorage.getSessionBinding(localThreadId);
        if (timedOut) return;
        if (!binding?.ocSessionId || binding.localThreadId !== localThreadId) {
          throw new Error(t('当前会话还没有可编辑的 AI 历史。'));
        }
        const st = await bridgeStatus();
        if (timedOut) return;
        if (aiThreadStorage.scopeId !== localThreadId || runtime.thread.getState().isRunning) {
          throw new Error(t('会话已变化或已有任务在运行，当前历史没有改动。'));
        }
        request = {
          sessionId: branchRequestId(), localThreadId, ocSessionId: binding.ocSessionId,
          userOrdinal: target.ordinal, warningTimer, timeoutTimer, settled: false,
          binding: { ...binding, ocSessionId: binding.ocSessionId },
          root: st?.projectRoot ?? '', messageId: target.messageId, text,
        };
        pendingRef.current = request;
        await desktopInvoke<string>('agent_oc_branch', {
          root: request.root,
          sessionId: request.sessionId,
          localThreadId,
          ocSessionId: request.ocSessionId,
          userOrdinal: request.userOrdinal,
        });
      } catch (e) {
        if (timedOut || request?.settled) return;
        clearTimeout(warningTimer);
        clearTimeout(timeoutTimer);
        if (request) request.settled = true;
        if (pendingRef.current === request) pendingRef.current = null;
        setBusy(false);
        holdNote(`⚠ ${t('编辑/重新生成失败：{msg}', { msg: errorText(e, 200) })}`);
      }
    })();
    return true;
  }, [available, blockedReason, busy, runtime, holdNote]);

  return {
    runtime, available, busy, blockedReason,
    edit: (messageId, text) => start(messageId, text),
    regenerate: (messageId) => start(messageId),
  };
}

function MessageActions() {
  const setQuote = useContext(MessageQuoteContext);
  const branch = useContext(MessageBranchContext);
  const messageId = useAuiState((s) => s.message.id);
  const role = useAuiState((s) => s.message.role);
  const createdAt = useAuiState((s) => s.message.createdAt);
  const isCopied = useAuiState((s) => s.message.isCopied);
  const running = useAuiState((s) => s.message.status?.type === 'running');
  const rawText = useAuiState((s) => s.message.content.map((part) => part.type === 'text' ? part.text : '').join('\n'));
  const text = rawText.trim();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(rawText);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const editButtonRef = useRef<HTMLButtonElement>(null);
  const composingRef = useRef(false);
  useEffect(() => {
    if (!editing) return;
    editorRef.current?.focus();
    editorRef.current?.select();
  }, [editing]);
  const copyLabel = isCopied ? t('已复制到剪贴板') : t('复制');
  const quoteDisabled = !text || running || !setQuote;
  const branchDisabled = !branch?.available || branch.busy || !!branch.blockedReason || running;
  const branchTitle = branch?.busy
    ? t('编辑或重新生成正在处理，请等当前操作完成。')
    : branch?.blockedReason ?? (running ? t('当前消息仍在运行。') : t('编辑或重新生成会新建会话分支，只改变对话历史，不会恢复代码文件。'));
  const unchanged = !draft.trim() || draft.trim() === text;
  const beginEdit = (): void => {
    setDraft(rawText);
    setEditing(true);
  };
  const refocusEditButton = (): void => {
    const schedule = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : (cb: FrameRequestCallback) => queueMicrotask(() => cb(performance.now()));
    schedule(() => editButtonRef.current?.focus());
  };
  const saveEdit = (): void => {
    if (unchanged || !branch || branch.busy) return;
    if (branch.edit(messageId, draft)) {
      setEditing(false);
      // R684：保存成功＝编辑框卸载，焦点不能掉回 body——和取消同一条还焦路。
      refocusEditButton();
    }
  };
  // R667vk：Esc/取消收起编辑框后，焦点不能掉回 body——还给「编辑消息」钮（键盘用户原地续操作）。
  const cancelEdit = (): void => {
    setEditing(false);
    refocusEditButton();
  };
  return (
    <>
      <ActionBarPrimitive.Root
        role="group"
        aria-label={t('消息操作')}
        data-workbench-ai-message-actions=""
        style={{ display: 'flex', justifyContent: role === 'user' ? 'flex-end' : 'flex-start', gap: 4, marginTop: 4, minWidth: 0 }}
      >
        <ActionBarPrimitive.Copy
          data-workbench-ai-message-copy=""
          aria-label={copyLabel}
          title={copyLabel}
          style={messageActionStyle}
        >
          <span className={'codicon ' + (isCopied ? 'codicon-check' : 'codicon-copy')} style={{ fontSize: 13 }} aria-hidden="true" />
        </ActionBarPrimitive.Copy>
        <button
          type="button"
          data-workbench-ai-message-quote=""
          aria-label={t('引用')}
          title={t('引用')}
          aria-disabled={quoteDisabled || undefined}
          onClick={() => { if (!quoteDisabled) setQuote?.({ text, messageId }); }}
          style={{ ...messageActionStyle, opacity: quoteDisabled ? 0.45 : 1, cursor: quoteDisabled ? 'default' : 'pointer' }}
        >
          <span className="codicon codicon-quote" style={{ fontSize: 13 }} aria-hidden="true" />
        </button>
        {branch?.available && role === 'user' && (
          <button
            type="button"
            ref={editButtonRef}
            data-workbench-ai-message-edit=""
            aria-label={t('编辑消息')}
            title={branchTitle}
            aria-disabled={branchDisabled || editing || undefined}
            onClick={() => { if (!branchDisabled && !editing) beginEdit(); }}
            style={{ ...messageActionStyle, opacity: branchDisabled || editing ? 0.45 : 1, cursor: branchDisabled || editing ? 'default' : 'pointer' }}
          >
            <span className="codicon codicon-edit" style={{ fontSize: 13 }} aria-hidden="true" />
          </button>
        )}
        {branch?.available && role === 'assistant' && (
          <button
            type="button"
            data-workbench-ai-message-regenerate=""
            aria-label={t('重新生成')}
            title={branchTitle}
            aria-disabled={branchDisabled || undefined}
            onClick={() => { if (!branchDisabled) branch.regenerate(messageId); }}
            style={{ ...messageActionStyle, opacity: branchDisabled ? 0.45 : 1, cursor: branchDisabled ? 'default' : 'pointer' }}
          >
            <span className="codicon codicon-refresh" style={{ fontSize: 13 }} aria-hidden="true" />
          </button>
        )}
        <MessageTime value={createdAt} align={role === 'user' ? 'end' : 'start'} />
      </ActionBarPrimitive.Root>
      {editing && role === 'user' && (
        <div data-workbench-ai-message-edit-editor="" style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6, minWidth: 0 }}>
          <div style={{ color: 'var(--ide-chrome-muted)', fontSize: 11, lineHeight: 1.4 }}>{t('保存后会从这条消息前新建分支并重新生成；代码文件不会回滚。')}</div>
          <textarea
            ref={editorRef}
            aria-label={t('编辑消息')}
            value={draft}
            readOnly={branch?.busy}
            aria-busy={branch?.busy || undefined}
            onChange={(e) => setDraft(e.target.value)}
            onCompositionStart={() => { composingRef.current = true; }}
            onCompositionEnd={() => { composingRef.current = false; }}
            onKeyDown={(e) => {
              if (composingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelEdit(); return; }
              if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); }
            }}
            style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', minHeight: 76, maxHeight: 220, resize: 'vertical', padding: '7px 8px', border: '1px solid var(--ide-border-strong)', borderRadius: 4, background: 'var(--ide-input)', color: 'var(--ide-editor-fg)', fontFamily: 'inherit', fontSize: 12.5, lineHeight: 1.45 }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" data-workbench-ai-message-edit-cancel="" aria-disabled={branch?.busy || undefined} onClick={() => { if (!branch?.busy) cancelEdit(); }} style={{ ...messageActionStyle, width: 'auto', minWidth: 60, height: 24, padding: '0 9px', fontSize: 11.5, opacity: branch?.busy ? 0.55 : 1, cursor: branch?.busy ? 'default' : 'pointer' }}>{t('取消')}</button>
            <button type="button" data-workbench-ai-message-edit-save="" aria-disabled={branch?.busy || unchanged || undefined} onClick={saveEdit} style={{ ...messageActionStyle, width: 'auto', minWidth: 60, height: 24, padding: '0 9px', fontSize: 11.5, background: 'var(--ide-accent)', color: 'var(--ide-accent-fg)', borderColor: 'var(--ide-accent)', opacity: branch?.busy || unchanged ? 0.45 : 1 }}>{t('保存并重新生成')}</button>
          </div>
        </div>
      )}
    </>
  );
}

function renderMessageContextAttachment({ attachment }: { attachment: Attachment }): ReactNode {
  const ref = readAgentContextAttachment(attachment);
  if (!ref) return null;
  return (
    <span
      data-workbench-ai-message-attachment={ref.path}
      title={ref.path}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 3, maxWidth: '100%', minWidth: 0, margin: '3px 4px 0 0', padding: '1px 5px', border: '1px solid var(--ide-border)', borderRadius: 3, color: 'var(--ide-chrome-muted)', fontSize: 11, overflow: 'hidden' }}
    >
      <span className={`codicon codicon-${ref.kind === 'dir' ? 'folder' : 'file'}`} style={{ fontSize: 11, flex: 'none' }} aria-hidden="true" />
      {/* ：路径 chip 文字改 ellipsis 截尾（正本＝AgentComposerControls 未发送 chip 同款家法）——
          真窗字据 r626-squash：坞宽 193 时 `overflowWrap:anywhere` 把路径压成 14px 一字一列竖排。 */}
      <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ref.path}</span>
    </span>
  );
}

/** 用户消息（默认 Text 件＝p＋pre-line——真文字，⛔ 手搓）。data 锚＝闸数用户消息的活口（#153 纪律）。
 *  引用随 composer 元数据落在消息上：发出后仍要在气泡里看得到（不只活到输入框那拍）。 */
function UserMessage() {
  const quote = useMessageQuote();
  return (
    <MessagePrimitive.Root style={userRowStyle} data-workbench-ai-user-message="">
      {quote && (
        <blockquote
          data-workbench-ai-user-quote=""
          title={quote.text}
          style={{
            display: 'flex', alignItems: 'flex-start', gap: 5, minWidth: 0, margin: '0 0 5px',
            padding: '3px 6px 3px 7px', borderLeft: '2px solid var(--ide-accent)',
            background: 'color-mix(in srgb, var(--ide-accent) 8%, transparent)', borderRadius: 3,
            color: 'var(--ide-chrome-muted)', fontSize: 11.5, lineHeight: 1.45,
          }}
        >
          <span className="codicon codicon-quote" style={{ fontSize: 11, flex: 'none', marginTop: 2 }} aria-hidden="true" />
          <span
            data-workbench-ai-user-quote-text=""
            style={{ display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden', minWidth: 0, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
          >
            {quote.text}
          </span>
        </blockquote>
      )}
      <MessagePrimitive.Parts />
      <MessagePrimitive.Attachments>{renderMessageContextAttachment}</MessagePrimitive.Attachments>
      <MessageActions />
    </MessagePrimitive.Root>
  );
}

/** 块⑥：runtime 的 cancelled 只证明本地流已取消；只有共享状态机拿到 killed 才画「已停止」。 */
function StoppedBadge({ stop }: { stop: AgentStopState }) {
  return stop.phase === 'stopped' ? (
    <div
      data-workbench-ai-stopped
      style={{ margin: '2px 0 4px', fontSize: 11, color: 'var(--ide-chrome-muted)' }}
    >
      ⏹ {stop.outcome === 'inactive' ? t(AGENT_STOP_INACTIVE) : t('已停止')}
    </div>
  ) : null;
}

/** 停止回执未到/未确认必须独立于 runtime 的 running 态上屏；重试仍打同一共享 controller。 */
function AgentStopNotice({ stop, retry, recover }: { stop: AgentStopState; retry: () => void; recover: () => void }) {
  if (stop.phase === 'confirming') {
    return <div role="status" data-workbench-ai-stop-confirming style={{ margin: '2px 0 4px', fontSize: 11, color: 'var(--ide-chrome-muted)' }}>{t(AGENT_STOP_CONFIRMING)}</div>;
  }
  if (stop.phase === 'checking') {
    return <div role="status" data-workbench-ai-stop-checking style={{ margin: '2px 0 4px', fontSize: 11, color: 'var(--ide-chrome-muted)' }}>{t(AGENT_STOP_CHECKING)}</div>;
  }
  if (stop.phase !== 'unconfirmed') return null;
  return (
    <div data-workbench-ai-stop-unconfirmed style={{ margin: '2px 0 4px', fontSize: 11, color: 'var(--ide-error)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
      <span role="alert">{t(AGENT_STOP_UNCONFIRMED)}</span>
      <button
        type="button"
        data-workbench-ai-stop-retry
        onClick={retry}
        style={{ minHeight: 24, padding: '0 6px', fontSize: 11, background: 'transparent', color: 'var(--ide-chrome-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit' }}
      >
        {t(AGENT_STOP_RETRY)}
      </button>
      <button
        type="button"
        data-workbench-ai-stop-recover
        onClick={recover}
        style={{ minHeight: 24, padding: '0 6px', fontSize: 11, background: 'transparent', color: 'var(--ide-chrome-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: 'pointer', fontFamily: 'inherit' }}
      >
        {t(AGENT_STOP_RECOVER)}
      </button>
    </div>
  );
}

/** 首帧空壳的运行中提示：**真有任何 assistant 在跑才画**（2026-11-07 块二①实锤：abort 收尾后屏上
 *  残留一颗空壳消息，它的 Empty 提示「运行中…」与 ⏹ 已停止同屏互斥——屏上撒谎那族；与 StoppedBadge
 *  同读 thread messages 真源，⛔ 卡自己编状态）。 */
function EmptyRunningHint() {
  return (
    <AuiIf
      condition={(s) => {
        const msgs = (s.optional.thread as { messages?: ReadonlyArray<{ role?: string; status?: { type?: string } }> } | undefined)?.messages ?? [];
        return msgs.some((m) => m.role === 'assistant' && m.status?.type === 'running');
      }}
    >
      <p style={runningHintStyle}>{t('运行中…')}</p>
    </AuiIf>
  );
}

/** 助手消息：Text＝流式 markdown・工具卡＝tools.Fallback・首帧空壳＝运行中提示（真在跑才画）。
 *  MessagePrimitive.Error＝runtime 层错误的兜底脸（adapter 已把 host 失败折成 ⚠ 文本——这颗是
 *  渲染层自己的保险，⛔ 静默白格）。 */
function AssistantMessage() {
  return (
    <MessagePrimitive.Root style={assistantRowStyle} data-workbench-ai-assistant-message="">
      <MessagePrimitive.Parts
        components={{
          Text: MarkdownText,
          tools: { Fallback: AgentToolCard },
          Empty: EmptyRunningHint,
        }}
      />
      <div role="alert" style={{ color: 'var(--ide-error)', fontSize: 12.5, margin: '4px 0' }}>
        <MessagePrimitive.Error />
      </div>
      <MessageActions />
    </MessagePrimitive.Root>
  );
}

/** 输入行与发送/停止可分别交给控件面；AI 面板把发送/停止放到附件行，普通调用仍排在输入行下。 */
type ComposerControlsSlot = ReactNode | ((inputRow: ReactNode, sendActions: ReactNode) => ReactNode);

type QueuedItem = import('@assistant-ui/react').QueueItemState;
const queuedItemText = (item: QueuedItem): string => item.parts
  .filter((part) => part.type === 'text')
  .map((part) => (part as { text: string }).text)
  .join('\n')
  .trim() || item.prompt.trim();

const queueActionStyle: React.CSSProperties = {
  ...messageActionStyle, width: 'auto', height: 22, padding: '0 6px', fontSize: 10.5, gap: 3,
};

/** 单条待发送消息：引导＝立刻打断当前轮处理；撤回修改＝从队列拿回输入框继续改。 */
function QueuedMessage({ item }: { item: QueuedItem }) {
  const aui = useAui();
  const text = queuedItemText(item);
  const withdrawAndEdit = (): void => {
    aui.composer.queueItem({ id: item.id }).remove();
    aui.composer.setText(text);
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-workbench-ai-composer-input]')?.focus());
    }
  };
  return (
    <div
      data-workbench-ai-queue-item={item.id}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 5, minWidth: 0, padding: '4px 6px',
        border: '1px solid var(--ide-border)', borderRadius: 4, background: 'var(--ide-input)',
      }}
    >
      <span className="codicon codicon-clock" style={{ fontSize: 11, flex: 'none', marginTop: 4, color: 'var(--ide-chrome-muted)' }} aria-hidden="true" />
      <div style={{ minWidth: 0, flex: '1 1 auto' }}>
        <div data-workbench-ai-queue-label="" style={{ fontSize: 10, lineHeight: 1.35, color: 'var(--ide-chrome-muted)' }}>{t('待发送')}</div>
        <QueueItemPrimitive.Text
          data-workbench-ai-queue-text=""
          style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', minWidth: 0, fontSize: 11.5, lineHeight: 1.45, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
        />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 3, flex: 'none' }}>
        <QueueItemPrimitive.Steer
          data-workbench-ai-queue-steer=""
          aria-label={t('引导')}
          title={t('停止当前回答，立即处理这条消息')}
          style={queueActionStyle}
        >
          <span className="codicon codicon-run" style={{ fontSize: 11 }} aria-hidden="true" />{t('引导')}
        </QueueItemPrimitive.Steer>
        <button
          type="button"
          data-workbench-ai-queue-edit=""
          aria-label={t('撤回修改')}
          title={t('撤回这条消息，放回输入框继续修改')}
          onClick={withdrawAndEdit}
          style={queueActionStyle}
        >
          <span className="codicon codicon-edit" style={{ fontSize: 11 }} aria-hidden="true" />{t('撤回修改')}
        </button>
        <QueueItemPrimitive.Remove
          data-workbench-ai-queue-remove=""
          aria-label={t('删除排队消息')}
          title={t('删除这条排队消息')}
          style={queueActionStyle}
        >
          <span className="codicon codicon-trash" style={{ fontSize: 11 }} aria-hidden="true" />
        </QueueItemPrimitive.Remove>
      </div>
    </div>
  );
}

/** 排队区只在真有消息时占高；队列由 assistant-ui 的 LocalRuntime queue 能力驱动。 */
function ComposerQueuePanel() {
  const count = useAuiState((s) => s.composer.queue.length);
  if (count === 0) return null;
  return (
    <div data-workbench-ai-queue="" style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, padding: '0 0 2px' }}>
      <div data-workbench-ai-queue-header="" style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 10.5, color: 'var(--ide-chrome-muted)' }}>
        <span className="codicon codicon-list-unordered" style={{ fontSize: 11 }} aria-hidden="true" />
        {t('待发送 {n}', { n: count })}
      </div>
      <ComposerPrimitive.Queue>
        {({ queueItem }) => <QueuedMessage item={queueItem} />}
      </ComposerPrimitive.Queue>
    </div>
  );
}

/** Send 空串/运行中真禁用；Cancel 只在助手消息 running 时挂载。浏览器预览禁用输入。 */
function ComposerRow({ noHost, canSend, controls, error }: { noHost: boolean; canSend: boolean; controls: ComposerControlsSlot; error: string | null }) {
  const aui = useAui();
  const running = useAuiState((s) => s.thread.isRunning);
  const composerCanSend = useAuiState((s) => s.composer.canSend);
  const canSubmit = !noHost && canSend && composerCanSend;
  const submit = (steer: boolean): void => {
    if (!canSubmit) return;
    aui.composer.send({ steer });
  };
  const inputRow = (
    <div data-workbench-ai-input-row style={{ display: 'flex', alignItems: 'flex-end', minWidth: 0 }}>
      <ComposerPrimitive.Input
        autoFocus
        data-workbench-ai-composer-input
        minRows={1}
        maxRows={6}
        readOnly={noHost || !canSend}
        aria-disabled={noHost || undefined}
        aria-label={t('消息')}
        placeholder={noHost ? t('浏览器预览不能使用 AI 助手。请打开桌面版应用或 VS Code 扩展后再试。') : t('问点什么，或让它改代码…')}
        title={noHost ? t('浏览器预览不能使用 AI 助手。请打开桌面版应用或 VS Code 扩展后再试。') : t('问点什么，或让它改代码…')}
        style={{ flex: '1 1 100%', minWidth: 0, resize: 'none', padding: '4px 8px', fontSize: 12.5, fontFamily: 'inherit', background: 'var(--ide-input)', color: 'var(--ide-editor-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 4, opacity: noHost ? 0.55 : 1 }}
      />
    </div>
  );
  const sendActions = (
    <>
      {/* R582：补一颗 data 钩子——真窗实测 20 颗可见钮里**只有这颗没有**（`停止` 有 `data-workbench-ai-stop`），
          于是台架与测试只能按中文文本「发送」认它＝换 en 壳（`t('发送')`）必失效。纯钩子，⛔ 动形状与文案。 */}
      {running ? (
        <>
          <button
            type="button"
            data-workbench-ai-steer=""
            aria-label={t('引导')}
            title={t('停止当前回答，立即按这条消息继续')}
            aria-disabled={!canSubmit || undefined}
            onClick={() => submit(true)}
            style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 24, padding: '4px 12px', border: 'none', borderRadius: 8, cursor: canSubmit ? 'pointer' : 'default', fontSize: 12.5, background: 'var(--ide-accent)', color: 'var(--ide-accent-fg)', opacity: canSubmit ? 1 : 0.55 }}
          >
            <span className="codicon codicon-run" style={{ fontSize: 13 }} aria-hidden="true" />
            {t('引导')}
          </button>
          <button
            type="button"
            data-workbench-ai-queue-send=""
            aria-label={t('排队')}
            title={t('排在当前回答之后发送')}
            aria-disabled={!canSubmit || undefined}
            onClick={() => submit(false)}
            style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 24, padding: '4px 10px', border: '1px solid var(--ide-border-strong)', borderRadius: 8, cursor: canSubmit ? 'pointer' : 'default', fontSize: 12.5, background: 'transparent', color: 'var(--ide-chrome-fg)', opacity: canSubmit ? 1 : 0.55 }}
          >
            <span className="codicon codicon-list-unordered" style={{ fontSize: 13 }} aria-hidden="true" />
            {t('排队')}
          </button>
        </>
      ) : (
        <ComposerPrimitive.Send
          data-workbench-ai-send=""
          aria-disabled={noHost || !canSend || undefined}
          onClick={(event) => {
            if (noHost || !canSend) event.preventDefault();
          }}
          style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 24, padding: '4px 12px', border: 'none', borderRadius: 8, cursor: noHost || !canSend ? 'default' : 'pointer', fontSize: 12.5, background: 'var(--ide-accent)', color: 'var(--ide-accent-fg)', opacity: noHost || !canSend ? 0.55 : 1 }}
        >
          <span className="codicon codicon-send" style={{ fontSize: 13 }} aria-hidden="true" />
          {t('发送')}
        </ComposerPrimitive.Send>
      )}
      <AuiIf condition={(s) => {
        const msgs = (s.optional.thread as { messages?: ReadonlyArray<{ role?: string; status?: { type?: string } }> } | undefined)?.messages ?? [];
        return msgs.some((m) => m.role === 'assistant' && m.status?.type === 'running');
      }}>
        <ComposerPrimitive.Cancel
          data-workbench-ai-stop=""
          title={t('停止')}
          style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 24, padding: '4px 10px', border: '1px solid var(--ide-border-strong)', borderRadius: 4, cursor: 'pointer', fontSize: 12.5, background: 'transparent', color: 'var(--ide-chrome-fg)' }}
        >
          <span className="codicon codicon-debug-stop" style={{ fontSize: 13 }} aria-hidden="true" />
          {t('停止')}
        </ComposerPrimitive.Cancel>
      </AuiIf>
    </>
  );
  const errorLine = error ? <div role="alert" style={{ color: 'var(--ide-error)', fontSize: 11, overflowWrap: 'anywhere' }}>{error}</div> : null;
  return (
    <ComposerPrimitive.Root
      data-workbench-ai-composer=""
      onSubmit={(e) => { if (!canSend) e.preventDefault(); }}
      style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 6, padding: 'var(--ai-composer-pad, 8px)', borderTop: '1px solid var(--ide-border)', minWidth: 0, boxSizing: 'border-box' }}
    >
      <ComposerQueuePanel />
      <ComposerPrimitive.Quote
        data-workbench-ai-composer-quote=""
        style={{ display: 'flex', alignItems: 'flex-start', gap: 6, minWidth: 0, padding: '5px 7px', borderLeft: '2px solid var(--ide-accent)', background: 'var(--ide-list-inactive-sel)', borderRadius: 3 }}
      >
        <span className="codicon codicon-quote" style={{ fontSize: 13, flex: 'none', marginTop: 2, color: 'var(--ide-chrome-muted)' }} aria-hidden="true" />
        <ComposerPrimitive.QuoteText
          data-workbench-ai-composer-quote-text=""
          style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', minWidth: 0, flex: '1 1 auto', fontSize: 12, lineHeight: 1.45, overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
        />
        <ComposerPrimitive.QuoteDismiss
          data-workbench-ai-composer-quote-dismiss=""
          aria-label={t('移除引用')}
          title={t('移除引用')}
          onClick={() => { requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-workbench-ai-composer-input]')?.focus()); }}
          style={messageActionStyle}
        >
          <span className="codicon codicon-close" style={{ fontSize: 13 }} aria-hidden="true" />
        </ComposerPrimitive.QuoteDismiss>
      </ComposerPrimitive.Quote>
      {/* AI 面板：输入行与发送/停止分别交给附件控件——发送/停止落在「添加文件/添加路径」同一行，
          输入框紧随其下；普通控件槽仍按输入行→发送行→控件排。 */}
      {typeof controls === 'function'
        ? controls(<>{inputRow}{errorLine}</>, sendActions)
        : <>{inputRow}<div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6, minWidth: 0 }}>{sendActions}</div>{controls}{errorLine}</>}
    </ComposerPrimitive.Root>
  );
}

function AiThreadSwitcher({ list, busy, busyReason, canSend, bound, onSelect, onNew, onSearch, onRename, onFork, onDelete }: {
  list: AiThreadList;
  busy: boolean;
  busyReason?: string;
  canSend: boolean;
  bound: boolean;
  onSelect(id: string): void;
  onNew(): void;
  onSearch(query: string): Promise<AiThreadList>;
  onRename(id: string, title: string): Promise<boolean>;
  onFork(): Promise<boolean>;
  onDelete(): Promise<boolean>;
}) {
  const running = useAuiState((s) => s.thread.isRunning);
  const approvals = useSyncExternalStore(subscribeInlineApprovals, getInlineApprovalSnapshot, getInlineApprovalSnapshot);
  const blocked = running || !canSend || approvals.length > 0 || busy || list.threads.length === 0;
  const reason = running || !canSend
    ? t('当前任务运行中，暂不能切换会话')
    : approvals.length > 0
      ? t('请先处理当前会话内的审批')
      : busy
        ? busyReason ?? t('正在切换会话…')
        : list.threads.length === 0
          ? t('会话名单还没读出来')
          : '';
  const [panel, setPanel] = useState<'search' | 'rename' | 'menu' | 'fork' | 'delete' | null>(null);
  const panelEscId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<AiThreadList['threads']>(list.threads);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // R667vt：中文输入法组合态⛔ 发起会话搜索（拼音串会被当关键词打后端，结果乱闪）；组合结束再搜。
  const searchComposingRef = useRef(false);
  const [draft, setDraft] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const returnFocusRef = useRef<HTMLButtonElement | null>(null);
  const [popoverPos, setPopoverPos] = useState<{ left: number; top: number; popMax: string } | null>(null);
  const searchSeq = useRef(0);
  useEffect(() => () => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
  }, []);
  const activeMeta = list.threads.find((meta) => meta.id === list.activeId);
  const metaTitle = (meta: AiThreadList['threads'][number]): string =>
    meta.title || (meta.id === 'default' ? t('默认会话') : t('新会话'));
  const activeTitle = activeMeta ? metaTitle(activeMeta) : '';
  const closePanel = (restoreFocus = true): void => {
    setPanel(null);
    if (restoreFocus) returnFocusRef.current?.focus();
  };
  const openPanel = (next: NonNullable<typeof panel>, trigger: HTMLButtonElement): void => {
    returnFocusRef.current = trigger;
    setPanel(next);
  };
  // Dockview 有多层 overflow 裁切，弹层坐标必须在 body 里按切换器现读。
  useLayoutEffect(() => {
    if (!panel) return;
    const root = rootRef.current;
    if (!root) return;
    const place = () => {
      const rect = root.getBoundingClientRect();
      const width = Math.min(panel === 'menu' ? 180 : 280, Math.max(1, window.innerWidth - 16));
      const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
      const top = Math.max(8, rect.top + 30);
      const popMax = getComputedStyle(root).getPropertyValue('--ai-pop-max').trim() || '280px';
      setPopoverPos((prev) => prev && prev.left === left && prev.top === top && prev.popMax === popMax
        ? prev
        : { left, top, popMax });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(root);
    window.addEventListener('resize', place);
    document.addEventListener('scroll', place, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      document.removeEventListener('scroll', place, true);
    };
  }, [panel]);
  useEffect(() => {
    if (!panel) return;
    // R667uz：搜索/重命名/菜单共用这颗 Esc 消费者，也进全场台账——旧形挂 document 冒泡不查账，
    // 上层后开的快速输入收完 Esc 继续冒泡时，底下这颗会把浮层一起关。
    // 台账只在开/关时动；busy 等重渲染⛔ 重报到（会把浮层顶到后来者上面）。
    claimEsc(panelEscId);
    return () => releaseEsc(panelEscId);
  }, [panel, panelEscId]);
  useEffect(() => {
    if (!panel) return;
    const onPointerDown = (event: PointerEvent) => {
      const inside = rootRef.current?.contains(event.target as Node) || popoverRef.current?.contains(event.target as Node);
      if (!busy && !inside) setPanel(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || busy) return;
      // R667ws：输入法组合态里的 Esc 是收候选窗，⛔ 不能顺手把整张会话浮层关掉。
      if (imeComposing(event)) return;
      if (!escBelongsTo(panelEscId)) return;
      event.preventDefault();
      event.stopPropagation();
      closePanel();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [panel, busy, panelEscId]);
  const runSearch = (value: string): void => {
    const seq = ++searchSeq.current;
    setQuery(value);
    // 组合态只回显、不发请求；compositionend 再带着最终词进来。
    if (searchComposingRef.current) return;
    setSearching(true);
    setSearchError(false);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      searchTimer.current = null;
      void (async () => {
        try {
          const found = await onSearch(value);
          if (seq !== searchSeq.current) return;
          setResults(found.threads);
        } catch {
          if (seq !== searchSeq.current) return;
          setResults([]);
          setSearchError(true);
        } finally {
          if (seq === searchSeq.current) setSearching(false);
        }
      })();
    }, 150);
  };
  const openSearch = (trigger: HTMLButtonElement) => {
    if (panel === 'search') { closePanel(); return; }
    searchSeq.current += 1;
    searchComposingRef.current = false;
    if (searchTimer.current) { clearTimeout(searchTimer.current); searchTimer.current = null; }
    setQuery('');
    setResults(list.threads);
    setSearching(false);
    setSearchError(false);
    openPanel('search', trigger);
  };
  const openRename = (trigger: HTMLButtonElement) => {
    if (panel === 'rename') { closePanel(); return; }
    setDraft(activeMeta?.title ?? '');
    openPanel('rename', trigger);
  };
  const submitRename = async () => {
    if (!activeMeta || renaming || !draft.trim()) return;
    setRenaming(true);
    try {
      if (await onRename(activeMeta.id, draft)) closePanel();
    } finally {
      setRenaming(false);
    }
  };
  const submitMutation = async (operation: 'fork' | 'delete') => {
    if (submitting || busy || (operation === 'fork' && !bound)) return;
    setSubmitting(true);
    try {
      const ok = operation === 'fork' ? await onFork() : await onDelete();
      if (ok) closePanel();
    } finally {
      setSubmitting(false);
    }
  };
  const mutationPanel = panel === 'fork' || panel === 'delete' ? panel : null;
  const mutationBlocked = submitting || busy || (mutationPanel === 'fork' && !bound) || (mutationPanel === 'delete' && list.threads.length <= 1);
  return (
    <div ref={rootRef} data-workbench-ai-thread-switcher style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 3, minWidth: 0 }}>
      <select
        data-workbench-ai-thread-select
        aria-label={t('切换会话')}
        value={list.activeId}
        aria-disabled={blocked || undefined}
        title={reason || activeTitle || t('切换会话')}
        onChange={(e) => { if (!blocked) onSelect(e.target.value); }}
        style={{ flex: '1 1 90px', minWidth: 0, maxWidth: 118, height: 24, padding: '0 4px', border: '1px solid var(--ide-border)', borderRadius: 4, background: 'var(--ide-input)', color: 'var(--ide-editor-fg)', fontSize: 11.5, cursor: blocked ? 'default' : 'pointer', opacity: blocked ? 0.55 : 1 }}
      >
        {list.threads.length === 0 && <option value="default">{t('默认会话')}</option>}
        {list.threads.map((meta) => {
          const full = metaTitle(meta);
          return <option key={meta.id} value={meta.id} title={full}>{threadFaceTitle(full)}</option>;
        })}
      </select>
      <button
        type="button"
        data-workbench-ai-thread-search=""
        aria-label={t('搜索会话')}
        title={t('搜索会话')}
        aria-expanded={panel === 'search'}
        aria-controls={panel === 'search' ? 'vv-ai-thread-popover' : undefined}
        aria-disabled={list.threads.length === 0 || undefined}
        onClick={(event) => { if (list.threads.length > 0) openSearch(event.currentTarget); }}
        style={{ ...messageActionStyle, flex: 'none', opacity: list.threads.length ? 1 : 0.45 }}
      >
        <span className="codicon codicon-search" style={{ fontSize: 13 }} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-workbench-ai-thread-rename=""
        aria-label={t('重命名会话')}
        title={t('重命名会话')}
        aria-expanded={panel === 'rename'}
        aria-controls={panel === 'rename' ? 'vv-ai-thread-popover' : undefined}
        aria-disabled={!activeMeta || undefined}
        onClick={(event) => { if (activeMeta) openRename(event.currentTarget); }}
        style={{ ...messageActionStyle, flex: 'none', opacity: activeMeta ? 1 : 0.45 }}
      >
        <span className="codicon codicon-edit" style={{ fontSize: 13 }} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-workbench-ai-thread-more=""
        aria-label={t('会话操作')}
        title={t('会话操作')}
        aria-haspopup="menu"
        aria-expanded={panel === 'menu' || mutationPanel !== null}
        aria-controls={panel === 'menu' || mutationPanel !== null ? 'vv-ai-thread-popover' : undefined}
        aria-disabled={blocked || undefined}
        onClick={(event) => { if (!blocked) (panel === 'menu' ? closePanel() : openPanel('menu', event.currentTarget)); }}
        style={{ ...messageActionStyle, flex: 'none', opacity: blocked ? 0.55 : 1, cursor: blocked ? 'default' : 'pointer' }}
      >
        <span className="codicon codicon-ellipsis" style={{ fontSize: 14 }} aria-hidden="true" />
      </button>
      <button
        type="button"
        data-workbench-ai-thread-new
        aria-label={t('新会话')}
        title={reason || t('新会话')}
        aria-disabled={blocked || undefined}
        onClick={() => { if (!blocked) onNew(); }}
        style={{ ...messageActionStyle, flex: 'none', opacity: blocked ? 0.55 : 1, cursor: blocked ? 'default' : 'pointer' }}
      >
        <span className="codicon codicon-add" style={{ fontSize: 14 }} aria-hidden="true" />
      </button>
      {panel && popoverPos && createPortal(
        <div
          ref={popoverRef}
          id="vv-ai-thread-popover"
          data-workbench-ai-thread-popover=""
          onBlur={(e) => {
            // R667uc：菜单/面板是页内浮层（非 modal）——Tab 走出最后一颗时旧形浮层照挂，
            // 焦点已在页面上、菜单还遮着。焦点真离开浮层才收，且⛔ 抢焦点（用户已经 Tab 到别处）。
            if (busy) return;
            const next = e.relatedTarget as Node | null;
            if (next && e.currentTarget.contains(next)) return;
            closePanel(false);
          }}
          style={{ position: 'fixed', left: popoverPos.left, top: popoverPos.top, width: panel === 'menu' ? 180 : 280, maxWidth: 'calc(100vw - 16px)', zIndex: 2300, ['--ai-pop-max' as string]: popoverPos.popMax } as React.CSSProperties}
        >
      {/* ：这族线程弹层（会话操作菜单／分叉删除面板／重命名面板）统一吃高度帽——
          R605 起帽走 `var(--ai-pop-max, 280)`＋`overflowY: auto`（正本 aiPanelFit.ts：高窗＝280 同值，
          矮坞吃 dockH−35・地板 120）。R605 真窗字据＝12 条会话灌满搜索列时 280 固定帽在坞 207 档
          越坞底被 `.ide-ai-dock{overflow:hidden}` 裁掉容器下半＝内滚也救不回（reach=false），
          所以帽必须跟坞高走，⛔ 停在 280 等它真溢出再改。 */}
      {panel === 'menu' && (
        <div
          data-workbench-ai-thread-menu=""
          role="menu"
          aria-label={t('会话操作')}
          onKeyDown={(e) => {
            // R667pg：role=menu 的 WAI-ARIA 键盘形——↑↓ 环、Home/End 首尾；旧形只有 Tab，
            // 焦点会从这枚两行小菜单一路穿到面板背后的页面。
            const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:not([disabled]):not([aria-disabled="true"])'));
            if (!items.length) return;
            const cur = items.indexOf(document.activeElement as HTMLButtonElement);
            const next = threadMenuNext(e.key, cur, items.length);
            if (next >= 0) { e.preventDefault(); items[next].focus(); }
          }}
          style={{ position: 'relative', width: 180, maxWidth: 'calc(100vw - 24px)', maxHeight: 'var(--ai-pop-max, 280)', overflowY: 'auto', boxSizing: 'border-box', padding: 4, border: '1px solid var(--ide-menu-border)', borderRadius: 5, background: 'var(--ide-menu)', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', zIndex: 80 }}
        >
          <button
            type="button"
            role="menuitem"
            data-workbench-ai-thread-fork=""
            autoFocus={bound}
            aria-disabled={!bound || undefined}
            title={bound ? t('分叉会话') : t('这个会话还没有可用于分叉的历史。')}
            onClick={() => { if (bound) setPanel('fork'); }}
            style={{ ...messageActionStyle, display: 'flex', width: '100%', height: 28, alignItems: 'center', justifyContent: 'flex-start', gap: 7, padding: '0 7px', fontSize: 11.5, opacity: bound ? 1 : 0.45 }}
          >
            <span className="codicon codicon-split-horizontal" style={{ fontSize: 13 }} aria-hidden="true" />
            {t('分叉会话')}
          </button>
          <button
            type="button"
            role="menuitem"
            data-workbench-ai-thread-delete=""
            autoFocus={!bound}
            onClick={() => setPanel('delete')}
            style={{ ...messageActionStyle, display: 'flex', width: '100%', height: 28, alignItems: 'center', justifyContent: 'flex-start', gap: 7, padding: '0 7px', fontSize: 11.5, color: 'var(--ide-error)' }}
          >
            <span className="codicon codicon-trash" style={{ fontSize: 13 }} aria-hidden="true" />
            {t('删除会话')}
          </button>
        </div>
      )}
      {mutationPanel && (
        <div
          data-workbench-ai-thread-mutation-panel=""
          data-operation={mutationPanel}
          role="region"
          aria-label={mutationPanel === 'fork' ? t('分叉会话') : t('删除会话')}
          style={{ position: 'relative', width: 280, maxWidth: 'calc(100vw - 24px)', maxHeight: 'var(--ai-pop-max, 280)', overflowY: 'auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 8, padding: 10, border: '1px solid var(--ide-menu-border)', borderRadius: 5, background: 'var(--ide-menu)', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', zIndex: 81 }}
        >
          <strong style={{ minWidth: 0, overflowWrap: 'anywhere', fontSize: 12, color: 'var(--ide-chrome-fg)' }}>{activeMeta?.title || (activeMeta?.id === 'default' ? t('默认会话') : t('新会话'))}</strong>
          <span style={{ fontSize: 11.5, lineHeight: 1.45, color: mutationPanel === 'delete' ? 'var(--ide-error)' : 'var(--ide-chrome-muted)' }}>
            {mutationPanel === 'fork'
              ? t('将当前会话的活跃历史复制为一条新会话；原会话保留，工作树文件不会恢复。')
              : list.threads.length <= 1
                ? t('不能删除最后一个会话。请先新建会话。')
                : t('删除当前会话及其 AI 服务记录；此操作不可撤销。')}
          </span>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" data-workbench-ai-thread-mutation-cancel="" autoFocus aria-disabled={submitting || busy || undefined} onClick={() => { if (!submitting && !busy) closePanel(); }} style={{ ...messageActionStyle, width: 'auto', minWidth: 60, height: 24, padding: '0 9px', fontSize: 11.5, opacity: submitting || busy ? 0.55 : 1, cursor: submitting || busy ? 'default' : 'pointer' }}>{t('取消')}</button>
            <button
              type="button"
              data-workbench-ai-thread-mutation-confirm=""
              aria-disabled={mutationBlocked || undefined}
              onClick={() => { if (!mutationBlocked) void submitMutation(mutationPanel); }}
              style={{ ...messageActionStyle, width: 'auto', minWidth: 60, height: 24, padding: '0 9px', fontSize: 11.5, background: mutationPanel === 'delete' ? 'var(--ide-error)' : 'var(--ide-accent)', color: 'var(--ide-accent-fg)', borderColor: mutationPanel === 'delete' ? 'var(--ide-error)' : 'var(--ide-accent)', opacity: mutationBlocked ? 0.55 : 1, cursor: mutationBlocked ? 'default' : 'pointer' }}
            >
              {mutationPanel === 'fork'
                ? submitting ? t('正在分叉会话…') : t('确认分叉')
                : submitting ? t('正在删除会话…') : t('确认删除')}
            </button>
          </div>
        </div>
      )}
      {panel === 'search' && (
        <div
          data-workbench-ai-thread-search-panel=""
          role="region"
          aria-label={t('搜索会话')}
          style={{ position: 'relative', width: 280, maxWidth: 'calc(100vw - 24px)', maxHeight: 'var(--ai-pop-max, 280)', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', overflow: 'hidden', border: '1px solid var(--ide-menu-border)', borderRadius: 5, background: 'var(--ide-menu)', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', zIndex: 80 }}
        >
          <div style={{ flex: 'none', padding: 7 }}>
            <input
              autoFocus
              data-workbench-ai-thread-search-input=""
              aria-label={t('搜索会话标题或消息')}
              placeholder={t('搜索会话标题或消息')}
              value={query}
              onChange={(e) => { void runSearch(e.target.value); }}
              onCompositionStart={() => {
                searchComposingRef.current = true;
                if (searchTimer.current) { clearTimeout(searchTimer.current); searchTimer.current = null; }
                setSearching(false);
              }}
              onCompositionEnd={(e) => {
                searchComposingRef.current = false;
                void runSearch(e.currentTarget.value);
              }}
              onKeyDown={(e) => {
                // R667vz：组合态 Esc 只取消候选——面板级 Esc 会把搜索弹层收掉。
                if (searchComposingRef.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
                // R667wd：↓/↑ 从搜索框进结果清单首/尾，⛔ 让键盘用户只能一路 Tab 穿标题。
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  const rows = Array.from(popoverRef.current?.querySelectorAll<HTMLElement>('[data-workbench-ai-thread-result]:not([disabled])') ?? []);
                  if (!rows.length) return;
                  e.preventDefault();
                  (e.key === 'ArrowDown' ? rows[0] : rows[rows.length - 1]).focus();
                  return;
                }
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePanel(); }
              }}
              style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', height: 28, padding: '0 7px', border: '1px solid var(--ide-border-strong)', borderRadius: 3, background: 'var(--ide-input)', color: 'var(--ide-editor-fg)', fontSize: 11.5 }}
            />
          </div>
          {searching && (
            <div data-workbench-ai-thread-search-loading="" role="status" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 5, padding: '0 9px 6px', color: 'var(--ide-chrome-muted)', fontSize: 11 }}>
              <span className="codicon codicon-loading codicon-modifier-spin" aria-hidden="true" style={{ fontSize: 11 }} />
              {t('正在搜索会话…')}
            </div>
          )}
          {searchError && (
            <div data-workbench-ai-thread-search-error="" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 6, padding: '0 9px 6px', color: 'var(--ide-error)', fontSize: 11 }}>
              <span role="alert" style={{ flex: '1 1 auto', minWidth: 0 }}>{t('搜索会话失败，请重试。')}</span>
              <button
                type="button"
                data-workbench-ai-thread-search-retry=""
                onClick={() => { void runSearch(query); }}
                style={{ flex: 'none', minHeight: 24, padding: '0 7px', fontSize: 10.5, background: 'transparent', color: 'var(--ide-chrome-fg)', border: '1px solid var(--ide-border-strong)', borderRadius: 3, cursor: 'pointer', fontFamily: 'inherit' }}
              >
                {t('重试')}
              </button>
            </div>
          )}
          <div data-workbench-ai-thread-results="" style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '0 5px 5px' }}
            onKeyDown={(e) => {
              // R667we：结果清单内 ↑/↓ 续走；首条再 ↑ 回搜索框（↓ 从框进清单的逆路）。
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
              const rows = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-workbench-ai-thread-result]:not([disabled])'));
              const cur = rows.indexOf(document.activeElement as HTMLElement);
              if (cur < 0) return;
              e.preventDefault();
              e.stopPropagation();
              if (e.key === 'ArrowDown') { rows[Math.min(rows.length - 1, cur + 1)]?.focus(); return; }
              if (cur === 0) popoverRef.current?.querySelector<HTMLElement>('[data-workbench-ai-thread-search-input]')?.focus();
              else rows[cur - 1]?.focus();
            }}>
            {results.map((meta) => (
              <button
                key={meta.id}
                type="button"
                data-workbench-ai-thread-result=""
                data-thread-id={meta.id}
                aria-disabled={blocked || undefined}
                aria-current={meta.id === list.activeId ? 'true' : undefined}
                title={blocked ? reason : (meta.title || (meta.id === 'default' ? t('默认会话') : t('新会话')))}
                onClick={() => { if (!blocked) { onSelect(meta.id); closePanel(); } }}
                style={{ display: 'flex', alignItems: 'center', gap: 5, width: '100%', minWidth: 0, boxSizing: 'border-box', overflow: 'hidden', textAlign: 'left', padding: '6px 7px', border: 'none', borderRadius: 3, background: meta.id === list.activeId ? 'var(--ide-list-active)' : 'transparent', color: 'var(--ide-menu-fg, var(--ide-chrome-fg))', fontSize: 11.5, cursor: blocked ? 'default' : 'pointer', opacity: blocked ? 0.55 : 1 }}
              >
                {meta.id === list.activeId && <span className="codicon codicon-check" aria-hidden="true" style={{ flex: 'none', fontSize: 11 }} />}
                <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta.title || (meta.id === 'default' ? t('默认会话') : t('新会话'))}</span>
              </button>
            ))}
            {!searching && !searchError && results.length === 0 && (
              <div data-workbench-ai-thread-search-empty="" role="status" style={{ padding: '10px 7px', color: 'var(--ide-chrome-muted)', fontSize: 11.5 }}>{t('没有匹配的会话')}</div>
            )}
          </div>
        </div>
      )}
      {panel === 'rename' && activeMeta && (
        <form
          data-workbench-ai-thread-rename-panel=""
          aria-label={t('重命名会话')}
          onSubmit={(e) => { e.preventDefault(); void submitRename(); }}
          style={{ position: 'relative', width: 280, maxWidth: 'calc(100vw - 24px)', maxHeight: 'var(--ai-pop-max, 280)', overflowY: 'auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 7, padding: 9, border: '1px solid var(--ide-menu-border)', borderRadius: 5, background: 'var(--ide-menu)', boxShadow: '0 8px 24px rgba(0,0,0,0.28)', zIndex: 80 }}
        >
          <label htmlFor="ai-thread-rename-input" style={{ color: 'var(--ide-chrome-muted)', fontSize: 11 }}>{t('名称')}</label>
          <input
            autoFocus
            id="ai-thread-rename-input"
            data-workbench-ai-thread-rename-input=""
            aria-label={t('名称')}
            maxLength={72}
            value={draft}
            readOnly={renaming}
            aria-busy={renaming || undefined}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setDraft(e.target.value)}
            style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', height: 28, padding: '0 7px', border: '1px solid var(--ide-border-strong)', borderRadius: 3, background: 'var(--ide-input)', color: 'var(--ide-editor-fg)', fontSize: 11.5 }}
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
            <button type="button" data-workbench-ai-thread-rename-cancel="" aria-disabled={renaming || undefined} onClick={() => { if (!renaming) closePanel(); }} style={{ ...messageActionStyle, width: 'auto', minWidth: 60, height: 24, padding: '0 9px', fontSize: 11.5 }}>{t('取消')}</button>
            <button type="submit" data-workbench-ai-thread-rename-save="" aria-disabled={renaming || !draft.trim() || undefined} style={{ ...messageActionStyle, width: 'auto', minWidth: 60, height: 24, padding: '0 9px', fontSize: 11.5, background: 'var(--ide-accent)', color: 'var(--ide-accent-fg)', borderColor: 'var(--ide-accent)', opacity: renaming || !draft.trim() ? 0.55 : 1, cursor: renaming || !draft.trim() ? 'default' : 'pointer' }}>{t('保存')}</button>
          </div>
        </form>
      )}
        </div>,
        document.body,
      )}
    </div>
  );
}

/**
 * 壳右栏 AI 面板本体。布局：状态行（flex none）→ 线程（flex 1 min-height 0）→ 输入面（flex none）
 * → 去画布通道钮（flex none——同一 agent 通道另一张脸的入口）。
 */
export default function AIPanel() {
  const agentStop = useAgentStop();
  const attachmentAdapter = useMemo(() => agentAdapterFor(agentStop.controller), [agentStop.controller]);
  // 批②第三块：history 适配器上场——线程落 localStorage（aiThreadStorage 单例，一窗一工程），
  // 关窗重开原样灌回（模型上下文那半由 sidecar 的 opencode 会话 resume 管，两瓣合起来才是
  // 「会话还在」）；换根/他窗对不上＝诚实清空（⛔ 拿别的工程的线程冒充）。
  const runtime = useLocalRuntime(attachmentAdapter, {
    maxSteps: 1,
    adapters: { history: aiThreadStorage },
    // 运行中继续输入＝进队列（引导=打断当前轮先处理；排队=等本轮收口）；取消当前轮时保住待发送项。
    unstable_enableMessageQueue: true,
    unstable_queueClearOnCancel: false,
  });
  const { attachments, addFile, addPath, remove, clear, error: attachmentError } = useAgentAttachments(runtime.thread.composer);
  const setMessageQuote = useCallback((quote: MessageQuote) => runtime.thread.composer.setQuote(quote), [runtime]);
  agentStop.setLocalCancel(() => runtime.thread.cancelRun());
  const agentState = useAgentPanelState();
  const { status, roster, setModelErr, refresh, flashNote, holdNote } = agentState;
  useAgentComposerDraft(runtime.thread.composer, status?.projectRoot ?? '');
  useEffect(() => {
    agentStop.controller.setScope(status?.projectRoot ?? '');
  }, [agentStop.controller, status?.projectRoot, agentStop.state.phase]);
  const [threadList, setThreadList] = useState<AiThreadList>({ activeId: 'default', threads: [] });
  const [threadBusy, setThreadBusy] = useState(false);
  const [threadAction, setThreadAction] = useState<'fork' | 'delete' | null>(null);
  const [threadBound, setThreadBound] = useState(false);
  const [checkpointBusy, setCheckpointBusy] = useState(false);
  const branchBlockedReason = attachments.length > 0
    ? t('请先移除输入框下方尚未发送的附件，再编辑或重新生成。')
    : checkpointBusy
      ? t('回滚完成前暂不能编辑或重新生成。')
      : threadBusy ? t('会话切换完成前暂不能编辑或重新生成。') : undefined;
  const messageBranch = useMessageBranch(runtime, status?.agent?.backend === 'opencode', flashNote, holdNote, branchBlockedReason);
  const branchBusy = messageBranch.busy;
  const mutationBusy = threadBusy || checkpointBusy || branchBusy;
  const refreshThreads = useCallback(async () => {
    try {
      const next = await aiThreadStorage.listThreads();
      setThreadList(next);
      const binding = await aiThreadStorage.getSessionBinding(next.activeId);
      if (aiThreadStorage.scopeId === next.activeId) setThreadBound(!!binding?.ocSessionId);
    } catch (error) {
      holdNote(`⚠ ${t('读取会话列表失败：{msg}', { msg: errorText(error) })}`);
    }
  }, [holdNote]);
  useEffect(() => {
    void refreshThreads();
    return subscribeAiThreads(() => { void refreshThreads(); });
  }, [refreshThreads]);
  const selectThread = useCallback(async (id: string) => {
    if (id === threadList.activeId || threadBusy || checkpointBusy || branchBusy) return;
    setThreadBusy(true);
    try {
      const repo = await aiThreadStorage.activateThread(id);
      if (!repo) {
        holdNote(`⚠ ${t('会话切换失败：工程根尚未就绪。')}`);
        return;
      }
      await clear();
      agentStop.controller.reset();
      await refreshThreads();
    } catch (error) {
      holdNote(`⚠ ${t('会话切换失败：{msg}', { msg: errorText(error) })}`);
    } finally {
      setThreadBusy(false);
    }
  }, [threadList.activeId, threadBusy, checkpointBusy, branchBusy, clear, agentStop.controller, holdNote, refreshThreads]);
  const createThread = useCallback(async () => {
    if (threadBusy || checkpointBusy || branchBusy) return;
    setThreadBusy(true);
    try {
      const id = await aiThreadStorage.createThread();
      if (!id) {
        holdNote(`⚠ ${t('新会话未能创建：工程根尚未就绪。')}`);
        return;
      }
      await clear();
      agentStop.controller.reset();
      await refreshThreads();
    } catch (error) {
      holdNote(`⚠ ${t('新会话创建失败：{msg}', { msg: errorText(error) })}`);
    } finally {
      setThreadBusy(false);
    }
  }, [threadBusy, checkpointBusy, branchBusy, clear, agentStop.controller, holdNote, refreshThreads]);
  const renameThread = useCallback(async (id: string, title: string) => {
    if (mutationBusy) return false;
    const ok = await aiThreadStorage.renameThread(id, title);
    if (!ok) {
      holdNote(`⚠ ${t('会话重命名失败：工程根尚未就绪。')}`);
      return false;
    }
    await refreshThreads();
    flashNote(t('会话已重命名为 {title}。', { title: title.trim().replace(/\s+/g, ' ').slice(0, 72) }));
    return true;
  }, [mutationBusy, holdNote, refreshThreads, flashNote]);
  const forkThread = useCallback(async (): Promise<boolean> => {
    if (mutationBusy) return false;
    setThreadBusy(true);
    setThreadAction('fork');
    try {
      const status = await bridgeStatus();
      const out = await forkCurrentThread(status?.projectRoot ?? '');
      if (!out.ok) {
        holdNote(`⚠ ${t('会话分叉失败：{msg}', { msg: out.message.slice(0, 300) })}`);
        return false;
      }
      if (aiThreadStorage.scopeId === out.value.localThreadId) runtime.thread.import(out.value.repo);
      await clear();
      agentStop.controller.reset();
      await refreshThreads();
      flashNote(t('已分叉当前会话。'));
      return true;
    } catch (error) {
      holdNote(`⚠ ${t('会话分叉失败：{msg}', { msg: errorText(error, 300) })}`);
      return false;
    } finally {
      setThreadBusy(false);
      setThreadAction(null);
    }
  }, [mutationBusy, runtime, clear, agentStop.controller, holdNote, refreshThreads, flashNote]);
  const deleteThread = useCallback(async (): Promise<boolean> => {
    if (mutationBusy) return false;
    setThreadBusy(true);
    setThreadAction('delete');
    try {
      const status = await bridgeStatus();
      const out = await deleteCurrentThread(status?.projectRoot ?? '');
      if (!out.ok) {
        holdNote(`⚠ ${t('会话删除失败：{msg}', { msg: out.message.slice(0, 300) })}`);
        return false;
      }
      if (aiThreadStorage.scopeId === out.value) {
        const nextRepo = await aiThreadStorage.activateThread(out.value);
        if (nextRepo) runtime.thread.import(nextRepo);
      }
      await clear();
      agentStop.controller.reset();
      await refreshThreads();
      if (out.warning) holdNote(`⚠ ${out.warning}`);
      else flashNote(t('已删除会话。'));
      return true;
    } catch (error) {
      holdNote(`⚠ ${t('会话删除失败：{msg}', { msg: errorText(error, 300) })}`);
      return false;
    } finally {
      setThreadBusy(false);
      setThreadAction(null);
    }
  }, [mutationBusy, runtime, clear, agentStop.controller, holdNote, refreshThreads, flashNote]);
  const searchThreads = useCallback((query: string) => aiThreadStorage.searchThreads(query), []);
  const [configOpen, setConfigOpen] = useState(false);
  const agent = status?.agent ?? null;
  const permissionMode = agent?.permissionMode;
  const changeModel = useCallback(async (id: string): Promise<void> => {
    if (!agent || !id) return;
    try {
      await (await getAgentHost()).configure(agent.backend as AgentBackend, { model: id });
      setModelErr('');
      await refresh();
      flashNote(t('模型记为 {m}（下一轮生效）', { m: id }));
    } catch (err) {
      holdNote(`⚠ ${t('切换模型失败：{msg}', { msg: errorText(err) })}`);
    }
  }, [agent, setModelErr, refresh, flashNote, holdNote]);
  const changePermission = useCallback(async (mode: string): Promise<void> => {
    if (!agent || agent.backend !== 'claude') return;
    try {
      await (await getAgentHost()).configure(agent.backend as AgentBackend, { permissionMode: mode });
      await refresh();
      flashNote(t('权限记为 {mode}（下一轮生效）', { mode }));
    } catch (err) {
      holdNote(`⚠ ${t('切换权限失败：{msg}', { msg: errorText(err) })}`);
    }
  }, [agent, refresh, flashNote, holdNote]);
  // 浏览器预览窗＝browser 档（getAgentHost 收口的主人说了算——⛔ 自己摸 __TAURI__/acquireVsCodeApi）
  const [noHost, setNoHost] = useState(false);
  useEffect(() => { void getAgentHost().then((h) => setNoHost(h.id === 'browser')); }, []);
  // R498-A（微型机探针实证）：换根＝内存线程同步清场——threadStore 的广播（根真变才发），
  // 这里把屏幕上的旧根对话清掉（⛔ 只清盘上不清内存＝「换了工程还看着旧根的对话」的脸还在；
  // 盘上那半在 resetForRootSwap 里抹，两头一起才是「诚实清空」）。
  useEffect(() => subscribeAiThreadReset(() => {
    runtime.thread.import({ headId: null, messages: [] });
    void clear();   // 根相对附件属于旧根，换根不能带进新工程
  }), [runtime, clear]);
  // F13（15 号档甲·持久化）：根解析失败＝这笔不落盘——上屏一句（threadStore 是非 React 模块，
  // 广播口在这收口进 flashNote；threadStore 自己会重试，下一笔恢复即照常落盘——这句是
  // 「丢至少留一句」，⛔ 静默）。文案由 threadStore 组好（运行时消息照 CheckpointDock :128
  // 同款 verbatim 闪，⛔ 在这再包一层 t()）。
  const { note: persistNote, flashNote: flashPersistNote } = useTransientNote();
  useEffect(() => subscribeAiThreadPersistWarn((reason) => { flashPersistNote(reason); }), [flashPersistNote]);
  const composerModel = agent?.model ?? (agent?.backend === 'opencode' ? roster.defaultModel || null : null);
  // R594／#15①：竖向账——坞根的**现读高**（⛔ 拿 innerHeight 猜：壳条／tab／底栏各吃多少会变，
  // 真窗 1440×300 量到坞只有 207）。链式同 R592：纯函数算尺寸，这里只负责量与下发（CSS var 走继承，
  // ⛔ 给三颗子组件各塞一颗 prop＝同一判据散成三处）。⚠ 同值不回写＋观察只在高度真变时醒
  // （根高由父盒定，改子块样式⛔ 回头动根高＝⛔ 自激循环）。
  const panelBoxRef = useRef<HTMLDivElement | null>(null);
  const [dockH, setDockH] = useState(0);
  // R626／#15：横向 compact——同一根 RO 顺带量宽（⛔ 另开观察器＝两份抖动）。
  const [dockW, setDockW] = useState(0);
  useEffect(() => {
    const el = panelBoxRef.current;
    if (!el) return;
    const read = (): void => {
      const r = el.getBoundingClientRect();
      const h = Math.round(r.height);
      const w = Math.round(r.width);
      setDockH((v) => (Math.abs(v - h) > 1 ? h : v));
      setDockW((v) => (Math.abs(v - w) > 1 ? w : v));
    };
    read();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(read) : null;
    ro?.observe(el);
    window.addEventListener('resize', read);
    return () => { ro?.disconnect(); window.removeEventListener('resize', read); };
  }, []);
  const vfit = fitAiPanelVertical(dockH, dockW);
  const wcompact = fitAiPanelCompactW(dockW);
  return (
    <AssistantRuntimeProvider runtime={runtime}>
      <div
        ref={panelBoxRef}
        data-workbench-ai-panel
        id="vv-ai-panel"
        data-workbench-ai-compact={vfit.compact ? '1' : '0'}
        data-workbench-ai-compact-w={wcompact ? '1' : '0'}
        role="region"
        aria-label={t('AI 助手')}
        onPointerDownCapture={() => claimApprovalSurface('aipanel')}
        onFocusCapture={() => claimApprovalSurface('aipanel')}
        style={{
          flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column',
          // R594 兜底：压完固定链仍装不下＝让坞根可滚（⛔ 把 composer 切在屏外不可达）。
          overflowY: vfit.rootScroll ? 'auto' : 'visible', overscrollBehavior: 'contain',
          ['--ai-status-cap' as string]: vfit.statusMaxHeight ? `${vfit.statusMaxHeight}px` : 'none',
      // R605：线程弹层族（menu/mutation/rename/search）共用的竖向帽——正本 aiPanelFit.ts，
      // 高窗算下来＝280 同值（⛔ 视觉变），矮坞吃 dockH−35、地板 120（真窗 cap3 幕 reach=false 的修法）。
      ['--ai-pop-max' as string]: vfit.popMaxHeight ? `${vfit.popMaxHeight}px` : '280px',
      // R610：检查点名册格（CheckpointInbox 的 rows）竖向帽——compact 档吃 dockH−117、地板 90；
      // 高窗＝440 同值（⛔ 视觉变）。量不到＝兜 440 字面＝改前行为。
      ['--ai-inbox-rows-max' as string]: vfit.inboxRowsMaxHeight ? `${vfit.inboxRowsMaxHeight}px` : '440px',
          ['--ai-thread-min' as string]: vfit.threadMinHeight ? `${vfit.threadMinHeight}px` : '0px',
          ['--ai-composer-pad' as string]: vfit.composerPadding,
          ['--ai-aux-pad' as string]: vfit.auxPadding,
          ['--ai-aux-mt' as string]: `${vfit.auxMarginTop}px`,
        } as React.CSSProperties}
      >
        {/* 用户反馈⑥：面板头——VS Code 面板标题脸（sparkle＋标题），原裸摆无题头退役。 */}
        <div data-workbench-ai-header className="ide-ai-header" style={{
          flex: 'none', display: 'flex', alignItems: 'center', gap: 6, padding: vfit.headerPadding,
          // R667y：矮坞坞根可滚时，检查点册子一开就要向下让 25px；抬头若跟着滚，标题/会话切换只剩 13px。
          // 抬头钉在坞顶，垫同色底＋下缘线，滚过的内容不糊在字上。
          position: vfit.rootScroll ? 'sticky' : undefined,
          top: vfit.rootScroll ? 0 : undefined,
          zIndex: vfit.rootScroll ? 2 : undefined,
          background: vfit.rootScroll ? 'var(--ide-chrome)' : undefined,
          boxShadow: vfit.rootScroll ? '0 1px 0 var(--ide-border)' : undefined,
        }}>
          <span data-workbench-ai-header-mark="" className="codicon codicon-sparkle" style={{ fontSize: 14, color: 'var(--ide-accent)' }} aria-hidden="true" />
          <span data-workbench-ai-header-title="" style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.05em', color: 'var(--ide-chrome-fg)' }}>{t('AI 助手')}</span>
          <AiThreadSwitcher
            list={threadList}
            busy={mutationBusy}
            busyReason={branchBusy
              ? t('编辑或重新生成完成前暂不能切换会话')
              : checkpointBusy
                ? t('回滚完成前暂不能切换会话')
                : threadAction === 'fork'
                  ? t('正在分叉会话…')
                  : threadAction === 'delete' ? t('正在删除会话…') : undefined}
            canSend={agentStop.controller.canSend()}
            bound={threadBound}
            onSelect={(id) => { void selectThread(id); }}
            onNew={() => { void createThread(); }}
            onSearch={(query) => searchThreads(query)}
            onRename={(id, title) => renameThread(id, title)}
            onFork={forkThread}
            onDelete={deleteThread}
          />
        </div>
        <AgentStatusRow state={agentState} configOpen={configOpen} onConfigOpenChange={setConfigOpen} busy={mutationBusy}
          short={dockH > 0 && dockH < AI_PANEL_FULL_SCROLL_H} />
        {/* F13：持久化警示行（根解析失败这笔不落盘——闪一句，AgentStatusRow 注行同款脸） */}
        {persistNote && <div data-workbench-ai-persist-note role={persistNote.startsWith('⚠') ? 'alert' : 'status'} style={{ flex: 'none', padding: '2px 12px', overflowWrap: 'anywhere', fontSize: 11.5, color: persistNote.startsWith('⚠') ? 'var(--ide-error)' : 'var(--ide-chrome-muted)' }}>{persistNote}</div>}
        {noHost && (
          <p data-workbench-ai-nohost role="alert" style={{ flex: 'none', margin: 0, padding: '6px 12px', fontSize: 11.5, color: 'var(--ide-error)' }}>
            {t('浏览器预览不能使用 AI 助手。请打开桌面版应用或 VS Code 扩展后再试。')}
          </p>
        )}
        <MessageQuoteContext.Provider value={setMessageQuote}>
          <MessageBranchContext.Provider value={messageBranch}>
          {/* R594：地板＝composer 的固有高（高窗 var 落回 0＝改前一字不动）；父⛔ 比子矮＝
              溢出交给坞根那条可滚的缝，⛔ 靠 `.ide-ai-dock{overflow:hidden}` 把发送钮切在屏外。 */}
          <ThreadPrimitive.Root style={{ flex: '1 1 auto', minHeight: 'var(--ai-thread-min, 0)', display: 'flex', flexDirection: 'column' }}>
          <AiThreadViewport>
            <ThreadPrimitive.Empty>
              {/* R667x：抬头已有「AI 助手」，输入框已有「问点什么…」；空态只留 sparkle，
                  不再在面板中心重复标题与占位句。 */}
              <div data-workbench-ai-empty style={{ flex: '1 1 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '24px 16px', textAlign: 'center' }}>
                <span className="codicon codicon-sparkle" style={{ fontSize: 22, color: 'var(--ide-accent)' }} aria-hidden="true" />
              </div>
            </ThreadPrimitive.Empty>
            <ThreadPrimitive.Messages components={{ UserMessage, AssistantMessage }} />
            <AgentApprovalInbox surfaceId="aipanel" />
            {/* 块⑥：killed 才画已停止；确认中/未确认由共享回执独立上屏。 */}
            <StoppedBadge stop={agentStop.state} />
            <AgentStopNotice stop={agentStop.state} retry={() => { void agentStop.controller.stop(); }} recover={() => { void agentStop.controller.recover(); }} />
          </AiThreadViewport>
          {/* R667wy（c644）：检查点坞原住在 `role=log` 的滚动体里，矮坞时对话视口只剩 18.8px，
              自动滚底把它顶到视口上沿之外——真窗 1120×720 量到按钮 y=222、视口顶 239，命中落回面板根。
              回滚是常驻动作，⛔ 跟消息一起滚；挪到滚动体外的固定条，输入区上方常驻。 */}
          <div data-workbench-ai-checkpoints-host style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', flex: 'none', margin: '4px 12px 0' }}>
            <CheckpointDock runtime={runtime} onBusyChange={setCheckpointBusy} blocked={branchBusy} />
          </div>
          <ComposerRow noHost={noHost} canSend={agentStop.controller.canSend() && !mutationBusy} error={attachmentError} controls={(inputRow, sendActions) => (
            <AgentComposerControls
              backend={agent?.backend ?? ''}
              model={composerModel}
              models={agent?.backend === 'opencode' ? roster.models : []}
              modelsError={agent?.backend === 'opencode' ? roster.modelsError : ''}
              permissionMode={permissionMode}
              disabled={noHost || !agent || !agentStop.controller.canSend() || mutationBusy}
              attachments={attachments}
              onAddFile={() => { void addFile(); }}
              onAddPath={() => { void addPath(); }}
              onRemove={(path) => { void remove(path); }}
              onModelChange={(id) => { void changeModel(id); }}
              onPermissionChange={(mode) => { void changePermission(mode); }}
              onManageModels={() => setConfigOpen(true)}
              beforeSettings={inputRow}
              attachmentActions={sendActions}
            />
          )} />
          </ThreadPrimitive.Root>
          </MessageBranchContext.Provider>
        </MessageQuoteContext.Provider>
        {/* 画布上的浮动 ChatPanel＝同一 agent 通道的另一张脸（头注「两张脸」）——这颗钮开那一格。
            R579（真窗量底部钮）：原文案「打开空白画布（AI 助手在线）」把一句**没有状态来源的断言**
            焊在钮上——agent 没连上（后端没找到／API 没配）时它照样念「在线」＝屏幕说谎。
            修法＝钮只说它确定的事（去画布），通道含义挪进 title（⛔ 猜状态、⛔ 第二份连接读数）。 */}
        <button type="button" className="ide-aux-btn" data-workbench-open-canvas
          style={{ padding: 'var(--ai-aux-pad, 7px 12px)', marginTop: 'var(--ai-aux-mt, 12px)' }}
          title={t('画布上的对话与本面板共用同一个 AI 服务')}
          onClick={() => requestIdeOpen({ kind: 'canvas', src: null })}>
          <span className="codicon codicon-link" aria-hidden="true" />{t('打开空白画布')}
        </button>
      </div>
    </AssistantRuntimeProvider>
  );
}
