/**
 * 录像查看 — 按设备/时间筛选播放列表
 */

// 设备 ID → 真实预览图的映射
const PREVIEW_MAP = {
  'CAM-001': 'corridor',
  'CAM-002': 'corridor2',
  'CAM-003': 'playground',
  'CAM-004': 'library',
  'CAM-005': 'canteen',
};

function getPreviewUrl(deviceId) {
  const key = PREVIEW_MAP[deviceId] || 'corridor';
  return `/static/img/preview_${key}.jpg`;
}

registerPage('videos', async (container) => {
  container.innerHTML = '<div class="loading">加载中</div>';

  try {
    const [videos, devices] = await Promise.all([
      API.get('/videos'),
      API.get('/devices?type=camera'),
    ]);
    renderVideos(container, videos, devices);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-danger">加载失败: ${err.message}</div>`;
  }
});

function renderVideos(container, videos, devices) {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title" style="margin:0;">🎥 录像查看</div>
        <span style="color:var(--text-muted);font-size:13px;">共 ${videos.length} 条录像</span>
      </div>

      <!-- 筛选 -->
      <div class="filter-bar">
        <select class="form-select" id="videoDeviceFilter" onchange="filterVideos()">
          <option value="">全部摄像头</option>
          ${devices.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('')}
        </select>
        <input class="form-input" type="date" id="videoDateFrom" onchange="filterVideos()" style="width:auto;">
        <input class="form-input" type="date" id="videoDateTo" onchange="filterVideos()" style="width:auto;">
      </div>

      <div id="videoList">
        ${videos.length === 0 ? '<div class="empty-state"><div class="empty-icon">🎥</div>暂无录像记录</div>' : ''}
        <div class="grid-2" id="videoGrid">
          ${videos.slice(0, 20).map(v => renderVideoCard(v)).join('')}
        </div>
        ${videos.length > 20 ? `<div style="text-align:center;margin-top:12px;"><span style="color:var(--text-muted);font-size:13px;">仅显示最近 20 条，共 ${videos.length} 条</span></div>` : ''}
      </div>
    </div>
  `;

  window._videosCache = videos;
}

function renderVideoCard(v) {
  const duration = v.duration_seconds || 0;
  const min = Math.floor(duration / 60);
  const sec = duration % 60;
  const typeLabel = v.type === 'scheduled' ? '定时录像' : v.type === 'alarm' ? '告警触发' : '手动录像';

  const imgUrl = getPreviewUrl(v.device_id);

  return `
    <div class="card" style="padding:0;overflow:hidden;cursor:pointer;" onclick="playVideo('${v.id}')">
      <div style="height:180px;position:relative;overflow:hidden;background:#000;">
        <img src="${imgUrl}" alt="监控预览"
          style="width:100%;height:100%;object-fit:cover;opacity:0.9;"
          onerror="this.style.display='none';this.parentNode.style.background='linear-gradient(180deg,#0a1628,#000)';">
        <!-- 播放按钮叠加 -->
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.15);transition:background 0.3s;"
             onmouseover="this.style.background='rgba(0,0,0,0.05)'"
             onmouseout="this.style.background='rgba(0,0,0,0.15)'">
          <div style="width:48px;height:48px;border-radius:50%;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;border:2px solid rgba(255,255,255,0.4);transition:all 0.2s;">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z"/></svg>
          </div>
        </div>
        <!-- 底部叠加信息 -->
        <span style="position:absolute;bottom:8px;left:8px;font-size:11px;background:rgba(0,0,0,0.8);padding:2px 8px;border-radius:3px;color:#aaa;">
          ${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}
        </span>
        <span style="position:absolute;bottom:8px;right:8px;font-size:11px;background:rgba(0,0,0,0.8);padding:2px 8px;border-radius:3px;color:#aaa;">
          ${v.size_mb || '-'} MB
        </span>
        <span style="position:absolute;top:8px;right:8px;font-size:10px;background:rgba(255,0,0,0.8);padding:2px 6px;border-radius:3px;color:#fff;">
          REC
        </span>
      </div>
      <div style="padding:12px;">
        <div style="font-weight:600;margin-bottom:4px;">${esc(v.device_name)}</div>
        <div style="font-size:12px;color:var(--text-secondary);display:flex;justify-content:space-between;">
          <span>📍 ${esc(v.location || '-')}</span>
          <span>${esc(fmtTime(v.recorded_at))}</span>
        </div>
        <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">
          ${typeLabel}
        </div>
      </div>
    </div>
  `;
}

// ── 点击播放录像 ──────────────────────────────────────────────────────

window.playVideo = function(videoId) {
  // 从缓存找录像数据
  const videos = window._videosCache || [];
  const v = videos.find(x => x.id === videoId) || {};
  const imgUrl = v.device_id ? getPreviewUrl(v.device_id) : '/static/img/preview_corridor.jpg';

  const duration = v.duration_seconds || 0;
  const min = Math.floor(duration / 60);
  const sec = duration % 60;
  const typeLabel = v.type === 'scheduled' ? '定时录像' : v.type === 'alarm' ? '告警触发' : '手动录像';

  openModal('🎥 录像回放', `
    <div style="border-radius:4px;overflow:hidden;margin-bottom:16px;background:#000;position:relative;">
      <img src="${imgUrl}" alt=""
           style="width:100%;height:auto;min-height:240px;max-height:360px;object-fit:cover;display:block;opacity:0.8;"
           onerror="this.style.display='none'">
      <!-- 播放状态叠加 -->
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,0.3);">
        <div style="width:64px;height:64px;border-radius:50%;background:rgba(74,158,255,0.8);display:flex;align-items:center;justify-content:center;margin-bottom:8px;">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z"/></svg>
        </div>
        <div style="font-size:13px;color:#fff;background:rgba(0,0,0,0.6);padding:4px 12px;border-radius:4px;font-family:monospace;">
          点击播放 · ${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}
        </div>
      </div>
      <!-- 进度条模拟 -->
      <div style="position:absolute;bottom:0;left:0;right:0;height:4px;background:rgba(255,255,255,0.2);">
        <div style="width:35%;height:100%;background:var(--accent-blue);"></div>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
      <div class="form-group"><label>设备</label><div>${esc(v.device_name || '-')}</div></div>
      <div class="form-group"><label>时间</label><div>${esc(fmtTime(v.recorded_at))}</div></div>
      <div class="form-group"><label>位置</label><div>${esc(v.location || '-')}</div></div>
      <div class="form-group"><label>类型</label><div>${typeLabel}</div></div>
      <div class="form-group"><label>时长</label><div>${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}</div></div>
      <div class="form-group"><label>文件大小</label><div>${v.size_mb || '-'} MB</div></div>
    </div>
  `, `
    <button class="btn btn-outline" onclick="closeModal()">关闭</button>
    <button class="btn btn-primary" onclick="toast('演示模式：模拟播放中...','info')">
      ▶ 播放
    </button>
  `);
};

window.filterVideos = function() {
  const deviceId = document.getElementById('videoDeviceFilter').value;
  const dateFrom = document.getElementById('videoDateFrom').value;
  const dateTo = document.getElementById('videoDateTo').value;

  let filtered = window._videosCache || [];
  if (deviceId) filtered = filtered.filter(v => v.device_id === deviceId);
  if (dateFrom) filtered = filtered.filter(v => v.recorded_at >= dateFrom);
  if (dateTo) filtered = filtered.filter(v => v.recorded_at <= dateTo + ' 23:59:59');

  const grid = document.getElementById('videoGrid');
  if (grid) {
    if (filtered.length === 0) {
      grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1;"><div class="empty-icon">🎥</div>未找到匹配的录像</div>';
    } else {
      grid.innerHTML = filtered.slice(0, 20).map(v => renderVideoCard(v)).join('');
    }
  }
};
