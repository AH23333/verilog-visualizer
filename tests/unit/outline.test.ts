/**
 * UI 拉齐批 B6a 闸：Verilog 大纲（侧栏第四节）——
 *  ① outlineVerilog 纯函数（声明行号／endmodule 两形排除／行注释与块注释剥离／声明序）；
 *  ② outlineRowsMemo（版本键缓存——同版不重跑、变版重跑、null 版绕缓存）；
 *  ③ 台账 text/version 臂（currentFocusDocument 现读）；
 *  ④ 壳接线源码钉（第四节收进 secOpen／OutlineView 三态诚实脸／跳行复用 revealInFocus）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { outlineVerilog, outlineRowsMemo, sortOutlineRows, readOutlineSort, writeOutlineSort, OUTLINE_SORT_KEY, readOutlineFollow, writeOutlineFollow, OUTLINE_FOLLOW_KEY } from '../../src/app/outline';
import {
  registerSourceEditor, unregisterSourceEditor, setActiveSourcePanel, currentFocusDocument,
  currentFocusDocumentSince, type FocusDocument,
} from '../../src/app/workbenchFocus';

beforeEach(() => { unregisterSourceEditor('src:o1'); });

describe('B6a ①：outlineVerilog 纯函数', () => {
  it('单模块＋行号（1 基）', () => {
    const rows = outlineVerilog('// header\nmodule top(input a);\nendmodule\n');
    expect(rows).toEqual([{ name: 'top', line: 2, kind: 'module' }]);
  });
  it('多模块按声明序＋各自行号', () => {
    const src = [
      'module a();', 'endmodule', '',
      '// 注释 module fake', 'module b();', '  assign x = 1;', 'endmodule', '',
      'module c(input clk);', 'endmodule',
    ].join('\n');
    expect(outlineVerilog(src)).toEqual([
      { name: 'a', line: 1, kind: 'module' }, { name: 'b', line: 5, kind: 'module' }, { name: 'c', line: 9, kind: 'module' },
    ]);
  });
  it('endmodule 连写与 end module 空格形都排除（\b 词界＋预处理）', () => {
    const src = 'module m();\nendmodule\nend module\nmodule n();\nendmodule\n';
    expect(outlineVerilog(src)).toEqual([{ name: 'm', line: 1, kind: 'module' }, { name: 'n', line: 4, kind: 'module' }]);
  });
  it('行注释与块注释里的 module 不算声明', () => {
    const src = '/* module fake1 */\n// module fake2\nmodule real_m();\nendmodule\n';
    expect(outlineVerilog(src)).toEqual([{ name: 'real_m', line: 3, kind: 'module' }]);
  });
  it('多行块注释＝等长置换（非 \n 字符换空格——行号不漂）', () => {
    const src = '/*\nmodule fake\n*/\nmodule real2();\nendmodule\n';
    expect(outlineVerilog(src)).toEqual([{ name: 'real2', line: 4, kind: 'module' }]);
  });
  it('零模块＝空数组（面板诚实脸的判据）', () => {
    expect(outlineVerilog('assign a = 1;\n')).toEqual([]);
  });
});

describe('B6a ②：outlineRowsMemo 版本键缓存', () => {
  it('同版＝回旧账（引用同一数组⛔ 重跑）；变版＝重跑；null 版＝绕缓存', () => {
    const text1 = 'module m1();\nendmodule\n';
    const text2 = 'module m1();\nendmodule\nmodule m2();\nendmodule\n';
    const a = outlineRowsMemo('a.v', 7, text1);
    const b = outlineRowsMemo('a.v', 7, text2);
    expect(b, '同版本即使文本变了也回缓存账（版本是唯一真源）').toBe(a);
    const c = outlineRowsMemo('a.v', 8, text2);
    expect(c).toEqual([{ name: 'm1', line: 1, kind: 'module' }, { name: 'm2', line: 3, kind: 'module' }]);
    const d = outlineRowsMemo('a.v', null, text1);
    expect(d).toEqual([{ name: 'm1', line: 1, kind: 'module' }]);   // null 版绕缓存直跑（诚实降级）
  });
});

