/**
 * 配方计算窗口:
 * 左侧配方列表;右侧配方编辑器 + 实时塞格尔式/范围/膨胀诊断;
 * 反算目标配方、换原料配平、打印称重单、工作室设置、备份恢复。
 */
import {
  analyzeFormula, reverseSolve, substituteMaterial, directSwapLines,
  buildWeighSheet, emptyFormula, uid, today, round2,
  DEFAULT_REVERSE_MATERIAL_IDS,
} from '../core/chemistry';
import {
  OXIDES, FLUX_OXIDES, SEGER_RANGES, TEMP_BAND_LABEL, tempBand,
  BODY_CTE_PRESETS, CATEGORY_LABEL,
} from '../core/oxides';
import type {
  DbShape, Formula, Material, TargetSeger, ReverseResult, OxideKey,
  RecipeLine, ColorantLine,
} from '../core/types';
import { api, esc, toast, openModal, confirmDialog, initNav, onDbChanged } from './ui';

/* ---------------- 会话状态 ---------------- */
// boot() 在任何渲染前完成赋值;用非空初始值避免闭包内的空值收窄噪声
let db: DbShape = null as unknown as DbShape;
let currentId: string | null = null;
let draft: Formula | null = null;
let dirty = false;
let searchKw = '';
let batchGrams = 1000;
let preparedBy = '';
try { preparedBy = localStorage.getItem('glaze.preparedBy') ?? ''; } catch { /* ignore */ }

const mainEl = document.getElementById('formula-main') as HTMLElement;
const listEl = document.getElementById('formula-list') as HTMLElement;
const searchEl = document.getElementById('formula-search') as HTMLInputElement;

initNav('formula');

/* ---------------- 启动 ---------------- */
async function boot() {
  db = await api.getDb();
  renderList();
  onDbChanged(async () => {
    db = await api.getDb();
    renderList();
    if (currentId && !dirty) {
      const f = db.formulas.find((x) => x.id === currentId);
      if (f) { draft = clone(f); mountEditor(); }
      else { currentId = null; draft = null; showEmpty(); }
    }
  });
  api.onAppAction((action) => { if (action === 'new-formula') void createNew(); });
  window.addEventListener('app:navigate-here', (ev) => {
    const detail = (ev as CustomEvent<{ formulaId?: string }>).detail;
    if (detail?.formulaId) void selectFormula(detail.formulaId, true);
  });
  searchEl.addEventListener('input', () => { searchKw = searchEl.value.trim(); renderList(); });

  document.getElementById('btn-new')?.addEventListener('click', () => void createNew());
  document.getElementById('btn-empty-new')?.addEventListener('click', () => void createNew());
  document.getElementById('btn-settings')?.addEventListener('click', () => openSettings());
  document.getElementById('btn-data-folder')?.addEventListener('click', async () => {
    const p = await api.openDataFolder();
    toast(`数据目录:${p}`, 'info', 4000);
  });
  document.getElementById('btn-backup')?.addEventListener('click', () => openBackup());

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void saveCurrent();
    }
  });
  window.addEventListener('beforeunload', (e) => {
    if (dirty) { e.preventDefault(); e.returnValue = ''; }
  });

  // 默认选中第一个配方(通常是老方-01)
  if (db.formulas.length) void selectFormula(db.formulas[0].id, true);
}

function clone<T>(v: T): T { return JSON.parse(JSON.stringify(v)) as T; }

/* ---------------- 配方列表 ---------------- */
function renderList() {
  if (!db) return;
  const kw = searchKw.toLowerCase();
  const items = db.formulas
    .filter((f) => !kw || [f.name, f.code ?? '', f.glazeFamily ?? '', f.source ?? ''].join(' ').toLowerCase().includes(kw))
    .sort((a, b) => (a.code ?? '').localeCompare(b.code ?? ''));
  listEl.innerHTML = items.length ? items.map((f) => {
    const a = analyzeFormula(f, db!.materials);
    const worst = a.warnings.some((w) => w.level === 'error') ? 'var(--err)'
      : a.warnings.some((w) => w.level === 'warn') ? 'var(--warn)' : 'var(--ok)';
    const recCount = f.records.length;
    return `
    <button class="formula-item ${f.id === currentId ? 'active' : ''}" data-id="${esc(f.id)}">
      <div class="fi-name">
        <span class="fi-dot" style="background:${worst}"></span>
        <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</span>
      </div>
      <div class="fi-meta">
        ${f.code ? `<span class="fi-code">${esc(f.code)}</span>` : ''}
        <span>${f.firingTempC}℃</span>
        <span>${f.glazeType === 'matte' ? '无光' : '光亮'}</span>
        <span>🔥 ${recCount}</span>
      </div>
    </button>`;
  }).join('') : `<div class="empty-state" style="padding:30px 16px"><p>没有匹配的配方</p></div>`;

  listEl.querySelectorAll<HTMLElement>('.formula-item').forEach((el) => {
    el.addEventListener('click', () => void selectFormula(el.dataset.id!, false));
  });
}

async function selectFormula(id: string, force = false) {
  if (!db) return;
  if (!force && dirty && draft) {
    const ok = await confirmDialog(`当前配方「${draft.name}」有未保存的修改,切换后将丢失。确定切换吗?`, '未保存的修改');
    if (!ok) return;
  }
  const f = db.formulas.find((x) => x.id === id);
  if (!f) return;
  currentId = id;
  draft = clone(f);
  dirty = false;
  renderList();
  mountEditor();
}

async function createNew() {
  if (dirty && draft) {
    const ok = await confirmDialog(`当前配方「${draft.name}」有未保存的修改,新建将放弃这些修改。`, '新建配方');
    if (!ok) return;
  }
  const f = emptyFormula();
  if (db) f.bodyCTE = db.settings.bodyCTEDefault;
  currentId = null;
  draft = f;
  dirty = true;
  renderList();
  mountEditor();
  toast('已创建空白配方,先选择原料并输入百分比', 'ok');
}

function showEmpty() {
  mainEl.innerHTML = `<div class="empty-state">
    <span class="e-ico">⚗️</span><h3>从左侧选择一个配方,或新建配方</h3>
    <p>输入原料百分比后,这里会实时换算塞格尔式、判定铝硅范围、估算膨胀系数。</p>
    <button class="btn primary" id="btn-empty-new2">＋ 新建配方</button></div>`;
  document.getElementById('btn-empty-new2')?.addEventListener('click', () => void createNew());
}

