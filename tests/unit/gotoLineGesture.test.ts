/**
 * UI 拉齐批 B39 闸：快开「:行号」手势——
 *  ① parseLineQuery（':42'→line／'名:42'→fileLine／:行:列两形／0、负、带字母、裸冒号、尾冒号＝null）；
 *  ② CommandPalette 接线钉（手势分支 files 模专属／合成跳行项＝revealInFocus 臂／fileLine 走 prop 臂／
 *     prop 缺席退回常轨⛔ 摆假项）；
 *  ③ IdeShell 落锤钉（recordMru 同账／jumpToHit 同颗／.djs 只开不落）＋en 键。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseLineQuery, parseSymbolQuery, parseWorkspaceSymbolQuery } from '../../src/app/quickOpen';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('B39 ①：parseLineQuery', () => {
  it("':42'→当前文件跳行；':42:7'→带列", () => {
    expect(parseLineQuery(':42')).toEqual({ kind: 'line', line: 42 });
    expect(parseLineQuery(':42:7')).toEqual({ kind: 'line', line: 42, column: 7 });
  });
  it("'名:42'→fileLine（名段原样交模糊）；'a/b/c.v:3' 也行", () => {
    expect(parseLineQuery('uart_tx.v:42')).toEqual({ kind: 'fileLine', query: 'uart_tx.v', line: 42 });
    expect(parseLineQuery('a/b/c.v:3:9')).toEqual({ kind: 'fileLine', query: 'a/b/c.v', line: 3, column: 9 });
  });
  it('非手势＝null（0/负/带字母/裸冒号/尾冒号/纯名）', () => {
    expect(parseLineQuery(':0')).toBeNull();
    expect(parseLineQuery(':abc')).toBeNull();
    expect(parseLineQuery(':')).toBeNull();
    expect(parseLineQuery('foo:')).toBeNull();
    expect(parseLineQuery('foo')).toBeNull();
    expect(parseLineQuery('foo:0')).toBeNull();
    expect(parseLineQuery('foo:2x')).toBeNull();
    expect(parseLineQuery(':2:0')).toBeNull();
    expect(parseLineQuery('')).toBeNull();
  });
});

describe('B39 ②：CommandPalette 接线钉', () => {
  const cp = readFile('src/app/CommandPalette.tsx');
  it('手势判定吃 parseLineQuery＋files 模专属', () => {
    // R667tb：quickOpen 导入后来扩了 pagedIndex（快开翻页），整串按顺序咬必红；
    // 改为「同一 import 里这几颗必须都在」，不锁顺序、不锁新增项。
    const importLine = cp.split('\n').find((l) => l.includes("from './quickOpen'")) ?? '';
    for (const sym of ['QUICKOPEN_DEBOUNCE_MS', 'QUICKOPEN_RENDER_CAP', 'rankQuickOpenItemsDetailed', 'parseLineQuery', 'parseSymbolQuery', 'parseWorkspaceSymbolQuery', 'parseCommandQuery']) {
      expect(importLine, `quickOpen 导入缺 ${sym}`).toContain(sym);
    }
    expect(cp).toContain("const lineQuery = props.mode === 'files' ? parseLineQuery(settled) : null;");
  });
  it("':N' 合成跳行项＝revealInFocus 臂＋无格照实说（gotoLine 同族措辞）", () => {
    expect(cp).toContain('revealInFocus(lineQuery.line, lineQuery.column)');
    expect(cp).toContain("showNotice(t('没有可跳转的活动源码格。'), { severity: 'warn' });");
    expect(cp).toContain("group: t('转到行'),");
  });
  it('fileLine＝prop 臂落锤＋脸上说破落点；prop 缺席退回常轨（⛔ 摆假项）', () => {
    expect(cp).toContain('props.onOpenFileLine!(it.title, lineQuery.line, lineQuery.column);');
    expect(cp).toContain('title: `${it.title}:${lineQuery.line}`');
    expect(cp).toContain('onOpenFileLine?: (rel: string, line: number, column?: number) => void;');
  });
});

describe('B39 ③：IdeShell 落锤钉＋en 键', () => {
  it('recordMru 同账＋jumpToHit 同颗（⛔ 第二套开格链）＋.djs 只开不落', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("recordMru('file:' + rel);");
    expect(shell).toContain("jumpToHit(rel, line, column ?? 1);");
    expect(shell).toContain("if (/\\.djs$/i.test(rel)) { requestIdeOpen({ kind: 'doc', path: rel, name: rel }); return; }");
  });
  it('en 键在场', () => {
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'转到行': 'Go to Line',");
    expect(en).toContain("'转到第 {line} 行': 'Go to line {line}',");
    expect(en).toContain("'转到第 {line} 行第 {column} 列':");
  });
});

describe('B53 ④：「@符号」手势', () => {
  it('parseSymbolQuery：@名→过滤／@光杆→全列／非手势与 @@ 乱写＝null（⛔ 猜）', () => {
    expect(parseSymbolQuery('@uart')).toEqual({ kind: 'symbol', query: 'uart' });
    expect(parseSymbolQuery('@')).toEqual({ kind: 'symbol', query: '' });
    expect(parseSymbolQuery('  @  ')).toEqual({ kind: 'symbol', query: '' });
    expect(parseSymbolQuery('uart')).toBeNull();
    expect(parseSymbolQuery('@@x')).toBeNull();
    expect(parseSymbolQuery(':42')).toBeNull();   // 与 ''':行号''' 首字符互斥
  });
  it('CommandPalette 接线钉：files 模专属＋清单源＝当前格大纲 memo（⛔ 再写解析）＋落锤同一颗臂＋行号说破＋分组优先序', () => {
    const cp = readFile('src/app/CommandPalette.tsx');
    expect(cp).toContain("const symbolQuery = props.mode === 'files' ? parseSymbolQuery(settled) : null;");
    expect(cp).toContain('outlineRowsMemo(doc.path, doc.version, doc.text)');
    expect(cp).toContain('revealInFocus(s.line)');
    expect(cp).toContain('title: `${s.name}:${s.line}`,');
    expect(cp).toContain("group: t('当前文件符号'),");
    expect(cp).toContain('groupPaletteItems(wsItems ?? symbolItems ?? lineItems ?? cmdItems ?? unified)');
  });
  it('无活动格＝空清单吃诚实空脸（⛔ 摆假项）＋en 键', () => {
    const cp = readFile('src/app/CommandPalette.tsx');
    expect(cp).toContain('if (!doc) return { items: [] as PaletteItem[], total: 0 };');
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'当前文件符号': 'Symbols (Current File)',");
  });
});

describe('B54 ⑤：「#工程符号」手势', () => {
  it('parseWorkspaceSymbolQuery：#名→过滤／#光杆→全列／非手势与 ## 乱写＝null（⛔ 猜）', () => {
    expect(parseWorkspaceSymbolQuery('#uart')).toEqual({ kind: 'wsymbol', query: 'uart' });
    expect(parseWorkspaceSymbolQuery('#')).toEqual({ kind: 'wsymbol', query: '' });
    expect(parseWorkspaceSymbolQuery('uart')).toBeNull();
    expect(parseWorkspaceSymbolQuery('##x')).toBeNull();
    expect(parseWorkspaceSymbolQuery('@uart')).toBeNull();   // 与 ''':/@''' 首字符互斥
  });
  it('CommandPalette 接线钉：臂缺席退回常轨／拉取中状态行（⛔ 空脸谎称无匹配）／出处说破／落锤走 onOpenFileLine 臂／优先序', () => {
    const cp = readFile('src/app/CommandPalette.tsx');
    expect(cp).toContain("const wsQuery = props.mode === 'files' ? parseWorkspaceSymbolQuery(settled) : null;");
    expect(cp).toContain('loadWorkspaceSymbols?: () => Promise<readonly ProjectSymbol[]>;');
    expect(cp).toContain("t('正在盘点工程符号…')");
    expect(cp).toContain('title: `${s.name} — ${s.path}:${s.line}`,');
    expect(cp).toContain('run: () => { props.onOpenFileLine!(s.path, s.line); },');
    expect(cp).toContain('groupPaletteItems(wsItems ?? symbolItems ?? lineItems ?? cmdItems ?? unified)');
  });
  it('IdeShell 索引臂＝B25 台账链同一颗（⛔ 第二套扫盘）＋en 键', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('loadWorkspaceSymbols={() => ensureSymbolIndex(async () => {');
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'工程符号': 'Workspace Symbols',");
    expect(en).toContain("'正在盘点工程符号…':");
  });
});
