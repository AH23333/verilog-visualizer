// ============================================================================
// R173②：契约 `returns`（成功回值形状）的唯一读法。
// 这是一颗⛔ 代码生成的账：52 句形状由人写（写时逐颗读 handler 的 return 现场），所以它天然会漂——
// 本文件存在的意义就是让漂移问得出来：调用方拿到的**真回包**必须落进声明的某一格
// （证人＝tests/unit/contractReturns.test.ts：假宿主真打一枪，再比顶层键名）。
//
// 语法（同一份说明写进 vv-api.schema.json 的 description，⛔ 两处各写一遍）：
//   · 顶层逗号分隔 `键名:类型`；键名带 `?`＝这颗可能整颗缺席；行首 `+`＝只在某条件下才有的键。
//   · ` | `（两侧带空格）＝互斥下落（分支）；`|`（不带空格）＝类型联合。这条区别就是解析依据，
//     所以"整个回值是 string 或 false"必须写成 `string|false`——写成带空格的那串是另一颗意思。
//   · 整串没有键名（`null`／`string[]`／`Record<string,string>`／`string|false`）＝裸回值。
//   · 失败⛔ 在这一栏表达：执行器一律抛 ToolError（toolRegistry.ts:179-196），回值只写成功那一面。
//
// ⚠ 射程（⛔ 把这颗尺读成"回值全形都对"）：它只比 **顶层键名集** 与 **声明成字面串的枚举**。
//   嵌套体内部（`files:{name,kb}[]` 里那两颗）在这一栏⛔ 有尺——要验那一层得逐层摆夹具，
//   登记为未判定；`other` 族（`object`、未识别的串）同样只当"在场"，⛔ 当"类型对"。
// ============================================================================

export type Family = 'null' | 'array' | 'object' | 'string' | 'number' | 'boolean' | 'other';

export interface DeclaredKey {
  name: string;
  type: string;
  /** `键?`——声明允许这颗缺席 */
  optional: boolean;
  /** `+键`——只在某分支/某条件下才出现 */
  conditional: boolean;
}

export interface DeclaredBranch {
  /** 裸回值的类型串；有键名的分支为 null */
  bare: string | null;
  keys: DeclaredKey[];
}

/** 深度计数把 `<>` 也算进去：`Record<string,string>` 里那颗逗号⛔ 是顶层分隔符。 */
function eachTopPiece(s: string, cb: (piece: string) => void): void {
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '{' || ch === '[' || ch === '(' || ch === '<') depth++;
    else if (ch === '}' || ch === ']' || ch === ')' || ch === '>') depth--;
    if (ch === ',' && depth === 0) { cb(cur); cur = ''; } else { cur += ch; }
  }
  cb(cur);
}

/** ` | `（带空格）切分支；类型联合的 `|`（不带空格）原样留在串里。 */
export function splitBranches(returns: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < returns.length; i++) {
    const ch = returns[i];
    if (ch === '{' || ch === '[' || ch === '(' || ch === '<') depth++;
    else if (ch === '}' || ch === ']' || ch === ')' || ch === '>') depth--;
    const sep = depth === 0 && ch === '|'
      && /\s/.test(returns[i - 1] ?? ' ') && /\s/.test(returns[i + 1] ?? ' ');
    if (sep) { out.push(cur.trim()); cur = ''; } else { cur += ch; }
  }
  out.push(cur.trim());
  return out.filter((b) => b.length > 0);
}

const KEY_RE = /^(\+?)([A-Za-z_]\w*)(\?)?:(.+)$/;

/** 解析一颗分支。认不动就交回 null——由完备性闸当场点名是哪颗工具（⛔ 静默收下坏形状：
 *  一条解析不动的声明在比对臂里等于"没声明"，那正是我们要防的那颗谎）。 */
export function parseBranch(branch: string): DeclaredBranch | null {
  const trimmed = branch.trim();
  if (!trimmed) return null;
  if (!/^[+]?[A-Za-z_]\w*\??:/.test(trimmed)) return { bare: trimmed, keys: [] };   // 整串就是个类型
  const keys: DeclaredKey[] = [];
  let pieces = 0;
  eachTopPiece(trimmed, (raw) => {
    const piece = raw.trim();
    if (!piece) return;
    pieces++;
    const m = KEY_RE.exec(piece);
    if (!m) return;
    keys.push({ conditional: m[1] === '+', name: m[2], optional: m[3] === '?', type: m[4].trim() });
  });
  if (keys.length !== pieces) return null;              // 有一段不认＝声明写坏了，交回 null
  return { bare: null, keys };
}

/** 类型串归成"族"——同名异型对账尺比的是族（`true` 与 `boolean` 同族，`'a'|'b'` 是 string 族）。
 *  认不出来＝'other'：比对臂只当"在场"，对账尺⛔ 拿它下结论（未判定要能说得出是哪些）。 */
export function familyOf(type: string): Family {
  const t = type.trim();
  if (t === 'null') return 'null';
  if (/\[\]$/.test(t)) return 'array';
  // `Record<K,V>` 与 `{...}` 同归 object：这颗尺比的是"能不能装着同一颗值"，⛔ 把写法差异报成冲突
  //（现读：`bindings.get` 的 `bindings:Record<string,string>` 与 `host.getConfig` 的 `bindings:{policy}` 是同一族）。
  if (/^Record</.test(t)) return 'object';
  if (/^\{/.test(t)) return 'object';
  const atoms = t.split('|').map((a) => a.trim()).filter(Boolean);
  if (!atoms.length) return 'other';
  const fam = (a: string): Family =>
    /^'/.test(a) || a === 'string' ? 'string'
      : /^\d|^-?\d/.test(a) || a === 'number' ? 'number'
        : a === 'boolean' || a === 'true' || a === 'false' ? 'boolean'
          : a === 'null' ? 'null'
            : /\[\]$/.test(a) ? 'array'
              : /^\{/.test(a) || /^Record</.test(a) ? 'object'
                : 'other';
  const fs = atoms.map(fam);
  return fs.every((f) => f === fs[0]) ? fs[0] : 'other';        // 混合联合＝这颗回值本来就不是一族
}

/** 声明侧的键名集：all＝含条件键的全部；required＝⛔ `?` 也⛔ `+` 的那些（真回包里必在场）。 */
export function keySets(branch: DeclaredBranch): { all: Set<string>; required: Set<string> } {
  const all = new Set<string>();
  const required = new Set<string>();
  for (const k of branch.keys) {
    all.add(k.name);
    if (!k.optional && !k.conditional) required.add(k.name);
  }
  return { all, required };
}

/** 回值该归哪一族（与 familyOf 同一套名字，两边才能对着比）。 */
export function familyOfValue(v: unknown): Family {
  if (v === null || v === undefined) return 'null';
  if (Array.isArray(v)) return 'array';
  if (typeof v === 'string') return 'string';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'boolean';
  return 'object';
}

/** 声明成 `'a'|'b'` 的枚举字面串；不是纯枚举就交回 null（⛔ 只比族：族对而枚举漂了同样是谎）。 */
export function enumLiterals(type: string): string[] | null {
  const parts = type.trim().split('|').map((p) => p.trim());
  if (!parts.length || !parts.every((p) => /^'[^']*$'$/.test(p))) return null;
  return parts.map((p) => p.slice(1, -1));
}