/* ---------------- 编辑器骨架 ---------------- */
function mountEditor() {
  if (!draft || !db) return;
  const d = draft;
  mainEl.innerHTML = `
  <div class="editor-grid">
    <div style="min-width:0">
      <div class="card" style="margin-bottom:14px">
        <div class="card-body">
          <div class="formula-title-row">
            <input class="name-input" id="ed-name" value="${esc(d.name)}" placeholder="配方名称">
            <input class="input" id="ed-code" value="${esc(d.code ?? '')}" placeholder="编号(如 老方-01)" style="width:150px">
            <span id="save-state" class="badge" style="background:var(--bg-soft);color:var(--ink-faint)">已保存</span>
            <div class="spacer"></div>
            <button class="btn primary" id="btn-save" title="保存配方 (Ctrl+S)">💾 保存配方</button>
          </div>
          <div class="row wrap mt-12" style="gap:8px">
            <input class="input" id="ed-family" value="${esc(d.glazeFamily ?? '')}" placeholder="釉系/用途(如 石灰青釉)" style="width:200px">
            <input class="input" id="ed-source" value="${esc(d.source ?? '')}" placeholder="来源(手抄本页码等)" style="width:220px">
          </div>
          <div class="row wrap mt-12" style="gap:14px;align-items:flex-end">
            <label class="field" style="margin:0"><span class="lbl">烧成温度 ℃</span>
              <input class="input num wide" id="ed-temp" type="number" step="5" value="${d.firingTempC}"></label>
            <div class="row" style="gap:4px" id="temp-presets">
              ${[1080, 1120, 1200, 1240, 1280, 1300].map((t) => `<button class="chip temp-chip" data-temp="${t}">${t}</button>`).join('')}
            </div>
            <label class="field" style="margin:0"><span class="lbl">锥号</span>
              <input class="input" id="ed-cone" value="${esc(d.cone ?? '')}" style="width:90px"></label>
            <label class="field" style="margin:0"><span class="lbl">釉型</span>
              <select class="input" id="ed-type" style="width:104px">
                <option value="glossy" ${d.glazeType === 'glossy' ? 'selected' : ''}>光亮釉</option>
                <option value="matte" ${d.glazeType === 'matte' ? 'selected' : ''}>无光釉</option>
              </select></label>
            <label class="field" style="margin:0"><span class="lbl">坯体 α (×10⁻⁶/℃)</span>
              <div class="row" style="gap:6px">
                <select class="input" id="ed-body-preset" style="width:170px">
                  ${BODY_CTE_PRESETS.map((p, i) => `<option value="${p.value}" ${Math.abs(p.value - d.bodyCTE) < 0.01 ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}
                  <option value="custom" ${BODY_CTE_PRESETS.every((p) => Math.abs(p.value - d.bodyCTE) >= 0.01) ? 'selected' : ''}>自定义</option>
                </select>
                <input class="input num" id="ed-bodycte" type="number" step="0.1" value="${d.bodyCTE}"></div></label>
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header">
          <h2>🧪 基础配料</h2><span class="sub">原料重量百分比,各行合计应为 100%</span>
          <div class="spacer"></div>
          <label class="small muted" style="display:flex;align-items:center;gap:6px;margin:0">本批总重
            <input class="input num" id="ed-batch" type="number" min="50" step="50" value="${batchGrams}" style="width:90px"> g</label>
          <button class="btn sm" id="btn-add-line">＋ 加原料</button>
        </div>
        <div class="card-body" style="padding-top:8px">
          <table class="recipe-table">
            <thead><tr><th style="width:46%">原料</th><th style="width:18%">配方 %</th><th style="width:24%">按本批称重</th><th style="width:36px"></th></tr></thead>
            <tbody id="base-tbody"></tbody>
          </table>
          <div class="sum-bar" id="base-sum"></div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header">
          <h2>🎨 着色剂 / 外加料</h2><span class="sub">按基础釉总重的外加百分比,不进塞格尔归一</span>
          <div class="spacer"></div>
          <button class="btn sm" id="btn-add-color">＋ 加着色剂</button>
        </div>
        <div class="card-body" style="padding-top:8px">
          <table class="recipe-table">
            <thead><tr><th style="width:46%">着色剂</th><th style="width:18%">外加 %</th><th style="width:24%">称重(按基础总重)</th><th style="width:36px"></th></tr></thead>
            <tbody id="color-tbody"></tbody>
          </table>
          <div id="color-sum" class="small muted mt-8"></div>
        </div>
      </div>

      <div class="card" style="margin-bottom:14px">
        <div class="card-header"><h2>📝 配方说明与来源</h2></div>
        <div class="card-body">
          <textarea class="input" id="ed-note" placeholder="烧成要点、调整记录、老师傅批注…">${esc(d.note ?? '')}</textarea>
        </div>
      </div>

      <div class="row wrap" style="gap:10px;margin-bottom:18px">
        <button class="btn teal" id="btn-reverse">🎯 目标化学式 → 反算配比</button>
        <button class="btn" id="btn-substitute">🔄 换原料 · 保持化学式</button>
        <button class="btn primary" id="btn-print-sheet">🖨️ 打印配料称重单</button>
        <button class="btn" id="btn-firings">🔥 试烧记录 (${d.records.length})</button>
        <div class="spacer"></div>
        <button class="btn danger" id="btn-delete">🗑 删除配方</button>
        <button class="btn" id="btn-duplicate">📋 复制配方</button>
      </div>
    </div>

    <div style="min-width:0" id="analysis-panel"></div>
  </div>`;

  wireEditor();
  renderBaseRows();
  renderColorRows();
  refreshAnalysis();
  updateSaveState();
}

function materialOptions(selectedId: string, only?: (m: Material) => boolean): string {
  if (!db) return '';
  const groups: { cat: string; label: string }[] = [
    { cat: 'feldspar', label: '长石' }, { cat: 'silica', label: '石英/硅质' },
    { cat: 'clay', label: '高岭土/黏土' }, { cat: 'flux', label: '熔剂原料' },
    { cat: 'auxiliary', label: '辅助原料' }, { cat: 'opacifier', label: '乳浊剂' },
    { cat: 'colorant', label: '着色剂' },
  ];
  return groups.map((g) => {
    const ms = db!.materials.filter((m) => m.category === g.cat && (!only || only(m)));
    if (!ms.length) return '';
    return `<optgroup label="${g.label}">${ms.map((m) => `<option value="${esc(m.id)}" ${m.id === selectedId ? 'selected' : ''}>${esc(m.name)}${m.aliases ? ` · ${esc(m.aliases.split('/')[0].trim())}` : ''}</option>`).join('')}</optgroup>`;
  }).join('');
}

function wireEditor() {
  if (!mainEl || !draft) return;
  const d = draft;
  const onField = (id: string, key: keyof Formula, isNum = false) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null;
    el?.addEventListener('input', () => {
      if (!draft) return;
      const v = isNum ? Number((el as HTMLInputElement).value) : el!.value;
      (draft[key] as unknown) = v;
      markDirty();
      if (key === 'firingTempC' || key === 'glazeType' || key === 'bodyCTE') refreshAnalysis();
    });
  };
  onField('ed-name', 'name');
  onField('ed-code', 'code');
  onField('ed-family', 'glazeFamily');
  onField('ed-source', 'source');
  onField('ed-note', 'note');
  onField('ed-cone', 'cone');
  onField('ed-temp', 'firingTempC', true);
  onField('ed-bodycte', 'bodyCTE', true);
  document.getElementById('ed-type')?.addEventListener('change', (e) => {
    draft!.glazeType = (e.target as HTMLSelectElement).value as Formula['glazeType'];
    markDirty(); refreshAnalysis();
  });
  document.getElementById('ed-body-preset')?.addEventListener('change', (e) => {
    const v = (e.target as HTMLSelectElement).value;
    if (v !== 'custom') {
      draft!.bodyCTE = Number(v);
      const cte = document.getElementById('ed-bodycte') as HTMLInputElement;
      if (cte) cte.value = String(v);
      markDirty(); refreshAnalysis();
    }
  });
  document.querySelectorAll<HTMLButtonElement>('.temp-chip').forEach((b) => {
    b.addEventListener('click', () => {
      const t = Number(b.dataset.temp);
      draft!.firingTempC = t;
      const temp = document.getElementById('ed-temp') as HTMLInputElement;
      if (temp) temp.value = String(t);
      const coneMap: Record<number, string> = { 1080: '锥06', 1120: '锥03', 1200: '锥5', 1240: '锥6', 1280: '锥10', 1300: '锥11' };
      const cone = document.getElementById('ed-cone') as HTMLInputElement;
      if (cone && !draft!.cone) cone.value = coneMap[t] ?? '';
      markDirty(); refreshAnalysis();
    });
  });
  document.getElementById('ed-batch')?.addEventListener('input', (e) => {
    batchGrams = Number((e.target as HTMLInputElement).value) || 0;
    renderBaseRows(); renderColorRows();
  });

  document.getElementById('btn-add-line')?.addEventListener('click', () => {
    if (!draft || !db) return;
    const first = db.materials.find((m) => m.category === 'feldspar') ?? db.materials[0];
    draft.lines.push({ id: uid('line'), materialId: first?.id ?? '', percent: 0 });
    markDirty(); renderBaseRows();
  });
  document.getElementById('btn-add-color')?.addEventListener('click', () => {
    if (!draft || !db) return;
    const first = db.materials.find((m) => m.category === 'colorant') ?? db.materials.find((m) => m.category === 'opacifier');
    draft.colorants.push({ id: uid('c'), materialId: first?.id ?? '', additionPercent: 1 });
    markDirty(); renderColorRows();
  });

  document.getElementById('btn-save')?.addEventListener('click', () => void saveCurrent());
  document.getElementById('btn-delete')?.addEventListener('click', () => void deleteCurrent());
  document.getElementById('btn-duplicate')?.addEventListener('click', () => void duplicateCurrent());
  document.getElementById('btn-print-sheet')?.addEventListener('click', () => openPrintModal());
  document.getElementById('btn-reverse')?.addEventListener('click', () => openReverseModal());
  document.getElementById('btn-substitute')?.addEventListener('click', () => openSubstituteModal());
  document.getElementById('btn-firings')?.addEventListener('click', () => {
    if (draft) void api.openWindow('firings', draft.id);
  });

  // 行内事件委托
  const baseTbody = document.getElementById('base-tbody');
  baseTbody?.addEventListener('change', (e) => {
    const t = e.target as HTMLElement;
    const tr = t.closest('tr.line-row') as HTMLElement | null;
    if (!tr || !draft) return;
    const id = tr.dataset.lineId!;
    const line = draft.lines.find((l) => l.id === id);
    if (!line) return;
    if (t.classList.contains('mat-select')) { line.materialId = (t as HTMLSelectElement).value; markDirty(); refreshAnalysis(); renderBaseRows(); }
  });
  baseTbody?.addEventListener('input', (e) => {
    const t = e.target as HTMLElement;
    const tr = t.closest('tr.line-row') as HTMLElement | null;
    if (!tr || !draft || !t.classList.contains('pct-input')) return;
    const line = draft.lines.find((l) => l.id === tr.dataset.lineId!);
    if (!line) return;
    line.percent = Number((t as HTMLInputElement).value) || 0;
    markDirty(); updateSumAndGrams(); refreshAnalysis();
  });
  baseTbody?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-del-line]') as HTMLElement | null;
    if (!btn || !draft) return;
    draft.lines = draft.lines.filter((l) => l.id !== btn.dataset.delLine);
    markDirty(); renderBaseRows(); refreshAnalysis();
  });

  const colorTbody = document.getElementById('color-tbody');
  colorTbody?.addEventListener('change', (e) => {
    const t = e.target as HTMLElement;
    const tr = t.closest('tr.color-row') as HTMLElement | null;
    if (!tr || !draft || !t.classList.contains('mat-select')) return;
    const c = draft.colorants.find((x) => x.id === tr.dataset.colorId!);
    if (c) { c.materialId = (t as HTMLSelectElement).value; markDirty(); renderColorRows(); refreshAnalysis(); }
  });
  colorTbody?.addEventListener('input', (e) => {
    const t = e.target as HTMLElement;
    const tr = t.closest('tr.color-row') as HTMLElement | null;
    if (!tr || !draft || !t.classList.contains('pct-input')) return;
    const c = draft.colorants.find((x) => x.id === tr.dataset.colorId!);
    if (c) { c.additionPercent = Number((t as HTMLInputElement).value) || 0; markDirty(); updateColorSum(); refreshAnalysis(); }
  });
  colorTbody?.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('[data-del-color]') as HTMLElement | null;
    if (!btn || !draft) return;
    draft.colorants = draft.colorants.filter((c) => c.id !== btn.dataset.delColor);
    markDirty(); renderColorRows();
  });
}

function markDirty() {
  dirty = true;
  updateSaveState();
  renderList();
}
function updateSaveState() {
  const el = document.getElementById('save-state');
  if (!el) return;
  if (currentId === null) { el.textContent = '新配方(未保存)'; el.style.background = 'var(--clay-soft)'; el.style.color = 'var(--clay-dark)'; }
  else if (dirty) { el.textContent = '有未保存修改'; el.style.background = 'var(--warn-bg)'; el.style.color = 'var(--warn)'; }
  else { el.textContent = '✓ 已保存到本地'; el.style.background = 'var(--ok-bg)'; el.style.color = 'var(--ok)'; }
}

/* ---------------- 配料行渲染 ---------------- */
function renderBaseRows() {
  const tbody = document.getElementById('base-tbody');
  if (!tbody || !draft || !db) return;
  if (!draft.lines.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="center muted" style="padding:18px">还没有基础原料,点右上「＋ 加原料」</td></tr>`;
  } else {
    tbody.innerHTML = draft.lines.map((l) => {
      const mat = db!.materials.find((m) => m.id === l.materialId);
      const grams = round2((batchGrams * (Number(l.percent) || 0)) / 100);
      return `
      <tr class="line-row" data-line-id="${esc(l.id)}">
        <td><select class="input mat-select">${materialOptions(l.materialId)}</select></td>
        <td><input class="input pct-input num" type="number" step="0.1" min="0" value="${l.percent}"></td>
        <td class="gram-hint">${grams} g ${mat ? `<span class="muted">· ${esc(CATEGORY_LABEL[mat.category])}</span>` : '<span style="color:var(--err)">原料缺失</span>'}</td>
        <td><div class="line-actions"><button class="icon-btn" title="删除此行" data-del-line="${esc(l.id)}">🗑</button></div></td>
      </tr>`;
    }).join('');
  }
  updateSumAndGrams();
}

