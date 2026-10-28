// R308／#193：**RPC 线**（webview→宿主）运行时两壳成对尺——同一颗请求喂两具壳的入口，比交回来的那张脸。
//
// 为什么这一刀值得存在：#193 前面那几束量的都是 **agent 那条 mcp 桥**（`{id,tool,args}` → `{id,ok,result}`，
// R302／R303／#197 三把尺），而桌面每天在跑的另一张脸——画布与首页用的 `{vvh:'req',method,args}` →
// `{vvh:'res',id,ok,data}`——此前⛔ 有任何尺在两壳之间**真打过**。它只有静态方法名对账（`tauriMirror`），
// 而名字对上≠回包对上（R301 收的 `path`⇄`uri`、裸图⇄`{bindings}` 就是"名字都对、键集分家"那族的脸）。
// 人面吃的是这张脸：它错了，屏幕上直接少一句。
//
// 两翼怎么对齐到**同一张面**：扩展壳＝`dispatch.ts::dispatchAndReply(context, post, msg)`（webview 那条
// `vvh:'req'` 的唯一回包形状），桌面＝`protocol.rs::rpc_reply(root, parsed, desktop)`（`vvh_request` 的 Rpc 支路
// 抽出来的那一颗——闸→**唯一 dispatch**→账→信封，两壳同一条硬序）。post 那颗对象先 `JSON.stringify` 往返：
// `data: undefined` 这类键**只有过了 wire 才真的消失**，⛔ 拿内存里的对象当形状读数。
//
// 桌面那一翼的形状＝名册 `deskEnvelope`／`deskData`（`shared/rpcReplyFaces.json`），那两列由 cargo
// `rpc_line_replies_pair_across_the_two_shells` **两向**钉着（记歪＝那边先红），⛔ 这里手抄。
//
// ⚠ 射程（R318／#193 后）：State-only 那批臂已在两壳各化 root 直调（生产的 root ≡ `project_root(state)`，
// 零行为差；成功支真写盘/真读盘），本片只摆**真要 AppHandle 的臂＋闸前拒单**——`newDoc` 缺必填那颗**故意**
// 走桌面射程外的臂名，靠"拒单必须先于宿主动作"这条硬序把那一发挡在回调之前（桌面臂里那颗回调被调到就红＝
// ⛔ 假成功凑覆盖）。`dataShape:"null"` 案＝两壳同交 null 的那张脸（键在信封、值为空）：两翼都显式验
// `data` 真 null，⛔ 靠「漏验＝绿」放行。其余臂的运行时成对仍欠——欠哪几颗、为什么摆不出＝名册
// `notInScope` 逐颗点名带理由，且与本档同批由「射程自证」那一格两向钉着（⛔ 静默掉出射程，也⛔ 让名单过期成幽灵）。
// 闸②端点与闸③档案同样⛔ 在册：扩展壳那份 `.vv/api.json` 在 activate 落定、桌面逐枪重折（#174 登记的读取时机分岔），两翼不同答＝量的是时机而⛔ 形状。
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'path';
import { verdictFor } from '../../shared/apiVerdicts';
import type { AuditLine } from '../../extension/src/apiAudit';

const ROOT = path.resolve(__dirname, '..', '..');
type Stub = typeof import('./vscodeApiStub');

let vscode: Stub;
beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine();
});

const ctx = () => ({
  subscriptions: [] as any[],
  extensionUri: vscode.Uri.file('D:/vv-studio/vscode/extensions/verilog-visualizer'),
  globalStorageUri: vscode.Uri.file('C:/Users/x/AppData/Roaming/VV/User/globalStorage/local.verilog-visualizer-vscode'),
  extensionMode: 1,
});

type RpcCase = {
  case: string;
  method: string;
  args?: Record<string, unknown>;
  expect: 'ok' | 'fail';
  expectCode?: string;
  /** R318：`"null"`＝两壳 data 同交 null 的那张脸（键在信封、值为空）——两翼的尺都显式验 data 真 null。 */
  dataShape?: 'null';
  seed?: Array<{ rel: string; text: string }>;
  deskEnvelope: string[];
  deskData?: string[];
  /** R319／#193②：嵌套逐字段——点路径→键集；`path[]`＝数组元素的键集（⛔ 空数组过闸）。只长在 ok 且 dataShape 非 null 的案上。 */
  deskNested?: Record<string, string[]>;
};
const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared/rpcReplyFaces.json'), 'utf8')) as {
  cases: RpcCase[];
  diverge: Array<{ case: string; keys: string[]; why: string }>;
  divergeOk: { keys: string[]; why: string };
  notInScope: Array<{ method: string; why: string }>;
};
const contract = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/api/vv-api.defaults.json'), 'utf8')) as
  { tools: Record<string, { surfaces?: string[] }> };

