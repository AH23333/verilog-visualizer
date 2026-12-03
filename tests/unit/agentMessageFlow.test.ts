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
import { applyChatApproval, applyChatInlineApproval, applyChatToolEvent, settleApprovalMessage, settlePendingChatTools, type Msg } from '../../src/canvas/ChatPanel';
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

describe('Agent 工具卡：MCP 门面折叠标题显示真实子工具（#121）', () => {
  it('门面名与写工具不再把内部 id 念给用户', () => {
    const list = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'verilog-visualizer_tools_list',
      args: { command: 'verilog-visualizer_tools_list' },
      result: { stdout: '', exitCode: 0 },
    }));
    expect(list).toContain('title="查看可用工具">查看可用工具</span>');
    expect(list).not.toContain('verilog-visualizer_tools_list</span>');
    expect(list).not.toContain('展开全文');

    const write = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'verilog-visualizer_tools_call',
      args: { command: 'fs.writeTextFile → counter.v' },
      result: { stdout: 'ok', exitCode: 0 },
    }));
    expect(write).toContain('title="写入文件">写入文件</span>');
    expect(write).not.toContain('fs.writeTextFile</span>');

    const direct = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'write_file',
      args: { path: 'counter.v' },
      result: { stdout: 'ok', exitCode: 0 },
    }));
    expect(direct).toContain('title="写入文件">写入文件</span>');
  });

  it('有真输出才挂展开入口，且工具列表卡不在详情里复读内部 id', () => {
    const withOutput = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'verilog-visualizer_tools_list',
      args: { command: 'verilog-visualizer_tools_list' },
      result: { stdout: '[{"name":"fs.writeTextFile"}]', exitCode: 0 },
    }));
    expect(withOutput).toContain('展开全文');
    expect(withOutput).not.toContain('$ verilog-visualizer_tools_list');

    const plain = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'verilog-visualizer_tools_list',
      args: { command: 'verilog-visualizer_tools_list' },
      result: { stdout: '', exitCode: 0 },
    }));
    expect(plain, '没内容的行不再是一颗可 Tab 的死按钮').toContain('role="presentation"');
    expect(plain).toContain('tabindex="-1"');
    expect(plain).not.toContain('aria-expanded');
  });

  it.each(['tools_call', 'verilog-visualizer_tools_call'])('%s 用内层工具名作标题、只把实参留在摘要，data 属性保留门面名', (toolName) => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName,
      args: { command: 'graph.drc →   --json  ' },
      result: { stdout: 'graph-ok', exitCode: 0 },
    }));
    expect(html).toContain(`data-workbench-ai-tool="${toolName}"`);
    expect(html).toContain('title="graph.drc">graph.drc</span>');
    expect(html).toContain('title="--json">--json</span>');
    expect(html).not.toContain(`title="${toolName}"`);
    expect(html).not.toContain('graph.drc →');
  });

  it('内层工具名沿用 toolLabel 本地化', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'verilog-visualizer_tools_call',
      args: { command: 'read → top.v' },
      result: { stdout: 'ok', exitCode: 0 },
    }));
    expect(html).toContain('title="读取文件">读取文件</span>');
    expect(html).toContain('title="top.v">top.v</span>');
    expect(html).not.toContain('title="read"');
  });

  it('门面内层文件颗/命令颗沿用内层图标与退出码（⛔ 标题说写入文件、图标还是扳手）', () => {
    const file = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'verilog-visualizer_tools_call',
      args: { command: 'fs.writeTextFile → counter.v' },
      result: { stdout: 'ok', exitCode: 0 },
    }));
    expect(file).toContain('title="写入文件">写入文件</span>');
    expect(file).toContain('codicon-file-code');
    expect(file).not.toContain('codicon-tools');

    const shell = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'verilog-visualizer_tools_call',
      args: { command: 'sys.exec → ls' },
      result: { stdout: 'x', exitCode: 0 },
    }));
    expect(shell).toContain('title="执行命令">执行命令</span>');
    expect(shell).toContain('codicon-terminal');
    expect(shell).toContain('退出码');
  });

  it.each(['host.copyToSandbox', 'sys.listTools', 'sim.reset'])('%s 无关键实参时仍用内层工具名作标题', (command) => {
    const toolName = 'verilog-visualizer_tools_call';
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName,
      args: { command },
      result: { stdout: 'ok', exitCode: 0 },
    }));
    expect(html).toContain(`data-workbench-ai-tool="${toolName}"`);
    expect(html).toContain(`title="${command}">${command}</span>`);
    expect(html).not.toContain(`title="${toolName}"`);
  });

  it.each([
    ['内层工具名为空', '   → --json'],
    ['不是工具名形状', 'not a tool name'],
  ])('%s 时 MCP 门面念人话标题、摘要保留原实参', (_case, command) => {
    const toolName = 'verilog-visualizer_tools_call';
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName,
      args: { command },
      result: { stdout: 'ok', exitCode: 0 },
    }));
    expect(html).toContain('title="调用工具">调用工具</span>');
    expect(html).toContain(`title="${command}">${command}</span>`);
  });

  it('非 tools_call 门面不拆解命令摘要', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'compile.compileAndShow',
      args: { command: 'graph.drc → --json' },
      result: { via: 'path' },
    }));
    expect(html).toContain('title="compile.compileAndShow">compile.compileAndShow</span>');
    expect(html).toContain('title="graph.drc → --json">graph.drc → --json</span>');
  });
});

