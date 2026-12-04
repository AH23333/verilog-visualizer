import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R834：状态栏行号钮的可访问名保住当前位置', () => {
  it('aria-label 由 posText 拼出，不再只报「转到行」把行列读数吞掉', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/StatusBar.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toContain('aria-label={`${posText}，${t(\'转到行（Ctrl+G）\')}`}');
    expect(s).toContain('{posText}');
  });
});
