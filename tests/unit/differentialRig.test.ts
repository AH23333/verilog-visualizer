// 双壳差分台（2026-11-07，调度线）：同一份语料（shared/differentialCorpus.json，110 案）打两壳，
// 逐字段比对回包（ok／code／形状键／文案族／副作用写盘），差异三分类落账：真差／合理差（语料 `_豁免` 在册）／判定不了。
//   · 台子三件套：语料（shared/differentialCorpus.json）＋本跑手＋扩展翼基线（shared/differentialBaseline.ext.jsonl）。
//   · 基线＝扩展翼自己跟自己比——**漂移锁**：每加一颗工具／改一处行为，跑一遍就知道有没有漂（真差点名到案＋字段）。
//     重录＝`VV_DIFF_UPDATE=1 npx vitest run tests/unit/differentialRig.test.ts`（重录即改行为，与行为钉同纪律：提交里说清为什么）。
//   · 桌面翼＝Rust 线喂同一语料出 shared/differentialDesktop.jsonl（移交账）；不在场＝判定不了列清单，⛔ 当红。
//   · 自证纪律：格四纯函数族（改行必点名）＋格五集成（真打一发塞野键，全链必报）＋台账 §十一 录了一发源码级 sabotage。
// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';

const ROOT = path.resolve(__dirname, '..', '..');
const CORPUS_PATH = path.join(ROOT, 'shared', 'differentialCorpus.json');
const BASELINE_PATH = path.join(ROOT, 'shared', 'differentialBaseline.ext.jsonl');
const DESKTOP_PATH = path.join(ROOT, 'shared', 'differentialDesktop.jsonl');

const CORPUS = JSON.parse(fs.readFileSync(CORPUS_PATH, 'utf8')) as {
  _豁免: Record<string, string[]>;
  cases: Array<{ id: string; tool: string; args: unknown; seed?: Array<{ rel: string; text: string }>; expect: { ok: boolean; code?: string } }>;
};
const CONTRACT = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'api', 'vv-api.defaults.json'), 'utf8')) as {
  tools: Record<string, { surfaces?: string[] }>;
};

type Stub = typeof import('./vscodeApiStub');
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const MINI_DJS = '{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":10,"y":10}},{"id":"out_o","type":"Output","bits":1,"net":"o","order":1,"position":{"x":200,"y":10}},{"id":"w1","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"out_o","port":"in"},"netname":"a"}]}';

/** 一案一回的全新宿主（resetModules＋注册三件套＋基础种子＋案内种子）⇒ 案间零串味。
 *  事件面：挂一颗探针 sink 进 dispatch 的广播名册——这一枪里推给活画布的 vvh 事件全落袋
 *  （bindingsChanged/configChanged 族；命令层的 pushToActiveCanvas 不在工具路射程，归 extensionHost 格）。 */
async function runCase(c: CORPUS['cases'][number]): Promise<{ reply: Record<string, unknown>; writes: string[]; events: string[] }> {
  vi.resetModules();
  const vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({ workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }] });
  const { __resetAuditForTest } = await import('../../extension/src/apiAudit');
  __resetAuditForTest();
  (await import('../../extension/src/toolsFs')).registerFilesystemTools();
  (await import('../../extension/src/toolsDomain')).registerDomainTools();
  (await import('../../extension/src/toolsShell')).registerShellTools();
  const dispatch = await import('../../extension/src/dispatch');
  dispatch.registerRpcTools();
  // extension.ts:194 同款注入——台架不走 activate，执行体补一颗记录桩（compileAndShow 的闸在桩前现形）
  (await import('../../extension/src/toolsDomain')).setCompileRunner(async () => { /* 台架桩：编译本体归 extensionHost 格 */ });
  const events: string[] = [];
  const probe = { postMessage: (m: unknown) => { const e = m as { vvh?: string; op?: string }; events.push(`${e?.vvh ?? '?'}.${e?.op ?? '?'}`); return Promise.resolve(true); } };
  dispatch.registerWebviewSink(probe as never);
  // 基础种子包（与 twoShellReplyFaces／contractReturns 同款——graph/bindings/res/compile 族的最小现场）
  vscode.seedText('D:/p/top.v', 'module top; adder a1(); endmodule\n');
  vscode.seedText('D:/p/adder.v', 'module adder; endmodule\n');
  vscode.seedText('D:/p/demo/x.djs', '{"cells":[]}');
  vscode.seedText('D:/p/demo/mini.djs', MINI_DJS);
  vscode.seedText('D:/p/demo/bad.djs', '{"cells":[');
  vscode.seedText('D:/p/note.md', '# note\n');
  for (const s of c.seed ?? []) vscode.seedText(`D:/p/${s.rel}`, s.text);
  const { handleMcpLine } = await import('../../extension/src/mcpBridge');
  const ctx = { subscriptions: [] as unknown[], extensionUri: vscode.Uri.file(EXT_DIR), globalStorageUri: vscode.Uri.file(GLOBAL_HOME), extensionMode: 1 };
  const reply = JSON.parse(await handleMcpLine(ctx as never, JSON.stringify({ id: c.id, tool: c.tool, args: c.args }))) as Record<string, unknown>;
  dispatch.unregisterWebviewSink(probe as never);
  return { reply, writes: vscode.state.writeCalls.map((w) => normWrite(w.path)).sort(), events: [...new Set(events)].sort() };
}

