import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R712：表达式生成对话框状态变化不夺焦', () => {
  it('生成钮改 aria-disabled，submit 自身继续守门', () => {
    expect(src).toContain('onClick={submit} aria-disabled={!ok || !gateNameOk || undefined}');
    expect(src).not.toContain('disabled={!ok || !gateNameOk}');
    expect(src).toContain('if (!ok || !preview.cells || !gateNameOk) return;');
  });

  it('多输出时输出名输入框改只读保焦，不吸键', () => {
    expect(src).toContain('readOnly={ok && (preview as ExprGenResult).outputs.length > 1}');
    expect(src).toContain('if (!(ok && (preview as ExprGenResult).outputs.length > 1)) setOutName(e.target.value);');
  });

  it('存为部件时波形勾选改 aria-disabled，变更短路', () => {
    expect(src).toContain('data-expr-watch aria-disabled={gateMode || undefined}');
    expect(src).toContain('if (!gateMode) setWatch(e.target.checked);');
    expect(src).not.toMatch(/(?<!aria-)disabled=\{/);
  });
});
