/**
 * R237／#167：活档里**自指现值陈述**的自动尺（名册＝`shared/selfClaims.json`）。
 *
 * 为什么现在要有这颗：R236 清队列时把这一族摊开现读，一次就量到 **13 处已过期的陈述**
 * （契约从 53→56→59 颗一路长，而`gates.rs`／`apiOverlayFixtures.json`／`agentRuntime.ts`／
 * `mcpserver.rs`／`protocol.rs`／几颗测试档头里各留着一份**当时**的数）。
 * 名册 900（"登记一颗欠项要带口径"）与 125（注释里的自称颗数）各管过一角，都⛔ 覆盖"新增一颗必须登记"这一维
 * ——那一维才是让这一族不再悄悄谎的那一档：**清扫＝没登记就红**。
 *
 * 两头判据：`claims`（数⇔主人现算值，主人＝契约／`shared/*.json`／`shared/hostConfig.ts`／Rust 源里真在那儿的表）
 * ＋ `exempts`（命中的行里那些⛔ 是自指颗数的话：序号、动词"现读"、真机历史读数、本档阈值）。
 * ⚠ 历史账本（CHANGELOG／PRODUCT_FORM 各 §8N）⛔ 在射程内：那些数＝当时读数，改它们等于毁证据。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { VV_SPECS, VV_WRITEABLE } from '../../shared/hostConfig';
import { rustProdDomain } from '../../shared/rustProd';   // R434／#206：生产域那颗主人（交错测试模块⛔ 再吃掉正文）

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel.split('/').join(sep)), 'utf8');
const roster = JSON.parse(read('shared/selfClaims.json'));
const contract = JSON.parse(read('extension/api/vv-api.defaults.json'));
const required = JSON.parse(read('shared/apiRequired.json'));
const pkg = JSON.parse(read('extension/package.json'));
const gateOrder = JSON.parse(read('shared/gateOrder.json'));
const mcpSrc = read('src-tauri/src/mcpserver.rs');
/** 生产域：注册表条目数要数**源里真在那儿**的那批，⛔ 把测试模块里的构造也算进去（名册 913 那一族）。 */
const mcpProd = rustProdDomain(mcpSrc);

const tools: Record<string, { surfaces?: string[]; idempotent?: boolean }> = contract.tools;
const surfaceCount = (s: string) => Object.values(tools).filter((t) => (t.surfaces ?? []).includes(s)).length;

