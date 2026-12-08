import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667mk：首页忙碌态', () => {
  it('开工程/新建/初始化/示例/开窗任一在跑时首页报 aria-busy', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');
    // R667sb：openBusy（最近工程/打开文件夹在途）后来也并入忙碌态——旧钉只认前三个，
    // 少了这颗会出现「正在开窗但读屏听不到忙」的空窗。92-1：revealDirBusy（文件管理器
    // 打开在途）第五颗并入。按现形五路并钉。
    expect(s).toContain('aria-busy={busy || initBusy || exampleBusy !== null || revealDirBusy || openBusy}');
  });
});
