/**
 * UI 拉齐批 B33 闸：转到定义——
 *  ① 取词（wordAt：词中/词首/词尾右缘缝向左吃/空白 null/$与数字/越界 null）；
 *  ② 查表（lookupDefinition：精确名——⛔ 子串假跳；同名多份全交）；
 *  ③ 接线钉（provider 双语言／B25 索引台账同源／vv-src uri 铸法／opener 收端走 ideBus／⛔ addPanel）；
 *  ④ B34 悬停卡片（hoverMarkdownFor：单命中签名段/多命中「另有 N 处」说破/零命中 null）＋provider 钉。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wordAt, lookupDefinition, hoverMarkdownFor, completionItemsFor, findReferencesInText, isValidIdentifier } from '../../src/app/gotoDefinition';
import { setLocaleForTest } from '../../src/i18n';
import type { ProjectSymbol } from '../../src/app/projectSymbols';

const REPO = join(__dirname, '..', '..');
const readFile = (rel: string) => readFileSync(join(REPO, rel), 'utf8');

describe('B33 ①：取词（wordAt）', () => {
  it('词中/词首列＝全词（左右延展吃全）', () => {
    // '  module uart_tx ('：module＝列 3–8，uart_tx＝列 10–16
    expect(wordAt('  module uart_tx (', 12)).toEqual({ word: 'uart_tx', start: 9, end: 15 });
    expect(wordAt('  module uart_tx (', 10)).toEqual({ word: 'uart_tx', start: 9, end: 15 });
    expect(wordAt('  module uart_tx (', 5)).toEqual({ word: 'module', start: 2, end: 7 });
  });
  it('右缘缝＝向左吃一格（F12 按在词尾的常态）', () => {
    expect(wordAt('foo bar', 7)).toEqual({ word: 'bar', start: 4, end: 6 });   // 列 7＝'r' 右缝
    expect(wordAt('foo + bar', 4)).toEqual({ word: 'foo', start: 0, end: 2 });  // 列 4＝'o' 右缝
  });
  it('空白/运算符上＝null（诚实无词）；越界＝null', () => {
    expect(wordAt('foo + bar', 5)).toBeNull();    // 空格上
    expect(wordAt('foo + bar', 6)).toBeNull();    // '+' 上（左右都非标识符）
    expect(wordAt('', 1)).toBeNull();
    expect(wordAt('ab', 9)).toBeNull();
  });
  it('$与数字与下划线都是词字符（Verilog 域）', () => {
    expect(wordAt('$display x2_t', 3)).toEqual({ word: '$display', start: 0, end: 7 });
    expect(wordAt('$display x2_t', 12)).toEqual({ word: 'x2_t', start: 9, end: 12 });
  });
});

describe('B33 ②：查表（lookupDefinition）', () => {
  const idx: ProjectSymbol[] = [
    { name: 'uart_tx', path: 'rtl/uart_tx.v', line: 1, kind: 'module' },
    { name: 'uart_tx2', path: 'rtl/uart_tx2.v', line: 1, kind: 'module' },
    { name: 'uart_tx', path: 'legacy/uart_tx.v', line: 3, kind: 'module' },   // 同名第二份＝全交
  ];
  it('精确名查——⛔ 子串把 uart_tx 查成 uart_tx2（假跳）', () => {
    const hits = lookupDefinition(idx, 'uart_tx');
    expect(hits).toEqual([idx[0], idx[2]]);
  });
  it('查无＝空数组（壳侧交 Monaco 零命中链）', () => {
    expect(lookupDefinition(idx, 'nope')).toEqual([]);
  });
});

describe('B33 ③：接线钉（loadMonaco in IdeShell）', () => {
  const shell = readFile('src/app/IdeShell.tsx');
  it('provider 双语言＋算子同源 gotoDefinition', () => {
    expect(shell).toContain("from './gotoDefinition';");   // B34 起名单含 hoverMarkdownFor——精确串钉在 ④
    expect(shell).toContain("monaco.languages.registerDefinitionProvider('verilog', definitionProvider);");
    expect(shell).toContain("monaco.languages.registerDefinitionProvider('systemverilog', definitionProvider);");
  });
  it('数据源＝B25 台账同一颗（⛔ 第二套扫盘链）', () => {
    expect(shell).toContain('const idx = await ensureSymbolIndex(async () => {');
    expect(shell).toContain('const scan = await walkQuickOpenFiles((p) => bridgeChildrenOf(p), {});');
    expect(shell).toContain('buildSymbolIndex(scan.files, async (rel) => (await bridgeReadSource(rel)).content)');
  });
  it('位置铸 vv-src uri＋opener 收端走 ideBus（⛔ 自己 addPanel）', () => {
    expect(shell).toContain("monaco.Uri.from({ scheme: 'vv-src', path: `/${h.path}` })");
    expect(shell).toContain('monaco.editor.registerEditorOpener({');
    expect(shell).toContain("if (resource.scheme !== 'vv-src') return false;");
    expect(shell).toContain("requestIdeOpen({ kind: 'src', path: rel, line });");
    const seg = shell.slice(shell.indexOf('openCodeEditor:'), shell.indexOf('openCodeEditor:') + 600);
    expect(seg, 'opener 体内⛔ 自己拼 addPanel（开格走 openSource 主人）').not.toContain('addPanel(');
  });
});

describe('B34 ④：悬停卡片', () => {
  const one: ProjectSymbol[] = [{ name: 'uart_tx', path: 'rtl/uart_tx.v', line: 3, kind: 'module' }];
  const two: ProjectSymbol[] = [...one, { name: 'uart_tx', path: 'legacy/uart_tx.v', line: 7, kind: 'module' }];
  it('单命中＝签名段（代码块 module 名）＋文件:行', () => {
    const md = hoverMarkdownFor(one);
    expect(md).toContain('```verilog\nmodule uart_tx\n```');
    expect(md).toContain('rtl/uart_tx.v:3');
    expect(md).not.toContain('另有');
  });
  it('多命中＝首颗签名段＋「另有 N 处」说破（⛔ 只摆一份装唯一）；en 档走英文键', () => {
    const md = hoverMarkdownFor(two);
    expect(md).toContain('rtl/uart_tx.v:3');
    expect(md).toContain('另有 1 处同名声明');
    setLocaleForTest('en');
    const en = hoverMarkdownFor(two);
    expect(en).toContain('1 more declaration(s) with the same name');
    setLocaleForTest('zh-CN');
  });
  it('零命中＝null（⛔ 空卡片）', () => {
    expect(hoverMarkdownFor([])).toBeNull();
  });
  it('provider 接线钉：双语言＋同一颗台账链＋markdown 交 hoverMarkdownFor', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("monaco.languages.registerHoverProvider('verilog', hoverProvider);");
    expect(shell).toContain("monaco.languages.registerHoverProvider('systemverilog', hoverProvider);");
    expect(shell).toContain('const md = hoverMarkdownFor(lookupDefinition(idx, w.word));');
    expect(shell).toContain("import { wordAt, lookupDefinition, hoverMarkdownFor, completionItemsFor, findReferencesInText, isValidIdentifier } from './gotoDefinition';");
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'另有 {n} 处同名声明（F12 全列）。':");
  });
});

describe('B35 ⑤：模块名补全', () => {
  it('清单算子：索引全量交（label/insertText＝裸名，detail＝出处；过滤排序归 Monaco）', () => {
    const idx: ProjectSymbol[] = [
      { name: 'uart_tx', path: 'rtl/uart_tx.v', line: 1, kind: 'module' },
      { name: 'uart_tx', path: 'legacy/uart_tx.v', line: 3, kind: 'module' },   // 同名多份＝全列（detail 自分）
    ];
    expect(completionItemsFor(idx)).toEqual([
      { label: 'uart_tx', detail: 'rtl/uart_tx.v:1', insertText: 'uart_tx', sKind: 'module' },
      { label: 'uart_tx', detail: 'legacy/uart_tx.v:3', insertText: 'uart_tx', sKind: 'module' },
    ]);
    expect(completionItemsFor([])).toEqual([]);
  });
  it('provider 接线钉：双语言＋同一颗台账链＋替换区间两态（有词换词/无词点插）＋Module 种类', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("monaco.languages.registerCompletionItemProvider('verilog', completionProvider);");
    expect(shell).toContain("monaco.languages.registerCompletionItemProvider('systemverilog', completionProvider);");
    expect(shell).toContain('suggestions: completionItemsFor(idx).map((c) => ({');
    expect(shell, 'B48：族→CompletionItemKind 映射（⛔ 全员 Module）').toContain("kind: c.sKind === 'module' ? monaco.languages.CompletionItemKind.Module");
    expect(shell).toContain('new monaco.Range(position.lineNumber, w.start + 1, position.lineNumber, w.end + 2)');
    expect(shell).toContain('new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column)');
  });
});

describe('B49 ⑥：查找所有引用（findReferencesInText）', () => {
  it('行/列全 1 基逐颗交（声明行自己也是引用位——VS Code 同款）', () => {
    const text = 'module top;\n  uart_tx u0 (.clk(c));\n  // 尾注\nendmodule\n';
    expect(findReferencesInText(text, 'uart_tx')).toEqual([{ line: 2, column: 3 }]);
    expect(findReferencesInText(text, 'top')).toEqual([{ line: 1, column: 8 }]);
  });
  it('词界硬——⛔ 子串假命中（uart_tx ≠ uart_tx2/uart_tx_old/my_uart_tx）', () => {
    const text = 'uart_tx u0; uart_tx2 u1; my_uart_tx u2; uart_tx u3;\n';
    expect(findReferencesInText(text, 'uart_tx')).toEqual([{ line: 1, column: 1 }, { line: 1, column: 41 }]);
  });
  it('注释/字符串里的不算（等长置换——坐标不漂）＋跨行块注释', () => {
    const text = '// uart_tx 假命中\n"uart_tx 串里" ;\n/* 块\n   uart_tx 还是块 */\nuart_tx u0;\n';
    expect(findReferencesInText(text, 'uart_tx')).toEqual([{ line: 5, column: 1 }]);
  });
  it('空词＝空（⛔ 扫出全文）；零命中＝空数组', () => {
    expect(findReferencesInText('uart_tx u0;\n', '')).toEqual([]);
    expect(findReferencesInText('module top;\n', 'ghost')).toEqual([]);
  });
  it('$ 首的词边界也认（系统任务族——\\b 认不了 $，自定义边界）', () => {
    expect(findReferencesInText('$display("x"); my$display;\n', '$display')).toEqual([{ line: 1, column: 1 }]);
  });
  it('provider 接线钉：双语言＋同一颗 walk/读文/域闸链＋vv-src uri＋range 列宽＝词长；键位归 Monaco 内建⛔ 注册表再登', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("monaco.languages.registerReferenceProvider('verilog', referenceProvider);");
    expect(shell).toContain("monaco.languages.registerReferenceProvider('systemverilog', referenceProvider);");
    expect(shell).toContain('findReferencesInText(b.text, w.word)');
    expect(shell).toContain('scan.files.filter(isVerilogPath)');
    expect(shell).toContain('new monaco.Range(s.line, s.column, s.line, s.column + w.word.length)');
    expect(shell).toContain("import { wordAt, lookupDefinition, hoverMarkdownFor, completionItemsFor, findReferencesInText, isValidIdentifier } from './gotoDefinition';");
    const defs = readFile('src/app/commands/definitions.ts');
    expect(defs, 'Shift+F12 是 Monaco 内建 referenceSearch 的（⛔ 全局再登＝双触发）').not.toContain('Shift+F12');
  });
});

