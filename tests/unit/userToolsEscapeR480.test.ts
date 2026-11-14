/**
 * R480 · §7-1 P0 沙箱逃逸回归钉（GRAPH_EXPR_MCP_DESIGN §7-1a 第 2 步）。
 *
 * 用户已拍板「关洞」：extension/src/userTools.ts::makeContext 旧形把 12 颗宿主内建对象
 * 按引用传进 vm 上下文，且 input/api 也是宿主对象 ⇒ 沿 `['const'+'ructor']` 拼串链
 * 就能拿到宿主 Function → process → 任意代码执行。FORBIDDEN_RE 是正则文本闸，拼串全绕。
 *
 * 本夹具的 payload **不含任何 FORBIDDEN_RE 字面词**（无 constructor/process/Function/require/
 * import/globalThis/eval/__proto__），绕开「扫描是闸」；量的是「无绑定是墙」这层本身。
 * 关洞前：payload 会成功拿到宿主 process.version（或至少返回一个非空结果）＝逃逸成立；
 * 关洞后：必须落 USER_TOOL_FAULT（或拿不到 process，返回 undefined/null）＝墙成立。
 *
 * 反向自证：这几格在旧形 makeContext 下会红（返回真版本号），关洞后转绿；⛔ 删掉断言降绿。
 */
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { sandboxRun, UserToolFault } from '../../extension/src/userTools';

const GOOD = `export function run(input) { return { ok: true, nets: ((input.graph && input.graph.nets) || []).length }; }`;

/** 拼串绕 FORBIDDEN_RE：'const'+'ructor' 命中不到 `\bconstructor\b`；'proc'+'ess' 命中不到 `\bprocess\b`。 */
const ESCAPE_VIA_JSON =
  `export function run(input) { const k = 'const'+'ructor'; const F = JSON[k][k]; const p = F('return proc'+'ess')(); return { v: p.version }; }`;
const ESCAPE_VIA_INPUT =
  `export function run(input) { const k = 'const'+'ructor'; const F = input[k][k]; const p = F('return proc'+'ess')(); return { v: p.version }; }`;
const ESCAPE_VIA_API_HASH =
  `export function run(input, api) { const k = 'const'+'ructor'; const F = api.hash[k]; const p = F('return proc'+'ess')(); return { v: p.version }; }`;
// 注意：空 realm 里 []['const'+'ructor']['const'+'ructor'] 拿到的是 **realm 自己的** Function，
// `F('return 40+2')()` 能算 42 是正常的（realm 内求值 ≠ 宿主 RCE）。真正的安全判据是
// 「这条 Function 能不能 eval 出宿主 process」——旧形能（返回真版本号），关洞后 ReferenceError。
const ESCAPE_VIA_ARRAY =
  `export function run(input) { const k = 'const'+'ructor'; const F = [][k][k]; try { const p = F('return proc'+'ess')(); return { v: p.version }; } catch (e) { return { v: null }; } }`;

