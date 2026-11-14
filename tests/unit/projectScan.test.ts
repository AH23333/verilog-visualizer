// R171（任务 #86）判据层：一棵工程树里"哪些文件算数"——两壳**一份规则**的成对判据。
// `shared/scanFixtures.json` 由 vitest（这一颗文件）与 `cargo test`（`src-tauri/src/protocol.rs` 的
// `scan_rules_have_one_owner_across_shells`）各读一遍：改一边的规则不改另一边，两档各红一头。
// 三族＝accept（单条判定）／order（收口排序）／tree（真·走树：假盘按**插入序**吐条目，
// 清单必须只由树决定⇒ 夹具里的 files 故意打乱摆放序）。
// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { capInfo, capRels, compareUtf8Bytes, isExcludedDirName, integrityDirHit, scanAcceptRel, sortRels, SCAN_CAP, SCAN_DEPTH, SCAN_EXCLUDE_DIRS, INTEGRITY_DIRS } from '../../shared/projectScan';

type Stub = typeof import('./vscodeApiStub');

interface Fixture {
  accept: Array<{ rel: string; exts: string[]; out: boolean; note: string }>;
  order: Array<{ name: string; input: string[]; expected: string[] }>;
  cap: Array<{ name: string; n: number; expected: { count: number; total: number; truncated: boolean } }>;
  tree: Array<{ name: string; files: string[]; exts: string[]; expected: string[] }>;
}

const FIXTURE_PATH = join(__dirname, '..', '..', 'shared', 'scanFixtures.json');
const fx = JSON.parse(readFileSync(FIXTURE_PATH, 'utf8')) as Fixture;
const ROOT = 'D:/p';

let vscode: Stub;
let walkProjectRels: (exts: readonly string[], root?: any) => Promise<string[]>;

/** 清场并铺一棵（或两棵）工作区根——`resetMachine` 会整份换掉内存盘，桩的身份不变。 */
async function fresh(...folders: string[]) {
  vscode.resetMachine({ workspaceFolders: folders.map((f, i) => ({ uri: vscode.Uri.file(f), name: f.split('/').pop()!, index: i })) });
  walkProjectRels = (await import('../../extension/src/verilogDomain')).walkProjectRels;
}

/** 铺一颗工程树再走：`seeded` 的**摆放序**＝假盘 readDirectory 的返回序（这就是"文件系统顺序"那把尺）。 */
async function walk(seeded: string[], exts: string[]): Promise<string[]> {
  for (const rel of seeded) vscode.seedText(`${ROOT}/${rel}`, 'x');
  return walkProjectRels(exts);
}

beforeEach(async () => {
  vi.resetModules();
  vscode = await import('vscode') as unknown as Stub;
  await fresh(ROOT);
});

describe('单条判定 scanAcceptRel（排除集 ∧ 扩展名族 ∧ 深度）', () => {
  it('夹具逐案同判', () => {
    expect(fx.accept.length, '夹具一颗都没有＝下面那格空跑').toBeGreaterThanOrEqual(14);
    for (const c of fx.accept) expect(scanAcceptRel(c.rel, c.exts), `${c.rel} (${c.note})`).toBe(c.out);
  });
  it('三颗旋钮由 shared 这一颗定（Rust 侧写镜像，漂移闸⑯钉两边同数）', () => {
    expect(SCAN_EXCLUDE_DIRS).toEqual(['node_modules', 'dist', 'target']);
    expect(SCAN_DEPTH).toBe(9);
    expect(SCAN_CAP).toBe(200);
    expect(isExcludedDirName('.git')).toBe(true);
    expect(isExcludedDirName('Dist')).toBe(false);      // 大小写不折＝现读两壳同口径的裁量
    // R474：写面闸用完整性尺（与扫描排除尺分家）——node_modules 等可写、.git/.vv 照拦。
    expect(INTEGRITY_DIRS).toEqual(['.git', '.vv']);
    expect(integrityDirHit('node_modules/x.v', true)).toBe(null);
    expect(integrityDirHit('.github/workflows/ci.yml', true)).toBe(null);   // 旧形连编辑器都打不开的正根
    expect(integrityDirHit('.vv/snapshots/index', true)).toBe('.vv');
    expect(integrityDirHit('a/.git/HEAD', false)).toBe('.git');
    expect(integrityDirHit('top.djs', false)).toBe(null);
  });
});

describe('收口排序（字节序＝Rust 的 sort()，⛔ localeCompare）', () => {
  it('夹具逐案同序', () => {
    expect(fx.order.length).toBeGreaterThanOrEqual(2);
    for (const c of fx.order) expect(sortRels(c.input), c.name).toEqual(c.expected);
  });
  it('反件：localeCompare 与字节序在这一族上分岔（用它排序的壳⇒同一份工程两份顺序）', () => {
    expect(compareUtf8Bytes('A.v', 'a.v'), '字节序里大写在前').toBeLessThan(0);
    const input = fx.order[0].input;
    expect([...input].sort((x, y) => x.localeCompare(y)), 'ICU 把 A/a 折在一起＝与桌面壳的序不同').not.toEqual(sortRels(input));
  });
});

