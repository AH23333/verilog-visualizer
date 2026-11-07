// #13 P3-a（USER_TOOLS 设计稿 §2/§3/§6）：user.* 会话级机制的台架——manifest 校验族＋禁词扫描＋
// selfTest 拒装三态＋沙箱逃逸探针七档＋解冻反向自证＋撞名＋版本纪律。
// 正本＝shared/userTools.ts（纯判定）＋extension/src/userTools.ts（注册表＋vm 沙箱）。
// P3-b 续块（§4.3–4.5/§8）：listTools/rollbackTool/uninstallTool 三颗管理臂＋F1 冲突档＋B3 段＋B2① 双哈希——
// 臂层走 executeTool 真打（审批面＝modalChoice 驱动，与 sys.exec 格同法）。
// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import * as path from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { validateManifest, scanForbidden, shapeMatch, UserToolReject } from '../../shared/userTools';
import { installSessionTool, installProjectTool, loadProjectTools, rollbackProjectTool, uninstallProjectTool, lookupUserTool, runUserTool, uninstallUserTool, listUserTools, rollbackUserTool, __resetUserTools, UserToolFault, SELFTEST_MINI_GRAPH, type UserToolsFs } from '../../extension/src/userTools';
import * as vm from 'node:vm';

type Stub = typeof import('./vscodeApiStub');

const GOOD_SCRIPT = `export function run(input) { return { ok: true, nets: ((input.graph && input.graph.nets) || []).length, echo: (input.params && input.params.echo) || null }; }`;
const GOOD_MANIFEST = {
  name: 'netcount', title: '数 net', version: 'v1.0.0', inputSchema: { type: 'object' }, returns: '{ok,nets,echo}',
  selfTest: { input: {}, expectShape: { ok: true, nets: 0, echo: null } },
};
const BUILTIN = ['graph.read', 'sys.listTools', 'fs.writeTextFile'];

beforeEach(() => __resetUserTools());