/** 写盘副作用归一：工程根→<root>、宿主 GLOBAL_HOME→<home>（两壳家目录不同族，路径逐字比＝必假差）。 */
function normWrite(p: string): string {
  const low = p.toLowerCase();
  if (low === '/d:/p' || low.startsWith('/d:/p/')) return `<root>${low.slice(6)}`;
  if (low.includes('/globalstorage/')) return `<home>/${low.split('/globalstorage/')[1]}`;
  return low;
}

/** 文案族＝变量位（traceId／十六进制号／路径／数字）归一后的句族。逐字比对归各专格，这里只认「同一句话族」。
 *  ⚠ traceId 必须先于数字归一摘：8 位 hex（newTraceId＝randomBytes(4)）过不了 12+ hex 规则，
 *    只归数字＝每跑一族新句（「f3c9」→「f<n>c<n>」 vs 「a1b2」→「a<n>b<n>c<n>」＝假漂移，NOT_APPROVED 族十连中）。 */
function msgFamily(msg: unknown): string {
  return String(msg ?? '')
    .replace(/traceId=[0-9a-f]+/gi, 'traceId=<id>')
    .replace(/[0-9a-f]{12,}/gi, '<hex>')
    .replace(/[A-Za-z]:[\\/][^\s，。；：）)]*/g, '<path>')
    .replace(/\d+/g, '<n>')
    .slice(0, 120);
}

/** 形状键：点路拍平到两层（`audit.ready` 族——与语料 `_豁免` 的 `result.*` 点路同口径）；数组与标量只记在场。 */
function flatKeys(v: unknown, prefix: string, depth: number, out: string[]): void {
  if (v === null || typeof v !== 'object' || Array.isArray(v) || depth >= 2) { if (prefix) out.push(prefix); return; }
  for (const k of Object.keys(v as Record<string, unknown>).sort()) {
    flatKeys((v as Record<string, unknown>)[k], prefix ? `${prefix}.${k}` : k, depth + 1, out);
  }
}

interface WingRow { id: string; tool: string; ok: boolean; code: string | null; keys: string[]; msgFamily: string; hintFamily: string; writes: string[]; events: string[] }

function rowOf(c: CORPUS['cases'][number], reply: Record<string, unknown>, writes: string[], events: string[]): WingRow {
  const ok = reply.ok === true;
  const payload = ok ? (reply.result ?? {}) : { code: reply.code, message: reply.message, hint: reply.hint, traceId: reply.traceId };
  const keys: string[] = [];
  flatKeys(payload, '', 0, keys);
  return {
    id: c.id, tool: c.tool, ok,
    code: ok ? null : String(reply.code ?? ''),
    keys: keys.sort(),
    msgFamily: ok ? '' : msgFamily(reply.message),
    hintFamily: ok ? '' : msgFamily(reply.hint),   // 可操作性提示族（R305 恒带——桌面 errf fold 头同一位）
    writes, events,
  };
}

