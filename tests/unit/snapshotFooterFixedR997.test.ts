/**
 * R997：快照弹窗错误态在 320×360/280×360 下面板只有 288px 高，错误文案 168/216px，
 * 关闭钮被推到 y444.8/540.8，必须先滚正文才关得掉。修：面板 overflow hidden，
 * 正文单独滚动，关闭钮留在固定页脚。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R997 快照弹窗固定页脚', () => {
  it('正文滚动、面板不整块滚', () => {
    expect(src).toContain('overflow: \'hidden\'');
    expect(src).toContain('<div data-snap-body="" role="region" aria-label={t(\'版本清单\')} tabIndex={0}');
    expect(src).toContain('maxHeight: \'80vh\'');
  });

  it('关闭钮在正文区外且不收缩，错误文案先于说明', () => {
    const body = src.indexOf('<div data-snap-body');
    const close = src.indexOf('data-snap-close');
    expect(body).toBeGreaterThan(0);
    expect(close).toBeGreaterThan(body);
    expect(src).toContain("justifyContent: 'flex-end', flex: 'none'");
    const err = src.indexOf('data-snap-error');
    const intro = src.indexOf('退回＝把那一版的正文原样写回这份文档');
    expect(err).toBeGreaterThan(0);
    expect(err).toBeLessThan(intro);
  });
});
