/**
 * R296／#195：契约里 `ui` 那颗标记 ⇄「真有人按得到」的对账尺。
 *
 * 为什么要这颗：项目主形态已转向 Tauri，而 `ui` 这个词在 `extension/src/toolRegistry.ts` 的定义里是
 * **身份**（用户亲手点的树命令／标题钮），⛔ 是端点（端点＝`rpc`／`mcp`／`cli`）。闸②按端点放行，
 * 而文档／面板／agent 说明书都按 `surfaces` 讲"这颗给谁用"——⇒「这颗标了 ui」必须答得出**哪一具人类入口真指着它**。
 *
 * 两颗**声称层**（`shared/uiSurface.json._backer`）：① 契约 `ref` 是 `extension/package.json` 注册过的命令 id（扩展壳的按钮）；
 * ② 尾名在桌面 `fn dispatch` 的 `match method` 块里有一条臂（＝桌面 webview 那扇门收得到这个名字）。
 * ⚠ 这里刻意**⛔ 用**「在 src/ 全文搜尾名」当证据：尾名有 `list`／`get`／`set`／`move`／`rename` 这类通用词，
 * 一搜就撞进无关正文＝把⛔ 存在的入口报成有（名册 1083／1088）。那一层只留下界（④），⛔ 当 backer。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const REPO = join(__dirname, '../..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8');
const roster = JSON.parse(read('shared/uiSurface.json'));
const contract = JSON.parse(read('extension/api/vv-api.defaults.json'));
const pkg = JSON.parse(read('extension/package.json'));

/** 桌面 RPC 臂名册：**按函数体边界抽**——先定位 `fn dispatch(`，在大括号配平的那一段里找 `match method` 的臂。
 *  （我曾按缩进扫整档，把文档通道的 op 与按扩展名的分支一起当成 RPC 臂＝名册 1087 那颗假读数。） */
function desktopArms(): { arms: Set<string>; block: string } {
  const src = read('src-tauri/src/protocol.rs');
  const at = src.indexOf('fn dispatch(');
  expect(at, '找不到 `fn dispatch(`＝桌面换了写法要同改本尺（⛔ 让这把尺静默交空名册）').toBeGreaterThan(-1);
  const seg = src.slice(at);
  const matchAt = seg.indexOf('match method');
  expect(matchAt, '`fn dispatch` 里没有 `match method`＝端点闸的入口形状变了').toBeGreaterThan(-1);
  const open = seg.indexOf('{', matchAt);
  let depth = 0, close = -1;
  for (let i = open; i < seg.length; i++) {
    if (seg[i] === '{') depth++;
    else if (seg[i] === '}') { depth--; if (depth === 0) { close = i; break; } }
  }
  expect(close, '大括号没配平＝抽取边界失效').toBeGreaterThan(open);
  const block = seg.slice(open, close);
  return { arms: new Set([...block.matchAll(/"([A-Za-z][A-Za-z0-9]*)" =>/g)].map((m) => m[1])), block };
}

/** 尾名＝去掉线前缀那一颗（`fs.writeTextFile` ⇒ `writeTextFile`）。
 *  ⚠ ⛔ 写成 `id.split('.', 1)[1]`：那份切片只留**头**（`fs`），会把每颗尾名都判成不存在＝整把尺静默全红。 */
const tail = (id: string) => (id.includes('.') ? id.slice(id.indexOf('.') + 1) : id);
const uiTools = Object.entries(contract.tools as Record<string, any>).filter(([, v]) => (v.surfaces ?? []).includes('ui'));
const commandIds = new Set<string>((pkg.contributes?.commands ?? []).map((c: any) => c.command));
const { arms } = desktopArms();

const hasEntry = (id: string, v: any) => commandIds.has(String(v.ref ?? '')) || arms.has(tail(id));
const without = uiTools.filter(([id, v]) => !hasEntry(id, v)).map(([id]) => id).sort();

describe('R296／#195·`ui` 标记要有真入口撑着（两颗声称层＋名册等式＋死条目）', () => {
  it('① 抽取不自证聋：controls 每颗都要在桌面臂名册里', () => {
    expect(uiTools.length, '契约里标 ui 的工具为 0＝本尺瞎了').toBeGreaterThanOrEqual(10);
    expect(arms.size, '桌面臂名册空＝抽取扫错了块').toBeGreaterThanOrEqual(20);
    for (const name of roster.controls) expect(arms.has(name), `桌面臂名册少了 ${name}（正件缺＝那颗抽取聋）`).toBe(true);
  });

  it('② 反钉：别的 `match` 块的名字⛔ 许混进臂名册（名册 1087 那一刀）', () => {
    const leaked = roster['反钉'].filter((n: string) => arms.has(n));
    expect(leaked, `臂名册扫进了非 RPC 的臂：${leaked.join(' ')}＝抽取边界失效，整跑读数作废`).toEqual([]);
  });

  it('③ 差集⇄名册：每颗标 ui 而⛔ 有入口的都要被点名（两处只改一处必红）', () => {
    const missing = without.filter((id) => !(id in roster['无入口']));
    expect(missing, `标 ui 却⛔ 有入口、也没在名册里说理由：${missing.join(' ')}`).toEqual([]);
    const extra = Object.keys(roster['无入口']).filter((id) => !without.includes(id));
    expect(extra, `名册里那些颗现在有入口了或不再标 ui（死条目要摘）：${extra.join(' ')}`).toEqual([]);
  });

  it('④ 理由要一句话，且点名它属于哪条线（⛔ 空串／⛔ "待定"）', () => {
    for (const [id, why] of Object.entries(roster['无入口'] as Record<string, string>)) {
      expect((why ?? '').trim().length, `${id} 的理由⛔ 是一句话`).toBeGreaterThan(6);
      expect(why, `${id} 的理由要说出这条线归谁（rpc／mcp／cli／扩展壳命令），⛔ 只写"没人用"`).toMatch(/mcp|rpc|cli|命令|扩展壳|桌面/);
    }
  });
});
