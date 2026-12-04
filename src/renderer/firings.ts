/**
 * 试烧记录窗口:左侧配方列表,右侧该配方下的试烧记录时间线;
 * 新增 / 编辑 / 删除记录,记录随配方一起存入本地 formulas.json。
 */
import { uid, today } from '../core/chemistry';
import { ATMOSPHERE_LABEL, RESULT_META } from '../core/oxides';
import type { DbShape, Formula, FiringRecord, FiringResultKind, Atmosphere } from '../core/types';
import { api, esc, toast, openModal, confirmDialog, initNav, onDbChanged, resultBadge, stars } from './ui';

let db: DbShape = null as unknown as DbShape;
let selectedId: string | null = null;
let kw = '';

const listEl = document.getElementById('firing-formula-list') as HTMLElement;
const paneEl = document.getElementById('records-pane') as HTMLElement;
const searchEl = document.getElementById('firing-search') as HTMLInputElement;

initNav('firings');

async function boot() {
  const data = await api.getDb();
  db = data;
  // 默认选中记录最多的配方
  const withRecords = [...data.formulas].sort((a, b) => b.records.length - a.records.length);
  selectedId = withRecords[0]?.id ?? data.formulas[0]?.id ?? null;
  renderList();
  renderPane();

  onDbChanged(async () => {
    db = await api.getDb();
    renderList();
    if (selectedId && !db.formulas.some((f) => f.id === selectedId)) selectedId = db.formulas[0]?.id ?? null;
    renderPane();
  });

  searchEl.addEventListener('input', () => { kw = searchEl.value.trim().toLowerCase(); renderList(); });
  document.getElementById('btn-goto-formula')?.addEventListener('click', () => {
    if (selectedId) void api.openWindow('formula', selectedId);
    else void api.openWindow('formula');
  });
  window.addEventListener('app:navigate-here', (ev) => {
    const detail = (ev as CustomEvent<{ formulaId?: string }>).detail;
    if (detail?.formulaId && db?.formulas.some((f) => f.id === detail.formulaId)) {
      selectedId = detail.formulaId;
      renderList(); renderPane();
      paneEl.scrollTo({ top: 0 });
    }
  });
}

function currentFormula(): Formula | null {
  return db?.formulas.find((f) => f.id === selectedId) ?? null;
}

function renderList() {
  if (!db) return;
  const items = db.formulas.filter((f) => {
    if (!kw) return true;
    return [f.name, f.code ?? '', f.glazeFamily ?? ''].join(' ').toLowerCase().includes(kw);
  });
  listEl.innerHTML = items.length ? items.map((f) => `
    <button class="firing-formula-item ${f.id === selectedId ? 'active' : ''}" data-id="${esc(f.id)}">
      <div class="ff-name">${esc(f.name)}
        ${f.records.length ? `<span class="ff-count">${f.records.length}</span>` : ''}
      </div>
      <div class="ff-meta">
        ${f.code ? `<span style="color:var(--clay);font-weight:700">${esc(f.code)}</span>` : ''}
        <span>${f.firingTempC}℃</span>
        <span>${f.glazeType === 'matte' ? '无光' : '光亮'}</span>
      </div>
    </button>`).join('') : `<div class="empty-state" style="padding:30px 12px"><p>没有匹配的配方</p></div>`;
  listEl.querySelectorAll<HTMLElement>('.firing-formula-item').forEach((el) =>
    el.addEventListener('click', () => { selectedId = el.dataset.id!; renderList(); renderPane(); paneEl.scrollTo({ top: 0 }); }));
}

function resultCardClass(r: FiringRecord): string {
  if (r.result === 'crack') return 'r-crack';
  if (r.result === 'run' || r.result === 'crawl') return 'r-run';
  if (r.result === 'success') return 'r-success';
  return '';
}