interface DiffReport {
  real: Array<{ id: string; field: string; a: unknown; b: unknown }>;
  exempted: Array<{ id: string; field: string }>;
  unknown: Array<{ id: string; field: string; why: string }>;
}

/** 差分引擎（纯函数——自证格四直接打它）：两翼逐案逐字段比对，三分类落账。
 *  硬比对：ok／code／形状键（豁免按颗放行）／副作用写盘；文案族 hard 档才比（双壳档＝软比对，分岔落判定不了）。 */
function diffWings(aRows: WingRow[], bRows: WingRow[], opts: { exemptions?: Record<string, string[]>; msgMode: 'hard' | 'soft'; labelA: string; labelB: string }): DiffReport {
  const report: DiffReport = { real: [], exempted: [], unknown: [] };
  const bBy = new Map(bRows.map((r) => [r.id, r]));
  for (const a of aRows) {
    const b = bBy.get(a.id);
    if (!b) { report.unknown.push({ id: a.id, field: '*', why: `只有 ${opts.labelA} 有这案` }); continue; }
    const exRaw = opts.exemptions?.[a.tool] ?? [];
    const exempt = (k: string): boolean => exRaw.some((e) => {
      if (e === 'result') return true;                       // 整段豁免（deskLocal／桌面私有段族）
      const p = e.replace(/^result\./, '');
      return k === p || k.startsWith(`${p}.`);
    });
    if (a.ok !== b.ok) report.real.push({ id: a.id, field: 'ok', a: a.ok, b: b.ok });
    if (a.code !== b.code) report.real.push({ id: a.id, field: 'code', a: a.code, b: b.code });
    for (const k of a.keys.filter((x) => !b.keys.includes(x))) {
      (exempt(k) ? report.exempted : report.real).push({ id: a.id, field: `keys.${k}`, a: true, b: false } as never);
    }
    for (const k of b.keys.filter((x) => !a.keys.includes(x))) {
      (exempt(k) ? report.exempted : report.real).push({ id: a.id, field: `keys.${k}`, a: false, b: true } as never);
    }
    if (a.msgFamily !== b.msgFamily) {
      if (opts.msgMode === 'hard') report.real.push({ id: a.id, field: 'msgFamily', a: a.msgFamily, b: b.msgFamily });
      else report.unknown.push({ id: a.id, field: 'msgFamily', why: '文案族分岔（软比对——两壳句面合理分岔不裁，人工看一眼）' });
    }
    if (a.hintFamily !== b.hintFamily) {
      if (opts.msgMode === 'hard') report.real.push({ id: a.id, field: 'hintFamily', a: a.hintFamily, b: b.hintFamily });
      else report.unknown.push({ id: a.id, field: 'hintFamily', why: '提示族分岔（软比对——兜底句主人同是 hintTable，各闸自带句合理分岔不裁）' });
    }
    if (JSON.stringify(a.writes) !== JSON.stringify(b.writes)) report.real.push({ id: a.id, field: 'writes', a: a.writes, b: b.writes });
    if (JSON.stringify(a.events) !== JSON.stringify(b.events)) report.real.push({ id: a.id, field: 'events', a: a.events, b: b.events });
  }
  for (const b of bRows) if (!aRows.some((a) => a.id === b.id)) report.unknown.push({ id: b.id, field: '*', why: `只有 ${opts.labelB} 有这案` });
  return report;
}

/** 全语料跑一遍（按案缓存——格二逐案已跑的不再重跑）。 */
const rowCache = new Map<string, WingRow>();
async function runCorpus(): Promise<WingRow[]> {
  const rows: WingRow[] = [];
  for (const c of CORPUS.cases) {
    let r = rowCache.get(c.id);
    if (!r) { const { reply, writes, events } = await runCase(c); r = rowOf(c, reply, writes, events); rowCache.set(c.id, r); }
    rows.push(r);
  }
  return rows;
}

const fmt = (ds: Array<{ id: string; field: string }>) => ds.map((d) => `${d.id}:${d.field}`);

