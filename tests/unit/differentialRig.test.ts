// 双壳差分台（2026-11-07，调度线）：同一份语料（shared/differentialCorpus.json，125 案）打两壳，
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
  _真差在册?: Record<string, Record<string, { a: unknown; b: unknown; note: string }> | string>;
  _序列真差在册?: Record<string, string>;
  cases: Array<{ id: string; tool: string; args: unknown; seed?: Array<{ rel: string; text: string }>; expect: { ok: boolean; code?: string } }>;
  sequences?: Array<{ id: string; seed?: Array<{ rel: string; text: string }>; steps: Array<{ tool: string; args: unknown; expect: { ok: boolean; code?: string } }> }>;
};
const CONTRACT = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension', 'api', 'vv-api.defaults.json'), 'utf8')) as {
  tools: Record<string, { surfaces?: string[] }>;
};

type Stub = typeof import('./vscodeApiStub');
const GLOBAL_HOME = 'C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode';
const EXT_DIR = 'D:/vv-studio/vscode/extensions/verilog-visualizer';
const MINI_DJS = '{"cells":[{"id":"in_a","type":"Input","bits":1,"net":"a","order":0,"position":{"x":10,"y":10}},{"id":"out_o","type":"Output","bits":1,"net":"o","order":1,"position":{"x":200,"y":10}},{"id":"w1","type":"Wire","bits":1,"isLink":true,"source":{"id":"in_a","port":"out"},"target":{"id":"out_o","port":"in"},"netname":"a"}]}';

/** 一案（或一条序列）一副全新宿主：resetModules＋注册四件套＋基础种子＋案内种子⇒ 案间零串味。
 *  事件面：挂一颗探针 sink 进 dispatch 的广播名册——推给活画布的 vvh 事件全落袋
 *  （bindingsChanged/configChanged 族；命令层的 pushToActiveCanvas 不在工具路射程，归 extensionHost 格）。 */
async function prepareHost(extraSeeds: Array<{ rel: string; text: string }> = []) {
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
  for (const s of extraSeeds) vscode.seedText(`D:/p/${s.rel}`, s.text);
  const ctx = { subscriptions: [] as unknown[], extensionUri: vscode.Uri.file(EXT_DIR), globalStorageUri: vscode.Uri.file(GLOBAL_HOME), extensionMode: 1 };
  return { vscode, ctx, dispatch, probe, events };
}

/** 打一行协议进 handleMcpLine（mcpBridge 与 prepareHost 同一模块代——resetModules 后首次 import 的那代）。 */
async function fire(ctx: unknown, id: string, tool: string, args: unknown): Promise<Record<string, unknown>> {
  const { handleMcpLine } = await import('../../extension/src/mcpBridge');
  return JSON.parse(await handleMcpLine(ctx as never, JSON.stringify({ id, tool, args }))) as Record<string, unknown>;
}

async function runCase(c: (typeof CORPUS)['cases'][number]): Promise<{ reply: Record<string, unknown>; writes: string[]; events: string[] }> {
  const { vscode, ctx, dispatch, probe, events } = await prepareHost(c.seed ?? []);
  const reply = await fire(ctx, c.id, c.tool, c.args);
  dispatch.unregisterWebviewSink(probe as never);
  // 审计族写盘两壳同摘（⇔ 桌面翼纪律①：`.vv/audit/` ＋ `.vv/audit-seal.json` 同族——RT-08⑤ 读面
  // 迁移封档让 read 族也带这笔写副作用；审计行的时序分岔⛔ 进本面，封档标记同族）。
  // audit-mac.key（机钥匙首用自造）同族：机绝对路径＝每台机器各长各的，逐字比必假差。
  const writes = vscode.state.writeCalls.map((w) => normWrite(w.path))
    .filter((p) => !p.startsWith('<root>/.vv/audit') && !p.endsWith('/verilog-visualizer/audit-mac.key')).sort();
  return { reply, writes, events: [...new Set(events)].sort() };
}

