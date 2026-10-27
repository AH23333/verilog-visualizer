/**
 * R270／#186：扩展壳跑 agent 后端那一跳的分帧——**真起一颗子进程**，把一颗中文切在两次写之间。
 *
 * 为什么还要这颗格：`byteUnits` ② 那把普查尺落地时红过两颗（＝坏形状在场的读数），④ 钉着"两处消费者
 * 都吃同一颗主人"——但那些量的都是**写法**。这一格问运行期那一维：事件交回面板时，那颗中文还是不是原来那颗。
 * 旧形（每来一块就 `d.toString()` 再拼字符串）在这里读回两个 U+FFFD＝agent 的中文正文被静默改坏而照记成功。
 *
 * ⚠ 同一颗切点上跑"旧形"那一支是**夹具资格自证**（名册 411／492：⛔ 拿"全绿"当证据）：
 *   旧写法必须真的坏，否则这张切点表什么都没试到。
 */
import { describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { runAgent, setAgentConfig, type AgentEvent } from '../../extension/src/agentRuntime';

const CJK = '模块甲：中文正文——测试';

/** 一颗后端：把一整行 NDJSON 的**字节**切成两截，中间隔 120ms 再写⇒父进程必然收到两次 data，
 *  而切点落进一颗三字节汉字的中间（旧形在这里各得一个 U+FFFD）。 */
const SCRIPT = `
const text = ${JSON.stringify(CJK)};
const buf = Buffer.from(JSON.stringify({ type: 'text', text }) + '\\n', 'utf8');
const start = buf.indexOf(Buffer.from('模', 'utf8'));
const cut = start + 1;                       // ⛔ 对齐到字的边界：正好切进一颗三字节汉字
process.stdout.write(buf.subarray(0, cut));
setTimeout(() => {
  process.stdout.write(buf.subarray(cut));
  setTimeout(() => process.stdout.write(JSON.stringify({ type: 'done' }) + '\\n'), 60);
}, 120);
`;

function spawnSplitBackend(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vv-r270-agent-'));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'scripts', 'mock-agent.mjs'), SCRIPT, 'utf8');
  return dir;
}

function collect(dir: string, budgetMs = 8000): Promise<AgentEvent[]> {
  setAgentConfig('mock', {});
  return new Promise((resolve) => {
    const events: AgentEvent[] = [];
    const timer = setTimeout(() => resolve(events), budgetMs);   // 有界等满（⛔ 等一把就转储＝静默假红）
    runAgent({ sessionId: 's1', prompt: 'p', cwd: dir, extensionPath: dir }, (e) => {
      events.push(e);
      if (e.type === 'done') { clearTimeout(timer); setTimeout(() => resolve(events), 200); }
    });
  });
}

describe('R270／#186：跑 agent 后端那一跳攒**字节**分帧（旧形＝每块各解码一次）', () => {
  it('① 真子进程・切点落进一颗汉字中间：交回面板的那句中文一字没坏，且终态发得到', async () => {
    const events = await collect(spawnSplitBackend());
    const texts = events.filter((e) => e.type === 'text').map((e) => e.text ?? '');
    expect(texts.join(''), `没收到那句中文（现读事件：${events.map((e) => e.type).join(',') || '零颗'}）`).toContain(CJK);
    expect(texts.join('').includes('\uFFFD'), '中文被两块写切开＝读回 U+FFFD（＝正文静默改坏而照记成功）').toBe(false);
    expect(events.some((e) => e.type === 'done'), '终态那颗 done 要发得到（面板⛔ 停在转圈）').toBe(true);
  }, 20000);

  it('② 同一颗切点上旧形必坏＝这张切点表有资格当正件（夹具自证，⛔ 拿"全绿"当证据）', () => {
    const buf = Buffer.from(JSON.stringify({ type: 'text', text: CJK }) + '\n', 'utf8');
    const start = buf.indexOf(Buffer.from('模', 'utf8'));
    const cut = start + 1;
    const oldShape = buf.subarray(0, cut).toString('utf8') + buf.subarray(cut).toString('utf8');
    expect(oldShape.includes('\uFFFD'), '旧写法在这颗切点上竟然没坏＝这颗夹具⛔ 咬得住，① 那一格是恒真').toBe(true);
    expect(JSON.parse(oldShape.trim()).text, '旧写法交回的正文与原文不等（＝那一格量的正是这一维）').not.toBe(CJK);
  });
});