const sorted = (a: string[]) => [...a].sort();
const diff = (a: string[], b: string[]) => a.filter((k) => !b.includes(k));
const divOf = (name: string) => roster.diverge.find((d) => d.case === name)?.keys ?? [];
// 一翼独有的允许名单：逐案那颗＋所有成功案共用的那一维（`divergeOk` 的存在＝六案重复抄同一句理由必然改一忘五）。
const allowedOf = (c: RpcCase) => [...divOf(c.case), ...(c.expect === 'ok' ? roster.divergeOk.keys : [])];

describe('① 名册自证（⛔ 量过的形状没抄回去・⛔ 让射程变窄＝尺变聋）', () => {
  it('每案齐件・没留待量占位・成功与拒单两族都在', () => {
    expect(roster.cases.length, '名册读空＝这把尺⛔ 开火').toBeGreaterThanOrEqual(8);
    const names = roster.cases.map((c) => c.case);
    expect(new Set(names).size, `重名的案＝两格互相顶包：${names.filter((v, i) => names.indexOf(v) !== i).join('/')}`).toBe(names.length);
    let okCount = 0;
    let failCount = 0;
    for (const c of roster.cases) {
      expect((c.case ?? '').trim(), '有一案没名字＝红了也说不出是哪格').not.toBe('');
      expect((c.method ?? '').trim(), `${c.case}：没点名要打哪颗方法`).not.toBe('');
      expect(['ok', 'fail'].includes(c.expect), `${c.case}：expect 只许 ok／fail（⛔ 让"没答"混进读数）`).toBe(true);
      expect(c.deskEnvelope.length, `${c.case}：⛔ 记桌面信封键集`).toBeGreaterThanOrEqual(3);
      expect(sorted(c.deskEnvelope).join(','), `${c.case}：信封名册有重复键＝差集会因顺序而假红`)
        .toBe(Array.from(new Set(c.deskEnvelope)).sort().join(','));
      expect(c.deskEnvelope, `${c.case}：名册那列没记 vvh／ok＝抄的⛔ 是这张脸`).toEqual(expect.arrayContaining(['vvh', 'ok', 'id']));
      expect(JSON.stringify(c.deskEnvelope) + JSON.stringify(c.deskData ?? []), `${c.case}：名册里还留着待量占位`).not.toMatch(/待量|TBD/);
      if (c.expect === 'ok') {
        okCount += 1;
        if (c.dataShape === 'null') {
          // 成对的脸＝两壳同交 null：deskData 该是空列（键集这一维不适用），值这一维由②显式验 data 真 null。
          expect(c.deskData ?? [], `${c.case}：dataShape:null 而 deskData ⛔ 是空列＝那一维该由「data 真 null」来量`).toEqual([]);
        } else {
          expect((c.deskData ?? []).length, `${c.case}：成功那支⛔ 记 data 顶层键集＝这一格只量了信封`).toBeGreaterThan(0);
        }
      } else {
        failCount += 1;
        expect((c.expectCode ?? '').trim(), `${c.case}：⛔ 说该回哪颗码＝只比键集会放过"同一颗输入两种拒"`).not.toBe('');
        expect(c.deskData ?? [], `${c.case}：摇头那支⛔ 该有 data 那颗键（缺＝没说，Null＝说了是空）`).toEqual([]);
      }
      // R319：deskNested 只长在 ok 且 dataShape 非 null 的案上（fail 案没有 data、null 案没有键集可嵌）。
      if (c.expect !== 'ok' || c.dataShape === 'null') {
        expect(c.deskNested, `${c.case}：deskNested 只长在 ok 且 dataShape 非 null 的案上`).toBeUndefined();
      } else {
        for (const p of Object.keys(c.deskNested ?? {})) {
          const keys = c.deskNested![p] ?? [];
          expect(p.trim(), `${c.case}：deskNested 路径空`).not.toBe('');
          expect(p.split('.').filter(Boolean).length, `${c.case}：deskNested ${p} 路径里没有一颗真段`).toBeGreaterThan(0);
          expect(keys.length, `${c.case}：deskNested ${p} 空键列＝量了个寂寞`).toBeGreaterThan(0);
          expect(new Set(keys).size, `${c.case}：deskNested ${p} 重复键＝差集会因顺序而假红`).toBe(keys.length);
          const head = p.replace(/\[\]$/, '').split('.')[0];
          expect(c.deskData ?? [], `${c.case}：deskNested ${p} 的首段 ${head} ⛔ 在 deskData＝路径到不了那颗对象`).toContain(head);
        }
      }
      for (const s of c.seed ?? []) {
        expect((s?.rel ?? '').trim(), `${c.case}：种档没给落点＝两翼都种不进`).not.toBe('');
        expect(typeof s?.text, `${c.case}：种档 ${s.rel} 没给正文`).toBe('string');
      }
      // 在册性：除那颗故意的「未知方法」，每案的方法都要在契约里且带 rpc 端点（⛔ 拿一颗没在册的名字冒充射程）。
      if (c.method !== 'noSuchMethod') {
        const entry = contract.tools[`host.${c.method}`];
        expect(entry, `${c.case}：host.${c.method} 契约查无此颗＝扩展壳那翼打不出来`).toBeDefined();
        expect(entry!.surfaces, `${c.case}：那颗⛔ 带 rpc 端点＝量的⛔ 是这条线`).toContain('rpc');
      } else {
        expect(contract.tools['host.noSuchMethod'], '那颗哨兵⛔ 是真在册（它验的就是未登记那一支）').toBeUndefined();
      }
    }
    expect(okCount, `${okCount} 颗成功脸：整片⛔ 摆成功＝信封那半颗没证人`).toBeGreaterThanOrEqual(5);
    expect(failCount, `${failCount} 颗拒单：整片⛔ 摆摇头＝码与 hint 没证人`).toBeGreaterThanOrEqual(3);
    // R319：嵌套维度别悄悄退化成没人用——至少三案真声明（顶层键集那维有了证人，嵌套这维也要有）。
    const nestedCases = roster.cases.filter((c) => c.deskNested && Object.keys(c.deskNested).length > 0);
    expect(nestedCases.length, `嵌套逐字段那维只剩 ${nestedCases.length} 案在量＝deskNested 在往「只量顶层」那一头漂`).toBeGreaterThanOrEqual(3);
  });

  it('射程自证：RPC_METHODS ⇔（cases 覆盖的方法 ∪ notInScope）两向相等', async () => {
    // 为什么这颗要活着：`_射程` 那段散文写「共几颗」迟早会漂（名册 866／812），而**散文管不住掉队**。
    // 这一格把名册变成一份必须表态的册子：rpc 面加一颗方法而这边⛔ 摆案也⛔ 说为什么摆不出＝当场红；
    // notInScope 里那颗后来真摆进 cases 了（名单过期）也红——两边都⛔ 静默。
    process.env.VV_MCP = 'off';
    const { RPC_METHODS } = await import('../../extension/src/dispatch');
    const methods: string[] = [...RPC_METHODS];
    const covered = Array.from(new Set(roster.cases.map((c) => c.method))).filter((m) => m !== 'noSuchMethod');
    const skipped = roster.notInScope.map((r) => r.method);
    for (const r of roster.notInScope) {
      expect((r.why ?? '').trim(), `${r.method}：说⛔ 摆得出却没理由＝那颗排除是拍的`).not.toBe('');
      expect(methods, `${r.method}：notInScope 点了一颗⛔ 在 rpc 名册上的方法（幽灵条目）`).toContain(r.method);
      expect(covered, `${r.method}：既在册⛔ 摆（notInScope）又真摆了（cases）＝两句话打架`).not.toContain(r.method);
    }
    expect(new Set(skipped).size, 'notInScope 重复点名').toBe(skipped.length);
    const union = [...covered, ...skipped].sort();
    expect(diff(methods, union), `掉出成对射程而⛔ 表态：${diff(methods, union).join(', ')}`).toEqual([]);
    expect(diff(union, methods), `名册点了 rpc 名册外的方法：${diff(union, methods).join(', ')}`).toEqual([]);
    // 尺聋正件：射程内的读面至少摆得出四颗（⛔ 整片只剩拒单＝「成对」退化成「两壳都报错也配上了」）。
    expect(covered.filter((m) => roster.cases.some((c) => c.method === m && c.expect === 'ok'))
      .length, '成功那族的覆盖面掉颗＝这把尺在往「只量拒单」那一头漂').toBeGreaterThanOrEqual(4);
  });

  it('豁免元数据完整；divergeOk 只点成功那族且⛔ 空', () => {
    expect(roster.divergeOk.keys.length, 'divergeOk ⛔ 点名任何键＝空豁免').toBeGreaterThan(0);
    expect((roster.divergeOk.why ?? '').trim(), 'divergeOk 没带理由').not.toBe('');
    expect(new Set(roster.divergeOk.keys).size, 'divergeOk 重复键').toBe(roster.divergeOk.keys.length);
    expect(new Set(roster.diverge.map((d) => d.case)).size, '同案的分岔不能重复登记').toBe(roster.diverge.length);
    for (const d of roster.diverge) {
      expect(d.keys.length, `${d.case}：空豁免`).toBeGreaterThan(0);
      expect(new Set(d.keys).size, `${d.case}：重复豁免键`).toBe(d.keys.length);
      expect((d.why ?? '').trim(), `${d.case}：diverge 没带理由`).not.toBe('');
      const c = roster.cases.find((x) => x.case === d.case);
      expect(c, `diverge 点了名册没有的案：${d.case}`).toBeDefined();
      // 允许名单⛔ 许把两翼都有的键写进来当幌子（那种键本就构不成差集，写在名册里＝养一颗瞎闸）。
      expect(diff(d.keys, c!.deskEnvelope).length, `${d.case}：diverge 里混进了桌面名册本来就有的键`).toBe(d.keys.length);
    }
  });
});

