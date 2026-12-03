import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/PartSearchDialog.tsx'), 'utf8');

describe('R667gz：部件搜索弹窗 Tab 不再跑到底下工作台', () => {
  it('面板走 useDialogFocus，带 tabIndex=-1 并挂 ref', () => {
    const s = src();
    expect(s).toContain('useDialogFocus<HTMLDivElement>()');
    expect(s).toContain('ref={panelRef} tabIndex={-1} role="dialog"');
  });
});