function updateSumAndGrams() {
  const bar = document.getElementById('base-sum');
  if (!bar || !draft) return;
  const sum = draft.lines.reduce((s, l) => s + (Number(l.percent) || 0), 0);
  const ok = Math.abs(sum - 100) <= 0.5;
  bar.className = `sum-bar ${ok ? 'ok' : 'bad'}`;
  bar.innerHTML = `<span>${ok ? '✓' : '⚠'}</span><span>基础配方合计 <b>${round2(sum)}%</b>${ok ? '(符合 100%)' : '(应为 100%,请调整)'}</span>
    <span class="spacer"></span><span>按 ${batchGrams} g 总重,基础料共 ${round2((batchGrams * sum) / 100)} g</span>`;
  // 更新克数列(不重建 select 焦点)
  const rows = mainEl.querySelectorAll<HTMLElement>('tr.line-row');
  rows.forEach((tr) => {
    const id = tr.dataset.lineId!;
    const line = draft!.lines.find((l) => l.id === id);
    const cell = tr.children[2];
    if (line && cell) {
      const grams = round2((batchGrams * (Number(line.percent) || 0)) / 100);
      const mat = db?.materials.find((m) => m.id === line.materialId);
      cell.innerHTML = `${grams} g ${mat ? `<span class="muted">· ${esc(CATEGORY_LABEL[mat.category])}</span>` : '<span style="color:var(--err)">原料缺失</span>'}`;
    }
  });
  updateColorSum();
}

