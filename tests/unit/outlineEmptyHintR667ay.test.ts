import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667ay 大纲空态指路', () => {
  it('没有活动文件时说出怎么开始，不再只说暂无模块', () => {
    const s = read('src/app/OutlineView.tsx');
    expect(s).toContain("if (!doc) {");
    expect(s).toContain("t('打开 .v 文件后，这里列出模块与端口。')");
    expect(s).not.toContain("t('暂无模块')");
    expect(read('src/i18n/en.ts')).toContain("'打开 .v 文件后，这里列出模块与端口。'");
  });
});
