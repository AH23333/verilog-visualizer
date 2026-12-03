import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667en：底面板/检查点/文档三张读失败脸收成单句', () => {
  it('三处都把原因放进 {msg}，⛔ 前缀与原因两块拼接', () => {
    const bp = read('src/app/BottomPanel.tsx');
    expect(bp.match(/t\('诊断留档读不出：\{msg\}', \{ msg: err \}\)/g)?.length, '底面板两张脸都收口').toBe(2);

    const cp = read('src/app/CheckpointInbox.tsx');
    expect(cp, '检查点读取失败带原因').toContain("t('检查点读取失败：{msg}', { msg: err })");

    const doc = read('src/doc/DocApp.tsx');
    expect(doc, '文档打开失败带原因').toContain("t('这份文档没能打开：{msg}', { msg: openErr })");
  });
});
