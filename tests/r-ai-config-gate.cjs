// AI 面板共享连接配置活证：真实点击预设/自定义供应商，测试只读，保存原子一发。
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const PW = require(path.join(ROOT, 'node_modules/playwright-core'));
const DH = require(path.join(ROOT, 'tests/_dochost.cjs'));
const DESK = require(path.join(ROOT, 'tests/_deskhost.cjs'));
const UI = require(path.join(ROOT, 'tests/_ui.cjs'));
const PORT = 1700;
const APP_URL = `http://localhost:${PORT}/app.html`;
const C = {
  panel: '[data-workbench-ai-panel]',
  backend: '[data-workbench-ai-backend]',
  unavailable: '[data-workbench-ai-backend-unavailable]',
  toggle: '[data-workbench-ai-config-toggle]',
  demo: '[data-workbench-ai-demo-warning]',
  root: '[data-workbench-ai-connection-config]',
  provider: '[data-workbench-ai-connection-provider]',
  baseurl: '[data-workbench-ai-connection-baseurl]',
  model: '[data-workbench-ai-connection-model]',
  models: '[data-workbench-ai-connection-models]',
  apikey: '[data-workbench-ai-connection-apikey]',
  clear: '[data-workbench-ai-connection-apikey-clear]',
  test: '[data-workbench-ai-connection-test]',
  save: '[data-workbench-ai-connection-save]',
  testStatus: '[data-workbench-ai-connection-test-status]',
  saveStatus: '[data-workbench-ai-connection-save-status]',
  modelsError: '[data-workbench-ai-connection-models-error]',
};
const until = (page, fn, arg, timeout = 10000) => page.waitForFunction(fn, arg, { timeout });
let pass = 0; let fail = 0;
const ok = (n, e) => { pass++; console.log('  PASS ' + n + (e ? ' — ' + String(e).slice(0, 140) : '')); };
const bad = (n, e) => { fail++; console.log('  FAIL ' + n + ' — ' + String(e).slice(0, 300)); };
const check = (n, value, detail) => value ? ok(n, detail) : bad(n, detail);
try { process.on('exit', () => UI.reapViteByPort(PORT)); } catch { }

async function chooseNative(page, selector, value, expectedModel) {
  const options = await page.locator(`${selector} option`).evaluateAll((nodes) => nodes.map((node) => node.value));
  const index = options.indexOf(value);
  if (index < 0) throw new Error(`native select ${selector} has no option ${value}`);
  await page.locator(selector).click();
  await page.keyboard.press('Home');
  for (let i = 0; i < index; i++) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await until(page, ({ selector, value }) => document.querySelector(selector)?.value === value, { selector, value });
  if (expectedModel !== undefined) {
    await until(page, ({ model, value }) => document.querySelector(model)?.value === value, { model: C.model, value: expectedModel });
  }
}

async function snapshot(page) {
  return page.evaluate(() => {
    const h = window.__vvHost.hist;
    return {
      configs: (h.agentConfigs || []).length,
      tests: (h.connectionTests || []).length,
      commands: (h.connectionTestCommands || []).length,
      backend: window.__vvState?.agentState?.backend || null,
      state: window.__vvState?.agentState ? JSON.parse(JSON.stringify(window.__vvState.agentState)) : null,
    };
  });
}

async function boundary(page, kind, expected, phase) {
  const before = await snapshot(page);
  await page.click(kind === 'test' ? C.test : C.save);
  await page.waitForSelector(`${kind === 'test' ? C.testStatus : C.saveStatus}[data-state="${phase}"]`, { timeout: 10000 });
  return page.evaluate(({ kind, expected, before }) => {
    const h = window.__vvHost.hist;
    const configs = h.agentConfigs || [];
    const tests = h.connectionTests || [];
    const commands = h.connectionTestCommands || [];
    const calls = kind === 'test' ? tests : configs;
    const call = calls[calls.length - 1] || {};
    const cfg = call.config && typeof call.config === 'object' ? call.config : {};
    const expectedCfg = expected.config || {};
    const keys = Object.keys(cfg).sort();
    const expectedKeys = Object.keys(expectedCfg).sort();
    const exact = call.backend === expected.backend
      && JSON.stringify(keys) === JSON.stringify(expectedKeys)
      && expectedKeys.every((key) => cfg[key] === expectedCfg[key]);
    const state = window.__vvState?.agentState ? JSON.parse(JSON.stringify(window.__vvState.agentState)) : null;
    return {
      before,
      configDelta: configs.length - before.configs,
      testDelta: tests.length - before.tests,
      commandDelta: commands.length - before.commands,
      lastCommand: commands[commands.length - 1] || '',
      exact,
      backend: state?.backend || null,
      state,
    };
  }, { kind, expected, before });
}

