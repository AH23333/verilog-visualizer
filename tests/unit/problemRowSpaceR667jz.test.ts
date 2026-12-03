import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

describe('R667jz：问题行 Space 同 Enter', () => {
  it('问题行 role=button 支持 Space 激活', () => {
    expect(src()).toContain("if ((e.key === 'Enter' || e.key === ' ') && (r.line !== null || r.source === 'bind'))");
  });
});
