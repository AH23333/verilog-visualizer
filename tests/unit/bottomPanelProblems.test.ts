/**
 * R421 测试面补齐：BottomPanel 的问题合账底座 `narrowProblems`（宿主留档是外来数据——
 * 缺字段/型不对跳过、脏 severity 一律按 error 收）。此前该判据只有 ideShell.test.ts ⑭c 的
 * 源码文本断言，行为面（真把 `line:'3'` 这种脏值喂进去会怎样）从未跑过。
 * 产品侧改动＝一颗 `export` 关键字（行为逐字不变）；桥 mock（⛔ 让 tauri/desktop 进射程）。
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../../src/lib/host/desktop', () => ({
  bridgeCompileLogSnapshot: vi.fn(() => Promise.resolve({ problems: [], log: '' })),
}));

import { narrowProblems } from '../../src/app/BottomPanel';

describe('narrowProblems：留档 problems 的窄化合账（外来数据防御）', () => {
  it('①形状齐的行原样收：四键输出、多余字段丢', () => {
    const out = narrowProblems([{ fileName: 'a.v', line: 3, message: 'boom', severity: 'error', extra: 1 }]);
    expect(out).toEqual([{ fileName: 'a.v', line: 3, message: 'boom', severity: 'error' }]);
    expect(Object.keys(out[0]!).sort()).toEqual(['fileName', 'line', 'message', 'severity']);
  });

  it('②severity 只有字面 warning 算 warning——warn/缺失/数字/大写全按 error 收（⛔ 脏值炸渲染）', () => {
    const rows = narrowProblems([
      { fileName: 'a.v', line: 1, message: 'w', severity: 'warning' },
      { fileName: 'a.v', line: 2, message: 'x', severity: 'warn' },
      { fileName: 'a.v', line: 3, message: 'y' },
      { fileName: 'a.v', line: 4, message: 'z', severity: 2 },
      { fileName: 'a.v', line: 5, message: 'u', severity: 'Warning' },
    ]);
    expect(rows.map((r) => r.severity)).toEqual(['warning', 'error', 'error', 'error', 'error']);
  });

  it('③line 只认 number——字符串 3/null/缺席折成 null（行可点判据的底座）', () => {
    const rows = narrowProblems([
      { fileName: 'a.v', line: '3', message: 'm', severity: 'error' },
      { fileName: 'a.v', message: 'm', severity: 'error' },
      { fileName: 'a.v', line: 7, message: 'm', severity: 'error' },
    ]);
    expect(rows.map((r) => r.line)).toEqual([null, null, 7]);
  });

  it('④非对象条目/缺 fileName/缺 message/型不对＝整颗跳过（⛔ 半行上屏）', () => {
    const rows = narrowProblems([
      null, undefined, 'str', 42, [],
      { line: 1, message: 'no file' },
      { fileName: 'a.v', message: 123 },
      { fileName: 7, message: 'm' },
      { fileName: 'ok.v', line: 1, message: 'kept', severity: 'error' },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.fileName).toBe('ok.v');
  });

  it('⑤空清单＝空数组（面板空态「没有问题。」的输入侧）；顺序保持', () => {
    expect(narrowProblems([])).toEqual([]);
    const rows = narrowProblems([
      { fileName: 'b.v', line: 2, message: 'second', severity: 'error' },
      { fileName: 'a.v', line: 1, message: 'first', severity: 'warning' },
    ]);
    expect(rows.map((r) => r.message)).toEqual(['second', 'first']);
  });

  it('⑥合账口径：留档行数＋配置活账行数＝徽章数（两源互不遮——R417 分工的行为面）', () => {
    const archived = narrowProblems([
      { fileName: 'a.v', line: 1, message: 'e', severity: 'error' },
      { fileName: 'x', message: '脏行被跳' },   // 缺 line/severity 仍收（line→null）
      '垃圾条目',
    ]);
    const cfgRows = [{ path: '.verilogviz.json', line: 5, message: 'w', error: false }];
    expect(archived.length + cfgRows.length).toBe(3);
  });
});

describe('R500：不可跳问题行的 a11y（wb34§4——没带行号的行 role=button 可聚焦但没说不可用）', () => {
  it('不可跳行用原生 disabled（读屏念 dimmed、键盘自动跳过）——不再是可聚焦的假按钮', () => {
    const src = readFileSync(join(__dirname, '..', '..', 'src', 'app', 'BottomPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    // R667so：行本体后来从 role=button 的 li 改成原生 <button>，不可跳直接 disabled；
    // 原生语义比 aria-disabled 更硬（Tab 序自动跳过、Enter/Space 不会误触发）。
    expect(src, '行是原生 button').toContain('className="vv-bp-row-main" data-workbench-panel-row');
    expect(src, '不可跳＝native disabled（line null 且非 bind）')
      .toContain("disabled={r.line === null && r.source !== 'bind'}");
    expect(src, '⛔ 回退成假按钮 role=button').not.toContain('role="button"');
  });
});
