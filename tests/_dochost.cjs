// 浏览器侧的**假宿主**（片 C5）：一张会说话的工作区。
//
// 为什么要这颗：`.djs` 的真身已经搬到工作区文件，文档编辑器（`doc.html`）与画布之间只剩两条线——
// `{vvh:'req'}` RPC（9 颗，正本 `extension/src/dispatch.ts`）与 `{vvh:'doc'}` 推送
// （init/revert ⇄ ready/edit，正本 `extension/src/customEditors.ts` + `src/doc/DocApp.tsx`）。
// 老闸门在浏览器里量的是「旧 React 单页 + localStorage 沙盒库」那条已退役的路，于是整族红；
// 而真壳（`pnpm app`）里我又⛔ 逐格自动点。⇒ 正解是给 webview 造一颗**同协议**的假宿主：
//  · 文件表落 `localStorage['vv-fake-fs']`＝跨 reload 存活 ⇒ 「编辑→保存→刷新→重开」第一次能在浏览器里真验；
//  · `window.__vvHost` 把 RPC 流水/落盘正文/doc 消息序全交回判据（读的是**发出去的字节**，⛔ 猜）。
//
// ⚠ 这颗⛔ 是产品代码的替身，只在 `tests/` 下用；产品那侧的主人是 `dispatch.ts` + `customEditors.ts`。
// ⚠ `acquireVsCodeApi` 必须**在应用挂载前**就挂在 window 上：DocApp 在 mount 的 `ready` 握手时 lazy 取一次
//   （`src/doc/DocApp.tsx` 的 bridge），`getHost()` 也按那颗决定宿主 ⇒ 只能走 `page.addInitScript`。
const DOC_URL = (port) => `http://localhost:${port}/doc.html`;

// 形状正本＝`src/lib/host/host.ts` 的 HostConfig（缺字段会被 settingsStore 读成 undefined）
// R247／#129：这颗不再比真宿主交回的折叠结果瘦。宿主在"没写任何设置"那一档交回的形状＝
// `sourceKind:'defaults'` + 两颗 null + `ignored:[]` + `languageRaw:null`（未设＝null，⛔ 编成 'auto' 冒充"说了"）——
// 缺这些的假档此前只骗过 qc 两档，但"假宿主比真宿主瘦"整族就是**量的不算数**的温床（名册 799）。
// 键的在场/方向由 `tests/unit/defaultConfigShape.test.ts` 成对钉（DEFAULT_CONFIG⊆HostConfig＋五颗瘦档实证键在场）。
const DEFAULT_CONFIG = {
  compile: { topModule: '', yosysOptions: '', noFlatten: false, noOpt: false, autoRecompile: false },
  sandbox: {},
  bindings: { policy: 'auto' },
  editorFontSize: 12,
  sourceKind: 'defaults',
  sourcePath: null,
  sourceError: null,
  ignored: [],
  languageRaw: null,
};

/**
 * 装假宿主。`seed = { seedId, docName, files: { 'dir/x.djs': 正文 }, roles?: {名:'circuit'}, config? }`。
 * `seedId` 换＝重铺磁盘；同一颗 seedId 下 reload＝沿用已落盘正文（持久化判据要的正是这个语义）。
 * `docName` 由测试给：真宿主知道自己在开哪颗文档（是它建的 webview），`ready` 握手⛔ 带这个名字。
 */
