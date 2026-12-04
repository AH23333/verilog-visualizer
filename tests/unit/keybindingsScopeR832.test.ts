import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R832：快捷键表列头显式声明列作用域', () => {
  it('五颗 th 都带 scope="col"', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/KeybindingsView.tsx'), 'utf8').replace(/\r\n/g, '\n');
    const head = s.slice(s.indexOf('<thead>'), s.indexOf('</thead>'));
    expect((head.match(/<th scope="col"/g) || []).length).toBe(5);
  });
});