async function secretSafety(page, key) {
  return page.evaluate(({ key, apikey }) => {
    const storage = Object.keys(localStorage).map((name) => localStorage.getItem(name) || '')
      .concat(Object.keys(sessionStorage).map((name) => sessionStorage.getItem(name) || '')).join('\n');
    const state = window.__vvState?.agentState || {};
    const status = (window.__vvHost.hist.agentStatuses || []).slice(-1)[0] || {};
    return {
      body: !document.body.innerText.includes(key),
      html: !document.documentElement.innerHTML.includes(key),
      inputBlank: (document.querySelector(apikey)?.value || '') === '',
      storage: !storage.includes(key),
      state: !JSON.stringify(state).includes(key),
      status: !Object.prototype.hasOwnProperty.call(status, 'apiKey') && !JSON.stringify(status).includes(key),
    };
  }, { key, apikey: C.apikey });
}

(async () => {
  let server = null, browser = null;
  server = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort'], { windowsHide: true, cwd: ROOT, stdio: 'pipe' });
  const deadline = Date.now() + 40000;
  let ready = false;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite exited early: ${server.exitCode}`);
    try { const r = await fetch(APP_URL); if (r.ok) { ready = true; break; } } catch { }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!ready) throw new Error('Vite did not become ready');
  browser = await PW.chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const perr = [];
  page.on('pageerror', (e) => perr.push(String(e.message).slice(0, 160)));
  try {
    const rows = [
      { id: 'mock', label: '罐头演示（mock）', bin: 'node', envKey: 'VV_NODE', available: true, why: '' },
      { id: 'aider', label: 'Aider', bin: 'aider', envKey: 'VV_AIDER_BIN', available: true, why: '' },
      { id: 'claude', label: 'Claude Code', bin: 'claude', envKey: 'VV_CLAUDE_BIN', available: false, why: '测试环境未安装' },
      { id: 'opencode', label: 'opencode（Agent 地基线）', bin: 'opencode', envKey: 'VV_OPENCODE_BIN', available: false, why: '测试环境未安装' },
    ];
    await DH.installFakeHost(page, {
      seedId: 'ai-config-' + Date.now(), tauri: true,
      status: { projectRoot: 'D:\\ai' }, agentRows: rows,
      agentStates: {},
      connectionTestResult: { ok: true, status: 200, message: 'fixture connected', models: [] },
      ocModels: { models: [], defaultModel: '', modelsError: 'fixture roster offline', sidecarUp: false },
      files: { 'top.v': 'module top; endmodule\n' },
    });
    await DESK.installDeskOps(page, {});
    await UI.boot(page, APP_URL, { marker: 'a.card' });
    await page.waitForSelector(C.panel, { timeout: 15000 });
    await until(page, () => document.querySelector('[data-workbench-ai-backend]')?.value === 'mock');

    const initial = await page.evaluate((c) => ({
      toggle: !!document.querySelector(c.toggle),
      toggleText: document.querySelector(c.toggle)?.textContent || '',
      demo: document.querySelector(c.demo)?.textContent || '',
      root: !!document.querySelector(c.root),
      model: !!document.querySelector(c.model),
      claudeDisabled: document.querySelector(`${c.backend} option[value="claude"]`)?.disabled,
      opencodeDisabled: document.querySelector(`${c.backend} option[value="opencode"]`)?.disabled,
    }), C);
    check('[1] 默认 mock 就有 API 配置入口', initial.toggle && initial.toggleText.includes('API 配置'), initial.toggleText);
    check('[2] 演示身份明说且不假装真实 AI', initial.demo.includes('预设内容') && initial.demo.includes('不能回答'), initial.demo);
    check('[3] 默认不摆共享连接字段', !initial.root && !initial.model);
    check('[4] 本机缺失的后端仍可选', initial.claudeDisabled === false && initial.opencodeDisabled === false,
      JSON.stringify({ claude: initial.claudeDisabled, opencode: initial.opencodeDisabled }));

    await page.click(C.toggle);
    await page.waitForSelector(C.root);
    await page.waitForSelector(C.modelsError);
    const opened = await page.evaluate((c) => ({
      provider: !!document.querySelector(c.provider),
      model: !!document.querySelector(c.model),
      password: document.querySelector(c.apikey)?.type === 'password',
      test: !!document.querySelector(c.test),
      save: !!document.querySelector(c.save),
      modelsError: document.querySelector(c.modelsError)?.textContent || '',
    }), C);
    check('[5] 共享连接根与全部动作控件可见', opened.provider && opened.model && opened.password && opened.test && opened.save);
    check('[6] 名册失败仍保留手输模型出口', opened.modelsError.includes('fixture roster offline'), opened.modelsError);

    await chooseNative(page, C.provider, 'anthropic', 'claude-sonnet-4-5');
    const preset = await page.evaluate((c) => ({
      baseurl: !!document.querySelector(c.baseurl),
      key: document.querySelector(c.apikey)?.value || '',
      model: document.querySelector(c.model)?.value || '',
      suggested: Array.from(document.querySelectorAll(`${c.models} option`)).some((node) => node.value === 'claude-sonnet-4-5'),
      testDisabled: document.querySelector(c.test)?.disabled,
    }), C);
    check('[7] Anthropic 预设自动填模型且不渲染冗余 URL', !preset.baseurl && preset.key === '' && preset.model === 'claude-sonnet-4-5' && preset.suggested && preset.testDisabled === false);

    const claudeModel = 'claude-gate-sonnet';
    const claudeKey = 'sk-claude-live-test';
    await page.fill(C.model, claudeModel);
    await page.fill(C.apikey, claudeKey);
    await page.evaluate(() => { window.__vvState.connectionTestResult = { ok: true, status: 200, message: 'fixture connected', models: [] }; });
    const claudeExpected = { backend: 'claude', config: { model: claudeModel, apiKey: claudeKey, baseUrl: 'https://api.anthropic.com' } };
    const claudeTest = await boundary(page, 'test', claudeExpected, 'ok');
    check('[8] Claude 测试只发 Tauri agent_test_connection', claudeTest.testDelta === 1 && claudeTest.commandDelta === 1 && claudeTest.lastCommand === 'agent_test_connection' && claudeTest.exact);
    const claudeUiBackend = await page.inputValue(C.backend);
    check('[9] Claude 测试零 configure、不切后端', claudeTest.configDelta === 0 && claudeTest.backend === claudeTest.before.backend && claudeUiBackend === 'mock');
    const claudeDraft = await page.evaluate(({ key, panel }) => ({ text: document.querySelector(panel)?.textContent || '', type: document.querySelector('[data-workbench-ai-connection-apikey]')?.type }), { key: claudeKey, panel: C.panel });
    check('[10] Claude 测试成功且输入框是 password、正文不回显', claudeDraft.type === 'password' && !claudeDraft.text.includes(claudeKey) && (await page.textContent(C.testStatus)).includes('fixture connected'));

    const claudeSave = await boundary(page, 'save', claudeExpected, 'ok');
    check('[11] Claude 保存仅一发且 model/key/baseUrl 原子', claudeSave.configDelta === 1 && claudeSave.testDelta === 0 && claudeSave.commandDelta === 0 && claudeSave.exact);
    await until(page, () => document.querySelector('[data-workbench-ai-backend]')?.value === 'claude');
    await until(page, () => document.querySelector('[data-workbench-ai-connection-apikey]')?.value === '');
    check('[12] Claude 保存后启用并回读已设密钥', claudeSave.backend === 'claude' && claudeSave.state?.model === claudeModel && claudeSave.state?.baseUrl === 'https://api.anthropic.com' && claudeSave.state?.apiKeyPresent === true);
    const claudeSafe = await secretSafety(page, claudeKey);
    check('[13] Claude 密钥不落正文/输入/存储/status', Object.values(claudeSafe).every(Boolean), JSON.stringify(claudeSafe));
    await page.waitForSelector(C.unavailable);
    check('[14] 缺 CLI 的 Claude 仍给环境变量出路', (await page.textContent(C.unavailable)).includes('VV_CLAUDE_BIN'));

    const beforeOpenai = await snapshot(page);
    await chooseNative(page, C.provider, 'openai', 'gpt-4.1');
    const openaiPreset = await page.evaluate((c) => ({
      baseurl: !!document.querySelector(c.baseurl),
      key: document.querySelector(c.apikey)?.value || '',
      model: document.querySelector(c.model)?.value || '',
      backend: window.__vvState?.agentState?.backend || '',
      configs: (window.__vvHost.hist.agentConfigs || []).length,
    }), C);
    check('[15] 换供应商只改草稿，不切后端/不串 key/不写配置', !openaiPreset.baseurl && openaiPreset.key === '' && openaiPreset.model === 'gpt-4.1' && openaiPreset.backend === 'claude' && openaiPreset.configs === beforeOpenai.configs);

    const openaiModel = 'gpt-gate-4.1';
    const openaiKey = 'sk-opencode-live-test';
    await page.fill(C.model, openaiModel);
    await page.fill(C.apikey, openaiKey);
    await page.evaluate((key) => { window.__vvState.connectionTestResult = { ok: false, status: 401, message: `fixture rejected ${key}`, models: [] }; }, openaiKey);
    const openaiExpected = { backend: 'opencode', config: { model: `vv-custom/${openaiModel}`, apiKey: openaiKey, baseUrl: 'https://api.openai.com/v1' } };
    const openaiTest = await boundary(page, 'test', openaiExpected, 'error');
    check('[16] opencode 映射 vv-custom，测试失败仍只读一发', openaiTest.testDelta === 1 && openaiTest.configDelta === 0 && openaiTest.commandDelta === 1 && openaiTest.lastCommand === 'agent_test_connection' && openaiTest.exact);
    const openaiTestText = await page.textContent(C.testStatus);
    check('[17] 测试失败不切后端且错误文案遮蔽 key', openaiTest.backend === 'claude' && openaiTest.backend === openaiTest.before.backend && !openaiTestText.includes(openaiKey) && openaiTestText.includes('***'));

    await page.evaluate((key) => { window.__vvState.agentConfigError = `fixture storage refused ${key}`; }, openaiKey);
    const failedSave = await boundary(page, 'save', openaiExpected, 'error');
    const failedSaveText = await page.textContent(C.saveStatus);
    check('[18] 保存失败只尝试一发原子参数，不谎报启用', failedSave.configDelta === 1 && failedSave.testDelta === 0 && failedSave.exact && failedSave.backend === failedSave.before.backend && failedSave.backend === 'claude');
    check('[19] 存储失败错误文案不回显 key', !failedSaveText.includes(openaiKey) && failedSaveText.includes('***'));
    await page.evaluate(() => { delete window.__vvState.agentConfigError; });

    const beforeCustom = await snapshot(page);
    await chooseNative(page, C.provider, 'custom', '');
    const customReady = await page.evaluate((c) => ({
      baseurl: !!document.querySelector(c.baseurl),
      key: document.querySelector(c.apikey)?.value || '',
      model: document.querySelector(c.model)?.value || '',
      backend: window.__vvState?.agentState?.backend || '',
      configs: (window.__vvHost.hist.agentConfigs || []).length,
    }), C);
    check('[20] 自定义供应商给出 URL/model/key 且不切后端', customReady.baseurl && customReady.key === '' && customReady.model === '' && customReady.backend === 'claude' && customReady.configs === beforeCustom.configs);

    const customModel = 'custom-gate-model';
    const customKey = 'sk-custom-live-test';
    const customUrl = 'https://custom-gateway.example/v1';
    await page.fill(C.baseurl, `${customUrl}/`);
    await page.fill(C.model, customModel);
    await page.fill(C.apikey, customKey);
    await page.evaluate(() => { window.__vvState.connectionTestResult = { ok: true, status: 200, message: 'fixture custom connected', models: [] }; });
    const customExpected = { backend: 'opencode', config: { model: `vv-custom/${customModel}`, apiKey: customKey, baseUrl: customUrl } };
    const customTest = await boundary(page, 'test', customExpected, 'ok');
    check('[21] 自定义 endpoint/key/model 测试只读且 URL 规范化', customTest.testDelta === 1 && customTest.configDelta === 0 && customTest.commandDelta === 1 && customTest.lastCommand === 'agent_test_connection' && customTest.exact && customTest.backend === 'claude');
    const customSave = await boundary(page, 'save', customExpected, 'ok');
    check('[22] 自定义连接保存仅一发原子 configure', customSave.configDelta === 1 && customSave.testDelta === 0 && customSave.commandDelta === 0 && customSave.exact && customSave.backend === 'opencode' && customSave.state?.model === `vv-custom/${customModel}` && customSave.state?.baseUrl === customUrl);
    await until(page, () => document.querySelector('[data-workbench-ai-backend]')?.value === 'opencode');
    await until(page, () => document.querySelector('[data-workbench-ai-connection-apikey]')?.value === '');
    const customSafe = await secretSafety(page, customKey);
    check('[23] 自定义密钥只回 apiKeyPresent', Object.values(customSafe).every(Boolean) && customSave.state?.apiKeyPresent === true, JSON.stringify(customSafe));

    const beforeClear = await snapshot(page);
    await page.click(C.clear);
    await page.waitForSelector('[data-workbench-ai-connection-apikey-clear-pending]', { timeout: 10000 });
    const clearExpected = { backend: 'opencode', config: { model: `vv-custom/${customModel}`, apiKey: null, baseUrl: customUrl } };
    const cleared = await boundary(page, 'save', clearExpected, 'ok');
    const afterClear = await snapshot(page);
    check('[24] 清 key 草稿不写配置，保存显式 null 且仅一发', afterClear.configs - beforeClear.configs === 1 && cleared.testDelta === 0 && cleared.exact && cleared.state?.apiKeyPresent === false);

    await chooseNative(page, C.backend, 'mock');
    await until(page, () => window.__vvState?.agentState?.backend === 'mock');
    const mockState = await page.evaluate(() => ({ state: window.__vvState.agentState, warning: !!document.querySelector('[data-workbench-ai-demo-warning]') }));
    check('[25] 换回 mock 不继承真实连接且演示警示回来', mockState.warning && mockState.state.model === null && mockState.state.baseUrl === null && mockState.state.apiKeyPresent === false);

    await chooseNative(page, C.backend, 'claude');
    await until(page, () => window.__vvState?.agentState?.backend === 'claude' && document.querySelector('[data-workbench-ai-connection-model]')?.value === 'claude-gate-sonnet');
    const restoredClaude = await page.evaluate(() => ({ state: window.__vvState.agentState, key: document.querySelector('[data-workbench-ai-connection-apikey]')?.value || '' }));
    check('[26] 按 backend 回退恢复 Claude 连接，不串 opencode', restoredClaude.state.model === claudeModel && restoredClaude.state.baseUrl === 'https://api.anthropic.com' && restoredClaude.state.apiKeyPresent === true && restoredClaude.key === '');

    await chooseNative(page, C.backend, 'opencode');
    await until(page, () => window.__vvState?.agentState?.backend === 'opencode' && document.querySelector('[data-workbench-ai-connection-model]')?.value === 'custom-gate-model');
    const restoredOpencode = await page.evaluate(() => ({ state: window.__vvState.agentState, key: document.querySelector('[data-workbench-ai-connection-apikey]')?.value || '' }));
    check('[27] 按 backend 回退恢复 opencode 且不串 Claude key', restoredOpencode.state.model === `vv-custom/${customModel}` && restoredOpencode.state.baseUrl === customUrl && restoredOpencode.state.apiKeyPresent === false && restoredOpencode.key === '');
    check('[28] 全程零 pageerror', perr.length === 0, perr.slice(0, 2).join(' | '));
    console.log(`== ai-config-live: PASS ${pass} / FAIL ${fail} ==`);
    if (fail) process.exitCode = 1;
  } catch (e) { console.log('FATAL ::', String(e).slice(0, 300)); process.exitCode = 1; }
  finally { await browser.close().catch(() => { }); server.kill('SIGTERM'); UI.reapViteByPort(PORT); }
})();
