/**
 * `shared/userTools.ts` —— user.* 自建工具机制的**纯判定件**（设计稿 USER_TOOLS §2/§3/§6）：
 * manifest 校验（schema 词表硬钉，⛔ 引 ajv）＋脚本禁词扫描＋selfTest 的形状判据（shapeMatch）。
 *
 * 纪律面：
 *  · `perm` 只许 'read'——自建工具**永远没有写面**（上位稿 §4.3）；
 *  · name 裸名（^[a-z][a-z0-9]{0,31}$）——`user.` 前缀由注册处拼；manifest.name 自带前缀写法＝拒（⛔ 双写）；
 *  · 撞内置名册（不区分大小写）／撞保留前缀（sys./fs./host./compile./graph./res./bindings./circuits./project./user.）＝拒；
 *  · 禁词扫描是**闸**，沙箱上下文无绑定是**墙**——单过一层不算漏（§3 双保险）。
 *
 * 双壳：扩展壳直接吃本档；桌面壳跟进时镜像（梯队面——本批 P3-a 只落扩展壳＋rpc 面）。
 */

/** manifest 的合法键全集（additionalProperties:false——词表外键即拒）。 */
export const MANIFEST_KEYS = ['name', 'title', 'description', 'version', 'inputSchema', 'returns', 'perm', 'selfTest'] as const;
/** 保留前缀（撞＝拒装）。 */
export const RESERVED_PREFIXES = ['sys.', 'fs.', 'host.', 'compile.', 'graph.', 'res.', 'bindings.', 'circuits.', 'project.', 'user.'] as const;
/** 脚本禁词（\b 边界；命中＝FORBIDDEN_TOKEN 拒装）。`.constructor` 全禁＝Function 构造器经 constructor 链
 *  （`this.constructor.constructor('return process')()`）的入库口；合法分析脚本没有读 .constructor 的正当用途。 */
