import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  foldApiOverlay, overlayUnreadable, surfaceOpen, channelOpen, OVERLAY_ENTRY_KEYS, OVERLAY_TOP_KEYS, INTRINSIC_KEYS, SURFACE_NAMES,
  type VVApiContract,
} from '../../shared/apiOverlay';
import { foldApiGrants, grantsUnreadable, grantsSummary } from '../../shared/apiGrants';   // R434／#204：同一颗三态纪律的第二张脸
import { isFileAbsent, readFailFact } from '../../shared/fsReadState';                     // R434／#204："什么算查无此档"那颗主人
import { OVERLAY_ENTRY_KEYS as SHELL_ENTRY_KEYS } from '../../extension/src/apiSurface';
import { rustProdDomain } from '../../shared/rustProd';   // R434／#206：生产域那颗主人（交错测试模块⛔ 再吃掉正文）

const REPO = join(__dirname, '..', '..');
const DEFAULTS = JSON.parse(readFileSync(join(REPO, 'extension/api/vv-api.defaults.json'), 'utf8')) as VVApiContract;
const FIXTURES = JSON.parse(readFileSync(join(REPO, 'shared/apiOverlayFixtures.json'), 'utf8')) as {
  cases: Array<Record<string, any>>;
};

/** 排序后的端点串（两壳比的是同一形状，⛔ 依赖 JSON 里的原始顺序）。 */
const surf = (c: VVApiContract, id: string) => [...(c.tools[id]?.surfaces ?? [])].sort().join(',');
/** 整份拒绝的正件：整张工具表要与默认账**逐字节相等**（⛔ 是"生效字段相等"——那半句由 narrowed 管）。 */
function toolsIdentical(c: VVApiContract): boolean {
  const canon = (t: Record<string, any>) => Object.keys(t).sort()
    .map((k) => k + ':' + JSON.stringify(Object.entries(t[k]).sort(([a], [b]) => a.localeCompare(b)))).join('|');
  return canon(c.tools) === canon(DEFAULTS.tools);
}

