import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO = join(__dirname, '..', '..');
const MODALS = [
  'BusWidthDialog', 'DffPortsModal', 'ExprGenDialog', 'FsmTableModal', 'MemoryViewModal',
  'MemPortsModal', 'PartSearchDialog', 'RebindDialog', 'SandboxExpandModal',
  'SandboxFileBindingDialog', 'SnapshotDialog',
];

describe('R667ru 模态框五件套一致性闸（逐颗真窗修过之后的收口）', () => {
  it('每颗模态都挂 role=dialog + aria-modal + 可访问名 + Esc + 焦点进框/还位', () => {
    const bad: string[] = [];
    for (const name of MODALS) {
      const src = readFileSync(join(REPO, 'src/components', `${name}.tsx`), 'utf8');
      const checks: Array<[boolean, string]> = [
        [src.includes('role="dialog"'), '缺 role="dialog"'],
        [src.includes('aria-modal'), '缺 aria-modal（读屏仍能摸到背后工作台）'],
        [/aria-label(?:ledby)?=/.test(src), '缺可访问名（aria-label/aria-labelledby）'],
        [src.includes('useEscapeClose'), '缺 Esc 关闭（键盘用户没有退路）'],
        [src.includes('useDialogFocus'), '缺焦点进框/成环/还位'],
        [src.includes('tabIndex={-1}'), '面板缺 tabIndex=-1（useDialogFocus 落点）'],
      ];
      for (const [ok, why] of checks) if (!ok) bad.push(`${name}: ${why}`);
    }
    expect(bad, `模态五件套缺口：\n${bad.join('\n')}`).toEqual([]);
  });
});
