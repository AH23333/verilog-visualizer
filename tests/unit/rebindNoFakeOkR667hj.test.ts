import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/components/RebindDialog.tsx'), 'utf8');

describe('R667hj：换绑窗去掉同义「确定」假应用钮', () => {
  it('行点击即换绑，尾部只剩取消', () => {
    const s = src();
    expect(s).not.toContain("t('确定')");
    expect(s).toContain('data-rebind-close');
  });
});
