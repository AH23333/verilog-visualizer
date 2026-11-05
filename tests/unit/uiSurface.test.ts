/**
 * R296／#195 立・R311 更正口径：契约 `surfaces` 里那颗 `ui` ⇄「真有人按得到」的对账尺。
 *
 * ⚠ R311 改口（原来的前提⛔ 成立）：这一档注释原本写「`ui` 在 `toolRegistry.ts` 的定义里是**身份**、⛔ 是端点」。
 * 现读同一颗文件：`ToolSurface = 'ui' | 'rpc' | 'mcp' | 'cli'`（`toolRegistry.ts:31`）把 `ui` 列为**端点名**之一，
 * `CALLER_UI = {surface:'ui',subject:'ui',interactive:true}`（`:43`）有真生产者（扩展壳自己的绑定面板与树命令 handler），
 * 而闸②就是按它放行（`toolRegistry.ts:158` 的 `canSurface(id, caller.surface)`）。那句注释讲的只是**RPC 那条线**
 * （端点＝`rpc`、身份＝`ui`，`dispatch.ts:235`）。⇒ 原本两层声称层漏了这条真路数，把 5 颗「面板直接调那颗 id」
 * 写成了「⛔ 入口」；更要紧的是：**照那份读数去摘 `ui` 标记，扩展壳那几条 UI 路径当场吃 SURFACE_DENIED**＝
 * 把正在工作的产品路径打死——这一维原本⛔ 任何尺盯着，本批起由下面那颗下限针盯着。
 *
 * 三颗声称层（`shared/uiSurface.json._backer`）：① 契约 `ref` 是 `extension/package.json` 注册过的命令 id（扩展壳的按钮）；
 * ② 尾名在桌面 `fn dispatch` 的 `match method` 块里有一条臂（＝桌面 webview 那扇门收得到这个名字）；
 * ③【R311】那颗 id 在**产品文件**里被 `executeTool(ctx, CALLER_UI, '<id>')` 真调（调用点由尺自己抽，⛔ 按名字在场发入口）。
 * ⚠ 这里刻意**⛔ 用**「在 src/ 全文搜尾名」当证据：尾名有 `list`／`get`／`set`／`move`／`rename` 这类通用词，
 * 一搜就撞进无关正文＝把⛔ 存在的入口报成有（名册 1083／1088）。真机套件那档调用点也⛔ 算人类入口——那是我的腿。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import { join, relative } from 'path';

const REPO = join(__dirname, '../..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8');
const roster = JSON.parse(read('shared/uiSurface.json'));
const contract = JSON.parse(read('extension/api/vv-api.defaults.json'));
const pkg = JSON.parse(read('extension/package.json'));

/** 递归数出 `extension/src` 下所有 `.ts`（名册⛔ 允许漏档：新档拿 `ui` 端点打枪也要被归属格点名）。 */
const tsFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? tsFiles(join(dir, n)) : n.endsWith('.ts') ? [join(dir, n)] : []));

/** R311 第三层：`CALLER_UI` 的调用点（id → 落在哪几颗档）。只认这颗可执行形状＝⛔ 把注释与字符串里的名字当入口。 */
function uiCallSites(): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const abs of tsFiles(join(REPO, 'extension', 'src'))) {
    const rel = relative(REPO, abs).replace(/\\/g, '/');
    const src = readFileSync(abs, 'utf8');
    for (const m of src.matchAll(/executeTool\(\s*[A-Za-z_]+\s*,\s*CALLER_UI\s*,\s*'([^']+)'/g)) {
      if (!out.has(m[1])) out.set(m[1], new Set());
      out.get(m[1])!.add(rel);
    }
  }
  return out;
}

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

const calls = uiCallSites();
const productFiles = new Set<string>(roster['ui端点产品文件']);
const harnessFiles = new Set<string>(roster['ui端点真机套件文件']);
const calledIn = (id: string, files: Set<string>) => [...(calls.get(id) ?? [])].some((f) => files.has(f));
const byUiEndpoint = new Set(calls.keys());
const byProductUi = (id: string) => calledIn(id, productFiles);
const backedByCommand = (id: string) => commandIds.has(String(contract.tools[id]?.ref ?? ''));
const backedByDesktopArm = (id: string) => arms.has(tail(id));

/** 三颗声称层任一命中＝这颗真有人按得到（⛔ 只按名字猜）。层③＝R311 新加的那条真路数。 */
const hasEntry = (id: string, v: any) => commandIds.has(String(v.ref ?? '')) || arms.has(tail(id)) || byProductUi(id);
const without = uiTools.filter(([id, v]) => !hasEntry(id, v)).map(([id]) => id).sort();
/** 只靠层③（既⛔ 注册命令、也⛔ 桌面臂）撑着的那批＝`扩展壳UI入口` 那张表该点名的颗。 */
const onlyByProductUi = uiTools.map(([id]) => id).filter((id) => byProductUi(id) && !backedByCommand(id) && !backedByDesktopArm(id)).sort();

