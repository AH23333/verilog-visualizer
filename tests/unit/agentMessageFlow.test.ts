import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../../src/i18n', () => ({ t: vi.fn((key: string) => key) }));
vi.mock('../../src/lib/host/approvalClient', () => ({
  claimApprovalSurface: vi.fn(),
  onApprovalSettled: () => () => {},
  subscribeInlineApprovals: () => () => {},
  getInlineApprovalSnapshot: () => [],
  subscribeApprovalSurface: () => () => {},
  getApprovalSurfaceSnapshot: () => 'chatpanel',
}));

import { AgentToolCard } from '../../src/app/AgentToolCard';
import { applyChatToolEvent, settlePendingChatTools, type Msg } from '../../src/canvas/ChatPanel';
import type { AgentEvent } from '../../src/lib/host/agentHost';

const event = (value: Partial<AgentEvent> & Pick<AgentEvent, 'type'>): AgentEvent => ({ sessionId: 's', ...value });

describe('Agent 消息流：工具卡默认紧凑', () => {
  it('默认只渲染单行摘要，完整输出不挂载', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'shell',
      args: { command: 'pnpm test' },
      result: { stdout: 'FULL-OUTPUT-MUST-NOT-RENDER', exitCode: 0 },
    }));
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('data-workbench-ai-expand');
    expect(html).toContain('pnpm test');
    expect(html).toContain('已完成');
    expect(html).not.toContain('FULL-OUTPUT-MUST-NOT-RENDER');
    expect(html).not.toContain('data-workbench-ai-tool-detail');
  });
});

describe('Agent 消息流：MCP 工具卡不重复工具名', () => {
  it('command 等于工具名时只渲染一次（标签 + data 属性），不再当摘要回显第二遍', () => {
    const name = 'compile.compileAndShow';
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: name,
      args: { command: name },
      result: { stdout: 'graph-ok', exitCode: 0 },
    }));
    // 去重生效：name 出现在 data-workbench-ai-tool、标签 span 文本、标签 title（R579：长工具名要截断
    // 就得给全文兜底）各一次＝3；若回归（摘要再回显一遍）会变成 5（多出摘要文本 + 摘要 title）。
    expect(html.split(name).length - 1).toBe(3);
    expect(html.split(`title="${name}"`).length - 1, '全文 title 只许标签那一份；摘要再回显一遍＝同一颗名念两次').toBe(1);
  });

  it('普通命令卡仍显示命令摘要，不被去重误伤', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'shell',
      args: { command: 'ls -la' },
      result: { stdout: 'x', exitCode: 0 },
    }));
    expect(html).toContain('执行命令');
    expect(html).toContain('ls -la');
  });
});

describe('Agent 消息流：ChatPanel 工具事件配对', () => {
  it('toolCallId 回填对应在途卡，结果与 pending 状态同时落地', () => {
    const pending = applyChatToolEvent([], event({ type: 'tool_use', tool: 'bash', toolCallId: 'c1', command: 'make' }));
    const done = applyChatToolEvent(pending, event({ type: 'shell', toolCallId: 'c1', command: 'make', stdout: 'ok', exitCode: 0 }));
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ kind: 'tool', toolName: 'shell', pending: false, result: { stdout: 'ok', exitCode: 0 } });
  });

  it('同命令并发按 id 分开，绝不互相收口', () => {
    let log = applyChatToolEvent([], event({ type: 'tool_use', tool: 'bash', toolCallId: 'a', command: 'make' }));
    log = applyChatToolEvent(log, event({ type: 'tool_use', tool: 'bash', toolCallId: 'b', command: 'make' }));
    log = applyChatToolEvent(log, event({ type: 'shell', toolCallId: 'b', command: 'make', stdout: 'B', exitCode: 0 }));
    expect(log[0].pending).toBe(true);
    expect(log[1].result?.stdout).toBe('B');
  });

  it('旧 mock/Claude 无 id shell 才按命令回填', () => {
    const pending = applyChatToolEvent([], event({ type: 'tool_use', tool: 'bash', command: 'make test' }));
    const done = applyChatToolEvent(pending, event({ type: 'shell', command: 'make test', stdout: 'ok', exitCode: 0 }));
    expect(done).toHaveLength(1);
    expect(done[0].pending).toBe(false);
  });

  it('file_edit 带 id 时回填并带上全文/旧文', () => {
    const pending = applyChatToolEvent([], event({ type: 'tool_use', tool: 'edit', toolCallId: 'e1' }));
    const done = applyChatToolEvent(pending, event({ type: 'file_edit', toolCallId: 'e1', path: 'top.v', old: 'old', content: 'new' }));
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ toolName: 'file_edit', path: 'top.v', pending: false, result: { old: 'old', content: 'new' } });
  });

  it('轮终无结果的在途卡就地收口，不再永远运行中', () => {
    const log: Msg[] = [{ role: 'agent', kind: 'tool', text: '', toolName: 'bash', pending: true }];
    const done = settlePendingChatTools(log);
    expect(done[0].pending).toBe(false);
    expect(done[0].result?.why).toBe('这一轮在结果回来前就结束了。');
    expect(log[0].pending).toBe(true);
  });
});

