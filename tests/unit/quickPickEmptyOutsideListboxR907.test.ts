import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = (): string => readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R907：QuickPick 空态不再塞进 listbox', () => {
  it('listbox 只装 option，空态 status 是它的兄弟', () => {
    const s = src();
    const lb = s.indexOf('id="qi-list" role="listbox"');
    const empty = s.indexOf('{items.length === 0 && (');
    expect(lb).toBeGreaterThan(-1);
    expect(empty).toBeGreaterThan(lb);
    expect(s.slice(lb, empty)).not.toContain('role="status"');
    expect(s.slice(empty)).toContain('<div role="status"');
  });
});
