// MCP 桥 notifications/cancelled 最小取消纪律（N3，2026-11-04 落锤后首套自动化复跑）：
//   ① 取消比登记先到＝立碑（cancelTomb）——那颗枪登记的一刻自我截胡回 -32800，⛔ 静默漏取；
//   ② 取消命中在途枪＝断管截胡——等待立刻结束回 -32800，文案必须说清「这是放弃等待，⛔ 是撤销执行」。
// 两路都不需要活编辑器：①在碰管道前结算；②架假下游（唯一管名）把枪吊在在途态。
import { describe, it, expect, afterEach } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { createInterface } from 'node:readline';
import net from 'node:net';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const { pipeNameFor } = require(join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs')) as { pipeNameFor: (r: string) => string };
const SERVER = join(__dirname, '..', '..', 'mcp', 'mcp-server.cjs');

const children: ChildProcess[] = [];
const servers: net.Server[] = [];
afterEach(() => { for (const c of children.splice(0)) c.kill(); for (const s of servers.splice(0)) s.close(); });

type Reply = { id: unknown; error?: { code: number; message: string } };
function spawnBridge(project: string) {
  const child = spawn(process.execPath, [SERVER, '--project', project], { stdio: ['pipe', 'pipe', 'pipe'] });
  children.push(child);
  const replies: Reply[] = [];
  createInterface({ input: child.stdout }).on('line', (l) => { try { replies.push(JSON.parse(l)); } catch { /* 非 JSON 行自然让颗数断言红 */ } });
  return { child, replies, send: (o: unknown) => child.stdin.write(JSON.stringify(o) + '\n') };
}
async function waitFor(cond: () => boolean, what: string, timeoutMs = 30000): Promise<void> {
  const t0 = Date.now();
  for (;;) {
    if (cond()) return;
    if (Date.now() - t0 > timeoutMs) throw new Error('等不到：' + what);
    await new Promise((r) => setTimeout(r, 25));
  }
}

describe('notifications/cancelled 最小取消（N3）', () => {
  it('① 取消比登记先到＝立碑：该 id 的 tools/call 登记一刻自我截胡回 -32800（⛔ 静默漏取＝枪照跑取消白说）', async () => {
    const project = join(__dirname, `vv-cancel-tomb-${Date.now()}`); // 无下游——fetchToolMeta 必快速失败回落
    const b = spawnBridge(project);
    b.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 9 } });
    b.send({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name: 'sys.ping', arguments: {} } });
    await waitFor(() => b.replies.some((r) => r.id === 9), 'id=9 的截胡回包');
    const hit = b.replies.find((r) => r.id === 9)!;
    expect(hit.error?.code).toBe(-32800);
    expect(hit.error?.message).toContain('放弃等待');
    expect(hit.error?.message).toContain('撤销执行');
  }, 60000);

  it('② 取消命中在途枪＝断管截胡：-32800 立刻回、下游 socket 随断、同 id 零第二颗回包', async () => {
    const project = join(__dirname, `vv-cancel-hit-${Date.now()}`);
    const pipe = pipeNameFor(project);
    let pingSock: net.Socket | null = null;
    let pingClosed = false;
    const server = net.createServer((sock) => {
      let buf: Buffer = Buffer.alloc(0);
      sock.on('data', (d: Buffer) => {
        buf = Buffer.concat([buf, d]);
        const nl = buf.indexOf(0x0a);
        if (nl < 0) return;
        const req = JSON.parse(buf.subarray(0, nl).toString('utf8'));
        if (req.tool === 'sys.listTools') {
          sock.write(JSON.stringify({ id: req.id, ok: true, result: { tools: [{ id: 'sys.ping', perm: 'read', sideEffects: 'none', surfaces: ['mcp'], schema: {} }] } }) + '\n');
        } else {
          pingSock = sock;                       // sys.ping 吊住不回＝在途态
          sock.on('close', () => { pingClosed = true; });
        }
      });
      sock.on('error', () => { /* 桥断管不算故障 */ });
    });
    servers.push(server);
    await new Promise<void>((res, rej) => { server.on('error', rej); server.listen(pipe, () => res()); });

    const b = spawnBridge(project);
    b.send({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'sys.ping', arguments: {} } });
    await waitFor(() => pingSock !== null, '下游收到 sys.ping（枪已在途登记）');
    b.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 2 } });
    await waitFor(() => b.replies.some((r) => r.id === 2), 'id=2 的截胡回包');
    const hit = b.replies.find((r) => r.id === 2)!;
    expect(hit.error?.code).toBe(-32800);
    expect(hit.error?.message).toContain('放弃等待');
    await waitFor(() => pingClosed, '下游 socket 被截胡断管');
    // 截胡后同 id ⛔ 第二颗回包（cancelledShots 拦外层 catch 的断管 reject）——等一拍确认静默
    const before = b.replies.filter((r) => r.id === 2).length;
    await new Promise((r) => setTimeout(r, 600));
    expect(b.replies.filter((r) => r.id === 2).length).toBe(before);
    expect(before).toBe(1);
  }, 60000);
});
