import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pi：设置关闭焦点归还', () => {
  it('来路已卸载时退回活动栏齿轮钮', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/SettingsWorkbench.tsx'), 'utf8');
    expect(s).toContain("if (previous?.isConnected) previous.focus();\n      else document.querySelector<HTMLElement>('[data-workbench-open-gear]')?.focus();");
  });
});