describe('R296／#195·`ui` 标记要有真入口撑着（三颗声称层＋名册等式＋下限针＋死条目）', () => {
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

  it('⑤ R311·调用点归属：每一颗带 CALLER_UI 的档都要被名册归到一档（正件非零）', () => {
    expect(byUiEndpoint.size, '全仓读不到任何 CALLER_UI 调用点＝那颗抽取聋了，本尺下层判据全部作废').toBeGreaterThanOrEqual(10);
    const seen = new Set([...calls.values()].flatMap((s) => [...s]));
    const undeclared = [...seen].filter((f) => !productFiles.has(f) && !harnessFiles.has(f)).sort();
    expect(undeclared, `这些档拿 ui 端点打枪却没在名册里归属（新生产者躲在⛔ 归属那一侧＝下一批改标记时没人拦）：${undeclared.join(' ')}`).toEqual([]);
    for (const f of [...productFiles, ...harnessFiles]) {
      expect([...seen], `名册说 ${f} 有 CALLER_UI 调用点，抽取却没在那颗档里读到（死声明要摘）`).toContain(f);
    }
  });

  it('⑥ R311·下限针：被 ui 端点调着的颗，契约 surfaces 必带 ui（摘了＝那条 UI 路径当场吃 SURFACE_DENIED）', () => {
    const off = [...byUiEndpoint].filter((id) => !((contract.tools[id]?.surfaces ?? []) as string[]).includes('ui')).sort();
    expect(off, `这些 id 被扩展壳的 UI 代码经 ui 端点调用，契约 surfaces 里却⛔ ui＝闸② canSurface 今天就拒（工具链自己把面板／树命令打死）：${off.join(' ')}`).toEqual([]);
    expect(contract.surfacesGlobal?.ui, '默认契约把 ui 端点总闸关了＝扩展壳那批面板／树命令一枪都打不出去（要关得先逐颗改走 rpc 线）').not.toBe(false);
  });

  it('⑦ R311·第三层的账：只靠扩展壳 UI 调用点撑着的颗＝`扩展壳UI入口`（两向＋与无入口互斥＋证据句要真）', () => {
    const listed = Object.keys(roster['扩展壳UI入口'] as Record<string, string>).sort();
    expect(listed, `名册点名的层③颗⇄抽取到的层③颗不等（多了＝死条目，少了＝那颗入口没人记账）\n名册 ${listed.join(' ')}\n抽取 ${onlyByProductUi.join(' ')}`).toEqual(onlyByProductUi);
    const both = listed.filter((id) => id in roster['无入口']);
    expect(both, `同一批颗同时被写成「有入口」与「⛔ 入口」＝两张表互相说谎：${both.join(' ')}`).toEqual([]);
    for (const [id, why] of Object.entries(roster['扩展壳UI入口'] as Record<string, string>)) {
      const file = /([A-Za-z0-9_-]+\.ts)/.exec(why)?.[1];
      expect(file, `${id} 的入口句要点名哪颗档里有那颗调用点`).toBeTruthy();
      const hit = [...(calls.get(id) ?? [])].some((f) => f.endsWith(String(file)));
      expect(hit, `${id} 的入口句写着 ${file}，抽取却没在那颗档里读到 CALLER_UI 调用点（编的证据句）`).toBe(true);
    }
  });

  it('⑧ R311·桌面⛔ 任何调用方拿 ui 端点问过闸②（与 R261／#180 问 cli 同一判据），且扫描不自聋', () => {
    // ⚠ 这里⛔ 再"切在首颗 `#[cfg(test)]` 之前当生产域"（名册 913 那条款项对本档不适用，2026-11-05 现读）：
    // 那四颗 Rust 档里 mcpserver.rs 的首颗 cfg(test) 落在**全文开头一小截**之后（该档的测试模块与生产码交错），
    // 切完只剩开头一截 ⇒ 真调用 `surface_open(&contract, &tool, "mcp")`（现读 2962 行）落在切片外＝这把尺自己变聋。
    // 整档扫的代价＝台架里若写一句 `surface_open(…"ui")` 也会点红；那句话本来也该被看一眼（名册说的是"⛔ 生产者"）。
    const rust = ['protocol.rs', 'mcpserver.rs', 'agent.rs', 'main.rs']
      .map((f) => {
        try { return read(`src-tauri/src/${f}`); } catch { return ''; }
      })
      .join('\n');
    expect(/surface_open\([^)]*"ui"/.test(rust), '桌面开始有人拿 ui 端点问闸②＝名册那句「⛔ 生产者」过期（同批改 `_桌面ui端点` 与本尺）').toBe(false);
    expect(/surface_open\([^)]*"rpc"/.test(rust), '扫描读不到 surface_open(…"rpc")＝那颗正则或那份档的形状变了；本格⛔ 是证据（正件缺）').toBe(true);
    expect(/surface_open\([^)]*"mcp"/.test(rust), '扫描读不到 surface_open(…"mcp")＝同上（两颗真调用一颗在 protocol、一颗在 mcpserver）').toBe(true);
  });
});
