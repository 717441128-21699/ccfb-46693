/**
 * 渲染窗口共享 UI 工具:DOM 辅助、Toast、模态框、确认框、顶部导航接线。
 */
import type { Api } from '../shared/api';
import { CATEGORY_LABEL, RESULT_META } from '../core/oxides';
import type { MaterialCategory, FiringResultKind } from '../core/types';

export const api: Api = window.api;

export function esc(s: unknown): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function fmt(n: number | undefined | null, digits = 2): string {
  if (n === undefined || n === null || Number.isNaN(n)) return '—';
  return Number(n).toFixed(digits);
}

export function categoryBadge(cat: MaterialCategory): string {
  return `<span class="badge cat-${cat}">${CATEGORY_LABEL[cat] ?? cat}</span>`;
}

export function resultBadge(result: FiringResultKind): string {
  const m = RESULT_META[result] ?? RESULT_META.other;
  return `<span class="badge" style="color:${m.color};background:${m.bg}">${m.label}</span>`;
}

/* ---------------- Toast ---------------- */
let toastHost: HTMLDivElement | null = null;
export function toast(message: string, kind: 'ok' | 'err' | 'warn' | 'info' = 'info', ms = 2600): void {
  if (!toastHost) {
    toastHost = document.createElement('div');
    toastHost.className = 'toast-host';
    document.body.appendChild(toastHost);
  }
  const t = document.createElement('div');
  t.className = `toast ${kind === 'info' ? '' : kind}`;
  t.textContent = message;
  toastHost.appendChild(t);
  setTimeout(() => {
    t.style.opacity = '0';
    t.style.transition = 'opacity .25s';
    setTimeout(() => t.remove(), 260);
  }, ms);
}

/* ---------------- Modal ---------------- */
export interface ModalHandle { close: () => void; el: HTMLDivElement; }

export function openModal(opts: {
  title: string;
  body: HTMLElement | string;
  width?: 'normal' | 'wide' | 'narrow';
  footer?: HTMLElement | null;
  onClose?: () => void;
}): ModalHandle {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  const modal = document.createElement('div');
  modal.className = `modal ${opts.width === 'wide' ? 'wide' : opts.width === 'narrow' ? 'narrow' : ''}`;

  const head = document.createElement('div');
  head.className = 'modal-head';
  head.innerHTML = `<h3>${esc(opts.title)}</h3>`;
  const closeBtn = document.createElement('button');
  closeBtn.className = 'icon-btn';
  closeBtn.innerHTML = '✕';
  closeBtn.title = '关闭';
  head.appendChild(closeBtn);

  const body = document.createElement('div');
  body.className = 'modal-body';
  if (typeof opts.body === 'string') body.innerHTML = opts.body;
  else body.appendChild(opts.body);

  modal.appendChild(head);
  modal.appendChild(body);
  if (opts.footer) {
    const foot = document.createElement('div');
    foot.className = 'modal-foot';
    foot.appendChild(opts.footer);
    modal.appendChild(foot);
  }
  overlay.appendChild(modal);
  document.body.appendChild(overlay);

  const close = () => {
    overlay.remove();
    document.removeEventListener('keydown', onKey);
    opts.onClose?.();
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });

  return { close, el: overlay };
}

export function confirmDialog(message: string, title = '请确认', danger = true): Promise<boolean> {
  return new Promise((resolve) => {
    const footer = document.createElement('div');
    footer.style.display = 'flex';
    footer.style.gap = '10px';
    footer.style.justifyContent = 'flex-end';
    const cancel = document.createElement('button');
    cancel.className = 'btn';
    cancel.textContent = '取消';
    const ok = document.createElement('button');
    ok.className = `btn ${danger ? 'danger' : 'primary'}`;
    ok.textContent = '确定';
    footer.append(cancel, ok);

    const handle = openModal({
      title,
      body: `<p style="margin:4px 0;line-height:1.7;font-size:13.5px">${esc(message)}</p>`,
      width: 'narrow',
      footer,
    });
    const done = (v: boolean) => { handle.close(); resolve(v); };
    cancel.addEventListener('click', () => done(false));
    ok.addEventListener('click', () => done(true));
  });
}

/** 顶部导航:所有窗口共用的导航按钮行为 */
export function initNav(active: 'materials' | 'formula' | 'firings'): void {
  document.querySelectorAll<HTMLElement>('[data-open-window]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const kind = btn.dataset.openWindow as 'materials' | 'formula' | 'firings';
      if (kind !== active) void api.openWindow(kind);
    });
  });
  // 菜单/快捷键触发的跨窗口导航
  api.onNavigate((payload) => {
    if (payload.kind === active) {
      window.dispatchEvent(new CustomEvent('app:navigate-here', { detail: payload }));
    }
  });
}

/** 监听数据变更,返回取消函数;默认各窗口自行 reload */
export function onDbChanged(handler: (kind: string) => void): () => void {
  return api.onDbChanged(handler);
}

export function stars(rating?: number): string {
  if (!rating) return '';
  return '★'.repeat(rating) + '☆'.repeat(5 - rating);
}

/** 触发浏览器式下载(本应用内主要走主进程保存,此为备用) */
export function downloadText(filename: string, text: string, mime = 'application/json'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
