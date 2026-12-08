// AI生成
// 沙盒电路 → Verilog 导出：把图形电路转成结构化 Verilog module。
// 覆盖：输入/输出引脚、7 种逻辑门、D 触发器（always 块）、时钟（initial 振荡）、
// 常量（assign / wire）。多位器件（总线/存储器/数码管等）生成注释占位。
//
// 信号合并（电气正确性的关键）：一个驱动端口（source id:port）拉出的所有连线
// 在 Verilog 里必须是**同一个 net**——否则同名节点分叉后其余 wire 无驱动悬空。

const GATE_MAP: Record<string, string> = {
  And: 'and', Or: 'or', Not: 'not', Xor: 'xor', Nand: 'nand', Nor: 'nor', Xnor: 'xnor',
};

export function generateVerilog(paper: any, moduleName = 'sandbox_circuit'): string {
  const cells: any[] = paper.model.getCells();
  const gates = cells.filter((c) => !(typeof c.isLink === 'function' && c.isLink()));
  // R637②：格上声明位宽（Input/Dff/Mux 等 self 带 bits，引擎口定义才是真相——Dff 引擎 reset
  // 字据 `Vector3vl.fromBin(initial, port.bits)`）；link 属性缺/旧时⛔ 塌 1-bit 把总线出口写残。
  const cellBits = new Map<string, number>();
  for (const c of gates) { const b = Number(c.get('bits')) || 0; if (b > 0) cellBits.set(String(c.id), b); }
  const links = paper.model.getLinks().map((l: any) => ({
    source: l.get('source') || {},
    target: l.get('target') || {},
    netname: l.get('netname') ? String(l.get('netname')) : null,
    bits: Number(l.get('bits')) || 1,
  }));

  // ---- 第一遍：net 合并。key = 驱动端口 'cellId:port'，net 名取该组第一条连线的 netname ----
  const driveNet = new Map<string, { name: string; bits: number }>();
  for (const lk of links) {
    if (!lk.source.id) continue;
    const key = `${lk.source.id}:${lk.source.port}`;
    if (!driveNet.has(key)) {
      const declared = cellBits.get(String(lk.source.id)) ?? 0;   // 源格位宽与线位宽取大（⛔ 单看 link）
      driveNet.set(key, { name: lk.netname || `net_${driveNet.size + 1}`, bits: Math.max(lk.bits, declared) });
    }
  }
  // UI-PENDING-80-1：netname 只是显示标签，拓扑不同的两组可能同名；Verilog 同名即同网，
  // 直接导出会把画布上独立的两路静默合并。跨组撞名时首组保留原名，后续加 _2/_3 消歧。
  const usedNetNames = new Set<string>();
  for (const net of driveNet.values()) {
    const base = net.name;
    let name = base;
    let n = 2;
    while (usedNetNames.has(name)) name = `${base}_${n++}`;
    net.name = name;
    usedNetNames.add(name);
  }
  // 端口 → net 名（驱动端口直接取；负载端口沿其连线找到源 net）
  const netOfPort = (id: string, port: string): { name: string; bits: number } | null => {
    const k = `${id}:${port}`;
    if (driveNet.has(k)) return driveNet.get(k)!;
    const lk = links.find((l: any) => l.target && l.target.id === id && l.target.port === port);
    if (lk && lk.source.id) {
      const sk = `${lk.source.id}:${lk.source.port}`;
      const declared = cellBits.get(String(lk.source.id)) ?? 0;
      return driveNet.get(sk) ?? { name: lk.netname || 'unnamed', bits: Math.max(lk.bits, declared) };
    }
    return null;
  };

  // ---- 第二遍：声明与实例 ----
  const inputs = gates.filter((c) => c.get('type') === 'Input');
  const outputs = gates.filter((c) => c.get('type') === 'Output');
  const range = (bits: number) => (bits > 1 ? `[${bits - 1}:0] ` : '');

  const header: string[] = [`module ${moduleName}(`];
  const ports: string[] = [];
  for (const c of inputs) {
    const net = netOfPort(c.id, 'out');
    if (net) ports.push(`  input  ${range(net.bits)}${net.name}`);
  }
  for (const c of outputs) {
    const net = netOfPort(c.id, 'in');
    if (net) ports.push(`  output ${range(net.bits)}${net.name}`);
  }
  header.push(ports.join(',\n'));
  header.push(');');

  const body: string[] = [];
  // 逻辑门
  let gateIdx = 0;
  for (const c of gates) {
    const type = String(c.get('type'));
    const vOp = GATE_MAP[type];
    if (!vOp) continue;
    const inNets: string[] = [];
    // R14.1：扇入保真——右键菜单可把门扇入改到 2–16（inputs 构造参数，存档随 DEVICE_PARAM_KEYS
    // 走），旧形硬编码 ['in1','in2'] 会把 in3 起的脚整批丢掉（`and g1(y, n1, n1)`＝电气错误）。
    // Not 恒一脚；inputs 缺席/坏值回落 2（保持旧形缺省行为）。shared/djsVerilog 的 inPortsOfGate
    // 按连线动态收——那条通道一直是对的，本修对齐它。
    const fan = type === 'Not' ? 1
      : (Number(c.get('inputs')) > 0 ? Math.floor(Number(c.get('inputs'))) : 2);
    const inPorts = type === 'Not' ? ['in'] : Array.from({ length: fan }, (_, i) => `in${i + 1}`);
    for (const p of inPorts) {
      const net = netOfPort(c.id, p);
      inNets.push(net ? net.name : 'x');
    }
    const outNet = netOfPort(c.id, 'out');
    const outName = outNet ? outNet.name : `g${++gateIdx}_out`;
    body.push(`  ${vOp} g${++gateIdx}(${outName}, ${inNets.join(', ')});`);
  }
  // 常量：assign（有负载连线）或独立 wire 声明（无负载）
  let constIdx = 0;
  for (const c of gates) {
    if (c.get('type') !== 'Constant') continue;
    const cv = String(c.get('constant') || '0');
    const outNet = netOfPort(c.id, 'out');
    if (outNet && links.some((lk: any) => lk.source.id === c.id)) {
      body.push(`  assign ${outNet.name} = ${cv.length}'b${cv};`);
    } else {
      body.push(`  wire ${range(cv.length)}const_${++constIdx} = ${cv.length}'b${cv};`);
    }
  }
  // D 触发器
  for (const c of gates) {
    if (c.get('type') !== 'Dff') continue;
    const f = (port: string) => {
      const net = netOfPort(c.id, port);
      return net ? net.name : `dff_${String(c.id).slice(0, 4)}_${port}`;
    };
    const d = f('in'), q = f('out'), clk = f('clk');
    const init = String(c.get('initial') ?? 'x');
    // R637①：引擎字据 `_resetPortValue → Vector3vl.fromBin(initial, port.bits)`＝initial 是**位串**
    // （多位 Dff 可存 '1010'/'xxxx'），旧形 `1'b${init}` 遇多位＝`1'b1010` 语法垃圾、全 x 位串
    // （'xxxx'≠'x'）还被当有初值写出去。新形：含 0/1  definite 位才落 initial，**按实际位宽**前缀；
    // 纯 x/z＝省 initial（引擎默认本就是 x，写出反而多一条误导性的 assign 语义）。
    const initRe = /[01]/.test(init) ? `  initial ${q} = ${init.length}'b${init.toLowerCase()};\n` : '';
    body.push(`${initRe}  always @(posedge ${clk}) ${q} <= ${d};`);
  }
  // 时钟
  for (const c of gates) {
    if (c.get('type') !== 'Clock') continue;
    const outNet = netOfPort(c.id, 'out');
    if (!outNet) continue;
    const half = Number(c.get('propagation')) || 100;
    body.push(`  // 时钟：半周期 ${half} tick（沙盒内 1 tick ≈ 10ms，仿真时可自行调整延时）`);
    body.push(`  initial begin ${outNet.name} = 0; forever #${Math.max(1, Math.round(half / 2))} ${outNet.name} = ~${outNet.name}; end`);
  }
  // 未支持器件占位
  for (const c of gates) {
    const type = String(c.get('type'));
    if (['Input', 'Output', 'Lamp', ...Object.keys(GATE_MAP), 'Constant', 'Dff', 'Clock'].includes(type)) continue;
    body.push(`  // ${type}（${String(c.get('celltype') || c.get('net') || c.id).slice(0, 12)}）暂不支持导出，请手工补全`);
  }
  // 灯注释（观察点）
  for (const c of gates) {
    if (c.get('type') !== 'Lamp') continue;
    const net = netOfPort(c.id, 'in');
    if (net) body.push(`  // 指示灯 ← ${net.name}`);
  }

  body.push('endmodule');
  return [...header, ...body].join('\n');
}
