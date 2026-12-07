import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mi：活动栏当前视图', () => {
  it('五个侧栏视图钮同时报当前项', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8');
    expect((s.match(/aria-current=\{sideVisible && sideView === '[a-z]+' \? 'true' : undefined\}/g) ?? []).length).toBe(5);
  });
});