/** 写盘副作用归一：工程根→<root>、宿主 GLOBAL_HOME→<home>（两壳家目录不同族，路径逐字比＝必假差）。 */
function normWrite(p: string): string {
  const low = p.toLowerCase();
  if (low === '/d:/p') return '<root>';
  if (low.startsWith('/d:/p/')) return `<root>/${low.slice(6)}`;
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

function rowOf(c: (typeof CORPUS)['cases'][number], reply: Record<string, unknown>, writes: string[], events: string[]): WingRow {
  const ok = reply.ok === true;
  // detail（②裁决·工具不可用族的内部原因）：在场才进拍平面——undefined 键在 JS 也占名（⛔ 把缺席拍成在场）
  const payload = ok ? (reply.result ?? {}) : { code: reply.code, message: reply.message, hint: reply.hint, traceId: reply.traceId, ...(reply.detail !== undefined ? { detail: reply.detail } : {}) };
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

/* ==================== 序列面（格八）：一串操作后的盘上总账 ==================== */

interface SeqState { files: Record<string, string>; dirs: string[] }
interface SeqReport {
  id: string;
  steps: Array<{ tool: string; expect: { ok: boolean; code?: string }; ok: boolean; code: string | null; message: string }>;
  state: SeqState;
}

/** 终态快照：整棵树（路径归一＋内容归一＋目录集）。
 *  内容归一只摘时钟面：13 位 epoch 毫秒与 `"at":N`——快照账（.vv/snapshots/index.jsonl）每跑必新，
 *  不摘＝基线恒假漂移（mtime 关系本身归 真机/桌面两翼——桩内无时钟面，台账 §十三登记）。 */
function snapshotOf(vscode: Stub): SeqState {
  const files: Record<string, string> = {};
  for (const [k, v] of [...vscode.state.files.entries()].sort()) {
    files[normWrite(k)] = new TextDecoder().decode(v).replace(/\b1\d{12}\b/g, '<ms>').replace(/"at":\s*\d+/g, '"at":<ms>');
  }
  return { files, dirs: [...vscode.state.dirs].map((d) => normWrite(d)).sort() };
}

/** 一条序列在同一宿主里顺序跑（案间状态延续是本意）；逐步录回包锚，终态录整树。 */
async function runSequence(seq: NonNullable<(typeof CORPUS)['sequences']>[number]): Promise<SeqReport> {
  const { vscode, ctx, dispatch, probe } = await prepareHost(seq.seed ?? []);
  const steps: SeqReport['steps'] = [];
  for (const [i, s] of seq.steps.entries()) {
    const reply = await fire(ctx, `${seq.id}#${i}`, s.tool, s.args);
    steps.push({ tool: s.tool, expect: s.expect, ok: reply.ok === true, code: reply.ok === true ? null : String(reply.code ?? ''), message: String(reply.message ?? '') });
  }
  dispatch.unregisterWebviewSink(probe as never);
  return { id: seq.id, steps, state: snapshotOf(vscode) };
}

interface SeqStateDiff { missing: string[]; extra: string[]; content: string[]; dirsMissing: string[]; dirsExtra: string[] }
/** 终态差分（纯函数）：两棵树的差——缺/多/内容差/目录差五族，逐条点名到路径。 */
function compareSeqState(a: SeqState, b: SeqState): SeqStateDiff {
  return {
    missing: Object.keys(b.files).filter((p) => !(p in a.files)),
    extra: Object.keys(a.files).filter((p) => !(p in b.files)),
    content: Object.keys(a.files).filter((p) => p in b.files && a.files[p] !== b.files[p]),
    dirsMissing: b.dirs.filter((p) => !a.dirs.includes(p)),
    dirsExtra: a.dirs.filter((p) => !b.dirs.includes(p)),
  };
}
const SEQ_BASELINE_PATH = path.join(ROOT, 'shared', 'differentialBaseline.seq.json');
const DESKTOP_SEQ_PATH = path.join(ROOT, 'shared', 'differentialDesktop.seq.json');
const seqCache = new Map<string, SeqReport>();
async function runAllSeqs(): Promise<SeqReport[]> {
  const out: SeqReport[] = [];
  for (const seq of CORPUS.sequences ?? []) {
    let r = seqCache.get(seq.id);
    if (!r) { r = await runSequence(seq); seqCache.set(seq.id, r); }
    out.push(r);
  }
  return out;
}
const fmtSeqDiff = (id: string, d: SeqStateDiff): string[] => [
  ...d.missing.map((p) => `${id}:缺 ${p}`),
  ...d.extra.map((p) => `${id}:多 ${p}`),
  ...d.content.map((p) => `${id}:内容差 ${p}`),
  ...d.dirsMissing.map((p) => `${id}:缺目录 ${p}`),
  ...d.dirsExtra.map((p) => `${id}:多目录 ${p}`),
];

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
  it('工具全在册（契约册 ∪ 故意的协议探针），且 mcp 面 80 颗逐颗有案（加工具⛔ 漏案）', () => {
    const intentional = new Set(['', 'no.such.tool']);   // 协议探针：空名／查无
    for (const c of CORPUS.cases) {
      expect(intentional.has(c.tool) || c.tool in CONTRACT.tools, `${c.id} 点了名册外的工具：${c.tool}`).toBe(true);
    }
    const covered = new Set(CORPUS.cases.map((c) => c.tool));
    const mcpTools = Object.entries(CONTRACT.tools).filter(([, t]) => (t.surfaces ?? []).includes('mcp')).map(([id]) => id);
    const missing = mcpTools.filter((t) => !covered.has(t));
    expect(missing, `mcp 面工具缺案（每颗至少一案——新工具入库先补语料）：${missing.join(' ')}`).toEqual([]);
  });
  it('序列语料：id 唯一、逐步工具在册、expect 形状合法、审批族⛔ 进场（桩里无人点头串不起来）', () => {
    const seqs = CORPUS.sequences ?? [];
    expect(seqs.length, '序列语料不足 4 条（序列面射程⛔ 萎缩成摆设）').toBeGreaterThanOrEqual(4);
    const BANNED = new Set(['fs.writeTextFile', 'fs.appendTextFile', 'sys.exec', 'user.installTool', 'user.uninstallTool']);   // 审批族（台账 §十三-扩①纪律）
    const ids = new Set<string>();
    for (const q of seqs) {
      expect(ids.has(q.id), `序列 id 撞车：${q.id}`).toBe(false);
      ids.add(q.id);
      expect(q.steps.length, `${q.id} 少于 3 步＝不成序列`).toBeGreaterThanOrEqual(3);
      for (const [i, s] of q.steps.entries()) {
        expect(s.tool in CONTRACT.tools, `${q.id}#${i} 点了名册外的工具：${s.tool}`).toBe(true);
        expect(BANNED.has(s.tool), `${q.id}#${i} ${s.tool} 是审批族——序列面⛔ 放（桩里串不起来）`).toBe(false);
        expect(typeof s.expect.ok, `${q.id}#${i} expect.ok`).toBe('boolean');
        if (!s.expect.ok) expect(typeof s.expect.code, `${q.id}#${i} ok:false 必带 code`).toBe('string');
      }
    }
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
    // 真差三判：名册外＝新真差（红）；名册内读数与现场分家＝名册替旧现场说话（红）；名册内差已消＝死条目（红，摘名册）
    const ROSTER = (CORPUS._真差在册 ?? {}) as Record<string, Record<string, { a: unknown; b: unknown; note: string }>>;
    const fresh: string[] = [];
    const drifted: string[] = [];
    const covered = new Set<string>();
    for (const d of rep.real) {
      const slot = ROSTER[d.id]?.[d.field];
      if (!slot || typeof slot !== 'object') { fresh.push(`${d.id}:${d.field}`); continue; }
      covered.add(`${d.id}:${d.field}`);
      if (JSON.stringify(slot.a) !== JSON.stringify(d.a) || JSON.stringify(slot.b) !== JSON.stringify(d.b)) {
        drifted.push(`${d.id}:${d.field}（名册 ${JSON.stringify(slot.a)}‖${JSON.stringify(slot.b)}；现场 ${JSON.stringify(d.a)}‖${JSON.stringify(d.b)}）`);
      }
    }
    const stale: string[] = [];
    for (const [id, fields] of Object.entries(ROSTER)) {
      if (id === '_纪律') continue;
      for (const f of Object.keys(fields)) if (!covered.has(`${id}:${f}`)) stale.push(`${id}:${f}（差已消——从 _真差在册 摘掉，名册只许降）`);
    }
    if (covered.size) console.log(`[differentialRig] 在册真差（移交双壳同批，读数与现场同）：${[...covered].join(' ')}`);
    const bad = [...fresh.map((x) => `新真差 ${x}`), ...drifted.map((x) => `名册漂移 ${x}`), ...stale];
    expect(bad, `两壳真差判据（新真差/名册漂移/死条目逐颗点名）`).toEqual([]);
  }, 120000);
});

