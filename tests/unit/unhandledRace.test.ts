/**
 * R313／#196：`unhandledRejection` 那一族第一次有**⛔ 靠名字**的普查尺。
 *
 * 病根（R298 现读实况）：`probeRollback` 把两颗 git 的 promise **先创建、later 才 await**，创建时只交成功分支
 * ＝第二颗在「还没人接」的那一拍拒 ⇒ 进程级 `unhandledRejection`（那次以 rc=1 而 887 颗全过露过脸）。
 * R298 修了那一颗并配了结构判据，但**那把筛子按变量名形状找**（「const 某名 + P」）＝天生越权（名册 1088），
 * 只能证「全仓我只点名了这一颗」。本档收的是那笔欠账：判据吃 **AST 结构**，⛔ 吃名字。
 *
 * 判据（三条同时为真才算这一族）：
 *   ① 一颗 `const/let <标识符> = <创建式>`，且**同一个文件里在它之后**出现 `await <那颗名>`（＝存在无主窗口）；
 *   ② 创建式里 `.then(...)` 只交了一颗参数（没交失败分支），或创建式是**同文件声明的 `async` 函数**的调用；
 *   ③ 整条链上⛔ `.catch`／⛔ `.finally` 兜过（兜过＝失败有人接，合规）。
 * 射程外照实报：callee ⛔ 住在同一颗档里（跨文件调用判不出 async 与否）时，本尺⛔ 静默跳过，而是**交进
 * `射程外` 那列并断言它为空**——哪天冒出来就红，⛔ 让这一族躲在「判不出＝当没事」。
 */
import { describe, it, expect } from 'vitest';
import * as ts from 'typescript';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const REPO = resolve(__dirname, '..', '..');
const SKIP_DIR = new Set(['node_modules', '.tmpbuild', 'dist', 'out', 'test-real']);

const corpusFiles = (dir: string): string[] => {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { if (!SKIP_DIR.has(n)) out.push(...corpusFiles(p)); }
    else if (n.endsWith('.ts') && !n.endsWith('.d.ts') && !n.endsWith('.test.ts')) out.push(p);
  }
  return out;
};

/** 一颗创建式里：有没有「`.then` 只交一个参数」？失败有没有被兜过（`.catch`／`.finally`／某一颗 `.then(f, g)`）？ */
function chainShape(node: ts.Node, sf: ts.SourceFile): { bareThen: boolean; handled: boolean } {
  let bareThen = false, handled = false;
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const m = n.expression.name.text;
      if (m === 'then' && n.arguments.length < 2) bareThen = true;
      // ⚠ `.then(成, 败)` 也算兜过：本仓 R298 那颗修法用的就是这颗形状（不认它＝把合规的那副判成本族，
      //    还会让「跨文件 callee 判不出」那一列吞掉它——第一版就是这么误归的）。
      if (m === 'catch' || m === 'finally' || (m === 'then' && n.arguments.length >= 2)) handled = true;
    }
    n.getChildren(sf).forEach(visit);
  };
  visit(node);   // ⚠ 创建式**自己**也要过一次（只从 children 下探＝最外层那颗 `.then` 永远看不到，第一版就是这么聋的）
  return { bareThen, handled };
}

function asyncNames(sf: ts.SourceFile): Set<string> {
  const set = new Set<string>();
  const visit = (n: ts.Node) => {
    if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.modifiers
      && n.modifiers.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) {
      // `MethodDeclaration.name` 是 `PropertyName`（可以是计算名），只有 `Identifier` 才有 `.text`＝类型层逼我显式认这一维
      const nm = n.name && ts.isIdentifier(n.name) ? n.name.text : '';
      if (nm) set.add(nm);
    }
    n.getChildren(sf).forEach(visit);
  };
  sf.getChildren().forEach(visit);
  return set;
}

/** 一颗档里所有 `await <表达式>` 的位置（**先一次扫完**再按名查；逐颗变量再全档下探＝第一版把这格拖到超时） */
function awaitPositions(sf: ts.SourceFile): Map<string, number[]> {
  const m = new Map<string, number[]>();
  const visit = (n: ts.Node) => {
    if (ts.isAwaitExpression(n)) {
      const t = n.expression.getText(sf).trim();
      if (!m.has(t)) m.set(t, []);
      m.get(t)!.push(n.getStart(sf));
    }
    n.getChildren(sf).forEach(visit);
  };
  sf.getChildren().forEach(visit);
  return m;
}

