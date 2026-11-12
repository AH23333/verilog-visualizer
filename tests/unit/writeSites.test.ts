/**
 * R271／#179 的**前置闸**：谁往盘上写用户的东西——先立尺，再谈回退网。
 *
 * 现读起因（这一族的老病＝把"改过一处"当"改过全部"、把"我记得几处"当测量）：#179 的登记写着
 * 「其中**用户文档**那一族只 6 处」。本尺第一次跑就把这句推翻：桌面 `protocol.rs` 的 `doc_channel`
 * （画布保存＝流量最大的一颗用户文档写）与 `import_legacy` 都不在那六颗里。
 * ⇒ 回退网照那六颗建起来，**最大的那条写路径整个漏在外面**——那比没网更坏（它看起来有网）。
 *
 * 所以这一批⛔ 动写盘（#179 仍开放），先落这把尺：
 *  ① 语料非空且**盘上抽得到命中**（抽取静默停止匹配时这里先红＝名册 485／483 那一族）；
 *  ② 差集两个方向都空：盘上有・册上没有＝漏登记的写盘；册上有・盘上找不到＝死条目（搬家要同批改表＝名册 735）；
 *  ③ 每一颗都归类，且"⛔ 罩"的道理写在**类别**上（⛔ 散在十几行里各写各的＝改一行就漂）；
 *  ④ 射程颗数由尺现算（⛔ 手抄进任何一句叙述＝`selfClaims` 那一族的规矩）；
 *  ⑤ 反件：一颗未登记的写盘、一颗对不上行的锚点，② 那两条都必须抓到（⛔ 恒真＝名册 411）；
 *  ⑥ 落盘下落⛔ 许被丢掉（两壳普查＝R272 那颗桌面绑定表吞错误的复发闸）。
 *  ⑦ 那颗**写盘进路**只许一颗主人（R276／#179 前一半）。
 *  ⑧ 桌面"该罩"的每一颗都必须在**快照网**里（R278／#179：网挂一半＝看起来有网）。
 *  ⑦ 那颗**写盘进路**只许一颗主人（R276／#179 前一半：旧形 `dispatch.vscodeFs` 与 `extension.vscodeFsLike` 两份逐字相同）。
 *
 * ⚠ 键＝（档, 源内序号）而⛔「档::函数名」：第一跑试过按函数名点，TS 那侧的"主人"在 `case` 块／箭头回调里
 *  取不出来（实测漂成 `f`／`it`），而**名字猜错＝把某颗写盘说成另一颗写的**（名册 735 那一族的反向）。
 *  序号会随搬家错位，所以每颗另钉 `at`＝那一行的一段字面锚，②′ 逐颗核对（序号错位当场红＝"这颗说的是哪一枪"不许靠读者猜）。
 * 正本＝`shared/writeSites.json`；#179 落地那天，"网罩住了谁"由这张表回答。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { rustProdDomain, stripCommentsTrue } from '../../shared/rustProd';   // R434／#206：生产域那颗主人（按行号登记的尺靠它"抹条目而⛔ 动行号"）；R443／#209：抹注释那颗主人也归它（整档词法器）

const ROOT = join(__dirname, '..', '..');
const FX = JSON.parse(readFileSync(join(ROOT, 'shared', 'writeSites.json'), 'utf8')) as {
  _classes: Record<string, { covered: boolean; why: string }>;
  sites: Array<{ file: string; n: number; at: string; what: string; class: string; net?: string; why?: string }>;
  skipDirs: string[];
};

/** 生产写盘的谓词：Rust 三颗（直接写／OpenOptions 追加／快照网进路）＋ CF-H1（卷八十）起的第四颗
 *  `atomic_write(`＝"不配进快照网、但必须原子"的适配器进路（配置/留档四臂改走它——definition 行由
 *  lookbehind 挡掉，同 write_with_snapshot 那两颗的先例）；TS 四颗（`workspace.fs.writeFile`、
 *  `fs.writeFileSync`、经适配器的 `.fs.writeFile`、Emscripten `FS.writeFile`＝内存盘，⛔ 落盘但要点名）。 */
