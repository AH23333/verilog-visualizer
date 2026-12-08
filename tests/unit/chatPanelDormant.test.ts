/**
 * R513 闸（15 号档甲 F21/F22·ChatPanel 休眠脸族）：
 *  F21 run 不可停、卸载不退订 → 每轮 AbortController 进 host.run 第 4 参（停止/卸载当场
 *   摘订阅＋resolve，⛔ 悬挂到轮终）＋停止钮（真杀尽 desktopAgentAbort 诚实三态＋诊断——
 *   AIPanel 同句同帽）＋卸载即停（关浮球＝停轮：本面板无线程持久化，关门放跑＝输出永久
 *   无头——F1 同款病）＋⏹ 已停止收场脸（停了不是失败了）。
 *  F22 事件面对表落后（休眠 rot）→ configure cast 用 AgentBackend 真型（旧字面量缺
 *   'opencode'）＋tool_use/approval/done 三分支补齐＋句子主人抽共用件 agentEventLines
 *   （两脸一份真源——⛔ 再抄一遍）。
 *  顺刀：流内增量在工具边界丢字（旧形 `buf = ''` 直接蒸发——agent 先说一段再调工具，那段话没了）。
 * 尺法：共用件行为级（真 import 真跑，i18n 恒等 mock——占位符不插值，断言只咬键面子串）＋
 *  两脸接线源码钉（node 无 jsdom——aiPanelPolish 手法）。
 */
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../src/i18n', () => ({ t: vi.fn((key: string) => key) }));
vi.mock('../../src/lib/host/approvalClient', () => ({ onApprovalSettled: () => () => {}, approvalResponseLabel: (v: string) => v }));

