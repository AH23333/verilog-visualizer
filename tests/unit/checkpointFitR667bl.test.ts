import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CP_FIT_INSET, CP_ROWS_FLOOR, fitCheckpointRows } from '../../src/app/checkpointFit';

const root = join(__dirname, '..', '..');
const src = readFileSync(join(root, 'src/app/CheckpointInbox.tsx'), 'utf8');

describe('R667bl 检查点册子按会话视口收高', () => {
  it('真窗读数：host 381、chrome 160 ⇒ 205（⛔ 再吃 440）', () => {
    expect(fitCheckpointRows(381, 160, 440)).toBe(381 - 160 - CP_FIT_INSET);
  });

  it('compact 帽更小＝两帽取小；矮到地板就停 90', () => {
    expect(fitCheckpointRows(381, 160, 90)).toBe(90);
    expect(fitCheckpointRows(150, 160, 440)).toBe(CP_ROWS_FLOOR);
  });

  it('量不到高度＝null（回落原 CSS 帽，⛔ 当已矮）', () => {
    expect(fitCheckpointRows(0, 160, 440)).toBeNull();
    expect(fitCheckpointRows(-1, 160, 440)).toBeNull();
    expect(fitCheckpointRows(381, -1, 440)).toBeNull();
  });

  it('接线：行盒吃现算帽，宿主 resize 重算', () => {
    expect(src).toContain("maxHeight: rowsMax === null ? 'var(--ai-inbox-rows-max, 440px)' : `${rowsMax}px`");
    expect(src).toContain('new ResizeObserver');
    expect(src).toContain('checkpointAvailableHeight(host.clientHeight');
    expect(src).toContain('fitCheckpointRows(available, chrome');
  });
});