describe('差分台·格一 语料闸（语料自身要硬——案数/唯一 id/工具在册/mcp 面全覆盖）', () => {
  it('≥100 案、id 全唯一、expect 形状合法（ok:false 必带 code）', () => {
    expect(CORPUS.cases.length, '语料不足 100 案（调度线硬指标）').toBeGreaterThanOrEqual(100);
    const ids = new Set<string>();
    for (const c of CORPUS.cases) {
      expect(ids.has(c.id), `案 id 撞车：${c.id}`).toBe(false);
      ids.add(c.id);
      expect(typeof c.expect.ok, `${c.id} expect.ok`).toBe('boolean');
      if (!c.expect.ok) expect(typeof c.expect.code, `${c.id} ok:false 必带 code（回归锚⛔ 空）`).toBe('string');
    }
  });
  it('工具全在册（契约册 ∪ 故意的协议探针），且 mcp 面 56 颗逐颗有案（加工具⛔ 漏案）', () => {
    const intentional = new Set(['', 'no.such.tool']);   // 协议探针：空名／查无
    for (const c of CORPUS.cases) {
      expect(intentional.has(c.tool) || c.tool in CONTRACT.tools, `${c.id} 点了名册外的工具：${c.tool}`).toBe(true);
    }
    const covered = new Set(CORPUS.cases.map((c) => c.tool));
    const mcpTools = Object.entries(CONTRACT.tools).filter(([, t]) => (t.surfaces ?? []).includes('mcp')).map(([id]) => id);
    const missing = mcpTools.filter((t) => !covered.has(t));
    expect(missing, `mcp 面工具缺案（每颗至少一案——新工具入库先补语料）：${missing.join(' ')}`).toEqual([]);
  });
});

describe('差分台·格二 跑台（逐案清场重种 → line() 真打 → 回归锚钉住 ok/code）', () => {
  for (const c of CORPUS.cases) {
    it(`案 ${c.id}`, async () => {
      const { reply, writes, events } = await runCase(c);
      const r = rowOf(c, reply, writes, events);
      rowCache.set(c.id, r);
      expect(r.ok, `${c.id} ok 锚（实收 code=${r.code ?? '—'} msg=${String(reply.message ?? '').slice(0, 120)}）`).toBe(c.expect.ok);
      if (c.expect.code !== undefined) expect(r.code, `${c.id} code 锚`).toBe(c.expect.code);
    }, 20000);
  }
});

