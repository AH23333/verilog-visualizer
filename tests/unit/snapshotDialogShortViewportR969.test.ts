import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R969：快照弹窗短视口可滚到关闭钮', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('面板在 80vh 帽内接管纵向滚动', () => {
    expect(source).toContain("maxHeight: '80vh'");
    expect(source).toContain("overflowY: 'auto'");
  });

  it('关闭钮仍在面板末尾且没有改走遮罩关闭', () => {
    expect(source).toContain('data-snap-close');
    expect(source).toContain('data-snap-close onClick={onClose}');
  });
});
