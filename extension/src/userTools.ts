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
 * P3-c（§1/§8）：工程级落盘 `<工程根>/.vv/tools/<name>/<version>/{tool.mjs,tool.json}`＋`current` 指针
 * ——目录即版本史、回滚只动 current、卸载删 <name>/ 整目录（.vv/tools 空目录保留）；fs 走注入进面
 * （生产＝vscode.workspace.fs 适配，台架＝内存假 fs），本档保持 host-free。
 */
import * as vm from 'node:vm';
import { createHash } from 'node:crypto';
import { validateManifest, scanForbidden, shapeMatch, UserToolReject } from '../../shared/userTools';
import { utf8Bytes } from '../../shared/utf8Len';   // 量长只许这一颗主人（byteUnits ②：⛔ 第二份 Buffer.byteLength 抄本）

/** 会话级注册表（窗口关即无——工程级那批由 loadProjectTools 启动时装回）。 */
export interface UserToolEntry {
  /** 裸名（register 处拼 user. 前缀） */
  name: string;
  title: string;
  version: string;
  script: string;
  sha256: string;
  installedAt: string;
  manifest: ReturnType<typeof validateManifest>;
  /** 来源（§8.4 差异表）：工程级＝.vv/tools 落盘；会话级＝窗口关即无。 */
  source: 'session' | 'project';
  /** 在册版本表：工程级＝盘上全量史；会话级＝只留当前版。 */
  versions: string[];
}
const REGISTRY = new Map<string, UserToolEntry>();

/** 名册变动通知点（树视图刷新挂这——装/卸/回滚/装载后各发一发；刷新炸⛔ 掀翻安装本体）。 */
let onRegistryChange: (() => void) | null = null;
export function setUserToolsChangeListener(fn: (() => void) | null): void { onRegistryChange = fn; }
const notify = () => { try { onRegistryChange?.(); } catch { /* 视图另条线——刷新失败⛔ 落进安装路径 */ } };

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

/**
 * R480 · §7-1 关洞：vm **空 realm** 上下文（⛔ 任何宿主对象按引用传入）。
 *
 * 旧形把 `JSON, Math, Object, …` 12 颗宿主内建 + `input`/`api` 连同宿主函数递进去，
 * `JSON['const'+'ructor']['const'+'ructor']('return proc'+'ess')()` 就能拿宿主
 * Function → process → 任意代码执行（真机复现拿到 `v22.23.4`）。FORBIDDEN_RE 是正则
 * 文本闸，拼串全绕；「无绑定是墙」这层从来没成立——内建对象本身就是绑定。
 *
 * 修法（用户 2026-11-14 拍板「关洞」，GRAPH_EXPR_MCP_DESIGN §7-1a）：
 *  ① context 只放**纯 JSON 文本**，在 realm 内用 realm 自己的 JSON.parse 重建 input/api
 *     ⇒ 对象原型全是 realm 内的，constructor 链断在 realm 内，触不到宿主 Function；
 *  ② 宿主函数 `api.hash` 不跨边界——djb2 由 realm 内引导脚本定义（去函数化）；
 *  ③ FORBIDDEN_RE 保留为纵深一层，不再是唯一防线；桌面壳 rquickjs 真隔离不动。
 * 空 realm 自带 JSON/Math/Object/Array/…（realm 自己的），白名单 API 照样可用。
 */
const VV_BOOT = `
  globalThis.__vvData = null;
  function __vvBoot(inputText, apiText) {
    globalThis.input = JSON.parse(inputText);
    globalThis.api = JSON.parse(apiText);
    // djb2：与 extension/src/toolsDomain.ts 的同款实现，但**定义在 realm 内**（⛔ 宿主函数）。
    globalThis.api.hash = function (s) {
      let h = 5381;
      const str = String(s);
      for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
      return h.toString(16);
    };
    Object.freeze(globalThis.api);
  }
`;

