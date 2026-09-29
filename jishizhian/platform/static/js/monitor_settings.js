/**
 * 监控设置 — 管理监控设备的连接配置
 * 支持新增、编辑、删除监控连接，连接后可通过 MJPEG 实时播放监控画面
 */

registerPage('monitor-settings', async (container) => {
  container.innerHTML = '<div class="loading">加载中</div>';
  try {
    const settings = await API.get('/monitor/settings');
    renderSettingsPage(container, settings);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-danger">加载失败: ${err.message}</div>`;
  }
});

/* ===== 主页面渲染 ===== */

function renderSettingsPage(container, settings) {
  container.innerHTML = `
    <div class="card" style="margin-bottom:16px;border-color:var(--accent-green);padding:12px 20px;">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <span style="font-size:15px;font-weight:600;">📷 本地摄像头</span>
        <button class="btn btn-sm btn-success" onclick="testLocalWebcam()">▶ 打开</button>
        <button class="btn btn-sm btn-outline" onclick="testTestCard()">▶ 合成测试画面</button>
        <span style="font-size:13px;color:var(--text-muted);">测试接入的 USB 摄像头</span>
        <div style="flex:1;"></div>
        <span style="font-size:12px;color:var(--text-muted);" id="webcamStatus"></span>
      </div>
      <div id="webcamArea" style="margin-top:8px;display:none;"></div>
    </div>

    <div class="card" style="margin-bottom:16px;">
      <div class="card-header">
        <div class="card-title" style="margin-bottom:0;">⚙️ 监控连接设置</div>
        <button class="btn btn-primary" onclick="showAddSettingForm()">
          <span style="font-size:16px;">+</span> 新增连接
        </button>
      </div>
      <p style="color:var(--text-secondary);font-size:13px;margin-bottom:0;">
        配置监控设备的连接信息（IP、端口、流类型、账号密码），连接后即可实时播放监控画面。
      </p>
    </div>
    <div id="settingsList">
      ${settings.length === 0 ? `
        <div class="empty-state">
          <div class="empty-icon">📹</div>
          <div>暂无监控连接配置</div>
          <p style="margin-top:8px;font-size:13px;">点击上方「新增连接」添加您的第一个监控设备</p>
        </div>
      ` : renderSettingsTable(settings)}
    </div>
    <!-- 播放器区域 -->
    <div id="playerArea"></div>
  `;
}

