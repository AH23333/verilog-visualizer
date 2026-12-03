import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/ExprGenDialog.tsx'), 'utf8');

describe('R667hd：表达式生成弹窗补焦点环', () => {
  it('面板走 useDialogFocus，Tab 不再落到底下画布', () => {
    const s = src();
    expect(s).toContain('useDialogFocus<HTMLDivElement>()');
    expect(s).toContain('ref={panelRef} tabIndex={-1}');
  });
});
