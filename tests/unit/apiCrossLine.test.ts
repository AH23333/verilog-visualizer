import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * R217／#123 第一笔＋R226 第二笔：同一条产品原语**跨线**时的必填实参对照（正册＝`shared/apiCrossLine.json`）。
 *
 * R226 之前它比的是**三处真身**：`shared/apiRequired.json` 的 `required`（RPC 线）・
 * `mcpserver.rs` 的 `DesktopTool.required: &[…]`（MCP 线）・同档 `schema_*` 里再手写一遍的 `"required"`。
 * 现在 MCP 线也进了那颗档（`mcp` 段，键＝工具全名）＝**两线一段、一颗正本**，于是：
 *  · 本尺继续真判"两线同一串（模别名）"——两侧都从正本读，比的是**语义**而⛔ 抄写；
 *  · 原第三处（schema 里那份手写）被摘除＝改由 cargo `mcp_required_has_one_owner_the_roster` 钉
 *    "发布出去的 `inputSchema.required` 由名册注入"（⛔ 悄悄少一维：那一维换了主人，没丢）；
 *  · 另加一条**覆盖**判据：MCP 线的工具 id 尾段若在 RPC 名册里有同名颗，就必须在册声明 pair。
 */
const roster = JSON.parse(readFileSync('shared/apiCrossLine.json', 'utf8')) as {
  aliases: Record<string, string>;
  pairs: Array<{ primitive: string; rpc: string; mcp: string; rpcRequired: string[]; mcpRequired: string[] }>;
};
const apiRequired = JSON.parse(readFileSync('shared/apiRequired.json', 'utf8')) as {
  required: Record<string, string[]>;
  mcp: Record<string, string[]>;
};
const mcp = readFileSync('src-tauri/src/mcpserver.rs', 'utf8');

/** MCP 线那颗工具的必填＝名册的 `mcp` 段（R226：⛔ 再去 Rust 档里挖字面串——那份已摘）。 */
const mcpRequiredOf = (id: string): string[] | null =>
  Object.prototype.hasOwnProperty.call(apiRequired.mcp, id) ? [...apiRequired.mcp[id]].sort() : null;
/** 套别名后再比（`uri ↔ path` 那颗是**故意的分岔**，⛔ 读成 bug，也⛔ 让它无册可查）。 */
const viaAlias = (keys: string[]) => keys.map((k) => roster.aliases[k] ?? k).sort();

describe('R217／#123：跨线必填对照（一条原语两条线，两侧都从一颗正本读）', () => {
  it('①在册的每颗 pair：RPC 段 ↔ MCP 段逐颗相等（MCP 侧先套别名），且对照册自己⛔ 抄漂', () => {
    for (const p of roster.pairs) {
      const rpcSide = [...(apiRequired.required[p.rpc] ?? [])].sort();
      const got = mcpRequiredOf(p.mcp);
      expect(got, `名册的 mcp 段查无那颗 ${p.mcp}（R226 起 MCP 线的必填也住这颗档）`).toBeTruthy();
      // 对照册里声明的那串要与**正本**相等（本册是给人读的那份说明，漂了就是第二份真值说谎）
      expect([...got!], `${p.mcp}：本册声明的 mcpRequired 与名册不等`).toEqual([...p.mcpRequired].sort());
      expect(rpcSide).toEqual([...p.rpcRequired].sort());
      expect(viaAlias(got!)).toEqual(rpcSide);   // ← 真判据：两线**同一串**（模别名）
    }
    expect(roster.pairs.length, '在册 pair 颗数＝0 ⇒ ①②两臂全在空档上恒真').toBeGreaterThanOrEqual(2);
  });

  it('②颗数相等（⛔ 一侧悄悄多一颗：别名是 1:1，颗数⛔ 等就是分岔）', () => {
    for (const p of roster.pairs) {
      expect(p.mcpRequired.length, `${p.primitive} 两线颗数不等`).toBe(p.rpcRequired.length);
    }
  });

  it('③覆盖闸：MCP 那颗 id 的尾段若在 RPC 名册里有同名颗，就**必须**在册声明 pair', () => {
    const ids = [...mcp.matchAll(/id: "([a-z]+\.[A-Za-z]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(5);   // ⛔ 因为解析不出名单就让这条判据空过（名册 812：数东西的尺要在已知非零的档上非零）
    const declared = new Set(roster.pairs.map((p) => p.mcp));
    const twins = ids.filter((id) => {
      const rpc = apiRequired.required[id.split('.')[1]];
      if (rpc === undefined) return false;
      const got = mcpRequiredOf(id);
      // 收窄有理由：**零颗必填**的双线（如 `copyToSandbox` 两侧都⛔ 实参）漂移咬不到，登记进来只会多一份要人养的噪声；
      // 一侧非零才是会分家的形状 ⇒ 必须在册（这一维⛔ 靠白名单放行）。
      return rpc.length > 0 || (got ? got.length > 0 : true);
    });
    for (const id of twins) expect(declared.has(id), `${id} 与 RPC 名册那颗 ${id.split('.')[1]} 是同一原语，却⛔ 进对照册`).toBe(true);
    expect(twins.length, `现读双线原语 ${twins.length} 颗——本册只声明了 ${roster.pairs.length} 对？`).toBeGreaterThanOrEqual(roster.pairs.length);
  });

  it('④别名册⛔ 空转：每条别名都要真被某颗 pair 用到（⛔ 留着没人吃的映射＝下一份说明书）', () => {
    const used = new Set(roster.pairs.flatMap((p) => p.mcpRequired.map((k) => (roster.aliases[k] ? k : ''))).filter(Boolean));
    for (const alias of Object.keys(roster.aliases)) expect(used.has(alias), `别名 ${alias} ⛔ 被任何在册 pair 用到`).toBe(true);
  });

  it('⑤那颗故意的分岔要**落字**：uri ↔ path 在册（⛔ 让读代码的人自己猜这是 bug 还是设计）', () => {
    expect(roster.aliases['uri']).toBe('path');
    const writeBody = roster.pairs.find((p) => p.rpc === 'writeTextFile');
    expect(writeBody?.mcp).toBe('fs.writeTextFile');
    expect(writeBody?.rpcRequired).toEqual(['path', 'content']);
  });
});
