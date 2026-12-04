import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8');

describe('R667ug：编译完成给读屏一条播报', () => {
  it('问题读数旁挂 role=status 活区，只在编译完成枪里填话', () => {
    const s = src();
    expect(s).toContain('data-workbench-compile-live');
    expect(s).toContain('role="status" aria-live="polite"');
    expect(s).toContain('const onDone = (): void => refresh(true);');
    expect(s).toContain('window.addEventListener(\'vv-compile-done\', onDone)');
    expect(s).toMatch(/refresh\(\);\r?\n\s+const onDone/);
  });

  it('成功/读不出两路都有播报文案', () => {
    const s = src();
    expect(s).toContain("t('编译完成：{e} 个错误，{w} 个警告'");
    expect(s).toContain("t('编译完成，但问题留档读不出')");
    const en = readFileSync(resolve(process.cwd(), 'src/i18n/en.ts'), 'utf8');
    expect(en).toContain("'编译完成：{e} 个错误，{w} 个警告': 'Build finished: {e} errors, {w} warnings'");
    expect(en).toContain("'编译完成，但问题留档读不出': 'Build finished, but the problems log could not be read'");
  });
});
