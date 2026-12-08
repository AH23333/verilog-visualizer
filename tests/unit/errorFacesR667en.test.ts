import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R1040：底面板/检查点/文档三张读失败脸', () => {
  it('底面板与检查点走统一错误卡；文档 webview 保留自己的居中失败脸但说人话', () => {
    const bp = read('src/app/BottomPanel.tsx');
    expect(bp.match(/<IdeError error=\{err\} context="problem" title=\{t\('诊断留档读不出'\)\}/g)?.length, '底面板两张脸都收口').toBe(2);

    const cp = read('src/app/CheckpointInbox.tsx');
    expect(cp, '检查点读取失败走 IdeError').toContain('<IdeError error={checkpointErrorBody(err)} context="problem" title={t(\'检查点读取失败\')}');

    const doc = read('src/doc/DocApp.tsx');
    expect(doc, '文档打开失败带原因').toContain("t('这份文档没能打开：{msg}', { msg: openErr })");
  });
});