function renderColorRows() {
  const tbody = document.getElementById('color-tbody');
  if (!tbody || !draft || !db) return;
  const colorOnly = (m: Material) => m.category === 'colorant' || m.category === 'opacifier';
  if (!draft.colorants.length) {
    tbody.innerHTML = `<tr><td colspan="4" class="center muted" style="padding:18px">无外加着色剂(透明釉可留空)</td></tr>`;
  } else {
    tbody.innerHTML = draft.colorants.map((c) => {
      const grams = round2((batchGrams * (Number(c.additionPercent) || 0)) / 100);
      return `
      <tr class="color-row" data-color-id="${esc(c.id)}">
        <td><select class="input mat-select">${materialOptions(c.materialId, colorOnly)}</select></td>
        <td><input class="input pct-input num" type="number" step="0.1" min="0" value="${c.additionPercent}"></td>
        <td class="gram-hint">${grams} g <span class="badge cat-colorant" style="font-size:10px">外加</span></td>
        <td><div class="line-actions"><button class="icon-btn" title="删除" data-del-color="${esc(c.id)}">🗑</button></div></td>
      </tr>`;
    }).join('');
  }
  updateColorSum();
}

function updateColorSum() {
  const el = document.getElementById('color-sum');
  if (!el || !draft) return;
  const sum = draft.colorants.reduce((s, c) => s + (Number(c.additionPercent) || 0), 0);
  el.textContent = `着色剂外加合计 ${round2(sum)}% → 按基础总重 ${batchGrams}g 计共 ${round2((batchGrams * sum) / 100)}g(不计入基础 100%)`;
}

/* ---------------- 分析面板 ---------------- */
function refreshAnalysis() {
  const panel = document.getElementById('analysis-panel');
  if (!panel || !draft || !db) return;
  const a = analyzeFormula(draft, db.materials);
  const s = a.seger;
  const band = tempBand(draft.firingTempC);
  const range = SEGER_RANGES[draft.glazeType][band];

  const fluxHtml = FLUX_OXIDES.filter((k) => (s.flux[k] ?? 0) > 0.001)
    .map((k) => `${OXIDES[k].formula} ${(s.flux[k] ?? 0).toFixed(2)}`).join(' · ');
  const fluxChips = FLUX_OXIDES.filter((k) => (s.flux[k] ?? 0) > 0.001)
    .map((k) => `<span class="flux-chip">${OXIDES[k].formula} <b>${(s.flux[k] ?? 0).toFixed(3)}</b></span>`).join('');

  const metricCls = (key: string) => {
    const c = a.checks.find((x) => x.key === key);
    return c ? c.level : 'ok';
  };
  const metric = (key: 'al2o3' | 'sio2' | 'alSiRatio', label: string, value: string, r: [number, number], digits = 3) => {
    const c = a.checks.find((x) => x.key === key)!;
    return `<div class="metric ${c.level}">
      <div class="m-label">${label}</div>
      <div class="m-value">${value}</div>
      <div class="m-range">常见 ${r[0]}~${r[1]}${digits === 3 ? '' : ''}</div>
    </div>`;
  };

  // CTE 仪表(范围 3~12)
  const ctePct = Math.max(0, Math.min(100, ((a.cte.glazeCTE - 3) / 9) * 100));
  const contribBars = a.cte.contributions.slice(0, 6).map((c) => {
    const max = a.cte.contributions[0]?.cte ?? 1;
    return `<div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;font-size:11.5px">
      <span style="width:64px;text-align:right;color:var(--ink-soft);font-family:var(--mono)">${OXIDES[c.key].formula}</span>
      <div style="flex:1;background:var(--bg-soft);border-radius:4px;height:9px;overflow:hidden">
        <div style="height:100%;width:${Math.max(3, (c.cte / max) * 100)}%;background:var(--teal);border-radius:4px"></div></div>
      <span style="width:42px;font-family:var(--mono);color:var(--ink-faint)">${c.cte.toFixed(2)}</span></div>`;
  }).join('');

  const alertsHtml = a.warnings.length ? a.warnings.map((w) => {
    const icon = w.level === 'error' ? '⛔' : w.level === 'warn' ? '⚠️' : w.level === 'info' ? 'ℹ️' : '✅';
    return `<div class="alert ${w.level}"><span class="a-ico">${icon}</span><div>${esc(w.text)}${w.hint ? `<span class="a-hint">${esc(w.hint)}</span>` : ''}</div></div>`;
  }).join('') : `<div class="alert ok"><span class="a-ico">✅</span><div>各项指标均在所选釉型与温度的常见范围内,膨胀匹配良好。</div></div>`;

  panel.innerHTML = `
    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>🔬 塞格尔式(釉式)</h2><span class="sub">助熔剂摩尔和归一为 1</span></div>
      <div class="card-body">
        <div class="seger-box">
          <div class="seger-formula">
            <span class="flux-part">${fluxHtml || '— 无助熔剂 —'}</span><span class="bar">|</span>
            <span class="acid-part">Al₂O₃ ${s.al2o3.toFixed(3)} · SiO₂ ${s.sio2.toFixed(3)}${s.b2o3 > 0.005 ? ` · B₂O₃ ${s.b2o3.toFixed(3)}` : ''}</span>
          </div>
          <div class="seger-flux-grid">${fluxChips}</div>
        </div>
        <div class="metric-grid">
          ${metric('al2o3', 'Al₂O₃(相对摩尔)', s.al2o3.toFixed(3), range.al2o3)}
          ${metric('sio2', 'SiO₂(相对摩尔)', s.sio2.toFixed(3), range.sio2)}
          ${metric('alSiRatio', '铝硅比 Al/Si', s.alSiRatio.toFixed(3), range.alSiRatio)}
        </div>
        <p class="small muted mt-8" style="line-height:1.6;margin-bottom:0">
          判定区间:<b>${TEMP_BAND_LABEL[band]}</b> · ${draft.glazeType === 'glossy' ? '光亮釉' : '无光釉'}。${esc(range.note)}
        </p>
      </div>
    </div>

    <div class="card" style="margin-bottom:14px">
      <div class="card-header"><h2>🌡️ 热膨胀估算</h2><span class="sub">Appen 加和法 · 工程近似</span></div>
      <div class="card-body">
        <div class="row items-center" style="gap:14px">
          <div style="text-align:center;flex:none">
            <div style="font-size:30px;font-weight:800;color:${a.cte.level === 'error' ? 'var(--err)' : a.cte.level === 'warn' ? 'var(--warn)' : 'var(--teal-dark)'};font-variant-numeric:tabular-nums">${a.cte.glazeCTE.toFixed(2)}</div>
            <div class="small muted">釉 α ×10⁻⁶/℃</div>
          </div>
          <div style="flex:1;min-width:0">
            <div class="cte-track">
              <div class="cte-marker" style="left:calc(${ctePct}% - 2px)" title="釉膨胀系数"></div>
            </div>
            <div class="cte-axis"><span>3</span><span>6</span><span>9</span><span>12</span></div>
            <div class="small mt-8" style="line-height:1.6">坯体 α=<b>${a.cte.bodyCTE.toFixed(1)}</b>,差值
              <b style="color:${a.cte.delta >= 1.1 ? 'var(--err)' : 'var(--ok)'}">${a.cte.delta >= 0 ? '+' : ''}${a.cte.delta.toFixed(2)}</b>
              ${a.cte.level === 'ok' ? '· 匹配良好' : a.cte.level === 'info' ? '· 釉偏低(注意剥釉)' : '· 釉偏高(开裂风险)'}
            </div>
          </div>
        </div>
        <details class="mt-12"><summary class="small muted" style="cursor:pointer">各氧化物膨胀贡献(前 6 项)</summary><div class="mt-8">${contribBars}</div></details>
      </div>
    </div>

    <div class="card">
      <div class="card-header"><h2>🩺 配方诊断</h2><span class="sub">范围越界 / 膨胀匹配 / 录入问题</span></div>
      <div class="card-body">${alertsHtml}</div>
    </div>`;
}