describe('② 两翼真打：同一颗请求，扩展壳实交 ⇔ 名册记的桌面形状', () => {
  it('逐案：下落相等・码相等・信封与 data 顶层键集配对（差集要点名且⛔ 过期）', async () => {
    process.env.VV_MCP = 'off';
    vscode.resetMachine({
      appRoot: 'D:/vv-studio/vscode',
      workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }],
    });
    await vscode.workspace.fs.createDirectory(vscode.Uri.file('D:/p/.vv'));
    // `getConfig` 的 `editorFontSize` 由宿主配置直读（`dispatch.ts:300`）。桩不答那颗 ⇒ 扩展壳交 `undefined`
    // ⇒ JSON 往返把键整颗抹掉 ⇒ 尺会报「只在桌面」——那是**假宿主的缺席**，⛔ 两壳的形状分岔（真 VS Code 有默认值）。
    // 所以这里显式喂一颗真宿主会给的值；两壳那颗数的**语义**分岔（宿主字号 ⇄ 桌面恒 null）归值级判据，⛔ 这把尺的维度。
    vscode.state.configValues['editor.fontSize'] = 12;
    const ext = await import('../../extension/src/extension');
    const audit = await import('../../extension/src/apiAudit');
    audit.__resetAuditForTest();
    ext.activate(ctx() as never);
    await new Promise((r) => setTimeout(r, 0));
    const { dispatchAndReply } = await import('../../extension/src/dispatch');

    // 案间⛔ 串味：每一案开打前把名册里出现过的落点全摘掉（上一颗种的 notes.txt 不清，
    // 「射程外」那一案就变成「真读到了」＝尺当场聋）。
    const seedRels = Array.from(new Set(roster.cases.flatMap((c) => (c.seed ?? []).map((s) => s.rel))));
    const rowsBefore = (await rpcRows(audit)).length;

    const fails: string[] = [];
    const done: string[] = [];
    const verdicts: string[] = [];
    for (const c of roster.cases) {
      for (const rel of seedRels) await vscode.workspace.fs.delete(vscode.Uri.file(`D:/p/${rel}`), { useTrash: false });
      for (const s of c.seed ?? []) vscode.seedText(`D:/p/${s.rel}`, s.text);

      const reqId = `req-${c.case}`;
      const posted: unknown[] = [];
      try {
        await dispatchAndReply(ctx() as never, (m) => posted.push(m), { id: reqId, method: c.method, args: c.args ?? {} });
      } catch (e) {
        fails.push(`${c.case}：这一发没打成（${(e as Error).message.slice(0, 120)}）＝扩展壳那翼⛔ 在场，成对无从问起`);
        continue;
      }
      if (posted.length !== 1) {
        fails.push(`${c.case}：post 了 ${posted.length} 张脸（要恰一颗）＝人面会看见两句或一句都没有`);
        continue;
      }
      // 过一趟 wire：`data: undefined` 这类那颗键在这里才**真的消失**（⛔ 拿内存对象当形状读数）。
      const out = JSON.parse(JSON.stringify(posted[0])) as Record<string, any>;
      const envKeys = Object.keys(out);
      const dataKeys = out.data && typeof out.data === 'object' && !Array.isArray(out.data) ? Object.keys(out.data) : [];
      const wantEnvelope = c.deskEnvelope;
      const wantData = c.expect === 'ok' ? (c.deskData ?? []) : [];
      const extOnly = [...diff(envKeys, wantEnvelope), ...(c.expect === 'ok' ? diff(dataKeys, wantData) : [])];
      const deskOnly = [...diff(wantEnvelope, envKeys), ...(c.expect === 'ok' ? diff(wantData, dataKeys) : [])];
      const allowed = allowedOf(c);

      if (out.vvh !== 'res') fails.push(`${c.case}：信封⛔ 是 vvh=res（交回 ${JSON.stringify(out).slice(0, 90)}）`);
      if (out.id !== reqId) fails.push(`${c.case}：回包没照实带请求那颗 id（交回 ${String(out.id)}）`);
      if (out.ok !== (c.expect === 'ok')) {
        fails.push(`${c.case}：扩展壳答了相反的下落（expect=${c.expect} 而 ok=${String(out.ok)}，句子：${String(out.error).slice(0, 90)}）＝⛔ 是形状分岔而是这一枪⛔ 走到实体`);
      }
      if (c.expect === 'fail' && out.code !== c.expectCode) {
        fails.push(`${c.case}：拒码分岔＝期望 ${c.expectCode} 而扩展壳交 ${String(out.code)}（句子：${String(out.error).slice(0, 90)}）`);
      }
      if (c.expect === 'ok' && c.dataShape === 'null') {
        if (out.data !== null) {
          fails.push(`${c.case}：dataShape:null＝扩展壳 data 该交 null（交回 ${JSON.stringify(out.data)?.slice(0, 90)}）——键在信封、值为空，也是一张要成对的脸`);
        }
      } else if (c.expect === 'ok' && dataKeys.length === 0) {
        fails.push(`${c.case}：扩展壳回包的 data ⛔ 是对象＝这一格量不到键集（交回 ${JSON.stringify(out.data)?.slice(0, 90)}）`);
      }
      const unAllowedExt = diff(extOnly, allowed);
      const unAllowedDesk = diff(deskOnly, allowed);
      if (unAllowedExt.length) {
        fails.push(`${c.case}｜键集分岔：只在扩展壳 ${unAllowedExt}（扩展壳实交 ${sorted(envKeys)}＋${sorted(dataKeys)} ↔ 名册 ${sorted(wantEnvelope)}＋${sorted(wantData)}）——要么两边同形，要么进 diverge 并说理由`);
      }
      if (unAllowedDesk.length) {
        fails.push(`${c.case}｜键集分岔：只在桌面 ${unAllowedDesk}（名册 ${sorted(wantEnvelope)}＋${sorted(wantData)} ↔ 扩展壳实交 ${sorted(envKeys)}＋${sorted(dataKeys)}）——要么两边同形，要么进 diverge 并说理由`);
      }
      // R319／#193②：嵌套逐字段——deskNested 每条路径真走到那颗对象／数组，键集两向比；
      // `[]` 那族⛔ 空数组过闸（种档要真种出元素，「漏验＝绿」那族）。
      let nestedOk = true;
      for (const [p, wantKeys] of Object.entries(c.deskNested ?? {})) {
        const isElem = p.endsWith('[]');
        let cur: any = out.data;
        for (const seg of (isElem ? p.slice(0, -2) : p).split('.').filter(Boolean)) cur = cur?.[seg];
        if (isElem) {
          if (!Array.isArray(cur) || cur.length === 0) {
            fails.push(`${c.case}｜deskNested ${p}：空数组/非数组＝元素键集无从对（种档要真种出元素可比）`);
            nestedOk = false;
            continue;
          }
          cur.forEach((el: any, j: number) => {
            const got = el && typeof el === 'object' && !Array.isArray(el) ? Object.keys(el) : [];
            const m = diff(wantKeys, got);
            const x = diff(got, wantKeys);
            if (m.length || x.length) {
              fails.push(`${c.case}｜deskNested ${p}[${j}] 键集分岔：名册缺 ${m}／扩展壳多 ${x}（扩展壳实交 ${sorted(got)} ↔ 名册 ${sorted(wantKeys)}）`);
              nestedOk = false;
            }
          });
        } else {
          const got = cur && typeof cur === 'object' && !Array.isArray(cur) ? Object.keys(cur) : [];
          const m = diff(wantKeys, got);
          const x = diff(got, wantKeys);
          if (m.length || x.length) {
            fails.push(`${c.case}｜deskNested ${p} 键集分岔：名册缺 ${m}／扩展壳多 ${x}（扩展壳实交 ${sorted(got)} ↔ 名册 ${sorted(wantKeys)}）`);
            nestedOk = false;
          }
        }
      }
      // 反查过期：允许名单里每一颗现在**确实**还一翼独有（产品已对齐而名单没摘＝下一任读不到分岔会以为还在）。
      const observed = sorted([...deskOnly, ...extOnly]);
      if (observed.join(',') !== sorted(allowed).join(',')) {
        fails.push(`${c.case}：实际差集 ${observed.join(',') || '(无)'} 与登记的豁免 ${sorted(allowed).join(',') || '(无)'} 不等（过期／方向错）`);
      }
      const okShape = !unAllowedExt.length && !unAllowedDesk.length && observed.join(',') === sorted(allowed).join(',');
      const okDown = out.ok === (c.expect === 'ok')
        && (c.expect === 'ok' ? (c.dataShape === 'null' ? out.data === null : dataKeys.length > 0) : out.code === c.expectCode);
      if (okShape && okDown && nestedOk) done.push(c.case);
      verdicts.push(c.expect === 'ok' ? 'auto' : verdictFor(c.expectCode ?? 'HANDLER_ERROR'));
    }

    // 每一发都要在账上留下一行（§9.5「每次调用必进账，含被拒」在**人面**这条线上的那一半）。
    const rows = (await rpcRows(audit)).slice(rowsBefore);
    if (rows.length !== roster.cases.length) {
      fails.push(`账上 rpc 线只多了 ${rows.length} 行（名册现读 ${roster.cases.length} 案）＝有那一发静默没进账`);
    }
    if (sorted(rows.map((r) => r.verdict)).join(',') !== sorted(verdicts).join(',')) {
      fails.push(`账上 verdict 的分布与判据主人（shared/apiVerdicts）对不上：账 ${sorted(rows.map((r) => r.verdict)).join(',')} ↔ 预期 ${sorted(verdicts).join(',')}`);
    }
    const subjects = Array.from(new Set(rows.map((r) => r.subject)));
    if (subjects.join(',') !== 'ui') fails.push(`人面那一枪的账上身份要 ui，实交 ${subjects.join(',')}`);

    expect(fails, fails.join('\n')).toEqual([]);
    expect(done.length, `真打并配上对的案数掉到 ${done.length}＝这把尺八成聋了（名册现读 ${roster.cases.length} 案）`)
      .toBe(roster.cases.length);
  }, 30000);
});

/** 读当日账里 **rpc 线** 那几行（字段名与桌面 `audit.rs::log` 同一套；两壳各数各的，⛔ 拿这条线的行数去配那条线）。 */
async function rpcRows(audit: typeof import('../../extension/src/apiAudit')) {
  await audit.auditChannelState(ctx() as never);
  await audit.flushAudit(ctx() as never);
  const file = vscode.Uri.file(`D:/p/.vv/audit/trace-${new Date().toISOString().slice(0, 10)}.jsonl`);
  let raw = '';
  try { raw = new TextDecoder().decode(await vscode.workspace.fs.readFile(file)); } catch { return [] as AuditLine[]; }
  const rows = raw.trim().split('\n').filter(Boolean).map((s) => JSON.parse(s) as AuditLine);
  return rows.filter((r) => r.channel === 'rpc');
}
