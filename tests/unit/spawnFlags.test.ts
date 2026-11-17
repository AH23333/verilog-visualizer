/**
 * AG-H3／卷七十五：spawn 旗语全仓静态尺——「所有子进程 spawn 显式防黑窗」从注释升格为尺。
 *
 * 故事：`mcpserver.rs` 两处 spawn 都压了 `creation_flags(0x0800_0000)`（一处注释还写着
 * 「同一句老规矩：⛔ 弹黑窗」），而规矩只住在注释里：账本卷七十五 git grep 定案
 * `agent.rs` 的 CLI agent（aider/claude/opencode 全是 console 型 exe）与 `agent_oc.rs`
 * 的 node sidecar 两处漏网；本尺首跑又点名第三处——`agent_checkpoint.rs` 的 git 壳
 * （账本「两处漏网」少计的一颗，尺比人肉 grep 全的第一证）。打包 GUI 壳（Windows 子系统
 * GUI）spawn 控制台程序默认新建控制台窗口＝黑窗闪驻，正是用户既往缺陷反馈的同族。
 *
 * 口径：生产域＝`shared/rustProd.ts`（逐颗抹掉 `#[cfg(test)]` 门控条目而⛔ 动行号，R434／#206）
 * ＋抹注释（普查只咬可执行码——我在本头注里写的 `Command::new` 字样⛔ 算命中，名册 483 那族；
 * 抹法**保行号**：块注释换成同形空白、行注释去到行尾——红名单里的行号须对回原档，别的尺那种
 * 「块注释折成一颗空格」会把行号顶歪）。档名含 `.test.` 的⛔ 在射程（整档测试，门控长在
 * include 处而不在档内——`rustProdDomain` 够不着）；语料＝`src-tauri` 全部 `.rs`（含
 * build.rs；target/ 不走）。**同段**＝从 `Command::new` 那行起，到本档下一颗
 * `Command::new`、或首个消费点（`.spawn(`／`.output(`／`.status(`／`.wait(`
 * ／`.wait_with_output(`）、或 +40 行帽——三者先到为止；同段内必须有 `creation_flags`／
 * `CREATE_NO_WINDOW` 字样，或在 `shared/spawnFlags.json` 白名单在册（真豁免那族：
 * explorer＝GUI 子系统程序不建控制台；ConPTY／job 语义——每条带 reason）。
 * 名册纪律：零幽灵（每条白名单对回一颗真位点，对不上当场红）＋零漏网（每颗无旗语位点要么在册要么红）。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rustProdDomain } from '../../shared/rustProd';

const ROOT = join(__dirname, '..', '..');
const read = (rel: string) => readFileSync(join(ROOT, rel.split('/').join(sep)), 'utf8');

/** 抹掉注释（**保行号**：块注释换同形空白、行注释去到行尾）——普查只咬可执行码那一维
 *  （名册 483 那族：我自己写的"旧形如何谎"的说明⛔ 算复发），且红名单行号须对回原档
 *  （byteUnits 那颗「块注释折一颗空格」的抹法会把行号顶歪十行级——首跑亲证：agent.rs
 *  实报 694 而真身 704）。 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

/** 语料：src-tauri 下全部 .rs（target/ 不走；档名含 `.test.` 的＝整档测试，门控长在 include 处）。 */
function rustFiles(): string[] {
  const out: string[] = [];
  const walk = (relDir: string) => {
    for (const name of readdirSync(join(ROOT, relDir.split('/').join(sep)))) {
      if (name === 'target' || name === 'node_modules') continue;
      const rel = `${relDir}/${name}`;
      const st = statSync(join(ROOT, rel.split('/').join(sep)));
      if (st.isDirectory()) walk(rel);
      else if (name.endsWith('.rs') && !name.includes('.test.')) out.push(rel);
    }
  };
  walk('src-tauri');
  return out;
}

const CORPUS = rustFiles().map((rel) => ({
  rel,
  prod: stripComments(rustProdDomain(read(rel))),
}));