/** 只认语句表里的紧邻下一句；getChildren 的 token/语法节点顺序⛔ 冒充兄弟句。 */
function immediateCatchHandles(
  declaration: ts.VariableDeclaration,
  name: string,
  firstLaterAwait: number,
): boolean {
  const declarationList = declaration.parent;
  const statement = declarationList.parent;
  if (!ts.isVariableStatement(statement) || statement.declarationList !== declarationList
    || statement.declarationList.declarations.length !== 1) return false;
  const parent = statement.parent;
  const statements = ts.isSourceFile(parent) || ts.isBlock(parent) || ts.isModuleBlock(parent)
    || ts.isCaseClause(parent) || ts.isDefaultClause(parent)
    ? parent.statements : undefined;
  if (!statements) return false;
  const index = statements.indexOf(statement);
  const next = index >= 0 ? statements[index + 1] : undefined;
  if (!next || !ts.isExpressionStatement(next) || !ts.isVoidExpression(next.expression)) return false;
  const call = next.expression.expression;
  return ts.isCallExpression(call)
    && call.arguments.length === 1
    && ts.isPropertyAccessExpression(call.expression)
    && call.expression.name.text === 'catch'
    && ts.isIdentifier(call.expression.expression)
    && call.expression.expression.text === name
    && next.getEnd() < firstLaterAwait;
}

type Row = { where: string; why: string };
function census(src: string, tag: string): { hits: Row[]; outOfScope: Row[] } {
  const sf = ts.createSourceFile(tag, src, ts.ScriptTarget.Latest, true);
  const aSet = asyncNames(sf);
  const awaits = awaitPositions(sf);
  const hits: Row[] = [], outOfScope: Row[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && n.initializer && ts.isIdentifier(n.name)) {
      const name = n.name.text, init = n.initializer, pos = n.getStart(sf);
      const line = sf.getLineAndCharacterOfPosition(pos).line + 1;
      const laterAwaits = (awaits.get(name) ?? []).filter((p) => p > n.getEnd());
      const firstLaterAwait = laterAwaits.length === 0 ? undefined : Math.min(...laterAwaits);
      if (firstLaterAwait !== undefined) {
        const sh = chainShape(init, sf);
        const separateCatchHandled = immediateCatchHandles(n, name, firstLaterAwait);
        if (!sh.handled && !separateCatchHandled && sh.bareThen) hits.push({ where: `${tag}:${name}@${line}`, why: '创建时 `.then` 只交成功分支・之后才 await' });
        else if (!sh.handled && !separateCatchHandled && !sh.bareThen && ts.isCallExpression(init)) {
          const callee = ts.isPropertyAccessExpression(init.expression) ? init.expression.name.text
            : ts.isIdentifier(init.expression) ? init.expression.text : '';
          if (aSet.has(callee)) hits.push({ where: `${tag}:${name}@${line}`, why: `由同文件 async 函数 ${callee}() 创建・创建时⛔ 失败分支・之后才 await` });
          else if (callee) outOfScope.push({ where: `${tag}:${name}@${line}`, why: `callee ${callee}() ⛔ 住在这颗档里＝async 与否判不出` });
        }
      }
    }
    n.getChildren(sf).forEach(visit);
  };
  sf.getChildren().forEach(visit);
  return { hits, outOfScope };
}

// ── 六颗夹具：坏形必被抓住（正件），合规形⛔ 许被误报（反件）──
const FIX_BAD = `
async function runGit(a: string[]) { return 1; }
async function probeRollback() {
  const headP = runGit(['rev-parse', 'HEAD']).then((o) => String(o).trim());
  const dirtyP = runGit(['status', '--porcelain']).then((o) => String(o).length);
  const head = await headP;
  const dirty = await dirtyP;
  return head + dirty;
}`;
const FIX_OK_CHAIN = `
async function runGit(a: string[]) { return 1; }
async function probeRollback() {
  const headP = runGit(['rev-parse', 'HEAD']).then((o) => String(o).trim(), () => '');
  const dirtyP = runGit(['status', '--porcelain']).then((o) => String(o).length).catch(() => 0);
  const head = await headP;
  const dirty = await dirtyP;
  return head + dirty;
}`;
const FIX_OK_INLINE = `
async function runGit(a: string[]) { return 1; }
async function probeRollback() {
  const head = await runGit(['rev-parse', 'HEAD']);
  return head;
}`;
const FIX_OK_SEPARATE_CATCH = `
async function runGit(a: string[]) { return 1; }
async function probeRollback() {
  const headP = runGit(['rev-parse', 'HEAD']);
  void headP.catch(() => '');
  const head = await headP;
  return head;
}`;
const FIX_BAD_LATE_CATCH = `
async function runGit(a: string[]) { return 1; }
async function probeRollback() {
  const headP = runGit(['rev-parse', 'HEAD']);
  const head = await headP;
  void headP.catch(() => '');
  return head;
}`;
const FIX_BAD_SEPARATED_CATCH = `
async function runGit(a: string[]) { return 1; }
async function probeRollback() {
  const headP = runGit(['rev-parse', 'HEAD']);
  const marker = 1;
  void headP.catch(() => '');
  const head = await headP;
  return head + marker;
}`;