describe('B61 ⑦：重命名（F2 保守形）', () => {
  it('isValidIdentifier（合法域〔字母/_/数字尾〕／数字头·空格·操作符·空串＝不收）', () => {
    expect(isValidIdentifier('uart_rx2')).toBe(true);
    expect(isValidIdentifier('_priv')).toBe(true);
    for (const bad of ['2fast', 'has space', 'a-b', '', 'with.dot']) {
      expect(isValidIdentifier(bad), bad).toBe(false);
    }
  });
  it('provider 接线钉：双语言＋resolveRenameLocation 词界 range／只改当前 model.uri〔⛔ 跨文件写盘〕＋非法名 rejectReason', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain("monaco.languages.registerRenameProvider('verilog', renameProvider);");
    expect(shell).toContain("monaco.languages.registerRenameProvider('systemverilog', renameProvider);");
    expect(shell).toContain('resolveRenameLocation: (model, position) => {');
    expect(shell).toContain("rejectReason: t('这里没东西可改名。') }");
    expect(shell).toContain('const spots = findReferencesInText(model.getValue(), w.word);');
    expect(shell).toContain('resource: model.uri,');
    expect(shell).toContain("rejectReason: t('「{name}」不是合法的 Verilog 标识符。', { name: newName })");
  });
  it('跨文件链钉：B65 起「只报不改」升级确认清单（排除当前文件住采集颗；旧 notice 退役）', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell).toContain('collectCrossFileHits(w.word, cur, wordIsModule)');
    expect(shell).toContain('openRenameReview({ word: w.word, newName');
    const rcf = readFile('src/app/renameCrossFile.ts');
    expect(rcf).toContain('if (rel === currentPath) continue;');
    // B61「只报不改」notice 随批退役（父会话：报完就结束＝把活推给用户——清单就是下一步）
    expect(shell.includes('另有 {f} 个文件 {m} 处同名出现')).toBe(false);
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'这里没东西可改名。':");
    expect(en).toContain("'「{name}」不是合法的 Verilog 标识符。':");
    expect(en.includes('另有 {f} 个文件 {m} 处同名出现')).toBe(false);
  });
});
