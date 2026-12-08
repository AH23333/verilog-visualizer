#!/usr/bin/env node
// 最小闭环演示 agent：流式吐 NDJSON 事件。
// 用法：node mock-agent.mjs "<prompt>" "<cwd>"
// 事件形状见 src/lib/host/agentHost.ts 的 AgentEvent（这里只发它认得的字段）。
const prompt = process.argv[2] || '（空）';
const cwd = process.argv[3] || '.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const emit = (obj) => process.stdout.write(JSON.stringify(obj) + '\n');

(async () => {
  await sleep(150);
  emit({ type: 'text', text: `收到你的请求：「${prompt}」\n正在分析当前工程（${cwd}）…\n` });
  await sleep(250);
  emit({ type: 'tool_use', tool: 'shell', command: 'iverilog -o tb counter_tb.v counter.v' });
  await sleep(200);
  emit({ type: 'shell', command: 'iverilog -o tb counter_tb.v counter.v', stdout: 'counter_tb.v: OK\ncounter.v: OK\n', exitCode: 0 });
  await sleep(200);
  // R391：diff 预览卡要真旧文——mock 自备「编辑前」counter.v（演示场景里新旧都归 mock 一样诚实）。
  const oldCounter = "module counter(\n  input wire clk,\n  input wire rst_n,\n  output reg [7:0] count\n);\nalways @(posedge clk or negedge rst_n) begin\n  if (!rst_n) count <= 8'd0;\n  else count <= count + 8'd1;\nend\nendmodule\n";
  emit({ type: 'file_edit', path: 'counter.v', old: oldCounter, content: '// 已按建议优化（示例）\nmodule counter(...);\nendmodule\n' });
  await sleep(200);
  emit({ type: 'text', text: '已生成并仿真 counter.v，波形可在画布波形面板查看。\n' });
  await sleep(150);
  emit({ type: 'done', exitCode: 0 });
})();
