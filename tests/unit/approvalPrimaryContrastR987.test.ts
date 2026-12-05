import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R987：审批卡主操作钮对比度', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8').replace(/\r\n/g, '\n');

  it('主操作钮走按钮令牌，不再用浅靛 hover 填充', () => {
    expect(source).toContain("const background = primary ? 'var(--button-bg)'");
    expect(source).toContain("const border = primary ? 'var(--button-bg)'");
    expect(source).toContain("const color = primary ? 'var(--button-fg)'");
    expect(source).not.toContain("primary ? 'var(--accent-hover)'");
  });

  it('hover 只压暗主钮，保留白字对比', () => {
    expect(source).toContain("filter: hover && !disabled && primary ? 'brightness(0.92)' : undefined");
  });
});
