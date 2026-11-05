/**
 * R234／#169：`shared/apiRequired.json` 第三段 `argTypes` ⇔ 扩展壳 `dispatch.ts` 的 `RPC_SCHEMAS` **运行时真身**。
 *
 * 为什么拿真身而⛔ 再拿正则读文本：R226 对 `required` 用的是文本锚（那时 dispatch 没export那张表），
 * 而"正则解析嵌套对象"这件事本身会错——错在生成器与判据**共用同一颗正则**时，两边一起错就永远绿
 * （名册 793／814 那一族）。现在 `RPC_SCHEMAS` 已 export，判据直接吃运行时对象。
 * ⚠ 射程（R315／#200 改口径）：比的是**整条声明过的路径**（顶层 `path`・对象内 `config.model`・数组元内 `items[].name`），
 * 词法与那颗执行判据同一颗主人（`shared/apiProbe.ts::declaredTypePaths` 与 `badTypePaths` 一起走同一层）——
 * 名册少了嵌套那一截＝本尺红，而两壳执行闸从此**真验**那一截（⛔ 再出现"schema 说得出、闸管不到"的空头承诺）。
 *
 * R344（用户硬尺②）：扩展壳摘除 agent 运行时后，`apiRequired.json` **不动**（桌面 include_str! 消费链吃满），
 * 册里 agentConfig／agentRun 两条 argTypes **有意**只喂桌面——本档的分岔登记与 tauriMirror ① 的
 * DESK_ONLY_RPC 同款（⛔ 静默：哪颗桌面不再有＝过期登记红；哪颗回了扩展名册＝销账红）。
 */
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { RPC_METHODS, RPC_SCHEMAS } from '../../extension/src/dispatch';
import { declaredTypePaths, type SchemaNode } from '../../shared/apiProbe';
import { rustProdDomain } from '../../shared/rustProd';   // R434／#206：生产域那颗主人

const roster = JSON.parse(readFileSync('shared/apiRequired.json', 'utf8')) as {
  methods: string[];
  argTypes: Record<string, Record<string, string | string[]>>;
};
const protocol = readFileSync('src-tauri/src/protocol.rs', 'utf8');

// R344 分岔登记（与 tauriMirror ① 的 DESK_ONLY_RPC 同一颗册）：argTypes 册里这两条只喂桌面。
const DESK_ONLY_RPC = ['agentConfig', 'agentRun'];

/** 真身里"声明了 type 的每一条路径"——与 `badTypePaths` 那颗闸读的同一层（顶层＋嵌套）。 */
function declaredTypes(method: string): Record<string, string | string[]> {
  return declaredTypePaths((RPC_SCHEMAS as Record<string, { schema?: SchemaNode }>)[method]?.schema);
}

