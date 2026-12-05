import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/SnapshotDialog.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R961：快照清单失败时不再同时念“仍在读取”', () => {
  it('错误态压过加载态：加载句只在无错且无数据时出现', () => {
    const s = src();
    expect(s).toContain('{loading && !data && !err && <p className="d" data-snap-loading');
    expect(s, '错误句必须仍在，且是 alert').toContain('data-snap-error role="alert"');
  });
});
