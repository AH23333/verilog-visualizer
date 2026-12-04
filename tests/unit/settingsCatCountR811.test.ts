import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R811：设置分类选中态的计数跟随正文字色', () => {
  const s = (): string => readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('选中分类的计数不再固定 text-secondary', () => {
    expect(s()).toContain("color: focus === g.id ? 'inherit' : 'var(--text-secondary)'");
  });
});
