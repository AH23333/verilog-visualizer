import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R926：问题面板文件组头长路径截断后无全名', () => {
  it('组头词面只折一次，可见文本与 title 同源', () => {
    const s = source();
    expect(s).toContain('const groupLabel = sevHead ===');
    expect(s).toContain('title={groupLabel}>{groupLabel}</span>');
  });

  it('severity 档仍念词面，不把 error/warning id 当文件名塞进提示', () => {
    const s = source();
    expect(s).toContain("sevHead === 'error' ? t('错误')");
    expect(s).toContain("sevHead === 'warning' ? t('警告') : g.path");
  });
});