function renderSettingsTable(settings) {
  const streamTypeLabels = {
    rtsp: 'RTSP', rtmp: 'RTMP', hls: 'HLS',
    'http-flv': 'HTTP-FLV', 'ws': 'WebSocket',
  };

  return `
    <div class="table-wrapper">
      <table>
        <thead>
          <tr>
            <th>名称</th>
            <th>IP 地址</th>
            <th>流类型</th>
            <th>端口</th>
            <th>账号</th>
            <th>状态</th>
            <th style="text-align:center;">操作</th>
          </tr>
        </thead>
        <tbody>
          ${settings.map(s => `
            <tr>
              <td><strong>${esc(s.name)}</strong></td>
              <td style="font-family:var(--font-mono);font-size:13px;">${esc(s.ip)}</td>
              <td><span class="tag" style="background:rgba(74,158,255,0.1);color:var(--accent-blue);">${streamTypeLabels[s.stream_type] || s.stream_type.toUpperCase()}</span></td>
              <td style="font-family:var(--font-mono);font-size:13px;">${s.port}</td>
              <td style="font-family:var(--font-mono);font-size:13px;">${esc(s.username) || '-'}</td>
              <td>${statusTag(s.status)}</td>
              <td style="text-align:center;">
                <div class="btn-group" style="justify-content:center;">
                  <button class="btn btn-sm btn-outline" onclick="connectAndPlay('${s.id}')" title="连接播放">
                    ▶ 播放
                  </button>
                  <button class="btn btn-sm btn-outline" onclick="showEditSettingForm('${s.id}')" title="编辑">
                    ✏️
                  </button>
                  <button class="btn btn-sm btn-outline" onclick="confirmDeleteSetting('${s.id}','${esc(s.name)}')" title="删除" style="color:var(--accent-red);">
                    🗑️
                  </button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

function statusTag(status) {
  const map = {
    connected: ['tag-online', '已连接'],
    disconnected: ['tag-offline', '未连接'],
    error: ['tag-error', '错误'],
  };
  const [cls, label] = map[status] || ['tag-offline', '未知'];
  return `<span class="tag ${cls}">${label}</span>`;
}

/* ===== 新增 / 编辑表单 ===== */

function showAddSettingForm() {
  openModal('新增监控连接', `
    <div style="display:grid;gap:16px;">
      <div class="form-group">
        <label>名称 <span style="color:var(--accent-red);">*</span></label>
        <input class="form-input" id="msName" placeholder="例：教学楼A区正门摄像头">
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>IP 地址</label>
          <input class="form-input" id="msIp" placeholder="填视频流地址时可不填">
        </div>
        <div class="form-group">
          <label>端口</label>
          <input class="form-input" id="msPort" type="number" value="554" placeholder="554">
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>流类型</label>
          <select class="form-select" id="msStreamType">
            <option value="rtsp">RTSP</option>
            <option value="rtmp">RTMP</option>
            <option value="hls">HLS</option>
            <option value="http-flv">HTTP-FLV</option>
            <option value="ws">WebSocket</option>
          </select>
        </div>
        <div class="form-group">
          <label>账号</label>
          <input class="form-input" id="msUsername" placeholder="admin">
        </div>
      </div>
      <div class="form-group">
        <label>密码</label>
        <input class="form-input" id="msPassword" type="password" placeholder="输入密码">
      </div>
      <div class="form-group">
        <label>视频流地址 <span style="color:var(--text-muted);font-size:12px;">（可选，填此字段后忽略上方 IP/端口/流类型）</span></label>
        <input class="form-input" id="msStreamUrl" placeholder="rtsp://账号:密码@IP:554/路径/stream">
      </div>
    </div>
  `, `
    <button class="btn btn-outline" onclick="closeModal()">取消</button>
    <button class="btn btn-primary" onclick="saveNewSetting()">保存</button>
  `);
}

function showEditSettingForm(id) {
  const settings = document.querySelector('#settingsList table');
  if (!settings) return;

  API.get(`/monitor/settings/${id}`).then(setting => {
    openModal('编辑监控连接', `
      <div style="display:grid;gap:16px;">
        <div class="form-group">
          <label>名称 <span style="color:var(--accent-red);">*</span></label>
          <input class="form-input" id="msName" value="${esc(setting.name)}">
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>IP 地址 <span style="color:var(--accent-red);">*</span></label>
            <input class="form-input" id="msIp" value="${esc(setting.ip)}">
          </div>
          <div class="form-group">
            <label>端口</label>
            <input class="form-input" id="msPort" type="number" value="${setting.port}">
          </div>
        </div>
        <div class="form-row">
          <div class="form-group">
            <label>流类型</label>
            <select class="form-select" id="msStreamType">
              <option value="rtsp" ${setting.stream_type === 'rtsp' ? 'selected' : ''}>RTSP</option>
              <option value="rtmp" ${setting.stream_type === 'rtmp' ? 'selected' : ''}>RTMP</option>
              <option value="hls" ${setting.stream_type === 'hls' ? 'selected' : ''}>HLS</option>
              <option value="http-flv" ${setting.stream_type === 'http-flv' ? 'selected' : ''}>HTTP-FLV</option>
              <option value="ws" ${setting.stream_type === 'ws' ? 'selected' : ''}>WebSocket</option>
            </select>
          </div>
          <div class="form-group">
            <label>账号</label>
            <input class="form-input" id="msUsername" value="${esc(setting.username || '')}">
          </div>
        </div>
        <div class="form-group">
          <label>密码 <span style="color:var(--text-muted);font-size:12px;">（留空不修改）</span></label>
          <input class="form-input" id="msPassword" type="password" placeholder="输入新密码">
        </div>
        <div class="form-group">
          <label>视频流地址 <span style="color:var(--text-muted);font-size:12px;">（可选，填此字段后忽略上方 IP/端口/流类型）</span></label>
          <input class="form-input" id="msStreamUrl" placeholder="rtsp://..." value="${esc(setting.stream_url || '')}">
        </div>
      </div>
    `, `
      <button class="btn btn-outline" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="saveEditSetting('${id}')">保存</button>
    `);
  }).catch(err => {
    toast('加载设置失败: ' + err.message, 'error');
  });
}

/* ===== 保存操作 ===== */

function getFormData() {
  return {
    name: document.getElementById('msName').value.trim(),
    ip: document.getElementById('msIp').value.trim(),
    port: parseInt(document.getElementById('msPort').value) || 554,
    stream_type: document.getElementById('msStreamType').value,
    username: document.getElementById('msUsername').value.trim(),
    password: document.getElementById('msPassword').value.trim(),
    stream_url: document.getElementById('msStreamUrl').value.trim(),
  };
}

async function saveNewSetting() {
  const data = getFormData();
  if (!data.name) { toast('请输入名称', 'error'); return; }
  if (!data.ip && !data.stream_url) { toast('IP地址或视频流地址必须填一个', 'error'); return; }
  // 如果填了 stream_url，IP 用占位
  if (!data.ip && data.stream_url) data.ip = '0.0.0.0';

  try {
    await API.post('/monitor/settings', data);
    closeModal();
    toast('监控连接已添加', 'success');
    const container = document.getElementById('pageContent');
    const settings = await API.get('/monitor/settings');
    renderSettingsPage(container, settings);
  } catch (err) {
    toast('添加失败: ' + err.message, 'error');
  }
}

async function saveEditSetting(id) {
  const data = getFormData();
  if (!data.name) { toast('请输入名称', 'error'); return; }
  if (!data.ip && !data.stream_url) { toast('IP地址或视频流地址必须填一个', 'error'); return; }
  if (!data.ip && data.stream_url) data.ip = '0.0.0.0';
  if (!data.password) delete data.password;

  try {
    await API.put(`/monitor/settings/${id}`, data);
    closeModal();
    toast('监控连接已更新', 'success');
    const container = document.getElementById('pageContent');
    const settings = await API.get('/monitor/settings');
    renderSettingsPage(container, settings);
  } catch (err) {
    toast('更新失败: ' + err.message, 'error');
  }
}

/* ===== 删除确认 ===== */

async function confirmDeleteSetting(id, name) {
  openModal('确认删除', `
    <p>确定要删除监控连接 <strong>${esc(name)}</strong> 吗？</p>
    <p style="color:var(--text-muted);font-size:13px;margin-top:8px;">此操作不可恢复。</p>
  `, `
    <button class="btn btn-outline" onclick="closeModal()">取消</button>
    <button class="btn btn-danger" onclick="doDeleteSetting('${id}')">删除</button>
  `);
}

async function doDeleteSetting(id) {
  try {
    await API.del(`/monitor/settings/${id}`);
    closeModal();
    toast('监控连接已删除', 'success');
    const container = document.getElementById('pageContent');
    const settings = await API.get('/monitor/settings');
    renderSettingsPage(container, settings);
  } catch (err) {
    toast('删除失败: ' + err.message, 'error');
  }
}

/* ===== 连接播放（真实 MJPEG 流） ===== */

async function connectAndPlay(id) {
  try {
    toast('正在连接监控设备，启动拉流...', 'info');

    const result = await API.post(`/monitor/settings/${id}/connect`, {});

    // 刷新列表状态
    const container = document.getElementById('pageContent');
    const settings = await API.get('/monitor/settings');
    renderSettingsPage(container, settings);

    if (result.ok) {
      toast(`连接成功: ${result.device_name}`, 'success');
      showPlayer({ ...result, setting_id: id });
    } else {
      // 连接失败 — 在播放器区域显示详细错误
      const playerArea = document.getElementById('playerArea');
      if (playerArea) {
        playerArea.innerHTML = renderConnectError(result.message || '连接失败', id);
      }
      toast('连接失败', 'error');
    }
  } catch (err) {
    const playerArea = document.getElementById('playerArea');
    if (playerArea) {
      playerArea.innerHTML = renderConnectError(err.message, id);
    }
    toast('连接失败: ' + err.message, 'error');
  }
}

/** 连接失败时显示详细错误信息和排查步骤 */
function renderConnectError(msg, settingId) {
  return `
    <div class="card" style="margin-top:16px;border-color:var(--accent-red);">
      <div class="card-header">
        <div class="card-title" style="margin-bottom:0;color:var(--accent-red);">❌ 连接失败</div>
        <div class="btn-group">
          <button class="btn btn-sm btn-outline" onclick="connectAndPlay('${settingId}')">🔄 重试</button>
          <button class="btn btn-sm btn-outline" onclick="document.getElementById('playerArea').innerHTML=''">✕ 关闭</button>
        </div>
      </div>
      <div style="background:rgba(244,67,54,0.05);border:1px solid rgba(244,67,54,0.2);border-radius:6px;padding:16px;">
        <div style="font-size:13px;color:var(--text-secondary);margin-bottom:12px;font-family:var(--font-mono);background:rgba(0,0,0,0.3);padding:12px;border-radius:4px;white-space:pre-wrap;word-break:break-all;">
          ${esc(msg)}
        </div>
        <div style="font-size:13px;color:var(--text-muted);">
          <p style="margin-bottom:6px;"><strong>排查步骤：</strong></p>
          <ol style="padding-left:20px;line-height:1.8;">
            <li>先用 VLC 验证地址能否播放：
              <code style="background:rgba(0,0,0,0.3);padding:2px 6px;border-radius:3px;font-size:12px;">媒体 → 打开网络串流 → 粘贴地址</code>
            </li>
            <li>确认摄像头已接入网络，IP 地址可达（ping 测试）</li>
            <li>RTSP 端口是否正确（默认 554）</li>
            <li>账号密码是否有特殊字符</li>
          </ol>
        </div>
      </div>
    </div>
  `;
}

/* ===== 播放器界面（MJPEG 实时流） ===== */

function showPlayer(data) {
  const playerArea = document.getElementById('playerArea');
  if (!playerArea) return;

  const mjpegUrl = data.mjpeg_url || '';

  playerArea.innerHTML = `
    <div class="card" style="margin-top:16px;border-color:var(--accent-blue);">
      <div class="card-header">
        <div class="card-title" style="margin-bottom:0;">
          ▶ 实时播放 — ${esc(data.device_name)}
          <span class="status-dot online" style="width:8px;height:8px;margin-left:8px;"></span>
          <span style="font-size:13px;color:var(--accent-green);font-weight:400;">LIVE</span>
        </div>
        <div class="btn-group">
          <button class="btn btn-sm btn-warning" onclick="disconnectStream()" title="断开连接">
            ⏹ 断开
          </button>
          <button class="btn btn-sm btn-outline" onclick="closePlayer()">
            ✕ 关闭
          </button>
        </div>
      </div>
      <!-- 播放画面 -->
      <div style="position:relative;background:#000;border-radius:6px;overflow:hidden;aspect-ratio:16/9;min-height:240px;">
        <div id="livePreview" style="width:100%;height:100%;background:#000;display:flex;align-items:center;justify-content:center;">
          ${mjpegUrl ? `
            <img id="msLiveImg" src="${esc(mjpegUrl)}" style="width:100%;height:100%;object-fit:contain;display:block;"
                 onerror="handleImgError(this)"
                 onload="handleImgLoad(this)">
          ` : `
            <div style="color:var(--text-muted);text-align:center;">
              <div style="font-size:40px;margin-bottom:8px;">📹</div>
              <div>画面加载中...</div>
            </div>
          `}
          <!-- HUD 叠加层 -->
          <div style="position:absolute;top:0;left:0;right:0;padding:8px 12px;background:linear-gradient(180deg,rgba(0,0,0,0.6),transparent);display:flex;justify-content:space-between;align-items:center;z-index:2;pointer-events:none;">
            <div style="display:flex;align-items:center;gap:6px;">
              <span class="status-dot online" style="width:8px;height:8px;"></span>
              <span style="font-size:13px;font-weight:600;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,0.8);">${esc(data.device_name)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="width:6px;height:6px;border-radius:50%;background:#ff0000;animation:ms_blink 1s infinite;"></span>
              <span style="font-size:11px;color:#ff4444;font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,0.8);">REC</span>
            </div>
          </div>
          <div style="position:absolute;bottom:0;left:0;right:0;padding:6px 12px;background:linear-gradient(0deg,rgba(0,0,0,0.6),transparent);display:flex;justify-content:space-between;z-index:2;pointer-events:none;">
            <span style="font-size:11px;color:#aaa;font-family:monospace;" id="msLiveTime">${new Date().toLocaleString('zh-CN', { hour12: false })}</span>
            <span style="font-size:11px;color:#4CAF50;font-family:monospace;text-shadow:0 1px 3px rgba(0,0,0,0.8);">● LIVE</span>
          </div>
        </div>
      </div>

      <!-- 流信息 -->
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-top:12px;">
        <div class="stat-card" style="padding:12px;">
          <div>
            <div style="font-size:22px;font-weight:700;color:var(--accent-green);">${mjpegUrl ? 'MJPEG' : '-'}</div>
            <div style="font-size:12px;color:var(--text-muted);">播放方式</div>
          </div>
        </div>
        <div class="stat-card" style="padding:12px;">
          <div>
            <div style="font-size:22px;font-weight:700;color:var(--accent-blue);" id="streamResolution">加载中...</div>
            <div style="font-size:12px;color:var(--text-muted);">分辨率</div>
          </div>
        </div>
        <div class="stat-card" style="padding:12px;">
          <div>
            <div style="font-size:22px;font-weight:700;color:var(--accent-cyan);" id="streamStatus">● 在线</div>
            <div style="font-size:12px;color:var(--text-muted);">状态</div>
          </div>
        </div>
      </div>

      <!-- 智能分析工具栏 -->
      <div style="margin-top:12px;padding:12px;background:var(--bg-card);border:1px solid var(--border-color);border-radius:var(--radius);">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
          <span class="analysis-mark" aria-hidden="true"></span>
          <span style="font-weight:600;">智能分析</span>
          <span style="font-size:12px;color:var(--text-muted);">对接小程序推理引擎（端口 5003）</span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn btn-sm btn-outline" onclick="aiAnalyzeText()" style="border-color:var(--accent-purple);color:var(--accent-purple);">
            📝 文本检测
          </button>
          <button class="btn btn-sm btn-outline" onclick="aiAnalyzeScene()" style="border-color:var(--accent-cyan);color:var(--accent-cyan);">
            🏙️ 场景分析
          </button>
          <button class="btn btn-sm btn-outline" onclick="aiAnalyzeFace()" style="border-color:var(--accent-orange);color:var(--accent-orange);">
            👤 人脸识别
          </button>
          <button class="btn btn-sm btn-outline" onclick="aiCheckBackend()" title="检查 AI 推理后端连接状态">
            检查服务
          </button>
        </div>
        <div id="aiResultArea" style="margin-top:10px;display:none;"></div>
      </div>
    </div>
  `;

  // 时钟更新
  const timeEl = document.getElementById('msLiveTime');
  if (window._msClockInterval) clearInterval(window._msClockInterval);
  if (timeEl) {
    window._msClockInterval = setInterval(() => {
      timeEl.textContent = new Date().toLocaleString('zh-CN', { hour12: false });
    }, 1000);
  }

  // blink 动画
  if (!document.getElementById('msBlinkStyle')) {
    const style = document.createElement('style');
    style.id = 'msBlinkStyle';
    style.textContent = '@keyframes ms_blink { 50% { opacity: 0; } }';
    document.head.appendChild(style);
  }

  // 记录当前 setting_id 用于断开
  window._currentStreamId = data.setting_id;
}

/* ---- MJPEG 图片事件 ---- */

function handleImgLoad(img) {
  const resEl = document.getElementById('streamResolution');
  if (resEl && img.naturalWidth && img.naturalHeight) {
    resEl.textContent = `${img.naturalWidth}×${img.naturalHeight}`;
  }
}

function handleImgError(img) {
  img.style.display = 'none';
  const preview = document.getElementById('livePreview');
  if (preview) {
    preview.innerHTML = `
      <div style="color:var(--text-muted);text-align:center;padding:20px;">
        <div style="font-size:48px;margin-bottom:12px;">📹</div>
        <div style="font-size:16px;font-weight:600;color:var(--text-secondary);margin-bottom:8px;">无法显示画面</div>
        <div style="font-size:13px;text-align:left;display:inline-block;">
          <p style="margin-bottom:6px;">请检查摄像头配置：</p>
          <ul style="list-style:none;padding:0;">
            <li>✅ 摄像头 IP 地址是否正确</li>
            <li>✅ 端口号是否正确（RTSP 默认 554）</li>
            <li>✅ 账号密码是否正确</li>
            <li>✅ 摄像头是否已接入网络</li>
          </ul>
          <p style="margin-top:10px;color:var(--accent-orange);">
            💡 建议先用 VLC 验证 rtsp:// 地址能否播放
          </p>
        </div>
      </div>
    `;
  }
  const statusEl = document.getElementById('streamStatus');
  if (statusEl) statusEl.textContent = '✕ 断开';
}

/* ---- 关闭 / 断开 ---- */

async function closePlayer() {
  document.getElementById('playerArea').innerHTML = '';
}

async function disconnectStream() {
  const id = window._currentStreamId;
  if (!id) { closePlayer(); return; }
  try {
    await API.post(`/monitor/settings/${id}/disconnect`, {});
    toast('已断开连接', 'info');
  } catch (err) { /* ignore */ }
  closePlayer();
  // 刷新列表状态
  const container = document.getElementById('pageContent');
  const settings = await API.get('/monitor/settings');
  renderSettingsPage(container, settings);
}

/* ===== AI 分析功能 ===== */

function showAiResult(html, isError = false) {
  const area = document.getElementById('aiResultArea');
  if (!area) return;
  area.style.display = 'block';
  area.innerHTML = `
    <div style="padding:12px;background:${isError ? 'rgba(244,67,54,0.05)' : 'rgba(74,158,255,0.05)'};border:1px solid ${isError ? 'rgba(244,67,54,0.2)' : 'rgba(74,158,255,0.2)'};border-radius:var(--radius-sm);">
      <div style="display:flex;justify-content:space-between;align-items:start;">
        <div style="flex:1;">${html}</div>
        <button onclick="document.getElementById('aiResultArea').style.display='none'" style="background:none;border:none;color:var(--text-muted);cursor:pointer;font-size:16px;">✕</button>
      </div>
    </div>
  `;
}

function showAiLoading(msg) {
  const area = document.getElementById('aiResultArea');
  if (!area) return;
  area.style.display = 'block';
  area.innerHTML = `
    <div style="padding:12px;background:rgba(74,158,255,0.05);border:1px solid rgba(74,158,255,0.2);border-radius:var(--radius-sm);color:var(--text-secondary);font-size:13px;">
      ⏳ ${msg}...
    </div>
  `;
}

/** 文本检测 — 调用小程序后端的文本霸凌检测 */
async function aiAnalyzeText() {
  const text = prompt('请输入要检测的文本内容：');
  if (!text || !text.trim()) return;

  showAiLoading('正在进行文本霸凌检测');
  try {
    const res = await API.post('/ai-backend/analyze/text', { content: text.trim() });
    if (res.error) {
      showAiResult(`<div style="color:var(--accent-red);font-weight:600;">❌ ${esc(res.error)}</div>`, true);
      return;
    }
    const risk = res.riskScore !== undefined ? (res.riskScore * 100).toFixed(0) : '--';
    const level = risk > 70 ? '高危' : risk > 40 ? '中危' : risk > 10 ? '低危' : '安全';
    const levelColor = risk > 70 ? 'var(--accent-red)' : risk > 40 ? 'var(--accent-orange)' : risk > 10 ? '#ffd700' : 'var(--accent-green)';
    showAiResult(`
      <div style="font-weight:600;margin-bottom:8px;">📝 文本检测结果</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;">
        <div><span style="color:var(--text-muted);">风险等级</span> <span style="color:${levelColor};font-weight:600;">${level}（${risk}分）</span></div>
        <div><span style="color:var(--text-muted);">模型</span> ${esc(res.model || '-')}</div>
      </div>
      <div style="margin-top:8px;padding:8px;background:rgba(0,0,0,0.2);border-radius:4px;font-size:13px;color:var(--text-secondary);">
        <div style="color:var(--text-muted);margin-bottom:4px;">检测结果：</div>
        ${esc(res.result || '--')}
      </div>
      ${res.matchedKeywords && res.matchedKeywords.length ? `
        <div style="margin-top:8px;">
          <span style="color:var(--text-muted);font-size:13px;">命中关键词：</span>
          ${res.matchedKeywords.map(k => `<span class="tag tag-high" style="margin:2px;">${esc(k)}</span>`).join('')}
        </div>
      ` : ''}
      <div style="margin-top:8px;font-size:11px;color:var(--text-muted);">${esc(res.note || '')}</div>
    `);
  } catch (err) {
    showAiResult(`<div style="color:var(--accent-red);">❌ 调用失败: ${esc(err.message)}</div>`, true);
  }
}

/** 从当前 MJPEG 画面截取帧（通过 Canvas 绘制 img） */
function captureFrameFromImg() {
  return new Promise((resolve, reject) => {
    const img = document.getElementById('msLiveImg');
    if (!img || img.naturalWidth === 0) {
      reject(new Error('画面尚未加载完成'));
      return;
    }
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 640;
      c.height = img.naturalHeight || 360;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const b64 = c.toDataURL('image/jpeg', 0.7).split(',')[1];
      resolve(b64);
    } catch (e) {
      reject(e);
    }
  });
}

