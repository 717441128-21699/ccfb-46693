import { Material, Recipe, StoreData } from '../shared/types';
import { ALL_OXIDES, OXIDE_LABEL, FLUX_OXIDES, fmtOxide } from '../shared/oxides';
import {
  recipeMoles, toUnity, siAlRatio, expansionAlpha, glazeWarnings,
  fluxSumOf, UnityFormula, CONE_RANGES,
} from '../shared/glaze';
import { solveForFormula, SolveResult } from '../shared/solver';
import { DEFAULT_STORE } from '../shared/defaultData';

declare global {
  interface Window {
    glazeStore: {
      load(): Promise<StoreData>;
      save(d: StoreData): Promise<boolean>;
      dataPath(): Promise<string>;
    };
  }
}

// ---------- 小工具 ----------
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;

function esc(s: unknown): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function num(v: string, fallback = 0): number {
  const n = parseFloat(v);
  return isFinite(n) ? n : fallback;
}

function matName(id: string): string {
  return state.materials.find((m) => m.id === id)?.name ?? '（已删除的原料）';
}

// ---------- 状态 ----------
let state: StoreData;
let dataPath = '';
const ui = {
  tab: 'recipes',
  materialId: '',
  recipeId: '',
  firingRecipeId: '',
  slipRecipeId: '',
  slipTotal: 1000,
  showReverse: false,
  swapLine: -1,
};
let reverseResult: SolveResult | null = null;

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave(): void {
  const el = $('#save-status');
  if (el) el.textContent = '保存中…';
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await window.glazeStore.save(state);
      const el2 = $('#save-status');
      if (el2) el2.textContent = '已自动保存 ' + new Date().toLocaleTimeString();
    } catch (e) {
      const el2 = $('#save-status');
      if (el2) el2.textContent = '保存失败：' + e;
    }
  }, 400);
}

// ---------- 页签 ----------
function bindTabs(): void {
  document.querySelectorAll('#tabs button').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.tab = (btn as HTMLElement).dataset.tab!;
      document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b === btn));
      document.querySelectorAll('main .tab').forEach((s) => s.classList.add('hidden'));
      $('#tab-' + ui.tab).classList.remove('hidden');
      render();
    });
  });
}

function render(): void {
  if (ui.tab === 'materials') renderMaterials();
  else if (ui.tab === 'recipes') renderRecipes();
  else if (ui.tab === 'firings') renderFirings();
  else if (ui.tab === 'slip') renderSlip();
}

// ---------- 原料库 ----------
const CATEGORIES = ['长石类', '硅质原料', '粘土类', '钙质原料', '镁质原料', '熔剂类', '乳浊剂', '着色剂', '其他'];

function renderMaterials(): void {
  const el = $('#tab-materials');
  const rows = state.materials.map((m) => {
    const top = Object.entries(m.oxides)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([k, v]) => `${fmtOxide(k)} ${v}%`)
      .join('，');
    return `<tr data-id="${m.id}" class="${m.id === ui.materialId ? 'selected' : ''}" style="cursor:pointer">
      <td>${esc(m.name)}</td><td>${esc(m.category)}</td>
      <td class="small">${esc(top)}</td>
      <td class="num">${m.loi || 0}</td>
      <td><button data-delmat="${m.id}" class="danger">删除</button></td>
    </tr>`;
  }).join('');

  el.innerHTML = `
    <div class="panel-head"><h2>原料库</h2><button id="mat-add" class="primary">＋ 新增原料</button></div>
    <p class="hint">成分为重量百分比（%），烧失量 LOI 单列；点击某一行在下方编辑成分。数据保存在本地文件：${esc(dataPath)}</p>
    <table class="grid"><thead><tr><th>名称</th><th>类别</th><th>主要成分</th><th class="num">烧失量%</th><th></th></tr></thead>
    <tbody>${rows}</tbody></table>
    <div id="mat-editor"></div>`;

  el.querySelectorAll('tr[data-id]').forEach((tr) => {
    tr.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).tagName === 'BUTTON') return;
      ui.materialId = (tr as HTMLElement).dataset.id!;
      renderMaterials();
    });
  });
  el.querySelectorAll('[data-delmat]').forEach((b) => {
    b.addEventListener('click', () => {
      const id = (b as HTMLElement).dataset.delmat!;
      const used = state.recipes.filter((r) =>
        r.base.some((l) => l.materialId === id) || r.colorants.some((l) => l.materialId === id));
      const msg = used.length
        ? `原料「${matName(id)}」正被 ${used.length} 个配方使用（${used.map((r) => r.name).join('、')}），删除后这些配方会缺料。确定删除？`
        : `确定删除原料「${matName(id)}」？`;
      if (!confirm(msg)) return;
      state.materials = state.materials.filter((m) => m.id !== id);
      if (ui.materialId === id) ui.materialId = '';
      scheduleSave();
      renderMaterials();
    });
  });
  $('#mat-add').addEventListener('click', () => {
    const m: Material = { id: uid(), name: '新原料', category: '其他', oxides: {}, loi: 0, note: '' };
    state.materials.push(m);
    ui.materialId = m.id;
    scheduleSave();
    renderMaterials();
  });

  if (ui.materialId) renderMatEditor();
}

