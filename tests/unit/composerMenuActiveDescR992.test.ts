/**
 * R992：权限/模型下拉的选中/悬停行底色 `--ide-list-active`（真窗 #04395e），
 * 选项说明仍是 `--ide-chrome-muted`（#9d9d9d）＝4.42:1，10.5px 说明低于 AA 4.5。
 * 修：当前 active 行的说明跟标签一起升到 `--ide-chrome-fg`（#ccc，压 #04395e≈9.9）；
 * 非 active 行仍用 muted（压菜单底≈6.1）。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const src = readFileSync(resolve(process.cwd(), 'src/app/AgentComposerControls.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R992 权限/模型下拉选中行说明对比度', () => {
  it('说明色随 active 行切换', () => {
    expect(src).toContain("color: i === active ? 'var(--ide-chrome-fg)' : 'var(--ide-chrome-muted)'");
  });

  it('非 active 行仍保留次级说明色与 10.5px 字号', () => {
    expect(src).toContain("fontSize: 10.5 }}>{option.description}</div>");
  });
});
