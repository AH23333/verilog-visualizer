/**
 * R922：1120 档命令中心可见名 `.tb-cc-name` 被 372px 窗格截断（长文件名 scrollWidth 858），
 * span 没有 title，父按钮 title 只写「命令面板（Ctrl+Shift+P）」——悬停读不到完整窗题。
 * 修：span 挂 title={windowTitle}。
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const tsx = readFileSync(resolve(process.cwd(), 'src/app/TitleBar.tsx'), 'utf8').replace(/\r\n/g, '\n');

describe('R922：命令中心截断名补全', () => {
  it('可见名 span 挂完整窗题', () => {
    expect(tsx).toContain('<span className="tb-cc-name" title={windowTitle}>{windowTitle}</span>');
  });
});