async function installFakeHost(page, seed) {
  // R164：`docName` 只有 doc 通道要（编译画布那颗档⛔ 文档可开）⇒ 收成 seedId 必填、docName 可省
  if (!seed || !seed.seedId) throw new Error('installFakeHost 要 seedId（doc 入口另需 docName）');
  await page.addInitScript((s) => {
    const KEY = 'vv-fake-fs';
    const MARK = 'vv-fake-fs-seed';
    const CFG = {
      compile: { topModule: '', yosysOptions: '', noFlatten: false, noOpt: false, autoRecompile: false },
      sandbox: {}, bindings: { policy: 'auto' }, editorFontSize: 12,
    };
    let cur = null;
    try { cur = localStorage.getItem(MARK); } catch { cur = null; }
    if (cur !== s.seedId) {
      try {
        localStorage.setItem(KEY, JSON.stringify(s.files || {}));
        localStorage.setItem(MARK, s.seedId);
      } catch { /* about:blank 之类没有 localStorage 的文档：下面全靠闭包内读写兜底 */ }
    }
    const mem = {};                                  // localStorage 读不到时的兜底盘
    const readFs = () => {
      try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : Object.assign({}, mem); }
      catch { return Object.assign({}, mem); }
    };
    const writeFs = (fs) => {
      try { localStorage.setItem(KEY, JSON.stringify(fs)); } catch { /* 换个写法继续活 */ }
      Object.keys(mem).forEach((k) => delete mem[k]);
      Object.assign(mem, fs);
    };
    const hist = { reqs: [], reads: [], exports: [], tables: [], completes: [], edits: [], problems: [], outputs: [], docMessages: [], unknown: [], approvals: [], restores: [], invokes: [], agentRuns: [], agentConfigs: [], connectionTests: [], connectionTestCommands: [], agentStatuses: [] };
    // 批次⑪-a：__vvState 与 seed 同一颗对象——window.__vvState.capSources 运行时可拨，
    // 下面各 handler 现读的 s.* 跟着变（帽真值证人 r369 [s3] 用；⛔ 整颗换掉——换了 handler 读不到旧字段）。
    window.__vvState = s;
    window.__vvHost = { files: readFs(), docName: s.docName, hist, get lastEdit() { return hist.edits.length ? hist.edits[hist.edits.length - 1] : null; } };
    // 出向通道按**壳**分岔：VS Code 那侧是直接 window message；桌面壳那侧必须走垫片注册的
    // `listen('vvh-message')`（`index.html`/`doc.html` 里那段真代码），否则我测的是我自己写的形状。
    const subs = [];
    const emit = (payload) => {
      if (s.tauri) { for (const cb of subs) cb({ payload }); return; }
      window.dispatchEvent(new MessageEvent('message', { data: payload }));
    };
    // 回执延迟运行时可拨（`window.__vvState.replyDelayMs`・unset＝0＝逐字旧形）：r-f13 [7] 要问的是
    // 「索引在途那一档屏幕上画了什么」，真宿主里那是毫秒级窗口——⛔ 拿机器快慢赌读数。
    const reply = (id, data, err) => setTimeout(() => emit(
      err ? { vvh: 'res', id, ok: false, error: err } : { vvh: 'res', id, ok: true, data },
    ), s.replyDelayMs || 0);
    // 落盘名算法照抄宿主：无扩展名补 `.djs`（dispatch 的 copyToSandbox / importLegacyData 分支）
    const withDjs = (n) => (/\.[A-Za-z0-9]+$/.test(n) ? n : `${n}.djs`);
    // ── R290／#191 尾腿：假宿主照**同一张网的样子**留版（槽＝`.vv/snapshots/<seq>/<rel>`＋`index.jsonl`）。
    // ⚠ 这只是形状替身：它证的是"画布那句反应从来没被演过"这一格补上了；⛔ 证真宿主的网（那由 cargo 六格＋
    //   `tests/unit/snapshotConsumer.test.ts` 钉）。语义逐条对齐两壳实现：新建＝⛔ 留版・覆盖＝先留旧文・帽 20・索引随行。
    const SNAP = '.vv/snapshots/';
    const KEEP = 20;
    const idxText = (fs) => (typeof fs[SNAP + 'index.jsonl'] === 'string' ? fs[SNAP + 'index.jsonl'] : '');
    const slotSeqs = (fs) => Object.keys(fs).map((k) => { const m = /^\.vv\/snapshots\/(\d+)\//.exec(k); return m ? Number(m[1]) : 0; }).filter((n) => n > 0);
    const snapshotWrite = (fs, name, content) => {
      const prev = fs[name];
      if (typeof prev !== 'string') { fs[name] = content; return null; }
      const seq = (slotSeqs(fs).length ? Math.max.apply(null, slotSeqs(fs)) : 0) + 1;
      fs[SNAP + seq + '/' + name] = prev;
      fs[name] = content;                       // ⚠ 留版与落笔是两步：只写前者＝"快照成了而正文没换"＝另一颗"写了而没写"（本批第一跑就是被已在场的 [3] 抓回的）
      fs[SNAP + 'index.jsonl'] = idxText(fs) + JSON.stringify({ seq, at: Date.now(), rel: name, oldBytes: prev.length, newBytes: content.length }) + '\n';
      const live = slotSeqs(fs).sort((a, b) => a - b);
      while (live.length > KEEP) {
        const drop = live.shift();
        Object.keys(fs).filter((k) => k.startsWith(SNAP + drop + '/')).forEach((k) => delete fs[k]);
        fs[SNAP + 'index.jsonl'] = idxText(fs).split('\n').filter((l) => l && !l.includes('"seq":' + drop + ',')).join('\n') + '\n';
      }
      return seq;
    };
    /** 两壳同一判据：空／绝对／盘符／`..` 一律 BAD_ARGS（这里⛔ 请 `relOrBadArgs`，浏览器端拿不到那颗）。 */
    const badRel = (raw) => {
      const rel = String(raw || '').replace(/\\/g, '/');
      if (!rel || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel) || rel.split('/').includes('..')) return null;
      return rel;
    };
    const siblings = (fs, exclude) => Object.entries(fs)
      .filter(([n]) => n.endsWith('.djs') && n !== exclude)
      .map(([n, content]) => ({ name: n, content, role: (s.roles && s.roles[n]) || 'part' }));
    const sendDoc = (op) => {
      const fs = readFs();
      window.__vvHost.files = fs;
      if (op === 'init' && s.failRead) {
        emit({ vvh: 'doc', op: 'docReadFailed', docName: s.docName, reason: 'readFailed', why: String(s.failRead) });
        return;
      }
      emit({ vvh: 'doc', op, docName: s.docName, content: fs[s.docName] ?? '', siblings: siblings(fs, s.docName), revision: s.revision || 0 });
    };
    // 出向名册与真宿主对齐（R169 名册尺⑮：假⇔真两颗方向都判）。
    // ⚠ 假宿主每多一件能力＝闸门多一处量不到真宿主的缺；少一件＝画布那段反应从来没被演过。
    const pushBindingsChanged = () => emit({ vvh: 'push', op: 'bindingsChanged' });
    const pushSiblings = () => { if (s.docName) emit({ vvh: 'doc', op: 'siblings', docName: s.docName, siblings: siblings(readFs(), s.docName) }); };
    const api = {
      postMessage: (m) => {
        if (!m || typeof m !== 'object') return;
        if (m.vvh === 'req' && m.id) {
          const args = m.args || {};
          hist.reqs.push(m.method);
          if (m.method === 'copyToSandbox' || m.method === 'importLegacyData') {
            const fs = readFs();
            const written = (args.files || args.items || []).map((f) => {
              const n = withDjs(String(f.name)); fs[n] = String(f.content ?? ''); return n;
            });
            writeFs(fs); window.__vvHost.files = fs;
            // 部件集合变了 ⇒ 真宿主（两壳）都会推 siblings（R160 那条活路）；假宿主⛔ 推＝画布"新部件不出现"这一族在闸门里量不到
            if (written.some((n) => n.toLowerCase().endsWith('.djs'))) pushSiblings();
            return reply(m.id, written);
          }
          if (m.method === 'getAllBindings') return reply(m.id, s.bindings || {}, s.failBindings);
          // R166：回**写的是哪张表**（根相对；无名文档＝`''`，与两壳同一裁量）。
          // ⚠ 这一份表名算法是**闸门侧的抄件**（正本＝`sandboxFiles.metaPathOf` ／ Rust `doc_table_rel`），
          //   抄件漂了这颗档会红——⛔ 让闸门静默答出一颗别的路径去骗过画布。
          if (m.method === 'setDocBindings') {
            const rel = String(args.docName || '').replace(/\\/g, '/').replace(/^\/+/, '');
            const cut = rel.lastIndexOf('/');
            const dir = cut > 0 ? rel.slice(0, cut) : '';
            const table = rel ? `${dir ? dir + '/' : ''}.verilogviz.json` : '';
            // R274／#189：真宿主在"那张表落不下去"时回的是带码错误（R272 桌面・扩展壳本来就抛），
            // 画布自本批起把它接上屏。假宿主⛔ 备这一形＝那张红条⛔ 有活验档量得到（R167e 那一族）。
            if (s.failBindTable) return reply(m.id, null, '[API_HANDLER_ERROR] 绑定表落盘失败：' + String(s.failBindTable));
            hist.tables.push(table);
            pushBindingsChanged();          // 两壳真宿主写完都广播（§4#20）；假宿主此前⛔ 发＝画布那条重挂从来没被演过
            return reply(m.id, table);
          }
          // R164 桌面编译通路两颗：假宿主按**同一张文件表**答（真宿主读盘，这里读 localStorage 那张表）。
          // ⚠ 编译域扩展名这一份是**闸门侧的抄件**（产品那侧的主人＝`shared/verilogDomain.ts`，
          //   双壳同数由 `tauriMirror` 闸⑩钉）；抄件漂了这颗档会红，⛔ 让它静默少列一颗源。
          if (m.method === 'listSources') {
            if (s.failSources) return reply(m.id, null, s.failSources);
            const fs = readFs();
            // R172：交回三颗（清单/一共几颗/帽咬没咬）。`s.capSources` 让闸门能演"宿主只读出前 N 份"
            // 那一格——⛔ 用真帽当夹具（200 颗空档演不起），判的是那句结构而⛔ 那颗数。
            const all = Object.keys(fs).filter((n) => /\.(v|sv|vh)$/i.test(n)).sort();
            const capN = Number(s.capSources || 0);
            const items = capN > 0 ? all.slice(0, capN) : all;
            return reply(m.id, { sources: items, total: all.length, truncated: items.length < all.length });
          }
          if (m.method === 'listDocs') {
            if (s.failDocs) return reply(m.id, null, s.failDocs);
            const fs = readFs();
            const all = Object.keys(fs).filter((n) => n.endsWith('.djs')).sort();
            const capN = Number(s.capDocs || 0);
            const items = capN > 0 ? all.slice(0, capN) : all;
            return reply(m.id, { docs: items, total: all.length, truncated: items.length < all.length });
          }
          // openDoc（R167a 补上这颗臂）：照 Rust `open_doc` 的形状答——在盘上⇒{opened} 并推 init，
          // 不在⇒[API_NOT_FOUND]；`s.failOpen` 让闸门能演"宿主拒了这一发"（此前假宿主压根不认识 openDoc，
          // 那条路只能靠 `?open=` 之外的 init 走，页面把失败咽没咽都量不到）。
          if (m.method === 'openDoc') {
            const rel = String(args.path || '');
            if (s.failOpen) return reply(m.id, null, s.failOpen);
            const fs = readFs();
            if (!(rel in fs)) return reply(m.id, null, `[API_NOT_FOUND] 文档不存在: ${rel}`);
            s.docName = rel;
            reply(m.id, { opened: rel });
            return sendDoc('init');
          }
          if (m.method === 'readSource') {
            const n = String(args.path || '');
            hist.reads.push(n);
            const fs = readFs();
            if (!(n in fs)) return reply(m.id, null, `[API_NOT_FOUND] 源码不存在: ${n}`);
            return reply(m.id, { name: n, content: fs[n] });
          }
          // `s.failConfig`：演"宿主答不出配置"那一档（R200／#120 前半的设置面板读不成那格）。
          // 真壳两档都抛得出（桌面读那份 JSON 炸了、扩展壳 RPC 层被闸②拒），假宿主⛔ 比真宿主更能答——
          // 那屏幕上"读不到"那一句就永远量不到（#167e 同一族：假宿主自己多出来的一副嘴）。
          if (m.method === 'getConfig') {
            if (s.failConfig) return reply(m.id, null, s.failConfig);
            return reply(m.id, s.config || CFG);
          }
          if (m.method === 'updateConfig') {
            // R203/#155：就地改一颗——真宿主写完推 push/configChanged＋交回新鲜 getConfig 同形。
            // 假宿主持一份内存 CFG；blankMeansUnset 同语义：两颗字符串键写空串＝摘键（⛔ 原样存 ''）。
            // `s.failUpdateConfig`（字符串）＝拒单注入口（活验档演"被拒时那行报 why"，#172 的配置版）。
            if (s.failUpdateConfig) return reply(m.id, null, s.failUpdateConfig);
            const cfg = JSON.parse(JSON.stringify(s.config || CFG));
            // R245/#172：那颗只写不折的语言键住 `languageRaw`（两壳真宿主回包都带）——走下面的点路径
            // 会写成 s.config.language，而前端 rowValue 读的是 languageRaw＝写了读不到的假形状。
            if (String((m.args && m.args.key) || '') === 'language') {
              if (m.args && m.args.value === '') delete cfg.languageRaw;
              else cfg.languageRaw = m.args ? m.args.value : undefined;
              s.config = cfg;
              emit({ vvh: 'push', op: 'configChanged' });
              return reply(m.id, cfg);
            }
            const parts = String((m.args && m.args.key) || '').split('.');
            let node = cfg;
            for (let i = 0; i + 1 < parts.length; i++) {
              if (!node[parts[i]] || typeof node[parts[i]] !== 'object') node[parts[i]] = {};
              node = node[parts[i]];
            }
            const leaf = parts[parts.length - 1];
            if (m.args && m.args.value === '') delete node[leaf];
            else node[leaf] = m.args ? m.args.value : undefined;
            s.config = cfg;
            emit({ vvh: 'push', op: 'configChanged' });
            return reply(m.id, cfg);
          }
          if (m.method === 'saveExportFile') {
            // 桌面壳语义照抄（R166）：⛔ 弹对话框、直接落工程根，回**落点根相对名**。
            // 真写进假 fs ⇒ 闸门能対账"屏幕报出的那颗名，盘上确有那颗"（⛔ 只比字符串相等）。
            const n = String(args.defaultName || 'export.bin');
            let text = '';
            try {
              const bin = atob(String(args.base64 || ''));
              text = new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
            } catch { return reply(m.id, null, '[API_BAD_ARGS] saveExportFile 的 base64 解不开'); }
            const fs2 = readFs();
            // R299／#192：这颗臂从此照两壳**同一条网**落笔（旧版先留一槽），并交出同一颗三字段回执——
            // 此前它 `fs2[n] = text` 直写＝覆盖时⛔ 留版，屏幕上那句"旧文留在第 N 版"在假宿主里永远量不到
            // （R167e 那一族的对偶：真宿主会做而假宿主⛔ 演，画布那条腿就成了没读数的死臂）。
            const snap = snapshotWrite(fs2, n, text);
            writeFs(fs2);
            window.__vvHost.files = fs2;
            hist.exports.push(n);
            if (n.toLowerCase().endsWith('.djs')) pushSiblings();     // 另存成一颗部件＝别的画布该看见（Rust save_export 同臂）
            return reply(m.id, { savedAs: n, cancelled: false, snapshot: snap });
          }
          if (m.method === 'agentApproval') {
            // R163-C 第 18 颗：卡的回执进账（真壳从 PENDING 摘 tx；假壳只如实记——
            // "摘不到＝NOT_FOUND"那一臂由 s.approvalMiss 演（迟到点击的形状））。
            hist.approvals.push({ approvalId: String(args.approvalId || ''), approved: args.approved === true });
            if (s.approvalMiss) return reply(m.id, null, '[API_NOT_FOUND] 那颗审批不在途（已答过/已超时/id 错）——浮卡自收，⛔ 重复结算');
            return reply(m.id, { resolved: true });
          }
          if (m.method === 'agentRun') {
            // Agent 地基线·批②：agentRun 接受不回 done（AIPanel 的 run 轮挂住等事件——闸随后用
            // hist.agentRuns[0].sessionId 把 file_edit/done 推回给她；回错误包＝run 立即收口事件没人消费）。
            hist.agentRuns.push(m.args ?? {});
            return reply(m.id, { accepted: true });
          }
          if (m.method === 'agentConfig') {
            hist.agentConfigs = (hist.agentConfigs || []).concat([m.args ?? {}]);
            const ac = m.args ?? {};
            if (s.agentConfigError) return reply(m.id, null, String(s.agentConfigError));
            const cfg = ac.config && typeof ac.config === 'object' ? ac.config : {};
            const backend = ac.backend ? String(ac.backend) : String(s.agentState?.backend || 'mock');
            // agentStates opts into the shared UI's per-backend memory fallback. An empty/null-only
            // configure is a backend switch, not permission to leak the previous backend's config.
            if (s.agentStates || s.agentStateByBackend) {
              const states = s.agentStates || (s.agentStates = {});
              const secrets = s.agentSecretsByBackend || (s.agentSecretsByBackend = {});
              const next = states[backend]
                ? Object.assign({ backend, model: null, apiKeyPresent: false, baseUrl: null }, states[backend], { backend })
                : { backend, model: null, apiKeyPresent: false, baseUrl: null };
              const meaningful = ['model', 'apiKey', 'baseUrl', 'permissionMode']
                .some((key) => cfg[key] != null && String(cfg[key]).trim() !== '');
              const switching = backend !== String(s.agentState?.backend || 'mock');
              const explicitOnCurrent = !switching && ['model', 'apiKey', 'baseUrl']
                .some((key) => Object.prototype.hasOwnProperty.call(cfg, key));
              if (meaningful || explicitOnCurrent) {
                if ('model' in cfg) next.model = cfg.model == null ? null : String(cfg.model);
                if ('apiKey' in cfg) {
                  const key = cfg.apiKey == null ? '' : String(cfg.apiKey);
                  next.apiKeyPresent = key.trim() !== '';
                  if (next.apiKeyPresent) secrets[backend] = key;
                  else delete secrets[backend];
                }
                if ('baseUrl' in cfg) next.baseUrl = cfg.baseUrl == null ? null : String(cfg.baseUrl);
              }
              states[backend] = { model: next.model, apiKeyPresent: next.apiKeyPresent, baseUrl: next.baseUrl };
              s.agentState = next;
              return reply(m.id, null);
            }
            s.agentState = s.agentState || { backend: 'mock', model: null, apiKeyPresent: false, baseUrl: null };
            s.agentState.backend = backend;
            if ('model' in cfg) s.agentState.model = cfg.model == null ? null : String(cfg.model);
            if ('apiKey' in cfg) s.agentState.apiKeyPresent = cfg.apiKey != null && String(cfg.apiKey).trim() !== '';
            if ('baseUrl' in cfg) s.agentState.baseUrl = cfg.baseUrl == null ? null : String(cfg.baseUrl);
            return reply(m.id, null);
          }
          if (m.method === 'status') {
            if (s.failStatus) return reply(m.id, null, '[API_NOT_AVAILABLE] 这颗宿主暂时答不出姿态（活验档的失败态注入）');
            // R195：姿态读数臂——默认报"桌面壳·桥未起"，s.status 可整颗翻（活验档演桥在听＋在途审批）
            // R200／#157：默认形状带上 `projectRoot`/`projectRootSource` 两颗——真宿主这两颗**每次都交**，
            // 假宿主比真宿主瘦＝活档证的⛔ 是"宿主真交回的形状"（#129／822 那一族，⛔ 在这里第二遍犯）。
            // 2026-11-23 点穿深巡：默认形状补 agent 段（rows 抄 shared/agentBackends.json 真名册四颗・
            // available 全 true＝假环境都可试；backend/model/apiKeyPresent/baseUrl 吃 agentState 演化值）。
            // s.agentRows 只换名册，不盖掉动态 backend；s.status 整颗注入照旧可覆盖。
            const agentRows = Array.isArray(s.agentRows) ? s.agentRows : [
              { id: 'mock', label: '罐头演示（mock）', bin: 'node', envKey: 'VV_NODE', available: true, why: '' },
              { id: 'aider', label: 'Aider', bin: 'aider', envKey: 'VV_AIDER_BIN', available: true, why: '' },
              { id: 'claude', label: 'Claude Code', bin: 'claude', envKey: 'VV_CLAUDE_BIN', available: true, why: '' },
              { id: 'opencode', label: 'opencode（Agent 地基线）', bin: 'opencode', envKey: 'VV_OPENCODE_BIN', available: true, why: '' },
            ];
            const ast = s.agentState || { backend: 'mock', model: null, apiKeyPresent: false, baseUrl: null };
            const out = Object.assign({ shell: 'desktop', gatesPresent: true, bridgeListening: false, pendingApprovals: 0, projectRoot: '/fake/project', projectRootSource: 'launchedWith', agent: Object.assign({ backend: ast.backend, model: ast.model, apiKeyPresent: ast.apiKeyPresent, baseUrl: ast.baseUrl, rows: agentRows }) }, s.status || {});
            hist.agentStatuses = (hist.agentStatuses || []).concat([out.agent]);
            return reply(m.id, out);
          }
          if (m.method === 'publishProblems') { hist.problems.push(args.items || []); return reply(m.id, null); }
          if (m.method === 'appendOutput') { hist.outputs.push(String(args.text || '')); return reply(m.id, null); }
          // R202·#159：编译留档快照（桌面真宿主读 .vv/logs 两档；两档都缺＝空 log＋problems:[]＋archivedAt:null——
          // "没留过"与"留了但空"分得开）。`s.compileLog` 让活验档演"上次会话留过档"（含扩展壳那形＝
          // 空快照＋note 带话）；缺省＝没留过。⛔ 在这里多答一颗假宿主自己发明的形状。
          if (m.method === 'compileLogSnapshot') return reply(m.id, s.compileLog || { log: '', problems: [], archivedAt: null });
          if (m.method === 'jumpToSource') return reply(m.id, null);
          // ── R290／#191 消费端两臂（⇔ Rust `rollback.rs` ⇄ TS `rollback.ts`：键名与判据同形）
          if (m.method === 'listSnapshots') {
            const fs = readFs();
            const rel = badRel(args.path);
            if (rel === null) return reply(m.id, null, `[API_BAD_ARGS] listSnapshots 收到 ${String(args.path || '')}：⛔ 绝对路径、盘符或 \`..\` 穿越`);
            const versions = [];
            let unreadable = 0;
            idxText(fs).split('\n').filter((l) => l.trim() !== '').forEach((l) => {
              let p = null;
              try { p = JSON.parse(l); } catch { unreadable++; return; }
              if (!p || typeof p.seq !== 'number' || typeof p.rel !== 'string') { unreadable++; return; }
              if (p.rel !== rel) return;
              versions.push({ seq: p.seq, at: p.at || 0, oldBytes: p.oldBytes || 0, newBytes: p.newBytes || 0, present: typeof fs[SNAP + p.seq + '/' + rel] === 'string' });
            });
            versions.sort((a, b) => b.seq - a.seq);
            const total = versions.length;
            return reply(m.id, { path: rel, versions: versions.slice(0, KEEP), total, truncated: total > KEEP, indexPresent: idxText(fs) !== '', unreadableRows: unreadable, keep: KEEP });
          }
          if (m.method === 'restoreSnapshot') {
            const fs = readFs();
            const rel = badRel(args.path);
            if (rel === null) return reply(m.id, null, `[API_BAD_ARGS] restoreSnapshot 收到 ${String(args.path || '')}：⛔ 绝对路径、盘符或 \`..\` 穿越`);
            const seq = Number(args.seq);
            if (!Number.isInteger(seq) || seq < 1) return reply(m.id, null, `[API_BAD_ARGS] restoreSnapshot 的 seq 不是版本号：${String(args.seq)}`);
            const slot = SNAP + seq + '/' + rel;
            if (typeof fs[slot] !== 'string') return reply(m.id, null, `[API_NOT_FOUND] restoreSnapshot 没退：第 ${seq} 版的槽不在（${rel}）`);
            const created = typeof fs[rel] !== 'string';
            const snap = snapshotWrite(fs, rel, fs[slot]);      // 退这一枪自己也走网＝当前版先留成一版
            writeFs(fs); window.__vvHost.files = fs;
            hist.restores.push({ rel, seq, snapshot: snap });
            return reply(m.id, { path: rel, bytes: (fs[rel] || '').length, restoredFrom: seq, snapshot: snap, created });
          }
          hist.unknown.push(m.method);
          return reply(m.id, null, `假宿主不认识的调用：${m.method}`);
        }
        if (m.vvh === 'doc') {
          hist.docMessages.push(m.op);
          // ready＝"把当前档推给我"。Rust 那侧只在**真开着**一颗档时推 init（`state.open_doc` 为空就什么都不发），
          // 假宿主⛔ 无条件推——否则"开档被拒"那一形会被一份凭空来的 init 盖掉（R167a 加那颗臂时实测）。
          if (m.op === 'ready') { if (s.docName) return sendDoc('init'); return; }
          // R200／#140：真宿主自本批起在**动盘之前**问闸②前半（`surfacesGlobal.doc`），被拒不落盘、
          // 交回新的一颗 `editRefused`（⛔ 复用 `revert`——那是"写失败盖回磁盘真值"那一支的修法）。
          // 假宿主⛔ 跟着演＝屏幕上"这条线关着"那一档永远量不到，而出向名册尺⑮会判"真宿主会发而假宿主从不演"。
          if (s.docClosed && (m.op === 'edit' || m.op === 'save' || m.op === 'completeBindings')) {
            emit({ vvh: 'doc', op: 'editRefused', refused: m.op, reason: 'surfaceDenied', why: '.vv/api.json → surfacesGlobal.doc=false' });
            hist.edits.push('REFUSED:surfaceDenied');
            return;
          }
          if (m.op === 'edit' || m.op === 'save') {
            if (typeof m.content !== 'string') {
              // #134：坏信封（缺正文／类型不合）⛔ 折成空串落盘——两壳真宿主都在动盘之前拒掉，
              // 并交回磁盘真值＋一句 reason。假宿主⛔ 跟着拒＝闸门会量到一份真宿主没有的形状（名册尺⑮那一族）。
              emit({ vvh: 'doc', op: 'revert', docName: s.docName, content: readFs()[s.docName] ?? '', reason: 'missingContent', why: '信封没带正文' });
              hist.edits.push('REFUSED:missingContent');
              return;
            }
            if (s.failWrite) {
              // 落盘失败那一形（Rust：fs::write 报错 ⇒ 回一份磁盘真值 ＋ reason=writeFailed）。
              // 画布拿到真值重铺，用户改的那半没了——⚠ 必须有一句上屏，否则用户视角是"我画的东西自己消失了"。
              const disk = readFs()[s.docName] ?? '';
              emit({ vvh: 'doc', op: 'revert', docName: s.docName, content: disk, reason: 'writeFailed', why: String(s.failWrite) });
              hist.edits.push('REFUSED:' + m.content);
              return;
            }
            const fs = readFs();
            snapshotWrite(fs, s.docName, m.content);      // R290／#191：覆盖前先留一版（⇔真宿主那颗写前快照网同形）
            writeFs(fs); window.__vvHost.files = fs;
            hist.edits.push(m.content);
            // UI-PENDING-61-2：真宿主写后回 saved（revision＋bytes）；假宿主同演，否则
            // 「画布摘 ● / 允许关闭」那条反应在闸门里永远没有证人。
            emit({ vvh: 'doc', op: 'saved', docName: s.docName, revision: s.revision || 0, bytes: new TextEncoder().encode(m.content).length });
            return;
          }
          if (m.op === 'completeBindings') {
            // 落表判据归 `shared/bindingsLayer.completePlan`（vitest＋cargo 各吃一份夹具＝成对判）。
            // 假宿主⛔ 再抄一遍那颗判据（抄＝第三真源），只记账＋照真宿主回两句：写全配置成功。
            hist.completes.push(Array.isArray(m.hits) ? m.hits.length : 0);
            // R273／#188：落盘失败那一形（真宿主＝`fs::write`／`workspace.fs.writeFile` 报错）。
            // ⛔ 发 `bindingsWritten`（一句成功回执＝提示条自灭）、⛔ 发 `revert`（那是"盖回磁盘真值"那张脸）。
            if (s.failBind) {
              emit({ vvh: 'doc', op: 'bindingsWriteFailed', docName: s.docName, reason: 'writeFailed', why: String(s.failBind) });
              hist.edits.push('REFUSED:bindingsWriteFailed');
              return;
            }
            pushBindingsChanged();
            emit({ vvh: 'doc', op: 'bindingsWritten', docName: s.docName });   // ⛔ 带 written 颗数：假宿主算不出真宿主会落几条，报一颗编的数＝骗闸门
          }
        }
      },
      getState: () => window.__vvState,
      setState: (v) => { window.__vvState = v; },
    };
    // R163-C：审批事件推入口（真壳＝Rust approval::request 经 emit；这里由闸门脚本点名触发）
    window.__vvHost.pushApproval = (ev) => emit({ vvh: 'push', op: 'approval', event: ev });
    // Agent 地基线：opencode 事件流推入口（真壳＝agent_oc.rs 读线程 emit op:agent；
    // sidecar 翻译层已由 vitest 钉过，本面只管「事件到屏」那半程）
    window.__vvHost.pushAgentEvent = (ev) => emit({ vvh: 'push', op: 'agent', event: ev });
    // 块④：模型名册推入口（真壳＝agent_oc.rs 读线程摘 ready 名册段后 emit op:'agentModels'）
    window.__vvHost.pushAgentModels = (m) => emit({ vvh: 'push', op: 'agentModels', ...(m || {}) });
    window.acquireVsCodeApi = () => api;                  // VS Code 那侧：SPA 直接 acquire 这颗
    if (s.tauri) {
      // 桌面壳形状：⛔ 把 `api` 直接塞给 SPA，而是让 `index.html`/`doc.html` 里那段**真垫片**跑起来
      // （出向 `core.invoke('vvh_request', {msg: JSON.stringify(...)})`，入向 `event.listen('vvh-message')`）。
      // 于是这颗闸门量的是装机那份桥——"两壳同源"里最容易只测一半的那一半。
      window.__TAURI__ = {
        // Agent 地基线：vvh_request 之外的 tauri command（agent_oc_reply 等）记入 hist.invokes——
        // 审批浮卡的应答链闸按这叠读数断言（旧形静默 resolve＝应答发了没发没人知道）。
        core: { invoke: (cmd, a) => {
          if (cmd === 'vvh_request' && a && a.msg) { try { api.postMessage(JSON.parse(a.msg)); } catch { /* 坏 JSON＝真宿主那句 bad json，闸门里⛔ 有这一形 */ } return Promise.resolve(); }
          // 批②第二块：检查点名册与三档回滚（真身＝Rust agent_oc 的 git 影子面；假宿主只演调用面——
          // 名册由 s.checkpoints 喂，回滚结果由 s.rewindFail/s.rewindMsg 演失败/成功，rewound 事件
          // 仍走 __vvHost.pushAgentEvent 推回＝「落定才截枝」那半程在闸里真演）。
          if (cmd === 'agent_oc_checkpoints') { hist.invokes.push({ cmd, args: a || {} }); return Promise.resolve(s.checkpoints || []); }
          if (cmd === 'agent_oc_rewind') {
            hist.invokes.push({ cmd, args: a || {} });
            if (s.rewindFail) return Promise.reject(new Error(String(s.rewindFail)));
            return Promise.resolve(s.rewindMsg || '已回滚。');
          }
          // 块④：模型名册补握（真身＝Rust 单例里 ready 名册段的缓存；假宿主由 s.ocModels 喂——
          // 没喂＝sidecarUp:false 全空，与真壳「sidecar 没在跑」同形）
          if (cmd === 'agent_oc_models') { hist.invokes.push({ cmd, args: a || {} }); return Promise.resolve(s.ocModels || { models: [], defaultModel: '', modelsError: '', sidecarUp: false }); }
          if (cmd === 'agent_test_connection' || cmd === 'agent_oc_test_connection') {
            hist.connectionTests = (hist.connectionTests || []).concat([a || {}]);
            hist.connectionTestCommands = (hist.connectionTestCommands || []).concat([cmd]);
            if (s.connectionTestError) return Promise.reject(new Error(String(s.connectionTestError)));
            return Promise.resolve(s.connectionTestResult || { ok: true, message: 'Connected', models: [] });
          }
          hist.invokes.push({ cmd, args: a || {} });
          return Promise.resolve();
        } },
        event: { listen: (name, cb) => { if (name === 'vvh-message') subs.push(cb); return Promise.resolve(); } },
      };
    }
  }, Object.assign({ config: DEFAULT_CONFIG, docName: '' }, seed));
}

