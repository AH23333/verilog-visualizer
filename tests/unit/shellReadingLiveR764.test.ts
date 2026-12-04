import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R764：编辑器/资源管理器读取中进入 live region', () => {
  it('两处「读取中…」都带 status', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/IdeShell.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect((s.match(/<p className="d" role="status" aria-live="polite">\{t\('读取中…'\)\}<\/p>/g) ?? []).length).toBe(2);
  });
});
