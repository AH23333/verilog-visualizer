// R369/R370 两颗活闸共用的**桌面文件族假宿主层**（批次⑨起还伺服 r115/r135/r163c/r164/r195——统一树 childrenOf 懒加载腿需要本层；⛔ 替代 _ui.cjs/_dochost.cjs）。
//
// 分层纪律照 r164 的先例（「宿主/跑批的现成形状在 _ui.cjs/_dochost.cjs 里不动」）：本层是叠在
// `DH.installFakeHost` 之上的**第二颗 addInitScript**——包装 `window.__TAURI__.core.invoke`，
// 把 R368 落的四颗桌面文件 RPC（createFile/createFolder/renamePath/deletePath）＋R370 的
// writeTextFile＋W3／R407 的 materializeBindings 在这层应答（⛔ 透传给底层假宿主——它不认识
// 这几颗，透传＝落进 hist.unknown 再回一条没人等的错误），其余 vvh 调用原样透传＋记账。
//
// 为什么能两层共盘：DH 的文件表住 `localStorage['vv-fake-fs']`，listSources/listDocs/readSource
// 每次**现读**那张表 ⇒ 本层对同一张表落笔，DH 的清单下一次就读到新盘面——「树的刷新」才真的
// 有东西可刷。⇔ 真宿主：Rust 那头四颗 RPC 与 scan 同盘，语义同构。
//
// ⚠ 快照槽住**另一颗键**（'vv-fake-snaps'）：DH 的 listSources 按 `/\.(v|sv|vh)$/i` 过滤，
//   `.vv/snapshots/<n>/<rel>.v` 恰好以 .v 结尾——混进同一张表会被当成源码列出来（本层第一版
//   就这么红过）。真快照网的消费端形状已由 r164 [24]（listSnapshots/restoreSnapshot 两臂）＋
//   cargo 六格钉死；这里只交回包形状（snapshot 序号）。
//
// 判据读的是**发出去的字节**（calls 逐发带 args）＋**应答的形状**（replies）＋单一时钟 seq
// （write/readSource/开格观察共一条时间线——r370「先存后编」的顺序断言吃它）。
// 拒单注入口＝`window.__vvDesk.fail.<create|folder|rename|remove|write|mat|cfg>`（运行时可拨——
// 同一颗页里先拒后放行是 r370 [d]→[d2] 的活验路径）。

