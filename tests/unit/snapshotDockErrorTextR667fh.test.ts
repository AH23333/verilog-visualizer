import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/hooks/useSnapshots.ts'), 'utf8');

describe('R667fh：快照坞错误收口 errorText', () => {
  it('列版与退回两处都走 errorText', () => {
    const s = src();
    expect(s).toContain("import { errorText } from '../app/errorText'");
    expect(s.match(/setErr\(errorText\(e, 200\)\)/g)).toHaveLength(3);
    expect(s).not.toContain('setErr(String(e))');
  });
});