describe('差分台·格七 错误文案族主人健康（shared/hintTable.json＝两壳同一颗兜底句主人，R305）', () => {
  const TABLE = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'hintTable.json'), 'utf8')) as Record<string, string>;
  // 已知码词表现读：toolRegistry 的 ToolError code 联合（扩展壳词表正本）＋桌面私有 IO_ERROR（在册：桌面 fs IO 支）。
  const registrySrc = fs.readFileSync(path.join(ROOT, 'extension', 'src', 'toolRegistry.ts'), 'utf8');
  const unionSeg = /readonly code:\s*([\s\S]*?),\s*message/.exec(registrySrc)?.[1] ?? '';
  const KNOWN = new Set([...unionSeg.matchAll(/'([A-Z][A-Z_]{3,})'/g)].map((m) => m[1]));
  KNOWN.add('IO_ERROR');   // 桌面 fs IO 支（扩展壳词表无此码——表服务两壳，⛔ 按单侧词表裁）
  KNOWN.add('STALE_APPROVAL');   // R17（15 号档·应答时重算）：桌面审批票过期拒——扩展壳 HITL（vscode 弹窗）无此流，桌面私有码同 IO_ERROR 例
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

describe('差分台·格八 序列面（一串操作后的盘上总账——单调用回包永远看不出的那族）', () => {
  for (const seq of CORPUS.sequences ?? []) {
    it(`序列 ${seq.id}（逐步回包锚）`, async () => {
      const rep = await runSequence(seq);
      seqCache.set(seq.id, rep);
      for (const [i, s] of rep.steps.entries()) {
        expect(s.ok, `${seq.id}#${i} ${s.tool} ok 锚（实收 code=${s.code ?? '—'} msg=${s.message.slice(0, 100)}）`).toBe(s.expect.ok);
        if (s.expect.code !== undefined) expect(s.code, `${seq.id}#${i} ${s.tool} code 锚`).toBe(s.expect.code);
      }
    }, 30000);
  }
  it('终态基线对账：四条序列的整棵树 ⇔ shared/differentialBaseline.seq.json（VV_DIFF_UPDATE=1 重录）', async () => {
    const reps = await runAllSeqs();
    if (process.env.VV_DIFF_UPDATE === '1') {
      const out: Record<string, SeqState> = {};
      for (const r of reps) out[r.id] = r.state;
      fs.writeFileSync(SEQ_BASELINE_PATH, JSON.stringify(out, null, 1) + '\n');
      console.log(`[differentialRig] 序列基线重录 ${reps.length} 条 → shared/differentialBaseline.seq.json`);
      return;
    }
    expect(fs.existsSync(SEQ_BASELINE_PATH), '序列基线不在册——VV_DIFF_UPDATE=1 跑一遍生成后提交').toBe(true);
    const base = JSON.parse(fs.readFileSync(SEQ_BASELINE_PATH, 'utf8')) as Record<string, SeqState>;
    const diffs: string[] = [];
    for (const rep of reps) {
      const b = base[rep.id];
      if (!b) { diffs.push(`${rep.id}:基线缺这条序列（加序列要同批重录）`); continue; }
      diffs.push(...fmtSeqDiff(rep.id, compareSeqState(rep.state, b)));
    }
    for (const id of Object.keys(base)) if (!reps.some((r) => r.id === id)) diffs.push(`${id}:基线里的幽灵序列（语料已删——重录）`);
    expect(diffs, `序列终态漂移 ${diffs.length} 处（逐条点名到路径；有意变更＝重录并说明）`).toEqual([]);
  }, 120000);
  it('自证：compareSeqState 改哪报哪（缺/多/内容差/目录差逐族点名到路径）', () => {
    const a: SeqState = { files: { '<root>/x.v': 'one', '<root>/y.v': 'two' }, dirs: ['<root>', '<root>/sub'] };
    const b: SeqState = { files: { '<root>/x.v': 'ONE', '<root>/z.v': 'three' }, dirs: ['<root>'] };
    const d = compareSeqState(a, b);
    expect(d.content, 'x.v 内容差').toEqual(['<root>/x.v']);
    expect(d.missing, 'z.v 缺（b 有 a 没有）').toEqual(['<root>/z.v']);
    expect(d.extra, 'y.v 多（a 有 b 没有）').toEqual(['<root>/y.v']);
    expect(d.dirsMissing, '目录差同口径：b 有 a 没有＝缺').toEqual([]);
    expect(d.dirsExtra, 'sub 是 a 多出来的').toEqual(['<root>/sub']);
    expect(fmtSeqDiff('q', d)).toContain('q:内容差 <root>/x.v');
  });
  it('自证（集成）：真跑 seq.file-lifecycle，终态摘一颗文件 ⇒ 差分必点名那条路径', async () => {
    const rep = seqCache.get('seq.file-lifecycle') ?? await runSequence(CORPUS.sequences!.find((q) => q.id === 'seq.file-lifecycle')!);
    const tampered: SeqState = { files: { ...rep.state.files }, dirs: [...rep.state.dirs] };
    delete tampered.files['<root>/life2.v'];
    const d = compareSeqState(tampered, rep.state);
    expect(d.missing, '删了 life2.v 而差分不报＝序列面是摆设').toEqual(['<root>/life2.v']);
    expect(fmtSeqDiff('seq.file-lifecycle', d)).toContain('seq.file-lifecycle:缺 <root>/life2.v');
  }, 30000);
  it('双壳序列差分：differentialDesktop.seq.json 在场即比；不在场＝判定不了列清单', async () => {
    const reps = await runAllSeqs();
    if (!fs.existsSync(DESKTOP_SEQ_PATH)) {
      console.log(`[differentialRig] 桌面序列翼不在场——判定不了 ${reps.length} 条（${reps.map((r) => r.id).join(' ')}），移交账在册`);
      return;
    }
    const desk = JSON.parse(fs.readFileSync(DESKTOP_SEQ_PATH, 'utf8')) as Record<string, SeqState>;
    const diffs: string[] = [];
    for (const rep of reps) {
      const b = desk[rep.id];
      if (!b) { diffs.push(`${rep.id}:桌面翼缺这条序列`); continue; }
      diffs.push(...fmtSeqDiff(rep.id, compareSeqState(rep.state, b)));
    }
    // 名册三判（_序列真差在册）：名册外＝新差（红）；名册内差已消＝死条目（红，摘名册——只许降）
    const ROSTER = CORPUS._序列真差在册 ?? {};
    const fresh = diffs.filter((d) => !(d in ROSTER));
    const stale = Object.keys(ROSTER).filter((k) => k !== '_纪律' && !diffs.includes(k));
    if (diffs.length - fresh.length > 0) console.log(`[differentialRig] 序列在册真差 ${diffs.length - fresh.length} 颗（移交双壳同批）`);
    const bad = [...fresh.map((x) => `新真差 ${x}`), ...stale.map((x) => `${x}（差已消——从 _序列真差在册 摘掉）`)];
    expect(bad, `两壳序列终态判据（新差/死条目逐条点名到路径）`).toEqual([]);
  }, 120000);
});
