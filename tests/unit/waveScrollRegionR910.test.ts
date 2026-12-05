import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(__dirname, '../../src/components/WaveformPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R910 波形通道滚动区键盘不可达', () => {
  it('滚动容器可聚焦且带区域名', () => {
    expect(src).toContain('<div ref={wrapRef} tabIndex={0} role="region" aria-label={t(\'波形通道\')} style={{ overflowY: \'auto\', padding: \'2px 0\' }}>');
  });
});