/** 纯数据跨边界：宿主侧只交 JSON 文本，⛔ 任何宿主对象/函数引用进 realm。 */
function makeContext(input: unknown, api: unknown): vm.Context {
  // 空 realm：不传任何宿主内建，vm 自带 realm 自己的 JSON/Math/Object/…
  const ctx = vm.createContext(Object.create(null) as object, { codeGeneration: { strings: true, wasm: false } });
  // 引导脚本本身在 realm 内定义（这里 globalThis 是 realm 的 globalThis，不是宿主）
  vm.runInContext(VV_BOOT, ctx, { timeout: USER_TOOL_TIMEOUT_MS });
  // input/api 序列化为纯文本；不可 JSON 化（环/函数/BigInt）按沙箱故障族说出口，⛔ 静默丢
  let inputText: string, apiText: string;
  try {
    inputText = JSON.stringify(input ?? null) ?? 'null';
    // api 只留可 JSON 化的纯数据成员；函数成员一律不跨边界（hash 由 __vvBoot 在 realm 内补）
    const apiData: Record<string, unknown> = {};
    if (api && typeof api === 'object') {
      for (const [k, v] of Object.entries(api as Record<string, unknown>)) {
        if (typeof v !== 'function') apiData[k] = v;
      }
    }
    apiText = JSON.stringify(apiData) ?? '{}';
  } catch (e) {
    throw new UserToolFault('USER_TOOL_FAULT', `input/api 不可 JSON 化（环/函数/BigInt）：${String((e as Error)?.message ?? e).slice(0, 160)}`);
  }
  vm.runInContext(`__vvBoot(${JSON.stringify(inputText)}, ${JSON.stringify(apiText)})`, ctx, { timeout: USER_TOOL_TIMEOUT_MS });
  return ctx;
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
  if (utf8Bytes(text) > USER_TOOL_OUT_CAP) {
    throw new UserToolFault('TOO_LARGE', `输出 ${utf8Bytes(text)}B 超 64KB 帽——收窄再交`);
  }
  return JSON.parse(text) as unknown;
}

/** 沙箱错误折码（加载/调用同一把）：timeout 句⇒TOOL_TIMEOUT；其余⇒USER_TOOL_FAULT。 */
function foldSandboxErr(e: unknown, what: string): UserToolFault {
  const msg = String((e as Error)?.message ?? e);
  if (/Script execution timed out/i.test(msg)) return new UserToolFault('TOOL_TIMEOUT', `脚本跑超 ${USER_TOOL_TIMEOUT_MS}ms 帽（沙箱同一颗闸）`);
  return new UserToolFault('USER_TOOL_FAULT', `${what}：${msg.slice(0, 160)}`);
}

/** selfTest 真跑（同 5s/64KB 帽）＋形状判据——安装两条后路（会话/工程）同一颗主人（§6 闸序）。 */
function runSelfTest(script: string, manifest: ReturnType<typeof validateManifest>, api: unknown): void {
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
}

/** F1 两档拒的文案（会话/工程同一颗——幂等拒与冲突拒 hint 各说各话）。 */
function alreadyExists(name: string, version: string, sameSha: boolean): UserToolFault {
  return sameSha
    ? new UserToolFault('ALREADY_EXISTS', `user.${name}@${version} 已在册（同一颗脚本——幂等拒；要换内容请 bump 版本号）`)
    : new UserToolFault('ALREADY_EXISTS', `user.${name}@${version} 已在册而**脚本内容不同**（sha256 分家）——内容变必 bump 版本号（⛔ 同名同号两份内容；要先摘就 user.uninstallTool）`);
}