/**
 * R579 口径备忘（真窗量工具卡面实锤）：MCP 桥把桌面工具面收成三颗门面工具，流里那颗工具的
 * toolName 恒是 `verilog-visualizer_tools_call`，而同一轮审批卡念的是 `fs.writeTextFile`——
 * 这件事的**唯一主人是 sidecar 的 summarizeToolInput**（事件的 `command` 字段在那里换成
 * 「内层真名 → 关键实参」；钉在 tests/unit/opencodeBridge.test.ts）。卡面⛔ 再解一遍套娃：
 * 两处各解一次＝早晚分家（#139 两份名册同款教训）。卡面只保证窄栏里念得出、裁不掉（见上面两颗去重钉）。
 */

/**
 * R579（真窗 320 宽面板量出来的三张卡）：
 * ① MCP 颗（`…_tools_call`／`…_tools_list`）与编辑颗都不是进程，事件面那颗 exitCode 是翻译层的
 *    成败标志——卡面念「已完成 退出码 0」＝让用户以为面板里跑过一条命令；
 * ② opencode 的 `invalid`（模型点了颗不存在的工具）是上游字段名，直接上屏＝黑话；
 * ③ shell 族那两颗照旧念码（⛔ 为了整齐把真信息一起砍掉）。
 */
describe('Agent 工具卡：⛔ 把非进程的颗念成跑过命令（R579）', () => {
  const card = (toolName: string, result: unknown) =>
    renderToStaticMarkup(createElement(AgentToolCard, { toolName, args: {}, result }));

  it('MCP 门面颗 ⇒ ⛔ 念退出码，成败交给状态 chip', () => {
    const html = card('verilog-visualizer_tools_call', { stdout: 'ok', stderr: '', exitCode: 0 });
    expect(html, '非 shell 颗的 0/1 是成败标志，不是进程码').not.toContain('退出码');
    expect(html).toContain('已完成');
    expect(card('verilog-visualizer_tools_call', { stdout: '', stderr: 'nope', exitCode: 1 })).toContain('失败');
  });

  it('invalid ⇒ 念人话，data 属性留着上游那颗名', () => {
    const html = card('invalid', { stdout: '', stderr: 'Tool not found: foo', exitCode: 1 });
    expect(html).toContain('调用了不存在的工具');
    expect(html, '钩子面⛔ 跟着改（台架与测试按上游名认这颗）').toContain('data-workbench-ai-tool="invalid"');
  });

  it('shell／bash ⇒ 退出码照念（真进程的码是有效信息）', () => {
    // 注：静态渲染面 `t` 不做插值（桩里 `{n}` 原样），所以这颗钉只判「码那一格在不在」。
    expect(card('bash', { stdout: '', stderr: '', exitCode: 2 })).toContain('退出码');
    expect(card('shell', { stdout: 'x', stderr: '', exitCode: 0 })).toContain('退出码');
  });
});