const RUST_WRITE = [/(?:std::)?fs::write\s*\(/g, /OpenOptions::new\s*\(/g, /(?<!\bfn\s)write_with_snapshot\s*\(/g, /(?<!\bfn\s)atomic_write\s*\(/g];
const TS_WRITE = [/workspace\.fs\.writeFile\s*\(/g, /\bfs\.writeFileSync\s*\(/g, /\.fs\.writeFile\s*\(/g, /FS\.writeFile\s*\(/g, /(?<!function\s)writeWithSnapshotFs\s*\(/g];   // R280：TS 侧挂网点自证谓词（⇔RUST_WRITE 那颗 write_with_snapshot；function 定义行被 lookbehind 挡掉）

const isDir = (abs: string) => { try { return statSync(abs).isDirectory(); } catch { return false; } };

/** 抹掉注释再抽（R272 现读：我给 `write_json` 写的那句"旧形是 `let _ = fs::write(...)`"被这把尺当成**多出来的一颗写盘**
 *  ⇒ 序号整体错位、②′ 当场报锚点对不上＝设计兑现，但尺自己也有一维要修：普查只许咬**可执行码**（名册 486／908 同一族）。
 *  `://` 那一族由词法器认得（URL⛔ 是注释）。
 *  ⚠ R434 改的顺序＝**先抹行注释、再抹块注释**：旧顺序下，一行行注释里出现的 `/*`（`tests/golden/graph-read/*.djs`
 *  这种 glob 就有）被当成块注释的开头，一路抹到下一处真块注释的闭口——那颗窗口里的**真写盘点整个落进阴影**
 *  （现读＝桌面 `fs.writeTextFile` 那发：盘上在场、照走快照网，册上却无位可钉＝`_blindSpot` 那格的来由）。
 *  R443／#209：两条正则退役、整颗换成 `shared/rustProd.ts` 的整档词法器——字符串里的 `//` ⛔ 注释、
 *  注释与代码同行混排 ⛔ 互相吞（⑩ 那格就是这两形状的正件；旧行为在它面前当场红过）。 */
function stripComments(src: string, lang: 'rust' | 'ts'): string {
  return stripCommentsTrue(src, lang);
}

function files(dir: string, exts: string[]): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const name of readdirSync(join(ROOT, ...d.split('/')))) {
      if (FX.skipDirs.includes(name)) continue;
      const rel = `${d}/${name}`;
      if (isDir(join(ROOT, ...rel.split(sep)))) walk(rel);
      else if (exts.some((e) => name.endsWith(e)) && !name.includes('.test.')) out.push(rel);
    }
  };
  if (isDir(join(ROOT, dir))) walk(dir);
  return out;
}

/** 一颗档里所有**生产**写盘调用，按源码顺序编号（1 起）。
 *  ⚠ 必须先按**命中位置**去重再编号：`workspace.fs.writeFile(` 与 `.fs.writeFile(` 是同一次调用重叠的两段，
 *  各数一遍＝一颗写盘点出两颗号＝这张表对同一枪记两次账（第一跑实测过：`customEditors.ts#1/#2` 同指 L196）。 */
function writeSites(rel: string, isRust: boolean): Array<{ n: number; line: string }> {
  const raw = readFileSync(join(ROOT, ...rel.split(sep)), 'utf8');
  const src = stripComments(isRust ? rustProdDomain(raw) : raw, isRust ? 'rust' : 'ts');
  const spans: Array<[number, number]> = [];
  for (const p of (isRust ? RUST_WRITE : TS_WRITE)) {
    p.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = p.exec(src))) spans.push([m.index, m.index + m[0].length]);
  }
  spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const kept: Array<[number, number]> = [];
  let lastEnd = -1;
  for (const s of spans) if (s[0] >= lastEnd) { kept.push(s); lastEnd = s[1]; }
  const lines = src.split(/\r\n|\r|\n/);
  // 锚点对的是**折叠空白后**的那一行：⛔ 因为多缩进一级/一行拆两行就报"名册死条目"，
  // 但⛔ 因折叠而让一段锚跨到下一颗调用身上——序号仍由命中位置算，锚只验"这颗说的是这一行"。
  return kept.map((s, i) => ({ n: i + 1, line: (lines[src.slice(0, s[0]).split(/\r\n|\r|\n/).length - 1] || '').trim().replace(/\s+/g, ' ') }));
}

const CORPUS = [
  ...files('src-tauri/src', ['.rs']).map((f) => ({ f, rust: true })),
  ...files('extension/src', ['.ts', '.tsx']).map((f) => ({ f, rust: false })),
  ...files('shared', ['.ts', '.tsx']).map((f) => ({ f, rust: false })),
  ...files('src', ['.ts', '.tsx']).map((f) => ({ f, rust: false })),
  ...files('mcp', ['.cjs']).map((f) => ({ f, rust: false })),
  ...files('extension/mcp', ['.cjs']).map((f) => ({ f, rust: false })),
];

const derived = new Map<string, string>();      // `档#序号` ⇒ 那一行
const byFile = new Map<string, number>();       // 档 ⇒ 盘上抽到的颗数（错位核对用）
for (const { f, rust } of CORPUS) {
  const hits = writeSites(f, rust);
  byFile.set(f, hits.length);
  for (const h of hits) derived.set(`${f}#${h.n}`, h.line);
}
const roster = new Map<string, (typeof FX.sites)[number]>();
for (const s of FX.sites) roster.set(`${s.file}#${s.n}`, s);
const keys = (m: Map<string, unknown>) => [...m.keys()].sort();
const unlisted = keys(derived).filter((k) => !roster.has(k));
const dead = keys(roster).filter((k) => !derived.has(k));
/** 锚点错位：序号还在（档内那颗号存在），但那一段字面⛔ 出现在那一行上＝这颗号指的已不是当初那一枪。 */
const anchorMisses = FX.sites
  .filter((s) => derived.has(`${s.file}#${s.n}`) && !derived.get(`${s.file}#${s.n}`)!.includes(s.at))
  .map((s) => `${s.file}#${s.n} 锚「${s.at}」⛔ 在那一行（该行＝${derived.get(`${s.file}#${s.n}`) || ''}）`);

const coveredOf = (c: string) => FX._classes[c].covered;
const covered = FX.sites.filter((s) => coveredOf(s.class));

describe('R271／#179 前置闸：两壳"往盘上写用户的东西"每颗点名在册，射程颗数由尺现算', () => {
  it('① 语料与抽取都在场：读到档、且盘上抽得到写盘命中（⛔ 拿"命中 0"当绿）', () => {
    expect(CORPUS.length, '两壳源码读空＝下面每颗判据恒真').toBeGreaterThan(25);
    expect(derived.size, '一颗写盘都没抽到＝Rust/TS 的写 API 换了名，这把尺先聋（要同批改谓词）').toBeGreaterThan(10);
    expect(new Set(CORPUS.map((c) => c.f)).size, '档名重复＝语料走了两遍（颗数会虚高）').toBe(CORPUS.length);
  });

  it('② 差集两个方向都空：盘上有册上没有＝漏登记；册上有盘上找不到＝死条目', () => {
    expect(unlisted, '这些写盘点没登记（新增写路径要当场归类＝该不该进回退网）：\n' + unlisted.join('\n')).toEqual([]);
    expect(dead, '名册这些颗在盘上找不到了（改名/搬家要同批改这张表＝名册 735）：\n' + dead.join('\n')).toEqual([]);
  });

  it('②′ 每颗锚点都对得上它那一行（序号错位＝这颗号指的已不是当初那一枪）', () => {
    expect(anchorMisses, '锚点错位：\n' + anchorMisses.join('\n')).toEqual([]);
  });

  it('③ 每颗都归类；"⛔ 罩"的道理写在类别上；该罩的逐颗表态网建没建', () => {
    const names = Object.keys(FX._classes);
    for (const s of FX.sites) {
      expect(names, `${s.file}#${s.n} 用了个不存在的类别「${s.class}」`).toContain(s.class);
    }
    for (const [name, c] of Object.entries(FX._classes)) {
      if (!c.covered) {
        expect(c.why.trim().length, `类别「${name}」判⛔ 进回退网，道理没落在册上（下次没人知道为什么）`).toBeGreaterThan(8);
      }
      expect(FX.sites.some((s) => s.class === name), `类别「${name}」是死分类＝盘上一颗都不指它`).toBe(true);
    }
    // 该罩的每一颗必须显式表态（planned＝在射程还没建网／done＝已罩／skip＝这颗单独不罩，要带自己的 why）
    for (const s of covered) {
      expect(['planned', 'done', 'skip'], `${s.file}#${s.n} 的 net 字段没表态`).toContain(s.net ?? '');
      if (s.net === 'skip') expect(s.why && s.why.trim().length, `${s.file}#${s.n} 判 skip 要写 why`).toBeGreaterThan(8);
    }
  });

  it('④ 射程由尺数（⛔ 手抄进任何一句叙述）：网要罩三类，桌面主形态那一侧⛔ 空', () => {
    const count = (c: string) => FX.sites.filter((s) => s.class === c).length;
    const desktop = covered.filter((s) => s.file.startsWith('src-tauri/'));
    expect(covered.length, '该罩的写盘一颗都没有＝这张表空着').toBeGreaterThan(0);
    expect(count('用户文档'), '用户文档那一族少于 4＝分类被改歪（建文档/画布保存/导出/写正文至少各一颗）').toBeGreaterThanOrEqual(4);
    expect(count('工程元数据'), '绑定表那颗⛔ 在册＝工程元数据这一类漏了').toBeGreaterThanOrEqual(1);
    expect(count('写盘适配器'), '那颗进路没点名＝"网挂在哪"这一格答不出').toBeGreaterThanOrEqual(1);
    expect(desktop.length, '主形态（桌面）侧该罩的写盘少于 4＝网在主场没地方接').toBeGreaterThanOrEqual(4);
    // #179 登记里那句「用户文档只 6 处」就是被这一行推翻的：颗数⛔ 再由人抄进文档，要念就问这把尺。
    expect(covered.length, '册上该罩的颗数＝盘上抽到并归类的那批，两个口径要一字不差').toBe(
      FX.sites.filter((s) => ['用户文档', '工程元数据', '写盘适配器'].includes(s.class)).length
    );
  });

  it('⑥ 落盘下落⛔ 许被丢掉（两壳普查）：该罩那颗档里⛔ 再有 `let _ = write`／`writeFile(...).catch(() => undefined)` 这种形状', () => {
    // 现读起因（R272／桌面那颗绑定表）：`write_json` 旧形交 `()`＝错误被 `let _ =` 吞掉，于是 `setDocBindings`
    // 回 `Ok(表名)`、doc 通道照发 `bindingsWritten written:N`（画布把提示条自灭）、账照记 `auto`＝三张脸同谎。
    // 桌面自己那格 cargo 尺（`desktop_drops_no_write_outcome`）量 Rust；这一格量**扩展壳那一头**＋把两头的
    // 判据钉在同一颗名册上：只对"该罩"那三类所在的档发问（审计／诊断那颗本来就有自己的裁量＝⛔ 拿这一族管它）。
    const SWALLOW = [/let\s+_\s*=\s*(?:std::)?fs::write\s*\(/, /let\s+_\s*=\s*write_json\s*\(/, /\.writeFile\s*\([^)]*\)\s*\.catch\s*\(\s*\(\s*\)\s*=>\s*(?:undefined|void)\s*\)/];
    const files = [...new Set(covered.map((s) => s.file))];
    const hits: string[] = [];
    for (const rel of files) {
      const raw = readFileSync(join(ROOT, ...rel.split(sep)), 'utf8');
      const src = rel.endsWith('.rs') ? rustProdDomain(raw) : raw;
      src.split(/\r\n|\r|\n/).forEach((line, i) => {
        if (line.trimStart().startsWith('//')) return;          // ⛔ 把我自己"旧形如何谎"的说明当复发（名册 486／866）
        if (SWALLOW.some((re) => re.test(line))) hits.push(`${rel}:${i + 1} ｜ ${line.trim().slice(0, 90)}`);
      });
    }
    expect(hits, '这些行的落盘下落被丢掉（写不成而调用方与屏幕一个字都⛔ 知道）：\n' + hits.join('\n')).toEqual([]);
    // 谓词自己也要被咬得住（⛔ 恒假＝名册 411／425）：旧形状必须命中
    expect(SWALLOW[0].test('let _ = fs::write(path, serde_json::to_string_pretty(value).unwrap_or_default());')).toBe(true);
    expect(SWALLOW[2].test('await then(vscode.workspace.fs.writeFile(uri, bytes).catch(() => undefined));')).toBe(true);
  });

  it('⑤ 反件：一颗未登记的写盘＋一颗对不上行的锚点，②那两条必须抓到（⛔ 恒真＝名册 411）', () => {
    const fakeKey = 'src-tauri/src/protocol.rs#99';
    const probe = new Map(derived);
    probe.set(fakeKey, 'fs::write(&some_brand_new_path, body)');
    expect([...probe.keys()].filter((k) => !roster.has(k)), '未登记的写盘没被抓到＝差集恒真').toContain(fakeKey);
    expect(derived.has(fakeKey), '反件串住进了被治语料＝守卫恒过').toBe(false);
    const deadProbe = new Map(roster);
    deadProbe.set(fakeKey, { file: 'src-tauri/src/protocol.rs', n: 99, at: '反件', what: '反件', class: '用户文档' });
    expect([...deadProbe.keys()].filter((k) => !derived.has(k)), '册上多出来的死条目没被抓到＝反向差集恒真').toContain(fakeKey);
    const fakeSite = { file: 'src-tauri/src/protocol.rs', n: 1, at: '这颗锚在盘上任何一行都没有', what: '反件', class: '用户文档' };
    expect(!derived.get(`${fakeSite.file}#${fakeSite.n}`)!.includes(fakeSite.at), '对不上行的锚点没被抓到＝②′ 恒真').toBe(true);
  });

  it('⑦ 那颗写盘进路只许一颗主人（R276／#179 前一半）：同一颗档⛔ 许挂两条同形状进路・抄件那一形⛔ 许回来', () => {
    // #179 的登记早就点过："同一形状各挂一条线，网要么挂齐每一处，要么先把进路收成一颗主人"。
    // 旧形＝`dispatch.vscodeFs` 与 `extension.vscodeFsLike` 两份逐字相同的 `FsLike`（现读对拍：注释外一字不差），
    // 于是符号链接记号那一族当初要两边各改一遍才凑齐。本批摘掉抄件、只留 `dispatch.vscodeFs` 这一颗主人。
    // ⚠ `src-tauri/src/snapshots.rs` 就是那颗网本体，两壳网本体同例（R280：TS 侧 snapshots.ts 一档里也不止一行）——它一档里当然不止一行 `fs::write`——例外要点名，⛔ 用"类别里少算一档"糊过去。
    const entrances = FX.sites.filter((s) => s.class === '写盘适配器' && s.file !== 'src-tauri/src/snapshots.rs' && s.file !== 'extension/src/snapshots.ts');
    const perFile = new Map<string, number>();
    for (const s of entrances) perFile.set(s.file, (perFile.get(s.file) ?? 0) + 1);
    const dup = [...perFile].filter(([, c]) => c > 1).map(([f, c]) => `${f}（${c} 条）`);
    expect(dup, '同一颗档里挂了两条写盘进路＝改一处另一处照旧（网照一颗挂会漏掉另一颗）：' + dup.join(' ')).toEqual([]);
    const ext = readFileSync(join(ROOT, 'extension', 'src', 'extension.ts'), 'utf8');
    expect(ext, 'extension.ts ⛔ 再自己抄一份 `FsLike` 进路（R276 已归一到 `dispatch.vscodeFs`）').not.toMatch(/function vscodeFsLike/);
    expect(ext, '那颗归一的调用点被换回去＝进路又分回两条').toContain('new ProjectStore(vscodeFs(projectRoot(context))');
    expect(entrances.length, '写盘进路一颗都没点名＝"网挂在哪"这一格答不出').toBeGreaterThan(0);
  });

  it('⑧ 桌面"该罩"的每一颗都必须在快照网里（R278／#179：网挂一半＝看起来有网）', () => {
    // 只问"这颗站点那一行走没走那颗出口"；颗数由这把尺现算（⛔ 在这里写"共八处"那种话）。
    // `src-tauri/src/snapshots.rs` 就是网本体，它自己那几颗 `fs::write` 当然⛔ 在网里——例外要**点名**，⛔ 用"少一颗就算过"糊过去。
    const NET = 'src-tauri/src/snapshots.rs';   // R280：TS 侧网本体的豁免在 ⑦ 那一格点名，别泄进这颗
    const desktop = FX.sites.filter((s) => s.file.startsWith('src-tauri/src') && s.file !== NET && FX._classes[s.class]?.covered);
    expect(desktop.length, '桌面"该罩"的站点一颗都抽不到＝语料或谓词坏了（这一格在空跑）').toBeGreaterThan(3);
    const off = desktop.filter((s) => !(derived.get(`${s.file}#${s.n}`) ?? '').includes('write_with_snapshot'));
    expect(off.map((s) => `${s.file}#${s.n}（${s.class}・${s.what}）`),
      '这些桌面写面还在快照网外面（写坏了退不回上一版）：' + off.map((s) => ` ${s.file}#${s.n}`).join('')).toEqual([]);
  });

  it('⑧′ 扩展壳"该罩且已罩"的每一颗都在网里（R280／#179 扩展壳半——8E0 约定：罩齐那天这颗落地）', () => {
    const NET_T = 'extension/src/snapshots.ts';   // 网本体自 exemptions 在 ⑦ 点名，这里同样⛔ 咬自己
    const extDone = FX.sites.filter((s) =>
      s.file.startsWith('extension/') && s.file !== NET_T && FX._classes[s.class]?.covered && s.net === 'done');
    expect(extDone.length, '扩展壳"该罩"的站点抽不到＝语料或谓词坏了（这一格在空跑）').toBeGreaterThan(10);
    const off = extDone.filter((s) => {
      const line = derived.get(`${s.file}#${s.n}`) ?? '';
      if (line.includes('writeWithSnapshotFs')) return false;                       // 亲手过网
      return !/经注入进路|经进路/.test(String(s.why ?? ''));                          // 经 vscodeFs 一颗盖住的读者（进路那颗本身必含 writeWithSnapshotFs，由上一条兜住）
    });
    expect(off.map((s) => `${s.file}#${s.n}（${s.class}・${s.what}）`),
      '这些扩展壳写面在册说罩了、那一行却⛔ 走网＝名册与盘两张脸：' + off.map((s) => ` ${s.file}#${s.n}`).join('')).toEqual([]);
  });

  it('⑨ 抹注释那颗谓词自己（R434／#206 余半）：行注释里的 glob `/*`⛔ 许把下一颗真写盘吞进阴影', () => {
    const src = [
      '// 夹具目录＝tests/golden/graph-read/*.djs（这一行里的 `/*` ⓐ 是块注释的开头）',
      'let s = crate::snapshots::write_with_snapshot(root, &p, b);   // 这颗必须被抽到',
      '/* 真块注释里的 fs::write( ⛔ 算命中 */',
      'fn tail() { fs::write(&q, body); }',
      '',
    ].join('\n');
    const stripped = stripComments(src, 'rust');
    expect(stripped, '旧顺序＝先抹块再抹行：那一发正文整段落进阴影（`_blindSpot` 报的正是这一维）').toContain('write_with_snapshot(root, &p, b)');
    expect(stripped, '真块注释里那句⛔ 混成一颗写盘（R272 那一族的正件）').not.toContain('fs::write( ⛔');
    expect((stripped.match(/write_with_snapshot\s*\(/g) ?? []).length, '行注释后那颗真写盘＝抽得到一颗').toBe(1);
    expect((stripped.match(/fs::write\s*\(/g) ?? []).length, '块注释抹净后只剩正文那一发').toBe(1);
    // 真档对照：CF-H1（卷八十）前这颗点的是 protocol.rs 的 `fs::write(&path, body)`——四臂原子化后
    // 那颗真写盘已从该档合法清零（谓词扩容让适配器进路继续点名在册，②/②′ 没瞎）。整档吞注释窗口的
    // 证人改点 snapshots.rs：那里仍有真直接写多颗（① 根外直写支、slot 留版三处、tmp 落盘）——旧切法同样会吞。
    const snaps = stripComments(rustProdDomain(readFileSync(join(ROOT, 'src-tauri', 'src', 'snapshots.rs'), 'utf8')), 'rust');
    expect((snaps.match(/fs::write\s*\(/g) ?? []).length, 'snapshots.rs 生产域的真直接写多颗必须抽得到（旧切法会把它们吞进注释窗口）').toBeGreaterThanOrEqual(3);
  });

  it('⑩ 两种⛔ 认形状（R443／#209）：字符串字面量里的 `//` ⛔ 是注释・注释与代码同行混排 ⛔ 互相吞——修法＝整档词法器', () => {
    const src = [
      'const u = "a//b"; fs.writeFileSync(p, u);   // 尾注照抹',
      'let a = 1; /* 块注释里有 // 双斜杠 */ fs.writeFileSync(q, a);',
      'const v = "https://example.com/x";   // URL 里的 // 旧谓词有 `[^:]` 挡着——词法器同样要照留',
      '',
    ].join('\n');
    const stripped = stripComments(src, 'ts');
    expect(stripped, '字符串里的 // 被当行注释抹掉⇒同行那颗真写盘整段落进阴影（#209 形状一）').toContain('fs.writeFileSync(p, u)');
    expect(stripped, '块注释里的 // 先把闭口吃掉⇒后面的写盘落进未闭合的注释窗（#209 形状二＝同行混排）').toContain('fs.writeFileSync(q, a)');
    expect(stripped, '块注释本体照抹').not.toContain('块注释里有');
    expect(stripped, '尾注照抹（词法器⛔ 把整行连码一起吞）').not.toContain('尾注照抹');
    expect(stripped, '字符串整颗照留').toContain('"a//b"');
    expect(stripped, 'URL 那族照留（旧谓词的 `[^:]` 挡法不许丢）').toContain('https://example.com/x');
    expect((stripped.match(/fs\.writeFileSync\s*\(/g) ?? []).length, '两颗真写盘都得抽得到').toBe(2);
    // Rust 那一半（同一颗词法器）：raw 串里的 `//`・char 字面量・尾注混排——旧行整段被吞，现照留。
    const rs = [
      'let s = r#"raw 里的 // 照留"#; fs::write(&p, s);',
      "let c = '\\u{1F600}'; fs::write(&q, c);",
      'fn f(x: &str) { fs::write(&q2, x); }   // 尾注照抹',
      '',
    ].join('\n');
    const rsStripped = stripComments(rs, 'rust');
    expect(rsStripped, 'raw 字符串里的 // ⛔ 注释（Rust 那一半同一颗词法器）').toContain('raw 里的 // 照留');
    expect(rsStripped, 'raw 串后那颗真写盘照抽').toContain('fs::write(&p, s)');
    expect(rsStripped, 'char 字面量（\\u{…}）整颗照留').toContain("'\\u{1F600}'");
    expect(rsStripped, '尾注照抹').not.toContain('尾注照抹');
    expect((rsStripped.match(/fs::write\s*\(/g) ?? []).length, '三颗真写盘都得抽得到').toBe(3);
  });
});
