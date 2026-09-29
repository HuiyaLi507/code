/**
 * 系统日志 — 操作审计
 */

registerPage('logs', async (container) => {
  container.innerHTML = '<div class="loading">加载中</div>';

  try {
    const data = await API.get('/logs?page=1&size=50');
    renderLogs(container, data);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-danger">加载失败: ${err.message}</div>`;
  }
});

let _logsPageData = null;

function renderLogs(container, data) {
  _logsPageData = data;
  const logs = data.items || [];
  const total = data.total || 0;
  const page = data.page || 1;
  const pages = data.pages || 1;

  const typeMap = {
    operation: '操作日志',
    auth: '认证日志',
    system: '系统事件',
  };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title" style="margin:0;">📋 系统日志</div>
        <span style="color:var(--text-muted);font-size:13px;">共 ${total} 条记录</span>
      </div>

      <!-- 筛选 -->
      <div class="filter-bar">
        <select class="form-select" id="logTypeFilter" onchange="filterLogs()">
          <option value="">全部类型</option>
          <option value="operation">操作日志</option>
          <option value="auth">认证日志</option>
          <option value="system">系统事件</option>
        </select>
        <input class="form-input" id="logKeyword" placeholder="搜索操作详情..." oninput="filterLogs()" style="min-width:200px;">
      </div>

      <!-- 日志列表 -->
      <div class="table-wrapper">
        <table>
          <thead>
            <tr><th>时间</th><th>用户</th><th>类型</th><th>操作</th><th>详情</th></tr>
          </thead>
          <tbody id="logTableBody">
            ${logs.length === 0 ? '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">暂无日志记录</td></tr>' : ''}
            ${logs.map(log => `
              <tr>
                <td style="font-size:13px;font-family:var(--font-mono);">${esc(fmtTime(log.time))}</td>
                <td>
                  <span class="tag ${log.user === 'system' ? 'tag-medium' : 'tag-online'}">${esc(log.user)}</span>
                </td>
                <td><span style="color:var(--text-muted);">${typeMap[log.type] || log.type}</span></td>
                <td>${esc(log.action)}</td>
                <td style="font-size:13px;color:var(--text-secondary);max-width:300px;overflow:hidden;text-overflow:ellipsis;">${esc(log.detail)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <!-- 分页 -->
      ${pages > 1 ? `
        <div class="pagination">
          <button class="page-btn" onclick="goLogPage(${page - 1})" ${page <= 1 ? 'disabled style="opacity:0.4;cursor:not-allowed;"' : ''}>上一页</button>
          ${Array.from({length: pages}, (_, i) => i + 1).slice(Math.max(0, page-3), page+2).map(p =>
            `<button class="page-btn ${p === page ? 'active' : ''}" onclick="goLogPage(${p})">${p}</button>`
          ).join('')}
          <button class="page-btn" onclick="goLogPage(${page + 1})" ${page >= pages ? 'disabled style="opacity:0.4;cursor:not-allowed;"' : ''}>下一页</button>
          <span class="page-info">第 ${page}/${pages} 页</span>
        </div>
      ` : ''}
    </div>
  `;
}

window.filterLogs = async function() {
  const type = document.getElementById('logTypeFilter').value;
  const keyword = document.getElementById('logKeyword').value.trim().toLowerCase();

  // 客户端筛选（当前页）
  const allItems = _logsPageData?.items || [];
  let filtered = allItems;
  if (type) filtered = filtered.filter(l => l.type === type);
  if (keyword) {
    filtered = filtered.filter(l =>
      l.detail.toLowerCase().includes(keyword) ||
      l.action.toLowerCase().includes(keyword) ||
      l.user.toLowerCase().includes(keyword)
    );
  }

  const tbody = document.getElementById('logTableBody');
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">未找到匹配的日志</td></tr>';
    return;
  }

  const typeMap = { operation: '操作日志', auth: '认证日志', system: '系统事件' };
  tbody.innerHTML = filtered.map(log => `
    <tr>
      <td style="font-size:13px;font-family:var(--font-mono);">${esc(fmtTime(log.time))}</td>
      <td><span class="tag ${log.user === 'system' ? 'tag-medium' : 'tag-online'}">${esc(log.user)}</span></td>
      <td><span style="color:var(--text-muted);">${typeMap[log.type] || log.type}</span></td>
      <td>${esc(log.action)}</td>
      <td style="font-size:13px;color:var(--text-secondary);max-width:300px;overflow:hidden;text-overflow:ellipsis;">${esc(log.detail)}</td>
    </tr>
  `).join('');
};

window.goLogPage = async function(page) {
  if (page < 1) return;
  try {
    const data = await API.get(`/logs?page=${page}&size=50`);
    const container = document.getElementById('pageContent');
    renderLogs(container, data);
  } catch (err) {
    toast('加载失败: ' + err.message, 'error');
  }
};
