import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/WaveformPanel.tsx'), 'utf8');

describe('R667hp：波形关闭钮具名', () => {
  it('纯图标 X 钮补 aria-label', () => {
    const s = src();
    expect(s).toContain('data-testid="wave-close" title={t(\'关闭波形图\')} aria-label={t(\'关闭波形图\')}');
  });
});