/** 场景分析 — 截取当前画面帧进行 AI 场景分析 */
async function aiAnalyzeScene() {
  showAiLoading('正在截取画面帧进行场景分析');
  try {
    const imageB64 = await captureFrameFromImg();
    const ts = new Date().toISOString();

    const res = await API.post('/ai-backend/analyze/video-frame', {
      image: imageB64, cameraId: 0, ts: ts,
    });

    if (res.error) {
      showAiResult(`<div style="color:var(--accent-red);font-weight:600;">❌ ${esc(res.error)}</div>`, true);
      return;
    }

    showAiResult(`
      <div style="font-weight:600;margin-bottom:8px;">🏙️ 场景分析结果</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;font-size:13px;">
        <div><span style="color:var(--text-muted);">检测到人脸</span> <span style="font-weight:600;">${res.faceCount ?? '--'} 张</span></div>
        <div><span style="color:var(--text-muted);">风险评估</span> <span style="font-weight:600;">${res.hasRisk == null ? '未评估' : res.hasRisk ? '⚠️ 是' : '否'}</span></div>
        <div><span style="color:var(--text-muted);">风险描述</span> <span>${esc(res.riskLabel || '无异常')}</span></div>
      </div>
    `);
  } catch (err) {
    showAiResult(`<div style="color:var(--accent-red);">❌ 分析失败: ${esc(err.message)}<br><span style="font-size:12px;color:var(--text-muted);">请确保画面已加载完成</span></div>`, true);
  }
}