describe('R200／#116：`.vv/api.json` 折叠主人（shared/apiOverlay）——两壳成对判的 TS 那一半', () => {
  it(`① 夹具逐案：一颗⛔ 少（现读 ${FIXTURES.cases.length} 案，下限 15）`, () => {
    expect(FIXTURES.cases.length, '夹具瘦到 15 案以下＝这半刀退化成三言两语').toBeGreaterThanOrEqual(15);
    for (const cs of FIXTURES.cases) {
      const f = foldApiOverlay(DEFAULTS, cs.overlayText ?? null);
      const e = cs.expect;
      const who = cs.name as string;
      if ('present' in e) expect(f.present, `${who}·present`).toBe(e.present);
      if ('narrowed' in e) expect(f.narrowed, `${who}·narrowed`).toBe(e.narrowed);
      if ('rejectCount' in e) expect(f.rejects.length, `${who}·rejectCount=${JSON.stringify(f.rejects)}`).toBe(e.rejectCount);
      for (const s of (e.rejectHas ?? [])) {
        expect(f.rejects.join('\n'), `${who}·报错要点名「${s}」`).toContain(s);
      }
      for (const [id, want] of Object.entries(e.surfacesOf ?? {})) expect(surf(f.contract, id), `${who}·${id} 的端点集`).toBe(want);
      for (const [id, want] of Object.entries(e.approvalOf ?? {})) {
        expect(f.contract.tools[id]?.requiresApproval === true, `${who}·${id} 要不要点头（只许加严）`).toBe(want);
      }
      for (const [id, want] of Object.entries(e.timeoutOf ?? {})) expect(f.contract.tools[id]?.timeoutMs, `${who}·${id}·timeoutMs`).toBe(want);
      for (const [id, want] of Object.entries(e.maxConcurrentOf ?? {})) expect(f.contract.tools[id]?.maxConcurrent, `${who}·${id}·maxConcurrent`).toBe(want);
      for (const [name, want] of Object.entries(e.globalOf ?? {})) {
        expect(f.contract.surfacesGlobal?.[name] !== false, `${who}·总开关 ${name}`).toBe(want);
      }
      if ('apiVersion' in e) expect(f.contract.apiVersion, `${who}·apiVersion 只记账`).toBe(e.apiVersion);
      if (e.defaultsIntact === true) expect(toolsIdentical(f.contract), `${who}·整份拒绝＝工具表一颗⛔ 动`).toBe(true);
      if ('closedSurfaces' in e) expect([...f.closedSurfaces].sort(), `${who}·这份档关掉了哪几台端点`).toEqual([...e.closedSurfaces].sort());
    }
  });

  it('② 夹具自己的形状：narrowed=true 与"固有属性越权"两族都⛔ 许空（空表＝尺瞎）', () => {
    const narrow = FIXTURES.cases.filter((c) => c.expect?.narrowed === true);
    // ⚑ 按 `kind` 数，⛔ 按报错子串数——"忽略（不会整份拒绝）"那句野字段告警里也含"整份拒绝"四字，
    //   拿它当谓词会把三族野字段格一起算成越权⇒那颗数会说谎（名册 422/486 那一族：判红谓词要按"那一行指的是谁"写）。
    const refused = FIXTURES.cases.filter((c) => c.kind === 'intrinsicRefusal');
    expect(narrow.length, '没有一格正件说"收窄真的起效了"＝narrowed 这半⛔ 被测过').toBeGreaterThanOrEqual(3);
    expect(refused.length, '"固有属性越权⇒整份拒绝"那族至少三格（perm/returns/混合）').toBeGreaterThanOrEqual(3);
    for (const c of refused) {
      expect(c.expect.defaultsIntact, `${c.name}·越权那族必同时钉"默认账一颗⛔ 动"`).toBe(true);
    }
    const presentNotNarrowed = FIXTURES.cases.filter((c) => c.expect?.present === true && c.expect?.narrowed === false);
    expect(presentNotNarrowed.length, '#122 那一族（在场但⛔ 收窄）至少三格').toBeGreaterThanOrEqual(3);
  });

  it('③ 壳侧⛔ 留第二份名单：apiSurface 转出的就是主人那颗数组', () => {
    expect(SHELL_ENTRY_KEYS).toBe(OVERLAY_ENTRY_KEYS);
    expect([...OVERLAY_ENTRY_KEYS].sort()).toEqual(['maxConcurrent', 'requiresApproval', 'surfaces', 'timeoutMs']);
    expect([...OVERLAY_TOP_KEYS].sort()).toEqual(
      ['$schema', 'apiVersion', 'kind', 'schemaVersion', 'surfacesGlobal', 'tools']);
    expect([...INTRINSIC_KEYS].sort()).toEqual(['perm', 'ref', 'returns', 'sideEffects']);
    // 四颗可写字段⛔ 许同时出现在"固有属性"名单里（出现了就是自己跟自己打架：写它既合法又整份拒绝）
    for (const k of OVERLAY_ENTRY_KEYS) expect(INTRINSIC_KEYS, `${k} 同属两张表`).not.toContain(k);
  });

  it('④ 闸②的三种问法：总开关 ∧ 工具端点 ∧ 查无此颗（⛔ 让野 id 走成"放行"）', () => {
    expect(surfaceOpen(DEFAULTS, 'host.getConfig', 'rpc'), 'getConfig 在册开 rpc').toBe(true);
    // 2026-11-04 迁案：本格原钉「getConfig 没开 mcp」——N5（c81fc0c）把 mcp 面开给 agent＝前提死了；
    // 「端点没开＝该拒」改钉 fs.writeTextFile（默认 ui+mcp，⛔ 开 rpc）。
    expect(surfaceOpen(DEFAULTS, 'fs.writeTextFile', 'mcp'), 'writeTextFile 开了 mcp＝该通').toBe(true);
    expect(surfaceOpen(DEFAULTS, 'fs.writeTextFile', 'rpc'), '它没开 rpc＝该拒').toBe(false);
    expect(surfaceOpen(DEFAULTS, 'sys.listTools', 'cli'), 'cli 被 surfacesGlobal 总闸关着').toBe(false);
    expect(surfaceOpen(DEFAULTS, 'no.such.tool', 'rpc'), '查无此颗⛔ 等于放行').toBe(false);
    const closed = foldApiOverlay(DEFAULTS, '{"surfacesGlobal":{"rpc":false}}').contract;
    expect(surfaceOpen(closed, 'host.getConfig', 'rpc'), '整台关掉后连在册颗也⛔ 通').toBe(false);
    const cut = foldApiOverlay(DEFAULTS, '{"tools":{"host.copyToSandbox":{"surfaces":["rpc"]}}}').contract;
    expect(surfaceOpen(cut, 'host.copyToSandbox', 'mcp'), '工程把 mcp 裁掉后桌面/桥那颗必拒').toBe(false);
    expect(surfaceOpen(cut, 'host.copyToSandbox', 'rpc'), '留下的那颗照常通').toBe(true);
    expect(SURFACE_NAMES.length, '端点词表颗数（新增一端点要同批改桌面那张表＋两份 schema＋默认账）').toBe(5);
  });

  // ⑦ R200／#140：闸②的**前半**——文档通道那条线（`doc`）。这颗尺要同时咬两件事：
  //    a) 词表里有 `doc`（少了它，工程写 `surfacesGlobal:{doc:false}` 折不出"关掉了这一台"，两壳各自漂）；
  //    b) 那条线的准入**只能**问 `channelOpen`——`surfaceOpen` 因"名册里⛔ 这颗 id"而恒假，
  //       拿它加闸＝把"永远拒"写成"加了闸"（#135 那一族：判据⛔ 动真值，只是形状像）。
  it('⑦ channelOpen＝闸②前半：文档通道那颗线关得掉、且⛔ 能用工具那颗问法问', () => {
    expect(SURFACE_NAMES, '词表⛔ 带 doc＝那条线⛔ 关得掉（#140 的缺陷本体回到屏幕上）').toContain('doc');
    expect(channelOpen(DEFAULTS, 'doc'), '默认账⛔ 带这颗＝首启即关（新词表⛔ 得改变任何一份现有工程的运行档）').toBe(true);
    expect(channelOpen(DEFAULTS, 'cli'), 'cli 那颗总开关默认关着（照旧）').toBe(false);
    expect(channelOpen(DEFAULTS, 'ghost'), '查无那颗线⛔ 算关——只有显式 false 才关').toBe(true);
    const closed = foldApiOverlay(DEFAULTS, '{"surfacesGlobal":{"doc":false}}');
    expect(channelOpen(closed.contract, 'doc'), '工程关掉这条线后闸②前半必答关').toBe(false);
    expect([...closed.closedSurfaces], '要说得出关掉了哪一台（角标与自检都念这颗）').toEqual(['doc']);
    expect(closed.narrowed, '关掉一条线＝生效字段变了，⛔ 读成"没收窄"（#122 那颗口径）').toBe(true);
    expect(surfaceOpen(DEFAULTS, 'doc.edit', 'doc'), '名册里⛔ 住着 doc.edit 这颗 id——即使这条线开着，工具那颗问法也恒假').toBe(false);
    expect(surfaceOpen(closed.contract, 'host.getConfig', 'rpc'), '关 doc⛔ 得顺手关掉别的线（正件：另一颗照旧通）').toBe(true);
  });

  it('⑤ 生效账⛔ 就地改默认账（改一颗工具的端点集不能让随包那份账跟着变形）', () => {
    const before = surf(DEFAULTS, 'host.copyToSandbox');
    const folded = foldApiOverlay(DEFAULTS, '{"tools":{"host.copyToSandbox":{"surfaces":["rpc"]}}}').contract;
    expect(surf(folded, 'host.copyToSandbox'), '折好的那份确实裁了').toBe('rpc');
    expect(surf(DEFAULTS, 'host.copyToSandbox'), '默认账本体被写脏了').toBe(before);
  });

  it('⑥ 告警顺序＝扩展壳那一侧的形状（⛔ 进成对判：Rust 的 Map 按键名字典序走，见夹具 _orderNote）', () => {
    const f = foldApiOverlay(DEFAULTS, '{"headless":true,"tools":{"no.such":{"surfaces":["rpc"]},"host.copyToSandbox":{"timeouts":60}}}');
    expect(f.rejects.length, '三颗野东西＝三条点名').toBe(3);
    expect(f.rejects[0], '第 0 条＝顶层字段').toContain('headless');
    expect(f.rejects[1], '第 1 条＝未知工具（文本序里它在条目前面）').toContain('未知工具 no.such');
    expect(f.rejects[2], '第 2 条＝条目野字段').toContain('timeouts');
  });
});

