/**
 * R265／#161 的可机检半边：活档与源码注释里用反引号写的「档名」指针（可带 `::符号`），那颗档必须真在仓库里。
 *  ①射程名册自证・②五档下落各有颗数（抽取静默停止匹配时这里先红，⛔ 交一句"零悬空"）
 *  ③生产语料零悬空・④符号指针念得到・⑤正件（真档真符号过同一把尺）
 *  ⑥反件（假档名／假符号各红一颗，且红名里点名那颗坏东西）・⑦豁免不落空
 *  ⑧行号那一维⛔ 越档尾（R266 补上 #183 的前半）・⑨那一维自己的正反件。
 *  ⑩库外那一维（R277 落 #183 的口径：解析⛔ 到的行号指针逐颗要由名册点名"住在哪个仓／哪颗依赖"，两向差集＋正反件）
 *  ⑪同名多颗那一维（R277：末段有两颗以上＝必须带目录前缀指认，⛔ 让读者猜是哪一颗）。
 *  ⑫行长闸非空转（超长夹具行整行跳过匹配，防裸正则二次方回溯；被跳的档要点名）。
 * 名册＝`shared/docPointers.json`（`_口径` 说清五档解析，`_射程` 说清⛔ 吃哪一族）。
 * ⚠ 本文件自己⛔ 许出现「反引号＋ASCII 档名」或「档名＋行号」的形状——它住在被治语料里；反件串一律由 B 拼出来（名册 993／995 那一族：守卫查的串进了正文＝恒过）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, basename, extname, sep } from 'node:path';

const REPO = join(__dirname, '..', '..');
const ROSTER = JSON.parse(readFileSync(join(REPO, 'shared', 'docPointers.json'), 'utf8')) as {
  liveDocs: string[]; codeDirs: string[]; skipDirs: string[];
  exemptNames: Array<{ name: string; why: string }>;
  exemptPrefixes: Array<{ prefix: string; why: string }>;
  outsideRefs: Array<{ label: string; names: string[]; where: string; why: string }>;
};
const SKIP = new Set(ROSTER.skipDirs);
const IDX_EXT = new Set(['.ts', '.tsx', '.rs', '.cjs', '.mjs', '.json', '.md']);

/** 仓库索引：⛔ 跳所有 `.` 开头目录（`.vscode/` 里确有真档），只按 `skipDirs` 点名跳 */
function walk(rel: string, acc: string[]): void {
  const abs = join(REPO, rel);
  if (!existsSync(abs)) return;
  if (statSync(abs).isDirectory()) {
    if (rel !== '' && SKIP.has(basename(abs))) return;
    for (const e of readdirSync(abs, { withFileTypes: true })) walk(join(rel, e.name), acc);
  } else if (IDX_EXT.has(extname(abs))) acc.push(rel.split(sep).join('/'));
}

const INDEX: string[] = [];
walk('', INDEX);
const indexSet = new Set(INDEX);
const byBase = new Map<string, string[]>();
for (const f of INDEX) byBase.set(basename(f), [...(byBase.get(basename(f)) ?? []), f]);