/** args 闸序前半（§4.1）：manifest 校验 → args.name 一致 → 禁词扫描。撞版校验与 selfTest 归两条后路。 */
function proveHead(args: { name?: unknown; script?: unknown; manifest?: unknown }, builtinIds: readonly string[]) {
  const name = String(args.name ?? '');
  const script = String(args.script ?? '');
  const manifest = validateManifest(args.manifest, builtinIds);   // UserToolReject 直抛
  if (name && name !== manifest.name) throw new UserToolReject('SCHEMA_INVALID', `args.name「${name}」与 manifest.name「${manifest.name}」分家（同一颗名两处写——只留 manifest 那颗）`);
  scanForbidden(script);
  return { script, manifest, sha: createHash('sha256').update(script, 'utf8').digest('hex') };
}

/** 安装（会话级）：校验/扫描/撞版（F1 两档）→ selfTest 真跑 → 进册（只留当前版，§8.4）。 */
export function installSessionTool(args: { name?: unknown; script?: unknown; manifest?: unknown }, builtinIds: readonly string[], api: unknown): UserToolEntry {
  const { script, manifest, sha } = proveHead(args, builtinIds);
  const prior = REGISTRY.get(manifest.name);
  if (prior && prior.version === manifest.version) throw alreadyExists(manifest.name, manifest.version, prior.sha256 === sha);
  runSelfTest(script, manifest, api);
  const entry: UserToolEntry = {
    name: manifest.name, title: manifest.title, version: manifest.version, script,
    sha256: sha, installedAt: new Date().toISOString(), manifest, source: 'session', versions: [manifest.version],
  };
  REGISTRY.set(manifest.name, entry); notify();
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

/** 名册读数（user.listTools 的回包料；工程级 versions＝盘上全量史、会话级只留当前版（§8.4）；
 *  origin:'user'＝G1 那条「user 族全部带 origin」的钉——sys.listTools 的 userRegistry 段同吃这份）。 */
export function listUserTools(): Array<{ name: string; title: string; version: string; versions: string[]; installedAt: string; source: 'session' | 'project'; scriptSha256: string; origin: 'user' }> {
  return [...REGISTRY.values()].map((e) => ({
    name: `user.${e.name}`, title: e.title, version: e.version, versions: [...e.versions], installedAt: e.installedAt, source: e.source, scriptSha256: e.sha256, origin: 'user' as const,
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
  const gone = REGISTRY.delete(name.startsWith('user.') ? name.slice(5) : name);
  if (gone) notify();
  return gone;
}

// ─────────────────────── P3-c：工程级落盘（§1 目录约定／§8 版本史）───────────────────────

/** 工程级落盘的 fs 进面（注入式：生产＝vscode.workspace.fs 适配（toolsDomain 那颗），台架＝内存假 fs——本档保持 host-free）。
 *  readDirectory 的 type 与 vscode.FileType 同值（1＝文件、2＝目录）。 */
export interface UserToolsFs {
  readFile(path: string): Promise<Uint8Array>;
  writeFile(path: string, content: Uint8Array): Promise<void>;
  createDirectory(path: string): Promise<void>;
  readDirectory(path: string): Promise<Array<[string, number]>>;
  delete(path: string, opts: { recursive: boolean }): Promise<void>;
  stat(path: string): Promise<{ mtimeMs: number }>;
}

/** `.vv/tools/` 目录约定（§1）：<root>/.vv/tools/<name>/<version>/{tool.mjs,tool.json}＋<name>/current。 */
export const toolsDirOf = (root: string): string => `${root}/.vv/tools`;

const readDirOrEmpty = async (fs: UserToolsFs, dir: string): Promise<Array<[string, number]>> => {
  try { return await fs.readDirectory(dir); } catch { return []; }   // 目录不在场＝空（首次安装前 .vv 未开户＝常态）
};
const readOrNull = async (fs: UserToolsFs, path: string): Promise<Uint8Array | null> => {
  try { return await fs.readFile(path); } catch { return null; }
};
const ensureDir = async (fs: UserToolsFs, dir: string): Promise<void> => {
  try { await fs.createDirectory(dir); } catch { /* 已在＝幂等（逐级建的开户调用） */ }
};

/** 工程级安装：闸序（§4.1）→ 撞版校验（对**盘上** tool.mjs 实算 sha：同版同 sha 幂等拒／同号不同 sha 冲突拒）
 *  → selfTest → 落盘 <name>/<version>/{tool.mjs,tool.json}＋current（恒指最新装的那版，A1）→ 进册（versions＝盘上全量史）。
 *  selfTest 不过＝**零残留**（落盘在过闸之后，B1②）；落盘写炸＝抛出去且⛔ 进册（§1：⛔ 静默内存化）。 */
export async function installProjectTool(args: { name?: unknown; script?: unknown; manifest?: unknown }, builtinIds: readonly string[], api: unknown, persist: { fs: UserToolsFs; root: string }): Promise<UserToolEntry> {
  const { fs, root } = persist;
  const { script, manifest, sha } = proveHead(args, builtinIds);
  const dir = `${toolsDirOf(root)}/${manifest.name}`;
  const vdir = `${dir}/${manifest.version}`;
  const priorBytes = await readOrNull(fs, `${vdir}/tool.mjs`);
  if (priorBytes) {
    throw alreadyExists(manifest.name, manifest.version, createHash('sha256').update(priorBytes).digest('hex') === sha);
  }
  runSelfTest(script, manifest, api);
  await ensureDir(fs, `${root}/.vv`);
  await ensureDir(fs, toolsDirOf(root));
  await ensureDir(fs, dir);
  await ensureDir(fs, vdir);
  // 落盘三写任一颗炸＝**半截 vdir 会把这版砖死**（撞版校验见 tool.mjs 就 ALREADY_EXISTS，而名册没进
  // ＝uninstallTool 查无此册＝没有自救路，只能手删 .vv/tools）——尽力摘净再抛（⛔ 盖过原错），与
  // 「selfTest 不过＝零残留」同一颗纪律：写炸也零残留。
  try {
    await fs.writeFile(`${vdir}/tool.mjs`, new TextEncoder().encode(script));
    await fs.writeFile(`${vdir}/tool.json`, new TextEncoder().encode(JSON.stringify(manifest, null, 2)));
    await fs.writeFile(`${dir}/current`, new TextEncoder().encode(manifest.version));   // 回滚只动它（§8.2）
  } catch (e) {
    await fs.delete(vdir, { recursive: true }).catch(() => { /* 尽力清场——清不动也把原错如实递出去 */ });
    throw e;
  }
  const versions = (await readDirOrEmpty(fs, dir)).filter(([, t]) => t === 2).map(([d]) => d).sort();
  const entry: UserToolEntry = {
    name: manifest.name, title: manifest.title, version: manifest.version, script,
    sha256: sha, installedAt: new Date().toISOString(), manifest, source: 'project', versions,
  };
  REGISTRY.set(manifest.name, entry); notify();
  return entry;
}

/** 启动装载（工程级）：扫 .vv/tools/*，读 current 指的那版进册。逐颗过 manifest 校验＋禁词扫描（与安装同闸——
 *  盘上那份可能被手改过）；坏行跳过＋点名进 skipped（⛔ 静默吞——调用方落账/上屏）。⛔ 重跑 selfTest（装时已验，启动不是验收场）。 */
export async function loadProjectTools(fs: UserToolsFs, root: string, builtinIds: readonly string[]): Promise<{ loaded: string[]; skipped: Array<{ name: string; why: string }> }> {
  const loaded: string[] = [];
  const skipped: Array<{ name: string; why: string }> = [];
  for (const [name, type] of await readDirOrEmpty(fs, toolsDirOf(root))) {
    if (type !== 2) continue;
    try {
      const dir = `${toolsDirOf(root)}/${name}`;
      const current = new TextDecoder().decode(await fs.readFile(`${dir}/current`)).trim();
      const vdir = `${dir}/${current}`;
      const manifest = validateManifest(JSON.parse(new TextDecoder().decode(await fs.readFile(`${vdir}/tool.json`))), builtinIds);
      if (manifest.version !== current) throw new UserToolReject('SCHEMA_INVALID', `current「${current}」与 manifest.version「${manifest.version}」分家（手改过一个没动另一个）`);
      const script = new TextDecoder().decode(await fs.readFile(`${vdir}/tool.mjs`));
      scanForbidden(script);
      const versions = (await readDirOrEmpty(fs, dir)).filter(([, t]) => t === 2).map(([d]) => d).sort();
      const st = await fs.stat(`${vdir}/tool.json`).catch(() => null);
      REGISTRY.set(name, {
        name, title: manifest.title, version: current, script,
        sha256: createHash('sha256').update(script, 'utf8').digest('hex'),
        installedAt: st ? new Date(st.mtimeMs).toISOString() : '', manifest, source: 'project', versions,
      });
      loaded.push(name);
    } catch (e) {
      skipped.push({ name, why: String((e as Error)?.message ?? e).slice(0, 160) });
    }
  }
  if (loaded.length) notify();
  return { loaded, skipped };
}

/** 回滚（工程级）：to 必须在盘上版本史内（否则 'no-such-version'）→ 改写 current＋把目标版换装进册
 *  （跑的即回滚版——B4① 的 sha256 对账靠这一下）。零文件改动＝只动 current 那一颗。 */
export async function rollbackProjectTool(fs: UserToolsFs, root: string, name: string, to: string): Promise<'ok' | 'no-such-version'> {
  const bare = name.startsWith('user.') ? name.slice(5) : name;
  const dir = `${toolsDirOf(root)}/${bare}`;
  const versions = (await readDirOrEmpty(fs, dir)).filter(([, t]) => t === 2).map(([d]) => d).sort();
  if (!versions.includes(to)) return 'no-such-version';   // B4③ 反向自证：摘这颗判据＝幽灵版本滚得过去（红）
  const prior = REGISTRY.get(bare);
  await fs.writeFile(`${dir}/current`, new TextEncoder().encode(to));
  const manifest = validateManifest(JSON.parse(new TextDecoder().decode(await fs.readFile(`${dir}/${to}/tool.json`))), []);
  const script = new TextDecoder().decode(await fs.readFile(`${dir}/${to}/tool.mjs`));
  REGISTRY.set(bare, {
    name: bare, title: manifest.title, version: to, script,
    sha256: createHash('sha256').update(script, 'utf8').digest('hex'),
    installedAt: prior?.installedAt ?? '', manifest, source: 'project', versions,
  });
  notify();
  return 'ok';
}

/** 卸载（工程级）：删 <name>/ 整目录（递归）＋摘名册行——`.vv/tools/` 空目录保留（§8.3，与 .vv/audit 同风）。
 *  删不动＝抛出去且名册行原样（先盘后册，⛔ 半截卸载）。 */
export async function uninstallProjectTool(fs: UserToolsFs, root: string, name: string): Promise<void> {
  const bare = name.startsWith('user.') ? name.slice(5) : name;
  await fs.delete(`${toolsDirOf(root)}/${bare}`, { recursive: true });
  REGISTRY.delete(bare); notify();
}

/** 测试专用：清册（台架每格白手起）。 */
export function __resetUserTools(): void { REGISTRY.clear(); }

/** 换工程清场（2026-11-07，P1-① 同族第三颗）：同窗口 Close→Open Folder ⛔ 重启 extension host——
 *  工程级条目（从旧根 `.vv/tools/` 装来的脚本）若留册，新根的 agent 会调到**旧根的工具**
 *  （撞名更坏：新根同名装不上＝ALREADY_EXISTS 假撞）。只摘工程级（source==='project'）；
 *  会话级留着——它的生命周期定义是**窗口**（「窗口关即无」），⛔ 是工程。 */
export function resetProjectTools(): void {
  let dropped = 0;
  for (const [k, e] of REGISTRY) if (e.source === 'project') { REGISTRY.delete(k); dropped++; }
  if (dropped) notify();
}
