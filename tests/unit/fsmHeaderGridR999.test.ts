/**
 * R999：R998 窄档隐藏表头后，320 档第一行能塞下源/输入/目标三颗控件，
 * 2×2 表头与换行后的列位对不上；280 档两行转移也没有列名。
 * 修：窄档表头压成 76px/1fr 两列两行，行改固定 2×2 网格（源/输入上，目标/输出/删除下）。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R999 FSM 窄档表头与转移行同列', () => {
  it('表头两列两行，跟随换行后的 76px/1fr 列位', () => {
    expect(css).toContain('[data-fsm-head] {');
    expect(css).toContain('grid-template-columns: 76px minmax(0, 1fr);');
    expect(css).toContain('line-height: 11px;');
    expect(css).toContain('[data-fsm-head] > span:last-child { display: none; }');
  });

  it('行固定 2×2 网格，五颗控件各有格位', () => {
    expect(src).toContain('data-fsm-spacer=""');
    expect(css).toContain('[data-fsm-row] {');
    expect(css).toContain('grid-template-columns: 76px minmax(0, 1fr) 32px;');
    expect(css).toContain('[data-fsm-row] [data-fsm-state="state_in"] { grid-column: 1; grid-row: 1; }');
    expect(css).toContain('[data-fsm-row] [data-fsm-bin="in"] { grid-column: 2; grid-row: 1; }');
    expect(css).toContain('[data-fsm-row] [data-fsm-state="state_out"] { grid-column: 1; grid-row: 2; }');
    expect(css).toContain('[data-fsm-row] [data-fsm-bin="out"] { grid-column: 2; grid-row: 2; }');
    expect(css).toContain('[data-fsm-row] [data-fsm-del] { grid-column: 3; grid-row: 2; }');
  });

  it('输入在网格列里填满可用宽，不再用固定 104/200px 顶格', () => {
    expect(css).toContain('[data-fsm-row] [data-fsm-bin] { width: auto !important; max-width: 100%; }');
  });
});
