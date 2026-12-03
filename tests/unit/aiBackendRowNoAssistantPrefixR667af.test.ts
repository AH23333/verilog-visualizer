import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8').replace(/\r\n/g, '\n');

/**
 * R667af（c54）/ R667am（c61）：AI 面板状态行不重复后端身份。
 * c54 去掉「助手 ·」前缀；c61 连 speaker 文本一并收掉——后端名只由下拉念一次。
 */
describe('R667af/R667am AI 状态行不重复后端名', () => {
  const panel = read('src/app/AIPanel.tsx');

  it('状态行只留失败/未就绪提示，健康态不再念 speaker', () => {
    expect(panel).not.toContain('speaker');
    expect(panel).not.toContain('{t(\'助手\')} · {speaker}');
    expect(panel).toContain('const statusNote = failed');
    expect(panel).toContain('{statusNote && (');
  });
});