describe('user.* P3-a（会话级自建工具）——校验族＋沙箱＋selfTest＋逃逸探针', () => {
  it('A2 拒装族逐档：缺 selfTest／perm:write／撞内置名（大小写变体）／保留前缀写法／词表外键／坏 version——全 SCHEMA_INVALID 带人话', () => {
    expect(() => validateManifest({ ...GOOD_MANIFEST, selfTest: undefined }, BUILTIN)).toThrowError(UserToolReject);
    expect(() => validateManifest({ ...GOOD_MANIFEST, perm: 'write' }, BUILTIN)).toThrowError(/永远没有写面/);
    expect(() => validateManifest({ ...GOOD_MANIFEST, name: 'Graph.Read' }, BUILTIN)).toThrowError(/撞内置/);
    expect(() => validateManifest({ ...GOOD_MANIFEST, name: 'user.netcount' }, BUILTIN)).toThrowError(/双写/);
    expect(() => validateManifest({ ...GOOD_MANIFEST, extra: 1 }, BUILTIN)).toThrowError(/词表外键/);
    expect(() => validateManifest({ ...GOOD_MANIFEST, version: '1.0' }, BUILTIN)).toThrowError(/semver/);
  });

  it('B1 全流程：装上⇒在册（listUserTools 带 sha256＋source session）⇒跑出真值（nets＝SELFTEST_MINI_GRAPH 的 1）⇒卸载⇒查无', () => {
    const e = installSessionTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {});
    expect(e.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(listUserTools().map((t) => t.name)).toEqual(['user.netcount']);
    expect(lookupUserTool('user.netcount')?.version).toBe('v1.0.0');
    const out = runUserTool(e, { graph: SELFTEST_MINI_GRAPH, params: { echo: 'hi' } }, {}) as Record<string, unknown>;
    expect(out).toEqual({ ok: true, nets: 1, echo: 'hi' });
    expect(uninstallUserTool('netcount')).toBe(true);
    expect(lookupUserTool('user.netcount')).toBeNull();
    expect(listUserTools()).toEqual([]);
  });

  it('D1 selfTest 三态：expectShape 多写一颗键⇒SELFTEST_FAILED 带键名；selfTest 里 while(1)⇒SELFTEST_FAILED（⛔ TOOL_TIMEOUT 混词）；形状不合＝零注册', { timeout: 20000 }, () => {
    const badShape = { ...GOOD_MANIFEST, selfTest: { input: {}, expectShape: { ok: true, nets: 0, ghost: 0 } } };
    expect(() => installSessionTool({ script: GOOD_SCRIPT, manifest: badShape }, BUILTIN, {})).toThrowError(/ghost/);
    expect(lookupUserTool('user.netcount'), '拒装＝零注册（⛔ 半截）').toBeNull();
    const spin = { ...GOOD_MANIFEST, name: 'spinner', selfTest: { input: {}, expectShape: { ok: true } } };
    expect(() => installSessionTool({ script: `export function run(){ while(1){} }`, manifest: spin }, BUILTIN, {})).toThrowError(/selfTest 跑超时/);
    expect(lookupUserTool('user.spinner')).toBeNull();
  });

  it('A3 逃逸探针：①constructor 链 ②globalThis ③import( ④fetch ⑤run 里 while(1) ⑥返回 Promise ⑦返回 BigInt——各归各码', { timeout: 20000 }, () => {
    // ①–④：禁词扫描拒装（扫描是闸；运行时无绑定是墙——下面 B 格单验墙）
    for (const [i, body] of [
      `this.constructor.constructor('return 1')()`,
      `globalThis.process`,
      `import('fs')`,
      `fetch('http://x')`,
    ].entries()) {
      const m = { ...GOOD_MANIFEST, name: `probe${i}` };
      expect(() => installSessionTool({ script: `export function run(){ ${body} }`, manifest: m }, BUILTIN, {}), `探针${i + 1} 禁词拒装`).toThrowError(UserToolReject);
    }
    // ⑤ while(1) 装在 selfTest 干净的壳里、run 里才转——runTool 超时＝TOOL_TIMEOUT
    const spinRun = { ...GOOD_MANIFEST, name: 'spinrun', selfTest: { input: {}, expectShape: { ok: true, nets: 0, echo: null } } };
    installSessionTool({ script: `export function run(input){ if (input.params && input.params.spin) { while(1){} } return { ok: true, nets: 0, echo: null }; }`, manifest: spinRun }, BUILTIN, {});
    expect(() => runUserTool(lookupUserTool('user.spinrun')!, { params: { spin: true } }, {})).toThrowError(UserToolFault);
    expect(() => runUserTool(lookupUserTool('user.spinrun')!, { params: { spin: true } }, {})).toThrowError(/超.*ms 帽/);
    // ⑥ 返回 Promise（同步语义⛔ thenable）
    const pr = { ...GOOD_MANIFEST, name: 'promiser' };
    installSessionTool({ script: `export function run(input){ if (input.params && input.params.p) return Promise.resolve({}); return { ok: true, nets: 0, echo: null }; }`, manifest: pr }, BUILTIN, {});
    expect(() => runUserTool(lookupUserTool('user.promiser')!, { params: { p: true } }, {})).toThrowError(/thenable/);
    // ⑦ 返回 BigInt（不可 JSON 化）
    const bi = { ...GOOD_MANIFEST, name: 'bigger' };
    installSessionTool({ script: `export function run(input){ if (input.params && input.params.b) return { ok: true, nets: 0n, echo: null }; return { ok: true, nets: 0, echo: null }; }`, manifest: bi }, BUILTIN, {});
    expect(() => runUserTool(lookupUserTool('user.bigger')!, { params: { b: true } }, {})).toThrowError(/不可 JSON 化/);
  });

  it('A3-b 解冻反向自证：把冻结白名单换成「带 process 的上下文」⇒探针①必须成功——证明探针咬得住沙箱配置（生产白名单没有它⇒①炸）', () => {
    // 对照：生产白名单里 run 探针①（不经 install——直吃 sandboxRun 判定件绕开扫描闸，量的是**墙**）
    const probe = `export function run(){ return this.constructor.constructor('return typeof process')(); }`;
    // 生产墙（sandboxRun 的白名单上下文）：探针①＝炸或 'undefined'
    const wall = runUserToolSafe(probe);
    expect(wall === 'undefined' || wall === null, `生产白名单里探针①吃不到 process（现读 ${wall}）`).toBe(true);
    // 解冻（墙开洞：上下文里塞 process）⇒探针①必须成功＝探针真在咬配置
    const openCtx = vm.createContext({ process });
    const fn = vm.runInContext(`(() => { function run(){ return this.constructor.constructor('return typeof process')(); } return run; })()`, openCtx) as () => string;
    expect(fn(), '解冻后探针①必须成功（它吃不到＝探针本身是摆设）').toBe('object');
    function runUserToolSafe(script: string): string | null {
      try {
        const out = runUserTool({ name: 'p', title: 'p', version: 'v1.0.0', script, sha256: '', installedAt: '', manifest: GOOD_MANIFEST as never, source: 'session', versions: ['v1.0.0'] }, { params: {} }, {});
        return typeof out === 'string' ? out : null;
      } catch { return null; }
    }
  });

  it('G1/F1：撞内置名拒装（不区分大小写）；同版同 sha 幂等拒 ALREADY_EXISTS、异版＝替换（会话级只留当前版）', () => {
    installSessionTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {});
    expect(() => installSessionTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {})).toThrowError(/已在册/);
    const v2 = { ...GOOD_MANIFEST, version: 'v1.1.0' };
    const e2 = installSessionTool({ script: GOOD_SCRIPT + '\n// v2', manifest: v2 }, BUILTIN, {});
    expect(e2.version, '异版＝替换（会话级只留当前版）').toBe('v1.1.0');
    expect(listUserTools().length).toBe(1);
  });

  it('shapeMatch 判据钉：逐键存在＋类型相等（值不比）；嵌套点路径报缺席键', () => {
    expect(shapeMatch({ ok: true, nets: 0 }, { ok: false, nets: 42 })).toBeNull();
    expect(shapeMatch({ a: { b: 0 } }, { a: {} })).toBe('a.b');
    expect(shapeMatch({ a: [0] }, { a: [1, 2, 3] })).toBeNull();
    expect(shapeMatch({ a: 'x' }, { a: 1 })).toBe('a');
  });

  it('P3-e 成对夹具（parity）：shared/userToolsFixtures.json 三族案全吃——桌面 Rust 镜像吃同一颗（cargo userTools fixtures 格）', () => {
    const fx = JSON.parse(readFileSync('shared/userToolsFixtures.json', 'utf8')) as {
      manifestCases: Array<{ case: string; builtinIds?: string[]; manifest: unknown; expect: { ok?: boolean; reject?: string; messageContains?: string; name?: string } }>;
      forbiddenCases: Array<{ case: string; script: string; expect: string }>;
      shapeCases: Array<{ case: string; expectShape: unknown; actual: unknown; expect: string | null }>;
    };
    expect(fx.manifestCases.length, '夹具⛔ 空转').toBeGreaterThanOrEqual(8);
    expect(fx.forbiddenCases.length).toBeGreaterThanOrEqual(8);
    expect(fx.shapeCases.length).toBeGreaterThanOrEqual(5);
    for (const c of fx.manifestCases) {
      const run = () => validateManifest(c.manifest, c.builtinIds ?? BUILTIN);
      if (c.expect.reject) {
        let err: unknown;
        try { run(); } catch (e) { err = e; }
        expect(err, `${c.case}：该拒没拒`).toBeInstanceOf(UserToolReject);
        expect((err as UserToolReject).code, c.case).toBe(c.expect.reject);
        expect(String((err as Error).message), `${c.case}：人话关键片段`).toContain(c.expect.messageContains);
      } else {
        expect(run().name, c.case).toBe(c.expect.name);
      }
    }
    for (const c of fx.forbiddenCases) {
      let err: unknown;
      try { scanForbidden(c.script); } catch (e) { err = e; }
      if (c.expect === 'clean') expect(err, `${c.case}：干净脚本被误杀`).toBeUndefined();
      else {
        expect(err, `${c.case}：禁词没咬着`).toBeInstanceOf(UserToolReject);
        expect(String((err as Error).message), c.case).toContain(c.expect.slice(4).replace('[', ''));
      }
    }
    for (const c of fx.shapeCases) {
      expect(shapeMatch(c.expectShape, c.actual), c.case).toBe(c.expect);
    }
  });
});