function renderMatEditor(): void {
  const box = $('#mat-editor');
  const m = state.materials.find((x) => x.id === ui.materialId);
  if (!m) { box.innerHTML = ''; return; }
  const oxideInputs = ALL_OXIDES.map((ox) => `
    <label>${fmtOxide(ox)} ${OXIDE_LABEL[ox] || ''}
      <input type="number" step="0.1" min="0" data-ox="${ox}" value="${m.oxides[ox] ?? ''}" placeholder="0">
    </label>`).join('');
  box.innerHTML = `
    <div class="card">
      <h3>编辑原料</h3>
      <div class="form-row">
        <label>名称 <input id="me-name" value="${esc(m.name)}"></label>
        <label>类别 <select id="me-cat">${CATEGORIES.map((c) => `<option ${c === m.category ? 'selected' : ''}>${c}</option>`).join('')}</select></label>
        <label>烧失量% <input id="me-loi" type="number" step="0.1" min="0" value="${m.loi || 0}"></label>
        <label>备注 <input id="me-note" value="${esc(m.note)}" style="width:220px"></label>
      </div>
      <h3>化学成分（重量 %）</h3>
      <div class="oxide-grid">${oxideInputs}</div>
      <p class="hint" id="me-sum"></p>
    </div>`;

  const updateSum = () => {
    const sum = Object.values(m.oxides).reduce((a, b) => a + (b || 0), 0);
    const total = sum + (m.loi || 0);
    const el2 = $('#me-sum');
    el2.textContent = `氧化物合计 ${sum.toFixed(1)}% ＋ 烧失量 ${(m.loi || 0).toFixed(1)}% ＝ ${total.toFixed(1)}%`;
    el2.style.color = Math.abs(total - 100) > 2 ? '#b3541e' : '#4a7a3a';
  };
  updateSum();

  $('#me-name').addEventListener('input', (e) => { m.name = (e.target as HTMLInputElement).value; scheduleSave(); });
  $('#me-cat').addEventListener('change', (e) => { m.category = (e.target as HTMLSelectElement).value; scheduleSave(); });
  $('#me-loi').addEventListener('input', (e) => { m.loi = num((e.target as HTMLInputElement).value); scheduleSave(); updateSum(); });
  $('#me-note').addEventListener('input', (e) => { m.note = (e.target as HTMLInputElement).value; scheduleSave(); });
  box.querySelectorAll('[data-ox]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const el3 = inp as HTMLInputElement;
      const ox = el3.dataset.ox!;
      if (el3.value === '' || num(el3.value) === 0) delete m.oxides[ox];
      else m.oxides[ox] = num(el3.value);
      scheduleSave();
      updateSum();
    });
  });
}

// ---------- 配方计算 ----------
function currentRecipe(): Recipe | undefined {
  return state.recipes.find((r) => r.id === ui.recipeId);
}