/** 人脸识别 — 截取当前画面帧进行人脸分析 */
async function aiAnalyzeFace() {
  showAiLoading('正在截取画面帧进行人脸识别分析');
  try {
    const imageB64 = await captureFrameFromImg();
    const ts = new Date().toISOString();

    const frameRes = await API.post('/ai-backend/analyze/video-frame', {
      image: imageB64, cameraId: 0, ts: ts,
    });

    if (frameRes.error) {
      showAiResult(`<div style="color:var(--accent-red);font-weight:600;">❌ ${esc(frameRes.error)}</div>`, true);
      return;
    }

    const faceCount = frameRes.faceCount || 0;
    if (faceCount === 0) {
      showAiResult(`
        <div style="font-weight:600;margin-bottom:8px;">👤 人脸识别结果</div>
        <div style="color:var(--text-muted);font-size:13px;">当前画面未检测到人脸</div>
      `);
      return;
    }

    // 人脸匹配结果

    showAiResult(`
      <div style="font-weight:600;margin-bottom:8px;">👤 人脸识别结果</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;font-size:13px;">
        <div><span style="color:var(--text-muted);">检测到人脸</span> <span style="font-weight:600;">${faceCount} 张</span></div>
        <div><span style="color:var(--text-muted);">身份识别</span> <span>未启用（缺少身份库和模型权重）</span></div>
      </div>
      <div style="margin-top:8px;font-size:11px;color:var(--text-muted);">
        当前只提供真实人脸区域检测，不输出姓名、相似度或可疑身份。
      </div>
    `);
  } catch (err) {
    showAiResult(`<div style="color:var(--accent-red);">❌ 分析失败: ${esc(err.message)}<br><span style="font-size:12px;color:var(--text-muted);">请确保画面已加载完成</span></div>`, true);
  }
}

