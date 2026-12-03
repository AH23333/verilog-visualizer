import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667ic：检查点回滚钮报编号', () => {
  it('三颗钮各报「第 N 号」与回退面', () => {
    const s = read('src/app/CheckpointInbox.tsx');
    expect(s).toContain('回退第 {n} 号检查点的会话');
    expect(s).toContain('回退第 {n} 号检查点的代码');
    expect(s).toContain('回退第 {n} 号检查点的会话和代码');
    expect(read('src/i18n/en.ts')).toContain('\'回退第 {n} 号检查点的会话\'');
  });
});