function renderRecipes(): void {
  const el = $('#tab-recipes');
  const list = state.recipes.map((r) =>
    `<li data-id="${r.id}" class="${r.id === ui.recipeId ? 'selected' : ''}">${esc(r.name)}</li>`).join('');
  el.innerHTML = `
    <div class="recipes-layout">
      <aside>
        <div class="panel-head"><h2>配方</h2></div>
        <ul class="list" id="recipe-list">${list}</ul>
        <div class="btn-row">
          <button id="rc-new">新建</button>
          <button id="rc-dup">复制</button>
          <button id="rc-del" class="danger">删除</button>
        </div>
      </aside>
      <div class="grow" id="recipe-editor"></div>
    </div>`;

  el.querySelectorAll('#recipe-list li').forEach((li) => {
    li.addEventListener('click', () => {
      ui.recipeId = (li as HTMLElement).dataset.id!;
      ui.swapLine = -1;
      ui.showReverse = false;
      renderRecipes();
    });
  });
  $('#rc-new').addEventListener('click', () => {
    const r: Recipe = {
      id: uid(), name: '新配方', cone: 'cone10', glazeType: 'glossy',
      base: [], colorants: [], firings: [], note: '',
    };
    state.recipes.push(r);
    ui.recipeId = r.id;
    scheduleSave();
    renderRecipes();
  });
  $('#rc-dup').addEventListener('click', () => {
    const r = currentRecipe();
    if (!r) return;
    const copy: Recipe = JSON.parse(JSON.stringify(r));
    copy.id = uid();
    copy.name = r.name + '（副本）';
    copy.firings = [];
    state.recipes.push(copy);
    ui.recipeId = copy.id;
    scheduleSave();
    renderRecipes();
  });
  $('#rc-del').addEventListener('click', () => {
    const r = currentRecipe();
    if (!r) return;
    if (!confirm(`确定删除配方「${r.name}」？其试烧记录会一并删除。`)) return;
    state.recipes = state.recipes.filter((x) => x.id !== r.id);
    ui.recipeId = state.recipes[0]?.id ?? '';
    scheduleSave();
    renderRecipes();
  });

  renderRecipeEditor();
}

function matOptions(selId: string, excludeIds: string[] = []): string {
  return state.materials
    .filter((m) => m.id === selId || !excludeIds.includes(m.id))
    .map((m) => `<option value="${m.id}" ${m.id === selId ? 'selected' : ''}>${esc(m.name)}</option>`)
    .join('');
}