describe('⑧ 读取时机＝两壳同一口径（R242／#174 接线锚）', () => {
  const read = (p: string) => readFileSync(join(REPO, p), 'utf8');
  /** 生产域那颗 Rust 档＝`shared/rustProd.ts`（逐颗抹掉 `#[cfg(test)]` 门控条目，⛔ 让测试模块里的调用点混进颗数） */
  const rustProd = (p: string) => rustProdDomain(read(p));

  it('扩展壳：三颗决策漏斗头上都刷了生效账，且刷在**问闸之前**（现读颗数＝1＋3）', () => {
    const countRefresh = (s: string) => s.split('await refreshApiContract(').length - 1;
    const reg = read('extension/src/toolRegistry.ts');
    expect(countRefresh(reg), '`executeTool` 头上要恰一颗现读（ui/rpc/mcp 三条线与预演都靠它）').toBe(1);
    expect(reg.indexOf('await refreshApiContract('), '⛔ 刷在闸链之后＝这一发闸①②读的还是开机那份').toBeLessThan(reg.indexOf('canSurface('));
    expect(reg.indexOf('await refreshApiContract('), '刷的点要在读生效契约之前').toBeLessThan(reg.indexOf('const contract = loadApiContract();'));
    const editors = read('extension/src/customEditors.ts');
    expect(countRefresh(editors), '文档通道三颗写面（edit・completeBindings・doc:save）各刷一发，颗数漂了＝漏了一头').toBe(3);
    // 逐颗配对：每一发 `channelOpen('doc')` 之前都要有一颗**属于它自己**的刷新（只数两边总颗数＝一头刷两发、另一发⛔ 刷也照绿）
    const gates: number[] = [];
    for (let at = 0; ;) { const g = editors.indexOf("channelOpen('doc')", at); if (g < 0) break; gates.push(g); at = g + 1; }
    expect(gates.length, '这颗尺要站在三颗写面上（一颗⛔ 等于没跑，名册 411）').toBe(3);
    gates.forEach((g, i) => {
      const from = i === 0 ? 0 : gates[i - 1];
      const refresh = editors.lastIndexOf('await refreshApiContract(', g);
      expect(refresh > from, `第 ${i + 1} 发画布写面之前⛔ 刷新生效账（那颗闸读的是上一发的账）`).toBe(true);
    });
  });

  it('闸②读工程档用的那颗根＝工具写盘用的那颗根（R434：⛔ 第二份"工程根在哪"的抄本）', () => {
    // 旧形：`apiSurface` 自己写了一份 `workspaceFolders?.[0] ?? context.extensionUri`，而工具那侧的
    // `projectRoot` 没开文件夹时回落的是 `globalStorageUri/project_files` ⇒ **没开文件夹的窗口里**，
    // 闸② 读的那份 `.vv/api.json` 与所有写面落盘的那颗目录不是同一颗：用户收窄读不到（＝默认账），
    // 而工具还在往另一颗目录写。R434 把它接回 `projectRootDomain` 那颗主人（叶子档，⛔ 成环）。
    const src = read('extension/src/apiSurface.ts');
    expect(src, "生效档那颗根没吃主人＝两壳两本账之外，同一壳里还长出第二颗根").toContain("import { projectRoot } from './projectRootDomain'");
    expect(src, '那颗档的 Uri 要由主人拼出来').toContain("vscode.Uri.joinPath(projectRoot(context), '.vv', 'api.json')");
    expect(src, '旧形回潮＝这颗档里又出现一份自己的"工程根"抄本（`extensionUri` 回落＝与写面不同颗目录）').not.toMatch(/projectRootOf|extensionUri/);
  });

  it('扩展壳⛔ 许再把那颗"只在 activate 折一次"的旧出口请回来（`loadProjectApiOverride` 已摘）', () => {    for (const p of ['extension/src/apiSurface.ts', 'extension/src/extension.ts', 'extension/src/toolRegistry.ts', 'extension/src/customEditors.ts']) {
      expect(read(p), `${p} 里又出现那颗旧名＝判定可能退回开机那份账`).not.toContain('loadProjectApiOverride');
    }
  });

  it('桌面：每一发决策头上都重折生效账（生产域现读颗数下限，⛔ 与扩展壳那颗数比）', () => {
    // 两壳的**调用点数**本来就⛔ 同形（桌面把 `effective(root)` 摊在每一发决策上，扩展壳刷在两颗漏斗头上），
    // 所以这里只问"桌面⛔ 退化成折一次"，⛔ 问"两边颗数相等"（名册 725 那一族：两把尺各按各口径数同一族）。
    const sites = ['src-tauri/src/protocol.rs', 'src-tauri/src/mcpserver.rs']
      .map((p) => rustProd(p).split('gates::effective(').length - 1);
    const total = sites.reduce((a, b) => a + b, 0);
    expect(total, `桌面生产域只剩 ${total} 发重折＝有人把生效账收成了缓存（两壳读取时机又分岔）`).toBeGreaterThanOrEqual(5);
    expect(rustProd('src-tauri/src/protocol.rs'), '文档通道那颗写面（`doc_line_closed`）必须自己重折——那条线⛔ 走 RPC 闸链').toContain('doc_line_closed');
  });

  it('R434／#204 三态：那份档**在场而读不动**⛔ 折成"没那份档"（两壳各只分一次档，且都吃同一颗分类主人）', () => {
    // 这一族的形状＝"读失败"与"查无此档"合成一种下落：后果完全不同（后者＝用户没写收窄，默认账本来就该走；
    // 前者＝用户写了收窄而它静默失效，屏幕上还说"没那份档"＝一句谎）。三向都钉：主人的形状・分类那颗主人・
    // 两颗读者的**调用点**（名册"新针钉调用点"——只测主人不测调用点＝读者退化成裸 catch 照绿）。
    const fact = 'D:/p/.vv/api.json：EISDIR: illegal operation on a directory, read';
    const un = overlayUnreadable(DEFAULTS, fact);
    expect(un.present, '第三态⛔ 是缺席——它确实在盘上').toBe(true);
    expect(un.narrowed, '读不动＝那份收窄这轮没生效，⛔ 跟着 present 说"已收窄"').toBe(false);
    expect(un.rejects, '读不动⛔ 混进"没认的字段"那一数（那颗数是逐颗点名的野字段）').toEqual([]);
    expect(un.readError, '事实串要原样交出去（句子归界面层与自检）').toBe(fact);
    expect(un.contract, '生效账＝默认账**原样**（与整份拒绝同一颗纪律）').toBe(DEFAULTS);
    const gu = grantsUnreadable(['host.getConfig'], 'D:/p/.vv/api.grants.json：EPERM');
    expect(gu.present && !gu.active, '档案闸③同一档下落：档案在、这道自设的闸当作未设置').toBe(true);
    expect(String(gu.readError), '要指得出是哪颗档').toContain('api.grants.json');
    expect(grantsSummary(gu).readError, '桌面上屏与自检吃的是同一颗键').toBeTypeOf('string');
    expect(grantsSummary(foldApiGrants(['host.getConfig'], null)).readError, '查无＝那颗键在场而交 null（⛔ 整颗键消失）').toBeNull();

    expect(isFileAbsent(Object.assign(new Error('ENOENT x'), { code: 'FileNotFound' })), '真宿主那句是 FileSystemError').toBe(true);
    expect(isFileAbsent(Object.assign(new Error('ENOENT x'), { code: 'EntryNotFound' })), '旧码名同一颗问题').toBe(true);
    for (const bad of [new Error('裸 Error'), { code: 'NoPermissions' }, { code: 'Unavailable' }, {}, null, undefined]) {
      expect(isFileAbsent(bad), `${JSON.stringify(bad) ?? String(bad)} 被当成了"没那份档"＝读失败照旧被折平`).toBe(false);
    }
    expect(readFailFact(new Error('EACCES'), 'D:/p/.vv/api.json'), '事实串＝哪颗档：哪一发错（与桌面 `format!("{}：{e}")` 同形）')
      .toBe('D:/p/.vv/api.json：EACCES');

    for (const p of ['extension/src/apiSurface.ts', 'extension/src/apiGrants.ts']) {
      const src = read(p);
      expect(src, `${p} 没吃那颗分类主人＝"什么算缺席"起了第二真源`).toContain("from '../../shared/fsReadState'");
      expect(src.match(/isFileAbsent\(/g)?.length ?? 0, `${p} 分档那一发的调用点颗数漂了`).toBe(1);
      expect(src, `${p} 又写回裸 catch＝读失败照旧冒充"没那份档"`).not.toMatch(/catch \{[\s\S]{0,40}(return \[\];|raw = null;)/);
    }
    expect(rustProd('src-tauri/src/gates.rs').match(/ErrorKind::NotFound/g)?.length ?? 0,
      '桌面那两颗读者只许各分一次档（第三处＝同一颗问题在桌面也起了第二真源）').toBe(2);

    const nested = JSON.parse(read('shared/rpcReplyFaces.json')).cases.find((c: any) => c.method === 'status').deskNested;
    expect([...nested.override].sort(), `名册 override 键集与两壳回包要同套：${JSON.stringify(nested.override)}`)
      .toEqual(['closedSurfaces', 'narrowed', 'present', 'readError', 'rejects']);
    expect([...nested.grants].sort(), `名册 grants 键集同问：${JSON.stringify(nested.grants)}`)
      .toEqual(['active', 'boundSubjects', 'notes', 'present', 'readError']);
  });
});
