import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('R667pp：欢迎页头不再嵌 banner 地标', () => {
  it('welcome-head 用 div，页面唯一 banner 留给标题栏', () => {
    const s = readFileSync(resolve(process.cwd(), 'src/app/Home.tsx'), 'utf8');
    expect(s).toContain('<div className="welcome-head">');
    expect(s).not.toContain('<header className="welcome-head">');
  });
});