function renderRecipeEditor(): void {
  const box = $('#recipe-editor');
  const r = currentRecipe();
  if (!r) { box.innerHTML = '<p class="hint">请选择左侧配方，或点「新建」。</p>'; return; }

  const baseRows = r.base.map((l, i) => `<tr>
    <td><select data-base-mat="${i}">${matOptions(l.materialId)}</select></td>
    <td><input type="number" step="0.1" min="0" data-base-pct="${i}" value="${l.percent}"></td>
    <td><button data-swap="${i}" title="换一种原料，其余比例自动调整以保持化学式">换料</button></td>
    <td><button data-delbase="${i}" class="danger">删</button></td>
  </tr>`).join('');

  const colRows = r.colorants.map((l, i) => `<tr>
    <td><select data-col-mat="${i}">${matOptions(l.materialId)}</select></td>
    <td><input type="number" step="0.05" min="0" data-col-pct="${i}" value="${l.percent}"></td>
    <td><button data-delcol="${i}" class="danger">删</button></td>
  </tr>`).join('');

  box.innerHTML = `
    <div class="card">
      <div class="form-row">
        <label>名称 <input id="rc-name" value="${esc(r.name)}" style="width:180px"></label>
        <label>烧成温度 <select id="rc-cone">${Object.entries(CONE_RANGES).map(([k, v]) =>
          `<option value="${k}" ${k === r.cone ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
        <label>釉面 <select id="rc-type">
          <option value="glossy" ${r.glazeType === 'glossy' ? 'selected' : ''}>光亮釉</option>
          <option value="matte" ${r.glazeType === 'matte' ? 'selected' : ''}>无光釉</option>
        </select></label>
      </div>
      <div class="form-row">
        <label style="flex:1">备注 <input id="rc-note" value="${esc(r.note)}" style="width:100%"></label>
      </div>
    </div>

    <div class="card">
      <h3>基础配方（合计应为 100%）— 当前合计 <span id="base-sum"></span>%</h3>
      <table class="grid"><thead><tr><th>原料</th><th>百分比 %</th><th></th><th></th></tr></thead>
      <tbody>${baseRows}</tbody></table>
      <div class="btn-row"><button id="add-base">＋ 添加原料</button></div>

      <h3>着色剂（外加 %，在基础 100% 之外另加）</h3>
      <table class="grid"><thead><tr><th>着色剂</th><th>外加 %</th><th></th></tr></thead>
      <tbody>${colRows}</tbody></table>
      <div class="btn-row"><button id="add-col">＋ 添加着色剂</button></div>
    </div>

    <div class="card">
      <h3>塞格式（釉式）分析</h3>
      <div id="analysis"></div>
    </div>

    <div class="card">
      <div class="btn-row">
        <button id="toggle-reverse" class="primary">由目标化学式反算配比</button>
      </div>
      <div id="reverse-panel"></div>
    </div>
    <div id="swap-panel"></div>`;

  // 绑定
  $('#rc-name').addEventListener('input', (e) => { r.name = (e.target as HTMLInputElement).value; scheduleSave(); });
  $('#rc-cone').addEventListener('change', (e) => { r.cone = (e.target as HTMLSelectElement).value; scheduleSave(); updateAnalysis(); });
  $('#rc-type').addEventListener('change', (e) => { r.glazeType = (e.target as HTMLSelectElement).value as 'glossy' | 'matte'; scheduleSave(); updateAnalysis(); });
  $('#rc-note').addEventListener('input', (e) => { r.note = (e.target as HTMLInputElement).value; scheduleSave(); });

  box.querySelectorAll('[data-base-mat]').forEach((sel) => sel.addEventListener('change', () => {
    const i = +(sel as HTMLElement).dataset.baseMat!;
    r.base[i].materialId = (sel as HTMLSelectElement).value;
    scheduleSave(); updateAnalysis();
  }));
  box.querySelectorAll('[data-base-pct]').forEach((inp) => inp.addEventListener('input', () => {
    const i = +(inp as HTMLElement).dataset.basePct!;
    r.base[i].percent = num((inp as HTMLInputElement).value);
    scheduleSave(); updateAnalysis();
  }));
  box.querySelectorAll('[data-delbase]').forEach((b) => b.addEventListener('click', () => {
    r.base.splice(+(b as HTMLElement).dataset.delbase!, 1);
    ui.swapLine = -1;
    scheduleSave(); renderRecipeEditor();
  }));
  box.querySelectorAll('[data-col-mat]').forEach((sel) => sel.addEventListener('change', () => {
    const i = +(sel as HTMLElement).dataset.colMat!;
    r.colorants[i].materialId = (sel as HTMLSelectElement).value;
    scheduleSave(); updateAnalysis();
  }));
  box.querySelectorAll('[data-col-pct]').forEach((inp) => inp.addEventListener('input', () => {
    const i = +(inp as HTMLElement).dataset.colPct!;
    r.colorants[i].percent = num((inp as HTMLInputElement).value);
    scheduleSave(); updateAnalysis();
  }));
  box.querySelectorAll('[data-delcol]').forEach((b) => b.addEventListener('click', () => {
    r.colorants.splice(+(b as HTMLElement).dataset.delcol!, 1);
    scheduleSave(); renderRecipeEditor();
  }));
  box.querySelectorAll('[data-swap]').forEach((b) => b.addEventListener('click', () => {
    ui.swapLine = +(b as HTMLElement).dataset.swap!;
    renderSwapPanel();
  }));

  $('#add-base').addEventListener('click', () => {
    const used = r.base.map((l) => l.materialId);
    const m = state.materials.find((x) => !used.includes(x.id)) ?? state.materials[0];
    if (!m) { alert('原料库是空的，请先到「原料库」添加原料。'); return; }
    r.base.push({ materialId: m.id, percent: 0 });
    scheduleSave(); renderRecipeEditor();
  });
  $('#add-col').addEventListener('click', () => {
    const m = state.materials.find((x) => x.category === '着色剂') ?? state.materials[0];
    if (!m) { alert('原料库是空的，请先到「原料库」添加原料。'); return; }
    r.colorants.push({ materialId: m.id, percent: 0 });
    scheduleSave(); renderRecipeEditor();
  });

  $('#toggle-reverse').addEventListener('click', () => {
    ui.showReverse = !ui.showReverse;
    reverseResult = null;
    renderReversePanel();
  });

  updateAnalysis();
}

// ---------- 塞格式分析 ----------
function oxideRow(label: string, value: number): string {
  return `<div class="row"><span>${label}</span><span>${value.toFixed(3)}</span></div>`;
}

function updateAnalysis(): void {
  const r = currentRecipe();
  const box = $('#analysis');
  if (!r || !box) return;

  const sumBase = r.base.reduce((s, l) => s + (l.percent || 0), 0);
  const sumEl = $('#base-sum');
  if (sumEl) {
    sumEl.textContent = sumBase.toFixed(1);
    sumEl.style.color = Math.abs(sumBase - 100) > 0.01 ? '#b3541e' : '#4a7a3a';
  }

  const { base } = recipeMoles(r, state.materials);
  const f = toUnity(base);
  const fluxSum = fluxSumOf(base);
  const alpha = expansionAlpha(base) * 1e6; // ×10^-6/K
  const body = state.settings.bodyExpansion;
  const warns = glazeWarnings(f, r.cone, r.glazeType, body, alpha);
  if (Math.abs(sumBase - 100) > 0.01) warns.push(`基础配方合计 ${sumBase.toFixed(1)}%，应为 100%`);

  // 着色剂（外加）摩尔数，按基础配方的助熔剂总和归一
  const colRecipe: Recipe = { ...r, base: r.colorants, colorants: [] };
  const colMoles = recipeMoles(colRecipe, state.materials).base;
  const colEntries = Object.entries(colMoles).filter(([, v]) => v > 0);

  const fluxRows = FLUX_OXIDES.filter((o) => f.fluxes[o])
    .map((o) => oxideRow(fmtOxide(o), f.fluxes[o])).join('');
  const otherRows = Object.entries(f.others)
    .map(([o, v]) => oxideRow(fmtOxide(o), v)).join('');
  const colRowsHtml = colEntries.length
    ? colEntries.map(([o, v]) => oxideRow(fmtOxide(o), v / (fluxSum || 1))).join('')
    : '<div class="small">无</div>';

  const ratio = siAlRatio(f);
  const warnHtml = warns.length
    ? `<ul class="warn">${warns.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>`
    : '<ul class="warn ok"><li>各项指标在所选温度与釉型的常见范围内</li></ul>';

  box.innerHTML = `
    <div class="seger">
      <div><h4>助熔剂（归一为 1）</h4>${fluxRows}
        <div class="row"><strong>合计</strong><strong>1.000</strong></div></div>
      <div><h4>中间体</h4>${oxideRow('Al₂O₃', f.al2o3)}</div>
      <div><h4>酸性氧化物</h4>${oxideRow('SiO₂', f.sio2)}</div>
      <div><h4>其他氧化物</h4>${otherRows || '<div class="small">无</div>'}</div>
      <div><h4>着色剂（外加）</h4>${colRowsHtml}</div>
    </div>
    <p>硅铝比 SiO₂/Al₂O₃ ＝ <strong>${isFinite(ratio) ? ratio.toFixed(2) : '—'}</strong>
       ｜釉估算膨胀系数 ≈ <strong>${alpha.toFixed(2)}</strong> ×10⁻⁶/K
       ｜坯体膨胀系数 <input id="body-alpha" type="number" step="0.1" min="0" style="width:70px" value="${body}"> ×10⁻⁶/K</p>
    ${warnHtml}`;

  $('#body-alpha')?.addEventListener('change', (e) => {
    state.settings.bodyExpansion = num((e.target as HTMLInputElement).value, 6.5);
    scheduleSave();
    updateAnalysis();
  });
}

// ---------- 换料（保持化学式） ----------
function renderSwapPanel(): void {
  const box = $('#swap-panel');
  const r = currentRecipe();
  const i = ui.swapLine;
  if (!r || i < 0 || !r.base[i]) { box.innerHTML = ''; return; }
  const oldId = r.base[i].materialId;
  const usedIds = r.base.map((l) => l.materialId).filter((id) => id !== oldId);

  box.innerHTML = `
    <div class="card">
      <h3>换料：把「${esc(matName(oldId))}」换成另一种原料，其余比例自动调整以保持塞格式不变</h3>
      <div class="form-row">
        <label>换成 <select id="swap-new">${matOptions('', usedIds)}</select></label>
        <button id="swap-ok" class="primary">确定换料</button>
        <button id="swap-cancel">取消</button>
      </div>
      <p class="hint">程序会以当前塞格式为目标重新求解所有基础原料的百分比；若新原料成分差异太大，可能无解或偏差较大。</p>
    </div>`;

  $('#swap-cancel').addEventListener('click', () => { ui.swapLine = -1; renderSwapPanel(); });
  $('#swap-ok').addEventListener('click', () => {
    const newId = ($('#swap-new') as HTMLSelectElement).value;
    if (!newId || newId === oldId) { ui.swapLine = -1; renderSwapPanel(); return; }
    const { base } = recipeMoles(r, state.materials);
    const target = toUnity(base);
    const ids = r.base.map((l, j) => (j === i ? newId : l.materialId));
    const sol = solveForFormula(target, ids, state.materials);
    if (!sol) {
      alert('无解：用该原料替换后无法回到原化学式。请换一种原料，或先调整配方结构。');
      return;
    }
    r.base = sol.materialIds.map((id, k) => ({ materialId: id, percent: Math.round(sol.weights[k] * 10) / 10 }));
    ui.swapLine = -1;
    scheduleSave();
    renderRecipeEditor();
  });
}

// ---------- 目标化学式反算 ----------
function renderReversePanel(): void {
  const box = $('#reverse-panel');
  const r = currentRecipe();
  if (!r || !ui.showReverse) { box.innerHTML = ''; return; }

  const { base } = recipeMoles(r, state.materials);
  const f = toUnity(base);
  const inRecipe = new Set(r.base.map((l) => l.materialId));

  const fluxInputs = FLUX_OXIDES.map((o) => `
    <label>${fmtOxide(o)} <input type="number" step="0.01" min="0" data-tflux="${o}"
      value="${(f.fluxes[o] || 0).toFixed(3)}" style="width:80px"></label>`).join('');

  const matChecks = state.materials.map((m) => `
    <label><input type="checkbox" data-rmat="${m.id}" ${inRecipe.has(m.id) ? 'checked' : ''}> ${esc(m.name)}</label>`).join('');

  box.innerHTML = `
    <h3>目标塞格式（助熔剂会自动归一为 1）</h3>
    <div class="form-row">${fluxInputs}</div>
    <div class="form-row">
      <label>Al₂O₃ <input id="t-al" type="number" step="0.01" min="0" value="${f.al2o3.toFixed(3)}" style="width:80px"></label>
      <label>SiO₂ <input id="t-si" type="number" step="0.01" min="0" value="${f.sio2.toFixed(3)}" style="width:80px"></label>
    </div>
    <h3>参与求解的原料（勾选越少，结果越接近老配方的手感）</h3>
    <div class="check-list">${matChecks}</div>
    <div class="btn-row">
      <button id="rev-calc" class="primary">计算配比</button>
      <button id="rev-apply" ${reverseResult ? '' : 'disabled'}>应用到配方</button>
    </div>
    <div id="rev-result"></div>`;

  $('#rev-calc').addEventListener('click', () => {
    const fluxes: Record<string, number> = {};
    let fsum = 0;
    box.querySelectorAll('[data-tflux]').forEach((inp) => {
      const el2 = inp as HTMLInputElement;
      const v = num(el2.value);
      if (v > 0) { fluxes[el2.dataset.tflux!] = v; fsum += v; }
    });
    if (fsum <= 0) { alert('助熔剂不能全为 0'); return; }
    for (const o of Object.keys(fluxes)) fluxes[o] /= fsum; // 归一为 1
    const target: UnityFormula = {
      fluxes,
      al2o3: num(($('#t-al') as HTMLInputElement).value),
      sio2: num(($('#t-si') as HTMLInputElement).value),
      others: {},
    };
    const ids = Array.from(box.querySelectorAll('[data-rmat]'))
      .filter((c) => (c as HTMLInputElement).checked)
      .map((c) => (c as HTMLElement).dataset.rmat!);
    if (ids.length < 2) { alert('至少勾选两种原料'); return; }
    reverseResult = solveForFormula(target, ids, state.materials);
    const res = $('#rev-result');
    if (!reverseResult) {
      res.innerHTML = '<p class="hint" style="color:#b3541e">无解：所选原料组合无法达到该化学式，请多勾几种原料（如石英、高岭土、石灰石）。</p>';
      ($('#rev-apply') as HTMLButtonElement).disabled = true;
      return;
    }
    const rows = reverseResult.materialIds.map((id, k) =>
      `<tr><td>${esc(matName(id))}</td><td class="num">${reverseResult!.weights[k].toFixed(1)}</td></tr>`).join('');
    res.innerHTML = `<h3>求解结果（合计 100%）</h3>
      <table class="grid" style="max-width:360px"><thead><tr><th>原料</th><th class="num">百分比 %</th></tr></thead>
      <tbody>${rows}</tbody></table>`;
    ($('#rev-apply') as HTMLButtonElement).disabled = false;
  });

  $('#rev-apply').addEventListener('click', () => {
    if (!reverseResult) return;
    r.base = reverseResult.materialIds.map((id, k) => ({
      materialId: id,
      percent: Math.round(reverseResult!.weights[k] * 10) / 10,
    }));
    ui.showReverse = false;
    reverseResult = null;
    scheduleSave();
    renderRecipeEditor();
  });
}

// ---------- 试烧记录 ----------
const RESULT_OPTIONS = ['正常', '发色好', '发色差', '开裂', '流釉', '针孔', '剥釉', '其他'];

function renderFirings(): void {
  const el = $('#tab-firings');
  const r = state.recipes.find((x) => x.id === ui.firingRecipeId) ?? state.recipes[0];
  if (r) ui.firingRecipeId = r.id;

  const opts = state.recipes.map((x) =>
    `<option value="${x.id}" ${x.id === ui.firingRecipeId ? 'selected' : ''}>${esc(x.name)}</option>`).join('');

  const records = r ? [...r.firings].sort((a, b) => b.date.localeCompare(a.date)) : [];
  const rows = records.map((f) => `<tr>
    <td>${esc(f.date)}</td><td>${esc(f.kiln)}</td><td>${esc(f.cone)}</td>
    <td>${esc(f.result)}</td><td>${esc(f.notes)}</td>
    <td><button data-delfiring="${f.id}" class="danger">删</button></td>
  </tr>`).join('');

  el.innerHTML = `
    <div class="panel-head"><h2>试烧记录</h2>
      <label>配方 <select id="fr-recipe">${opts}</select></label></div>
    <div class="card">
      <h3>添加记录</h3>
      <div class="form-row">
        <label>日期 <input id="fr-date" type="date" value="${new Date().toISOString().slice(0, 10)}"></label>
        <label>窑炉 <input id="fr-kiln" placeholder="一号气窑"></label>
        <label>温度/锥号 <input id="fr-cone" placeholder="cone 10 还原"></label>
        <label>结果 <select id="fr-result">${RESULT_OPTIONS.map((o) => `<option>${o}</option>`).join('')}</select></label>
      </div>
      <div class="form-row"><label style="flex:1">备注 <input id="fr-notes" style="width:100%" placeholder="釉层厚薄、窑位、升降温和问题现象"></label></div>
      <div class="btn-row"><button id="fr-add" class="primary">添加记录</button></div>
    </div>
    <table class="grid"><thead><tr><th>日期</th><th>窑炉</th><th>温度/锥号</th><th>结果</th><th>备注</th><th></th></tr></thead>
    <tbody>${rows || '<tr><td colspan="6" class="hint">还没有试烧记录</td></tr>'}</tbody></table>`;

  $('#fr-recipe').addEventListener('change', (e) => {
    ui.firingRecipeId = (e.target as HTMLSelectElement).value;
    renderFirings();
  });
  $('#fr-add').addEventListener('click', () => {
    if (!r) return;
    r.firings.push({
      id: uid(),
      date: ($('#fr-date') as HTMLInputElement).value,
      kiln: ($('#fr-kiln') as HTMLInputElement).value,
      cone: ($('#fr-cone') as HTMLInputElement).value,
      result: ($('#fr-result') as HTMLSelectElement).value,
      notes: ($('#fr-notes') as HTMLInputElement).value,
    });
    scheduleSave();
    renderFirings();
  });
  el.querySelectorAll('[data-delfiring]').forEach((b) => b.addEventListener('click', () => {
    if (!r) return;
    const id = (b as HTMLElement).dataset.delfiring!;
    r.firings = r.firings.filter((f) => f.id !== id);
    scheduleSave();
    renderFirings();
  }));
}

// ---------- 称重单 ----------
function renderSlip(): void {
  const el = $('#tab-slip');
  const r = state.recipes.find((x) => x.id === ui.slipRecipeId) ?? state.recipes[0];
  if (r) ui.slipRecipeId = r.id;

  const opts = state.recipes.map((x) =>
    `<option value="${x.id}" ${x.id === ui.slipRecipeId ? 'selected' : ''}>${esc(x.name)}</option>`).join('');

  el.innerHTML = `
    <div class="panel-head"><h2>配料称重单</h2></div>
    <div class="card">
      <div class="form-row">
        <label>配方 <select id="slip-recipe">${opts}</select></label>
        <label>本批总量（基础料，克）<input id="slip-total" type="number" step="100" min="0" value="${ui.slipTotal}" style="width:110px"></label>
        <label>称量精度 <select id="slip-precision">
          <option value="0.1" ${state.settings.precision === 0.1 ? 'selected' : ''}>0.1 g</option>
          <option value="0.01" ${state.settings.precision === 0.01 ? 'selected' : ''}>0.01 g</option>
        </select></label>
        <button id="slip-print" class="primary">打印称重单</button>
      </div>
      <p class="hint">基础料按总量折算；着色剂为外加，按基础料总量的百分比另算，不计入总量。</p>
    </div>
    <div id="slip-preview"></div>`;

  const update = () => {
    if (!r) { $('#slip-preview').innerHTML = ''; return; }
    const total = num(($('#slip-total') as HTMLInputElement).value, 0);
    ui.slipTotal = total;
    const prec = state.settings.precision;
    const dec = prec === 0.01 ? 2 : 1;
    const sumBase = r.base.reduce((s, l) => s + (l.percent || 0), 0) || 100;

    const baseRows = r.base.map((l) => {
      const g = (total * l.percent) / sumBase;
      return `<tr><td>${esc(matName(l.materialId))}</td>
        <td class="num">${l.percent.toFixed(1)}</td><td class="num">${g.toFixed(dec)}</td></tr>`;
    }).join('');
    const colRows = r.colorants.map((l) => {
      const g = (total * l.percent) / 100;
      return `<tr><td>${esc(matName(l.materialId))}</td>
        <td class="num">${l.percent.toFixed(2)}</td><td class="num">${g.toFixed(dec)}</td></tr>`;
    }).join('');
    const colTotal = r.colorants.reduce((s, l) => s + (total * l.percent) / 100, 0);

    const warn = Math.abs(sumBase - 100) > 0.01
      ? `<p class="hint" style="color:#b3541e">注意：该配方基础料合计为 ${sumBase.toFixed(1)}%，已按比例归一到 ${total} g。</p>` : '';

    const html = `
      <h2 style="text-align:center">配料称重单</h2>
      <p>配方：${esc(r.name)}　　批总量：${total} g　　日期：${new Date().toLocaleDateString()}</p>
      ${warn}
      <h3>基础料</h3>
      <table class="grid"><thead><tr><th>原料</th><th class="num">百分比 %</th><th class="num">应称 (g)</th></tr></thead>
      <tbody>${baseRows}
        <tr><td><strong>基础料合计</strong></td><td class="num"><strong>${sumBase.toFixed(1)}</strong></td>
        <td class="num"><strong>${total.toFixed(dec)}</strong></td></tr></tbody></table>
      ${r.colorants.length ? `
      <h3>着色剂（外加，不计入总量）</h3>
      <table class="grid"><thead><tr><th>着色剂</th><th class="num">外加 %</th><th class="num">应称 (g)</th></tr></thead>
      <tbody>${colRows}
        <tr><td><strong>着色剂合计</strong></td><td></td>
        <td class="num"><strong>${colTotal.toFixed(dec)}</strong></td></tr></tbody></table>` : ''}
      <p style="margin-top:24px">称量人：＿＿＿＿＿＿　　复核人：＿＿＿＿＿＿</p>`;

    $('#slip-preview').innerHTML = `<div class="card">${html}</div>`;
    $('#print-area').innerHTML = html;
  };

  $('#slip-recipe').addEventListener('change', (e) => {
    ui.slipRecipeId = (e.target as HTMLSelectElement).value;
    update();
  });
  $('#slip-total').addEventListener('input', update);
  $('#slip-precision').addEventListener('change', (e) => {
    state.settings.precision = num((e.target as HTMLSelectElement).value, 0.1);
    scheduleSave();
    update();
  });
  $('#slip-print').addEventListener('click', () => window.print());

  update();
}

// ---------- 启动 ----------
async function boot(): Promise<void> {
  try {
    state = await window.glazeStore.load();
    dataPath = await window.glazeStore.dataPath();
  } catch {
    state = JSON.parse(JSON.stringify(DEFAULT_STORE));
  }
  if (!state.materials?.length && !state.recipes?.length) {
    state = JSON.parse(JSON.stringify(DEFAULT_STORE));
  }
  ui.recipeId = state.recipes[0]?.id ?? '';
  ui.firingRecipeId = ui.recipeId;
  ui.slipRecipeId = ui.recipeId;
  bindTabs();
  render();
}

boot();
