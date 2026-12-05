import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R972：快速选择在 360 高视口不再越底', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('面板吃 100vh−12vh−28px 高度帽（R976 起含状态栏 24＋4 空隙）', () => {
    expect(source).toContain("maxHeight: 'calc(100vh - 12vh - 28px)'");
  });

  it('清单在面板内收缩并保留 340 桌面帽', () => {
    expect(source).toContain('style={{ maxHeight: 340, flex: 1, minHeight: 0 }}');
  });

  it('顶部 12vh 偏移与遮罩点击关闭未改', () => {
    expect(source).toContain('pt-[12vh]');
    expect(source).toContain('onClick={() => pick(undefined)}');
  });
});