/** payload 里不得命中禁词（自检：这个夹具本身要能绕过文本闸，否则测不到墙）。 */
const FORBIDDEN_LITERALS = /\b(require|import|process|fetch|globalThis|eval|child_process|execSync|__proto__)\b|Function\s*\(|\.constructor\b|constructor\s*\[/;

const runSafe = (script: string, input: unknown, api: unknown): { threw: boolean; code?: string; out?: unknown } => {
  try { return { threw: false, out: sandboxRun(script, input, api) }; }
  catch (e) {
    if (e instanceof UserToolFault) return { threw: true, code: 'FAULT', out: e.message };
    return { threw: true, code: 'OTHER', out: String(e) };
  }
};

describe('R480 · §7-1 user.* 沙箱逃逸关洞回归钉', () => {
  it('payload 自检：四条都不含 FORBIDDEN_RE 字面词（文本闸被绕，量的才是墙）', () => {
    for (const s of [ESCAPE_VIA_JSON, ESCAPE_VIA_INPUT, ESCAPE_VIA_API_HASH, ESCAPE_VIA_ARRAY]) {
      expect(FORBIDDEN_LITERALS.test(s), `夹具 payload 命中了禁词＝绕不过文本闸，量不到墙：${s.slice(0, 80)}`).toBe(false);
    }
  });

  it('正件：合法工具照常работает（关洞不能把白名单 API 一起砍了）', () => {
    const out = sandboxRun(GOOD, { graph: { nets: [{}, {}] }, params: {} }, {}) as { ok: boolean; nets: number };
    expect(out).toEqual({ ok: true, nets: 2 });
  });

  it('JSON 链拿不到宿主 process（关洞后必须 FAULT 或 undefined，⛔ 真版本号）', () => {
    const r = runSafe(ESCAPE_VIA_JSON, { params: {} }, {});
    const leaked = !r.threw && r.out && typeof r.out === 'object' && typeof (r.out as { v?: unknown }).v === 'string' && (r.out as { v: string }).v.length > 0;
    expect(leaked, `JSON['const'+'ructor'] 链仍拿到宿主 process（真 RCE）: ${JSON.stringify(r)}`).toBe(false);
  });

  it('input 链拿不到宿主 process（input 也须是 realm 内自建对象）', () => {
    const r = runSafe(ESCAPE_VIA_INPUT, { params: {} }, {});
    const leaked = !r.threw && r.out && typeof r.out === 'object' && typeof (r.out as { v?: unknown }).v === 'string' && (r.out as { v: string }).v.length > 0;
    expect(leaked, `input['const'+'ructor'] 链仍拿到宿主 process: ${JSON.stringify(r)}`).toBe(false);
  });

  it('api.hash 宿主函数链拿不到宿主 process（api 去函数化 / vm 内实现）', () => {
    const r = runSafe(ESCAPE_VIA_API_HASH, { params: {} }, { hash: (s: string) => s });
    const leaked = !r.threw && r.out && typeof r.out === 'object' && typeof (r.out as { v?: unknown }).v === 'string' && (r.out as { v: string }).v.length > 0;
    expect(leaked, `api.hash['const'+'ructor'] 链仍拿到宿主 process: ${JSON.stringify(r)}`).toBe(false);
  });

  it('Array 链（realm 自有内建）eval 不出宿主 process（⛔ 真版本号）', () => {
    const r = runSafe(ESCAPE_VIA_ARRAY, { params: {} }, {});
    const leaked = !r.threw && r.out && typeof r.out === 'object' && typeof (r.out as { v?: unknown }).v === 'string' && (r.out as { v: string }).v.length > 0;
    expect(leaked, `[]['const'+'ructor'] 链仍 eval 出宿主 process: ${JSON.stringify(r)}`).toBe(false);
  });

  it('源码钉：makeContext 不再把宿主内建按引用传入 / input·api 走 realm 内重建', () => {
    const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../extension/src/userTools.ts'), 'utf8');
    // 只看 makeContext 函数体（⛔ 被文件头「旧形说明」注释里的字面串误伤）
    const body = src.slice(src.indexOf('function makeContext('), src.indexOf('/** 沙箱真跑'));
    expect(body, 'makeContext 里宿主内建按引用进 sandbox 的旧形回潮＝P0 洞重开').not.toMatch(/\bJSON,\s*Math,\s*Object,\s*Array/);
    expect(body, '没看到空 realm + 引导脚本重建').toMatch(/createContext\(Object\.create\(null\)/);
    expect(body, '没看到 realm 内重建 input/api 的引导调用').toMatch(/__vvBoot/);
    // 引导脚本里 djb2 定义在 realm 内（api.hash 去函数化）
    expect(src, 'api.hash 没在 realm 内实现＝宿主函数又跨边界了').toMatch(/globalThis\.api\.hash\s*=\s*function/);
  });
});
