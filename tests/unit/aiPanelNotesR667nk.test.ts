import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667nk：AI 面板持久化提示与无宿主说明可被播报', () => {
  const src = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');

  it('警示行走 alert、普通注行走 status', () => {
    const i = src.indexOf('data-workbench-ai-persist-note');
    expect(src.slice(i, i + 140)).toContain("role={persistNote.startsWith('⚠') ? 'alert' : 'status'}");
  });

  it('无宿主说明是 alert', () => {
    const i = src.indexOf('data-workbench-ai-nohost');
    expect(src.slice(i, i + 80)).toContain('role="alert"');
  });
});
