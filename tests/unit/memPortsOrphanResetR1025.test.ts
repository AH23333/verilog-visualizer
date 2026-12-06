import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R1025：摘掉复位极性后不再校验已卸载的复位值', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/MemPortsModal.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('同步/异步复位值只在极性键仍在场时校验', () => {
    expect(source).toContain("if (k === 'srst_value' && !('srst_polarity' in p)) continue;");
    expect(source).toContain("if (k === 'arst_value' && !('arst_polarity' in p)) continue;");
  });

  it('跳过校验后仍把孤儿复位值删掉再重建', () => {
    const skip = source.indexOf("if (k === 'srst_value'");
    const del = source.indexOf("if (!('srst_polarity' in p) && p.srst_value != null) delete p.srst_value;");
    const apply = source.indexOf('onApply({ bits, abits, words, offset');
    expect(skip).toBeGreaterThan(0);
    expect(del).toBeGreaterThan(skip);
    expect(apply).toBeGreaterThan(del);
  });

  it('复位值输入仍按极性在场才渲染', () => {
    expect(source).toContain("{('srst_polarity' in p) && binField(p.srst_value");
    expect(source).toContain("{('arst_polarity' in p) && binField(p.arst_value");
  });
});
