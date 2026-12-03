import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SandboxSidebar.tsx'), 'utf8');

describe('R667fl：沙盒侧栏纯图标钮有可读名', () => {
  const labels = ['退出沙盒，返回电路 / 代码视图', '导入文件', '新建文件', '新建文件夹', '刷新'];

  it.each(labels)('「%s」同时有 aria-label 与 title', (label) => {
    const s = src();
    const needle = `aria-label={t('${label}')} title={t('${label}')}`;
    expect(s, `缺可读名：${label}`).toContain(needle);
  });
});
