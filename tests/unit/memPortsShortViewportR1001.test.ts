/**
 * R1001：存储器端口弹窗 280×360 时页脚说明折 3 行占 115px，端口清单只剩 35px；
 * 读口标题 32px 后第一条 rd0 的时钟下拉完全在清单外（y216 > 清单底 215，命中 DIV）。
 * 短窗（≤420 高）收掉非错说明并收紧抬头/元数据/页脚留白，清单回到 131px，下拉可点。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');
const css = readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R1001 存储器端口弹窗短窗清单让高', () => {
  it('面板/抬头/元数据/清单/页脚/说明各有 data 锚', () => {
    for (const attr of ['data-memports-panel=""', 'data-memports-head=""', 'data-memports-meta=""', 'data-memports-list=""', 'data-memports-foot=""', "data-memports-hint={err ? undefined : ''}"]) {
      expect(src).toContain(attr);
    }
  });

  it('≤420 高收掉非错说明并收紧三块留白', () => {
    expect(css).toContain('[data-memports-head] { padding: 5px 10px !important; }');
    expect(css).toContain('[data-memports-meta] { padding: 4px 10px !important; gap: 8px !important; }');
    expect(css).toContain('[data-memports-foot] { padding: 6px 10px !important; row-gap: 4px !important; }');
    expect(css).toContain('[data-memports-hint] { display: none !important; }');
  });
});
