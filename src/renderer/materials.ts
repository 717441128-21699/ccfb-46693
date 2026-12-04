/**
 * 原料库窗口:原料表格 / 分类筛选 / 搜索 / 化学成分编辑(含合计校验与归一) / 新增删除 / 备份。
 */
import { uid } from '../core/chemistry';
import { OXIDES, CALC_OXIDES, CATEGORY_LABEL } from '../core/oxides';
import type { DbShape, Material, MaterialCategory, OxideKey } from '../core/types';
import { api, esc, toast, openModal, confirmDialog, initNav, onDbChanged, categoryBadge } from './ui';

let db: DbShape = null as unknown as DbShape;
let catFilter: MaterialCategory | 'all' = 'all';
let kw = '';

const wrap = document.getElementById('mat-table-wrap') as HTMLElement;
const chipsEl = document.getElementById('category-chips') as HTMLElement;
const countEl = document.getElementById('mat-count') as HTMLElement;
const searchEl = document.getElementById('mat-search') as HTMLInputElement;

initNav('materials');

async function boot() {
  db = await api.getDb();
  renderChips();
  renderTable();
  onDbChanged(async () => { db = await api.getDb(); renderChips(); renderTable(); });
  searchEl.addEventListener('input', () => { kw = searchEl.value.trim().toLowerCase(); renderTable(); });
  document.getElementById('btn-add-material')?.addEventListener('click', () => openEditor(null));
  document.getElementById('btn-export')?.addEventListener('click', async () => {
    const r = await api.exportBackup();
    if (!r.canceled) toast(`备份已导出:${r.path}`, 'ok', 5000);
  });
}

const CATS: MaterialCategory[] = ['feldspar', 'silica', 'clay', 'flux', 'colorant', 'opacifier', 'auxiliary'];

function renderChips() {
  if (!db) return;
  const counts: Record<string, number> = { all: db.materials.length };
  for (const m of db.materials) counts[m.category] = (counts[m.category] ?? 0) + 1;
  const chip = (key: string, label: string, n: number) =>
    `<button class="chip ${catFilter === key ? 'active' : ''}" data-cat="${key}">${label} <span class="muted" style="font-size:11px">${n}</span></button>`;
  chipsEl.innerHTML = chip('all', '全部', counts.all ?? 0) +
    CATS.map((c) => chip(c, CATEGORY_LABEL[c], counts[c] ?? 0)).join('');
  chipsEl.querySelectorAll<HTMLElement>('.chip').forEach((b) => {
    b.addEventListener('click', () => { catFilter = b.dataset.cat as typeof catFilter; renderChips(); renderTable(); });
  });
}

function compositionSum(m: Material): number {
  return Object.values(m.oxides).reduce((s, v) => s + (v ?? 0), 0);
}

function topOxides(m: Material, n = 5): [OxideKey, number][] {
  return (Object.entries(m.oxides) as [OxideKey, number][])
    .filter(([k, v]) => k !== 'LOI' && v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, n);
}

