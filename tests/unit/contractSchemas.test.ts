// R175／R181：三颗 schema 与"真账＋运行期"必须说同一句话。
// 这颗文件存在的理由是一个很具体的事故：`extension/package.json` 的 jsonValidation 把
// `**/.vv/api.json` 与 `**/.vv/api.grants.json` 交给 schema 验——**编辑器里那句红线就是产品对用户说的话**。
// 而现读这两颗 schema 的工具 id 词表还停在过期五域（带着⛔ 存在的单数 `circuit`），
// 于是给 agent 档案写 `fs.rename`／`sys.ping` 逐颗吃红波浪线；那颗 grants 文件的语义是「文件缺席＝不自设这道闸」
// ⇒ 最省事的出路是删掉整份 grants＝闸③ 从此不存在（fail-open）。一行过期 pattern 替用户做了安全决定。
// ⚠ 射程（⛔ 读成"装了 ajv 真验过"）：本机⛔ ajv（现读 node_modules 里没有），这里做的是**按解析出来的词表对账**——
//   三颗 schema 的 id 域、字段名、固有属性清单，与契约真身／运行期常量逐颗相等。
//   它⛔ 证明"任何档都验得住"，它证明的是"这几份说明书⛔ 互相说反话"（那类漂移正是本批的事故形状）。
// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { readLf, toLf } from './_readLf';   // R443／#210：读源档那颗共用读者（读时统一行尾）——正件钉它的 CRLF 归一

const ROOT = path.resolve(__dirname, '..', '..');
const read = (p: string) => readLf(path.join(ROOT, p));   // R443／#210：读时统一行尾（CRLF 档也照抽；正则只假设 LF）
const api = JSON.parse(read('extension/api/vv-api.defaults.json'));
const defaultsSchema = JSON.parse(read('extension/schemas/vv-api.schema.json'));
const overlaySchema = JSON.parse(read('extension/schemas/vv-api-overlay.schema.json'));
const grantsSchema = JSON.parse(read('extension/schemas/vv-grants.schema.json'));

/** 从 `^(a|b|c)\.[a-z]…` 这类 pattern 里取出那组名字（⛔ 手写第二份名单）。 */
function alts(pattern: string): string[] {
  const m = /\^\(([^)]*)\)/.exec(pattern);
  return m ? m[1].split('|').sort() : [];
}

const realPrefixes = [...new Set(Object.keys(api.tools).map((id) => id.split('.')[0]))].sort();
const realFields = [...new Set(Object.values(api.tools).flatMap((t) => Object.keys(t as object)))].sort();

describe('① 工具 id 词表：三颗 schema == 契约真前缀（四向相等，⛔ 让某一颗自己漂）', () => {
  it('defaults／overlay／grants 三颗的域表逐颗等于契约现读的那组', () => {
    const got = {
      defaults: alts(defaultsSchema.properties.tools.propertyNames.pattern),
      overlay: alts(overlaySchema.properties.tools.propertyNames.pattern),
      grants: alts(grantsSchema.properties.profiles.additionalProperties.items.pattern),
    };
    expect(got, `契约真前缀现读 ${realPrefixes.join('/')}；三颗 schema：${JSON.stringify(got)}`)
      .toEqual({ defaults: realPrefixes, overlay: realPrefixes, grants: realPrefixes });
    // 颗数门槛：⛔ 让"正则失配⇒三边都取到空数组⇒相等⇒绿"
    expect(realPrefixes.length).toBeGreaterThanOrEqual(8);
    expect(got.defaults.length).toBe(realPrefixes.length);
  });
  it('现读那一组里⛔ 有单数 `circuit`（旧稿的形状，命中即说明词表又被抄回过期那份）', () => {
    expect(realPrefixes).not.toContain('circuit');
    expect(realPrefixes).toContain('circuits');
  });
});

