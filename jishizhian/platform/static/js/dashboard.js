/**
 * 仪表盘 — 平台概览
 */

registerPage('dashboard', async (container) => {
  container.innerHTML = '<div class="loading">加载中</div>';

  try {
    const stats = await API.get('/dashboard/stats');
    renderDashboard(container, stats);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-danger">加载失败: ${err.message}</div>`;
  }
});

function renderDashboard(container, stats) {
  const d = stats.devices || {};
  const a = stats.alarms || {};

  container.innerHTML = `
    <!-- 统计卡片 -->
    <div class="grid-4">
      <div class="stat-card">
        <div class="stat-icon" style="background:rgba(74,158,255,0.15);">📡</div>
        <div>
          <div class="stat-value">${d.total || 0}</div>
          <div class="stat-label">设备总数</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">
            <span style="color:var(--accent-green);">● ${d.online || 0} 在线</span>
            <span style="color:var(--text-muted);margin-left:8px;">○ ${d.offline || 0} 离线</span>
          </div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:rgba(76,175,80,0.15);">🔔</div>
        <div>
          <div class="stat-value">${a.today || 0}</div>
          <div class="stat-label">今日告警</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">
            ${a.unconfirmed || 0} 条待处理
          </div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon stat-icon-model" aria-hidden="true"></div>
        <div>
          <div class="stat-value">${Object.keys(stats.models || {}).length}</div>
          <div class="stat-label">AI 模型</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">
            ${Object.values(stats.models || {}).filter(Boolean).length} 个可用
          </div>
        </div>
      </div>
      <div class="stat-card">
        <div class="stat-icon" style="background:rgba(0,188,212,0.15);">📹</div>
        <div>
          <div class="stat-value">${(d.by_type && d.by_type.camera) || 0}</div>
          <div class="stat-label">监控摄像头</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">
            在线率 ${d.online_rate || 0}%
          </div>
        </div>
      </div>
    </div>

    <div class="grid-2" style="margin-top:8px;">
      <!-- 设备分类 -->
      <div class="card">
        <div class="card-title">📊 设备类型分布</div>
        <div style="display:flex;gap:24px;padding:12px 0;">
          ${renderDeviceTypeChart(d.by_type || {}, d.total || 0)}
        </div>
      </div>

      <!-- 在线率 -->
      <div class="card">
        <div class="card-title">📈 设备在线率</div>
        <div style="display:flex;align-items:center;gap:24px;padding:12px 0;">
          ${renderDonutChart(d.online_rate || 0)}
          <div>
            <div style="margin-bottom:8px;">
              <span style="color:var(--accent-green);">●</span> 在线: ${d.online || 0}
            </div>
            <div style="margin-bottom:8px;">
              <span style="color:var(--text-muted);">●</span> 离线: ${d.offline || 0}
            </div>
            <div>
              <span style="color:var(--accent-blue);">●</span> 总计: ${d.total || 0}
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 最近告警 -->
    <div class="card">
      <div class="card-header">
        <div class="card-title" style="margin:0;">🔔 最近告警</div>
        <button class="btn btn-sm btn-outline" onclick="navigateTo('alarms')">查看全部 →</button>
      </div>
      ${renderRecentAlarms(stats.recent_alarms || [])}
    </div>

    <!-- 快捷入口 -->
    <div class="card">
      <div class="card-title">🚀 快捷操作</div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;">
        <button class="btn btn-primary" onclick="navigateTo('devices')">📡 设备管理</button>
        <button class="btn btn-outline" onclick="navigateTo('monitor')">📹 实时监控</button>
        <button class="btn btn-outline" onclick="navigateTo('alarms')">🔔 告警管理</button>
        <button class="btn btn-outline" onclick="navigateTo('ai-models')">查看模型</button>
      </div>
    </div>
  `;
}

function renderDeviceTypeChart(byType, total) {
  const colors = { camera: '#4A9EFF', audio: '#FF9800', gateway: '#4CAF50' };
  const labels = { camera: '监控设备', audio: '音频设备', gateway: '网关' };
  let html = '';
  for (const [type, count] of Object.entries(byType)) {
    const pct = total ? (count / total * 100).toFixed(0) : 0;
    const color = colors[type] || '#8899b0';
    html += `
      <div style="text-align:center;flex:1;">
        <div style="font-size:32px;font-weight:700;color:${color};">${pct}%</div>
        <div style="font-size:13px;color:var(--text-secondary);">${labels[type] || type}</div>
        <div style="font-size:12px;color:var(--text-muted);">${count} 台</div>
      </div>
    `;
  }
  return html;
}

function renderDonutChart(pct) {
  const r = 36;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct / 100);
  return `
    <div class="donut" style="flex-shrink:0;">
      <svg width="100" height="100">
        <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--border-color)" stroke-width="8"/>
        <circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--accent-green)" stroke-width="8"
          stroke-dasharray="${circ}" stroke-dashoffset="${offset}" stroke-linecap="round"/>
      </svg>
      <div class="donut-text">${pct}%</div>
    </div>
  `;
}

function renderRecentAlarms(alarms) {
  if (!alarms.length) {
    return '<div class="empty-state"><div class="empty-icon">✅</div>暂无告警</div>';
  }
  let html = '<table><thead><tr><th>时间</th><th>设备</th><th>级别</th><th>类型</th><th>描述</th><th>状态</th></tr></thead><tbody>';
  for (const a of alarms) {
    html += `
      <tr>
        <td>${esc(fmtTime(a.created_at))}</td>
        <td>${esc(a.device_name || '-')}</td>
        <td><span class="tag tag-${a.level}">${a.level === 'high' ? '高' : a.level === 'medium' ? '中' : '低'}</span></td>
        <td>${esc(a.type || '-')}</td>
        <td>${esc(a.description || '-')}</td>
        <td><span class="tag tag-${a.status}">${a.status === 'unconfirmed' ? '未确认' : a.status === 'confirmed' ? '已确认' : '已处理'}</span></td>
      </tr>
    `;
  }
  html += '</tbody></table>';
  return html;
}
