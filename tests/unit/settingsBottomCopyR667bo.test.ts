import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667bo 设置底部术语说人话', () => {
  it('「工程收窄/受控字段/配置项」不再作为可见串', () => {
    const s = read('src/canvas/SettingsPanel.tsx');
    expect(s).toContain("t('工程工具范围')");
    expect(s).toContain("t('调整过工具范围')");
    expect(s).toContain("t('有 {n} 项设置未生效'");
    expect(s).toContain("t('有 {n} 项设置无法识别'");
    for (const old of ["t('工程收窄')", "t('改过受控字段')", "t('没改过受控字段')", "t('有 {n} 项配置未生效'"]) {
      expect(s, `旧串回流：${old}`).not.toContain(old);
    }
  });

  it('不认识的键不再问「拼错？」', () => {
    const s = read('src/canvas/SettingsPanel.tsx');
    expect(s).toContain("unknown: '当前版本没有这个设置项'");
    expect(s).not.toContain('拼错？');
    expect(read('src/i18n/index.ts')).toContain("'当前版本没有这个设置项'");
  });

  it('状态栏同用「设置无法识别」；en 词条齐', () => {
    expect(read('src/lib/host/statusDock.ts')).toContain("t('有 {n} 项设置无法识别'");
    const en = read('src/i18n/en.ts');
    for (const k of [
      "'工程工具范围'",
      "'调整过工具范围'",
      "'有 {n} 项设置未生效'",
      "'当前版本没有这个设置项'",
    ]) expect(en).toContain(k);
  });
});
