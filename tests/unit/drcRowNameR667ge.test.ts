import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8');

describe('R667ge：DRC 条目报出非法原因', () => {
  it('每条非法连接有含原因的可读名', () => {
    expect(read('src/components/SandboxSidebar.tsx')).toContain('aria-label={t(\'定位非法连线：{msg}\', { msg: iss.msg })}');
    expect(read('src/i18n/en.ts')).toContain('\'定位非法连线：{msg}\'');
  });
});
