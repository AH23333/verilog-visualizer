import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { checkpointErrorBody, checkpointErrorText } from '../../src/app/CheckpointInbox';
import { t } from '../../src/i18n';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/CheckpointInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R974：检查点读取失败双前缀', () => {
  const prefix = t('检查点读取失败：{msg}', { msg: '' });
  const inner = t('读取失败：');

  it('裸错误补一次产品前缀', () => {
    expect(checkpointErrorText('disk I/O error')).toBe(`${prefix}disk I/O error`);
  });

  it('已带「读取失败：」时剥掉内层，只留一次产品前缀', () => {
    expect(checkpointErrorText(`${inner}disk I/O error`)).toBe(`${prefix}disk I/O error`);
  });

  it('已带完整产品前缀时原样返回', () => {
    const raw = `${prefix}disk I/O error`;
    expect(checkpointErrorText(raw)).toBe(raw);
  });

  it('错误段接线走 helper，不再直接套模板', () => {
    const s = src();
    expect(s).toContain('{checkpointErrorBody(err)}');
    expect(s).not.toContain("t('检查点读取失败：{msg}', { msg: err })");
  });

  it('IdeError 正文不再重复「检查点读取失败」标题', () => {
    expect(checkpointErrorBody('disk I/O error')).toBe('disk I/O error');
    expect(checkpointErrorBody(`${inner}disk I/O error`)).toBe('disk I/O error');
    expect(checkpointErrorBody(`${prefix}disk I/O error`)).toBe('disk I/O error');
  });
});
