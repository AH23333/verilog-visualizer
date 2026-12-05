import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getActiveRequest, showPick, finishRequest, type QuickPickItem } from '../../src/app/quickInput/quickInputService';

const source = (): string => readFileSync(resolve(process.cwd(), 'src/app/quickInput/QuickInputLayer.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R902 QuickPick 零匹配按 Enter 被当取消', () => {
  it('无活动项时 Enter 不再结算成 undefined（取消）', () => {
    const s = source();
    expect(s).toContain("else if (e.key === 'Enter') {");
    expect(s).toContain('if (items[index]) pick(items[index]);');
    expect(s).not.toContain("else if (e.key === 'Enter') { e.preventDefault(); pick(items[index]); }");
  });

  it('取消语义仍是 undefined：只有遮罩/Esc 该走它', async () => {
    const items: QuickPickItem[] = [{ id: '1', label: 'one' }];
    const p = showPick({ items });
    finishRequest(getActiveRequest()!, undefined);
    await expect(p).resolves.toBeUndefined();
  });
});
