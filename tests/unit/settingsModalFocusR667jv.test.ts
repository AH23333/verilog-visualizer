import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/SettingsWorkbench.tsx'), 'utf8');

describe('R667jv：设置编辑器模态收口', () => {
  it('aria-modal=true，Tab 在壳内循环', () => {
    const s = src();
    expect(s).toContain('role="dialog"');
    expect(s).toContain('aria-modal="true"');
    expect(s).toContain("if (e.key !== 'Tab') return;");
    expect(s).toContain('last.focus()');
    expect(s).toContain('first.focus()');
  });
});