/** 甲档的出处：仓库代码里的字面串，只认「裸档名」与「点开头相对名」两种运行时形状 */
const BARE_RE = /^[A-Za-z0-9_.-]+\.[A-Za-z]{2,5}$/;
const DOTTED_RE = /^\.[A-Za-z0-9._-]+\/[A-Za-z0-9_.\-/]+$/;
const literals = new Set<string>();
for (const f of INDEX.filter((x) => !x.endsWith('.md'))) {
  const src = readFileSync(join(REPO, f), 'utf8');
  for (const m of src.matchAll(/["'`]([^"'`\n]{2,120})["'`]/g)) {
    const s = m[1].replace(/^\.\//, '');
    if (BARE_RE.test(s)) literals.add(basename(s));
    if (DOTTED_RE.test(s)) literals.add(s);
  }
}

/** 被治语料：`codeDirs` 整目录＋`liveDocs` 逐颗点名 */
const CORPUS: string[] = [];
for (const d of ROSTER.codeDirs) walk(d, CORPUS);
for (const f of ROSTER.liveDocs) if (indexSet.has(f) && !CORPUS.includes(f)) CORPUS.push(f);

const stripFences = (s: string): string => s.replace(/^```[\s\S]*?^```/gm, '');
const POINTER = /`([A-Za-z0-9_.\-/\\]+\.(?:ts|tsx|rs|cjs|mjs|json|md))((?:::[A-Za-z0-9_]+)*)`/g;
/** 行号指针那一族（R266）：反引号内或裸写的 `档名:行号`／`档名#L行号`，只问"那颗档有没有那么长" */
const LINE_PTR = /([A-Za-z0-9_.\-/\\]+\.(?:ts|tsx|rs|cjs|mjs|json|md))[:#]L?(\d+)/g;

/** 行长闸：超长夹具行（如 2MB 写帽样本那一颗单行）参与裸正则匹配会引发二次方回溯（全量实测挂死 25 分钟+）——
 *  超过阈值的行整行跳过不做指针匹配；⛔ 静默跳过＝谁被闸住了要点名，由 ⑫ 钉住。 */
const LONG_LINE = 4096;
const LONG_SKIPPED = new Set<string>();

type Kind = 'exact' | 'base' | 'literal' | 'nameExempt' | 'prefixExempt' | 'dangling';
type Row = { site: string; raw: string; base: string; kind: Kind; resolved?: string; missSym?: string[] };
type LineRow = { site: string; base: string; line: number; total?: number; verdict: 'ok' | 'past' | 'unresolved' };

/** 一颗档的行数（`\r\n`／`\n`／孤 `\r` 三族都算行尾，与行号指针的"给人读的那一行"同口径） */
function lineCount(rel: string): number {
  return readFileSync(join(REPO, rel), 'utf8').split(/\r\n|\r|\n/).length;
}

/** 那颗相对名解析到哪颗真身（①精确相对名 ②末段唯一；两种都算"敢替它作保"，其余＝⛔ 判这一维） */
function resolveSingle(base: string): string | undefined {
  if (indexSet.has(base)) return base;
  const same = byBase.get(basename(base)) ?? [];
  return same.length === 1 ? same[0] : undefined;
}

function scanLines(text: string, site: string): LineRow[] {
  const body = stripFences(text);
  const rows: LineRow[] = [];
  for (const ln of body.split(/\r\n|\r|\n/)) {
    if (ln.length > LONG_LINE) { LONG_SKIPPED.add(site); continue; }
    for (const m of ln.matchAll(LINE_PTR)) {
      const base = m[1].replace(/\\/g, '/').replace(/^\.\//, '');
      const line = Number(m[2]);
      const resolved = resolveSingle(base);
      if (!resolved) { rows.push({ site, base, line, verdict: 'unresolved' }); continue; }
      const total = lineCount(resolved);
      rows.push({ site, base, line, total, verdict: line <= total ? 'ok' : 'past' });
    }
  }
  return rows;
}

/** 一颗语料档 → 它每个反引号指针的下落（五档解析＋符号那一维） */
function scan(text: string, site: string): Row[] {
  const body = stripFences(text);
  const rows: Row[] = [];
  const ms: RegExpExecArray[] = [];
  for (const ln of body.split(/\r\n|\r|\n/)) {
    if (ln.length > LONG_LINE) { LONG_SKIPPED.add(site); continue; }
    for (const m of ln.matchAll(POINTER)) ms.push(m);
  }
  for (const m of ms) {
    const base = m[1].replace(/\\/g, '/').replace(/^\.\//, '');
    const syms = m[2].split('::').filter(Boolean);
    let kind: Kind;
    let resolved: string | undefined;
    if (indexSet.has(base)) { kind = 'exact'; resolved = base; }
    else {
      const same = byBase.get(basename(base)) ?? [];
      if (same.length === 1) { kind = 'base'; resolved = same[0]; }                  // 唯一同名＝敢替它作保，符号那一维照核
      else if (same.length >= 2) { kind = 'base'; }                                  // 同名多颗：在场，但⛔ 指认是哪一颗（那一维→#183）
      else if (literals.has(base) && (!base.includes('/') || base.startsWith('.'))) kind = 'literal';
      else if (ROSTER.exemptNames.some((e) => e.name === base)) kind = 'nameExempt';
      else if (ROSTER.exemptPrefixes.some((e) => base.startsWith(e.prefix))) kind = 'prefixExempt';
      else kind = 'dangling';
    }
    const row: Row = { site, raw: base + m[2], base, kind, resolved };
    if (resolved && syms.length > 0) {
      const t = readFileSync(join(REPO, resolved), 'utf8');
      const miss = syms.filter((s) => new RegExp(`\\b${s}\\b`).test(t) === false);
      if (miss.length > 0) row.missSym = miss;
    }
    rows.push(row);
  }
  return rows;
}

const PRODUCTION = CORPUS.flatMap((f) => scan(readFileSync(join(REPO, f), 'utf8'), f));
const LINE_ROWS = CORPUS.flatMap((f) => scanLines(readFileSync(join(REPO, f), 'utf8'), f));
const BASES = PRODUCTION.map((r) => r.base);
const B = String.fromCharCode(96);                                                  // 反引号：本文件⛔ 许把它写在 ASCII 档名旁边

describe('R265／#161 半边：活档的档名指针必须指到真在仓库里的东西（名册＝shared/docPointers.json）', () => {
  it('①射程自证：liveDocs／codeDirs 逐颗在盘，索引・语料・抽出的指针都⛔ 空转（扫不到＝尺瞎，⛔ 读成绿）', () => {
    for (const f of ROSTER.liveDocs) expect(indexSet.has(f), `门面名册过期：${f} 不在盘上（换档或摘这颗）`).toBe(true);
    for (const d of ROSTER.codeDirs) expect(existsSync(join(REPO, d)), `扫描目录缺席：${d}`).toBe(true);
    expect(INDEX.length, '仓库索引颗数').toBeGreaterThan(100);
    expect(CORPUS.length, '被治语料颗数').toBeGreaterThan(50);
    expect(PRODUCTION.length, '抽出的指针颗数').toBeGreaterThan(100);
  });

  it('②五档解析各有下落：某档归零＝那颗形状的出处被搬走，尺要跟着改而⛔ 静默变绿', () => {
    const kinds: Kind[] = ['exact', 'base', 'literal', 'nameExempt', 'prefixExempt'];
    for (const k of kinds) {
      expect(PRODUCTION.filter((r) => r.kind === k).length, `${k} 档命中颗数`).toBeGreaterThan(0);
    }
    expect(PRODUCTION.filter((r) => r.raw.includes('::')).length, '带符号的指针颗数（④靠它，⛔ 空跑）').toBeGreaterThan(50);
  });

  it('③生产语料零悬空：那颗档名要么在仓库里，要么由名册点名豁免并写了 why', () => {
    const bad = PRODUCTION.filter((r) => r.kind === 'dangling').map((r) => `${r.site}  →  ${r.raw}`);
    expect(bad, `这些反引号指针指到⛔ 在场的档：\n${bad.join('\n')}`).toEqual([]);
  });

  it('④符号指针：那颗符号必须在其所指档里念得到（改名／漂到别的档＝这里红）', () => {
    const bad = PRODUCTION.filter((r) => r.missSym).map((r) => `${r.site}  →  ${r.raw}（⛔ 念到 ${r.missSym?.join('/')}）`);
    expect(bad, `符号指针落空：\n${bad.join('\n')}`).toEqual([]);
  });

  it('⑤正件：真档＋真符号过同一把尺＝逐颗解析到位（两颗都从仓库现读，⛔ 抄字面串）', () => {
    const realFile = 'shared/hostConfig.ts';
    const realSymbol = 'foldVVSettings';
    expect(indexSet.has(realFile), `正件档⛔ 在场：${realFile}`).toBe(true);
    expect(readFileSync(join(REPO, realFile), 'utf8')).toContain(realSymbol);
    const rows = scan(`主人＝${B}${realFile}${B}；判定住在 ${B}${realFile}::${realSymbol}${B}。`, '正件');
    expect(rows.map((r) => r.kind), '正件两颗都该解析为在场').toEqual(['exact', 'exact']);
    expect(rows[1].missSym, '正件⛔ 许被误判成符号落空').toBeUndefined();
  });

  it('⑥反件：假档名与假符号各红一颗，且红名里点名那颗坏东西（⛔ 只报"有悬空"）', () => {
    const fakeName = ['shared', 'vv-this-file-never-existed.ts'].join('/');
    const fake = scan(`契约住在 ${B}${fakeName}${B}。`, '反件');
    expect(fake.length).toBe(1);
    expect(fake[0].kind).toBe('dangling');
    expect(fake[0].base).toBe(fakeName);
    const fakeSym = scan(`判定住在 ${B}shared/hostConfig.ts::foldVVSettingsButRenamed${B}。`, '反件');
    expect(fakeSym[0].resolved, '那颗档该解析到，否则符号那一维⛔ 被测到').toBe('shared/hostConfig.ts');
    expect(fakeSym[0].missSym, '假符号必须逐颗点名').toEqual(['foldVVSettingsButRenamed']);
  });

  it('⑦豁免不落空：每颗豁免点的名必须真在语料里被念到，且⛔ 一颗带空 why（死豁免＝偷偷放宽）', () => {
    for (const e of ROSTER.exemptNames) {
      expect(BASES, `豁免这颗⛔ 被语料念到（那颗档已回到仓库／那句话已改口＝摘掉它）：${e.name}`).toContain(e.name);
      expect(e.why.trim().length, `${e.name} 要带 why`).toBeGreaterThan(4);
    }
    for (const e of ROSTER.exemptPrefixes) {
      expect(BASES.some((b) => b.startsWith(e.prefix)), `豁免前缀⛔ 被语料念到：${e.prefix}`).toBe(true);
      expect(e.why.trim().length, `${e.prefix} 要带 why`).toBeGreaterThan(4);
    }
  });

  it('⑧行号指针那一维（R266）：解析到唯一真身的那批，那颗行号必须⛔ 超出档长', () => {
    const judged = LINE_ROWS.filter((r) => r.verdict !== 'unresolved');
    expect(judged.length, '解析到真身的行号指针颗数（⛔ 为空＝这一维在尺外空跑，名册 996）').toBeGreaterThan(50);
    const bad = judged.filter((r) => r.verdict === 'past')
      .map((r) => `${r.site}  指 ${r.base}:${r.line} 而那颗档共 ${r.total} 行`);
    expect(bad, `行号越界（指针漂到档尾之外）：\n${bad.join('\n')}`).toEqual([]);
  });

  it('⑨行号那一维的正反件：末行合法・越界一颗红・解析⛔ 到的那颗留给 #183', () => {
    const rel = 'shared/docPointers.json';
    const total = lineCount(rel);
    expect(total, '正件那颗档的行数').toBeGreaterThan(10);
    expect(scanLines(`${B}${rel}:${total}${B}`, '正件')[0].verdict, '指到最后一行＝合法').toBe('ok');
    const over = scanLines(`${rel}:${total + 99}`, '反件')[0];                       // 裸写（无围栏）那一形也要吃到
    expect(over.verdict, '越界那颗必须红，而⛔ 被"解析不到"吞掉').toBe('past');
    expect(over.line, '红名里要点名那颗行号').toBe(total + 99);
    const depPtr = `${B}some/dep-that-never-resolves.ts:${'12'}${B}`;   // ⚠ 行号那颗数字写成 `${'12'}`：本档住在被治语料里，字面 `:12` 会被 ⑩ 数成一颗未登记的库外指针（名册 993 那一族＝守卫/反件串自己进了射程）
    expect(scanLines(depPtr, '外部')[0].verdict, '解析⛔ 到＝⛔ 判这一维').toBe('unresolved');
  });

  it('⑩库外那一维（R277／#183）：解析⛔ 到的行号指针，每颗都要由名册点名它住在哪个仓／哪颗依赖（两向差集）', () => {
    // 口径＝「库外档名怎么认」：仓库索引里⛔ 有那颗名字（连末段都没有）⇒ 它指的是外部那一份源码，
    //   必须逐颗归进名册一行，那一行要说出**住在哪**（哪个包／哪个仓）。⛔ 让读者自己猜"core.ts 是谁家的"。
    const outside = LINE_ROWS.filter((r) => r.verdict === 'unresolved' && !(byBase.get(basename(r.base)) ?? []).length);
    const declared = new Set<string>();
    for (const row of ROSTER.outsideRefs) for (const n of row.names) declared.add(n);
    const gap = (rows: Array<{ base: string }>) => [...new Set(rows.filter((r) => !declared.has(r.base)).map((r) => r.base))];
    expect(outside.length, '库外行号指针一颗都抽不到＝被治语料换了形状，这把尺瞎了（名册 996）').toBeGreaterThan(5);
    expect(gap(outside), `这些库外指针没点名住在哪颗依赖／哪个仓：\n${gap(outside).join('\n')}`).toEqual([]);
    const seen = new Set(outside.map((r) => r.base));
    const dead = ROSTER.outsideRefs.flatMap((row) => row.names).filter((n) => !seen.has(n));
    expect(dead, `名册这些库外条目在语料里没人念＝偷偷放宽／搬家漏改（名册 735）：\n${dead.join('\n')}`).toEqual([]);
    for (const row of ROSTER.outsideRefs) {
      expect((row.where ?? '').trim().length, `「${row.label}」⛔ 说住在哪＝在册⛔ 可达`).toBeGreaterThan(3);
      expect((row.why ?? '').trim().length, `「${row.label}」⛔ 说为什么⛔ 在仓库里`).toBeGreaterThan(3);
      expect(row.names.length, `「${row.label}」那颗名册一行⛔ 有名字`).toBeGreaterThan(0);
    }
    // 反件（⛔ 恒真＝名册 411）：一颗未登记的库外名必须让 gap 非空
    expect(gap([...outside, { base: `not/registered-${'x'}.mdjs` }]).length, '反件：多一颗未登记的库外名，gap 必须跟着长').toBe(gap(outside).length + 1);
  });

  it('⑪同名多颗那一维（R277／#183）：行号指针⛔ 许停在"末段有两颗以上"那一档＝必须带目录前缀指认', () => {
    const ambiguous = LINE_ROWS.filter((r) => r.verdict === 'unresolved' && (byBase.get(basename(r.base)) ?? []).length >= 2);
    const bad = [...new Set(ambiguous.map((r) => `${r.base}（候选 ${(byBase.get(basename(r.base)) ?? []).join(' , ')}）`))];
    expect(bad, `这些行号指针只写末段，读者认不出是哪一颗（指认落点＝带目录前缀的精确名）：\n${bad.join('\n')}`).toEqual([]);
  });

  it('⑫行长闸非空转：那颗超长夹具行必须被闸住（⛔ 有人把"跳过"读成"没扫"＝被跳的档逐颗点名在这里）', () => {
    expect([...LONG_SKIPPED], '被行长闸跳过的档必须点名现在真在场的那颗超长行夹具').toContain('shared/twoShellFailureFaces.json');
  });
});