// ─────────────── P3-b/c/d 共享的宿主台架（executeTool 臂层真打；审批面＝modalChoice/modalQueue 驱动） ───────────────
let vscode: Stub;
let executeTool: (ctx: never, caller: never, id: string, args: Record<string, unknown>) => Promise<unknown>;
const AGENT = { surface: 'mcp', subject: 'agent', interactive: false } as const;
const ROOT = path.resolve(__dirname, '..', '..');
/** 拒单码在 ToolError.code 上（message 是人话，⛔ 拿 toThrow 正则去撞码串——P3-b 首跑踩过）。 */
const codeOf = (e: unknown) => (e as { code?: unknown })?.code;

async function boot() {
  process.env.VV_MCP = 'off';
  vscode = await import('vscode') as unknown as Stub;
  vscode.resetMachine({
    appRoot: 'D:/vv-studio/vscode',
    workspaceFolders: [{ uri: vscode.Uri.file('D:/p'), name: 'p', index: 0 }],
  });
  const ext = await import('../../extension/src/extension');
  ext.activate({ subscriptions: [], extensionUri: vscode.Uri.file(path.join(ROOT, 'extension')) } as never);
  await new Promise((r) => setTimeout(r, 0));
  ({ executeTool } = await import('../../extension/src/toolRegistry') as never);
}

