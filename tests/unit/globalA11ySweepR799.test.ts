import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = (): string => readFileSync(resolve(process.cwd(), 'src/index.css'), 'utf8').replace(/\r\n/g, '\n');

describe('R799–R802：全局可及性兜底', () => {
  it('R799 占位符不再半透明', () => {
    expect(css()).toMatch(/input::placeholder,\s*textarea::placeholder \{\s*color: var\(--text-muted\);\s*opacity: 1;\s*\}/);
  });
});
