import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(process.cwd(), 'src/app/useAgentConnection.ts'), 'utf8');

describe('R667op：连接草稿只认语义标量，不被轮询对象打回', () => {
  it('effect 通过 ref 取当下 agent，依赖仍是四个标量', () => {
    expect(src).toContain('const agentRef = useRef(agent);');
    expect(src).toContain('agentRef.current = agent;');
    expect(src).toContain('setDraft(draftFromAgent(agentRef.current))');
    expect(src).toContain('[agent?.backend, agent?.baseUrl, agent?.model, agent?.apiKeyPresent]');
  });

  it('apiKeyPresent 只喂三项事实，不再把整对象塞进 useMemo', () => {
    expect(src).toContain('const agentBackend = agent?.backend;');
    expect(src).toContain('() => canPreserveApiKey(');
    expect(src).toContain('agentBackend === undefined ? null : { backend: agentBackend, baseUrl: agentBaseUrl, apiKeyPresent: !!agentApiKeyPresent }');
    expect(src).toContain('[agentApiKeyPresent, agentBackend, agentBaseUrl, draft.providerId, draft.baseUrl]');
  });
});
