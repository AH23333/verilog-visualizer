/**
 * R1002：快照弹窗有版本行时，280/320×360 下那句四五行说明把清单顶出首屏，
 * 且正文与清单各自滚动（双层滚动），脚注还会压到行上。修：说明移到清单之后，
 * 清单不再自己滚（只留正文一个滚动容器），文档名压成一行固定高度。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R1002 快照清单首屏与单层滚动', () => {
  it('清单只占内容高、不再做第二层滚动', () => {
    expect(src).toContain('<div data-snap-rows="" style={{ flex: \'none\' }}>');
    expect(src).not.toContain('overflow: \'auto\', minHeight: 80');
  });

  it('说明排在清单之后，清单先于解释出现', () => {
    const rows = src.indexOf('data-snap-rows');
    const intro = src.indexOf('data-snap-intro');
    const foot = src.indexOf('data-snap-foot');
    expect(rows).toBeGreaterThan(0);
    expect(intro).toBeGreaterThan(rows);
    expect(foot).toBeGreaterThan(intro);
  });

  it('文档名单独一行、固定高，长名有 title 且不挤压行', () => {
    const doc = src.indexOf('data-snap-doc');
    expect(doc).toBeGreaterThan(0);
    expect(src).toContain('title={docName}');
    expect(src).toContain("flex: 'none'");
    expect(src).toContain("whiteSpace: 'nowrap'");
    expect(src).toContain('{!err && <code data-snap-doc');
  });
});