const FLAG_RE = /creation_flags|CREATE_NO_WINDOW/;
const SPAWN_RE = /Command::new\s*\(/g;
const CONSUME_RE = /\.(spawn|output|status|wait|wait_with_output)\s*\(/;
/** 同段帽（行）：起跑到消费点／下一颗位点之间的最大距离。 */
const SEGMENT_CAP = 40;

interface SpawnSite { rel: string; line: number; origin: string; segment: string; flagged: boolean }
interface WhitelistEntry { file: string; anchor: string; reason: string }

/** 一颗档的生产域 → 全部 `Command::new` 位点（含同段文本与旗语判定）。 */
function sitesOf(rel: string, prod: string): SpawnSite[] {
  const lines = prod.split('\n');
  const heads: number[] = [];
  lines.forEach((line, i) => {
    SPAWN_RE.lastIndex = 0;
    if (SPAWN_RE.test(line)) heads.push(i);
  });
  return heads.map((h, k) => {
    const next = k + 1 < heads.length ? heads[k + 1] : lines.length;
    let end = Math.min(h + SEGMENT_CAP, next - 1);
    for (let i = h; i <= end; i++) {
      if (CONSUME_RE.test(lines[i])) { end = i; break; }
    }
    const segment = lines.slice(h, end + 1).join('\n');
    return { rel, line: h + 1, origin: lines[h], segment, flagged: FLAG_RE.test(segment) };
  });
}

/** 名册正本 → 合法白名单（形状不对＝当场抛——②④ 两格都会因它红，⛔ 静默当空表）。 */
function whitelistOf(raw: unknown): WhitelistEntry[] {
  if (typeof raw !== 'object' || raw === null) throw new Error('shared/spawnFlags.json：根必须是对象');
  const wl = (raw as Record<string, unknown>)['whitelist'];
  if (!Array.isArray(wl)) throw new Error('shared/spawnFlags.json：whitelist 必须是数组');
  return wl.map((e) => {
    if (typeof e !== 'object' || e === null) throw new Error('shared/spawnFlags.json：条目必须是对象');
    const o = e as Record<string, unknown>;
    if (typeof o['file'] !== 'string' || typeof o['anchor'] !== 'string' || typeof o['reason'] !== 'string'
      || (o['reason'] as string).trim() === '') {
      throw new Error('shared/spawnFlags.json：条目缺 file/anchor/reason（或 reason 空）');
    }
    return { file: o['file'] as string, anchor: o['anchor'] as string, reason: o['reason'] as string };
  });
}

interface AuditResult { sites: SpawnSite[]; violations: string[]; ghosts: string[] }

/** 普查：每颗无旗语位点要么白名单在册（anchor 是位点行原文的子串）、要么进 violations；
 *  每条白名单必须对回至少一颗真位点，对不上＝进 ghosts（零幽灵）。 */
function audit(corpus: Array<{ rel: string; prod: string }>, whitelist: WhitelistEntry[]): AuditResult {
  const sites = corpus.flatMap((f) => sitesOf(f.rel, f.prod));
  const violations: string[] = [];
  sites.forEach((s) => {
    if (s.flagged) return;
    if (whitelist.some((w) => w.file === s.rel && s.origin.includes(w.anchor))) return;
    violations.push(`${s.rel}:${s.line} ｜ ${s.origin.trim().slice(0, 100)}`);
  });
  const ghosts = whitelist
    .filter((w) => !sites.some((s) => !s.flagged && s.rel === w.file && s.origin.includes(w.anchor)))
    .map((w) => `${w.file} ｜ anchor=${w.anchor} ｜ reason=${w.reason}`);
  return { sites, violations, ghosts };
}

const ROSTER: unknown = JSON.parse(read('shared/spawnFlags.json'));

describe('AG-H3／卷七十五：spawn 旗语全仓静态尺（「所有子进程 spawn 显式防黑窗」从注释升格为尺）', () => {
  it('① 射程在场＋尺不聋：语料非空；三副旧形状（单行链／隔行消费／起跑即用）全被咬住；带旗语的不误咬', () => {
    expect(CORPUS.length, 'src-tauri 语料读空＝下面每颗普查恒真').toBeGreaterThanOrEqual(17);
    // 三副旧形状＝本仓真实漏网位点的三种脸（agent_oc 的单行链在测试区、这里合成正件咬形状，⛔ 拿生产位点当夹具）。
    const bare = audit([{ rel: 'x.rs', prod: 'let mut c = Command::new("git");\nc.output();' }], []);
    expect(bare.violations.length, '无旗语位点没被咬＝这把尺聋了（命中 0 只是聋，名册 411）').toBe(1);
    const chained = audit([{ rel: 'x.rs', prod: 'let o = Command::new("git").arg("-v").output();' }], []);
    expect(chained.violations.length, '单行链（建起即消费）漏咬').toBe(1);
    const later = audit([{ rel: 'x.rs', prod: 'let mut c = Command::new("node");\nc.arg("x");\nlet mut ch = c.spawn();' }], []);
    expect(later.violations.length, '隔行消费形状漏咬').toBe(1);
    const flagged = audit([{ rel: 'x.rs', prod: 'let mut c = Command::new("node");\nc.creation_flags(0x0800_0000);\nc.spawn();' }], []);
    expect(flagged.violations, '带旗语被误咬＝判法反了').toEqual([]);
    expect(flagged.ghosts, '空白名单长出幽灵').toEqual([]);
  });

  it('② 普查＝0：生产域每颗 spawn 同段压旗语或在白名单在册（黑窗闪驻那族当场点名）', () => {
    const { violations, ghosts } = audit(CORPUS, whitelistOf(ROSTER));
    expect(ghosts, '白名单幽灵条目（对不上任何真位点）：\n' + ghosts.join('\n')).toEqual([]);
    expect(violations, '这些 spawn 没压 CREATE_NO_WINDOW（打包 GUI 壳＝黑窗闪驻）：\n' + violations.join('\n')).toEqual([]);
  });

  it('③ 正件：修点与先例的旗语原文逐颗在场（防②被架空——搬走旗语／改段判法＝这格先红）', () => {
    const agent = stripComments(rustProdDomain(read('src-tauri/src/agent.rs')));
    expect(agent, 'agent.rs：CLI agent（aider/claude/opencode）的 CREATE_NO_WINDOW 被摘——黑窗那族复发').toContain('command.creation_flags(0x0800_0000)');
    const agentOc = stripComments(rustProdDomain(read('src-tauri/src/agent_oc.rs')));
    expect(agentOc, 'agent_oc.rs：node sidecar 的 CREATE_NO_WINDOW 被摘').toContain('creation_flags(0x0800_0000)');
    const agentCp = stripComments(rustProdDomain(read('src-tauri/src/agent_checkpoint.rs')));
    expect(agentCp, 'agent_checkpoint.rs：git 壳的 CREATE_NO_WINDOW 被摘（每颗影子 commit 闪一颗黑窗）').toContain('creation_flags(0x0800_0000)');
    const mcp = stripComments(rustProdDomain(read('src-tauri/src/mcpserver.rs')));
    expect((mcp.match(/creation_flags\(0x0800_0000\)/g) ?? []).length, 'mcpserver.rs：三处先例少了一处（同一句老规矩只守一半复发；R493 §8.4-2 起 run_tests 同压）').toBe(3);
    const mainrs = stripComments(rustProdDomain(read('src-tauri/src/main.rs')));
    expect(mainrs, 'main.rs：project_command 的老先例被摘').toContain('command.creation_flags(0x08000000)');
  });

  it('④ 名册纪律：spawnFlags.json 形状合法·条目三键齐全·reason 非空（违形＝当场抛，⛔ 静默当空表）', () => {
    const wl = whitelistOf(ROSTER);
    expect(Array.isArray(wl), 'whitelist 解析结果不是数组').toBe(true);
    for (const w of wl) {
      expect(w.reason.trim(), `白名单条目 ${w.file} 的 reason 是空的——真豁免才许进册，⛔ 占位`).not.toBe('');
    }
  });

  it('⑤ 白名单机制自证：真豁免（ConPTY 语义）放行·幽灵条目当场红（新尺配一发变异自证，⛔ 首跑全绿就信）', () => {
    const src = [{ rel: 'src-tauri/src/term.rs', prod: 'let mut c = Command::new("conpty-agent");\nc.spawn();' }];
    const wl: WhitelistEntry[] = [{ file: 'src-tauri/src/term.rs', anchor: 'Command::new("conpty-agent")', reason: 'ConPTY 自带伪终端语义，CREATE_NO_WINDOW 会拆它的控制台' }];
    const passed = audit(src, wl);
    expect(passed.violations, '在册豁免没放行＝白名单机制是死的').toEqual([]);
    expect(passed.ghosts, '在册条目被当幽灵＝机制自相矛盾').toEqual([]);
    const ghost = audit(src, [{ file: 'src-tauri/src/term.rs', anchor: 'Command::new("nope")', reason: 'x' }]);
    expect(ghost.ghosts.length, '幽灵条目（对不上任何位点）没被点名＝名册会烂').toBe(1);
    expect(ghost.violations.length, '真位点没豁免却连 violations 都不进＝两头漏').toBe(1);
  });
});