describe('Agent 工具卡：审批中的真状态', () => {
  it('已有结果但审批未应答时显示待审批，不谎称已完成或失败', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'circuits.editGraph',
      args: { path: 'counter4/counter4_sandbox.djs' },
      result: { stdout: 'approval requested', exitCode: 1 },
      isAwaitingApproval: true,
    }));
    expect(html).toContain('data-workbench-ai-tool-state="waiting-approval"');
    expect(html).toContain('待审批');
    expect(html).not.toContain('已完成');
    expect(html).not.toContain('失败');
  });
});

describe('Agent 工具卡：只开画布不谎称编译完成', () => {
  it('compile.compileAndShow 的成功回包显示已打开编译画布，不显示笼统已完成', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'compile.compileAndShow',
      args: { command: 'compile.compileAndShow → p117-soak/bitmix.v' },
      result: { via: 'path' },
    }));
    expect(html).toContain('data-workbench-ai-tool-state="done"');
    expect(html).toContain('已打开编译画布');
    expect(html).not.toContain('已完成');
  });

  it('MCP 门面卡按 via:path 回包语义显示已打开编译画布', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'verilog-visualizer_tools_call',
      args: { command: 'compile.compileAndShow → p117-soak/bitmix.v' },
      result: { stdout: '{"via":"path"}', stderr: '', exitCode: 0 },
    }));
    expect(html).toContain('已打开编译画布');
    expect(html).not.toContain('已完成');
  });

  it.each([
    ['运行中', { isPreliminary: true }, '运行中…'],
    ['失败', { result: { via: 'path', exitCode: 1 } }, '失败'],
    ['待审批', { result: { via: 'path', exitCode: 0 }, isAwaitingApproval: true }, '待审批'],
  ])('%s 状态优先于已打开编译画布', (_name, extra, expected) => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'compile.compileAndShow',
      args: { command: 'compile.compileAndShow → top.v' },
      ...extra,
    }));
    expect(html).toContain(expected);
    expect(html).not.toContain('已打开编译画布');
  });
});

