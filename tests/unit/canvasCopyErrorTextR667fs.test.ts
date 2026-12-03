import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/canvas/canvasCommands.ts'), 'utf8');

describe('R667fs：画布复制失败收口 errorText', () => {
  it('本地 errorMessage 退役，空错误不再念成 undefined', () => {
    const s = src();
    expect(s).toContain("import { errorText } from '../app/errorText';");
    expect(s).toContain("message: errorText(e, 240)");
    expect(s).not.toContain('const errorMessage =');
    expect(s).not.toContain('return String(e);');
  });
});
