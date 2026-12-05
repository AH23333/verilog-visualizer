/**
 * R914：ChatPanel 抬头那颗 AI 服务下拉固定 110px，选中的「罐头演示（mock）」
 * 只显示到「罐头演示（m」，select 本身又没有 title——800/320/280 三档都看不全，
 * 悬停也没有补全。修：把当前选项 label 挂到 select 的 title（读完/无 agent 时读「在读…」）。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R914：ChatPanel 服务下拉补全当前项', () => {
  it('select title 取当前 backend 的 label', () => {
    expect(src).toContain("title={agent ? backendLabel(agent.backend, agent.rows.find((r) => r.id === agent.backend)?.label ?? agent.backend) : t('在读…')}");
  });
});
