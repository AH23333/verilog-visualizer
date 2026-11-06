/**
 * `extension/src/userTools.ts` —— user.* 自建工具机制·P3-a（会话级）：注册表（内存 Map，窗口关即无）
 * ＋vm 沙箱跑（Node `vm.createContext` 冻结白名单）＋selfTest 拒装。
 *
 * 纯判定件（manifest 校验/禁词扫描/shapeMatch）在 `shared/userTools.ts`——本档只管注册表与执行。
 *
 * 沙箱纪律（设计稿 §3）：冻结浅白名单 `{input, api, JSON, Math, Object, Array, Map, Set, Number, String,
 * Boolean, Date, RegExp, Error}`；**没有** require/import/process/fetch/globalThis/Function/eval/setTimeout/
 * Promise——扫描是闸（shared 的 scanForbidden）、无绑定是墙（这份上下文里它们根本不在场）。
 * 同步语义：run 必须同步返回（返回 thenable＝USER_TOOL_FAULT）。
 *
 * 发布闸 H1：F1/F2 已收⇒本批 mcp 面直发（与 graph 族同风）；桌面壳跟进归 §11 梯队（P3-c 同批）。
 */
import * as vm from 'node:vm';
import { createHash } from 'node:crypto';
import { validateManifest, scanForbidden, shapeMatch, UserToolReject } from '../../shared/userTools';

/** 会话级注册表（窗口关即无——P3-c 的工程级落盘另起一行）。 */
export interface UserToolEntry {
  /** 裸名（register 处拼 user. 前缀） */
  name: string;
  title: string;
  version: string;
  script: string;
  sha256: string;
  installedAt: string;
  manifest: ReturnType<typeof validateManifest>;
}
const REGISTRY = new Map<string, UserToolEntry>();

/** 输出帽（§3：>64KB＝TOO_LARGE）。 */
export const USER_TOOL_OUT_CAP = 65536;
/** 沙箱 wall-clock 帽（§3：5s）。 */
export const USER_TOOL_TIMEOUT_MS = 5000;

/** selfTest 的内置最小黄金图（manifest.selfTest.input.graph 缺席时吃——graph.read 同款 JSON 形状的最小一颗）。 */
export const SELFTEST_MINI_GRAPH = {
  cells: [
    { id: 'in_a', type: 'Input', bits: 1, net: 'a', ports: [{ name: 'out', dir: 'out', bits: 1 }] },
    { id: 'out_o', type: 'Output', bits: 1, net: 'o', ports: [{ name: 'in', dir: 'in', bits: 1 }] },
  ],
  nets: [{ name: 'a', bits: 1, members: [{ cell: 'in_a', port: 'out' }, { cell: 'out_o', port: 'in' }], drivers: [{ cell: 'in_a', port: 'out' }] }],
};

export class UserToolFault extends Error {
  constructor(public readonly code: 'SELFTEST_FAILED' | 'USER_TOOL_FAULT' | 'TOOL_TIMEOUT' | 'TOO_LARGE' | 'ALREADY_EXISTS', message: string) { super(message); }
}