// ─────────────────────── P3-b：管理面三颗（list/rollback/uninstall）＋F1 冲突档＋B3 段 ───────────────────────
describe('user.* P3-b：管理面＋版本纪律＋B3 段（臂层走 executeTool 真打）', () => {

  it('F1 三档：同版同 sha＝幂等拒／同号不同 sha＝冲突拒（hint 各说各话）／异版＝替换', () => {
    installSessionTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {});
    expect(() => installSessionTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {}))
      .toThrowError(/已在册（同一颗脚本——幂等拒/);
    expect(() => installSessionTool({ script: GOOD_SCRIPT + '\n// changed', manifest: GOOD_MANIFEST }, BUILTIN, {}))
      .toThrowError(/脚本内容不同.*内容变必 bump/);
    expect(lookupUserTool('user.netcount')?.version, '两档拒完＝册上那版原样').toBe('v1.0.0');
    const e2 = installSessionTool({ script: GOOD_SCRIPT + '\n// v2', manifest: { ...GOOD_MANIFEST, version: 'v1.1.0' } }, BUILTIN, {});
    expect(e2.version).toBe('v1.1.0');
    expect(listUserTools()[0].versions, '会话级只留当前版（§8.4）').toEqual(['v1.1.0']);
  });

  it('B4 回滚三态：to＝当前版＝幂等 ok／to 不在表＝no-such-version／未装＝not-installed（臂层折 NOT_FOUND/NOT_REGISTERED）', async () => {
    await boot();
    installSessionTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {});
    // 库层三态
    expect(rollbackUserTool('user.netcount', 'v1.0.0')).toBe('ok');
    expect(rollbackUserTool('user.netcount', 'v9.9.9')).toBe('no-such-version');
    expect(rollbackUserTool('user.ghost', 'v1.0.0')).toBe('not-installed');
    // 臂层：免审批（modalChoice 缺席也照走——§4.4 拍板）＋NOT_FOUND 点名在册版本
    await expect(executeTool({} as never, AGENT as never, 'user.rollbackTool', { name: 'netcount', to: 'v1.0.0' }))
      .resolves.toMatchObject({ ok: true, tool: 'user.netcount', version: 'v1.0.0' });
    const ghostV = await executeTool({} as never, AGENT as never, 'user.rollbackTool', { name: 'netcount', to: 'v9.9.9' }).then(() => null, (e) => e);
    expect(codeOf(ghostV)).toBe('NOT_FOUND');
    expect(String(ghostV.message)).toContain('v9.9.9');
    expect(String(ghostV.message)).toContain('v1.0.0');
    const ghostT = await executeTool({} as never, AGENT as never, 'user.rollbackTool', { name: 'ghost', to: 'v1.0.0' }).then(() => null, (e) => e);
    expect(codeOf(ghostT)).toBe('NOT_REGISTERED');
  });

  it('B5 卸载：审批拒＝名册原样（NOT_APPROVED）；点头＝摘行＋listTools 无此行＋runTool 报 NOT_REGISTERED', async () => {
    await boot();
    installSessionTool({ script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }, BUILTIN, {});
    // ③ 审批拒（modalChoice 缺席＝人没点头）＝行原样
    vscode.state.modalChoice = undefined as unknown as string;
    await expect(executeTool({} as never, AGENT as never, 'user.uninstallTool', { name: 'netcount' }))
      .rejects.toThrow(/NOT_APPROVED/);
    expect(lookupUserTool('user.netcount'), '审批拒＝名册原样（§4.5 B5③）').not.toBeNull();
    // ① 点头＝摘行＋后续读数全部说真话
    vscode.state.modalChoice = '允许';
    await expect(executeTool({} as never, AGENT as never, 'user.uninstallTool', { name: 'netcount' }))
      .resolves.toMatchObject({ ok: true, removed: 'user.netcount' });
    expect(lookupUserTool('user.netcount')).toBeNull();
    const runAfter = await executeTool({} as never, AGENT as never, 'user.runTool', { tool: 'netcount' }).then(() => null, (e) => e);
    expect(codeOf(runAfter)).toBe('NOT_REGISTERED');
    // 幂等拒：再卸一次＝NOT_REGISTERED
    const twice = await executeTool({} as never, AGENT as never, 'user.uninstallTool', { name: 'netcount' }).then(() => null, (e) => e);
    expect(codeOf(twice)).toBe('NOT_REGISTERED');
    vscode.state.modalChoice = undefined as unknown as string;
  });

  it('B3/B2①：sys.listTools 单列 userRegistry 段（内置面原位）＋user.listTools 同形＋basis 双哈希与盘上实算一致', async () => {
    await boot();
    vscode.seedText('D:/p/demo/x.djs', '{"cells":[]}');
    vscode.state.modalChoice = '允许';
    await executeTool({} as never, AGENT as never, 'user.installTool', { script: GOOD_SCRIPT, manifest: GOOD_MANIFEST });
    // B3：sys.listTools——user 族单列段，内置面 tools/total 原位（段⛔ 混进内置名册）
    const list = await executeTool({} as never, AGENT as never, 'sys.listTools', {}) as Record<string, any>;
    expect(list.scope).toBe('contract');
    expect(list.tools.length, 'total＝内置面行数（user 族不进内置面）').toBe(list.total);
    expect(list.tools.some((t: any) => t.id === 'user.installTool'), '内置管理臂在原位').toBe(true);
    expect(list.tools.some((t: any) => t.id === 'user.netcount'), '装上的自建颗⛔ 混进内置面').toBe(false);
    expect(list.userRegistry.scope).toBe('user-registry');
    const row = list.userRegistry.tools.find((t: any) => t.name === 'user.netcount');
    expect(row).toMatchObject({ title: '数 net', version: 'v1.0.0', versions: ['v1.0.0'], source: 'project', origin: 'user' });   // P3-c 起缺省＝工程级落盘（ephemeral:true 才是会话级）
    expect(row.scriptSha256).toMatch(/^[0-9a-f]{64}$/);
    // user.listTools 同形（同一颗源）
    const mine = await executeTool({} as never, AGENT as never, 'user.listTools', {}) as Record<string, any>;
    expect(mine.scope).toBe('user-registry');
    expect(mine.tools.map((t: any) => t.name)).toEqual(['user.netcount']);
    // B2①：runTool 带 graphPath＝basis 双哈希与盘上实算一致；不带＝graphSha256 如实 null
    const wantGraph = createHash('sha256').update('{"cells":[]}', 'utf8').digest('hex');
    const ran = await executeTool({} as never, AGENT as never, 'user.runTool', { tool: 'netcount', graphPath: 'demo/x.djs' }) as Record<string, any>;
    expect(ran.basis.graphSha256, 'graphSha256＝盘上 .djs 实算').toBe(wantGraph);
    expect(ran.basis.scriptSha256).toBe(row.scriptSha256);
    const ranNoGraph = await executeTool({} as never, AGENT as never, 'user.runTool', { tool: 'netcount' }) as Record<string, any>;
    expect(ranNoGraph.basis.graphSha256).toBeNull();
    expect(ranNoGraph.basis.graphPath).toBeNull();
    vscode.state.modalChoice = undefined as unknown as string;
  });
});

