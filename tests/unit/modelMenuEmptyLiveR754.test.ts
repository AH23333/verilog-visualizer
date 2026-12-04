import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R754：模型菜单空态进入 live region', () => {
  it('名册为空时「暂无可用模型」被播报', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8').replace(/\r\n/g, '\n');
    expect(s).toMatch(/<div role="status" style=\{\{ padding: '5px 7px'/);
  });
});
