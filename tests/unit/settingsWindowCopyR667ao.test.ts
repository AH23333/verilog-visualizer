import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

describe('R667ao 设置窗口段说明收短', () => {
  it('页脚只留来源优先级，旧长句与换根行话退场', () => {
    const s = read('src/canvas/SettingsPanel.tsx');
    expect(s).not.toContain('在哪一扇窗打开：on＝新窗、off＝本窗、prompt＝每次问。桌面壳「本窗」＝同进程原子换根');
    expect(s).not.toContain('存在本机用户设置，跨工程恒效');
    expect(s).toContain("t('本机设置跨工程生效；工程 settings.json 写了同一颗时以工程值为准。')");
  });

  it('窗口模式仍念 VS Code 原码，搜索词保留', () => {
    const s = read('src/canvas/SettingsPanel.tsx');
    expect(s).toContain('{s.enumOf.map((o) => <option key={o} value={o}>{o}</option>)}');
    expect(s).toContain("t('窗口打开方式：新窗、本窗、每次问')");
  });
});
