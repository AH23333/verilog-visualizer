// F2 之后补的护栏②尺（用户拍板三护栏之二「两壳同一份事件形状」）：
// **生产侧 emit 进 agent 事件流的 type 词 ⊆ 前端词表**（AgentEventType），且词表十颗颗颗有产出点。
// 旧形状：agent.rs 头注手抄一份词表（缺 approval/rewound＝过期）而无人量——F1 的 done 新键（usage/costUsd）
// 在词表外裸奔一天才想起来补。本尺把「词表⇄生产产出」钉成双向：词表外产出＝红；词表里某颗再无产出点＝红。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8');
const MCP_TRANSPORT_TYPE = /('verilog-visualizer':\s*\{\s*)type:\s*'local'/;
const scrubMcpTransport = (src: string) => {
  const matches = src.match(new RegExp(MCP_TRANSPORT_TYPE.source, 'g'));
  expect(matches, 'sidecar MCP transport 锚必须恰好一颗').toHaveLength(1);
  // transport 注脚也写着 `type:'local'`；注释不是产出点，扫描前只去 sidecar 的整行注释。
  return src.replace(MCP_TRANSPORT_TYPE, (_match, prefix: string) => `${prefix}type: '<transport>'`)
    .replace(/^[ \t]*\/\/.*$/gm, '');
};

// 生产侧 agent 事件的五处产地（桌面 Rust：claude/aider/mock 臂＋MCP 上屏＋opencode 转发臂；JS：mock 脚本＋opencode 侧车）
const PRODUCERS = [
  'src-tauri/src/agent.rs',
  'src-tauri/src/mcpserver.rs',
  'src-tauri/src/agent_oc.rs',
  'extension/scripts/mock-agent.mjs',
  'sidecar/opencode-agent.mjs',
];
// JSON Schema 的 type 词（schema 构造里的合法键值——⛔ 当事件型吃）
const JSON_SCHEMA_TYPES = new Set(['object', 'string', 'number', 'boolean', 'array', 'integer', 'null']);
// 侧车/宿主控制帧（产出但不进 AgentEvent 流）：ready 握手、停止回执、审批销账，以及
// approvalClient 直接消费的审批回执两帧（approval-settled / approval-reply-failed）。
// 后两帧由 Rust should_forward 原样上屏，但消费者是 approvalClient 的 window message
// 监听，不是 agentHost 的 AgentEvent 词表——登记在案，⛔ 当事件词表外逃。
const INTERNAL_ONLY = new Set(['ready', 'session-ready', 'abort-ack', 'abort-failed', 'permission-settled', 'approval-settled', 'approval-reply-failed']);
// 注：sidecar 另有 kebab-case 内部信号（如 R13 的 permission-settled——结算销账信号）——主循环
// 拦下销账后 continue，⛔ 进 emit；本扫描也会扫连字符，内部信号仍须登记在 INTERNAL_ONLY。

describe('agent 事件形状＝前端词表一份主人（F1/F2 护栏②）', () => {
  const host = read('src/lib/host/agentHost.ts');
  const typeBlock = host.match(/export type AgentEventType =([\s\S]*?);/)?.[1] ?? '';
  const vocab = [...typeBlock.matchAll(/'([a-z_-]+)'/g)].map((m) => m[1]);
  const fields = [...(host.match(/export interface AgentEvent \{([\s\S]*?)\n\}/)?.[1] ?? '').matchAll(/^\s*(\w+)\??:/gm)].map((m) => m[1]);

  it('词表读出十颗在册（尺聋守卫＋名册账）', () => {
    expect(vocab.sort(), 'AgentEventType 成员集').toEqual(['approval', 'branched', 'done', 'error', 'file_edit', 'rewound', 'session-bound', 'shell', 'text', 'tool_use']);
    expect(fields, 'AgentEvent 字段集读出').toEqual(expect.arrayContaining(['sessionId', 'localThreadId', 'ocSessionId']));
  });

  it('侧车 MCP 的 local 只拭 transport 属性，无关同名 type 原样保留', () => {
    const unrelated = "const x = { type: 'local' }";
    const scrubbed = scrubMcpTransport(`${read('sidecar/opencode-agent.mjs')}\n${unrelated}`);
    expect(scrubbed).toContain("type: '<transport>'");
    expect(scrubbed.match(new RegExp(MCP_TRANSPORT_TYPE.source, 'g'))).toBeNull();
    expect(scrubbed.endsWith(unrelated), '无关对象的 type: local 被误擦了').toBe(true);
  });

  it('生产侧 emit 的 type ⊆ 词表（词表外产出＝前端静默吃不到＝红）', () => {
    const produced = new Set<string>();
    for (const f of PRODUCERS) {
      // ⛔ 吃测试段：`#[cfg(test)] mod tests` 起全丢（样例帧串会把「输入词表」混进产出集）
      let src = read(f);
      const cut = src.search(/\n(?:#\[cfg\(test\)\]\s*\n)?(?:pub\s+)?mod\s+tests/);
      if (cut >= 0) src = src.slice(0, cut);
      if (f === 'sidecar/opencode-agent.mjs') src = scrubMcpTransport(src);
      for (const m of src.matchAll(/"type":\s*"([a-z_-]+)"/g)) {
        const t = m[1];
        if (JSON_SCHEMA_TYPES.has(t) || INTERNAL_ONLY.has(t)) continue;
        produced.add(t);
      }
      // JS 侧（mock/opencode 侧车）：单引号形同吃
      for (const m of src.matchAll(/type:\s*'([a-z_-]+)'/g)) {
        const t = m[1];
        if (JSON_SCHEMA_TYPES.has(t) || INTERNAL_ONLY.has(t)) continue;
        produced.add(t);
      }
    }
    expect(produced.size, '五颗产地读出产出型（尺聋守卫）').toBeGreaterThanOrEqual(10);
    for (const t of produced) {
      expect(vocab, `${t}：生产侧产出而词表外（新事件型先进 agentHost.ts 词表——两壳同一份形状）`).toContain(t);
    }
    // 反向：词表十颗颗颗有产出点（某颗再无产出＝词表养了死词——死词＝ agent 发不出它而前端留着渲染支）
    for (const v of vocab) {
      expect(produced, `${v}：词表在册但生产侧零产出（死词——摘掉词或补产出点）`).toContain(v);
    }
  });

  it('F1 纯加法两键（done 的 usage/costUsd）在词表在册；tool_use 事件的 tool/command 两键在册（AIPanel 卡吃这两颗）', () => {
    expect(fields, 'F1 done 的 usage 键').toContain('usage');
    expect(fields, 'F1 done 的 costUsd 键').toContain('costUsd');
    expect(fields, 'tool_use 的 tool 键').toContain('tool');
    expect(fields, 'tool_use 的 command 键').toContain('command');
  });
});