describe('Agent 工具卡：轮终未回结果不谎称已完成', () => {
  it('incomplete 结果渲染未完成状态', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'shell',
      args: { command: 'make' },
      result: { why: '这一轮在结果回来前就结束了。', incomplete: true },
    }));
    expect(html).toContain('data-workbench-ai-tool-state="incomplete"');
    expect(html).toContain('未完成');
    expect(html).not.toContain('已完成');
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

  it('审批只挂到本轮对应工具；结算后解除，且不会被轮终收口吞成已完成', () => {
    let log = applyChatToolEvent([], event({ type: 'tool_use', tool: 'verilog-visualizer_tools_call', command: 'circuits.editGraph → counter4/counter4_sandbox.djs', toolCallId: 'c1' }));
    log = applyChatToolEvent(log, event({ type: 'shell', command: 'circuits.editGraph → counter4/counter4_sandbox.djs', stdout: 'approval requested', exitCode: 1, toolCallId: 'c1' }));
    log = applyChatApproval(log, event({ type: 'approval', approvalId: 'a1', tool: 'circuits.editGraph' }));
    expect(log[0]).toMatchObject({ toolCallId: 'c1', isAwaitingApproval: true, approvalId: 'oc-a1', pending: false });
    expect(settlePendingChatTools(log)[0]?.isAwaitingApproval, '审批还在等时不能折成完成卡').toBe(true);
    const settled = settleApprovalMessage(log, { approvalId: 'oc-a1', response: 'once' });
    expect(settled[0]).toMatchObject({ toolCallId: 'c1', isAwaitingApproval: false, approvalId: 'oc-a1' });
  });

  it('MCP 宿主审批用原始 id 配对，不套 OpenCode 的 oc- 前缀', () => {
    let log = applyChatToolEvent([], event({ type: 'tool_use', tool: 'verilog-visualizer_tools_call', command: 'circuits.undoEdit → counter4/counter4_sandbox.djs', toolCallId: 'u1' }));
    log = applyChatToolEvent(log, event({ type: 'shell', command: 'circuits.undoEdit → counter4/counter4_sandbox.djs', stdout: 'approval requested', exitCode: 1, toolCallId: 'u1' }));
    log = applyChatInlineApproval(log, 'mcp-undo', 'circuits.undoEdit');
    expect(log[0]).toMatchObject({ toolCallId: 'u1', isAwaitingApproval: true, approvalId: 'mcp-undo' });
    expect(settleApprovalMessage(log, { approvalId: 'mcp-undo', response: 'allow' })[0]?.isAwaitingApproval).toBe(false);
  });

  it('轮终无结果的在途卡就地收口，不再永远运行中', () => {
    const log: Msg[] = [{ role: 'agent', kind: 'tool', text: '', toolName: 'bash', pending: true }];
    const done = settlePendingChatTools(log);
    expect(done[0].pending).toBe(false);
    expect(done[0].result?.why).toBe('这一轮在结果回来前就结束了。');
    expect(done[0].result?.incomplete).toBe(true);
    expect(log[0].pending).toBe(true);
  });
});

/**
 * R579 口径备忘（真窗量工具卡面实锤）：MCP 桥把桌面工具面收成三颗门面工具，流里那颗工具的
 * toolName 恒是 `verilog-visualizer_tools_call`，而同一轮审批卡念的是 `fs.writeTextFile`——
 * 事件的 `command` 字段由 sidecar 的 summarizeToolInput 换成「内层真名 → 关键实参」（钉在
 * tests/unit/opencodeBridge.test.ts）。卡面只消费这层展示：折叠标题用 toolLabel(inner)，摘要留实参；
 * data 属性与展开区仍保留原始门面名／command（#121）。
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

  it('shell／bash／sys.exec ⇒ 退出码照念（真进程的码是有效信息）', () => {
    // 注：静态渲染面 `t` 不做插值（桩里 `{n}` 原样），所以这颗钉只判「码那一格在不在」。
    expect(card('bash', { stdout: '', stderr: '', exitCode: 2 })).toContain('退出码');
    expect(card('shell', { stdout: 'x', stderr: '', exitCode: 0 })).toContain('退出码');
    expect(card('sys.exec', { stdout: 'x', stderr: '', exitCode: 0 })).toContain('退出码');
    expect(card('sys.exec', { stdout: 'x', stderr: '', exitCode: 0 })).toContain('codicon-terminal');
  });

  it('写文件／读文件族 ⇒ 文件图标，⛔ 挂工具扳手（与「写入文件」人话对齐）', () => {
    for (const name of [
      'write_file', 'fs.writeTextFile', 'fs.appendTextFile', 'fs.createFile', 'fs.createFolder',
      'fs.delete', 'fs.rename', 'fs.move', 'read', 'read_file', 'edit', 'write',
    ]) {
      const html = card(name, { path: 'a.v', content: 'module a; endmodule' });
      expect(html, `${name} 应是文件族`).toContain('codicon-file-code');
      expect(html, `${name} 不该再挂工具扳手`).not.toContain('codicon-tools');
    }
  });
});