describe('argTypes 名册 ⇔ RPC_SCHEMAS 真身（桌面用户面形状闸的那张册）', () => {
  const methodsWithTypes = RPC_METHODS.filter((m) => Object.keys(declaredTypes(m)).length > 0);

  it('双向差集：真身声明了形状的每一颗都在册，册里⛔ 多出一颗真身没声明的', () => {
    const missing = methodsWithTypes
      .filter((m) => Object.keys(roster.argTypes[m] ?? {}).length === 0)
      .map((m) => `${m}（真身有 ${Object.keys(declaredTypes(m)).length} 颗声明，册里⛔ 这颗方法）`);
    expect(missing, '这些方法的形状只长在扩展壳那侧，桌面⛔ 闸').toEqual([]);
    const extra = Object.entries(roster.argTypes)
      .filter(([m, props]) => !DESK_ONLY_RPC.includes(m)
        && (Object.keys(declaredTypes(m)).length === 0 || Object.keys(props).some((k) => !(k in declaredTypes(m)))))
      .map(([m, props]) => `${m}:${Object.keys(props).join(',')}`);
    expect(extra, '册里这些条目在真身里⛔ 对应声明＝桌面会按一张假册拒用户合法的枪').toEqual([]);
    // R344 正件：deskOnly 那两条还得在册（桌面 check_arg_types 的形状闸吃它们）且桌面真有那两臂。
    for (const m of DESK_ONLY_RPC) {
      const props = Object.keys(roster.argTypes[m] ?? {});
      expect(props.length, m + '：deskOnly 的 argTypes 桌面侧缺册＝形状闸空放').toBeGreaterThan(0);
      expect(protocol, m + '：登记的 deskOnly 桌面臂不在＝过期登记（该销账）').toContain(`"${m}" =>`);
    }
    // 桌面嵌套那一截也照旧在册：agentConfig 的 `config.*` 点路径（扩展壳 schema 摘了，桌面闸还吃它）。
    expect(Object.keys(roster.argTypes['agentConfig'] ?? {}).some((k) => k.includes('.')),
      'agentConfig 的 config.* 点路径从册里消失＝桌面 RPC 线的嵌套形状闸静默空放').toBe(true);
  });

  it('逐颗比 type（含数组形 union），顺序⛔ 影响', () => {
    const norm = (t: string | string[]) => (Array.isArray(t) ? [...t].sort().join('|') : t);
    for (const m of methodsWithTypes) {
      const truth = declaredTypes(m);
      const listed = roster.argTypes[m] ?? {};
      expect(Object.keys(listed).sort(), `${m} 的键集与真身分家`).toEqual(Object.keys(truth).sort());
      for (const k of Object.keys(truth)) {
        expect(norm(listed[k]), `${m}.${k} 的类型与真身不同形（桌面按假形状拦合法的枪／放过错形状的枪）`).toBe(norm(truth[k]));
      }
    }
  });

  it('非空正件：这颗册⛔ 是空的（读空＝桌面那道闸无声全放）', () => {
    expect(Object.keys(roster.argTypes).length, 'argTypes 方法颗数').toBeGreaterThanOrEqual(15);
    const keys = Object.values(roster.argTypes).reduce((a, b) => a + Object.keys(b).length, 0);
    expect(keys, 'argTypes 键颗数').toBeGreaterThanOrEqual(25);
    expect(methodsWithTypes.length, '真身那边声明了形状的方法颗数（与上面两颗一起数，一头漂了就红）').toBeGreaterThanOrEqual(15);
  });

  it('方法名必须在 `methods` 名册里（打错的名字＝死条目＝那颗闸永远管不到真方法）', () => {
    const dead = Object.keys(roster.argTypes).filter((m) => !roster.methods.includes(m));
    expect(dead, '这些条目是死的：桌面 dispatch ⛔ 会问到它们').toEqual([]);
    const notRpc = Object.keys(roster.argTypes).filter((m) => !RPC_METHODS.includes(m as typeof RPC_METHODS[number]) && !DESK_ONLY_RPC.includes(m));
    expect(notRpc, '册里的方法⛔ 在 RPC 名册里也⛔ 在 deskOnly 登记里＝死条目').toEqual([]);
  });

  it('接线：桌面真吃这张册（`argTypes` 键＋`check_arg_types` 的实参形状判据）', () => {
    const production = rustProdDomain(protocol);
    expect(production.length, '生产域读空＝那颗主人（shared/rustProd.ts）没吃到正文').toBeGreaterThan(2000);
    expect(production, '桌面⛔ 再读那颗段＝形状闸只看必填名册').toContain('"argTypes"');
    expect(production, '形状闸⛔ 长在 gate_rpc 上＝写了个⛔ 有人调的判据').toContain('check_arg_types(method, args)');
    expect(production, '判据⛔ 复用那颗主人（第三条线自己写一份＝两壳三套话）').toContain('crate::gates::arg_type_ok(v, ty)');
  });

  it('⑤ R315／#200：嵌套那一层从此有人验——颗数现数・册里要在・四颗读者都吃那颗深判据', () => {
    /** 嵌套＝真身声明了 type 而**⛔ 顶层**的那条路径（`config.model`／`items[].name`）。
     *  R314 那批登记的是"只声明、两壳都⛔ 验"；这一格把它翻成三条正面钉：颗数・在册・接线。 */
    const nested: string[] = [];
    for (const m of RPC_METHODS) {
      for (const [p, t] of Object.entries(declaredTypes(m))) {
        if (p.includes('.') || p.includes('[]')) nested.push(`${m}:${p}=${JSON.stringify(t)}`);
      }
    }
    console.log(`NESTED-TYPED-PATHS ${nested.length} :: ${nested.join(' | ')}`);
    // R344（用户硬尺②）：agentConfig 的 `config.*` 四条嵌套路径随扩展壳 schema 摘除（15→11；桌面侧
    // 那四条照旧在册＝apiRequired.argTypes，由 deskOnly 正件那格点着）——下界同步落，⛔ 留旧数养假红。
    expect(nested.length, '一颗嵌套声明都读不到＝这颗格瞎了（或 schema 全扁平了，那 #200 该撤）').toBeGreaterThanOrEqual(11);
    /** 在册：每条嵌套路径都必须在桌面那张册的同名方法下（缺＝桌面那条线仍只验顶层＝两壳分岔） */
    const offRoster = nested.filter((s) => {
      const [m, p] = s.split(':');
      return !(p.split('=')[0] in (roster.argTypes[m] ?? {}));
    });
    expect(offRoster, `这些嵌套路径⛔ 在名册里（桌面那颗 check_arg_types 就验不到它们）：${offRoster.join(' ')}`).toEqual([]);
    /** 接线：四颗读者都改吃深的那一颗判据（写了判据而⛔ 有人调＝第 0 格假绿） */
    const production = rustProdDomain(protocol);
    const tsGate = readFileSync('extension/src/toolRegistry.ts', 'utf8');
    const mcpGate = readFileSync('src-tauri/src/mcpserver.rs', 'utf8');
    expect(tsGate, '扩展壳执行闸⛔ 再走那条深判据＝嵌套又回到只声明').toContain('badTypePaths(');
    expect(mcpGate, '桌面 MCP 线⛔ 再走那条深判据＝agent 面只验顶层').toContain('bad_type_paths(');
    const gatesRs = readFileSync('src-tauri/src/gates.rs', 'utf8');
    expect(gatesRs, 'Rust 侧那颗深判据不在场＝桌面 MCP 线只能吃顶层（与扩展壳分岔）').toContain('pub fn bad_type_paths(');
    expect(production, '桌面 RPC 线的册现在带点路径——⛔ 按整串键去 args.get(key) 查＝items[].name 永远查不到＝那颗闸静默全放').toContain('resolve_arg_path(');
  });
});
