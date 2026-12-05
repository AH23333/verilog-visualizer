import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (p: string) => readFileSync(resolve(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

describe('R989：剩余强调色文字改用可读链接色', () => {
  it('审批卡“更多”链接用 --link', () => {
    expect(read('src/app/AgentApprovalInbox.tsx')).toContain("color: 'var(--link)'");
  });

  it('沙盒“输入/输出”激活态与“查看内部电路”用 --link', () => {
    expect(read('src/components/SandboxToolbar.tsx')).toContain("borderColor: 'var(--accent)', color: 'var(--link)'");
    expect(read('src/components/SandboxSidebar.tsx')).toContain("fontSize: 'var(--fs-xs)', color: 'var(--link)'");
  });

  it('画布 tick 读数用 --link', () => {
    expect(read('src/canvas/CanvasToolbar.tsx')).toContain("fontSize: 'var(--fs-xs)', color: 'var(--link)', fontWeight: 600");
  });
});