/** 脚本→可调的 run（剥 `export function run` 折 `function run`；⛔ 其它 export 形）。 */
function peelRun(script: string): string {
  if (!/\bexport\s+function\s+run\s*\(/.test(script)) {
    throw new UserToolReject('SCHEMA_INVALID', '脚本要有 `export function run(input, api)` 一颗（沙箱只认这颗入口）');
  }
  return script.replace(/\bexport\s+function\s+run\b/, 'function run');
}

/** 冻结白名单上下文（input/api 由调用方给——深拷贝注入，⛔ 把宿主对象递进去）。 */
function makeContext(input: unknown, api: unknown): vm.Context {
  const sandbox = Object.freeze({
    input, api,
    JSON, Math, Object, Array, Map, Set, Number, String, Boolean, Date, RegExp, Error,
  });
  return vm.createContext(Object.create(null, Object.getOwnPropertyDescriptors(sandbox)) as object);
}

/** 沙箱真跑（同步；超时/逃逸/环输出各归各的码）。
 *  ⚠ 加载与**调用**都要经 runInContext 吃 timeout——`vm.runInContext` 的 timeout 只管那一次求值：
 *    把脚本折出 fn 再在上下文外调它＝while(1) 真死循环（超时帽形同虚设）。D1/A3 的 while 格抓到过。 */
export function sandboxRun(script: string, input: unknown, api: unknown): unknown {
  const ctx = makeContext(input, api);
  // 加载：peeled 脚本里 `function run` 声明落进上下文全局（⛔ globalThis——它本来就不在白名单里）
  try {
    vm.runInContext(peelRun(script), ctx, { timeout: USER_TOOL_TIMEOUT_MS });
  } catch (e) {
    throw foldSandboxErr(e, '脚本加载即炸');
  }
  if (vm.runInContext('typeof run', ctx) !== 'function') {
    throw new UserToolFault('USER_TOOL_FAULT', 'run 不是函数（export function run(input, api) 一颗）');
  }
  // 调用：同帽（函数体执行经 runInContext 吃 timeout）
  let out: unknown;
  try {
    out = vm.runInContext('run(input, api)', ctx, { timeout: USER_TOOL_TIMEOUT_MS });
  } catch (e) {
    throw foldSandboxErr(e, '脚本跑炸');
  }
  if (out && typeof out === 'object' && typeof (out as { then?: unknown }).then === 'function') {
    throw new UserToolFault('USER_TOOL_FAULT', 'run 返回了 Promise/thenable——沙箱是同步语义（没有 await 的那条时间线）');
  }
  // 输出克隆＋可 JSON 化闸（环/函数/BigInt⇒USER_TOOL_FAULT 带原因）＋64KB 帽
  let text: string;
  try { text = JSON.stringify(out); } catch (e) {
    throw new UserToolFault('USER_TOOL_FAULT', `输出不可 JSON 化（环/函数/BigInt）：${String((e as Error)?.message ?? e).slice(0, 160)}`);
  }
  if (text === undefined) return null;   // run 没返回⇒null（如实——⛔ 编一颗 {})
  if (Buffer.byteLength(text, 'utf8') > USER_TOOL_OUT_CAP) {
    throw new UserToolFault('TOO_LARGE', `输出 ${Buffer.byteLength(text, 'utf8')}B 超 64KB 帽——收窄再交`);
  }
  return JSON.parse(text) as unknown;
}

/** 沙箱错误折码（加载/调用同一把）：timeout 句⇒TOOL_TIMEOUT；其余⇒USER_TOOL_FAULT。 */
function foldSandboxErr(e: unknown, what: string): UserToolFault {
  const msg = String((e as Error)?.message ?? e);
  if (/Script execution timed out/i.test(msg)) return new UserToolFault('TOOL_TIMEOUT', `脚本跑超 ${USER_TOOL_TIMEOUT_MS}ms 帽（沙箱同一颗闸）`);
  return new UserToolFault('USER_TOOL_FAULT', `${what}：${msg.slice(0, 160)}`);
}

/** 安装（会话级）：校验 manifest → 撞名/前缀 → 禁词扫描 → 同名校验（同版同 sha＝幂等拒 ALREADY_EXISTS；
 *  异版/异 sha＝替换＝升级（会话级只留当前版，§8.4））→ selfTest 真跑 → 进册。返回条目。 */
export function installSessionTool(args: { name?: unknown; script?: unknown; manifest?: unknown }, builtinIds: readonly string[], api: unknown): UserToolEntry {
  const name = String(args.name ?? '');
  const script = String(args.script ?? '');
  const manifest = validateManifest(args.manifest, builtinIds);   // UserToolReject 直抛
  if (name && name !== manifest.name) throw new UserToolReject('SCHEMA_INVALID', `args.name「${name}」与 manifest.name「${manifest.name}」分家（同一颗名两处写——只留 manifest 那颗）`);
  scanForbidden(script);
  // 同名在册：同版同 sha＝幂等拒（同一颗没动）；同号不同 sha＝冲突拒（F1 第二档：内容变必 bump——
  // ⛔「同名同号两份内容」）；异版＝替换（升级＝会话级只留当前版）
  const prior = REGISTRY.get(manifest.name);
  if (prior && prior.version === manifest.version) {
    const sha = createHash('sha256').update(script, 'utf8').digest('hex');
    if (prior.sha256 === sha) {
      throw new UserToolFault('ALREADY_EXISTS', `user.${manifest.name}@${manifest.version} 已在册（同一颗脚本——幂等拒；要换内容请 bump 版本号）`);
    }
    throw new UserToolFault('ALREADY_EXISTS', `user.${manifest.name}@${manifest.version} 已在册而**脚本内容不同**（sha256 分家）——内容变必 bump 版本号（⛔ 同名同号两份内容：账上那版的 sha 与此份对不上）`);
  }
  // selfTest 真跑（同 5s/64KB 帽）＋形状判据
  const input = { graph: (manifest.selfTest.input as { graph?: unknown }).graph ?? SELFTEST_MINI_GRAPH, params: manifest.selfTest.input.params };
  let out: unknown;
  try {
    out = sandboxRun(script, input, api);
  } catch (e) {
    if (e instanceof UserToolFault && e.code === 'TOOL_TIMEOUT') {
      throw new UserToolFault('SELFTEST_FAILED', `selfTest 跑超时（>${USER_TOOL_TIMEOUT_MS}ms）——改脚本或 expectShape 后重装`);
    }
    if (e instanceof UserToolFault) throw new UserToolFault('SELFTEST_FAILED', `selfTest 没跑过：${e.message.slice(0, 160)}`);
    throw e;
  }
  const mismatch = shapeMatch(manifest.selfTest.expectShape, out);
  if (mismatch) {
    throw new UserToolFault('SELFTEST_FAILED', `selfTest 的形状样例对不上：键「${mismatch}」缺席或类型不合——改脚本或 expectShape 后重装`);
  }
  const entry: UserToolEntry = {
    name: manifest.name, title: manifest.title, version: manifest.version, script,
    sha256: createHash('sha256').update(script, 'utf8').digest('hex'),
    installedAt: new Date().toISOString(),
    manifest,
  };
  REGISTRY.set(manifest.name, entry);
  return entry;
}

/** 名册查（user.<name>／裸名都认；查无＝null）。 */
export function lookupUserTool(tool: string): UserToolEntry | null {
  const bare = tool.startsWith('user.') ? tool.slice(5) : tool;
  return REGISTRY.get(bare) ?? null;
}

/** 跑一颗在册工具（沙箱同一颗）。 */
export function runUserTool(entry: UserToolEntry, input: unknown, api: unknown): unknown {
  return sandboxRun(entry.script, input, api);
}

/** 名册读数（user.listTools 的回包料；versions＝会话级只留当前版（§8.4），工程级全量史归 P3-c；
 *  origin:'user'＝G1 那条「user 族全部带 origin」的钉——sys.listTools 的 userRegistry 段同吃这份）。 */
export function listUserTools(): Array<{ name: string; title: string; version: string; versions: string[]; installedAt: string; source: 'session'; scriptSha256: string; origin: 'user' }> {
  return [...REGISTRY.values()].map((e) => ({
    name: `user.${e.name}`, title: e.title, version: e.version, versions: [e.version], installedAt: e.installedAt, source: 'session' as const, scriptSha256: e.sha256, origin: 'user' as const,
  }));
}

/** 回滚（§8.2 指针动作·幂等）：会话级版本史＝只留当前版 ⇒ current 指针恒指它——
 *  to＝当前版＝幂等 ok；其它一律 'no-such-version'（臂层折 NOT_FOUND 带在册版本表）。
 *  B4③ 反向自证：摘掉 `versions.includes` 那颗判据＝幽灵版本滚得过去（红）⇒ 判据真在。 */
export function rollbackUserTool(tool: string, to: string): 'ok' | 'not-installed' | 'no-such-version' {
  const e = REGISTRY.get(tool.startsWith('user.') ? tool.slice(5) : tool);
  if (!e) return 'not-installed';
  const versions = [e.version];
  if (!versions.includes(to)) return 'no-such-version';
  return 'ok';
}

/** 卸载（会话级＝摘内存行）。 */
export function uninstallUserTool(name: string): boolean {
  return REGISTRY.delete(name.startsWith('user.') ? name.slice(5) : name);
}

/** 测试专用：清册（台架每格白手起）。 */
export function __resetUserTools(): void { REGISTRY.clear(); }