/** 装桌面文件族假宿主层。`spec = { fail?: {create?,folder?,rename?,remove?,write?} }`（初值；运行期拨 window.__vvDesk.fail）。 */
async function installDeskOps(page, spec) {
  await page.addInitScript((s) => {
    const KEY = 'vv-fake-fs';          // 与 _dochost.cjs 的假宿主**同一张盘**
    const SKEY = 'vv-fake-snaps';      // 快照槽另放（why 见档头）
    const readFs = () => { try { const r = localStorage.getItem(KEY); return r ? JSON.parse(r) : {}; } catch { return {}; } };
    const writeFs = (fs) => { try { localStorage.setItem(KEY, JSON.stringify(fs)); } catch { /* 塞不下＝后面读数照旧 */ } };
    const readSnaps = () => { try { const r = localStorage.getItem(SKEY); return r ? JSON.parse(r) : { seq: 0 }; } catch { return { seq: 0 }; } };
    const writeSnaps = (sn) => { try { localStorage.setItem(SKEY, JSON.stringify(sn)); } catch { /* 同上 */ } };
    const desk = { calls: [], replies: [], seq: [], fail: Object.assign({}, (s && s.fail) || {}), matDone: [] };
    window.__vvDesk = desk;
    // 覆盖/删除前留一版（形状替身：seq 递增＋旧文进槽）——⇔ 真宿主「写前快照网」的回包维度
    // （WriteReceipt.snapshot／DeleteReceipt.snapshot：新建＝null，覆盖/非空删＝第几版）。
    const keepOld = (fs, keys) => {
      const sn = readSnaps(); sn.seq += 1;
      const slot = {};
      for (const k of keys) slot[k] = fs[k];
      sn[String(sn.seq)] = slot; writeSnaps(sn); return sn.seq;
    };
    // 删除回包 removed.dirs：被摘掉的目录段（含 rel 自己；文件删除＝0——祖先段⛔ 计入）。
    const dirsUnder = (rel, keys) => {
      const set = new Set();
      for (const k of keys) {
        const segs = k.split('/');
        for (let i = 1; i < segs.length; i++) {
          const d = segs.slice(0, i).join('/');
          if (d === rel || d.startsWith(rel + '/')) set.add(d);
        }
      }
      return set.size;
    };
    // 空串/绝对/盘符/`..` 一律拒（⇔ 两壳同一颗 badRel 的形状，_dochost.cjs 同款抄件）。
    const badRel = (raw) => {
      const rel = String(raw || '').replace(/\\/g, '/');
      if (!rel || rel.startsWith('/') || /^[a-zA-Z]:/.test(rel) || rel.split('/').includes('..')) return null;
      return rel;
    };
    const DESK = ['createFile', 'createFolder', 'renamePath', 'deletePath', 'writeTextFile', 'materializeBindings', 'childrenOf', 'copyPath', 'initProject', 'openExamples', 'revealPath', 'revealProjectDir', 'checkConfigText', 'readAnyText', 'setDocRole', 'reportWorkbenchContext', 'searchInProject'];
    // 应答走与真壳同一条线：webview 侧 rpc() 认 window 上的 message 事件（tauri 垫片最后也是 dispatch 到这）。
    const reply = (m, data, err) => setTimeout(() => window.dispatchEvent(new MessageEvent('message',
      err ? { data: { vvh: 'res', id: m.id, ok: false, error: err } }
          : { data: { vvh: 'res', id: m.id, ok: true, data } })), 0);
    const done = (m, method, data) => { desk.replies.push({ method, data }); reply(m, data, null); };
    const deny = (m, method, err) => { desk.replies.push({ method, err }); reply(m, null, err); };
    // 收口点：记账＋desk 族就地应答，其余放行。
    const tapReq = (m) => {
      if (!m || m.vvh !== 'req' || !m.id) return false;               // false＝⛔ desk 的事，放行
      const args = m.args || {};
      desk.calls.push({ method: m.method, args });
      // 单一时钟：writeTextFile 记 'write'、readSource 记 'read:<path>'（r370 顺序断言的坐标），
      // 其余按方法名（够轻——本层只关心这几族的先后）。
      desk.seq.push(m.method === 'writeTextFile' ? 'write'
        : m.method === 'readSource' ? 'read:' + String(args.path || '')
        : m.method);
      if (DESK.indexOf(m.method) < 0) return false;
      const fail = desk.fail;
      if (m.method === 'createFile') {
        const rel = badRel(args.path);
        if (fail.create) return deny(m, m.method, String(fail.create)) || true;
        if (rel === null) return deny(m, m.method, `[API_BAD_ARGS] createFile 收到 ${String(args.path)}：空串、绝对路径、盘符或 \`..\` 穿越`) || true;
        const fs = readFs();
        if (rel in fs) return deny(m, m.method, `[API_ALREADY_EXISTS] 已存在：${rel}（覆盖走 writeTextFile）`) || true;
        fs[rel] = typeof args.content === 'string' ? args.content : '';
        writeFs(fs);
        return done(m, m.method, { path: rel, bytes: fs[rel].length, created: true, snapshot: null }) || true;
      }
      if (m.method === 'createFolder') {
        const rel = badRel(args.path);
        if (fail.folder) return deny(m, m.method, String(fail.folder)) || true;
        if (rel === null) return deny(m, m.method, `[API_BAD_ARGS] createFolder 收到 ${String(args.path)}：空串、绝对路径、盘符或 \`..\` 穿越`) || true;
        // 目录⛔ 进文件表：真宿主的清单只列文件（protocol.rs scan_in 只 push 扫到的**文件**），
        // 空夹在树上不现形＝同款语义（树由文件路径段合成）。回包照 CreateFolderReceipt 交。
        return done(m, m.method, { path: rel, created: true }) || true;
      }
      if (m.method === 'renamePath') {
        const from = badRel(args.from), to = badRel(args.to);
        if (fail.rename) return deny(m, m.method, String(fail.rename)) || true;
        if (from === null || to === null) return deny(m, m.method, `[API_BAD_ARGS] renamePath 收到 ${String(args.from)} → ${String(args.to)}：空串、绝对路径、盘符或 \`..\` 穿越`) || true;
        const fs = readFs();
        const keys = Object.keys(fs);
        const isFile = from in fs;
        const isDir = keys.some((k) => k.startsWith(from + '/'));
        if (!isFile && !isDir) return deny(m, m.method, `[API_NOT_FOUND] 改名源不在盘上：${from}`) || true;
        const clash = isFile ? (to in fs) : keys.some((k) => k.startsWith(to + '/'));
        if (clash) return deny(m, m.method, `[API_BAD_REQUEST] 落点已存在：${to}`) || true;
        const next = {};
        for (const k of keys) {
          if (isFile && k === from) next[to] = fs[k];
          else if (isDir && k.startsWith(from + '/')) next[to + k.slice(from.length)] = fs[k];
          else next[k] = fs[k];
        }
        writeFs(next);
        return done(m, m.method, { from, to, rebound: 0, relinked: 0 }) || true;
      }
      if (m.method === 'deletePath') {
        const rel = badRel(args.path);
        if (fail.remove) return deny(m, m.method, String(fail.remove)) || true;
        if (rel === null) return deny(m, m.method, `[API_BAD_ARGS] deletePath 收到 ${String(args.path)}：空串、绝对路径、盘符或 \`..\` 穿越`) || true;
        const fs = readFs();
        const hit = Object.keys(fs).filter((k) => k === rel || k.startsWith(rel + '/'));
        if (hit.length === 0) return deny(m, m.method, `[API_NOT_FOUND] 删除目标不在盘上：${rel}`) || true;
        const files = hit.length;
        const dirs = dirsUnder(rel, hit);
        const snapshot = files > 0 ? keepOld(fs, hit) : null;   // 整树先留版再摘（⇔ Rust 删目录那颗网）；空夹无可留＝null＋why
        for (const k of hit) delete fs[k];
        writeFs(fs);
        return done(m, m.method, Object.assign({ path: rel, removed: { files, dirs }, snapshot },
          snapshot === null ? { snapshotWhy: 'empty-dir' } : {})) || true;
      }
      // R386 文件支＋R419／W2·MAP#22 目录支随行：copyPath 的宿主腿——**形状替身**（真语义＝
      // protocol.rs::copy_path_at：文件＝字节级盖旧过快照网；目录＝整夹递归核——两段式先收清单
      // 验帽〔颗数 COPY_FILES_CAP/单颗 COPY_BYTES_CAP/深度 SCAN_DEPTH〕后落盘、逐颗
      // write_with_snapshot、夹内任一 .djs 推 siblings；那些真值归 cargo copy_path 那两案
      // 〔copy_path_refuses_missing_source…＋copy_path_duplicates_a_folder_recursively…〕——
      // 这里⛔ 二写帽/两段式/快照网，只对与 DH 共盘那张文件表交回包形状 ⇔ 真宿主两支的回执
      // 〔文件支带 replacedBytes；目录支带 files 且 created 恒 true〕）。平表前缀重写＝平凡语义
      // （childrenOf 先例）；拒单臂照真宿主同一副：from==to「同一颗」／不在盘 NOT_FOUND／
      // 文件落点已在没带 overwrite:true 拒／目录落点已在整单拒 ⛔ merge（目录支无 overwrite）。
      if (m.method === 'copyPath') {
        const from = badRel(args.from), to = badRel(args.to);
        if (fail.copy) return deny(m, m.method, String(fail.copy)) || true;
        if (from === null || to === null) return deny(m, m.method, `[API_BAD_ARGS] copyPath 收到 ${String(args.from)} → ${String(args.to)}：空串、绝对路径、盘符或 \`..\` 穿越`) || true;
        if (from === to) return deny(m, m.method, `[API_BAD_REQUEST] copyPath 没拷：from 与 to 是同一颗（${from}）`) || true;
        const fs = readFs();
        const keys = Object.keys(fs);
        const isFile = from in fs;
        const isDir = !isFile && keys.some((k) => k.startsWith(from + '/'));
        if (!isFile && !isDir) return deny(m, m.method, `[API_NOT_FOUND] copyPath 没拷：${from} 不在盘上`) || true;
        if (isFile) {
          const existed = to in fs;
          if (existed && args.overwrite !== true) return deny(m, m.method, `[API_BAD_REQUEST] copyPath 没拷：${to} 已在盘上而这次没带 overwrite:true——⛔ 静默顶掉`) || true;
          const replacedBytes = existed ? String(fs[to]).length : null;
          fs[to] = fs[from];
          writeFs(fs);
          return done(m, m.method, { path: to, from, to, bytes: String(fs[to]).length, created: !existed, replacedBytes, snapshot: null }) || true;
        }
        const clash = (to in fs) || keys.some((k) => k.startsWith(to + '/'));
        if (clash) return deny(m, m.method, `[API_BAD_REQUEST] copyPath 没拷：${to} 已在盘上——目录整拷的落点⛔ merge（换个名字，或先删掉旧的）`) || true;
        let files = 0; let total = 0;
        for (const k of keys) {
          if (!k.startsWith(from + '/')) continue;
          fs[to + k.slice(from.length)] = fs[k];
          files += 1; total += String(fs[k]).length;
        }
        writeFs(fs);
        return done(m, m.method, { path: to, from, to, bytes: total, created: true, files, snapshot: null }) || true;
      }
      // W3／R407 步⑤随行：统一树懒根（childrenOf）在这层的应答——此前活闸环境没人应它＝'u' 节
      // 树体恒空（r402 [6] 首次把统一树行拉进活闸射程）。从与 DH 共盘那张文件表现读目录**直接子层**
      // （平表列直接子层＝平凡语义，⛔ 二写产品逻辑）；''＝工程根；truncated 恒 false（假盘小，
      // 清单帽咬不到——帽语义的真值归 cargo explorer_tests）。
      if (m.method === 'childrenOf') {
        const raw = String(args.path == null ? '' : args.path);
        const rel = raw === '' ? '' : badRel(raw);
        if (fail.children) return deny(m, m.method, String(fail.children)) || true;
        if (rel === null) return deny(m, m.method, `[API_BAD_ARGS] childrenOf 收到 ${raw}：空串外的路径走了盘符或 \`..\` 穿越`) || true;
        const fs = readFs();
        const prefix = rel ? rel + '/' : '';
        const dirs = new Map(); const files = [];
        for (const k of Object.keys(fs)) {
          if (prefix && !k.startsWith(prefix)) continue;
          const rest = prefix ? k.slice(prefix.length) : k;
          if (!rest) continue;
          const i = rest.indexOf('/');
          if (i < 0) files.push({ name: rest, rel: k, size: String(fs[k]).length });
          else if (!dirs.has(rest.slice(0, i))) dirs.set(rest.slice(0, i), { name: rest.slice(0, i), rel: prefix + rest.slice(0, i) });
        }
        return done(m, m.method, { path: rel, dirs: [...dirs.values()], files, truncated: false }) || true;
      }
      // W3／R407：统一树右键「固化自动绑定」的宿主腿——**形状替身**（⛔ 在 mock 里二写物化语义：
      // 真语义＝protocol.rs materialize_bindings_at，写目录表＋bindingsChanged 广播的真值归 cargo
      // materialize_tests 有固化⇒广播一次那格）。这里只交回包形状：doc 没落盘＝拒（镜像真分支
      // 第一错 NOT_FOUND）；.djs 坏 json＝拒（第二错 HANDLER_ERROR）；其余回 done 清单
      // （window.__vvDesk.matDone 运行期可脚本——活闸要验「已固化 N 条」注行就得喂非空清单）。
      if (m.method === 'materializeBindings') {
        const rel = badRel(args.doc);
        if (fail.mat) return deny(m, m.method, String(fail.mat)) || true;
        if (rel === null) return deny(m, m.method, `[API_BAD_ARGS] materializeBindings 收到 ${String(args.doc)}：空串、绝对路径、盘符或 \`..\` 穿越`) || true;
        const fs = readFs();
        if (!(rel in fs)) return deny(m, m.method, `[API_NOT_FOUND] 文档读不到：${rel}`) || true;
        if (/\.djs$/i.test(rel)) { try { JSON.parse(fs[rel]); } catch (e) { return deny(m, m.method, `[HANDLER_ERROR] 文档不是合法电路 json：${rel}（${e}）`) || true; } }
        return done(m, m.method, { done: (desk.matDone || []).slice() }) || true;
      }
      // W3／R409：Home「初始化 .vv 骨架」的宿主腿——**形状替身**（⛔ 在 mock 里二写幂等语义的真值：
      // 真语义＝protocol.rs init_project_at〔写盘＋快照网〕，真值归 cargo file_op_tests 两案）。
      // 这里只对与 DH 共盘那张文件表交回包形状：缺那两件就补进表（回 created 清单）、已在就
      // kept（一颗不覆）——⇔ InitProjectReceipt。
      if (m.method === 'initProject') {
        if (fail.init) return deny(m, m.method, String(fail.init)) || true;
        const fs = readFs();
        const created = []; const kept = [];
        for (const rel of ['.vv/project.json', '.vv/.gitignore']) {
          if (rel in fs) kept.push(rel);
          else { fs[rel] = ''; created.push(rel); }
        }
        writeFs(fs);
        return done(m, m.method, { created, kept }) || true;
      }
      // W3／R411·MAP#8：Home 示例画廊的宿主腿——**形状替身**（真语义＝protocol.rs::open_examples_at：
      // 末段只取一颗／必须 .v／空正文当场拒＋examples/ 落盘＋unique_name 让位＋写前快照，
      // 那些真值归 cargo file_op_tests 那一案；这里⛔ 二写幂等/让位的判据，只对与 DH 共盘那张
      // 文件表交回 WriteReceipt 形状（⇔ desktop.ts 的 bridgeOpenExamples 声明），让位名在此算出
      // 是为了活闸能看到"第二颗另起一名"这条下落，而⛔ 假装它是产品规则的主人）。
      // W3／R412·MAP#10：reveal 门（桌面本地臂 revealPath 的形状替身）。
      // 判据与真宿主同一副（api_rel：空／绝对／盘符／`..` 当场拒，⛔ 丢段换成一颗他没点过的），
      // 差别只有一处且是刻意的：真壳那一刻起的是 explorer，这里把"亮出去"记进 desk.revealed——
      // 活闸要钉的是**那一发真发到宿主边界＋指的名原样交回**，而不是屏幕上有没有开出一扇 OS 窗（OS 窗归真机点验）。
      // R413／MAP#10 后半颗：打开工程根那一层（无实参那颗——root 归宿主，桥⛔ 收路径）。
      // 这里回的是那颗**假根**（与本闸 seed 进 status 的 projectRoot 同一串，⛔ 冒充真机绝对路径）：
      // 活闸钉的是"那一发真发到宿主边界＋回包有人读"，那扇 OS 窗⛔ 在这台假浏览器里存在（归真机点验）。
      if (m.method === 'revealProjectDir') {
        if (fail.revealDir) return deny(m, m.method, String(fail.revealDir)) || true;
        return done(m, m.method, { ok: true, path: 'D:/i11' }) || true;
      }
      if (m.method === 'revealPath') {
        if (fail.reveal) return deny(m, m.method, String(fail.reveal)) || true;
        const raw = String((args && args.path) || '');
        const rel = raw.replace(/\\/g, '/').replace(/^\/+/, '');
        if (!raw || raw.trim() === '' || rel === '' || /^[a-zA-Z]:\//.test(rel) || rel.split('/').includes('..')) {
          return deny(m, m.method, `[API_BAD_ARGS] revealPath 没做：路径实参要工程根以内的相对名，交来「${raw}」`) || true;
        }
        const tab = readFs();
        const hit = rel in tab || Object.keys(tab).some((k) => k.startsWith(rel + '/'));
        if (!hit) return deny(m, m.method, `[API_NOT_FOUND] revealPath 没做：${rel} 在工程里查无`) || true;
        desk.revealed = (desk.revealed || []).concat([rel]);
        return done(m, m.method, { ok: true, path: rel }) || true;
      }
      // R415 随行（R388 那颗的缺腿补上）：readAnyText 此前在假宿主⛔ 应答＝统一栏域外文本读整条线
      // 从没有过浏览器腿（只有两处登记＋静态钉）。这臂照真宿主 `read_any_text` 的判法逐颗对：
      // 跳目录集（点开头 ∪ node_modules/dist/target）⇒ BAD_REQUEST，**唯独**那两颗配置档例外（R415
      // 的读侧例外——写侧那颗闸两壳都⛔ 动）；不在表＝NOT_FOUND；超 2MB＝TOO_LARGE；前 8KB 含 NUL＝二进制拒。
      if (m.method === 'readAnyText') {
        const raw = String((args && args.path) || '');
        if (raw === '') return deny(m, m.method, '[API_BAD_ARGS] readAnyText 的 path ⛔ 是空串（根目录是目录不是文件）') || true;
        const rel = badRel(raw);
        if (rel === null || rel.trim() === '') {
          return deny(m, m.method, `[API_BAD_ARGS] readAnyText 收到「${raw}」：要工程根以内的相对名（绝对／盘符／\`..\`／整串空白都拒）`) || true;
        }
        const isCfg = ['.vv/api.json', '.vv/api.grants.json', '.vv/project.json'].includes(rel.toLowerCase());
        if (!isCfg) {
          const hit = rel.split('/').slice(0, -1).find((s) => s.startsWith('.') || ['node_modules', 'dist', 'target'].includes(s));
          if (hit) return deny(m, m.method, `[API_BAD_REQUEST] readAnyText 没读：「${hit}/」在被跳过的目录集里（构建产物与依赖目录⛔ 归本工具改）`) || true;
        }
        const tab = readFs();
        if (!(rel in tab)) return deny(m, m.method, `[API_NOT_FOUND] readAnyText 没读：${rel} 不是文件（目录走 childrenOf）`) || true;
        const content = String(tab[rel]);
        if (content.length > 2 * 1024 * 1024) return deny(m, m.method, `[API_TOO_LARGE] readAnyText 没读：${rel} 超帽`) || true;
        if (content.slice(0, 8192).includes('\u0000')) return deny(m, m.method, `[API_BAD_REQUEST] readAnyText 没读：${rel} 是二进制文件——文本编辑器⛔ 冒充能看`) || true;
        return done(m, m.method, { name: rel, content }) || true;
      }
      // R415／W4 前半→R416 扩全：编辑器正文 → 运行期判据（桌面臂 checkConfigText 的**形状替身**）。
      // 真判据＝protocol.rs::check_config_text_at（api/grants 交 gates::fold_api_overlay／fold_api_grants 折；
      // 层表/声明档交 bindings_chain／doc_role_of 那族读侧主人的形状），那句话的真值归 cargo 那两案
      // （`check_config_text_speaks_the_runtime_judge_and_touches_no_disk`＋
      //  `check_config_text_judges_the_layer_table_and_the_declaration_doc`）——
      // 这里⛔ 二写那些主人的词表（OVERLAY_TOP_KEYS／固有属性／契约在册 id／part-circuit：抄一份＝
      // 第二份说明书，且假宿主比真宿主"更能说"＝#167e 那一族）。替身只对**三件活闸要钉的事**负责：
      // ① 域界与实参校验与真宿主同一副（.vv 族只认根上三名・层表按末段名认任意层・空白／绝对／盘符／`..` 当场拒）；
      // ② 每句告警带自己的严重度（R416 起 per-note `{message,error}`，顶层 `ineffective` 已折进去：
      //    api＝坏 json 全红；grants＝坏 json 或形状不对全红；层表＝段坏红／roles 值词表黄），
      //    合法正文 ⇒ notes 空＝与真宿主同一张脸（合法覆盖本来就没有 reject 可说）；
      // ③ 回包形状 ⇔ desktop.ts 的 ConfigTextReceipt。
      // 那句 notes 文案是**替身句**：活闸只数颗数／看严重度／看落点，⛔ 匹配它的字（#153 那一族）。
      if (m.method === 'checkConfigText') {
        if (fail.cfg) return deny(m, m.method, String(fail.cfg)) || true;
        const raw = String((args && args.path) || '');
        const text = String((args && args.text) || '');
        const rel = badRel(raw);
        if (rel === null || rel.trim() === '') {
          return deny(m, m.method, `[API_BAD_ARGS] checkConfigText 没做：路径实参要工程根以内的相对名，交来「${raw}」`) || true;
        }
        const norm = rel.replace(/\\/g, '/').toLowerCase();
        // 域界与真宿主同一副（正主＝protocol.rs::config_doc_kind）：`.vv` 族 `==` 只认根上三名；
        // 层表按**末段名**认（任意一层一张——meta_path）。假宿主⛔ 比真宿主严（#167e 那一族）。
        let broken = false;
        let parsed = null;
        try { parsed = JSON.parse(text); } catch { broken = true; }
        const note = (message, error) => ({ message, error });
        if (norm === '.vv/api.json') {
          return done(m, m.method, {
            kind: 'api',
            notes: broken ? [note('正文不是合法 JSON：整份沿用默认账（替身句）', true)] : [],
          }) || true;
        }
        if (norm === '.vv/api.grants.json') {
          // 真宿主这里还要拿**生效契约**那组在册 id 查白名单（R181：一次打字错误把整道闸废掉）；
          // 假盘上那本册不在本层射程 ⇒ 只折"整份失效"那一格，ghost id 那条线归 cargo 那一案。
          const shape = !!(parsed && parsed.subjects && parsed.profiles);
          const dead = broken || !shape;
          return done(m, m.method, {
            kind: 'grants',
            notes: dead ? [note('api.grants.json 读不出一张能用的档表：那道自设的闸其实不生效（替身句）', true)] : [],
          }) || true;
        }
        if (norm === '.vv/project.json') {
          return done(m, m.method, {
            kind: 'project',
            notes: broken ? [note('声明档读不出：首个真消费者上线那天撞上（替身句）', true)] : [],
          }) || true;
        }
        if (norm.split('/').pop() === '.verilogviz.json') {
          // 层表替身：只折活闸要钉的那几格（坏 JSON 红／bindings・roles 段坏红／roles 值词表黄），
          // 真判据的完整词表与措辞归 protocol.rs 那颗正主（cargo 那一案逐句对）。
          const notes = [];
          if (broken) {
            notes.push(note('这张层表读不出：读侧整层当没有，改名/删除整颗拒单（替身句）', true));
          } else {
            if (parsed && 'bindings' in parsed && (typeof parsed.bindings !== 'object' || parsed.bindings === null || Array.isArray(parsed.bindings))) {
              notes.push(note('bindings 段不是对象表：读侧整段当没有（替身句）', true));
            }
            if (parsed && 'roles' in parsed) {
              if (typeof parsed.roles !== 'object' || parsed.roles === null || Array.isArray(parsed.roles)) {
                notes.push(note('roles 段不是对象表：这层角色一句不生效（替身句）', true));
              } else {
                for (const [k, v] of Object.entries(parsed.roles)) {
                  if (v !== 'part' && v !== 'circuit') notes.push(note(`roles 里「${k}」的值不在 part/circuit 词表里：按缺省 part 落（替身句）`, false));
                }
              }
            }
          }
          return done(m, m.method, { kind: 'meta', notes }) || true;
        }
        return deny(m, m.method, `[API_BAD_ARGS] checkConfigText 没做：${rel} 不是那几颗配置档（.vv/api.json・.vv/api.grants.json・.vv/project.json・任意目录的 .verilogviz.json）`) || true;
      }
      // W2／R418·MAP#15 深验随行：统一树 .djs 右键「设为部件／取消部件」的宿主腿——**形状替身**
      // （真语义＝protocol.rs::set_doc_role_at：写本层表 roles 段＋缺席表建一张＋写完推 siblings；
      // 拒单四臂〔role 词表／非 .djs／跳过的目录集／盘上不在〕＋写盘的真值归 cargo set_doc_role 那两案
      // 〔set_doc_role_writes_the_roles_section…＋set_doc_role_refuses_bad_role…〕——
      // 这里⛔ 二写 roles 落盘，只交回包形状 ⇔ desktop.ts 的 DocRoleReceipt＋真宿主回包的 table 字段）。
      // 域界校验照真宿主同一副（词表只认 part|circuit・只认 .djs・不在假盘＝NOT_FOUND——
      // 镜像真分支第一错，materializeBindings 同款纪律）；fail.role 是活闸喂失败脸的注入口。
      if (m.method === 'setDocRole') {
        if (fail.role) return deny(m, m.method, String(fail.role)) || true;
        const rel = badRel(args.doc);
        if (rel === null) return deny(m, m.method, `[API_BAD_ARGS] setDocRole 收到 ${String(args.doc)}：空串、绝对路径、盘符或 \`..\` 穿越`) || true;
        const role = String(args.role || '');
        if (role !== 'part' && role !== 'circuit') return deny(m, m.method, `[API_BAD_ARGS] setDocRole 的 role 只认 "part"|"circuit"（收到 ${role}）`) || true;
        if (!/\.djs$/i.test(rel)) return deny(m, m.method, `[API_BAD_REQUEST] setDocRole 只认画布文档 .djs（收到 ${rel}）——部件角色是画布域的身份`) || true;
        const fs = readFs();
        if (!(rel in fs)) return deny(m, m.method, `[API_NOT_FOUND] setDocRole 没设：${rel} 不在盘上`) || true;
        const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
        return done(m, m.method, { doc: rel, role, table: dir ? dir + '/.verilogviz.json' : '.verilogviz.json' }) || true;
      }
      if (m.method === 'openExamples') {
        if (fail.example) return deny(m, m.method, String(fail.example)) || true;
        const raw = String((args && args.fileName) || '');
        const src = args && args.source;
        const base = (raw.replace(/\\/g, '/').split('/').pop() || '');
        // 域界与真宿主同一副（正主＝shared/verilogDomain.ts 的 VERILOG_EXT，真壳那边是 protocol.rs 里的镜像常量）：
        // 假宿主⛔ 比真宿主严（多收/少收一种扩展名＝活闸在这棵树绿、真机在那棵树红＝#167e 那一族）。
        const VER = ['v', 'sv', 'vh'];
        const dot = ((base.match(/\.([A-Za-z0-9]+)$/) || ['', ''])[1] || '').toLowerCase();
        if (!base || !VER.includes(dot)) return deny(m, m.method, `[API_BAD_ARGS] openExamples 没写：「${base}」不在编译域里（示例只该落 .v/.sv/.vh），交来「${raw}」`) || true;
        if (typeof src !== 'string' || src.trim() === '') return deny(m, m.method, '[API_BAD_ARGS] openExamples 没写：正文是空的（那颗示例数据坏了）') || true;
        const tab = readFs();
        let rel = 'examples/' + base;
        for (let i = 2; rel in tab; i++) rel = 'examples/' + base.replace(/\.[A-Za-z0-9]+$/, '') + ` (${i}).` + dot;
        tab[rel] = src;
        writeFs(tab);
        return done(m, m.method, { path: rel, bytes: src.length, created: true, replacedBytes: null, snapshot: null }) || true;
      }
      // R441／#205：工作台上下文上行（sys.ctxSnapshot 三面的数据源——webview 随 dockview 事件防抖推）。
      // **形状替身**：真校验（三键缺一拒／api_rel 路径闸／visibleTabs 逐键 typed）归 cargo 那两案
      // （`report_workbench_context_arm_validates_stores_and_clears`＋`sys_ctx_snapshot_reflects_pushed_workbench_context`）——
      // 这里只负责活闸要钉的事：那一发真到宿主边界（calls 里 args 即推送载荷）＋回 null data
      // （⇔ 真宿主 report_workbench_context_at 成功回包的形状）。⛔ 二写判据（#167e 那一族）。
      if (m.method === 'reportWorkbenchContext') {
        desk.wbCtx = args;   // 末次推送载荷单存一颗（活闸读数方便——calls 里也有，别翻）
        return done(m, m.method, null) || true;
      }
      // R442·#207：工程内全文搜索的宿主腿——**形状替身**（真语义＝search.rs::search_at：walk_files
      // 走树降噪〔跳目录集＝点开头 ∪ node_modules/dist/target、点开头档⛔ 进回包、>2MB 跳读、
      // 前 8KB NUL＝二进制跳〕＋四颗预算帽＋线性 regex＋str::lines() 剥尾 \r——那些真值归 cargo
      // search 那十四案）。这里⛔ 二写 glob 语义（include/exclude——#167e 那一族），只对与 DH 共盘
      // 那张文件表交回包形状 ⇔ desktop.ts 的 SearchReceipt（results/matchCount/truncated/
      // truncatedReason/scannedFiles 五键全在）。已知差照实注：fake 盘住 localStorage——scan/bytes
      // 两档 truncatedReason 在假盘上咬不到（回包里那两档恒轮空，键照真宿主在）。
      // scanned 口径照真宿主：进了扫描名单的（含二进制档）先 +1 再按 oversize/NUL 跳读——
      // 跳目录集/点档在走树阶段就没进来（r442 [3] 的 scannedFiles 语义）。
      if (m.method === 'searchInProject') {
        const MATCH_CAP = 1000; const FILE_CAP = 200; const LINE_MATCHES_CAP = 32;
        const LINE_CHARS_CAP = 400; const QUERY_MAX_CHARS = 512;
        // 实参校验照真宿主同一副：query 缺/空/超帽、三开关类型错 ⇒ BAD_ARGS（空查询前端本就先拦，
        // 这道是宿主自己的第二道闸——⛔ 拿整仓灌通道）。
        const query = args.query;
        if (typeof query !== 'string' || query.trim() === '' || query.length > QUERY_MAX_CHARS) {
          return deny(m, m.method, `[API_BAD_ARGS] searchInProject 的 query 要 1..${QUERY_MAX_CHARS} 字符的非空串（收到 ${typeof query}）`) || true;
        }
        if (typeof args.caseSensitive !== 'boolean' || typeof args.regex !== 'boolean' || typeof args.wholeWord !== 'boolean') {
          return deny(m, m.method, '[API_BAD_ARGS] searchInProject 的 caseSensitive/regex/wholeWord 三开关都要布尔') || true;
        }
        // 词形照真宿主：字面量转义；wholeWord 包 \b(?:…)\b；大小写走 'i' 标志；regex 模式原样交
        // 引擎（坏模式 ⇒ BAD_REQUEST——r442 [8] 的拒单脸）。
        let src = args.regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (args.wholeWord) src = '\\b(?:' + src + ')\\b';
        let re;
        try { re = new RegExp(src, args.caseSensitive ? '' : 'i'); }
        catch (e) { return deny(m, m.method, `[API_BAD_REQUEST] searchInProject 没跑：查询不是合法正则（${e}）`) || true; }
        const fs = readFs();
        const results = []; let scanned = 0; let reason = null; let collected = 0;
        for (const k of Object.keys(fs).sort()) {
          const segs = k.split('/');
          const name = segs[segs.length - 1];
          if (segs.slice(0, -1).some((s) => s.startsWith('.') || ['node_modules', 'dist', 'target'].includes(s))) continue;
          if (name.startsWith('.')) continue;
          const content = String(fs[k]);
          scanned += 1;
          if (content.length > 2 * 1024 * 1024) continue;
          if (content.slice(0, 8192).includes('\u0000')) continue;
          const hits = [];
          const lines = content.split('\n');
          for (let li = 0; li < lines.length && reason === null; li++) {
            const line = lines[li].replace(/\r$/, '');   // 真宿主 str::lines() 剥尾 \r 同款
            const chars = [...line];
            const cut = chars.length > LINE_CHARS_CAP;
            let n = 0;
            let from = 0;   // 偏移扫描：非全局 RegExp 的 exec 恒回首匹配——直接循环＝同一处记到行帽
            let mm;
            while (n < LINE_MATCHES_CAP && (mm = re.exec(line.slice(from))) !== null) {
              if (mm[0] === '') { from += 1; continue; }   // 空匹配⇒前移（正则 (a*) 族）
              hits.push({ line: li + 1, col: from + mm.index + 1, len: [...mm[0]].length,
                text: cut ? chars.slice(0, LINE_CHARS_CAP).join('') : line, textTruncated: cut });
              from += mm.index + mm[0].length;
              n += 1;
              if (collected + hits.length >= MATCH_CAP) { reason = 'match'; break; }
            }
          }
          if (hits.length > 0) {
            if (results.length >= FILE_CAP) reason = 'file';   // 真宿主：扫完档后、push 前检查
            else { results.push({ file: k, hits }); collected += hits.length; }
          }
          if (reason !== null) break;
        }
        return done(m, m.method, { results,
          matchCount: collected,
          truncated: reason !== null,
          truncatedReason: reason, scannedFiles: scanned }) || true;
      }
      // writeTextFile
      {
        const rel = badRel(args.path);
        if (fail.write) return deny(m, m.method, String(fail.write)) || true;
        if (rel === null) return deny(m, m.method, `[API_BAD_ARGS] writeTextFile 收到 ${String(args.path)}：空串、绝对路径、盘符或 \`..\` 穿越`) || true;
        const content = String(args.content == null ? '' : args.content);
        const fs = readFs();
        const exists = rel in fs;
        if (exists && args.overwrite !== true) return deny(m, m.method, `[API_BAD_REQUEST] 已存在而未带 overwrite：${rel}`) || true;
        const snapshot = exists ? keepOld(fs, [rel]) : null;
        const replacedBytes = exists ? fs[rel].length : null;
        fs[rel] = content;
        writeFs(fs);
        return done(m, m.method, { path: rel, bytes: content.length, created: !exists, replacedBytes, snapshot }) || true;
      }
    };
    /* 应用到底走哪条路发枪，⛔ 当依据——两条都要收口（本层第一版就栽在这一课）：
     *  ① acquireVsCodeApi 路线：desktop.ts 是**模块加载即装**（installApprovalDock/installStatusDock
     *     在 import 期就 getVsCodeApiOrNull()）——bridge() 把**第一次 acquire 到的那颗 api 缓存进模块**，
     *     而此刻多半还在 DOMContentLoaded 之前＝抓到的是底层假宿主直塞的那颗（app.html 垫片随后才
     *     替换 acquireVsCodeApi）⇒ 应用全程直发 postMessage，`tauri.core.invoke` 一次都不过。
     *     ⇒ 替换 window.acquireVsCodeApi：应用第一次 acquire 时拿到的就是包过的 api（记账＋desk 应答，
     *        其余转手底层）。垫片随后把它换掉也无妨——② 路线接着收。
     *  ② tauri invoke 路线：应用若在垫片替换**之后**才第一次 acquire（时机赛跑），走的是
     *     `tauri.core.invoke`——core 取属性在调用期，替换 core 后照样进这层。两颗包装互斥命中
     *     （直发的 postMessage ⛔ 再进 invoke），⛔ 重复记账。 */
    let apiWrapped = null;
    const wrapApi = (real) => ({
      postMessage: (m) => { if (tapReq(m)) return; real.postMessage(m); },
      getState: (v) => real.getState(v),
      setState: (s) => real.setState(s),
    });
    let invokeWrapped = false, acquireWrapped = false;
    const wrapBoth = () => {
      if (!acquireWrapped && typeof window.acquireVsCodeApi === 'function' && !window.acquireVsCodeApi.__deskTag) {
        const origAcquire = window.acquireVsCodeApi;
        const wrapped = () => {
          if (!apiWrapped) apiWrapped = wrapApi(origAcquire());
          return apiWrapped;
        };
        wrapped.__deskTag = 'desk';
        window.acquireVsCodeApi = wrapped;
        acquireWrapped = true;
      }
      const tauri = window.__TAURI__;
      if (!invokeWrapped && tauri && tauri.core && typeof tauri.core.invoke === 'function' && tauri.core.__deskTag !== 'desk') {
        const orig = tauri.core.invoke.bind(tauri.core);
        tauri.core = {
          __deskTag: 'desk',
          invoke: (cmd, a) => {
            if (cmd === 'vvh_request' && a && a.msg) {
              let m = null; try { m = JSON.parse(a.msg); } catch { /* 坏 JSON＝底层那一形，透传 */ }
              if (m && tapReq(m)) return Promise.resolve();
            }
            return orig(cmd, a);
          },
        };
        invokeWrapped = true;
      }
      if (!acquireWrapped || (window.__TAURI__ && !invokeWrapped)) setTimeout(wrapBoth, 0);
    };
    wrapBoth();
  }, spec || {});
}

/** 读桌面层的账（calls/replies/seq/fail）＋与 DH 共盘的那张文件表现读。 */
async function deskReadout(page) {
  return page.evaluate(() => {
    const d = window.__vvDesk;
    let fs = {};
    try { const r = localStorage.getItem('vv-fake-fs'); fs = r ? JSON.parse(r) : {}; } catch { fs = {}; }
    return {
      calls: d ? d.calls.slice() : [],
      replies: d ? d.replies.slice() : [],
      seq: d ? d.seq.slice() : [],
      fail: d ? Object.assign({}, d.fail) : {},
      wbCtx: d ? (d.wbCtx || null) : null,   // R441：末次工作台上下文推送载荷（reportWorkbenchContext 臂单存的那颗）
      fs,
    };
  });
}

/** 某一颗方法至今被叫了几次（写链 no-op 那格的「调用数没涨」判据用）。 */
async function deskCallCount(page, method) {
  const r = await deskReadout(page);
  return r.calls.filter((c) => c.method === method).length;
}

module.exports = { installDeskOps, deskReadout, deskCallCount };