describe('R313／#196：promise「先创建、后才 await」而无失败分支＝unhandledRejection 那一族的 AST 普查', () => {
  it('① 正件：R298 那副老写法喂给本判据，两颗都要被抓住（缺这一格＝下面的零命中⛔ 是证据）', () => {
    const r = census(FIX_BAD, 'fixture-bad');
    expect(r.hits.map((h) => h.why), '正件一颗都没抓到＝判据聋了，整跑读数作废').toHaveLength(2);
    expect(r.hits.every((h) => /headP|dirtyP/.test(h.where)), `正件抓错了对象：${JSON.stringify(r.hits)}`).toBe(true);
  });

  it('② 反件：两种合规形（链上兜过失败／创建即 await）⛔ 许被报成这一族', () => {
    const a = census(FIX_OK_CHAIN, 'fixture-ok-chain');
    const b = census(FIX_OK_INLINE, 'fixture-ok-inline');
    expect(a.hits, `就地把成功与失败一起接的那副被误报了：${JSON.stringify(a.hits)}`).toEqual([]);
    expect(b.hits, `创建即 await（压根没无主窗口）被误报了：${JSON.stringify(b.hits)}`).toEqual([]);
  });

  it('③ 独立 catch：紧邻且在首个 await 前才兜住；晚兜或夹了别句都仍算无主窗口', () => {
    const safe = census(FIX_OK_SEPARATE_CATCH, 'fixture-ok-separate-catch');
    const late = census(FIX_BAD_LATE_CATCH, 'fixture-bad-late-catch');
    const separated = census(FIX_BAD_SEPARATED_CATCH, 'fixture-bad-separated-catch');
    expect(safe.hits, `await 前紧邻 catch 被误报：${JSON.stringify(safe)}`).toEqual([]);
    expect(safe.outOfScope, `await 前紧邻 catch 仍被推去射程外：${JSON.stringify(safe)}`).toEqual([]);
    expect(late.hits, '首个 await 之后才 catch＝拒绝早已发生').toHaveLength(1);
    expect(late.hits[0]?.where).toContain('headP');
    expect(separated.hits, 'catch 前夹了无关语句＝不再是创建点紧邻兜底').toHaveLength(1);
    expect(separated.hits[0]?.where).toContain('headP');
  });

  it('④ 全仓普查：这一族现在⛔ 有别处在场；判不出的也⛔ 许静默跳过（要红要登记）', { timeout: 30000 }, () => {
    const files: string[] = [];
    for (const d of ['extension/src', 'src']) files.push(...corpusFiles(join(REPO, d)));
    expect(files.length, '语料为空＝这两条扫路都⛔ 通，本格⛔ 是证据').toBeGreaterThan(50);
    const hits: Row[] = [], outOfScope: Row[] = [];
    for (const f of files) {
      const r = census(readFileSync(f, 'utf8'), relative(REPO, f).replace(/\\/g, '/'));
      hits.push(...r.hits); outOfScope.push(...r.outOfScope);
    }
    expect(hits, `同一副写法在别处又出现了（R298 那一颗之外的新成员）：${JSON.stringify(hits)}`).toEqual([]);
    expect(outOfScope, `这批样本判不出 callee 是不是 async（跨文件）＝本尺射程外，要么改进判据要么在名册里点名放行，⛔ 静默跳过：${JSON.stringify(outOfScope.slice(0, 6))}`).toEqual([]);
  });

  it('⑤ R298 那颗修好的落点照旧在场（防"那颗档被搬走而普查悄悄失去靶"）', () => {
    const src = readFileSync(join(REPO, 'extension/src/toolsShell.ts'), 'utf8');
    expect(src, 'probeRollback 不在那颗档里＝同批改指它的所有针（名册 735）').toContain('function probeRollback');
    expect(src, '两颗 git 又回到"只交成功分支"那副＝R298 那记修复被摘掉了').toContain('.then');
    const r = census(src, 'extension/src/toolsShell.ts');
    expect(r.hits, `那颗修好的落点被判成本族：${JSON.stringify(r.hits)}`).toEqual([]);
  });
});