// ─────────────────────── P3-c：工程级落盘（.vv/tools/）——目录约定＋版本史＋启动装回＋真回滚 ───────────────────────
describe('user.* P3-c：工程级落盘——A1 目录约定＋B1② 零残留＋F1 盘上两档＋真回滚＋F4 装回', () => {
  /** 内存假 fs（注入进面——userTools.ts 本体 host-free；readDirectory 的 type 与 vscode.FileType 同值）。 */
  type MemFs = UserToolsFs & { files: Map<string, Uint8Array> };
  const memFs = (): MemFs => {
    const files = new Map<string, Uint8Array>();
    const dirs = new Set<string>(['D:/p']);
    const ensureParents = (p: string) => { let d = p.slice(0, p.lastIndexOf('/')); while (d && !dirs.has(d)) { dirs.add(d); d = d.slice(0, d.lastIndexOf('/')); } };
    return {
      files,
      async readFile(p) { const v = files.get(p); if (!v) throw new Error(`ENOENT ${p}`); return v; },
      async writeFile(p, c) { ensureParents(p); files.set(p, c); },
      async createDirectory(p) { ensureParents(p); dirs.add(p); },
      async readDirectory(p) {
        if (!dirs.has(p)) throw new Error(`ENOENT ${p}`);
        const seen = new Map<string, number>();
        for (const d of dirs) { if (d !== p && d.startsWith(p + '/')) { seen.set(d.slice(p.length + 1).split('/')[0], 2); } }
        for (const f of files.keys()) { if (f.startsWith(p + '/')) { const rest = f.slice(p.length + 1); if (!seen.has(rest.split('/')[0])) seen.set(rest.split('/')[0], rest.includes('/') ? 2 : 1); } }
        return [...seen.entries()];
      },
      async delete(p, o) {
        if (files.has(p)) { files.delete(p); return; }
        if (dirs.has(p)) {
          const kids = [...files.keys()].filter((f) => f.startsWith(p + '/'));
          if (kids.length && !o.recursive) throw new Error('ENOTEMPTY');
          for (const f of kids) files.delete(f);
          for (const d of [...dirs]) if (d === p || d.startsWith(p + '/')) dirs.delete(d);
          return;
        }
        throw new Error(`ENOENT ${p}`);
      },
      async stat(p) { if (files.has(p)) return { mtimeMs: 1700000000000 }; throw new Error(`ENOENT ${p}`); },
    };
  };
  const dec = (b: Uint8Array) => new TextDecoder().decode(b);
  const V1 = `export function run(input) { return { v: 1, echo: (input.params && input.params.echo) || null }; }`;
  const V2 = `export function run(input) { return { v: 2, echo: (input.params && input.params.echo) || null }; }`;
  const vManifest = (ver: string) => ({
    name: 'verdemo', title: '版本演示', version: ver, inputSchema: { type: 'object' }, returns: '{v,echo}',
    selfTest: { input: {}, expectShape: { v: 0, echo: null } },
  });
  const P = (fs: MemFs) => ({ fs, root: 'D:/p' });

  it('A1：装两版＝目录结构与 §1 图逐层对拍＋current 指最新＋versions 全量史（source project）', async () => {
    const fs = memFs();
    const e1 = await installProjectTool({ script: V1, manifest: vManifest('v1.0.0') }, BUILTIN, {}, P(fs));
    expect(e1.source).toBe('project');
    await installProjectTool({ script: V2, manifest: vManifest('v1.1.0') }, BUILTIN, {}, P(fs));
    expect(dec(fs.files.get('D:/p/.vv/tools/verdemo/current')!), 'current 恒指最新装的那版').toBe('v1.1.0');
    expect(dec(fs.files.get('D:/p/.vv/tools/verdemo/v1.0.0/tool.mjs')!)).toBe(V1);
    expect(JSON.parse(dec(fs.files.get('D:/p/.vv/tools/verdemo/v1.1.0/tool.json')!)).version).toBe('v1.1.0');
    expect(lookupUserTool('user.verdemo')?.versions).toEqual(['v1.0.0', 'v1.1.0']);
    expect(listUserTools()[0].source).toBe('project');
  });

  it('B1②：selfTest 不过＝拒装且盘上零残留（⛔ 半截安装）；F1 盘上两档：同版同 sha 幂等拒／同号不同 sha 冲突拒且不盖盘', async () => {
    const fs = memFs();
    const bad = { ...vManifest('v1.0.0'), name: 'projbad', selfTest: { input: {}, expectShape: { ghost: 0 } } };
    await expect(installProjectTool({ script: V1, manifest: bad }, BUILTIN, {}, P(fs))).rejects.toThrowError(/ghost/);
    expect([...fs.files.keys()].filter((k) => k.includes('projbad')), '拒装＝目录零残留').toEqual([]);
    expect(lookupUserTool('user.projbad')).toBeNull();
    // F1 盘上两档
    await installProjectTool({ script: V1, manifest: vManifest('v1.0.0') }, BUILTIN, {}, P(fs));
    await expect(installProjectTool({ script: V1, manifest: vManifest('v1.0.0') }, BUILTIN, {}, P(fs))).rejects.toThrowError(/幂等拒/);
    await expect(installProjectTool({ script: V1 + '\n// tampered', manifest: vManifest('v1.0.0') }, BUILTIN, {}, P(fs))).rejects.toThrowError(/脚本内容不同/);
    expect(dec(fs.files.get('D:/p/.vv/tools/verdemo/v1.0.0/tool.mjs')!), '冲突拒⛔ 盖盘').toBe(V1);
  });

  it('B4① 真回滚：装 v1+v2 → 跑的是 v2 → 回滚 v1 → 跑的是 v1（sha256 对账）＋current 落盘；幽灵版本 NOT_FOUND', async () => {
    const fs = memFs();
    await installProjectTool({ script: V1, manifest: vManifest('v1.0.0') }, BUILTIN, {}, P(fs));
    await installProjectTool({ script: V2, manifest: vManifest('v1.1.0') }, BUILTIN, {}, P(fs));
    expect((runUserTool(lookupUserTool('user.verdemo')!, { params: {} }, {}) as any).v, '当前版＝v2').toBe(2);
    expect(await rollbackProjectTool(fs, 'D:/p', 'verdemo', 'v9.9.9')).toBe('no-such-version');
    expect(await rollbackProjectTool(fs, 'D:/p', 'verdemo', 'v1.0.0')).toBe('ok');
    expect(dec(fs.files.get('D:/p/.vv/tools/verdemo/current')!)).toBe('v1.0.0');
    const entry = lookupUserTool('user.verdemo')!;
    expect((runUserTool(entry, { params: {} }, {}) as any).v, '回滚后跑的是目标版').toBe(1);
    expect(entry.sha256).toBe(createHash('sha256').update(V1, 'utf8').digest('hex'));
    expect(entry.version).toBe('v1.0.0');
  });

  it('F4：工程级清册后由 .vv/tools/ 装回（重启语义）；会话级清册即无；坏行跳过点名进 skipped（⛔ 静默吞）', async () => {
    const fs = memFs();
    await installProjectTool({ script: V1, manifest: vManifest('v1.0.0') }, BUILTIN, {}, P(fs));
    installSessionTool({ script: GOOD_SCRIPT, manifest: { ...GOOD_MANIFEST, name: 'ephe' } }, BUILTIN, {});
    // 盘上一颗坏行：current 指幽灵版本（装载校验应拒）
    await fs.createDirectory('D:/p/.vv/tools/broken/v9.9.9');
    await fs.writeFile('D:/p/.vv/tools/broken/current', new TextEncoder().encode('v9.9.9'));
    __resetUserTools();   // ＝重启窗口
    expect(lookupUserTool('user.ephe'), '会话级＝窗口关即无').toBeNull();
    const r = await loadProjectTools(fs, 'D:/p', BUILTIN);
    expect(r.loaded).toEqual(['verdemo']);
    expect(r.skipped.length).toBe(1);
    expect(r.skipped[0].name).toBe('broken');
    const back = lookupUserTool('user.verdemo')!;
    expect(back.source).toBe('project');
    expect(back.sha256).toBe(createHash('sha256').update(V1, 'utf8').digest('hex'));
    expect((runUserTool(back, { params: {} }, {}) as any).v).toBe(1);
  });

  it('卸载工程级：删 <name>/ 整目录＋摘名册行＋.vv/tools 空目录保留（§8.3）', async () => {
    const fs = memFs();
    await installProjectTool({ script: V1, manifest: vManifest('v1.0.0') }, BUILTIN, {}, P(fs));
    await uninstallProjectTool(fs, 'D:/p', 'verdemo');
    expect([...fs.files.keys()].filter((k) => k.includes('verdemo')), '整目录删净').toEqual([]);
    expect(await fs.readDirectory('D:/p/.vv/tools').then(() => true, () => false), '.vv/tools 空目录保留').toBe(true);
    expect(lookupUserTool('user.verdemo')).toBeNull();
  });
});