describe('差分台·格三 基线对账（扩展翼 ⇔ 在册基线——漂移锁，真差点名到案＋字段）', () => {
  it('当前扩展翼与 shared/differentialBaseline.ext.jsonl 零真差（VV_DIFF_UPDATE=1 重录）', async () => {
    const rows = await runCorpus();
    if (process.env.VV_DIFF_UPDATE === '1') {
      fs.writeFileSync(BASELINE_PATH, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
      console.log(`[differentialRig] 基线重录 ${rows.length} 行 → shared/differentialBaseline.ext.jsonl（提交里说清行为为什么变）`);
      return;
    }
    expect(fs.existsSync(BASELINE_PATH), '基线不在册——VV_DIFF_UPDATE=1 跑一遍生成后提交').toBe(true);
    const base = fs.readFileSync(BASELINE_PATH, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as WingRow);
    const rep = diffWings(rows, base, { msgMode: 'hard', labelA: '当前', labelB: '基线' });
    expect(fmt(rep.real), `扩展翼漂移 ${rep.real.length} 处（真差逐颗点名；有意变更＝重录基线并说明）`).toEqual([]);
    expect(fmt(rep.unknown), '基线与语料案集不合（加案要同批重录基线）').toEqual([]);
  }, 120000);
});

describe('差分台·格四 自证（纯函数——台子自身反向自证：改哪颗报哪颗）', () => {
  const row = (over: Partial<WingRow>): WingRow => ({ id: 'a.x', tool: 'sys.ping', ok: true, code: null, keys: ['pong'], msgFamily: '', hintFamily: '', writes: [], events: [], ...over });
  it('改掉某案 code ⇒ 必点名那颗案＋code 字段（⛔ 笼统报「有差」）', () => {
    const a = [row({ id: 'a.x' }), row({ id: 'a.y' })];
    const b = [row({ id: 'a.x', ok: false, code: 'EVIL' }), row({ id: 'a.y' })];
    const rep = diffWings(a, b, { msgMode: 'hard', labelA: 'A', labelB: 'B' });
    expect(rep.real.some((d) => d.id === 'a.x' && d.field === 'code')).toBe(true);
    expect(rep.real.some((d) => d.id === 'a.x' && d.field === 'ok')).toBe(true);
    expect(rep.real.filter((d) => d.id === 'a.y'), '没动的案⛔ 误报').toEqual([]);
  });
  it('形状键多一颗 ⇒ 必点名那颗键；豁免册内的差 ⇒ 落合理差 ⛔ 真差', () => {
    const a = [row({ keys: ['pong', 'audit.ready', 'audit.pending'] })];
    const b = [row({ keys: ['pong'] })];
    const rep = diffWings(a, b, { msgMode: 'hard', labelA: 'A', labelB: 'B', exemptions: { 'sys.ping': ['result.audit.ready'] } });
    expect(rep.exempted.some((d) => d.field === 'keys.audit.ready'), '豁免颗落合理差').toBe(true);
    expect(rep.real.some((d) => d.field === 'keys.audit.pending'), '豁免外的颗必成真差').toBe(true);
    expect(rep.real.some((d) => d.field === 'keys.audit.ready'), '豁免颗⛔ 漏进真差').toBe(false);
    const whole = diffWings(a, b, { msgMode: 'hard', labelA: 'A', labelB: 'B', exemptions: { 'sys.ping': ['result'] } });
    expect(whole.real, '整段豁免（result）时键差全落合理差').toEqual([]);
    expect(whole.exempted.length).toBe(2);
  });
  it('单翼缺席 ⇒ 判定不了（⛔ 当真差裁）', () => {
    const rep = diffWings([row({ id: 'a.x' })], [row({ id: 'a.y' })], { msgMode: 'hard', labelA: 'A', labelB: 'B' });
    expect(rep.real).toEqual([]);
    expect(rep.unknown.length).toBe(2);
    expect(rep.unknown.some((d) => d.id === 'a.x' && d.why.includes('只有 A'))).toBe(true);
  });
  it('副作用写盘差 ⇒ 必点名 writes 字段', () => {
    const a = [row({ writes: ['<root>/x.v'] })];
    const b = [row({ writes: [] })];
    const rep = diffWings(a, b, { msgMode: 'hard', labelA: 'A', labelB: 'B' });
    expect(rep.real.some((d) => d.field === 'writes' && d.id === 'a.x')).toBe(true);
  });
  it('事件序列差 ⇒ 必点名 events 字段（推没推 bindingsChanged 这一族，比回包更容易漂的那个面）', () => {
    const a = [row({ events: ['push.bindingsChanged'] })];
    const b = [row({ events: [] })];
    const rep = diffWings(a, b, { msgMode: 'hard', labelA: 'A', labelB: 'B' });
    expect(rep.real.some((d) => d.field === 'events' && d.id === 'a.x')).toBe(true);
  });
  it('提示族差：hard 档成真差、soft 档落判定不了（兜底句同一主人，各闸自带句不硬裁）', () => {
    const a = [row({ ok: false, code: 'NOT_FOUND', hintFamily: '核对目标是否存在' })];
    const b = [row({ ok: false, code: 'NOT_FOUND', hintFamily: '先看看路径' })];
    expect(diffWings(a, b, { msgMode: 'hard', labelA: 'A', labelB: 'B' }).real.some((d) => d.field === 'hintFamily')).toBe(true);
    const soft = diffWings(a, b, { msgMode: 'soft', labelA: 'A', labelB: 'B' });
    expect(soft.real.filter((d) => d.field === 'hintFamily')).toEqual([]);
    expect(soft.unknown.some((d) => d.field === 'hintFamily')).toBe(true);
  });
});

describe('差分台·格五 自证（集成——真打一发、回包塞野键，跑台→差分全链必报）', () => {
  it('sys.ping 真回包加一颗野键 ⇒ 差分必点名 sys.ping.normal＋keys.evilKey', async () => {
    const c = CORPUS.cases.find((x) => x.id === 'sys.ping.normal')!;
    const { reply, writes, events } = await runCase(c);
    const honest = rowOf(c, reply, writes, events);
    const tampered: WingRow = { ...honest, keys: [...honest.keys, 'evilKey'] };
    const rep = diffWings([tampered], [honest], { msgMode: 'hard', labelA: '改后', labelB: '实收' });
    expect(rep.real.some((d) => d.id === 'sys.ping.normal' && d.field === 'keys.evilKey'),
      '回包形状被塞野键而台子不报＝差分是摆设').toBe(true);
    expect(rep.real.length, '除那颗野键外⛔ 误报').toBe(1);
  }, 20000);
});

describe('差分台·格六 双壳差分（桌面翼在场即比；不在场＝判定不了列清单，⛔ 当红）', () => {
  it('shared/differentialDesktop.jsonl 在场 ⇒ 逐字段比对、真差为零、三分类落账打印', async () => {
    const rows = await runCorpus();
    if (!fs.existsSync(DESKTOP_PATH)) {
      console.log(`[differentialRig] 桌面翼不在场（shared/differentialDesktop.jsonl）——判定不了 ${rows.length} 案，等 Rust 线喂同一语料（移交账在册）`);
      return;
    }
    const desk = fs.readFileSync(DESKTOP_PATH, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l) as WingRow);
    const rep = diffWings(rows, desk, { exemptions: CORPUS._豁免, msgMode: 'soft', labelA: '扩展壳', labelB: '桌面壳' });
    console.log(`[differentialRig] 真差 ${rep.real.length}／合理差 ${rep.exempted.length}／判定不了 ${rep.unknown.length}`);
    if (rep.exempted.length) console.log(`[differentialRig] 合理差（在册豁免）：${fmt(rep.exempted).join(' ')}`);
    if (rep.unknown.length) console.log(`[differentialRig] 判定不了：${rep.unknown.map((d) => `${d.id}(${d.why})`).join(' ')}`);
    expect(fmt(rep.real), `两壳真差 ${rep.real.length} 处（逐颗点名；合理分岔先登进语料 _豁免 再重跑）`).toEqual([]);
  }, 120000);
});