/* ===== 内网测试（本地摄像头 / FFmpeg 测试图案） ===== */

function testLocalWebcam() {
  openMjpegTest('webcam', '/api/webcam/mjpeg', '📷 本地摄像头');
}

function testTestCard() {
  openMjpegTest('webcam', '/api/testcard/mjpeg', '🎨 测试图案');
}

function openMjpegTest(areaId, url, label) {
  const area = document.getElementById('webcamArea');
  if (!area) return;

  if (area.style.display === 'block' && area.dataset.active === 'true') {
    area.style.display = 'none';
    area.innerHTML = '';
    area.dataset.active = 'false';
    return;
  }

  area.style.display = 'block';
  area.dataset.active = 'true';
  area.innerHTML = `
    <div style="display:flex;gap:12px;flex-wrap:wrap;">
      <div style="flex:1;min-width:300px;">
        <div style="background:#000;border-radius:6px;overflow:hidden;aspect-ratio:16/9;min-height:200px;">
          <img id="testMjpegImg" src="${url}" style="width:100%;height:100%;object-fit:contain;display:block;"
               onerror="handleTestMjpegError(this)"
               onload="handleTestMjpegLoad(this)">
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;">
          <span style="font-size:13px;color:var(--text-secondary);" id="testMjpegStatus">${label} — 连接中...</span>
          <button class="btn btn-sm btn-outline" onclick="closeMjpegTest()">关闭</button>
        </div>
      </div>
    </div>
  `;
}