describe('② 字段词表：schema 的 properties 键集 == propertyNames == 契约实际用掉的字段', () => {
  it('defaults 那颗 schema 自己内部一致，且契约真字段⛔ 超出它声明的那组（缺 description／returns 就是上一版的红法）', () => {
    const entry = defaultsSchema.properties.tools.additionalProperties;
    const propsKeys = Object.keys(entry.properties).sort();
    const nameKeys = alts(entry.propertyNames.pattern);
    // ⚠ ⛔ 写成 `expect({propsKeys, nameKeys}).toEqual({ nameKeys, nameKeys })`：对象字面量里同名键⛔ 报错，
    //   后一颗静默吃掉前一颗 ⇒ 对照件少一个属性，永远红（我第一跑就是这么红的，而两份名单其实逐颗相同）。
    expect(nameKeys, 'schema 自己两份名单不一致＝上一版那颗 description 在词表里而⛔ 在 properties 里').toEqual(propsKeys);
    // 契约用掉的每颗都必须在 schema 里有定义（正向）；反向⛔ 要求相等——`timeoutMs`/`maxConcurrent`
    // 是**声明了而现在没人用**的合法旋钮（现读两颗），把它们当错误＝把说明书管得比账还窄（410 那一族）。
    expect(realFields.filter((f) => !propsKeys.includes(f)), `schema 没定义而契约在用：${realFields.filter((f) => !propsKeys.includes(f))}`).toEqual([]);
    const declaredUnused = propsKeys.filter((f) => !realFields.includes(f)).sort();
    expect(declaredUnused, `现读＝两颗旋钮⛔ 有实例；多一颗＝又添一份⛔ 有人念的说明`).toEqual(['maxConcurrent', 'timeoutMs']);
    expect(realFields).toContain('returns');            // R173②：这颗字段三处都要在场（账／schema／运行时类型）
    expect(realFields.length).toBeGreaterThanOrEqual(9);
  });
  it('overlay 那颗只许写"运行期真合并的四颗"，且⛔ 与它自己禁的那批有交集', () => {
    const oentry = overlaySchema.properties.tools.additionalProperties;
    const allowed = alts(oentry.propertyNames.pattern);
    const forbidden: string[] = oentry.not.anyOf.map((x: any) => x.required[0]).sort();
    // 运行期真合并的那四颗（R200／#116：合并块的正本搬进 `shared/apiOverlay.ts`，这里跟着搬——
    // ⛔ 放宽成"在两份里任找一份含名"：要找的就是**那颗被执行的合并**，顺带钉壳侧只做转发）
    const owner = read('shared/apiOverlay.ts');
    const merge = owner.slice(owner.indexOf('const tools: Record<string, VVApiToolDef>'), owner.indexOf('const surfacesGlobal ='));
    expect(merge.length, '合并块切片为空＝主人那颗形状变了，先读代码再动这把尺').toBeGreaterThan(80);
    const shell = read('extension/src/apiSurface.ts');
    expect(shell, '扩展壳⛔ 再自己折一份（转发丢了＝两壳又要各写一套）').toContain('foldApiOverlay');
    for (const k of ['surfaces', 'requiresApproval', 'timeoutMs', 'maxConcurrent']) {
      expect(merge, `运行期合并块里查无 ${k}——这颗尺的名单要先改`).toContain(k);
      expect(allowed).toContain(k);
    }
    expect(allowed).toEqual(['maxConcurrent', 'requiresApproval', 'surfaces', 'timeoutMs']);
    expect(forbidden.filter((k) => allowed.includes(k))).toEqual([]);
    // 编辑器红线 == 运行期那句"整份拒绝"：INTRINSIC 现读四颗（正本住 `shared/apiOverlay.ts`，R200 搬的）
    const im = /const INTRINSIC_KEYS = \[([^\]]*)\]/.exec(owner);
    const intrinsic = (im ? im[1].split(',').map((s) => s.trim().replace(/^['"]/, '').replace(/['"]$/, '')) : []).sort();
    expect(intrinsic, `shared/apiOverlay.ts 里没读到 INTRINSIC_KEYS 那行（形状变了要跟着改这颗尺）`).toEqual(forbidden);
    expect(intrinsic).toContain('returns');
  });
});

describe('③ 测试里种过的"合法收窄形状"必须被 overlay 那颗认成合法（这就是 R175 的原始症状）', () => {
  const LEGAL: Array<Record<string, unknown>> = [
    { surfaces: [] },                                   // extensionHost：把一颗 rpc 工具裁到零面
    { surfaces: ['rpc'] },
    { requiresApproval: true },
    { timeoutMs: 1000 },
    { maxConcurrent: 1 },
  ];
  const ILLEGAL: Array<Record<string, unknown>> = [
    { perm: 'file-write' },                             // 固有属性（运行期＝整份拒）
    { returns: 'docs:string[]' },                       // R173② 起同为固有属性
    { sideEffects: 'none' },
    { surface: ['rpc'] },                               // 拼错字段（少个 s）：运行期以前一声不响
    { surfaces: ['browser'] },                          // ⛔ 存在的端点名
  ];
  it('五格合法形状⛔ 被编辑器判非法（上一版就是这格：required 四颗必填把合法补丁说成残缺）', () => {
    expect(overlaySchema.properties.tools.additionalProperties.required ?? []).toEqual([]);
    const allowed = alts(overlaySchema.properties.tools.additionalProperties.propertyNames.pattern);
    for (const shape of LEGAL) {
      expect(Object.keys(shape).filter((k) => !allowed.includes(k)), `${JSON.stringify(shape)} 该合法`).toEqual([]);
    }
    expect(overlaySchema.properties.tools.additionalProperties.properties.surfaces.items.enum)
      .toEqual(['ui', 'rpc', 'mcp', 'cli']);                 // 合法形状里的端点名全部落在这四颗里
    // 顶层"至少动一张表"⛔ 把只关总开关的档说成残缺（现读 extensionHost 就种过 {surfacesGlobal:{rpc:false,mcp:true}}）
    const onlyGlobal = { surfacesGlobal: { rpc: false } };
    const anyOf: Array<{ required?: string[] }> = overlaySchema.anyOf;
    // ⚠ ⛔ 拿 `Object.keys(数组)` 当"取数组元素"（那交回的是下标 `['0']`，我第一跑就栽在这）
    expect(anyOf.map((b) => (b.required ?? []).join())).toContain('surfacesGlobal');
    expect(Object.keys(onlyGlobal).every((k) => Object.keys(overlaySchema.properties).includes(k))).toBe(true);
  });
  it('五格非法形状每格都该有一颗理由（⛔ 理由＝编辑器放过去而运行期要拒＝两张皮）；三格固有属性／一格野字段名／一格野端点名', () => {
    const forbidden: string[] = overlaySchema.properties.tools.additionalProperties.not.anyOf.map((x: any) => x.required[0]);
    const allowed = alts(overlaySchema.properties.tools.additionalProperties.propertyNames.pattern);
    const enumFaces: string[] = overlaySchema.properties.tools.additionalProperties.properties.surfaces.items.enum;
    const why = (s: Record<string, unknown>): string[] => {
      const k = Object.keys(s);
      const out: string[] = [];
      if (k.some((x) => forbidden.includes(x))) out.push('固有属性');
      if (k.some((x) => !allowed.includes(x))) out.push('野字段名');
      const faces = (s.surfaces ?? s.surface) as unknown;
      if (Array.isArray(faces) && faces.some((f) => !enumFaces.includes(String(f)))) out.push('野端点名');
      return out;
    };
    expect(LEGAL.map(why), '合法形状不该有任何理由').toEqual([[], [], [], [], []]);
    // 三颗固有属性**同时**是"不在许可名单里"那颗（两道门套在一起＝两份理由，⛔ 只报一种就漏说另一句）
    expect(ILLEGAL.map(why)).toEqual([
      ['固有属性', '野字段名'], ['固有属性', '野字段名'], ['固有属性', '野字段名'],
      ['野字段名'], ['野端点名'],
    ]);
    // ⛔ 存在的端点名⛔ 只在那颗 enum 里管得住：`surface`（少个 s）走的是 propertyNames 那一道
    expect(allowed).not.toContain('surface');
    expect(enumFaces).toEqual(['ui', 'rpc', 'mcp', 'cli']);
  });
  it('jsonValidation 的三颗 fileMatch 各指各的 schema（⛔ 再让 `.vv/api.json` 指回产品全账那颗）', () => {
    const manifest = JSON.parse(read('extension/package.json'));
    const map: Record<string, string> = Object.fromEntries(
      (manifest.contributes.jsonValidation ?? []).map((x: any) => [x.fileMatch, x.url]));
    expect(map['**/.vv/api.json']).toBe('./schemas/vv-api-overlay.schema.json');
    expect(map['**/.vv/api.grants.json']).toBe('./schemas/vv-grants.schema.json');
    expect(map['**/.verilogviz.json']).toBe('./schemas/vv-bind.schema.json');
  });
});

describe('④ 授权闸③说实话（R181）：白名单里野名字与错拼 subject⛔ 静默收下', () => {
  it('apiGrants 的告警经 grantsSnapshot→sys.selfCheck→findings 一路到调用方（现读三处读者）', () => {
    const grants = read('extension/src/apiGrants.ts');
    expect(grants).toContain('loadApiContract');
    expect(grants).toContain('foldApiGrants');
    expect(read('shared/apiGrants.ts')).toMatch(/契约无此登记/);
    const domain = read('extension/src/toolsDomain.ts');
    expect(domain).toContain('grants.notes');
    const owner = read('shared/apiOverlay.ts');
    expect(owner, '固有属性那张表⛔ 在主人身上（#116 之后合并只许有一份）').toContain('INTRINSIC_KEYS');
    expect(read('extension/src/apiSurface.ts'), '扩展壳⛔ 再折一份').toContain('foldApiOverlay');
    const rust = read('src-tauri/src/gates.rs');
    expect(rust, '桌面镜像丢了"整份拒绝"这一档＝同一份工程两壳安全档又分家').toContain('INTRINSIC_KEYS');
    expect(rust).toContain('SURFACE_NAMES');
  });
});

describe('⑤ 说明书⛔ 是第二份真相（R176②）：`docs/CONFIG_PROTOCOL.md` §9.1 的示例与真账逐颗对账', () => {
  // 这颗档案的 §9.1 旧稿教的是 `ioSchema`／`uiCommand`／`headless` 三颗⛔ 存在的字段，加上
  // `circuit.open`／`bindings.writeAll`／`project.copyToSandbox` 三颗⛔ 在册的 id——文档是很多人唯一读的那份，
  // **它教错比代码漏警更早伤人**（§4#31 那句）。本批已把 §9.1／§9.2／§9.4 按现读重写；但只改今天⛔ 够：
  // 词表一漂，下一版示例又会自己长回过期形状，所以这一档要配一把尺（改动自己看不见，得靠另一把尺）。
  // ⚠ 射程：尺的是 §9.1 那两片 ```jsonc 示例的**键名**与该节点名的**工具 id**＋§9.2 那句词表；
  //   ⛔ 管正文散文——正文允许逐字点名"旧稿那颗⛔ 存在"（那正是这一批要说的话，名册 485 那一格）。
  const doc = read('docs/CONFIG_PROTOCOL.md');
  const s91 = doc.indexOf('### 9.1');
  const region = s91 < 0 ? '' : doc.slice(s91, doc.indexOf('### 9.2'));
  const code = [...region.matchAll(/```jsonc\n([\s\S]*?)```/g)]   // R443／#210：行尾责任移交 readLf，R434 那次撒的 `\r?\n` 临时宽容退役——正则回到只假设 LF 的诚实形状
    .map((m) => m[1])
    .join('\n')
    .replace(/\/\/[^\n]*/g, '');   // 抹行注释：那里面是人话⛔ 是会进档的键
  const vocab = new Set<string>([
    ...Object.keys(defaultsSchema.properties),
    ...Object.keys(overlaySchema.properties),
    ...Object.keys(defaultsSchema.properties.tools.additionalProperties.properties),
    ...Object.keys(overlaySchema.properties.tools.additionalProperties.properties),
    ...Object.keys(defaultsSchema.properties.surfacesGlobal.properties),
  ]);
  const keys = [...new Set([...code.matchAll(/"([A-Za-z][A-Za-z0-9]*)"\s*:/g)].map((m) => m[1]))].sort();

  it('§9.1 示例抽得出键（切片或正则坏了必须先红，⛔ 让"一颗没抽到"过关）', () => {
    expect(s91, '文档里找不到 `### 9.1` 那颗标题＝本节改了名，这把尺要跟着改').toBeGreaterThanOrEqual(0);
    expect(keys.length, `§9.1 的 jsonc 代码块只抽到 ${keys.length} 颗键＝尺聋（现读应为 20 上下）`).toBeGreaterThanOrEqual(15);
  });
  it('⑤ 的源档被写成 CRLF 也照抽（#210：行尾责任在 readLf，抽取正则只假设 LF）', () => {
    // R434 那次事故的复盘：这颗档在盘上被写成 CRLF，`​```jsonc\n` 正则当场交回 0 颗键——
    // 当时只在那一格里撒了 `\r?\n` 临时止血。#210 根治：⛔ 在每颗正则里各改各的 `\r?\n`，
    // 行尾责任收进 readLf 一颗主人（读时统一 LF），下游正则只写 `\n`。这里把真档模拟成
    // CRLF 落临时档，readLf 读回必须已归一，且**同一颗 `\n` 正则**照抽出同一批键。
    const crlfDoc = toLf(doc).replace(/\n/g, '\r\n');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r443-crlf-'));
    fs.writeFileSync(path.join(dir, 'CONFIG_PROTOCOL.md'), crlfDoc, 'utf8');
    try {
      const lfDoc = readLf(path.join(dir, 'CONFIG_PROTOCOL.md'));
      expect(lfDoc.includes('\r'), 'readLf 读回还带 \\r ⇒ #210 那颗主人没把 CRLF 归一成 LF').toBe(false);
      const region2 = lfDoc.slice(lfDoc.indexOf('### 9.1'), lfDoc.indexOf('### 9.2'));
      const code2 = [...region2.matchAll(/```jsonc\n([\s\S]*?)```/g)]
        .map((m) => m[1])
        .join('\n')
        .replace(/\/\/[^\n]*/g, '');
      const keys2 = [...new Set([...code2.matchAll(/"([A-Za-z][A-Za-z0-9]*)"\s*:/g)].map((m) => m[1]))].sort();
      expect(keys2, 'CRLF 档经 readLf 读回后，同一颗 \\n 正则必须抽出同一批键').toEqual(keys);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
  it('示例里写出的每一颗字段名都在两份真账的词表里', () => {
    const ghost = keys.filter((k) => !vocab.has(k));
    expect(ghost, `§9.1 示例里这些键⛔ 是任何一份真账的字段：${ghost.join(', ')}`).toEqual([]);
  });
  it('示例点名的每一颗工具 id 都在契约真账里（旧稿那三颗野 id 就是被这一格抓住的；颗数⛔ 写进名字，那数字会先烂）', () => {
    // 射程＝**示例**而⛔ 整节散文（本档文件头那句"⛔ 管正文散文"到这里曾经没兑现：
    // 2026-10-24 我在 §9.1 写了一句"`.vv/api.json`／`.vv/api.grants.json`／`.vv/project.json` 都按严格 JSON 读"，
    // 那颗 `project.json` 被本格的 `\b(?:…|project|…)\.[a-z]+\b` 当成工具 id 抓红。散文有权点文件名＝这不是正文该被管，
    // 而是这把尺曾比它自己声明的射程更宽。改法＝收窄到 code（⛔ 反过来放宽"示例里可以有野 id"那一档）。
    // 收窄后仍能咬：台架 M92 把示例里那颗 ref 折成 `compile.ghostShow` 就必须红。
    // ⚠ 域名单挂契约现读（`realPrefixes`），⛔ 在这里抄第二份：旧稿写死那八颗前缀，2026-11-04 `graph.read`
    //   进账后示例真写出 `graph.ghost` 会被这把尺当成"不是工具 id"放过去＝射程自己缩了一格。
    //   改法是**只增不减**（宽到契约全部前缀），M92 那一枪照红。
    const idRe = new RegExp(`\\b(?:${realPrefixes.join('|')})\\.[a-z][A-Za-z]+\\b`, 'g');
    const ids = [...new Set(
      [...code.matchAll(idRe)].map((m) => m[0]),
    )].sort();
    expect(ids.length, '一颗 id 都没抽到＝尺聋').toBeGreaterThanOrEqual(3);
    const ghost = ids.filter((i) => !api.tools[i]);
    expect(ghost, `§9.1 点了⛔ 在册的 id：${ghost.join(', ')}`).toEqual([]);
  });
  it('三颗⛔ 存在的旧字段⛔ 再以"键"的形状回到示例', () => {
    for (const dead of ['ioSchema', 'uiCommand', 'headless']) {
      expect(code.includes(`"${dead}"`), `§9.1 示例又写回 "${dead}": ＝旧稿复活`).toBe(false);
    }
  });
  it('§9.2 那句"id 词表封闭"的名单 == 契约现读那组域（第五向：文档自己也要对）', () => {
    const m = /domain 词表封闭 `\{([^}]*)\}`/.exec(doc.slice(doc.indexOf('## 9.'), doc.indexOf('## 10.')));
    expect(m, '文档里那句"domain 词表封闭"没抓到＝那颗措辞漂了，本格要跟着改').not.toBeNull();
    const listed = (m?.[1] ?? '').split(',').map((x) => x.trim()).filter(Boolean).sort();
    // ⚠ 颗数挂主人，⛔ 在尺里钉第二份：旧稿这里写死 `toBe(8)`＝契约域数的抄件，2026-11-04 `graph.read` 进账后
    //   文档跟着契约改成九颗反而红（抄件先烂的那一族，本档文件头说的就是它）。改钉「与契约现读同数」：
    //   名单空／缺一颗／多一颗都照样红（下面那颗 toEqual 逐颗比名字，本格量数量）。
    expect(listed.length, '句子里的域名单颗数与契约现读不同＝尺聋或有人抄了上一批散文').toBe(realPrefixes.length);
    expect(listed, `文档写的是 {${m?.[1]}}`).toEqual(realPrefixes);
  });
  it('文档里凡是「全册 N 颗／tools N 颗」的名册颗数 == 契约现读（R198 自打：三处散文抄了颗过期的 53）', () => {
    // 这颗格子的理由是一个**我自己犯的**事故：R197／R198 我在 CHANGELOG／§8Y／⑤-补24 三处写"全册 53 颗"，
    // 而契约的册＝下面那颗 assert 现算的那个数（fs.writeTextFile 等三颗是 R190 之后进的账）。名册颗数是**自指的数**，⛔ 从上一批散文里抄。
    const live = Object.keys(api.tools).length;
    const dir = path.join(ROOT, 'docs');
    const historicalDocs = new Set(['GATE_LAYERS.md', 'CHANGELOG.md', 'PRODUCT_FORM_AND_HANDOFF.md']);
    const stale: string[] = [];
    let hits = 0;
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
      const text = fs.readFileSync(path.join(dir, f), 'utf8');
      for (const m of text.matchAll(/(?:全册|tools) (\d+) 颗/g)) {
        const suffix = text.slice((m.index ?? 0) + m[0].length);
        if (historicalDocs.has(f) && suffix.startsWith('（历史读数，非现读）')) continue;
        hits += 1;
        if (Number(m[1]) !== live) stale.push(`${f} 写的是 ${m[1]} 颗`);
      }
    }
    expect(hits, '一颗都没命中＝尺聋（"全册 N 颗"那种说法漂了，要回来改这条正则）').toBeGreaterThanOrEqual(2);
    expect(stale, `文档名册颗数与契约现读（${live} 颗）不同文：\n${stale.join('\n')}`).toEqual([]);
  });
});

describe('⑥ 端点面×生产者 ⇄ §9 那张调用方表（R261／#180：⛔ 让文档把没接线的面写成活的类别）', () => {
  // 现读起因（R257 那颗观察项）：`cli` 在契约里声明得出（颗数由下面 ⑥-b 现算，⛔ 在这里抄一遍——#167 那条原则）、
  // 闸认得这颗名、`sys.describeTool`
  // 也答得出"按 cli 线判"——唯独**⛔ 那道门**：两壳没有任何把调用方折成 `cli` 的生产者。
  // 而 §9 那张表原先把「Headless CLI/脚本」与 ui/rpc/mcp 并排写成一行活的类别，还补一句"另受总开关"
  // ⇒ 用户照文档翻 `surfacesGlobal.cli` ＝做一次**没有效果**的配置动作（#150 那族"目录话发给 agent"的另一副脸）。
  // 判据＝两面各问一次：**有没有生产者** 与 **那一行标没标"尚未接线"** 必须同文（缺任何一头都红：
  // 没生产者而没标记＝谎；有生产者却标了＝把通了的路说成没通，下一批就没人敢信这张表）。
  const doc = read('docs/CONFIG_PROTOCOL.md');
  const producers = new Set<string>();
  for (const f of ['extension/src/toolRegistry.ts', 'extension/src/dispatch.ts', 'extension/src/apiDoc.ts',
    'extension/src/mcpBridge.ts', 'extension/src/customEditors.ts', 'extension/src/extension.ts']) {
    for (const m of read(f).matchAll(/surface: '(ui|rpc|mcp|cli)'/g)) producers.add(m[1]);
  }
  const ROWS: Array<[string, RegExp]> = [
    ['ui', /`ui` 面投影/],
    ['rpc', /`rpc` 面投影/],
    ['mcp', /含 `mcp` 的子集/],
    ['cli', /含 `cli` 的子集/],
  ];
  const rowOf = (re: RegExp) => doc.split('\n').find((l) => l.startsWith('|') && re.test(l)) ?? '';

  it('四面逐颗问：有没有生产者 ⇄ 那一行标没标"尚未接线"（两处必须同文）', () => {
    expect(producers.size, '一颗生产者都没抽到＝正则或文件名漂了，本尺先红给自己看').toBeGreaterThanOrEqual(3);
    const lies: string[] = [];
    for (const [surface, re] of ROWS) {
      const row = rowOf(re);
      expect(row.length, `§9 那张表里抽不出 \`${surface}\` 那一行＝表换了写法，本尺要跟着改`).toBeGreaterThan(0);
      const hasProducer = producers.has(surface);
      const marked = row.includes('尚未接线');
      if (hasProducer === marked) lies.push(`\`${surface}\`：生产者${hasProducer ? '有' : '⛔'}・标记${marked ? '有' : '⛔'}＝${hasProducer ? '通了却被说成没通' : '⛔ 入口却被列成活类别'}`);
    }
    expect(lies, `端点面的账与 §9 那张表不同文：\n${lies.join('\n')}`).toEqual([]);
  });

  it('`cli` 那一行里的「现读 N 颗」== 契约现算，且总开关那句与默认值同文（数字挂主人，⛔ 抄上一批）', () => {
    const declared = Object.entries(api.tools as Record<string, { surfaces?: string[] }>)
      .filter(([, tv]) => (tv.surfaces || []).includes('cli')).map(([id]) => id);
    const row = rowOf(/含 `cli` 的子集/);
    const m = /现读 (\d+) 颗/.exec(row);
    expect(m, '那一行的"现读 N 颗"不见了＝数字漂成散文，本格要跟着改').not.toBeNull();
    expect(Number(m?.[1]), `文档写现读 ${m?.[1]} 颗，契约里声明 cli 面的是 ${declared.length} 颗`).toBe(declared.length);
    // 那颗默认值的正本＝契约真账那份的 `surfacesGlobal`（schema 只声明词表、⛔ 带 `default`——第一次落笔错问了 schema，
    // 拿到 undefined 会被读成"默认值没了"，那是一条假红）。
    const surfacesGlobal = (api as unknown as { surfacesGlobal?: Record<string, unknown> }).surfacesGlobal ?? {};
    expect(surfacesGlobal.cli, '那颗总开关的默认值变了＝文档那句"默认 false"与本行措辞都要同批改').toBe(false);
    expect(row, '文档没把默认值写出来＝读者不知道自己面对的是哪一档').toContain('默认 false');
  });
});

describe('⑤ 契约 description 只准 rpc 面持有（R194/#102：description 的家＝registry，契约留散文＝第二颗家）', () => {
  it('带 description 的每颗工具 surfaces 必含 rpc（双向红名：非 rpc 带描述＝有人会在弹窗/账面外读到第二句）', () => {
    const offenders = Object.entries(api.tools as Record<string, { description?: string, surfaces?: string[] }>)
      .filter(([, tv]) => tv.description && !(tv.surfaces || []).includes('rpc'))
      .map(([id]) => id);
    expect(offenders, `这些非 rpc 工具在契约里私藏 description（家=registry，去 def.description 改）：\n${offenders.join('\n')}`).toEqual([]);
  });
  it('rpc 面读者 dispatch 的读法在场（契约 desc 唯一的读者＝host 名册那一处兜底）', () => {
    const host = read('extension/src/dispatch.ts');
    expect(host, 'dispatch 契约读点失踪（那契约 desc 无人读＝这些字符串该整批摘掉）').toContain('?.description || meta.title');
  });
});
