import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(REPO, p), 'utf8');

/**
 * R667dw（c149）：模态框关闭钮的可读名。
 * 旧形只剩一个「×」字形，屏读只会念“乘号/按钮”，不知是关闭；补 aria-label 关闭。
 */
describe('R667dw 模态关闭钮可读名', () => {
  const files: Array<[string, string]> = [
    ['src/components/DffPortsModal.tsx', 'data-dffports-close=""'],
    ['src/components/FsmTableModal.tsx', 'data-fsm-close=""'],
    ['src/components/MemoryViewModal.tsx', 'data-testid="memory-close"'],
    ['src/components/MemPortsModal.tsx', 'data-memports-close=""'],
    ['src/components/SandboxExpandModal.tsx', 'data-testid="expand-close"'],
  ];
  for (const [file, anchor] of files) {
    it(`${file} 关闭钮有 aria-label`, () => {
      const src = read(file);
      const at = src.indexOf(anchor);
      expect(at, `${file} 关闭锚还在`).toBeGreaterThan(-1);
      const line = src.slice(src.lastIndexOf('<button', at), src.indexOf('>', at) + 1);
      expect(line, `${file} 缺 aria-label`).toContain("aria-label={t('关闭')}");
    });
  }
});