function handleTestMjpegLoad(img) {
  const el = document.getElementById('testMjpegStatus');
  if (el) {
    el.textContent = el.textContent.replace('连接中...', '● 运行中');
    el.style.color = 'var(--accent-green)';
  }
}

function handleTestMjpegError(img) {
  img.style.display = 'none';
  const area = document.getElementById('webcamArea');
  if (!area) return;
  const src = img.src || '';
  const label = src.includes('testcard') ? '测试图案' : '摄像头';
  area.innerHTML = `
    <div style="padding:16px;text-align:center;color:var(--text-muted);">
      <div style="font-size:40px;margin-bottom:8px;">📷</div>
      <div style="color:var(--accent-red);font-weight:600;">无法打开${label}</div>
      <p style="margin-top:8px;font-size:13px;">
        ${label === '测试图案'
          ? 'FFmpeg 不可用，请检查 imageio-ffmpeg 是否安装'
          : '可能原因：<br>1. 摄像头被其他程序占用（微信/浏览器/会议软件）<br>2. 没有摄像头硬件<br>3. OpenCV 无法访问摄像头设备'
        }
      </p>
      <div style="margin-top:12px;">
        <button class="btn btn-sm btn-outline" onclick="testTestCard()">尝试用测试图案</button>
      </div>
    </div>
  `;
  area.dataset.active = 'false';
}