export const FORBIDDEN_RE = /\b(require|import|process|fetch|globalThis|eval|child_process|execSync|__proto__)\b|Function\s*\(|\.constructor\b|constructor\s*\[/;

export class UserToolReject extends Error {
  constructor(public readonly code: 'SCHEMA_INVALID' | 'FORBIDDEN_TOKEN', message: string) { super(message); }
}

/** manifest 校验。拒＝抛 UserReject（code＋人话 message）。返回归一的 manifest（trim 后）。 */
export function validateManifest(m: unknown, builtinIds: readonly string[]): { name: string; title: string; description: string; version: string; inputSchema: Record<string, unknown>; returns: string; selfTest: { input: Record<string, unknown>; expectShape: Record<string, unknown> } } {
  const bad = (msg: string): never => { throw new UserToolReject('SCHEMA_INVALID', msg); };
  if (!m || typeof m !== 'object' || Array.isArray(m)) bad('manifest 要是一颗对象（tool.json 的内容）');
  const o = m as Record<string, unknown>;
  for (const k of Object.keys(o)) {
    if (!(MANIFEST_KEYS as readonly string[]).includes(k)) bad(`manifest 里「${k}」是词表外键（只认 ${MANIFEST_KEYS.join('/')}）`);
  }
  for (const req of ['name', 'title', 'version', 'inputSchema', 'returns', 'selfTest']) {
    if (o[req] === undefined) bad(`manifest 缺「${req}」（必填六颗：name/title/version/inputSchema/returns/selfTest）`);
  }
  const name = String(o.name ?? '');
  if (name.startsWith('user.')) bad(`name 写裸名（「user.」前缀由注册处拼——「${name}」＝双写）`);
  // 撞内置/在册先判（大小写归一——「Graph.Read」要吃的是撞名拒而不是形状拒）；形状拒在后
  if (builtinIds.some((id) => id.toLowerCase() === name.toLowerCase() || id.toLowerCase() === `user.${name.toLowerCase()}`)) {
    bad(`name「${name}」撞内置/在册工具（不区分大小写）——自建工具的硬前缀是 user.`);
  }
  // R482 §7-2：保留前缀判据排在形状闸**之前**，且吃**完整带点前缀**（sys. 而非 sys）——
  // 旧形 `p.slice(0,-1)` 去点后把 resume/systolic/hostmap/graphexpr/graphite 等合法裸名全误拒，
  // 而带点全名（sys.x）又先被形状闸拒 ⇒ 这条判据同时是「误拒」与「死码」。
  // 裸名正则不含点 ⇒ 合法裸名永远撞不到带点前缀；真撞的（sys.ping）才在这里被点名拒下。
  if (RESERVED_PREFIXES.some((p) => name.startsWith(p))) bad(`name「${name}」撞保留前缀（${RESERVED_PREFIXES.join(' ')}）`);
  if (!/^[a-z][a-z0-9]{0,31}$/.test(name)) bad(`name「${name}」不合 ^[a-z][a-z0-9]{0,31}$（小写字母开头，小写＋数字，≤32）`);
  const title = String(o.title ?? '');
  if (!title || title.length > 60) bad('title 必填且 ≤60 字');
  if (o.description !== undefined && String(o.description).length > 500) bad('description ≤500 字');
  const version = String(o.version ?? '');
  if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) bad(`version「${version}」要 semver 三段（如 v1.0.0）`);
  if (!o.inputSchema || typeof o.inputSchema !== 'object' || Array.isArray(o.inputSchema)) bad('inputSchema 要是一颗对象（JSON Schema）');
  const returns = String(o.returns ?? '');
  if (!returns || returns.length > 300) bad('returns 必填且 ≤300 字（一句话说清回什么）');
  if (o.perm !== undefined && o.perm !== 'read') bad(`perm 只许 "read"（自建工具永远没有写面）——现读 ${JSON.stringify(o.perm)}`);
  const st = o.selfTest;
  if (!st || typeof st !== 'object' || Array.isArray(st)) bad('selfTest 要是一颗对象 {input, expectShape}');
  const sto = st as Record<string, unknown>;
  if (sto.input === undefined || sto.expectShape === undefined) bad('selfTest 缺键（要 input 与 expectShape 两颗）');
  if (!sto.input || typeof sto.input !== 'object' || Array.isArray(sto.input)) bad('selfTest.input 要是一颗对象');
  if (!sto.expectShape || typeof sto.expectShape !== 'object' || Array.isArray(sto.expectShape)) bad('selfTest.expectShape 要是一颗对象（形状样例：逐键存在＋类型相等即过，值不比）');
  return {
    name, title,
    description: o.description === undefined ? '' : String(o.description),
    version,
    inputSchema: o.inputSchema as Record<string, unknown>,
    returns,
    selfTest: { input: sto.input as Record<string, unknown>, expectShape: sto.expectShape as Record<string, unknown> },
  };
}

/** 脚本禁词扫描。命中＝抛 FORBIDDEN_TOKEN（带命中词）。 */
export function scanForbidden(script: string): void {
  const hit = script.match(FORBIDDEN_RE);
  if (hit) {
    throw new UserToolReject('FORBIDDEN_TOKEN', `脚本命中禁词「${hit[0].trim()}」——沙箱里本来就没有这些绑定（扫描是闸、无绑定是墙；要 IO/进程能力的分析请走内置工具）`);
  }
}

/** 值的类型族（returnsShape 同词表）。 */
function familyOf(v: unknown): string {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  const t = typeof v;
  if (t === 'object') return 'object';
  if (t === 'string' || t === 'number' || t === 'boolean') return t;
  return 'other';
}

/**
 * selfTest 的形状判据（§2/§6：逐键存在＋类型相等即过，**值不比**）：
 * expectShape 的每颗键在 actual 在场且同族；object 递归、array 比首元素（空数组样例＝只吃类型）。
 * 返回缺的那颗键的点路径（全合＝null）。
 */
export function shapeMatch(expectShape: unknown, actual: unknown, path = ''): string | null {
  if (familyOf(expectShape) !== familyOf(actual)) return path || '(根)';
  if (familyOf(expectShape) === 'object') {
    for (const [k, v] of Object.entries(expectShape as Record<string, unknown>)) {
      const sub = shapeMatch(v, (actual as Record<string, unknown>)[k], path ? `${path}.${k}` : k);
      if (sub) return sub;
    }
  } else if (familyOf(expectShape) === 'array') {
    const ea = expectShape as unknown[];
    const aa = actual as unknown[];
    if (ea.length > 0 && aa.length > 0) return shapeMatch(ea[0], aa[0], `${path}[0]`);
  }
  return null;
}
