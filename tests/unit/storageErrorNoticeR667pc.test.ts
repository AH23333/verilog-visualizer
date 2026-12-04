import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R667pc：本地存储写失败有全局消费者', () => {
  it('IdeShell 挂 vv-storage-error，sticky 错误回执带 key/原因', () => {
    const src = read('src/app/IdeShell.tsx');
    const i = src.indexOf("window.addEventListener('vv-storage-error'");
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i - 650, i + 120);
    expect(block).toContain("t('本地存储写入失败（{key}）：{msg}——这次改动可能没保存住。'");
    expect(block).toContain("{ severity: 'error', sticky: true }");
    expect(src).toContain("return () => window.removeEventListener('vv-storage-error', onStorageError);");
  });

  it('英文键在场', () => {
    expect(read('src/i18n/en.ts')).toContain("'本地存储写入失败（{key}）：{msg}——这次改动可能没保存住。':");
  });
});
