'use strict';

// P101／provider 替身（OpenAI 兼容端点双身）。跑法：node tests/p101-provider-double.cjs serve --out <json>
//
// 这颗是**结构探针**，⛔ 当真模型用：它把真实产品链（真 exe → 真 sidecar → 真 opencode serve →
// 真 MCP 桥 → 真审批）的 provider 那一头换成自己，为的是回答一个⛔ 靠真实模型回答不了的问题——
// **opencode 到底有没有把工具绑进请求体**（`tools` 数组在不在、名字对不对）。
// 真实模型臂（Bailu／GLM）另测另记，两臂的结论⛔ 混写。
//
// 记录面：每一发请求落一行到 --out 指的 jsonl（tools 有无、条数、工具名、tool_choice、消息尾），
// 剧本（steps.json）决定回什么：native tool_call / 纯文本。⛔ 任何密钥（这颗只吃替身 key）。

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const out = arg('--out') || path.join(ROOT, '.tmpbuild', 'p101-provider-double.jsonl');
const scriptFile = arg('--script') || path.join(ROOT, '.tmpbuild', 'p101-pd-script.json');
const portFile = arg('--port-file') || path.join(ROOT, '.tmpbuild', 'p101-pd-port.txt');

function arg(name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : null;
}

let shots = 0;
const script = fs.existsSync(scriptFile) ? JSON.parse(fs.readFileSync(scriptFile, 'utf8')) : [];
// R577 修：`--keep`＝不截档。首版每次 boot 都把 jsonl 清空，等于把上一臂的决定性证据
// （那颗 `hasTools:false`）自己抹了——台架⛔ 吃「重跑一次就有了」这种口径。默认仍清，显式保留才追写。
if (!args.includes('--keep')) fs.writeFileSync(out, '');

// R577 剧本吃法（多轮压测必需）：带 `match` 的条目按**这一发请求的消息体**里是否含该标记选中，
// 一次一发（用掉即销）；剧本里只要出现过 match，其余请求一律回中性文本。
// 为什么不能只按出场顺序 pop：opencode 除了正文那发，还会为会话标题另发一发（实测 msgs=1），
// 顺序 pop 会让副请求把真正要的 toolcall 步吃掉——台账就成了假形状。
const usedMatched = new Set();
function pickStep(parsed) {
  const hay = JSON.stringify(parsed?.messages ?? []);
  const hit = script.find((s) => s.match && !usedMatched.has(s.match) && hay.includes(s.match));
  if (hit) { usedMatched.add(hit.match); return hit; }
  if (script.some((s) => s.match)) return { kind: 'text', text: 'PD_SIDE_REQUEST' };
  return script[shots] || { kind: 'text', text: 'PD_SCRIPT_EXHAUSTED' };
}

function record(entry) {
  fs.appendFileSync(out, JSON.stringify(entry) + '\n');
}

function sse(res, chunks, done) {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  for (const chunk of chunks) res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  res.write(done ? 'data: [DONE]\n\n' : '');
  res.end();
}

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => { body += c; });
  req.on('end', () => {
    const url = req.url || '';
    if (url.endsWith('/models')) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ object: 'list', data: [{ id: 'probe-model', object: 'model' }] }));
      return;
    }
    let parsed = null;
    try { parsed = JSON.parse(body || '{}'); } catch { /* 原样记 */ }
    const tools = Array.isArray(parsed?.tools) ? parsed.tools : null;
    const step = pickStep(parsed);
    record({
      n: shots, url, stream: parsed?.stream === true, model: parsed?.model ?? null,
      hasTools: !!tools, toolCount: tools ? tools.length : 0,
      toolNames: tools ? tools.map((t) => t.function?.name ?? t.name ?? '?').slice(0, 40) : [],
      toolChoice: parsed?.tool_choice === undefined ? null : parsed.tool_choice,
      parallelToolCalls: parsed?.parallel_tool_calls === undefined ? null : parsed.parallel_tool_calls,
      messages: Array.isArray(parsed?.messages) ? parsed.messages.length : 0,
      lastRole: parsed?.messages?.at(-1)?.role ?? null,
      lastText: String(parsed?.messages?.at(-1)?.content ?? '').replace(/\s+/g, ' ').slice(0, 300),
      reply: step.kind,
    });
    shots++;

    if (step.kind === 'echo') {
      // 「结果回 AI 对话」的可称断言：把**这一发请求里最后一条工具回包**原样摘一句当正文回。
      // ⛔ 当真模型：它证明的是「产品真结果进了模型上下文并能被转述」，不是模型聪明。
      const msgs = Array.isArray(parsed?.messages) ? parsed.messages : [];
      const hit = [...msgs].reverse().find((m) => m.role === 'tool'
        || (step.contains && String(m.content ?? '').includes(step.contains)));
      const body = typeof hit?.content === 'string' ? hit.content : JSON.stringify(hit?.content ?? '');
      // 注：上面那发通用 record（含 hasTools/toolCount/lastText）已记过并 shots++，这里⛔ 重复记账。
      const text = `ECHO<${String(body).replace(/\s+/g, ' ').slice(0, step.max || 300)}>`;
      const chunk = (d, finish) => ({
        id: `pd-${shots}`, object: 'chat.completion.chunk', created: 1, model: parsed?.model || 'probe-model',
        choices: [{ index: 0, delta: d, finish_reason: finish || null }],
      });
      sse(res, [chunk({ role: 'assistant', content: text }), chunk({}, 'stop')], true);
      return;
    }

    if (step.kind === 'toolcall') {
      const id = `pd-call-${shots}`;
      const delta = {
        role: 'assistant',
        content: step.preamble || null,
        tool_calls: [{ id, type: 'function', index: 0, function: { name: step.name, arguments: JSON.stringify(step.args || {}) } }],
      };
      const chunk = (d, finish) => ({
        id: `pd-${shots}`, object: 'chat.completion.chunk', created: 1, model: parsed?.model || 'probe-model',
        choices: [{ index: 0, delta: d, finish_reason: finish || null }],
      });
      sse(res, [
        chunk({ role: 'assistant', content: d0(step.preamble) }),
        chunk(delta),
        chunk({}, 'tool_calls'),
      ], true);
      return;
    }
    const chunk = (d, finish) => ({
      id: `pd-${shots}`, object: 'chat.completion.chunk', created: 1, model: parsed?.model || 'probe-model',
      choices: [{ index: 0, delta: d, finish_reason: finish || null }],
    });
    sse(res, [chunk({ role: 'assistant', content: step.text || '' }), chunk({}, 'stop')], true);
  });
});

function d0(text) { return text || ''; }

// R577 修：这颗先前只吃 ephemeral 口（listen(0)），`--port` 被无声忽略——产品侧配置里写死的
// 12253 于是"连接被拒"，看着像断点其实是台架自伤。现在：给了 --port 就占那颗，占用则退回 0，
// 两种情况都把真口写进 --port-file（唯一权威，⛔ 让人猜）。
const wantPort = Number(arg('--port') || 0);
server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE' && wantPort) {
    server.listen(0, '127.0.0.1', () => announce());
    return;
  }
  console.error(`PD_ERROR ${err && err.code ? err.code : err}`);
  process.exit(2);
});
function announce() {
  const port = server.address().port;
  fs.writeFileSync(portFile, String(port));
  console.log(`PD_LISTENING 127.0.0.1:${port} out=${out}`);
}
server.listen(wantPort, '127.0.0.1', () => announce());
