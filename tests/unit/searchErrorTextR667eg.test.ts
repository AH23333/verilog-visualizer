import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const src = readFileSync(join(REPO, 'src/app/SearchView.tsx'), 'utf8');

/** R667eg（c159）：全局搜索的搜索/替换失败都走共享错误文本。 */
describe('R667eg 搜索面板错误文本', () => {
  it('搜索失败与两处替换失败都走 errorText，本地 why 退役', () => {
    expect(src).not.toContain('const why =');
    expect(src).toContain('error: errorText(e)');
    expect(src.match(/替换没能落盘：\{msg\}', \{ msg: errorText\(e\) \}/g)).toHaveLength(2);
  });
});
