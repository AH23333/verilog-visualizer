// #13 P3-a（USER_TOOLS 设计稿 §2/§3/§6）：user.* 会话级机制的台架——manifest 校验族＋禁词扫描＋
// selfTest 拒装三态＋沙箱逃逸探针七档＋解冻反向自证＋撞名＋版本纪律。
// 正本＝shared/userTools.ts（纯判定）＋extension/src/userTools.ts（注册表＋vm 沙箱）。
// @vitest-environment node
import { describe, it, expect, beforeEach } from 'vitest';
import { validateManifest, scanForbidden, shapeMatch, UserToolReject } from '../../shared/userTools';
import { installSessionTool, lookupUserTool, runUserTool, uninstallUserTool, listUserTools, __resetUserTools, UserToolFault, SELFTEST_MINI_GRAPH } from '../../extension/src/userTools';
import * as vm from 'node:vm';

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
        const out = runUserTool({ name: 'p', title: 'p', version: 'v1.0.0', script, sha256: '', installedAt: '', manifest: GOOD_MANIFEST as never }, { params: {} }, {});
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
});
