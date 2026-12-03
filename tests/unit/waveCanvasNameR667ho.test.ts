import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667ho：波形画布对屏读有名字', () => {
  it('canvas 是 img 角色并报信号条数/时间窗', () => {
    const s = read('src/components/WaveformPanel.tsx');
    expect(s).toContain('<canvas ref={canvasRef} role="img"');
    expect(s).toContain('波形画布：{count} 条信号，显示最近 {ticks} 个周期');
    expect(s).toContain('波形画布：没有命名连线可显示');
    expect(read('src/i18n/en.ts')).toContain('\'波形画布：{count} 条信号');
  });
});