/* ---------------- 保存 / 删除 / 复制 ---------------- */
async function saveCurrent() {
  if (!draft || !db) return;
  if (!draft.name.trim()) { toast('请先填写配方名称', 'err'); return; }
  try {
    const saved = await api.saveFormula(draft);
    const idx = db.formulas.findIndex((f) => f.id === saved.id);
    if (idx >= 0) db.formulas[idx] = saved; else db.formulas.push(saved);
    draft = clone(saved);
    currentId = saved.id;
    dirty = false;
    renderList(); mountEditor();
    toast(`配方「${saved.name}」已保存到本地文件`, 'ok');
  } catch (e) {
    toast(`保存失败:${(e as Error).message}`, 'err', 5000);
  }
}

async function deleteCurrent() {
  if (!draft) return;
  const ok = await confirmDialog(`确定删除配方「${draft.name}」及其 ${draft.records.length} 条试烧记录吗?此操作不可撤销(可先导出备份)。`, '删除配方');
  if (!ok || !db) return;
  await api.deleteFormula(draft.id);
  db.formulas = db.formulas.filter((f) => f.id !== draft!.id);
  currentId = null; draft = null; dirty = false;
  renderList(); showEmpty();
  toast('配方已删除', 'ok');
}

async function duplicateCurrent() {
  if (!draft) return;
  // 若有未保存修改,先保存再复制
  if (dirty) { await saveCurrent(); if (!draft) return; }
  const copy = await api.duplicateFormula(draft.id);
  if (copy && db) {
    db.formulas.push(copy);
    await selectFormula(copy.id, true);
    toast('已复制为新配方(不含试烧记录)', 'ok');
  }
}