const REPO = join(__dirname, '..', '..');
const read = (p: string): string => {
  const f = join(REPO, p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
};
const stripComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

import { errorLine, approvalPointerLine, doneFailureLine } from '../../src/app/agentEventLines';
import { t } from '../../src/i18n';
import { applyChatToolEvent, settleApprovalMessage, settlePendingChatTools, type Msg } from '../../src/canvas/ChatPanel';
import { errorText } from '../../src/app/errorText';

describe('errorText（R667dl/c139）', () => {
  it('空错误＝未知原因；长错误收成一行并截 160 字', () => {
    expect(errorText(undefined)).toBe('未知原因');
    expect(errorText(new Error(''))).toBe('未知原因');
    expect(errorText({ message: 'a\nb' })).toBe('a b');
    expect(errorText({ message: 'x'.repeat(200) }).length).toBe(160);
  });
});

describe('R513：共用翻译件 agentEventLines（F22——两脸一份真源）', () => {
  it('① errorLine：消息在场照述；缺席＝兜底句（⛔ 渲染出「⚠ undefined」）', () => {
    expect(errorLine({ message: 'boom' }), '消息在场＝原句照述（⚠ 前缀）').toBe('⚠ boom');
    expect(errorLine({}), '消息缺席＝兜底句（ChatPanel 旧形 ⚠ undefined 的修——AIPanel 兜底同句同主人）').toBe('⚠ AI 助手遇到错误，请重试。');
  });

  it('② approvalPointerLine：指路句带尾换行（AIPanel 文本块分行语义）；title 缺席落 tool（t 恒等 mock——占位符原样）', () => {
    const line = approvalPointerLine({ title: '跑测试' });
    expect(line, '指路句＝两脸同一把键（等待审批——卡面在当前会话内）').toContain('等待审批：');
    expect(line, '尾换行在场（R500：后续正文另起一行；行面 pre-wrap 不可见零代价）').toMatch(/\n$/);
    expect(approvalPointerLine({ tool: 'bash' }), 'title 缺席落 tool（AIPanel ?? 链同形）').toContain('等待审批：');
  });

  it('③ doneFailureLine：错误轮恒有失败字；成功轮＝null（56-1：零文案也⛔ 装正常结束）', () => {
    expect(doneFailureLine({ exitCode: 1, message: '额度尽' }), '错误轮带原话＝失败脸（R1：result 帧文案照述）').toBe('⚠ 额度尽\n');
    expect(doneFailureLine({ exitCode: 0, message: 'x' }), '成功轮＝null（⛔ exitCode 闸摘了就把成功轮染成失败脸）').toBeNull();
    expect(doneFailureLine({ exitCode: 1 }), '零文案＝通用失败句（保留退出码，⛔ 显示成正常结束）').toBe('⚠ 这轮执行失败（退出码 {code}），没有错误详情。\n');
  });
});

describe('ChatPanel 审批结算（F9——按 approvalId 原位翻脸）', () => {
  beforeEach(() => { vi.mocked(t).mockClear(); });

  it('① 只更新匹配 id 的那条；别颗审批与普通消息原样保留', () => {
    const log: Msg[] = [
      { role: 'user', text: '改代码' },
      { role: 'agent', text: '等待审批：跑测试', approvalId: 'approval-a', approvalTitle: '跑测试' },
      { role: 'agent', text: '等待审批：跑测试', approvalId: 'approval-b', approvalTitle: '跑测试' },
    ];
    const next = settleApprovalMessage(log, { approvalId: 'approval-a', response: 'allow' });
    expect(next).not.toBe(log);
    expect(next).toHaveLength(log.length);
    expect(next[0]).toBe(log[0]);
    expect(next[2]).toBe(log[2]);
    expect(next[1].text).toContain('审批已应答');
    expect(next[1].text).not.toContain('等待审批');
    expect(next[1].approvalId).toBeUndefined();
    expect(log[1].text).toContain('等待审批');
    expect(t).toHaveBeenCalledWith('审批已应答：{title}（{response}）。', { title: '跑测试', response: 'allow' });
  });

  it('② 未知 id 不变；重复结算不再追加或改写', () => {
    const log: Msg[] = [
      { role: 'agent', text: '等待审批：写文件', approvalId: 'approval-a', approvalTitle: '写文件' },
    ];
    expect(settleApprovalMessage(log, { approvalId: 'missing', response: 'allow' })).toBe(log);
    const once = settleApprovalMessage(log, { approvalId: 'approval-a', response: 'allow' });
    expect(once).toHaveLength(1);
    expect(settleApprovalMessage(once, { approvalId: 'approval-a', response: 'allow' })).toBe(once);
    expect(settleApprovalMessage(once, { approvalId: 'approval-a', response: 'deny' })).toBe(once);
  });
});

describe('R513：ChatPanel 工具消息流（默认紧凑卡＋配对收口）', () => {
  it('① tool_use 与 shell 按 toolCallId 原位配对；同命令并发不串卡', () => {
    const log = applyChatToolEvent([], { sessionId: 's', type: 'tool_use', tool: 'shell', command: 'pnpm test', toolCallId: 'a' });
    const two = applyChatToolEvent(log, { sessionId: 's', type: 'tool_use', tool: 'shell', command: 'pnpm test', toolCallId: 'b' });
    const done = applyChatToolEvent(two, { sessionId: 's', type: 'shell', command: 'pnpm test', stdout: 'A', exitCode: 0, toolCallId: 'b' });
    expect(done.map((m) => m.pending)).toEqual([true, false]);
    expect(done[0].toolCallId).toBe('a');
    expect(done[1].result?.stdout).toBe('A');
  });

  it('② 无 id 的旧 shell 按命令回填；无 id 的 file_edit 自成完成卡', () => {
    const pending = applyChatToolEvent([], { sessionId: 's', type: 'tool_use', tool: 'shell', command: 'pwd' });
    const shell = applyChatToolEvent(pending, { sessionId: 's', type: 'shell', command: 'pwd', stdout: '/tmp', exitCode: 0 });
    expect(shell).toHaveLength(1);
    expect(shell[0].pending).toBe(false);
    expect(shell[0].result?.stdout).toBe('/tmp');
    const edit = applyChatToolEvent(shell, { sessionId: 's', type: 'file_edit', path: 'main.v', content: 'module', old: '' });
    expect(edit).toHaveLength(2);
    expect(edit[1].toolName).toBe('file_edit');
    expect(edit[1].pending).toBe(false);
  });

  it('③ 轮终把没有结果的工具卡收口，不再永久运行中', () => {
    const pending = applyChatToolEvent([], { sessionId: 's', type: 'tool_use', tool: 'shell', command: 'ls' });
    const settled = settlePendingChatTools(pending);
    expect(settled[0].pending).toBe(false);
    expect(settled[0].result?.why).toContain('这一轮在结果回来前就结束了');
    expect(settled[0].result?.incomplete).toBe(true);
    expect(pending[0].pending).toBe(true);
  });
});

describe('R513：ChatPanel 接线（F21 停止/卸载＋F22 对表补盲）——源码钉', () => {
  const chat = read('src/canvas/ChatPanel.tsx');
  const chatCode = stripComments(chat);

  it('④ F21 停止柄：AbortController 每轮新起＋signal 进 host.run 第 4 参，身份登记进共享停止机', () => {
    expect(chatCode, '在飞轮停止柄（每轮新起——finally 清场）').toContain('useRef<AbortController | null>(null)');
    expect(chatCode, '显式附件快照进 context；无附件仍缺席（⛔ 带空壳）').toContain("const context = attachments.length > 0 ? { focus: null, tree: null, refs: attachments } : undefined;");
    expect(chatCode, 'abortSignal 进 host.run 第 4 参（旧形不传＝停止/卸载只能等轮终）').toContain('}, context, ctl.signal);');
    expect(chatCode, '每轮 signal 登记到共享停止机').toContain('agentStop.controller.track(ctl.signal)');
    expect(chatCode, 'host.run 同步建档后补取 sessionId').toContain('agentStop.controller.updateSession(ctl.signal)');
    expect(chatCode, '轮终清柄（⛔ 上一轮的停止柄被下一轮误 abort）').toContain('runCtlRef.current = null');
    expect(chatCode, '轮终释放 signal，但保留未确认 session 供重试').toContain('agentStop.controller.release(ctl.signal)');
  });

  it('⑤ F21 停止钮只取消本地流；卸载、回执解释与重试归共享 hook', () => {
    expect(chatCode, '两张脸共用停止状态机').toContain("from '../app/useAgentStop'");
    expect(chatCode, '本脸不再复制 desktopAgentAbort 三态解释').not.toContain('desktopAgentAbort');
    expect(chatCode, '停止钮接线').toContain("onClick={() => { if (agentStop.state.phase !== 'confirming') void stopRun(); }}");
    expect(chatCode, '停止钮文案＝⏹ 停止（AIPanel 停止钮同键）').toContain('⏹ {t(\'停止\')}');
    expect(chatCode, '点击停止＝本地 abort，真杀由共享监听器发').toContain('runCtlRef.current?.abort()');
  });

  it('⑥ F21 killed 才显示已停止；未确认明确上屏且重试同一 controller', () => {
    expect(chatCode, '先等共享回执，再决定收场脸').toContain('const outcome = await agentStop.controller.result()');
    expect(chatCode, '只有 killed 才落已停止行').toContain("if (outcome === 'killed')");
    expect(chatCode, '停了不是失败了：⏹ 已停止行（AIPanel 徽章同句同键）').toContain('⏹ ${t(\'已停止\')}');
    expect(chatCode, '未确认明确上屏').toContain('t(AGENT_STOP_UNCONFIRMED)');
    expect(chatCode, '保留重试停止动作').toContain('t(AGENT_STOP_RETRY)');
    expect(chatCode, '重试同一 session 的共享出口').toContain('agentStop.controller.stop()');
    expect(chatCode, '确认中不假装结束').toContain('t(AGENT_STOP_CONFIRMING)');
  });

  it('⑥b 停止确认/未确认期间禁止重发（UI 与 send 入口两道闸）', () => {
    expect(chatCode, '发送入口同步问共享状态机').toContain('!agentStop.controller.canSend()');
    expect(chatCode, '运行中停止柄也是同步并发闸').toContain('runCtlRef.current');
    expect(chatCode, '输入框确认期只读').toContain('readOnly={busy || !agentStop.controller.canSend()}');
    expect(chatCode, '发送钮确认期 aria-disabled').toContain('aria-disabled={busy || !agentStop.controller.canSend() || undefined}');
  });

  it('⑦ F22 cast 用 AgentBackend 真型（旧字面量缺 opencode 退役——名册有、类型没有＝说谎的窄化）', () => {
    expect(chatCode, 'cast＝AgentBackend 真型；换后端不带旧连接/权限').toContain('configure(id as AgentBackend, { model: null, apiKey: null, baseUrl: null, permissionMode: null })');
    expect(chatCode, '旧字面量窄化退役（缺 opencode 那颗）').not.toContain("'mock' | 'aider' | 'claude'");
  });

  it('⑧ F22 tool_use/shell/file_edit 同归结构化工具流；approval/done/error 仍吃共用件＋flush 不丢字', () => {
    expect(chatCode, '三型工具事件同归共享配对纯函数').toContain("e.type === 'tool_use' || e.type === 'shell' || e.type === 'file_edit'");
    expect(chatCode, '工具事件落结构化消息').toContain('setLog((l) => applyChatToolEvent(l, e))');
    expect(chatCode, 'approval 分支吃共用件（指路句主人＝agentEventLines）').toContain('text: approvalPointerLine(e)');
    expect(chatCode, 'done 分支吃共用件（失败脸判据主人＝agentEventLines）').toContain('const line = doneFailureLine(e)');
    expect(chatCode, 'error 分支吃共用件（兜底句主人＝agentEventLines——旧形 ⚠ undefined）').toContain('text: errorLine(e)');
    expect(chatCode, '⛔ 内联抄句回潮（两脸各自抄＝下一处分叉）').not.toContain('等待审批：{title}');
    expect(chatCode, '顺刀：流内增量落账（旧形工具边界 buf=\'\' 直接丢字）').toContain('if (buf) { setLog((l) => [...l, { role: \'agent\', text: buf, speaker: runSpeaker }]); setStream(\'\'); }');
  });

  it('⑧b F9 审批事件记录 id/标题；订阅结算并走纯函数原位更新', () => {
    expect(chatCode, '审批结算广播真源接线').toContain("from '../lib/host/approvalClient'");
    expect(chatCode, 'opencode 审批行带命名空间 id（与内联收件箱同票）').toContain("approvalId: 'oc-' + e.approvalId");
    expect(chatCode, '审批行带标题（结算句不丢上下文）').toContain("approvalTitle: e.title ?? e.tool ?? ''");
    expect(chatCode, '每轮订阅结算').toContain('const offApprovalSettled = onApprovalSettled(');
    expect(chatCode, '结算只走匹配纯函数（⛔ append 第二条）').toContain('setLog((l) => settleApprovalMessage(l, info))');
  });

  it('⑧c F9 轮终与卸载都退订（⛔ 关窗后回调仍改已死面板）', () => {
    expect((chatCode.match(/offApprovalSettledRef\.current\?\.\(\);/g) ?? []).length,
      '两处退订＝轮终收口＋组件卸载').toBe(2);
  });

  it('⑧d 工具消息用共享紧凑卡；轮终收口在途工具；长会话可回到底部', () => {
    expect(chatCode, '共享工具卡 import').toContain("from '../app/AgentToolCard'");
    expect(chatCode, '工具消息不再降级成纯文本').toContain('<AgentToolCard');
    expect(chatCode, '结果与运行态进共享卡').toContain('result={m.result}');
    expect(chatCode, '轮终收口在途工具').toContain('setLog((l) => settlePendingChatTools(l))');
    expect(chatCode, '离开底部后出现回到底部').toContain('data-chat-follow-latest');
    expect(chatCode, '回到底部恢复跟随').toContain('setFollowing(true)');
  });

  it('⑪ 独立画布临时会话说明常驻且指向工作台 AI 面板', () => {
    expect(chatCode, '入口说明有稳定锚').toContain('data-chat-transient-note');
    expect(chatCode, '关闭即清空与历史/完整工具审阅边界说清').toContain('临时会话：关闭后清空；需要保存历史与完整工具审阅，请使用工作台 AI 面板。');
    expect(chatCode.indexOf('data-chat-transient-note'), '说明在日志滚动区之上，不随消息滚走')
      .toBeLessThan(chatCode.indexOf('ref={scrollRef}'));
  });

  it('⑨ i18n：新键进 en 表（本批咬合——完备性闸之外再加一道）', () => {
    const en = read('src/i18n/en.ts');
    expect(en, '调用工具键在场（tool_use 分支的句子主人）').toContain("'调用工具 {tool}…': 'Calling tool {tool}…'");
  });
});

describe('R513：AIPanel 三臂改接共用件（F22——句子搬家非语义变更；零回归靠 aiPanelDoneFace/aiPanelMisc 行为级尺在跑）', () => {
  const ai = read('src/app/AIPanel.tsx');
  const aiCode = stripComments(ai);

  it('⑩ approval/done 两臂句子主人＝agentEventLines（error 臂改口钉归 aiPanelPolish ①——一钉一主）', () => {
    expect(aiCode, '共用件 import 在场').toContain("from './agentEventLines'");
    expect(aiCode, 'approval 臂吃共用件（⛔ 内联抄句）').toContain('text: approvalPointerLine(e)');
    expect(aiCode, 'done 臂吃共用件（判据同搬家）').toContain('const line = doneFailureLine(e)');
    expect(aiCode, 'AIPanel 不再内联指路句（两脸一份真源）').not.toContain('等待审批：{title}');
  });
});
