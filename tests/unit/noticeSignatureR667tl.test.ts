import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/app/notice.ts'), 'utf8');

describe('R667tl：toast 内件按内容签名重挂（旁颗到达不抽焦点）', () => {
  it('签名含 级别/文案/动作钮名；replaceChildren 只在签名变化分支里', () => {
    const s = src();
    expect(s).toContain("const sig = it.severity + '\\u0000' + it.text + '\\u0000' + (it.action?.label ?? '')");
    expect(s).toContain("if (node.getAttribute('data-vv-sig') !== sig)");
    expect(s).toContain("node.setAttribute('data-vv-sig', sig)");
    const guardAt = s.indexOf("if (node.getAttribute('data-vv-sig') !== sig)");
    const replaceAt = s.indexOf('node.replaceChildren()');
    expect(guardAt).toBeGreaterThan(0);
    expect(replaceAt).toBeGreaterThan(guardAt);
  });

  it('⛔ 无签名守卫的裸 replaceChildren（旁颗同步会清掉焦点所在钮）', () => {
    const s = src();
    const hits = s.match(/node\.replaceChildren\(\)/g) ?? [];
    expect(hits).toHaveLength(1);
    const before = s.slice(0, s.indexOf('node.replaceChildren()'));
    expect(before.slice(-160)).toContain('data-vv-sig');
  });
});
