/**
 * R1004：寄存器端口弹窗 280×360 页脚说明折三行，端口区从 124px 掉到 71px，
 * 只露 Clock 一行，Enable 行只看到 8px。短窗收掉非错说明并收紧页脚。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/DffPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R1004 寄存器端口短窗内容区', () => {
  it('页脚与说明挂 data 锚，错误态不挂说明锚', () => {
    expect(src).toContain('<div data-dffports-foot=""');
    expect(src).toContain('<span id={err ? ERR_ID : undefined} data-dffports-hint={err ? undefined : \'\'}');
  });

  it('≤420 高时收掉非错说明并收紧页脚', () => {
    expect(css).toContain('[data-dffports-foot] { padding: 6px 10px !important; row-gap: 4px !important; }');
    expect(css).toContain('[data-dffports-hint] { display: none !important; }');
  });
});
