/**
 * R1005：绑定子电路弹窗 280/320×360 说明段占四行，清单只剩 100px；
 * 3 个部件文件只露第一行。短窗收说明、收紧内边距，清单回到 183px。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/RebindDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R1005 绑定子电路短窗清单', () => {
  it('面板/抬头/说明/清单挂 data 锚', () => {
    expect(src).toContain('data-rebind-panel=""');
    expect(src).toContain('data-rebind-head=""');
    expect(src).toContain('data-rebind-intro=""');
    expect(src).toContain('data-rebind-list=""');
  });

  it('≤420 高时收说明、缩内边距', () => {
    expect(css).toContain('[data-rebind-panel] { padding: 12px 16px !important; }');
    expect(css).toContain('[data-rebind-head] { margin-bottom: 8px !important; }');
    expect(css).toContain('[data-rebind-intro] { display: none !important; }');
    expect(css).toContain('[data-rebind-list] { margin-bottom: 8px !important; }');
  });
});