function renderPane() {
  const f = currentFormula();
  if (!f) {
    paneEl.innerHTML = `<div class="empty-state"><span class="e-ico">🔥</span><h3>还没有配方</h3><p>请先在「配方计算」窗口创建配方。</p>
      <button class="btn primary" id="empty-goto">去配方窗口</button></div>`;
    document.getElementById('empty-goto')?.addEventListener('click', () => void api.openWindow('formula'));
    return;
  }

  const records = [...f.records].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const successCount = f.records.filter((r) => r.result === 'success').length;

  paneEl.innerHTML = `
    <div class="card" style="margin-bottom:18px">
      <div class="card-body">
        <div class="row items-center" style="gap:12px;flex-wrap:wrap">
          <div style="flex:1;min-width:240px">
            <div class="row items-center" style="gap:8px;flex-wrap:wrap">
              <h2 style="margin:0;font-size:19px">${esc(f.name)}</h2>
              ${f.code ? `<span class="badge" style="background:var(--clay-soft);color:var(--clay-dark)">${esc(f.code)}</span>` : ''}
            </div>
            <div class="small muted mt-8" style="line-height:1.7">
              ${f.glazeFamily ? `釉系:${esc(f.glazeFamily)} · ` : ''}烧成 ${f.firingTempC}℃${f.cone ? `(${esc(f.cone)})` : ''} ·
              ${f.glazeType === 'matte' ? '无光釉' : '光亮釉'} · 坯体 α=${f.bodyCTE}<br>
              ${f.source ? `来源:${esc(f.source)}` : ''}
            </div>
          </div>
          <div class="row" style="gap:8px">
            <div class="metric" style="margin:0;min-width:86px"><div class="m-label">试烧</div><div class="m-value" style="font-size:22px">${f.records.length}</div></div>
            <div class="metric ok" style="margin:0;min-width:86px"><div class="m-label">成功</div><div class="m-value" style="font-size:22px">${successCount}</div></div>
            <button class="btn primary" id="btn-add-record" style="align-self:center">＋ 记一次试烧</button>
          </div>
        </div>
      </div>
    </div>

    ${records.length ? `<div class="record-timeline">
      ${records.map((r) => `
        <article class="record-card ${resultCardClass(r)}" data-rid="${esc(r.id)}">
          <div class="record-head">
            <span class="record-date">${esc(r.date)}</span>
            ${resultBadge(r.result)}
            ${r.title ? `<span class="record-title">${esc(r.title)}</span>` : ''}
            ${r.rating ? `<span class="record-stars">${stars(r.rating)}</span>` : ''}
            <span class="record-actions">
              <button class="btn sm" data-edit-rec="${esc(r.id)}">✏️ 编辑</button>
              <button class="btn sm danger" data-del-rec="${esc(r.id)}">删除</button>
            </span>
          </div>
          <div class="record-meta">
            ${r.kiln ? `<span>🏭 ${esc(r.kiln)}</span>` : ''}
            ${r.tempC ? `<span>🌡️ ${r.tempC}℃</span>` : ''}
            ${r.cone ? `<span>🧭 ${esc(r.cone)}</span>` : ''}
            ${r.atmosphere ? `<span>💨 ${ATMOSPHERE_LABEL[r.atmosphere] ?? r.atmosphere}</span>` : ''}
          </div>
          ${r.notes ? `<div class="record-notes">${esc(r.notes)}</div>` : ''}
        </article>`).join('')}
    </div>` : `<div class="empty-state card" style="box-shadow:none">
      <span class="e-ico">📒</span><h3>这个配方还没有试烧记录</h3>
      <p>每窑烧完,把温度、气氛、结果(开裂/流釉/发色…)和批注记在这里,逐步对照配方定位问题。</p>
      <button class="btn primary" id="btn-add-record2">＋ 记录第一次试烧</button>
    </div>`}
  `;

  document.getElementById('btn-add-record')?.addEventListener('click', () => openRecordEditor(f, null));
  document.getElementById('btn-add-record2')?.addEventListener('click', () => openRecordEditor(f, null));
  paneEl.querySelectorAll<HTMLElement>('[data-edit-rec]').forEach((b) =>
    b.addEventListener('click', () => {
      const r = f.records.find((x) => x.id === b.dataset.editRec) ?? null;
      openRecordEditor(f, r);
    }));
  paneEl.querySelectorAll<HTMLElement>('[data-del-rec]').forEach((b) =>
    b.addEventListener('click', () => void deleteRecord(f, b.dataset.delRec!)));
}

async function deleteRecord(f: Formula, rid: string) {
  const r = f.records.find((x) => x.id === rid);
  const ok = await confirmDialog(`删除 ${r?.date ?? ''} 的这条试烧记录?`, '删除记录');
  if (!ok) return;
  f.records = f.records.filter((x) => x.id !== rid);
  await api.saveFormula(f);
  const dbF = db?.formulas.find((x) => x.id === f.id);
  if (dbF) dbF.records = f.records;
  renderPane(); renderList();
  toast('记录已删除', 'ok');
}

