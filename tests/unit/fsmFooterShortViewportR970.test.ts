import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R970：状态机弹窗窄档页脚不再顶出视口', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/FsmTableModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('标题单行省略且保留全名 title', () => {
    expect(source).toContain('<span title={label}');
    expect(source).toContain("textOverflow: 'ellipsis', whiteSpace: 'nowrap'");
  });

  it('页脚允许换行，说明保底 180px，按钮成组右对齐', () => {
    expect(source).toContain("flexWrap: 'wrap'");
    expect(source).toContain('flex: 1, minWidth: 180');
    expect(source).toContain("display: 'flex', gap: 8, marginLeft: 'auto', flex: 'none'");
  });

  it('版本列表可收缩，面板内容不再高于 82vh 帽', () => {
    expect(source).toContain("flex: 1, minHeight: 0, overflowY: 'auto'");
  });
});
