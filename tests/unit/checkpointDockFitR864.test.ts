import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CP_FIT_INSET, CP_ROWS_FLOOR, checkpointAvailableHeight, fitCheckpointRows } from '../../src/app/checkpointFit';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/app/CheckpointInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R864 检查点册子按「册顶到坞底」实际可用高收帽', () => {
  it('320×720 真窗：host 663、坞底 698、册顶 275.8 ⇒ 可用 422.2、行盒 96', () => {
    const available = checkpointAvailableHeight(663, 698, 275.8);
    expect(available).toBeCloseTo(422.2, 1);
    const rows = fitCheckpointRows(available!, 310, 440);
    expect(rows).toBe(96);
    // 旧账按 host 663 算：663−310−16＝337（实测 336）⇒ 册底 921.8 越过坞底 223.8px。
    expect(275.8 + 310 + rows!).toBeLessThanOrEqual(698);
    expect(275.8 + 310 + 336).toBeGreaterThan(698);
  });

  it('册子已在宿主顶上方时仍以宿主整高为帽；量不到交回 null', () => {
    expect(checkpointAvailableHeight(500, 700, 100)).toBe(500);
    expect(checkpointAvailableHeight(0, 700, 100)).toBeNull();
    expect(checkpointAvailableHeight(500, Number.NaN, 100)).toBeNull();
    expect(checkpointAvailableHeight(500, 100, 100)).toBeNull();
    expect(checkpointAvailableHeight(500, 700, -20)).toBe(500);
  });

  it('矮到连头都放不下时仍守一整行地板（现有产品取舍，本批不改）', () => {
    expect(fitCheckpointRows(150, 310, 440)).toBe(CP_ROWS_FLOOR);
    expect(CP_FIT_INSET).toBe(16);
  });

  it('接线：先算可用高，再收帽；⛔ 再拿 host.clientHeight 直接喂名字册', () => {
    expect(src).toContain('const available = checkpointAvailableHeight(host.clientHeight, hostRect.bottom, root.getBoundingClientRect().top);');
    expect(src).toContain('if (available === null) return;');
    expect(src).toContain('fitCheckpointRows(available, chrome');
    expect(src).not.toContain('fitCheckpointRows(host.clientHeight, chrome');
  });
});