describe('B6a ③：台账 text/version 臂', () => {
  it('currentFocusDocument：有臂＝三件套现读；无 text 臂＝null 照实缺席', () => {
    registerSourceEditor('src:o1', {
      path: () => 'top.v', selection: () => null,
      text: () => 'module top();\nendmodule\n', version: () => 42,
    });
    setActiveSourcePanel('src:o1');
    expect(currentFocusDocument()).toEqual({ path: 'top.v', text: 'module top();\nendmodule\n', version: 42 });
    unregisterSourceEditor('src:o1');
    registerSourceEditor('src:o1', { path: () => 'n.v', selection: () => null });
    setActiveSourcePanel('src:o1');
    expect(currentFocusDocument()).toBeNull();
    unregisterSourceEditor('src:o1');
  });

  it('85-1 currentFocusDocumentSince：同路径同版本复用旧账⛔ 再 getValue；变版/变路径/无版本才现读', () => {
    let textCalls = 0;
    let version = 7;
    let path = 'top.v';
    registerSourceEditor('src:o1', {
      path: () => path, selection: () => null,
      text: () => { textCalls += 1; return 'module top();\nendmodule\n'; },
      version: () => version,
    });
    setActiveSourcePanel('src:o1');
    const first = currentFocusDocumentSince(null);
    expect(textCalls, '首拍现读').toBe(1);
    const second = currentFocusDocumentSince(first);
    expect(second, '同路径同版本＝引用原样复用').toBe(first);
    expect(textCalls, '光标挪一拍⛔ 再拷全文').toBe(1);
    version = 8;
    const third = currentFocusDocumentSince(second);
    expect(third).not.toBe(first);
    expect(textCalls, '变版才现读').toBe(2);
    path = 'next.v';
    currentFocusDocumentSince(third);
    expect(textCalls, '变路径才现读').toBe(3);
    unregisterSourceEditor('src:o1');
    registerSourceEditor('src:o1', {
      path: () => 'noversion.v', selection: () => null,
      text: () => { textCalls += 1; return 'module nv();\nendmodule\n'; },
      version: () => null,
    });
    setActiveSourcePanel('src:o1');
    const nv1 = currentFocusDocumentSince(null) as FocusDocument;
    currentFocusDocumentSince(nv1);
    expect(textCalls, '无版本臂＝无法判同版，照旧现读（诚实降级）').toBe(5);
    unregisterSourceEditor('src:o1');
  });
});

describe('B6a ④：壳接线源码钉', () => {
  it('大纲节收进同一颗 secOpen（缺省展开＋折叠全部四键）＋本体三态＋跳行复用 B1 臂', () => {
    const shell = readFile('src/app/IdeShell.tsx');
    expect(shell, '大纲节锚').toContain('data-workbench-section="outline"');
    expect(shell, 'R455：大纲升活动栏独立视图（视图钮在场＋sideView 路由；旧节头 toggle 随四节堆叠退役）').toContain('data-workbench-toggle-outlineview');
    // R667sq：大纲升独立视图后不再有 `curSecKey` 这一层——「折叠全部」只作用于
    // 资源管理器/文档/沙盒三节（src/doc/u 三键各自的 setSecOpen），大纲自己的收起走活动栏钮。
    for (const key of ['src', 'doc', 'u']) {
      expect(shell, `R455：折叠全部收 ${key} 节`).toContain(`${key}: !v.${key}`);
    }
    expect(shell, '⛔ curSecKey 旧堆叠回潮').not.toContain('[curSecKey]');
    expect(shell, '本体条件渲染＝sideView 路由（R455 独立视图档）').toContain("sideView === 'outline'");
    expect(shell, '内容变同枪刷新拍（⛔ 第二处内容订阅；B76 同枪驱日记防抖；B77 同枪驱自动保存防抖）').toContain('changeSub = ed.onDidChangeModelContent(() => { syncDirtyTitle(); notifyFocus(); bumpCursor(); scheduleJournalSync(); scheduleAutoSave(); });   // B19：内容变＝模块清单变＝符号段同拍换');
    expect(shell, 'text 臂现读').toContain('text: () => ed?.getModel()?.getValue() ?? null,');
    expect(shell, 'version 臂现读').toContain('version: () => ed?.getModel()?.getVersionId() ?? null,');
    const ov = readFile('src/app/OutlineView.tsx');
    expect(ov, '85-1：版本感知现读（光标挪不拷全文）').toContain('const doc = currentFocusDocumentSince(docRef.current);');
    expect(ov, '跳行＝B1 revealInFocus 同一颗（⛔ 第二套跳行）').toContain('revealInFocus(r.line)');
    expect(ov, '域界主人（isVerilogPath——⛔ 自写扩展名表）').toContain('isVerilogPath(doc.path)');
    expect(ov.match(/data-workbench-outline-empty/g), '三态诚实脸共用一颗空态锚').toHaveLength(3);
    expect(ov, '当前模块高亮行在场').toContain('ide-outline-row-active');
    expect(ov, '行锚在场').toContain('data-workbench-outline-row');
  });
});

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
function readFile(p: string): string {
  const f = join(__dirname, '..', '..', p);
  expect(existsSync(f), `文件缺席：${p}`).toBe(true);
  return readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
}

