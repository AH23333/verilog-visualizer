import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667wu：模型名/设置草稿 Esc 让位输入法组合态', () => {
  it('壳侧与画布侧模型框、设置页两格草稿都先让 imeComposing', () => {
    const ai = readFileSync(resolve(process.cwd(), 'src/app/AIPanel.tsx'), 'utf8');
    const chat = readFileSync(resolve(process.cwd(), 'src/canvas/ChatPanel.tsx'), 'utf8');
    const settings = readFileSync(resolve(process.cwd(), 'src/canvas/SettingsPanel.tsx'), 'utf8');
    expect(ai).toMatch(/if \(imeComposing\(e\.nativeEvent\)\) return;\s*\r?\n\s*\/\/ R667vq/);
    expect(chat).toMatch(/if \(imeComposing\(e\.nativeEvent\)\) return;\s*\r?\n\s*if \(e\.key === 'Escape'\)/);
    expect(settings.match(/if \(imeComposing\(e\.nativeEvent\)\) return;/g)?.length).toBe(2);
    for (const src of [ai, chat, settings]) {
      const at = src.indexOf("if (e.key === 'Escape')");
      expect(at).toBeGreaterThan(-1);
      expect(src.indexOf('if (imeComposing(e.nativeEvent)) return;')).toBeLessThan(at);
    }
  });
});
