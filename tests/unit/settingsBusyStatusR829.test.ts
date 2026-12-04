import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R829：设置行写入态进 live region', () => {
  it('「写入中…」不再是一块无声的瞬时文本', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain("<span role=\"status\" style={{ opacity: 0.7 }}>{t('写入中…')}</span>");
  });
});
