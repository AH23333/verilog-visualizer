/**
 * R1010：存储器内容弹窗的说明由两句独立翻译拼成——英文第一句以 `x.` 收尾，
 * 第二句直接相邻会渲染成 `x.Edits are written…`（800 档甚至断行成 `x.` / `Edits`）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const src = readFileSync(join(__dirname, '..', '..', 'src/components/MemoryViewModal.tsx'), 'utf8')
  .replace(/\r\n/g, '\n');

describe('R1010：存储器说明句间空格', () => {
  it('第二句带显式前导空格，⛔ 两句裸相邻', () => {
    expect(src).toContain("{mem ? ` ${t('修改立即写入运行中的电路。')}` : t('（引擎未运行，仅展示）')}");
    expect(src).not.toContain("{mem ? t('修改立即写入运行中的电路。') : t('（引擎未运行，仅展示）')}");
  });
});