function renderTable() {
  if (!db) return;
  const list = db.materials.filter((m) => {
    if (catFilter !== 'all' && m.category !== catFilter) return false;
    if (!kw) return true;
    const hay = [m.name, m.aliases ?? '', m.note ?? '', ...Object.keys(m.oxides).map((k) => OXIDES[k as OxideKey]?.nameCn ?? k)].join(' ').toLowerCase();
    return hay.includes(kw);
  });
  countEl.textContent = `显示 ${list.length} / ${db.materials.length} 种原料`;

  if (!list.length) {
    wrap.innerHTML = `<div class="empty-state"><span class="e-ico">🧱</span><h3>没有符合条件的原料</h3><p>换个筛选条件,或新增一种原料。</p></div>`;
    return;
  }

  wrap.innerHTML = `
    <table class="data-table">
      <thead><tr>
        <th style="width:190px">原料</th><th style="width:110px">类别</th>
        <th>主要化学成分(重量 %)</th><th style="width:80px">合计</th><th style="width:230px">备注</th><th style="width:120px">操作</th>
      </tr></thead>
      <tbody>
        ${list.map((m) => {
          const sum = compositionSum(m);
          const sumCls = Math.abs(sum - 100) <= 1.5 ? 'color:var(--ok);font-weight:700' : 'color:var(--warn);font-weight:700';
          const ox = topOxides(m).map(([k, v]) => `<span>${OXIDES[k].formula} <b>${v}</b></span>`).join('');
          return `
          <tr class="material-row" data-id="${esc(m.id)}">
            <td class="mat-name-cell">${esc(m.name)}
              ${m.aliases ? `<span class="aliases">${esc(m.aliases)}</span>` : ''}
              ${m.builtin ? '<span class="badge builtin" style="margin-top:3px">内置</span>' : ''}
            </td>
            <td>${categoryBadge(m.category)}</td>
            <td><div class="oxide-mini">${ox}</div></td>
            <td><span style="${sumCls};font-variant-numeric:tabular-nums">${sum.toFixed(1)}</span></td>
            <td class="small muted" style="line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(m.note ?? '')}</td>
            <td>
              <div class="row" style="gap:4px">
                <button class="btn sm" data-edit="${esc(m.id)}">✏️ 编辑</button>
                <button class="btn sm danger" data-del="${esc(m.id)}">删除</button>
              </div>
            </td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>`;

  wrap.querySelectorAll<HTMLElement>('[data-edit]').forEach((b) =>
    b.addEventListener('click', () => {
      const m = db!.materials.find((x) => x.id === b.dataset.edit);
      if (m) openEditor(m);
    }));
  wrap.querySelectorAll<HTMLElement>('[data-del]').forEach((b) =>
    b.addEventListener('click', () => void deleteMaterial(b.dataset.del!)));
}

async function deleteMaterial(id: string) {
  const m = db?.materials.find((x) => x.id === id);
  if (!m) return;
  const used = db?.formulas.filter((f) => f.lines.some((l) => l.materialId === id) || f.colorants.some((c) => c.materialId === id)).length ?? 0;
  const msg = `确定删除原料「${m.name}」吗?${used ? `\n\n注意:有 ${used} 个配方正在使用它,删除后这些配方的该行会显示"原料缺失",需重新选择。` : ''}`;
  const ok = await confirmDialog(msg, '删除原料');
  if (!ok) return;
  await api.deleteMaterial(id);
  db!.materials = db!.materials.filter((x) => x.id !== id);
  renderChips(); renderTable();
  toast(`原料「${m.name}」已删除`, 'ok');
}

/* ---------------- 原料编辑弹窗 ---------------- */
function openEditor(existing: Material | null) {
  if (!db) return;
  const isNew = !existing;
  const m: Material = existing ? JSON.parse(JSON.stringify(existing)) : {
    id: uid('mat'), name: '', category: 'feldspar', aliases: '', oxides: {}, note: '',
    builtin: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };

  const body = document.createElement('div');
  body.innerHTML = `
    <div class="grid-2">
      <label class="field"><span class="lbl">原料名称 *</span><input class="input" id="me-name" value="${esc(m.name)}" placeholder="如:钾长石"></label>
      <label class="field"><span class="lbl">类别</span>
        <select class="input" id="me-cat">${CATS.map((c) => `<option value="${c}" ${m.category === c ? 'selected' : ''}>${CATEGORY_LABEL[c]}</option>`).join('')}</select></label>
    </div>
    <label class="field"><span class="lbl">别名 / 俗称</span><input class="input" id="me-alias" value="${esc(m.aliases ?? '')}" placeholder="如:K-feldspar / 长石"></label>
    <label class="field"><span class="lbl">说明(产地、典型用途、注意事项)</span><textarea class="input" id="me-note">${esc(m.note ?? '')}</textarea></label>
    <div class="row items-center" style="margin:4px 0 8px">
      <b>化学成分(收到基重量 %)</b>
      <span class="composition-sum" id="me-sum"></span>
      <span class="spacer"></span>
      <button class="btn sm" id="me-normalize" type="button">📐 按比例归一到 100%</button>
      <button class="btn sm ghost" id="me-clear" type="button">清空成分</button>
    </div>
    <div class="oxide-edit-grid" id="me-oxides"></div>`;

  const footer = document.createElement('div');
  footer.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;width:100%';
  const cancel = document.createElement('button'); cancel.className = 'btn'; cancel.textContent = '取消';
  const save = document.createElement('button'); save.className = 'btn primary'; save.textContent = isNew ? '➕ 新增原料' : '💾 保存修改';
  footer.append(cancel, save);

  const handle = openModal({ title: isNew ? '新增原料' : `编辑原料 · ${m.name}`, body, footer, width: 'wide' });
  cancel.addEventListener('click', () => handle.close());

  const grid = body.querySelector('#me-oxides') as HTMLElement;
  const sumEl = body.querySelector('#me-sum') as HTMLElement;

  function buildOxideInputs() {
    grid.innerHTML = [...CALC_OXIDES, 'LOI' as OxideKey].map((k) => {
      const meta = OXIDES[k];
      const v = m.oxides[k] ?? '';
      return `<div class="oxide-edit-item" title="${esc(meta.nameCn)} ${meta.molarMass ? `· 摩尔质量 ${meta.molarMass}` : ''}">
        <label>${meta.formula} <span class="muted">${esc(meta.nameCn)}</span></label>
        <input class="input num" data-oxide="${k}" type="number" step="0.01" min="0" value="${v === '' ? '' : v}"></div>`;
    }).join('');
    grid.querySelectorAll<HTMLInputElement>('input[data-oxide]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const k = inp.dataset.oxide as OxideKey;
        const v = Number(inp.value);
        if (inp.value === '' || Number.isNaN(v)) delete m.oxides[k];
        else m.oxides[k] = v;
        updateSum();
      });
    });
    updateSum();
  }

  function updateSum() {
    const sum = Object.values(m.oxides).reduce((s, v) => s + (v ?? 0), 0);
    sumEl.textContent = `合计 ${sum.toFixed(2)}%`;
    sumEl.className = `composition-sum ${Math.abs(sum - 100) <= 1.5 ? 'ok' : 'bad'}`;
  }

  body.querySelector('#me-normalize')?.addEventListener('click', () => {
    const sum = Object.values(m.oxides).reduce((s, v) => s + (v ?? 0), 0);
    if (sum <= 0) { toast('请先填写至少一项成分', 'warn'); return; }
    for (const k of Object.keys(m.oxides) as OxideKey[]) {
      m.oxides[k] = Math.round(((m.oxides[k] ?? 0) / sum) * 10000) / 100;
    }
    buildOxideInputs();
    toast('已按比例归一到 100%(含烧失量)', 'ok');
  });
  body.querySelector('#me-clear')?.addEventListener('click', () => {
    m.oxides = {}; buildOxideInputs();
  });

  save.addEventListener('click', async () => {
    const name = (body.querySelector('#me-name') as HTMLInputElement).value.trim();
    if (!name) { toast('请填写原料名称', 'err'); return; }
    const sum = Object.values(m.oxides).reduce((s, v) => s + (v ?? 0), 0);
    if (sum <= 0) { toast('请至少填写一种化学成分', 'err'); return; }
    if (Math.abs(sum - 100) > 5) {
      const ok = await confirmDialog(`成分合计为 ${sum.toFixed(1)}%,与 100% 偏差较大。仍要保存吗?(可点"归一到100%"自动修正)`, '成分合计偏差', false);
      if (!ok) return;
    }
    m.name = name;
    m.category = (body.querySelector('#me-cat') as HTMLSelectElement).value as MaterialCategory;
    m.aliases = (body.querySelector('#me-alias') as HTMLInputElement).value.trim();
    m.note = (body.querySelector('#me-note') as HTMLTextAreaElement).value.trim();
    m.updatedAt = new Date().toISOString();
    const saved = await api.saveMaterial(m);
    const idx = db!.materials.findIndex((x) => x.id === saved.id);
    if (idx >= 0) db!.materials[idx] = saved; else db!.materials.push(saved);
    renderChips(); renderTable();
    handle.close();
    toast(`原料「${m.name}」已保存`, 'ok');
  });

  buildOxideInputs();
}

void boot();