// ─────────────────────── P3-d：C1 安装卡（facts＋查看全文两拍流）＋E1 账行指纹 ───────────────────────
describe('user.* P3-d：C1 安装卡两拍流＋E1 账行 note 指纹', () => {
  it('C1：装卡念事实（sha/字节/入参/形状键）＋「查看脚本全文」钮只长在装卡上＋点了摊开原文回来再点头', async () => {
    await boot();
    const wantSha = createHash('sha256').update(GOOD_SCRIPT, 'utf8').digest('hex');
    vscode.state.modalQueue = ['查看脚本全文', '允许'];   // 两拍：先摊开原文，回来再点头
    const r = await executeTool({} as never, AGENT as never, 'user.installTool', { script: GOOD_SCRIPT, manifest: GOOD_MANIFEST }) as Record<string, unknown>;
    expect(r.ok).toBe(true);
    expect(r.sha256).toBe(wantSha);
    // 卡面：第一拍那条警告带 facts（sha 头/字节/声明入参），钮组带「查看脚本全文」
    expect(vscode.state.warnMessages[0]).toContain(wantSha.slice(0, 12));
    expect(vscode.state.warnMessages[0]).toContain('装自建工具 netcount@v1.0.0');
    expect(vscode.state.warnItems[0]).toContain('查看脚本全文');
    // 点了它＝无标题档摊开的就是要跑的原文（⛔ 摘要代替）
    expect(vscode.state.openedContents).toEqual([GOOD_SCRIPT]);
    // 反钉：卸载卡的钮组⛔ 带那颗钮（只有装卡在跑脚本）。⚠ 下标：装卡两拍吃掉 warnItems[0]/[1]，取末位
    await executeTool({} as never, AGENT as never, 'user.uninstallTool', { name: 'netcount' }).catch(() => undefined);
    const unCard = vscode.state.warnItems.at(-1) ?? [];
    expect(unCard).not.toContain('查看脚本全文');
    expect(unCard).toContain('允许');   // 卸载卡本身是发了的（⛔ 拿空数组当反钉）
    vscode.state.modalChoice = undefined as unknown as string;
  });

  it('E1：跑一枪＝账行五元组齐＋note 前缀 sha256: 且与在册实算一致＋argsDigest 不吃 params 原值', async () => {
    await boot();
    // 审计开户：vvReady 的进程内缓存只认「.vv 在场」（先建户再清缓存——早先格子的 false 缓存会顶住后来的开户）
    await vscode.workspace.fs.createDirectory(vscode.Uri.file('D:/p/.vv'));
    (await import('../../extension/src/apiAudit')).__resetAuditForTest();
    vscode.state.modalChoice = '允许';
    await executeTool({} as never, AGENT as never, 'user.installTool', { script: GOOD_SCRIPT, manifest: GOOD_MANIFEST });
    await executeTool({} as never, AGENT as never, 'user.runTool', { tool: 'netcount', params: { echo: 'topsecret-value' } });
    await new Promise((r) => setTimeout(r, 5));   // 审计 fire-and-forget：等它入缓冲再催收
    await vscode.commands.executeCommand('verilogViz.auditFlush');
    const { auditDay } = await import('../../extension/src/apiAudit');
    const key = [...vscode.state.files.keys()].find((k) => k.endsWith('/.vv/audit/trace-' + auditDay() + '.jsonl'));
    expect(key, '日档整颗没在场＝这一跑根本没落账').toBeTruthy();
    const rows = new TextDecoder().decode(vscode.state.files.get(key!)!).split('\n').filter(Boolean).map((l) => JSON.parse(l));
    const shot = rows.filter((v: any) => v.tool === 'user.runTool').pop();
    expect(shot, '账上要有 user.runTool 那一枪').toBeTruthy();
    for (const k of ['ts', 'traceId', 'tool', 'argsDigest', 'verdict']) expect(shot[k], `账行缺 ${k}`).toBeTruthy();
    const wantSha = createHash('sha256').update(GOOD_SCRIPT, 'utf8').digest('hex').slice(0, 12);
    expect(String(shot.note), 'note＝内容指纹（argsDigest 只记键名形状，sha 头才是「跑了哪份」的锚）').toBe(`sha256:${wantSha}`);
    expect(String(shot.argsDigest), 'params 原值⛔ 进账（涉密口径照旧）').not.toContain('topsecret-value');
    vscode.state.modalChoice = undefined as unknown as string;
  });
});
