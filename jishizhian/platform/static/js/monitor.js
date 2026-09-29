/**
 * 实时监控 — 监控墙风格界面
 * 以大画幅摄像头预览图为特色，模拟真实监控中心
 */

const PREVIEW_MAP = {
  'CAM-001': 'corridor',
  'CAM-002': 'corridor2',
  'CAM-003': 'playground',
  'CAM-004': 'library',
  'CAM-005': 'canteen',
};

function getPreviewSrc(deviceId) {
  const key = PREVIEW_MAP[deviceId] || 'corridor';
  return `/static/img/preview_${key}.jpg`;
}

registerPage('monitor', async (container) => {
  container.innerHTML = '<div class="loading">加载中</div>';

  try {
    const [overview, devices] = await Promise.all([
      API.get('/monitor/overview'),
      API.get('/devices'),
    ]);
    renderMonitor(container, overview, devices);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-danger">加载失败: ${err.message}</div>`;
  }
});

function renderMonitor(container, overview, allDevices) {
  const onlineCount = overview.length;
  const totalCount = allDevices.length;
  const offlineCount = totalCount - onlineCount;
  const now = new Date().toLocaleString('zh-CN', { hour12: false });

  // 统计条
  container.innerHTML = `
    <div style="display:flex;gap:16px;margin-bottom:16px;flex-wrap:wrap;">
      <div style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:8px;padding:12px 24px;display:flex;align-items:center;gap:12px;">
        <span style="font-size:28px;font-weight:700;color:var(--accent-green);">${onlineCount}</span>
        <span style="font-size:13px;color:var(--text-secondary);">在线</span>
      </div>
      <div style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:8px;padding:12px 24px;display:flex;align-items:center;gap:12px;">
        <span style="font-size:28px;font-weight:700;color:var(--text-muted);">${offlineCount}</span>
        <span style="font-size:13px;color:var(--text-secondary);">离线</span>
      </div>
      <div style="flex:1;"></div>
      <div style="background:var(--bg-card);border:1px solid var(--border-color);border-radius:8px;padding:12px 24px;display:flex;align-items:center;gap:12px;">
        <span class="status-dot online" style="width:10px;height:10px;"></span>
        <span style="font-size:13px;color:var(--text-secondary);font-family:monospace;" id="monitorClock">${now}</span>
      </div>
    </div>

    <!-- 监控画面网格 -->
    <div id="monitorWall" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:16px;"></div>
  `;

  // 时钟更新
  setInterval(() => {
    const el = document.getElementById('monitorClock');
    if (el) el.textContent = new Date().toLocaleString('zh-CN', { hour12: false });
  }, 1000);

  const wall = document.getElementById('monitorWall');
  if (!wall) return;

  // 先排摄像头，再排音频/网关
  const cameras = overview.filter(d => d.type === 'camera');
  const others = overview.filter(d => d.type !== 'camera');

  [...cameras, ...others].forEach(d => {
    const card = document.createElement('div');
    card.style.cssText = `
      background:#000;border-radius:8px;overflow:hidden;
      cursor:pointer;position:relative;aspect-ratio:16/9;
      border:1px solid var(--border-color);
      transition:border-color 0.2s, transform 0.2s;
    `;
    card.onmouseenter = () => { card.style.borderColor = 'var(--accent-blue)'; card.style.transform = 'scale(1.01)'; };
    card.onmouseleave = () => { card.style.borderColor = 'var(--border-color)'; card.style.transform = 'scale(1)'; };
    card.onclick = () => showMonitorDetail(d.id);

    if (d.type === 'camera') {
      // 摄像头 — 显示实景图片
      const img = document.createElement('img');
      img.src = getPreviewSrc(d.id);
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
      img.onerror = function() {
        this.style.display = 'none';
        this.parentNode.style.background = 'linear-gradient(180deg,#0a1628,#000)';
      };
      card.appendChild(img);

      // CCTV 风格叠加层
      card.insertAdjacentHTML('beforeend', `
        <div style="position:absolute;top:0;left:0;right:0;padding:8px 12px;
                    background:linear-gradient(180deg,rgba(0,0,0,0.7),transparent);
                    display:flex;justify-content:space-between;align-items:center;">
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="status-dot online" style="width:8px;height:8px;flex-shrink:0;"></span>
            <span style="font-size:13px;font-weight:600;color:#fff;">${esc(d.name)}</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="width:6px;height:6px;border-radius:50%;background:#ff0000;animation:blink 1s infinite;"></span>
            <span style="font-size:11px;color:#ff4444;font-weight:600;">REC</span>
          </div>
        </div>
        <div style="position:absolute;bottom:0;left:0;right:0;padding:6px 12px;
                    background:linear-gradient(0deg,rgba(0,0,0,0.7),transparent);
                    display:flex;justify-content:space-between;">
          <span style="font-size:11px;color:#aaa;font-family:monospace;" class="live-time">${new Date().toLocaleString('zh-CN', { hour12: false })}</span>
          <span style="font-size:11px;color:#4CAF50;font-family:monospace;">● LIVE</span>
        </div>
        <div style="position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);opacity:0;transition:opacity 0.3s;
                    width:48px;height:48px;border-radius:50%;background:rgba(0,0,0,0.5);
                    display:flex;align-items:center;justify-content:center;
                    border:2px solid rgba(255,255,255,0.3);"
             class="play-btn">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z"/></svg>
        </div>
      `);
      // hover 显示播放按钮
      card.onmouseenter_orig = card.onmouseenter;
      card.onmouseenter = function(e) {
        card.style.borderColor = 'var(--accent-blue)';
        card.style.transform = 'scale(1.01)';
        const btn = card.querySelector('.play-btn');
        if (btn) btn.style.opacity = '1';
      };
      card.onmouseleave = function(e) {
        card.style.borderColor = 'var(--border-color)';
        card.style.transform = 'scale(1)';
        const btn = card.querySelector('.play-btn');
        if (btn) btn.style.opacity = '0';
      };
    } else if (d.type === 'audio') {
      card.style.display = 'flex';
      card.style.alignItems = 'center';
      card.style.justifyContent = 'center';
      card.style.background = 'linear-gradient(180deg,#0a1628,#051020)';
      card.innerHTML = `
        <div style="text-align:center;color:var(--text-muted);">
          <div style="font-size:40px;margin-bottom:8px;">🎤</div>
          <div style="font-size:14px;font-weight:600;color:var(--text-secondary);">${esc(d.name)}</div>
          <div style="font-size:12px;margin-top:4px;">📍 ${esc(d.location)}</div>
          <div style="margin-top:12px;display:flex;gap:4px;justify-content:center;">
            ${'▁▂▃▄▅▆▇▆▅▄▃▂▁'.split('').map(c =>
              `<span style="font-size:${10 + Math.random() * 16}px;color:var(--accent-cyan);">${c}</span>`
            ).join('')}
          </div>
        </div>
      `;
    } else {
      card.style.display = 'flex';
      card.style.alignItems = 'center';
      card.style.justifyContent = 'center';
      card.style.background = 'linear-gradient(180deg,#0a1628,#051020)';
      card.innerHTML = `
        <div style="text-align:center;color:var(--text-muted);">
          <div style="font-size:40px;margin-bottom:8px;">🔗</div>
          <div style="font-size:14px;font-weight:600;color:var(--text-secondary);">${esc(d.name)}</div>
          <div style="font-size:12px;margin-top:4px;">📍 ${esc(d.location)}</div>
          <div style="margin-top:8px;">
            <span class="tag tag-online">在线</span>
          </div>
        </div>
      `;
    }

    wall.appendChild(card);
  });

  // 添加 blink 动画
  if (!document.getElementById('monitorBlinkStyle')) {
    const style = document.createElement('style');
    style.id = 'monitorBlinkStyle';
    style.textContent = '@keyframes blink { 50% { opacity: 0; } }';
    document.head.appendChild(style);
  }
}

