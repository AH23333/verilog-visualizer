import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { loadApiContract } from '../../extension/src/apiSurface';

/**
 * R220／#125：**"当前颗数"只许由现读产生**（名册 865：并行会话会把那颗数推走；名册 866：清单的标题颗数与表体行数要同批动）。
 *
 * 这颗尺⛔ 新开一份名册——它只把**已有**的三颗真源对起来：
 *   契约里 `surfaces` 含 `rpc` 的那批 ＝ `shared/apiRequired.json` 的键集 ＝ 交接文档 §3.2 标题自称的那颗数。
 * 现读（2026-10-25）：三者都是 **22**，双向差集空；文档 `docs/API_REFERENCE.md` 的「生成工具数」＝契约 `tools` 颗数 **59**。
 * ⚠ 只核**现在时**的数：CHANGELOG 里那些「第 20 颗」「第 22 颗」是**序数**（谁第几个进来），⛔ 参与对账、更⛔ 追改。
 */
const contract = loadApiContract();
const rpcSide = Object.entries(contract.tools)
  .filter(([, t]) => ((t as { surfaces?: string[] }).surfaces ?? []).includes('rpc'))
  .map(([id]) => id.split('.', 2)[1]).sort();
const roster = Object.keys(JSON.parse(readFileSync('shared/apiRequired.json', 'utf8')).required as Record<string, string[]>).sort();
const form = readFileSync('docs/PRODUCT_FORM_AND_HANDOFF.md', 'utf8');

describe('R220／#125：当前颗数三源对齐（契约 rpc 面 ＝ 必填名册 ＝ §3.2 标题那颗数）', () => {
  it('①基准⛔ 空转：三处都数到非零（名册 812：数东西的尺要在已知非零的档上非零）', () => {
    expect(rpcSide.length).toBeGreaterThan(5);
    expect(roster.length).toBeGreaterThan(5);
  });

  it('②契约 rpc 面 == 必填名册（双向差集；桌面 `check_required` 与扩展壳 `RPC_SCHEMAS` 都吃这张册）', () => {
    expect(roster, `名册多出来（⛔ rpc 面却带必填）：${roster.filter((k) => !rpcSide.includes(k)).join(', ')}`).toEqual(rpcSide);
    expect(rpcSide, `rpc 面有账而名册缺（桌面那道闸看假册＝静默放行缺实参）：${rpcSide.filter((k) => !roster.includes(k)).join(', ')}`).toEqual(roster);
  });

  it('③§3.2 标题自称那颗数 ＝ 名册现读（"清单（N 个…"只认这颗等式，⛔ 靠人记）', () => {
    const line = form.split('\n').find((l) => l.startsWith('### 3.2 RPC 方法清单'));
    expect(line, '§3.2 那颗标题不见了').toBeTruthy();
    const m = /（(\d+) 个/.exec(line as string);
    expect(m, `§3.2 标题里没写出"（N 个"那颗数：${line}`).toBeTruthy();
    expect(Number(m![1]), `§3.2 标题写 ${m![1]} 个，名册现读 ${roster.length} 个`).toBe(roster.length);
    // 同一节里表体行数也要等于那颗数（866：标题与表体只改一半＝两者互相说谎）
    const body: string[] = [];
    const at = form.split('\n').indexOf(line as string);
    for (const l of form.split('\n').slice(at + 1)) {
      if (/^#{2,3} /.test(l)) break;
      if (!l.trim().startsWith('|')) continue;
      const cells = l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|');
      if (new Set(cells.join('')).size === 1 && /^[ :\-$]+$/.test(cells.join(''))) continue;
      const name = cells[0].trim().replace(/`/g, '');
      if (name && name !== 'method') body.push(name);
    }
    expect(body.length, `§3.2 表体 ${body.length} 行 ⫦ 标题写 ${m![1]} 个`).toBe(Number(m![1]));
    expect([...body].sort()).toEqual(roster);
  });

  it('④生成物那句「生成工具数 N」＝契约 tools 减桌面独有分岔那两颗（apiDoc 改了却忘跑 api:doc 时，这颗先红）', () => {
    // R344（用户硬尺②）：契约保 host.agentConfig／host.agentRun 两行喂桌面 gate_rpc（62），扩展壳
    // registry 有意⛔ 设 handler（60）——生成器跟 registry 走，颗数主人＝契约−分岔。
    // 这颗册与 tauriMirror ①／argTypesRoster／vscodeShell／apiDoc 那几处 DESK_ONLY_RPC 同一颗，⛔ 静默。
    const DESK_ONLY_RPC = ['host.agentConfig', 'host.agentRun'];
    const ref = readFileSync('docs/API_REFERENCE.md', 'utf8');
    const m = /生成工具数 \*\*(\d+)\*\*/.exec(ref);
    expect(m, 'API_REFERENCE 里那颗「生成工具数」不见了').toBeTruthy();
    const expected = Object.keys(contract.tools).filter((id) => !DESK_ONLY_RPC.includes(id)).length;
    expect(Number(m![1]), `生成物写 ${m![1]}，契约现读 ${Object.keys(contract.tools).length}（减桌面独有 ${DESK_ONLY_RPC.length} 颗＝${expected}）`).toBe(expected);
  });
});
