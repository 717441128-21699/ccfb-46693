/**
 * 打印称重单窗口:渲染 A4 单据(屏幕预览 + 打印 / 导出 PDF)。
 */
import { CATEGORY_LABEL } from '../core/oxides';
import type { WeighSheet, WeighLine } from '../core/types';
import { api, esc, toast } from './ui';

const sheetEl = document.getElementById('sheet') as HTMLElement;

function lineRows(lines: WeighLine[], kind: 'base' | 'colorant', startNo: number) {
  const rows = lines.filter((l) => l.kind === kind);
  return rows.map((l, i) => `
    <tr>
      <td class="center" style="width:34px">${startNo + i}</td>
      <td>${esc(l.name)}${l.note && kind === 'base' ? `<span style="color:#777;font-size:11px">(${esc(l.note)})</span>` : ''}</td>
      <td class="center" style="width:96px">${CATEGORY_LABEL[l.category] ?? ''}</td>
      <td class="num" style="width:80px">${l.percent}${kind === 'colorant' ? '% 外加' : '%'}</td>
      <td class="num" style="width:96px"><b>${l.grams.toFixed(2)}</b></td>
      <td style="width:120px;color:#666;font-size:11px">${kind === 'colorant' ? '外加料,勿入基础料' : ''}</td>
    </tr>`).join('');
}

function renderSheet(s: WeighSheet) {
  const baseLines = s.lines.filter((l) => l.kind === 'base');
  const colorLines = s.lines.filter((l) => l.kind === 'colorant');
  const hasLead = s.lines.some((l) => l.name.includes('铅')) || s.formulaName.includes('铅');
  const now = new Date();
  const printedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  sheetEl.innerHTML = `
    <h1>配 料 称 重 单</h1>
    <div class="sheet-sub">${esc(s.studioName)} · GLAZE BATCH WEIGHING SHEET</div>

    <table class="sheet-meta">
      <tr>
        <td class="k" style="width:80px">配方名称:</td><td style="width:300px"><b>${esc(s.formulaName)}</b>${s.formulaCode ? `　<span style="color:#96401f">${esc(s.formulaCode)}</span>` : ''}</td>
        <td class="k" style="width:70px">单据日期:</td><td>${esc(s.date)}</td>
      </tr>
      <tr>
        <td class="k">烧成条件:</td><td>${s.firingTempC}℃${s.cone ? ` · ${esc(s.cone)}` : ''} · ${s.glazeType === 'matte' ? '无光釉' : '光亮釉'}</td>
        <td class="k">基础总重:</td><td><b>${s.batchGrams} g</b>(配方 100% 基准)</td>
      </tr>
      <tr>
        <td class="k">配料人:</td><td>${esc(s.preparedBy || '＿＿＿＿＿')}</td>
        <td class="k">打印时间:</td><td>${printedAt}</td>
      </tr>
    </table>

    <table class="weigh">
      <thead><tr>
        <th>序号</th><th>原料名称</th><th>类别</th><th>配方比例</th><th>称重(克)</th><th>备注</th>
      </tr></thead>
      <tbody>
        <tr class="section"><td colspan="6">一、基础釉原料(按配方百分比,合计 100%)</td></tr>
        ${lineRows(s.lines, 'base', 1)}
        <tr>
          <td colspan="4" class="right"><b>基础料合计</b></td>
          <td class="num"><b>${s.baseTotalGrams.toFixed(2)}</b></td><td></td>
        </tr>
        ${colorLines.length ? `
        <tr class="section"><td colspan="6">二、着色剂 / 外加料(按基础釉总重 ${s.batchGrams}g 的外加百分比另算)</td></tr>
        ${lineRows(s.lines, 'colorant', 1)}
        <tr>
          <td colspan="4" class="right"><b>外加料合计</b></td>
          <td class="num"><b>${s.colorantTotalGrams.toFixed(2)}</b></td><td></td>
        </tr>` : ''}
        <tr>
          <td colspan="4" class="right"><b>本批料总重(基础 + 外加)</b></td>
          <td class="num" style="font-size:14px;color:#96401f"><b>${s.grandTotalGrams.toFixed(2)}</b></td><td></td>
        </tr>
      </tbody>
    </table>

    <div class="sheet-sign">
      <div>配料人签字</div>
      <div>复核人签字</div>
      <div>日期</div>
    </div>

    ${s.note ? `<div class="sheet-note"><b>配方备注:</b>${esc(s.note)}</div>` : ''}
    <div class="sheet-note">
      称量要求:使用电子秤(精度 0.1g;钴、锰等强着色剂建议 0.01g 千分秤);原料按本表克数称取,
      称完逐项核对并由复核人签字;釉浆过 200 目筛后使用。着色剂为外加,不计入基础 100%。
    </div>
    ${hasLead ? '<div class="safety">⚠ 安全提示:本配方含铅原料(历史旧方),铅尘/铅溶出风险高,严禁用于餐饮器具与学员实操,仅作配方存档研究。</div>' : ''}`;

  document.title = `配料称重单 · ${s.formulaName}`;
}

async function boot() {
  const sheet = await api.getPrintSheet();
  if (sheet) renderSheet(sheet);
  else sheetEl.innerHTML = `<div style="padding:60px;text-align:center;color:#666">未找到称重单数据,请回到配方窗口重新生成。</div>`;

  api.onPrintSheet((s) => renderSheet(s));

  document.getElementById('btn-print')?.addEventListener('click', async () => {
    const r = await api.printSheet();
    if (!r.ok) toast('打印已取消或失败', 'warn');
  });
  document.getElementById('btn-pdf')?.addEventListener('click', async () => {
    const r = await api.exportSheetPdf();
    if (!r.canceled && r.path) toast(`PDF 已保存:${r.path}`, 'ok', 5000);
  });
  document.getElementById('btn-close')?.addEventListener('click', () => window.close());
  // Ctrl+P 也走应用打印
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      void api.printSheet();
    }
  });
}

void boot();
