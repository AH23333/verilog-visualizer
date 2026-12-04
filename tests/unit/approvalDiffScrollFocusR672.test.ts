import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R672：审批改动预览可键盘滚动', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/app/AgentApprovalInbox.tsx'), 'utf8');
  const at = source.indexOf('id={bodyId}');
  const block = source.slice(at, at + 520);

  it('220/360px 裁区进 Tab 序', () => {
    expect(block).toContain('tabIndex={0}');
  });

  it('滚动区有区域名，且与展开钮的控制目标同一颗节点', () => {
    expect(block).toContain('role="region"');
    expect(block).toContain("aria-label={t('改动预览（{add} 行新增、{del} 行删除）', { add, del })}");
    expect(source).toContain('aria-controls={bodyId}');
  });
});
