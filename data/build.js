/* ============================================================
 * 构建脚本：data/models.json  →  models.html 内的数据块
 * 用法：在本目录执行 node build.js（或双击 build.bat）
 * 说明：所有数据以 models.json 为唯一来源；本脚本负责
 *       1) 派生 outN / 耗时文案 / 任务耗时 / 曲线种子
 *       2) 覆写 models.html 中“数据块 START … END”之间的内容
 * ============================================================ */

const fs = require('fs');
const path = require('path');

const HERE = __dirname;
const JSON_PATH = path.join(HERE, 'models.json');
const HTML_PATH = path.join(HERE, '..', 'models.html');

const START = '  /* ===== 数据块 START：由 data/models.json 构建生成，请勿手改 ===== */';
const END = '  /* ===== 数据块 END ===== */';

/* ---------- 工具 ---------- */
const q = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
const sec = s => (typeof s === 'number' ? s.toFixed(1) : String(s));
const num = v => (Number.isFinite(+v) ? String(+v) : '0');
const obj = o => {
  const parts = Object.keys(o).filter(k => o[k] !== undefined && o[k] !== null || k === 'cand')
    .map(k => `${k}:${val(o[k])}`);
  return `{ ${parts.join(', ')} }`;
};
const val = v => {
  if (v === null) return 'null';
  if (typeof v === 'string') return q(v);
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if (Array.isArray(v)) return '[' + v.map(val).join(',') + ']';
  return obj(v);
};

const hash = s => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 100000;
  return h;
};

/* ---------- 读取 ---------- */
const data = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
const models = data.models || [];
const cats = data.categories || [];
const cands = data.candidates || [];
const tasks = data.tasks || [];
const THRESHOLD = data.threshold;

/* ---------- 校验 ---------- */
const keys = models.map(m => m.key);
const ids = models.map(m => m.id);
if (new Set(keys).size !== keys.length) throw new Error('models[].key 有重复');
if (new Set(ids).size !== ids.length) throw new Error('models[].id 有重复');
cats.forEach(c => c.units.forEach(k => {
  if (!models.some(m => m.key === k)) throw new Error(`分类 ${c.no} 引用了不存在的模型 ${k}`);
}));
models.filter(m => m.type === 'chain').forEach(m => {
  if (!Array.isArray(m.stages) || !m.stages.length) throw new Error(`${m.id} 缺少 stages`);
  m.stages.forEach(k => {
    if (!models.some(x => x.key === k)) throw new Error(`${m.id} 的环节 ${k} 不存在`);
  });
});
tasks.forEach(t => {
  if (!models.some(m => m.key === t.unit)) throw new Error(`任务 ${t.id} 的 unit=${t.unit} 不存在`);
  if (t.cand && !cands.some(c => c.id === t.cand)) throw new Error(`任务 ${t.id} 的候选 ${t.cand} 不存在`);
});

/* ---------- 派生形如页面所需的运行时结构 ---------- */
const outNof = m => m.outs.reduce((s, o) => s + (o.t === 'num' ? +o.n || 0 : 0), 0);
const unitIdx = k => keys.indexOf(k);

const modelBody = m => {
  const meta = {
    owner: m.meta.owner, org: m.meta.org,
    vers: m.meta.vers.map(v => [v.ver, `${sec(v.costSec)} s`]),
    desc: m.meta.desc
  };
  const outs = m.outs.map(o => o);
  const params = m.params.map(p => {
    const out = { k: p.k, t: p.t, v: p.v };
    if (p.u) out.u = p.u;
    out.rg = p.rg; out.req = p.req ? 1 : 0;
    return out;
  });
  const head = `id:${q(m.id)}, name:${q(m.name)}, cat:${m.cat}, ` +
    (m.type === 'chain' ? `type:'chain', stages:${val(m.stages)}, ` : '');
  return `${m.key}:{ ${head}outs:${val(outs)}, outN:${outNof(m)}, cost:${q(`${sec(m.costSec)} s`)}, costNum:${q(sec(m.costSec))},\n` +
    `      meta:${val(meta)},\n` +
    `      params:${val(params)} }`;
};

const mList = models.filter(m => m.type !== 'chain');
const chainModels = models.filter(m => m.type === 'chain');

const lines = [];
lines.push(START);
lines.push('  const M = {');
lines.push(mList.map(m => '    ' + modelBody(m)).join(',\n'));
lines.push('  };');
chainModels.forEach(m => lines.push(`  M.${m.key} = ${modelBody(m).replace(/^[^{]*/, '')};`));
lines.push('');
lines.push('  const CATS = [');
lines.push(cats.map(c => `    { no:${q(c.no)}, units:${val(c.units)} }`).join(',\n'));
lines.push('  ];');
lines.push('');
lines.push('  const CANDS = [');
lines.push(cands.map(c => `    { id:${q(c.id)}, src:${q(c.src)}, desc:${q(c.desc)}, sim:${c.sim} }`).join(',\n'));
lines.push('  ];');
lines.push(`  const THRESHOLD = ${THRESHOLD};`);
lines.push('');
lines.push('  const S = {');
lines.push("    unit:'c1',");
lines.push('    step:1,');
lines.push('    seq:0,');
lines.push('    stage:null,');
lines.push('    resultTask:null,');
lines.push('    busy:false,');
lines.push('    tasks:[');
const taskLines = tasks.map(t => {
  const m = models.find(x => x.key === t.unit);
  const seed = (0.6 + hash(t.id) % 40 / 10 + unitIdx(t.unit) * 0.3).toFixed(1);
  return `      { id:${q(t.id)}, unit:${q(t.unit)}, name:${q(t.name)}, time:${q(t.time)}, st:${q(t.st)}, ` +
    `prog:${num(t.prog)}, cost:${q(sec(m.costSec))}, seed:${seed}, cand:${t.cand ? q(t.cand) : 'null'} }`;
});
lines.push(taskLines.join(',\n'));
lines.push('    ]');
lines.push('  };');
lines.push(END);

const block = lines.join('\n') + '\n';

/* ---------- 写入 models.html ---------- */
let html = fs.readFileSync(HTML_PATH, 'utf8');
const s = html.indexOf(START);
const e = html.indexOf(END);
if (s >= 0 && e > s) {
  html = html.slice(0, s) + block + html.slice(e + END.length + 1);
} else {
  /* 首次接入：替换手写数据块 */
  const a = html.indexOf('  const M = {');
  const b = html.indexOf('  /* ================= 工具 ================= */');
  if (a < 0 || b < 0) throw new Error('未找到数据块，也未找到可替换的手写数据块');
  html = html.slice(0, a) + block + '\n' + html.slice(b);
}
fs.writeFileSync(HTML_PATH, html, 'utf8');

console.log(`已生成：${models.length} 个模型（${chainModels.length} 个串联）、` +
  `${cands.length} 条实测候选、${tasks.length} 条任务 → ${HTML_PATH}`);
