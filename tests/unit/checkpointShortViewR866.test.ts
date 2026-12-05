import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkpointAvailableHeight } from '../../src/app/checkpointFit';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/app/CheckpointInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R866 检查点整册按坞内可用高收口（320×480 末 20.8px）', () => {
  it('320×480 真窗：册顶 78.8、坞底 458 ⇒ 可用 379.2；旧账 310+90=400 会到 478.8', () => {
    const available = checkpointAvailableHeight(387, 458, 78.8);
    expect(available).toBeCloseTo(379.2, 1);
    const oldBottom = 78.8 + 310 + 90;
    expect(oldBottom).toBeCloseTo(478.8, 1);
    expect(oldBottom).toBeGreaterThan(458);
    // 整册帽取可用高后，底＝册顶＋可用高＝坞底。
    expect(78.8 + available!).toBeCloseTo(458, 5);
  });

  it('320×720：可用 422.2，收口后底仍在坞底 698', () => {
    const available = checkpointAvailableHeight(663, 698, 275.8);
    expect(available).toBeCloseTo(422.2, 1);
    expect(275.8 + available!).toBeCloseTo(698, 5);
  });

  it('接线：可用高写进 viewMax，整册 maxHeight＋内部滚动；量不到不设帽', () => {
    expect(src).toContain('const [viewMax, setViewMax] = useState<number | null>(null)');
    expect(src).toContain('setViewMax((prev) => (prev === available ? prev : available))');
    expect(src).toContain("style={viewMax === null ? cardStyle : { ...cardStyle, maxHeight: viewMax, overflowY: 'auto' as const }}");
  });
});