/* ---------------- 打印称重单弹窗 ---------------- */
function openPrintModal() {
  if (!draft || !db) return;
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="grid-2">
      <label class="field"><span class="lbl">本批基础釉总克数(g)</span>
        <input class="input" id="pm-grams" type="number" min="50" step="50" value="${batchGrams}"></label>
      <label class="field"><span class="lbl">配料人(签字)</span>
        <input class="input" id="pm-by" value="${esc(preparedBy)}" placeholder="学员/配料师傅姓名"></label>
      <label class="field"><span class="lbl">单据日期</span>
        <input class="input" id="pm-date" type="date" value="${today()}"></label>
      <label class="field"><span class="lbl">工作室名称</span>
        <input class="input" id="pm-studio" value="${esc(db.settings.studioName)}"></label>
    </div>
    <div class="alert info"><span class="a-ico">ℹ️</span><div>基础原料按各自配方百分比 × 总克数称重;着色剂按<b>基础釉总重的外加百分比</b>另算克数(如 CoO 0.9% × 1000g = 9g)。</div></div>
    <div class="small muted">生成后会打开打印预览窗口,可直接打印或导出 A4 PDF。</div>`;
  const footer = document.createElement('div');
  footer.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;width:100%';
  const cancel = document.createElement('button'); cancel.className = 'btn'; cancel.textContent = '取消';
  const go = document.createElement('button'); go.className = 'btn primary'; go.innerHTML = '🖨️ 生成称重单';
  footer.append(cancel, go);
  const handle = openModal({ title: `打印配料称重单 · ${draft.name}`, body, footer, width: 'narrow' });
  cancel.addEventListener('click', () => handle.close());
  go.addEventListener('click', () => {
    const g = Number((document.getElementById('pm-grams') as HTMLInputElement).value) || 1000;
    batchGrams = g;
    preparedBy = (document.getElementById('pm-by') as HTMLInputElement).value.trim();
    const date = (document.getElementById('pm-date') as HTMLInputElement).value || today();
    const studio = (document.getElementById('pm-studio') as HTMLInputElement).value.trim() || db!.settings.studioName;
    try { localStorage.setItem('glaze.preparedBy', preparedBy); } catch { /* ignore */ }
    const sheet = buildWeighSheet(draft!, db!.materials, g, date, studio, preparedBy);
    void api.openPrintSheet(sheet);
    handle.close();
    toast('称重单已在新窗口打开', 'ok');
  });
}

/* ---------------- 反算目标配方弹窗 ---------------- */
function openReverseModal() {
  if (!draft || !db) return;
  const a = analyzeFormula(draft, db.materials);
  const initial: TargetSeger = {
    flux: { ...a.seger.flux },
    al2o3: a.seger.al2o3,
    sio2: a.seger.sio2,
    b2o3: a.seger.b2o3 > 0.01 ? a.seger.b2o3 : 0,
  };
  const state: TargetSeger = clone(initial);
  const checked = new Set<string>(DEFAULT_REVERSE_MATERIAL_IDS.filter((id) => db!.materials.some((m) => m.id === id)));
  // 默认把当前配方里的原料也勾选
  draft.lines.forEach((l) => checked.add(l.materialId));

  const body = document.createElement('div');
  body.innerHTML = `
    <p class="small muted" style="margin-top:0">输入目标塞格尔式(助熔剂各项可填任意相对摩尔数,计算时自动归一为 1;Al₂O₃、SiO₂ 为归一后的相对摩尔数)。可直接以当前配方化学式为起点调整。</p>
    <div id="rev-target-grid" class="oxide-edit-grid" style="max-height:30vh"></div>
    <div class="row mt-12 items-center" style="gap:10px">
      <span class="small muted">助熔剂合计:</span><b id="rev-flux-sum" class="mono"></b>
      <span class="spacer"></span>
      <button class="btn sm" id="rev-reset">↺ 恢复当前配方化学式</button>
    </div>
    <h4 style="margin:16px 0 8px">允许参与配平的原料(勾选)</h4>
    <div id="rev-candidates" style="display:flex;flex-wrap:wrap;gap:6px;max-height:150px;overflow:auto;padding:6px;border:1px solid var(--line);border-radius:8px;background:#fff"></div>
    <div id="rev-result" class="mt-12"></div>`;

  const footer = document.createElement('div');
  footer.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;width:100%';
  const cancel = document.createElement('button'); cancel.className = 'btn'; cancel.textContent = '关闭';
  const calc = document.createElement('button'); calc.className = 'btn teal'; calc.textContent = '🎯 计算原料配比';
  footer.append(cancel, calc);
  const handle = openModal({ title: '目标化学式 → 反算原料配比', body, footer, width: 'wide' });
  cancel.addEventListener('click', () => handle.close());

  const grid = body.querySelector('#rev-target-grid') as HTMLElement;
  const sumEl = body.querySelector('#rev-flux-sum') as HTMLElement;
  const candEl = body.querySelector('#rev-candidates') as HTMLElement;
  const resultEl = body.querySelector('#rev-result') as HTMLElement;

  const targetFields: { key: OxideKey | 'al2o3' | 'sio2' | 'b2o3'; label: string; flux: boolean }[] = [
    ...FLUX_OXIDES.map((k) => ({ key: k as OxideKey | 'al2o3', label: OXIDES[k].formula, flux: true })),
    { key: 'al2o3', label: 'Al₂O₃', flux: false },
    { key: 'sio2', label: 'SiO₂', flux: false },
    { key: 'b2o3', label: 'B₂O₃(可选)', flux: false },
  ];

  function renderTargetInputs() {
    grid.innerHTML = targetFields.map((f) => {
      const val = f.flux ? (state.flux[f.key as OxideKey] ?? 0) : (state[f.key as 'al2o3'] ?? 0);
      return `<div class="oxide-edit-item">
        <label title="${esc(OXIDES[(f.key as OxideKey)]?.nameCn ?? f.label)}">${f.label}</label>
        <input class="input num" data-tkey="${f.key}" type="number" step="0.01" min="0" value="${Number(val).toFixed(3)}"></div>`;
    }).join('');
    const sum = FLUX_OXIDES.reduce((s, k) => s + (state.flux[k] ?? 0), 0);
    sumEl.textContent = sum.toFixed(3) + (Math.abs(sum - 1) < 0.01 ? ' ✓(已归一)' : ' → 计算时归一');
    sumEl.style.color = Math.abs(sum - 1) < 0.01 ? 'var(--ok)' : 'var(--warn)';
    grid.querySelectorAll<HTMLInputElement>('input[data-tkey]').forEach((inp) => {
      inp.addEventListener('input', () => {
        const k = inp.dataset.tkey as string;
        const v = Number(inp.value) || 0;
        if (FLUX_OXIDES.includes(k as OxideKey)) state.flux[k as OxideKey] = v;
        else (state as unknown as Record<string, number>)[k] = v;
        const s2 = FLUX_OXIDES.reduce((s, kk) => s + (state.flux[kk] ?? 0), 0);
        sumEl.textContent = s2.toFixed(3) + (Math.abs(s2 - 1) < 0.01 ? ' ✓(已归一)' : ' → 计算时归一');
        sumEl.style.color = Math.abs(s2 - 1) < 0.01 ? 'var(--ok)' : 'var(--warn)';
      });
    });
  }

  function renderCandidates() {
    candEl.innerHTML = db!.materials
      .filter((m) => m.category !== 'colorant')
      .map((m) => `<label class="chip" style="cursor:pointer;display:inline-flex;gap:5px;align-items:center">
        <input type="checkbox" value="${esc(m.id)}" ${checked.has(m.id) ? 'checked' : ''} style="margin:0"> ${esc(m.name)}</label>`).join('');
    candEl.querySelectorAll('input[type=checkbox]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const id = (cb as HTMLInputElement).value;
        if ((cb as HTMLInputElement).checked) checked.add(id); else checked.delete(id);
      });
    });
  }

  body.querySelector('#rev-reset')?.addEventListener('click', () => {
    Object.assign(state, clone(initial));
    state.flux = { ...initial.flux };
    renderTargetInputs();
    resultEl.innerHTML = '';
  });

  calc.addEventListener('click', () => {
    if (checked.size < 2) { toast('请至少勾选 2 种原料', 'err'); return; }
    const r: ReverseResult = reverseSolve(state, db!.materials, [...checked]);
    renderReverseResult(r, resultEl, handle, () => {
      draft!.lines = r.lines.map((l) => ({ ...l, id: uid('line') }));
      dirty = true;
      handle.close();
      mountEditor();
      toast(`已把反算配比填入编辑器(匹配度 ${r.matchScore})`, 'ok', 4000);
    }, async () => {
      const nd = clone(draft!);
      nd.id = uid('f');
      nd.name = `${draft!.name}·反算${r.matchScore}`;
      nd.code = '';
      nd.lines = r.lines.map((l) => ({ ...l, id: uid('line') }));
      nd.records = [];
      const saved = await api.saveFormula(nd);
      db!.formulas.push(saved);
      handle.close();
      await selectFormula(saved.id, true);
      toast('反算配方已另存为新配方', 'ok');
    });
  });

  renderTargetInputs();
  renderCandidates();
}

function renderReverseResult(r: ReverseResult, host: HTMLElement, handle: ModalHandleLike, onApply: () => void, onSaveNew: () => void) {
  const scoreColor = r.matchScore >= 90 ? 'var(--ok)' : r.matchScore >= 70 ? 'var(--warn)' : 'var(--err)';
  const recipeRows = r.lines.map((l) => {
    const m = db?.materials.find((x) => x.id === l.materialId);
    return `<tr><td>${esc(m?.name ?? l.materialId)}</td><td class="right mono">${l.percent}%</td></tr>`;
  }).join('');
  const devRows = r.deviations.filter((d) => d.target > 0.001 || d.achieved > 0.001).map((d) => {
    const bad = d.relError > 0.2;
    return `<tr><td>${OXIDES[d.key].formula}</td><td class="right mono">${d.target.toFixed(3)}</td>
      <td class="right mono">${d.achieved.toFixed(3)}</td>
      <td class="right mono" style="color:${bad ? 'var(--err)' : 'var(--ink-soft)'}">${(d.relError * 100).toFixed(0)}%</td></tr>`;
  }).join('');
  host.innerHTML = `
    <div class="card" style="box-shadow:none;background:var(--bg-soft)">
      <div class="card-body">
        <div class="row items-center" style="gap:16px">
          <div class="score-ring" style="background:${scoreColor};color:#fff">${r.matchScore}</div>
          <div style="flex:1">
            <b>反算匹配度 ${r.matchScore}/100</b>
            <div class="small muted">按所选原料做非负最小二乘配平;目标与所得塞格尔式的相对偏差如下。</div>
            ${r.warnings.map((w) => `<div class="alert ${r.matchScore >= 75 ? 'info' : 'warn'}" style="margin-top:6px;margin-bottom:0"><span class="a-ico">•</span><div>${esc(w)}</div></div>`).join('')}
          </div>
        </div>
        <div class="grid-2 mt-12" style="gap:12px">
          <div>
            <h4 style="margin:0 0 6px;font-size:13px">算出的原料配比</h4>
            <table class="compare-table"><thead><tr><th>原料</th><th>百分比</th></tr></thead><tbody>${recipeRows}</tbody></table>
          </div>
          <div>
            <h4 style="margin:0 0 6px;font-size:13px">目标 vs 实得化学式</h4>
            <table class="compare-table"><thead><tr><th>氧化物</th><th>目标</th><th>实得</th><th>偏差</th></tr></thead><tbody>${devRows}</tbody></table>
          </div>
        </div>
        <div class="row mt-12" style="gap:10px;justify-content:flex-end">
          <button class="btn" id="rev-save-new">📋 另存为新配方</button>
          <button class="btn primary" id="rev-apply">✅ 填入当前配方编辑器</button>
        </div>
      </div>
    </div>`;
  host.querySelector('#rev-apply')?.addEventListener('click', onApply);
  host.querySelector('#rev-save-new')?.addEventListener('click', onSaveNew);
  void handle;
}

interface ModalHandleLike { close: () => void }

/* ---------------- 换原料配平弹窗 ---------------- */
function openSubstituteModal() {
  if (!draft || !db) return;
  const baseMats = draft.lines.map((l) => db!.materials.find((m) => m.id === l.materialId)).filter((m): m is Material => !!m);
  if (!baseMats.length) { toast('当前配方还没有基础原料行,无法换料', 'err'); return; }
  const oldIds = [...new Set(draft.lines.map((l) => l.materialId))];

  const body = document.createElement('div');
  body.innerHTML = `
    <div class="grid-2">
      <label class="field"><span class="lbl">被替换的原料(当前配方中)</span>
        <select class="input" id="sub-old">${oldIds.map((id) => { const m = db!.materials.find((x) => x.id === id)!; return `<option value="${esc(id)}">${esc(m.name)}</option>`; }).join('')}</select></label>
      <label class="field"><span class="lbl">换成原料库中的</span>
        <select class="input" id="sub-new">${materialOptions('')}</select></label>
    </div>
    <label class="field"><span class="lbl">配平方式</span>
      <select class="input" id="sub-mode">
        <option value="rebalance">自动重算全部配比(NNLS,尽量保持塞格尔式不变,推荐)</option>
        <option value="direct">等质量直接替换(只换料、不改比例,看化学式漂移)</option>
      </select></label>
    <div class="alert info"><span class="a-ico">ℹ️</span><div>换料后成分差异由程序用其余原料 + 石英/高岭土/石灰石调节料重新配平;结果会给出换前/换后塞格尔式对比与匹配度。配平结果仍建议先小试。</div></div>
    <div id="sub-result"></div>`;

  const footer = document.createElement('div');
  footer.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;width:100%';
  const cancel = document.createElement('button'); cancel.className = 'btn'; cancel.textContent = '关闭';
  const go = document.createElement('button'); go.className = 'btn teal'; go.textContent = '🔄 计算换料结果';
  footer.append(cancel, go);
  const handle = openModal({ title: '换原料 · 保持化学式', body, footer, width: 'wide' });
  cancel.addEventListener('click', () => handle.close());

  const resultEl = body.querySelector('#sub-result') as HTMLElement;
  go.addEventListener('click', () => {
    const oldId = (body.querySelector('#sub-old') as HTMLSelectElement).value;
    const newId = (body.querySelector('#sub-new') as HTMLSelectElement).value;
    const mode = (body.querySelector('#sub-mode') as HTMLSelectElement).value;
    if (oldId === newId) { toast('新旧原料相同', 'warn'); return; }
    const before = analyzeFormula(draft!, db!.materials).seger;

    let newLines: RecipeLine[];
    let achievedSeger = before;
    let score: number | null = null;
    let warnings: string[] = [];
    let resultLines: RecipeLine[] = [];

    if (mode === 'direct') {
      newLines = directSwapLines(draft!, oldId, newId);
      const preview: Formula = { ...clone(draft!), lines: newLines };
      achievedSeger = analyzeFormula(preview, db!.materials).seger;
      resultLines = newLines;
      warnings = ['等质量直接替换:未做成分补偿,化学式漂移即两种原料的成分差异。'];
    } else {
      const r: ReverseResult = substituteMaterial(draft!, db!.materials, oldId, newId);
      resultLines = r.lines;
      achievedSeger = r.achieved;
      score = r.matchScore;
      warnings = r.warnings;
      newLines = r.lines;
    }

    const driftRows = (['Al2O3', 'SiO2'] as OxideKey[]).concat(FLUX_OXIDES.filter((k) => (before.flux[k] ?? 0) > 0.001 || (achievedSeger.flux[k] ?? 0) > 0.001))
      .filter((k, i, arr) => arr.indexOf(k) === i)
      .map((k) => {
        const b = k === 'Al2O3' ? before.al2o3 : k === 'SiO2' ? before.sio2 : (before.flux[k] ?? 0);
        const a = k === 'Al2O3' ? achievedSeger.al2o3 : k === 'SiO2' ? achievedSeger.sio2 : (achievedSeger.flux[k] ?? 0);
        const drift = a - b;
        return `<tr><td>${OXIDES[k].formula}</td><td class="right mono">${b.toFixed(3)}</td><td class="right mono">${a.toFixed(3)}</td>
          <td class="right mono" style="color:${Math.abs(drift) > 0.15 ? 'var(--err)' : 'var(--ink-soft)'}">${drift >= 0 ? '+' : ''}${drift.toFixed(3)}</td></tr>`;
      }).join('');

    const recipeRows = resultLines.map((l) => {
      const m = db!.materials.find((x) => x.id === l.materialId);
      return `<tr><td>${esc(m?.name ?? l.materialId)}</td><td class="right mono">${l.percent}%</td></tr>`;
    }).join('');

    resultEl.innerHTML = `
      <div class="card" style="box-shadow:none;background:var(--bg-soft)">
        <div class="card-body">
          <div class="row items-center" style="gap:12px;flex-wrap:wrap">
            ${score !== null ? `<span class="score-ring" style="width:52px;height:52px;font-size:15px;background:${score >= 90 ? 'var(--ok)' : score >= 70 ? 'var(--warn)' : 'var(--err)'};color:#fff">${score}</span>` : '<span class="badge" style="background:var(--info-bg);color:var(--info)">直接替换</span>'}
            <div class="small" style="flex:1;min-width:200px">
              <b>换前 → 换后塞格尔式漂移</b>
              ${warnings.map((w) => `<div class="alert info" style="margin:6px 0 0;padding:6px 10px"><span>${esc(w)}</span></div>`).join('')}
            </div>
          </div>
          <div class="grid-2 mt-12" style="gap:12px">
            <table class="compare-table"><thead><tr><th>氧化物</th><th>换前</th><th>换后</th><th>漂移</th></tr></thead><tbody>${driftRows}</tbody></table>
            <div><h4 style="margin:0 0 6px;font-size:13px">新配方配比</h4>
              <table class="compare-table"><thead><tr><th>原料</th><th>百分比</th></tr></thead><tbody>${recipeRows}</tbody></table></div>
          </div>
          <div class="row mt-12" style="gap:10px;justify-content:flex-end">
            <button class="btn primary" id="sub-apply">✅ 应用到当前编辑器(不保存)</button>
          </div>
        </div>
      </div>`;
    resultEl.querySelector('#sub-apply')?.addEventListener('click', () => {
      draft!.lines = newLines.map((l) => ({ ...l, id: uid('line') }));
      dirty = true;
      handle.close();
      mountEditor();
      toast('换料结果已填入,检查诊断后记得保存', 'ok', 4000);
    });
  });
}

/* ---------------- 设置 / 备份 ---------------- */
function openSettings() {
  if (!db) return;
  const body = document.createElement('div');
  body.innerHTML = `
    <label class="field"><span class="lbl">工作室名称(打印称重单抬头)</span>
      <input class="input" id="set-studio" value="${esc(db.settings.studioName)}"></label>
    <label class="field"><span class="lbl">新配方默认坯体膨胀系数 α(×10⁻⁶/℃)</span>
      <select class="input" id="set-body">${BODY_CTE_PRESETS.map((p) => `<option value="${p.value}" ${Math.abs(p.value - db!.settings.bodyCTEDefault) < 0.01 ? 'selected' : ''}>${esc(p.label)} (${p.value})</option>`).join('')}</select></label>
    <div class="alert info"><span class="a-ico">📁</span><div>数据文件目录:<br><code class="mono">${esc(apiDataDirHint())}</code><br>原料库、配方与试烧记录都以 JSON 保存在此目录。</div></div>`;
  const footer = document.createElement('div');
  footer.style.cssText = 'display:flex;gap:10px;justify-content:space-between;width:100%';
  const folder = document.createElement('button'); folder.className = 'btn'; folder.textContent = '📂 打开数据文件夹';
  const right = document.createElement('div'); right.style.display = 'flex'; right.style.gap = '10px';
  const cancel = document.createElement('button'); cancel.className = 'btn'; cancel.textContent = '取消';
  const save = document.createElement('button'); save.className = 'btn primary'; save.textContent = '保存设置';
  right.append(cancel, save); footer.append(folder, right);
  const handle = openModal({ title: '工作室设置', body, footer, width: 'narrow' });
  folder.addEventListener('click', () => void api.openDataFolder());
  cancel.addEventListener('click', () => handle.close());
  save.addEventListener('click', async () => {
    const studioName = (document.getElementById('set-studio') as HTMLInputElement).value.trim() || '陶艺工作室';
    const bodyCTEDefault = Number((document.getElementById('set-body') as HTMLSelectElement).value) || 6.6;
    db.settings = await api.saveSettings({ studioName, bodyCTEDefault });
    handle.close();
    toast('设置已保存', 'ok');
  });
}

function apiDataDirHint(): string {
  // 主进程 userData 路径在各平台固定;此处仅作提示,实际以"打开数据文件夹"为准
  return '(应用数据目录)/data —— 可点上方按钮直接打开';
}

function openBackup() {
  const body = document.createElement('div');
  body.innerHTML = `
    <p style="margin-top:0;line-height:1.7">原料库与全部配方(含试烧记录)都保存在本机 JSON 文件中。建议定期导出备份,换电脑时用"导入备份"恢复。</p>
    <div class="row wrap" style="gap:10px">
      <button class="btn primary" id="bk-export">⬇ 导出全部数据为 JSON</button>
      <button class="btn teal" id="bk-import">⬆ 从 JSON 备份导入(覆盖当前)</button>
      <button class="btn danger" id="bk-seed">↺ 恢复内置 26 原料 + 15 老配方</button>
    </div>
    <div class="alert warn mt-12"><span class="a-ico">⚠️</span><div>导入与恢复种子会<b>覆盖</b>当前本地数据;操作前建议先导出一份备份。</div></div>`;
  const footer = document.createElement('div');
  footer.style.cssText = 'display:flex;justify-content:flex-end;width:100%';
  const close = document.createElement('button'); close.className = 'btn'; close.textContent = '关闭';
  footer.appendChild(close);
  const handle = openModal({ title: '数据备份与恢复', body, footer, width: 'normal' });
  close.addEventListener('click', () => handle.close());
  body.querySelector('#bk-export')?.addEventListener('click', async () => {
    const r = await api.exportBackup();
    if (!r.canceled) toast(`备份已导出:${r.path}`, 'ok', 5000);
  });
  body.querySelector('#bk-import')?.addEventListener('click', async () => {
    const ok = await confirmDialog('导入将覆盖当前所有原料与配方,确定继续吗?建议先导出备份。', '导入备份');
    if (!ok) return;
    try {
      const r = await api.importBackup();
      if (!r.canceled && r.db) {
        db = r.db; currentId = null; draft = null; dirty = false;
        renderList(); showEmpty(); handle.close();
        toast('备份已导入', 'ok');
      }
    } catch (e) { toast(`导入失败:${(e as Error).message}`, 'err', 5000); }
  });
  body.querySelector('#bk-seed')?.addEventListener('click', async () => {
    const ok = await confirmDialog('恢复内置种子数据将覆盖当前全部原料与配方(包括你新增的内容),确定吗?', '恢复种子');
    if (!ok) return;
    db = await api.restoreSeed();
    currentId = null; draft = null; dirty = false;
    renderList(); showEmpty(); handle.close();
    toast('已恢复内置原料库与老配方', 'ok');
  });
}

void boot();