describe('B36 ⑤：大纲排序开关', () => {
  const rows = [
    { name: 'uart_tx', line: 10, kind: 'module' as const },
    { name: 'alu', line: 40, kind: 'module' as const },
    { name: 'alu', line: 4, kind: 'module' as const },    // 同名兜行号（确定性⛔引擎顺序侥幸）
    { name: 'top', line: 70, kind: 'module' as const },
  ];
  it('position＝原样返回（同引用⛔无谓重排）；name＝localeCompare 稳定＋同名兜行号', () => {
    expect(sortOutlineRows(rows, 'position')).toBe(rows);
    const sorted = sortOutlineRows(rows, 'name');
    expect(sorted.map((r) => `${r.name}:${r.line}`)).toEqual(['alu:4', 'alu:40', 'top:70', 'uart_tx:10']);
    // 浅拷贝保引用（OutlineView activeRow 身份比对链不断）
    expect(sorted[0]).toBe(rows[2]);
    expect(rows.map((r) => r.line)).toEqual([10, 40, 4, 70]);   // ⛔ 就地改（memo 共享件）
  });
  it('档读写：缺档＝position；name 往返；写不出/脏值不炸', () => {
    expect(readOutlineSort()).toBe('position');   // node 无 localStorage＝catch 缺省
    expect(() => writeOutlineSort('name')).not.toThrow();
  });
  it('OutlineView 接线钉：模态 state 铺档／显示序吃 sortOutlineRows／高亮身份比对（⛔索引错位）／开关锚与 aria', () => {
    const ov = readFile('src/app/OutlineView.tsx');
    expect(ov).toContain('useState<OutlineSort>(() => readOutlineSort())');
    expect(ov).toContain('const shown = sortOutlineRows(rows, sortMode);');
    expect(ov).toContain('writeOutlineSort(next);');
    expect(ov).toContain("r === activeRow ? ' ide-outline-row-active' : ''");
    expect(ov).toContain('data-workbench-outline-sort');
    expect(ov).toContain("aria-pressed={sortMode === 'name'}");
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'位置': 'Position',");
    expect(en).toContain("'排序：名称（点击切回按位置）':");
    expect(en).toContain("'排序：位置（点击切到按名称）':");
    expect(OUTLINE_SORT_KEY).toBe('vvh.wb.outlineSort');
  });
});

describe('B48 ⑥：function/task 扩族', () => {
  it('function 各返回型（implicit/型词/打包维/automatic 多层）＋task（含 automatic）＋序保文', () => {
    const src = [
      'module top();',
      'function [7:0] crc(input [7:0] d);',
      'endfunction',
      'function automatic integer hash(input integer x);',
      'endfunction',
      'task drive(input clk);',
      'endtask',
      'task automatic wait_n(input integer n);',
      'endtask',
      'function void touch();',
      'endfunction',
      'endmodule',
    ].join('\n');
    expect(outlineVerilog(src)).toEqual([
      { name: 'top', line: 1, kind: 'module' },
      { name: 'crc', line: 2, kind: 'function' },
      { name: 'hash', line: 4, kind: 'function' },
      { name: 'drive', line: 6, kind: 'task' },
      { name: 'wait_n', line: 8, kind: 'task' },
      { name: 'touch', line: 10, kind: 'function' },
    ]);
  });
  it('end function/end task 空格形排除＋endfunction/endtask 连写天然排（词内无边界）', () => {
    const src = 'function f();\nendfunction\nend function\ntask t();\nendtask\nend task\nmodule m();\nendmodule\n';
    expect(outlineVerilog(src)).toEqual([
      { name: 'f', line: 1, kind: 'function' },
      { name: 't', line: 4, kind: 'task' },
      { name: 'm', line: 7, kind: 'module' },
    ]);
  });
  it('注释里的 function/task 不算声明（B6a 同法覆盖）', () => {
    const src = '/* function fake1 */\n// task fake2\nfunction real_f();\nendfunction\n';
    expect(outlineVerilog(src)).toEqual([{ name: 'real_f', line: 3, kind: 'function' }]);
  });
});

