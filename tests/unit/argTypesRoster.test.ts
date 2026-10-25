/**
 * R234／#169：`shared/apiRequired.json` 第三段 `argTypes` ⇔ 扩展壳 `dispatch.ts` 的 `RPC_SCHEMAS` **运行时真身**。
 *
 * 为什么拿真身而⛔ 再拿正则读文本：R226 对 `required` 用的是文本锚（那时 dispatch 没export那张表），
 * 而"正则解析嵌套对象"这件事本身会错——错在生成器与判据**共用同一颗正则**时，两边一起错就永远绿
 * （名册 793／814 那一族）。现在 `RPC_SCHEMAS` 已 export，判据直接吃运行时对象：只比顶层
 * `properties` 里声明了 `type` 的键（`type` 可以是字符串或数组形），嵌套 `items` 内层⛔ 在射程内
 * （两壳执行器也⛔ 管那一维——预演说得比执行闸宽＝预演⛔ 能当证据）。
 */
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { RPC_METHODS, RPC_SCHEMAS } from '../../extension/src/dispatch';

const roster = JSON.parse(readFileSync('shared/apiRequired.json', 'utf8')) as {
  methods: string[];
  argTypes: Record<string, Record<string, string | string[]>>;
};
const protocol = readFileSync('src-tauri/src/protocol.rs', 'utf8');

/** 真身里"顶层且声明了 type"的那一截——与 `toolRegistry.ts` 那颗闸读的同一层。 */
function declaredTypes(method: string): Record<string, string | string[]> {
  const props = (RPC_SCHEMAS as Record<string, { schema?: { properties?: Record<string, { type?: unknown }> } }>)[method]?.schema?.properties ?? {};
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of Object.entries(props)) {
    const t = v?.type;
    if (typeof t === 'string' || Array.isArray(t)) out[k] = t as string | string[];
  }
  return out;
}

describe('argTypes 名册 ⇔ RPC_SCHEMAS 真身（桌面用户面形状闸的那张册）', () => {
  const methodsWithTypes = RPC_METHODS.filter((m) => Object.keys(declaredTypes(m)).length > 0);

  it('双向差集：真身声明了形状的每一颗都在册，册里⛔ 多出一颗真身没声明的', () => {
    const missing = methodsWithTypes
      .filter((m) => Object.keys(roster.argTypes[m] ?? {}).length === 0)
      .map((m) => `${m}（真身有 ${Object.keys(declaredTypes(m)).length} 颗声明，册里⛔ 这颗方法）`);
    expect(missing, '这些方法的形状只长在扩展壳那侧，桌面⛔ 闸').toEqual([]);
    const extra = Object.entries(roster.argTypes)
      .filter(([m, props]) => Object.keys(declaredTypes(m)).length === 0 || Object.keys(props).some((k) => !(k in declaredTypes(m))))
      .map(([m, props]) => `${m}:${Object.keys(props).join(',')}`);
    expect(extra, '册里这些条目在真身里⛔ 对应声明＝桌面会按一张假册拒用户合法的枪').toEqual([]);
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
    const notRpc = Object.keys(roster.argTypes).filter((m) => !RPC_METHODS.includes(m as typeof RPC_METHODS[number]));
    expect(notRpc, '册里的方法⛔ 在 RPC 名册里').toEqual([]);
  });

  it('接线：桌面真吃这张册（`argTypes` 键＋`check_arg_types` 的实参形状判据）', () => {
    const production = protocol.split('\n#[cfg(test)]')[0] ?? '';
    expect(production.length, '生产域读空＝切法漂了（那颗 `#[cfg(test)]` 挪了位置先改这里）').toBeGreaterThan(2000);
    expect(production, '桌面⛔ 再读那颗段＝形状闸只看必填名册').toContain('"argTypes"');
    expect(production, '形状闸⛔ 长在 gate_rpc 上＝写了个⛔ 有人调的判据').toContain('check_arg_types(method, args)');
    expect(production, '判据⛔ 复用那颗主人（第三条线自己写一份＝两壳三套话）').toContain('crate::gates::arg_type_ok(v, ty)');
  });
});