function closeMjpegTest() {
  const area = document.getElementById('webcamArea');
  if (area) {
    area.style.display = 'none';
    area.innerHTML = '';
    area.dataset.active = 'false';
  }
}

/** 检查 AI 后端连接状态 */

/** 检查 AI 后端连接状态 */
async function aiCheckBackend() {
  showAiLoading('正在检查 AI 推理后端');
  try {
    const health = await API.get('/ai-backend/health');
    if (health.error) {
      showAiResult(`<div style="color:var(--accent-red);font-weight:600;">❌ ${esc(health.error)}</div>`, true);
      return;
    }
    const models = await API.get('/ai-backend/models');

    let modelsHtml = '';
    if (models && typeof models === 'object') {
      modelsHtml = Object.entries(models).map(([key, val]) => {
        const v = val || {};
        const avail = v.available !== false;
        return `<div style="display:flex;align-items:center;gap:6px;font-size:13px;padding:4px 0;">
          <span class="status-dot ${avail ? 'online' : 'offline'}" style="width:6px;height:6px;flex-shrink:0;"></span>
          <span>${esc(v.display_name || v.name || key)}</span>
          <span style="color:var(--text-muted);font-size:11px;">${avail ? '就绪' : '不可用'}</span>
        </div>`;
      }).join('');
    }

    showAiResult(`
      <div style="font-weight:600;margin-bottom:8px;">🔌 AI 推理后端状态</div>
      <div style="font-size:13px;color:var(--accent-green);margin-bottom:8px;">✅ 已连接（端口 5003）</div>
      ${modelsHtml ? `<div style="border-top:1px solid var(--border-color);padding-top:8px;margin-top:4px;">${modelsHtml}</div>` : ''}
    `);
  } catch (err) {
    showAiResult(`<div style="color:var(--accent-red);font-weight:600;">❌ 连接失败: ${esc(err.message)}<br><span style="font-size:12px;font-weight:400;">请先启动 miniprogram-rebuild/backend（端口 5003）</span></div>`, true);
  }
}