describe('列表帽交结构（R172：首页要说"共几份/只列出几份"就得有料可读）', () => {
  it('夹具逐案同判（含"正好 SCAN_CAP 颗⛔ 算截断"那颗边界）', () => {
    expect(fx.cap.length, 'cap 族一颗都没有＝下面那格空跑').toBeGreaterThanOrEqual(5);
    for (const c of fx.cap) {
      const rels = Array.from({ length: c.n }, (_, i) => `a${i}.v`);
      const got = capInfo(rels);
      expect([got.items.length, got.total, got.truncated], c.name).toEqual([c.expected.count, c.expected.total, c.expected.truncated]);
      // `capRels` 与 `capInfo` 必须是同一颗帽（两处各写一份＝页面那句与列表那批会分岔）
      expect(got.items, `${c.name}：items 与 capRels 不同批`).toEqual(capRels(rels));
    }
  });
  it('反件：拿帽后那颗数冒充 total＝1000 颗的工程会说"共 200 份"', () => {
    const rels = Array.from({ length: 1000 }, (_, i) => `a${i}.v`);
    const got = capInfo(rels);
    expect(got.total, 'total 必须是帽前那颗数').toBe(1000);
    expect(got.truncated).toBe(true);
    expect(got.items.length).toBe(SCAN_CAP);
  });
});

describe('整棵树走一遍（tree 族＝两壳同一次盘点的读数）', () => {
  it('夹具逐案同一份清单（files 的摆放序已打乱，清单⛔ 受它影响）', async () => {
    expect(fx.tree.length).toBeGreaterThanOrEqual(4);
    for (const c of fx.tree) {
      await fresh(ROOT);
      expect(await walk(c.files, c.exts), c.name).toEqual(c.expected);
    }
  });
  it('同一棵树倒着铺 ⇒ 同一份清单（交出的是排过序的清单，⛔ 遇到序）', async () => {
    // ⚠ 射程：树小（不到帽）时这一格量的是**末段排序**（摘掉 sortRels 的 sort 它红）；
    //   "遍历先走哪颗目录"要越过帽才露脸＝下面那颗三目录的臂（M3 变异臂现读：把 entries.sort 摘掉，这一格照旧绿）。
    const c = fx.tree[0];
    const forward = await walk(c.files, c.exts);
    await fresh(ROOT);
    expect(await walk([...c.files].reverse(), c.exts), '倒着铺截到另一批＝帽落在"谁先返回"上').toEqual(forward);
  });
  it(`走树交全量、帽只咬列表（>200 颗源码时模块树⛔ 静默少一截，而首页仍要 bounded）`, async () => {
    // 三颗目录 × 150 颗＝450，跨过 SCAN_CAP 那一格；摆放序打乱两遍（假盘的返回序＝插入序，可控）。
    const dir = (d: string) => Array.from({ length: 150 }, (_, i) => `${d}/a${String(i).padStart(4, '0')}.v`);
    const full = await walk([...dir('a'), ...dir('b'), ...dir('c')], ['v']);
    expect(full.length, '走树自己被帽咬了＝编译闭包读不到第 201 颗源码').toBe(450);
    const list = capRels(full);
    expect(list.length).toBe(SCAN_CAP);
    expect(list[0]).toBe('a/a0000.v');
    expect(list[149]).toBe('a/a0149.v');
    expect(list[150]).toBe('b/a0000.v');
    expect(list[SCAN_CAP - 1]).toBe('b/a0049.v');
    expect(list).not.toContain('c/a0000.v');
    await fresh(ROOT);
    const shuffled = await walk([...dir('c').reverse(), ...dir('b').reverse(), ...dir('a').reverse()], ['v']);
    expect(shuffled.length, '摆放序换了颗数就变＝走树里还藏着第二颗帽').toBe(450);
    expect(capRels(shuffled), '截到的批次变了＝帽排在排序之前生效').toEqual(list);
  });
  it('第二颗工作区文件夹⛔ 混进清单（桌面壳只有一棵 project_dir ⇒ 两壳必须看同一棵根）', async () => {
    const second = 'D:/other';
    await fresh(ROOT, second);
    vscode.seedText(`${ROOT}/root.v`, 'x');
    vscode.seedText(`${second}/only.sv`, 'x');
    vscode.seedText(`${second}/stray.v`, 'x');
    const EXTS = ['v', 'sv', 'vh'];
    expect(await walkProjectRels(EXTS, vscode.Uri.file(second)), '显式给根＝桌面壳那棵 project_dir 的形状').toEqual(['only.sv', 'stray.v']);
    // 不传根＝只看第一颗文件夹。旧形状是 findFiles：它扫**全部**根，第二棵根的名字会以绝对名混进清单
    expect(await walkProjectRels(EXTS), '多根清单＝两壳必然分岔的那一半').toEqual(['root.v']);
  });
});

describe('遍历规则只许有一位主人（R171 的坏形状＝两壳各写一套）', () => {
  it('产品路径⛔ 再叫 workspace.findFiles（它把排除集/深度/帽/顺序全交给了宿主）', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'extension', 'src', 'verilogDomain.ts'), 'utf8');
    const code = src.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
    expect(code, 'verilogDomain.ts 里还有 findFiles 调用＝第二套遍历规则回来了').not.toMatch(/findFiles\s*\(/);
  });
});