/* ===== 设备详情弹窗 ===== */

window.showMonitorDetail = async function(deviceId) {
  try {
    const [device, status] = await Promise.all([
      API.get(`/devices/${deviceId}`),
      API.get(`/devices/${deviceId}/status`),
    ]);

    const typeMap = { camera: '监控设备', audio: '音频设备', gateway: '网关' };

    openModal(`设备详情 — ${device.name}`, `
      ${device.type === 'camera' ? `
        <div style="border-radius:6px;overflow:hidden;margin-bottom:16px;background:#000;position:relative;aspect-ratio:16/9;">
          <img src="${getPreviewSrc(device.id)}" alt=""
               style="width:100%;height:100%;object-fit:cover;display:block;opacity:0.9;"
               onerror="this.style.display='none';this.parentNode.style.background='linear-gradient(180deg,#0a1628,#000)'">
          <div style="position:absolute;top:8px;left:10px;font-size:12px;font-weight:600;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,0.8);">
            ${esc(device.name)}
            <span style="color:#4CAF50;margin-left:6px;">● LIVE</span>
          </div>
          <div style="position:absolute;bottom:6px;left:10px;font-size:11px;color:#aaa;font-family:monospace;text-shadow:0 1px 4px rgba(0,0,0,0.8);">
            ${new Date().toLocaleString('zh-CN', { hour12: false })}
          </div>
          <div style="position:absolute;top:8px;right:10px;display:flex;align-items:center;gap:4px;">
            <span style="width:6px;height:6px;border-radius:50%;background:#ff0000;animation:blink 1s infinite;"></span>
            <span style="font-size:11px;color:#ff4444;font-weight:600;">REC</span>
          </div>
        </div>
      ` : ''}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="form-group"><label>设备 ID</label><div style="font-family:var(--font-mono);font-size:13px;">${esc(device.id)}</div></div>
        <div class="form-group"><label>类型</label><div>${typeMap[device.type] || device.type}</div></div>
        <div class="form-group"><label>IP 地址</label><div style="font-family:var(--font-mono);font-size:13px;">${esc(device.ip)}</div></div>
        <div class="form-group"><label>状态</label><div><span class="tag tag-${device.status}">${device.status === 'online' ? '在线' : '离线'}</span></div></div>
        <div class="form-group"><label>位置</label><div>${esc(device.location)}</div></div>
        <div class="form-group"><label>固件</label><div style="font-size:13px;">${esc(device.firmware)}</div></div>
      </div>
      <hr style="border-color:var(--border-color);margin:16px 0;">
      <div style="font-weight:600;margin-bottom:12px;">📊 实时状态</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">
        <div class="stat-card" style="padding:12px;"><div><div style="font-size:22px;font-weight:700;">${status.cpu_usage || '-'}%</div><div style="font-size:12px;color:var(--text-muted);">CPU</div></div></div>
        <div class="stat-card" style="padding:12px;"><div><div style="font-size:22px;font-weight:700;">${status.memory_usage || '-'}%</div><div style="font-size:12px;color:var(--text-muted);">内存</div></div></div>
        <div class="stat-card" style="padding:12px;"><div><div style="font-size:22px;font-weight:700;">${status.uptime_hours || '-'}h</div><div style="font-size:12px;color:var(--text-muted);">运行</div></div></div>
      </div>
    `, `
      <button class="btn btn-outline" onclick="closeModal()">关闭</button>
      <button class="btn btn-primary" onclick="toast('演示模式：实时画面全屏','info')">全屏查看</button>
    `);
  } catch (err) {
    toast('加载详情失败: ' + err.message, 'error');
  }
};
