import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(__dirname, '../../src/components/Canvas.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R909 编译画布数值输入格没有可访问名', () => {
  it('从所属 cell 的 label/net 生成 aria-label/title', () => {
    expect(src).toContain("querySelectorAll<HTMLInputElement>('.valinput input')");
    expect(src).toContain("model?.get?.('label') || model?.get?.('net')");
    expect(src).toContain("t('「{name}」的值', { name })");
    expect(src).toContain("input.setAttribute('aria-label', text)");
    expect(src).toContain('if (!input.title) input.title = text;');
  });

  it('初次 displayOn 后与异步 render:done 后都补名', () => {
    const display = src.indexOf('const paper = circuit.displayOn(wrapper);');
    const first = src.indexOf('labelValueInputs();', display);
    expect(display).toBeGreaterThan(-1);
    expect(first).toBeGreaterThan(display);
    expect(first - display).toBeLessThan(120);

    const done = src.indexOf("paper.on?.('render:done'");
    const second = src.indexOf('labelValueInputs();', done);
    expect(done).toBeGreaterThan(-1);
    expect(second).toBeGreaterThan(done);
  });
});
