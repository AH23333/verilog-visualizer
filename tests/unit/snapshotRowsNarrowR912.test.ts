/**
 * R912：SnapshotDialog 的版次行是 nowrap 的 flex，时间列写死 minWidth 170、
 * 「退回这一版」没有 flex:none。320 档行内 222 宽、内容 306 宽；280 档行内 182、
 * 内容 306：时间戳右缘 297 出屏，操作钮被挤成 12.1×90，整行要横向滚才够得着。
 * 修：行允许换行，时间/字节两列可收缩换行，操作钮保宽保 24 高。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R912：快照版次行窄档不裁操作钮', () => {
  it('版次行可换行，窄档按两列收缩', () => {
    expect(src).toContain("display: 'flex', flexWrap: 'wrap'");
    expect(src).toContain("flex: '0.45 1 100px'");
    expect(src).toContain("flex: '0.55 1 100px'");
    expect(src).not.toContain('minWidth: 170');
  });

  it('操作钮不参与收缩且保持 24 高', () => {
    expect(src).toContain("minHeight: 24, flex: 'none', whiteSpace: 'nowrap'");
  });
});
