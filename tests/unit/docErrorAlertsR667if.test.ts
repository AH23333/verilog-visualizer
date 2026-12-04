import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = () => readFileSync(resolve(process.cwd(), 'src/doc/DocApp.tsx'), 'utf8');

describe('R667if：文档页三张错误脸报警', () => {
  it('保存失败/策略拒/绑定落盘失败都是 alert', () => {
    const s = src();
    // R667su：role=alert 从整条横幅下移到文本 span——横幅里带「知道了」按钮，
    // 若容器是 alert，按钮增删也会被反复播报。锚点留在横幅、播报落在句子。
    for (const [anchor, sentence] of [
      ['data-doc-save-error', "这一版没能写进文件"],
      ['data-doc-refused', 'saveRefused'],
      ['data-doc-bindfail', 'bindFail'],
    ] as const) {
      const re = new RegExp(anchor + '[\\s\\S]{0,420}?<span role="alert">');
      expect(s, `${anchor} 内层 alert`).toMatch(re);
      expect(s, `${sentence} 句子在册`).toContain(sentence);
    }
  });
});