/* ---------------- 记录编辑弹窗 ---------------- */
function openRecordEditor(f: Formula, existing: FiringRecord | null) {
  const r: FiringRecord = existing ? { ...existing } : {
    id: uid('rec'),
    date: today(),
    kiln: '',
    tempC: f.firingTempC,
    cone: f.cone ?? '',
    atmosphere: 'oxidation',
    result: 'success',
    rating: 4,
    title: '',
    notes: '',
    createdAt: new Date().toISOString(),
  };
  const resultOptions: FiringResultKind[] = ['success', 'minor', 'crack', 'crawl', 'run', 'pinhole', 'color-off', 'other'];
  const atmosOptions: Atmosphere[] = ['oxidation', 'reduction', 'neutral'];

  const body = document.createElement('div');
  body.innerHTML = `
    <div class="grid-3">
      <label class="field"><span class="lbl">烧成日期 *</span><input class="input" id="rc-date" type="date" value="${esc(r.date)}"></label>
      <label class="field"><span class="lbl">窑炉</span><input class="input" id="rc-kiln" value="${esc(r.kiln ?? '')}" placeholder="如:1号气窑"></label>
      <label class="field"><span class="lbl">实际温度 ℃</span><input class="input" id="rc-temp" type="number" step="5" value="${r.tempC ?? ''}"></label>
      <label class="field"><span class="lbl">锥号</span><input class="input" id="rc-cone" value="${esc(r.cone ?? '')}" placeholder="如:锥10"></label>
      <label class="field"><span class="lbl">气氛</span>
        <select class="input" id="rc-atmos">${atmosOptions.map((a) => `<option value="${a}" ${r.atmosphere === a ? 'selected' : ''}>${ATMOSPHERE_LABEL[a]}</option>`).join('')}</select></label>
      <label class="field"><span class="lbl">结果</span>
        <select class="input" id="rc-result">${resultOptions.map((k) => `<option value="${k}" ${r.result === k ? 'selected' : ''}>${RESULT_META[k].label}</option>`).join('')}</select></label>
    </div>
    <label class="field"><span class="lbl">评级</span>
      <div id="rc-stars" style="font-size:26px;letter-spacing:6px;user-select:none"></div></label>
    <label class="field"><span class="lbl">标题(一句话)</span><input class="input" id="rc-title" value="${esc(r.title ?? '')}" placeholder="如:粉青成色好 / 碗口惊釉"></label>
    <label class="field"><span class="lbl">现象与分析(开裂/流釉/发色/称料偏差…)</span>
      <textarea class="input" id="rc-notes" style="min-height:110px" placeholder="记录窑温曲线、装窑、釉层厚度、出现的问题,以及和配方/称料的关联判断…">${esc(r.notes ?? '')}</textarea></label>`;

  const footer = document.createElement('div');
  footer.style.cssText = 'display:flex;gap:10px;justify-content:flex-end;width:100%';
  const cancel = document.createElement('button'); cancel.className = 'btn'; cancel.textContent = '取消';
  const save = document.createElement('button'); save.className = 'btn primary'; save.textContent = existing ? '💾 保存修改' : '＋ 追加记录';
  footer.append(cancel, save);
  const handle = openModal({ title: existing ? '编辑试烧记录' : `新增试烧记录 · ${f.name}`, body, footer, width: 'wide' });
  cancel.addEventListener('click', () => handle.close());

  // 星级选择
  const starsEl = body.querySelector('#rc-stars') as HTMLElement;
  let rating = r.rating ?? 0;
  const paintStars = () => {
    starsEl.innerHTML = [1, 2, 3, 4, 5].map((i) =>
      `<span data-star="${i}" style="cursor:pointer;color:${i <= rating ? 'var(--gold)' : 'var(--line-strong)'}" title="${i} 星">★</span>`).join('') +
      `<span class="small muted" style="font-size:12px;letter-spacing:0;margin-left:10px;vertical-align:middle">${rating ? `${rating} 星` : '未评级'}</span>`;
    starsEl.querySelectorAll<HTMLElement>('[data-star]').forEach((s) =>
      s.addEventListener('click', () => { rating = Number(s.dataset.star); paintStars(); }));
  };
  paintStars();

  save.addEventListener('click', async () => {
    const date = (body.querySelector('#rc-date') as HTMLInputElement).value;
    if (!date) { toast('请选择烧成日期', 'err'); return; }
    r.date = date;
    r.kiln = (body.querySelector('#rc-kiln') as HTMLInputElement).value.trim();
    const tempVal = (body.querySelector('#rc-temp') as HTMLInputElement).value;
    r.tempC = tempVal === '' ? undefined : Number(tempVal);
    r.cone = (body.querySelector('#rc-cone') as HTMLInputElement).value.trim();
    r.atmosphere = (body.querySelector('#rc-atmos') as HTMLSelectElement).value as Atmosphere;
    r.result = (body.querySelector('#rc-result') as HTMLSelectElement).value as FiringResultKind;
    r.rating = rating || undefined;
    r.title = (body.querySelector('#rc-title') as HTMLInputElement).value.trim();
    r.notes = (body.querySelector('#rc-notes') as HTMLTextAreaElement).value.trim();

    if (existing) {
      const idx = f.records.findIndex((x) => x.id === existing.id);
      if (idx >= 0) f.records[idx] = r;
    } else {
      f.records.push(r);
    }
    await api.saveFormula(f);
    const dbF = db?.formulas.find((x) => x.id === f.id);
    if (dbF) dbF.records = f.records;
    handle.close();
    renderList(); renderPane();
    toast(existing ? '记录已更新' : '试烧记录已追加到配方下', 'ok');
  });
}

void boot();