/** 开 doc 入口并等文档编辑器把画布挂出来（`data-sandbox-sidebar`／`data-sandbox-wrapper` 是 SandboxCanvas 的锚点）。 */
async function bootDoc(page, port, { settle = 2600 } = {}) {
  await page.goto(DOC_URL(port), { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!document.querySelector('[data-sandbox-sidebar]') || !!document.querySelector('[data-sandbox-wrapper]'), null, { timeout: 30000 });
  await new Promise((r) => setTimeout(r, settle));
}

/** 入口自证用的屏幕读数（三颗 doc 档共用一份，⛔ 各写一遍 querySelector 形状）。 */
async function mountProbe(page) {
  return page.evaluate(() => ({
    paper: !!window.__sandboxPaper,
    sidebar: !!document.querySelector('[data-sandbox-sidebar]'),
    gates: document.querySelectorAll('button[data-gate]').length,
    toolbar: !!document.querySelector('button[title="运行 / 暂停仿真"]'),
    cells: window.__sandboxPaper ? window.__sandboxPaper.model.getCells().length : -1,
  }));
}

/** 交回假宿主读到的一切（正文＝**发出去过的字节**，⛔ 再从别处复算） */
async function fakeHostReadout(page) {
  return page.evaluate(() => {
    const h = window.__vvHost;
    if (!h) return null;
    return {
      files: h.files,
      lastEdit: h.lastEdit,
      reqs: h.hist.reqs.slice(),
      unknown: h.hist.unknown.slice(),
      reads: h.hist.reads.slice(),
      // R275／#190：那颗表**落没落**要读得到（`setDocBindings` 只记账、⛔ 真写字节，判据吃这份流水）
      tables: (h.hist.tables || []).slice(),
      // R290／#191：退回那一发真没真打（`rel`／退自哪版／这一枪自己留下的新版号）
      restores: (h.hist.restores || []).slice(),
      edits: h.hist.edits.length,
      completes: h.hist.completes.slice(),
      problems: h.hist.problems.length,
      // R164：判据要读的是**上送的问题正文**（颗数只能证明"上过一次"，⛔ 证明上的是哪一句）
      problemItems: h.hist.problems.reduce((a, b) => a.concat(b), []),
      outputs: h.hist.outputs.length,
      docMessages: h.hist.docMessages.slice(),
      approvals: (h.hist.approvals || []).slice(),
    };
  });
}

module.exports = { installFakeHost, bootDoc, fakeHostReadout, mountProbe, DOC_URL, DEFAULT_CONFIG };
