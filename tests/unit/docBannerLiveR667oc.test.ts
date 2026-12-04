import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667oc：文档三条错误横幅的活区只包正文，确认钮同级', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/doc/DocApp.tsx'), 'utf8');

  it.each(['data-doc-save-error', 'data-doc-refused', 'data-doc-bindfail'])('%s 的 alert 落在文本 span', (marker) => {
    const i = src.indexOf(marker);
    expect(i).toBeGreaterThan(-1);
    const block = src.slice(i, i + 900);
    expect(block).toContain('<span role="alert"');
    expect(block).not.toContain(`${marker} role="alert"`);
    expect(block.indexOf('<button')).toBeGreaterThan(block.indexOf('<span role="alert"'));
  });
});
