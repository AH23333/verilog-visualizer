import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667ij：跨文件改名清单有窗语义', () => {
  it('浮窗 role=dialog 具名', () => {
    // R667su：对话框后来补了 aria-modal 与 aria-busy，属性顺序也变了；
    // 按语义分钉，⛔ 再按整串顺序咬。
    const s = read('src/app/RenameReview.tsx');
    expect(s).toMatch(/data-workbench-rename-review role="dialog" aria-modal="false" aria-label=\{t\('跨文件改名确认'\)\}/);
    expect(s, '忙碌态入语义').toContain('aria-busy={busy}');
    expect(read('src/i18n/en.ts')).toContain('\'跨文件改名确认\'');
  });
});
