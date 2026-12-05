/**
 * R998：FSM 转移行在 320/280 档把删除钮顶出视口（行内容 371px，删除钮 x325），
 * 四颗控件还会把源/目标下拉压到 33px。修：行允许换行、下拉不缩、输入可折；
 * 窄档表头压成两列两行，删除钮收成 32px ×；短窗（≤420 高）收掉页脚长说明给表格让高。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R998 FSM 转移行窄档', () => {
  it('行换行、下拉不缩、删除钮不缩', () => {
    expect(src).toContain("display: 'flex', flexWrap: 'wrap', rowGap: 4, gap: 6");
    expect(src).toContain("style={{ width: 76, flex: '0 0 76px', minHeight: 24");
    expect(src).toContain("flex: '0 1 auto', minWidth: 0");
    expect(src).toContain("minHeight: 24, minWidth: 24, flex: 'none'");
  });

  it('窄档压缩表头、删除钮收成 32px', () => {
    expect(css).toContain('[data-fsm-head] {');
    expect(css).toContain('display: grid !important;');
    expect(css).toContain('[data-fsm-del] { width: 32px; min-width: 32px !important;');
    expect(css).toContain("[data-fsm-del]::before { content: '×';");
  });

  it('短窗收掉页脚说明但保留错误', () => {
    expect(src).toContain("data-fsm-hint={err ? undefined : ''}");
    expect(css).toContain('@media (max-height: 420px)');
    expect(css).toContain('[data-fsm-hint] { display: none !important; }');
  });
});