describe('B50 ⑦：跟随光标开关（Follow Cursor）', () => {
  const makeStorage = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
      setItem: (k: string, v: string) => { m.set(k, String(v)); },
      removeItem: (k: string) => { m.delete(k); },
      _map: m,
    };
  };
  it('档读写：缺档/脏值＝true（VS Code 缺省跟随）；0 往返；档键在案', () => {
    expect(readOutlineFollow()).toBe(true);   // node 无 localStorage＝catch 缺省
    const saved = (globalThis as Record<string, unknown>).localStorage;
    (globalThis as Record<string, unknown>).localStorage = makeStorage();
    try {
      expect(readOutlineFollow()).toBe(true);   // 缺档＝true
      writeOutlineFollow(false);
      expect(readOutlineFollow()).toBe(false);
      writeOutlineFollow(true);
      expect(readOutlineFollow()).toBe(true);
      ((globalThis as Record<string, unknown>).localStorage as { _map: Map<string, string> })._map.set(OUTLINE_FOLLOW_KEY, 'junk');
      expect(readOutlineFollow()).toBe(true);   // 脏值只认显式 0
    } finally {
      if (saved === undefined) delete (globalThis as Record<string, unknown>).localStorage;
      else (globalThis as Record<string, unknown>).localStorage = saved;
    }
  });
  it('OutlineView 接线钉：关＝高亮与自动滚入全收／scrollIntoView nearest（⛔ 硬拽）／开关锚＋aria＋i18n 键', () => {
    const ov = readFile('src/app/OutlineView.tsx');
    expect(ov, '关＝activeRow 收 null（光标同步就是这颗功能本身）').toContain('const activeRow = follow && activeIdx >= 0 ? rows[activeIdx] : null;');
    expect(ov).toContain("listRef.current?.querySelector('.ide-outline-row-active')?.scrollIntoView({ block: 'nearest' });");
    expect(ov).toContain('data-workbench-outline-follow');
    expect(ov).toContain('writeOutlineFollow(!follow);');
    expect(ov).toContain('ref={listRef}');
    const en = readFile('src/i18n/en.ts');
    expect(en).toContain("'跟随光标：开（点击关闭）':");
    expect(en).toContain("'跟随光标：关（点击开启）':");
    const css = readFile('src/app/ide.css');
    expect(css).toContain('.ide-outline-follow-on');
  });
});

describe('B79 ⑧：大文件性能修', () => {
  it('行号增量计数＝旧法逐颗前缀切分逐点等价（10000 行 × 200 模块混合档）', () => {
    // 造档：每模块 20 行 padding＋声明＋endmodule＋28 行 assign＝50 行，200 颗正好 10000 行；
    // 行号断言逐颗精确（旧法 slice(0,idx).split('\n') 与新法增量扫描同账——换法⛔ 换读数）。
    const lines: string[] = [];
    const want: Array<{ name: string; line: number; kind: 'module' }> = [];
    for (let k = 0; k < 200; k++) {
      for (let p = 0; p < 20; p++) lines.push(`// pad ${k} ${p}`);
      lines.push(`module perf_${k}();`);
      want.push({ name: `perf_${k}`, line: lines.length, kind: 'module' });
      lines.push('endmodule');
      for (let p = 0; p < 28; p++) lines.push(`assign w_${k}_${p} = ${p};`);
    }
    expect(lines.length).toBe(10000);
    expect(outlineVerilog(lines.join('\n'))).toEqual(want);
  });
  it('算法源码钉：增量数 \\n（⛔ 回魂 per-match slice+split 前缀重扫）', () => {
    const src = readFile('src/app/outline.ts');
    expect(src).toContain('for (; scanned < m.index; scanned++) if (stripped.charCodeAt(scanned) === 10) line++;');
    expect(src.includes('slice(0, m.index)'), '⛔ 回魂 per-match 前缀切分（O(符号数×全文) 的病）').toBe(false);
  });
  it('布局源码钉：大纲节收界链两环（wrap/ol 各 flex 收界＋min-height:0）', () => {
    // 在案惨祸：200 模块一开，ol 内容高撑穿节高，资源管理器节被挤到 clientHeight=0 塌掉。
    const css = readFile('src/app/ide.css');
    expect(css).toContain('.ide-outline { list-style: none; margin: 0; padding: 2px 0; overflow: auto; flex: 1 1 0; min-height: 0; }');
    expect(css).toContain('.ide-outline-wrap { display: flex; flex-direction: column; flex: 1 1 0; min-height: 0; }');
  });
});
