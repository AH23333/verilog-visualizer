import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R667pb：标题栏拖动失败不再只落 console', () => {
  it('拒单分支给可见 notice 且带原因', () => {
    const src = read('src/app/TitleBar.tsx');
    const i = src.indexOf('startDragging().catch');
    const block = src.slice(i, i + 420);
    expect(block).toContain("showNotice(t('标题栏拖动失败：{msg}', { msg: errorText(err, 120) }), { severity: 'warn' });");
    expect(block).toContain("console.error('[TitleBar] startDragging 被拒：', err);");
  });

  it('英文键在场', () => {
    expect(read('src/i18n/en.ts')).toContain("'标题栏拖动失败：{msg}': 'Could not drag the window: {msg}',");
  });
});
