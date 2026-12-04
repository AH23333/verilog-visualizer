import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AgentToolCard } from '../../src/app/AgentToolCard';

describe('R670：工具卡收起时 aria-controls 不指向缺席节点', () => {
  it('收起态只报 aria-expanded=false，不挂 aria-controls', () => {
    const html = renderToStaticMarkup(createElement(AgentToolCard, {
      toolName: 'verilog-visualizer_tools_list',
      args: { command: 'verilog-visualizer_tools_list' },
      result: { stdout: '[{"name":"fs.writeTextFile"}]', exitCode: 0 },
    }));
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('aria-controls=');
    expect(html).not.toContain('data-workbench-ai-tool-detail');
  });

  it('控制关系只在展开态给出，和详情挂载同一条件', () => {
    const source = readFileSync(resolve(process.cwd(), 'src/app/AgentToolCard.tsx'), 'utf8');
    expect(source).toContain('aria-controls={expanded ? detailId : undefined}');
    expect(source).toContain('{expanded && (');
  });
});