/** 主人（owner）＝配方，不是第二份数字：每颗都从**正本**现算。 */
const OWNERS: Record<string, () => number> = {
  contractTotal: () => Object.keys(tools).length,
  contractRpc: () => surfaceCount('rpc'),
  contractMcp: () => surfaceCount('mcp'),
  contractUi: () => surfaceCount('ui'),
  contractIdempotent: () => Object.values(tools).filter((t) => 'idempotent' in t).length,
  rpcRequired: () => required.methods.length,
  argTypesMethods: () => Object.keys(required.argTypes).length,
  argTypesKeys: () => Object.values(required.argTypes as Record<string, Record<string, unknown>>).reduce((n, v) => n + Object.keys(v).length, 0),
  foldRoster: () => VV_SPECS.length,
  writeRoster: () => VV_WRITEABLE.length,
  contributesKeys: () => Object.keys(pkg.contributes.configuration.properties).length,
  // 桌面 MCP 桥在册表：源里**逐颗成形的条目**（行首缩进＋`DesktopTool {` 收尾，⛔ 数注释里提到的名字）减掉那颗 struct 定义本身
  desktopRegistry: () => (mcpProd.match(/^[ ]+DesktopTool \{$/gm) ?? []).length,
  desktopRegistryAssert: () => Number(/assert_eq!\(tools\.len\(\), (\d+)/.exec(mcpSrc)?.[1] ?? -1),
  gateOrderRows: () => gateOrder.order.length,
  // 两壳同译棘轮名册（i18n.test.ts 的 KNOWN_DIVERGENT 现读颗数——修好往下收，名册只许降）
  i18nDivergentRoster: () => {
    const seg = /KNOWN_DIVERGENT[\s\S]*?=\s*\{([\s\S]*?)\n  \};/.exec(read('tests/unit/i18n.test.ts'))?.[1] ?? '';
    return (seg.match(/: \{ web: /g) ?? []).length;
  },
  // R239／#168：门面那句「全量回归闸门几格」的主人＝`run-all.cjs` 里 `GATES` 那颗名册的引号名颗数。
  gateRoster: () => {
    const m = /const GATES = \[([\s\S]*?)\];/.exec(read('tests/run-all.cjs'));
    return m ? (m[1].match(/'[^']+'/g) ?? []).length : -1;
  },
};

const CLAIM_RE = /\d+\s*(颗|格|档|臂|道|键|方法|工具|码|案|文件|条|种)/;
const ASSURE_RE = /现读|现量|现况|现值|在册|实测/;
const SELF = new Set(['shared/selfClaims.json', 'tests/unit/selfClaims.test.ts']);

function scanFiles(dir: string): string[] {
  const out: string[] = [];
  const head = join(ROOT, dir.split('/').join(sep));
  if (statSync(head).isFile()) return [dir];   // R239／#168：扫描域也能是**一颗档**（门面 README 那句现值陈述＝用户第一眼读到的数）
  for (const name of readdirSync(head)) {
    if (['node_modules', 'dist', 'target', 'out'].includes(name)) continue;
    const rel = dir === '.' ? name : `${dir}/${name}`;
    const st = statSync(join(ROOT, rel.split('/').join(sep)));
    if (st.isDirectory()) out.push(...scanFiles(rel));
    else if (/\.(ts|tsx|rs|json|cjs)$/.test(name)) out.push(rel);
  }
  return out;
}

describe('活档自指现值陈述（#167・shared/selfClaims.json 两头判据）', () => {
  it('① claims 逐颗：anchor 在场・句里那颗数就是 claims 的数・且等于主人现算值', () => {
    expect(roster.claims.length, '名册读空＝这把尺⛔ 开火').toBeGreaterThanOrEqual(8);
    const usedOwners = new Set<string>();
    for (const c of roster.claims) {
      const src = read(c.file);
      expect(src.includes(c.anchor), `${c.file} 里找不到 anchor：${c.anchor}`).toBe(true);
      expect(c.anchor, `anchor 里得真写着那颗数（不然比的是别的行）`).toContain(String(c.number));
      expect(OWNERS[c.owner], `owner「${c.owner}」没这本配方`).toBeDefined();
      const got = OWNERS[c.owner]();
      expect(got, `${c.file}：${c.anchor}（claims 说 ${c.number}，主人算到 ${got}）`).toBe(c.number);
      usedOwners.add(c.owner);
    }
    expect(usedOwners.size, 'claims 全挤在一颗主人上＝覆盖面⛔ 打开').toBeGreaterThanOrEqual(5);
  });

  it('② 每颗主人都>0 且彼此自洽（rpc⊆全册・名册⊆declare・assert⇔源里那张表）', () => {
    for (const [name, fn] of Object.entries(OWNERS)) {
      expect(fn(), `主人「${name}」算到 ${fn()}＝读到空，下游每颗 claims 都会恒真`).toBeGreaterThan(0);
    }
    expect(OWNERS.contractRpc()).toBeLessThanOrEqual(OWNERS.contractTotal());
    expect(OWNERS.foldRoster()).toBeLessThan(OWNERS.writeRoster());
    expect(OWNERS.writeRoster()).toBeLessThanOrEqual(OWNERS.contributesKeys());
    // 桌面 MCP 桥：assert 的字面数⇔源里真在那儿的条目数（两头互为 redundancy，⛔ 只信运行时那一头）
    expect(OWNERS.desktopRegistryAssert(), 'mcpserver.rs 头/尾那句与在册表分家').toBe(OWNERS.desktopRegistry());
  });

  it('③ 清扫：被治域里每条"保证词＋字面数＋量词"的行都要有下落（新添而⛔ 登记＝红）', () => {
    const covered = new Map<string, string[]>();
    for (const e of [...roster.claims, ...roster.exempts]) {
      covered.set(e.file, [...(covered.get(e.file) ?? []), e.anchor]);
    }
    const unregistered: string[] = [];
    let hits = 0;
    for (const dir of roster.domains as string[]) {
      for (const rel of scanFiles(dir)) {
        if (SELF.has(rel)) continue;
        const anchors = covered.get(rel) ?? [];
        read(rel).split('\n').forEach((line, i) => {
          if (!ASSURE_RE.test(line) || !CLAIM_RE.test(line)) return;
          hits += 1;
          if (!anchors.some((a) => line.includes(a))) unregistered.push(`${rel}:${i + 1} ｜ ${line.trim().slice(0, 90)}`);
        });
      }
    }
    expect(hits, '域内一颗命中都没量到＝射程或谓词漂了，这把尺当场变聋').toBeGreaterThanOrEqual(20);
    expect(unregistered, '这些现值陈述⛔ 在名册里（要么给 owner，要么给 reason）：\n' + unregistered.join('\n')).toEqual([]);
  });

  it('④ 死条目守卫：exempts 的 anchor 必须还在场（改措辞要连着改名册，⛔ 让豁免替幽灵说话）', () => {
    expect(roster.exempts.length, '豁免名册读空＝清扫那一格⛔ 开火').toBeGreaterThanOrEqual(15);
    const gone: string[] = [];
    for (const e of roster.exempts) {
      if (!read(e.file).includes(e.anchor)) gone.push(`${e.file} ｜ ${e.anchor}`);
    }
    expect(gone, '这些豁免条目已经⛔ 指着任何一行（话被改了或删了）：\n' + gone.join('\n')).toEqual([]);
  });
});
