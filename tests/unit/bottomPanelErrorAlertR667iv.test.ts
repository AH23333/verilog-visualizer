import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/BottomPanel.tsx'), 'utf8');

describe('R667iv：底栏诊断读档失败报警', () => {
  it('问题页与输出页的错误行都是 alert', () => {
    const s = src();
    expect((s.match(/data-workbench-panel-error role="alert"/g) ?? []).length).toBe(2);
  });
});
