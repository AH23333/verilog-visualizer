import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R982：存储器弹窗窄档页脚说明不再被按钮挤成竖条', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('页脚允许换行，说明保底 180px 且可收缩', () => {
    expect(source).toContain("flexWrap: 'wrap'");
    expect(source).toContain('flex: \'1 1 180px\', minWidth: 0');
  });

  it('按钮成组右对齐、不参与收缩，文案不折行', () => {
    expect(source).toContain("display: 'flex', gap: 8, marginLeft: 'auto', flex: 'none'");
    expect(source).toContain("whiteSpace: 'nowrap'");
  });
});
