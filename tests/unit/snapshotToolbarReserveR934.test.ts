/**
 * R934：英文「Previous version」实宽 108.6px，画布工具条仍只让 56px——
 * 800/320/280 三档都压住工具条右缘 52.6px，滚动到尾巴最后一颗导出钮也被盖住。
 * 修：SnapshotEntry 用 ResizeObserver 报实宽，工具条按实宽+16 让净空（中文仍只让 64）。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const entry = readFileSync(resolve(process.cwd(), 'src/components/SnapshotEntry.tsx'), 'utf8').replace(/\r\n/g, '\n');
const app = readFileSync(resolve(process.cwd(), 'src/canvas/CanvasApp.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R934：上一版按钮与画布工具条不重叠', () => {
  it('入口按实宽上报', () => {
    expect(entry).toContain('const ro = new ResizeObserver(report);');
    expect(entry).toContain('report();');
    expect(entry).toContain('onWidth(el.getBoundingClientRect().width)');
  });

  it('工具条净空吃实宽', () => {
    expect(app).toContain('const [snapReserve, setSnapReserve] = useState(56);');
    expect(app).toContain('setSnapReserve(Math.ceil(w) + 16)');
    expect(app).toContain('reserveRight={selfSrc ? snapReserve : 0}');
    expect(app).toContain('<SnapshotEntry docName={selfSrc} dock={snap} onWidth={onSnapWidth} />');
  });
});
