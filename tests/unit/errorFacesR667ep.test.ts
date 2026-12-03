import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');

describe('R667ep：编辑器壳四张失败脸收成单句', () => {
  it('保存/红线/文档/清单四处都把原因放进 {msg}', () => {
    const s = src();
    expect(s, '保存失败').toContain("t('没能保存（编辑器里这份还没落盘）：{msg}', { msg: saveErr })");
    expect(s, '红线读取失败').toContain("t('红线读不到：{msg}', { msg: cfgErr })");
    expect(s, '文档打开失败').toContain("t('文档没能打开：{msg}', { msg: err })");
    expect(s, '侧栏清单读取失败').toContain("t('清单没能读出来：{msg}', { msg: sideErr })");
  });
});