describe('差分台·格七 错误文案族主人健康（shared/hintTable.json＝两壳同一颗兜底句主人，R305）', () => {
  const TABLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'hintTable.json'), 'utf8')) as Record<string, string>;
  // 已知码词表现读：toolRegistry 的 ToolError code 联合（扩展壳词表正本）＋桌面私有 IO_ERROR（在册：桌面 fs IO 支）。
  const registrySrc = fs.readFileSync(path.join(ROOT, 'extension', 'src', 'toolRegistry.ts'), 'utf8');
  const unionSeg = /readonly code:\s*([\s\S]*?),\s*message/.exec(registrySrc)?.[1] ?? '';
  const KNOWN = new Set([...unionSeg.matchAll(/'([A-Z][A-Z_]{3,})'/g)].map((m) => m[1]));
  KNOWN.add('IO_ERROR');   // 桌面 fs IO 支（扩展壳词表无此码——表服务两壳，⛔ 按单侧词表裁）
  it('词表现读非空（⛔ 正则失配吃空集＝本闸变聋）', () => {
    expect(KNOWN.size, 'ToolError code 联合没捞出来').toBeGreaterThanOrEqual(15);
  });
  it('表键 ⊆ 已知码（键打错＝死条目永远不发——hintForCode 查无此键，静默落 _default）', () => {
    const keys = Object.keys(TABLE).filter((k) => !k.startsWith('_'));
    expect(keys.filter((k) => !KNOWN.has(k)), 'hintTable 里的词表外键').toEqual([]);
    expect(TABLE._default, '兜底支 _default 必须在场（词表外码的下限句）').toBeTruthy();
  });
  it('每颗句子非空、无占位残留（%…%／{xxx} 没填＝agent 读模板残片）', () => {
    for (const [k, v] of Object.entries(TABLE)) {
      if (k.startsWith('_') && k !== '_default') continue;   // _说明 等元字段
      expect(typeof v === 'string' && v.trim().length > 10, `${k} 句子过短/缺席`).toBe(true);
      expect(v, `${k} 残留未填占位`).not.toMatch(/%[\w.]+%|\{[a-z]+\}/i);
    }
  });
});
