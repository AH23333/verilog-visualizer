import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R782：波形面板头三颗按钮 24px 点击地板', () => {
  it('CSV、PNG、关闭都带 minHeight: 24', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/components/WaveformPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect((s.match(/style=\{\{ minHeight: 24, background: 'transparent', color: 'var\(--text-muted\)' \}\}/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });
});
