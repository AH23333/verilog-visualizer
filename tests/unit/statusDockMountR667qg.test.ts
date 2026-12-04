import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/lib/host/statusDock.ts'), 'utf8').replace(/\r\n/g, '\n');

describe('R667qg 姿态角标随状态栏挂载搬家', () => {
  it('boot 即观察（body 的 shell 标记当时还没写），搬进 footer 即断开', () => {
    expect(src).not.toMatch(/if \(document\.body\.dataset\.ideShell === '1'/);
    expect(src).toContain('new MutationObserver(() => {');
    expect(src).toContain('migrateIntoStatusbar();');
    expect(src).toContain("host?.parentElement?.matches('[data-workbench-statusbar]')");
    expect(src).toContain('mo.disconnect();');
    expect(src).toContain('childList: true, subtree: true');
  });

  it('有 15s 收枪，不常驻观察', () => {
    expect(src).toContain('setTimeout(() => mo.disconnect(), 15000)');
    const block = src.slice(src.indexOf('new MutationObserver'));
    expect(block).toContain('mo.disconnect()');
    expect(block.indexOf('mo.disconnect()')).toBeLessThan(block.indexOf('void refresh()'));
  });
});
