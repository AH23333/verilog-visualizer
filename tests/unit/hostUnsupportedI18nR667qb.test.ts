import { afterEach, describe, expect, it } from 'vitest';
import { HostUnsupported } from '../../src/lib/host/host';
import { setLocaleForTest } from '../../src/i18n';

describe('R667qb：宿主能力错误随界面语言', () => {
  afterEach(() => { setLocaleForTest('zh-CN'); });

  it('英文档不再输出中文整句', () => {
    setLocaleForTest('en');
    const e = new HostUnsupported('acquireVsCodeApi', 'vscode');
    expect(e.message).toBe('Host vscode does not support acquireVsCodeApi');
  });
});
