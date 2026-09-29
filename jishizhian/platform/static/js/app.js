/**
 * 稷视智安 — 物联网平台 · 核心 JS
 * SPA 路由 + API 客户端 + 通用工具函数
 */

// ══════════════════════════════════════════════════════════════════════
//  API 客户端
// ══════════════════════════════════════════════════════════════════════

const API = {
  base: '/api',

  async request(method, path, body = null) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' },
    };
    if (body !== null) {
      opts.body = JSON.stringify(body);
    }
    const resp = await fetch(this.base + path, opts);
    const data = await resp.json();
    if (!resp.ok || data.error) {
      throw new Error(data.error || `HTTP ${resp.status}`);
    }
    return data;
  },

  get(path) { return this.request('GET', path); },
  post(path, body) { return this.request('POST', path, body); },
  put(path, body) { return this.request('PUT', path, body); },
  del(path) { return this.request('DELETE', path); },
};

// ══════════════════════════════════════════════════════════════════════
//  Toast
// ══════════════════════════════════════════════════════════════════════

function toast(msg, type = 'info') {
  const container = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.3s';
    setTimeout(() => el.remove(), 300);
  }, 3000);
}

// ══════════════════════════════════════════════════════════════════════
//  模态框
// ══════════════════════════════════════════════════════════════════════

function openModal(title, bodyHtml, footerHtml = '') {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = bodyHtml;
  document.getElementById('modalFooter').innerHTML = footerHtml;
  document.getElementById('modalOverlay').classList.add('show');
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('show');
  document.getElementById('modalBody').innerHTML = '';
}

// 点击遮罩关闭
document.getElementById('modalOverlay').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeModal();
});

// ══════════════════════════════════════════════════════════════════════
//  SPA 路由
// ══════════════════════════════════════════════════════════════════════

const PAGE_TITLES = {
  dashboard: '仪表盘',
  devices: '设备管理',
  monitor: '实时监控',
  alarms: '告警管理',
  'videos-new': '录像回放',
  'ai-models': 'AI 模型管理',
  'monitor-settings': '监控设置',
  logs: '系统日志',
};

const PAGE_RENDERERS = {};

function registerPage(name, renderFn) {
  PAGE_RENDERERS[name] = renderFn;
}

function navigateTo(page) {
  // 如果没有渲染函数，跳转仪表盘
  if (!PAGE_RENDERERS[page]) {
    page = 'dashboard';
  }

  // 更新导航高亮
  document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
  const navItem = document.querySelector(`.nav-item[data-page="${page}"]`);
  if (navItem) navItem.classList.add('active');

  // 更新标题
  document.getElementById('pageTitle').textContent = PAGE_TITLES[page] || page;

  // 渲染页面
  const container = document.getElementById('pageContent');
  PAGE_RENDERERS[page](container);

  // 关闭移动端侧栏
  closeSidebar();
}

// ── 侧边栏切换（移动端） ──────────────────────────────────────────────

function openSidebar() {
  document.getElementById('sidebar').classList.add('open');
  document.getElementById('sidebarOverlay').classList.add('show');
}

function closeSidebar() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('show');
}

// ── 事件绑定 ─────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  // 导航点击
  document.querySelectorAll('.nav-item').forEach(el => {
    el.addEventListener('click', () => {
      navigateTo(el.dataset.page);
    });
  });

  // 移动端菜单切换
  const menuToggle = document.getElementById('menuToggle');
  if (window.innerWidth <= 768) {
    menuToggle.style.display = 'block';
  }
  menuToggle.addEventListener('click', openSidebar);
  document.getElementById('sidebarOverlay').addEventListener('click', closeSidebar);

  window.addEventListener('resize', () => {
    menuToggle.style.display = window.innerWidth <= 768 ? 'block' : 'none';
  });

  // 时钟更新
  setInterval(() => {
    const now = new Date();
    document.getElementById('clock').textContent = now.toLocaleTimeString('zh-CN', { hour12: false });
  }, 1000);

  // 更新未确认告警数
  updateAlarmBadge();

  // 启动路由 — 默认仪表盘
  navigateTo('dashboard');
});

// ══════════════════════════════════════════════════════════════════════
//  公共工具
// ══════════════════════════════════════════════════════════════════════

// ── 更新告警徽标 ─────────────────────────────────────────────────────

async function updateAlarmBadge() {
  try {
    const alarms = await API.get('/alarms?status=unconfirmed');
    const badge = document.getElementById('alarmBadge');
    badge.textContent = alarms.length;
    badge.style.display = alarms.length ? 'inline' : 'none';
  } catch { /* ignore */ }
}

// ── 格式化时间 ────────────────────────────────────────────────────────

function fmtTime(dateStr) {
  if (!dateStr) return '-';
  return dateStr.replace('T', ' ').substring(0, 19);
}

// ── 转义 HTML ────────────────────────────────────────────────────────

function esc(str) {
  const div = document.createElement('div');
  div.textContent = String(str || '');
  return div.innerHTML;
}

// ── 生成随机 ID ──────────────────────────────────────────────────────

function uid(prefix = '') {
  return prefix + Math.random().toString(36).substring(2, 8).toUpperCase();
}
