/**
 * 设备管理 — CRUD + 筛选
 */

registerPage('devices', async (container) => {
  container.innerHTML = '<div class="loading">加载中</div>';

  try {
    const devices = await API.get('/devices');
    renderDevices(container, devices);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-danger">加载失败: ${err.message}</div>`;
  }
});

let _devicesCache = [];

function renderDevices(container, devices) {
  _devicesCache = devices;

  const typeMap = { camera: '监控设备', audio: '音频设备', gateway: '网关' };
  const statusMap = { online: '在线', offline: '离线', error: '故障' };

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title" style="margin:0;">📡 设备管理</div>
        <button class="btn btn-primary" onclick="showAddDeviceModal()">+ 添加设备</button>
      </div>

      <!-- 筛选栏 -->
      <div class="filter-bar">
        <input class="form-input" id="deviceKeyword" placeholder="搜索名称/IP/位置..." oninput="filterDevices()">
        <select class="form-select" id="deviceTypeFilter" onchange="filterDevices()">
          <option value="">全部类型</option>
          <option value="camera">监控设备</option>
          <option value="audio">音频设备</option>
          <option value="gateway">网关</option>
        </select>
        <select class="form-select" id="deviceStatusFilter" onchange="filterDevices()">
          <option value="">全部状态</option>
          <option value="online">在线</option>
          <option value="offline">离线</option>
          <option value="error">故障</option>
        </select>
        <span style="color:var(--text-muted);font-size:13px;">共 ${devices.length} 台设备</span>
      </div>

      <!-- 设备表格 -->
      <div class="table-wrapper">
        <table>
          <thead>
            <tr>
              <th>设备名称</th>
              <th>类型</th>
              <th>IP 地址</th>
              <th>位置</th>
              <th>状态</th>
              <th>固件版本</th>
              <th>更新时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody id="deviceTableBody">
          </tbody>
        </table>
      </div>
      <div class="empty-state" id="deviceEmpty" style="display:none;">
        <div class="empty-icon">🔍</div> 未找到匹配的设备
      </div>
    </div>
  `;

  renderDeviceRows(devices);
}

function renderDeviceRows(devices) {
  const tbody = document.getElementById('deviceTableBody');
  const empty = document.getElementById('deviceEmpty');
  if (!tbody) return;

  if (!devices.length) {
    tbody.innerHTML = '';
    if (empty) empty.style.display = 'block';
    return;
  }
  if (empty) empty.style.display = 'none';

  const typeMap = { camera: '监控设备', audio: '音频设备', gateway: '网关' };
  let html = '';
  for (const d of devices) {
    html += `
      <tr>
        <td><strong>${esc(d.name)}</strong></td>
        <td>${typeMap[d.type] || d.type}</td>
        <td style="font-family:var(--font-mono);font-size:13px;">${esc(d.ip)}</td>
        <td>${esc(d.location)}</td>
        <td><span class="tag tag-${d.status}">${d.status === 'online' ? '在线' : d.status === 'offline' ? '离线' : '故障'}</span></td>
        <td style="font-family:var(--font-mono);font-size:13px;color:var(--text-muted);">${esc(d.firmware)}</td>
        <td style="font-size:13px;color:var(--text-muted);">${fmtTime(d.updated_at)}</td>
        <td>
          <div class="btn-group">
            <button class="btn btn-sm btn-outline" onclick="showEditDeviceModal('${d.id}')">编辑</button>
            <button class="btn btn-sm btn-danger" onclick="confirmDeleteDevice('${d.id}', '${esc(d.name)}')">删除</button>
          </div>
        </td>
      </tr>
    `;
  }
  tbody.innerHTML = html;
}

// ── 筛选 ─────────────────────────────────────────────────────────────

window.filterDevices = function() {
  const keyword = document.getElementById('deviceKeyword').value.toLowerCase().trim();
  const typeFilter = document.getElementById('deviceTypeFilter').value;
  const statusFilter = document.getElementById('deviceStatusFilter').value;

  let filtered = _devicesCache;
  if (typeFilter) filtered = filtered.filter(d => d.type === typeFilter);
  if (statusFilter) filtered = filtered.filter(d => d.status === statusFilter);
  if (keyword) {
    filtered = filtered.filter(d =>
      d.name.toLowerCase().includes(keyword) ||
      d.location.toLowerCase().includes(keyword) ||
      d.ip.toLowerCase().includes(keyword)
    );
  }
  renderDeviceRows(filtered);
};

// ── 添加设备模态框 ───────────────────────────────────────────────────

window.showAddDeviceModal = function() {
  openModal('添加设备', `
    <div class="form-group">
      <label>设备名称 *</label>
      <input class="form-input" id="formDeviceName" placeholder="例如：教学楼B区入口摄像头">
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>设备类型 *</label>
        <select class="form-select" id="formDeviceType">
          <option value="camera">监控设备</option>
          <option value="audio">音频设备</option>
          <option value="gateway">网关</option>
        </select>
      </div>
      <div class="form-group">
        <label>IP 地址 *</label>
        <input class="form-input" id="formDeviceIp" placeholder="192.168.1.x">
      </div>
    </div>
    <div class="form-group">
      <label>安装位置</label>
      <input class="form-input" id="formDeviceLocation" placeholder="例如：教学楼B区3楼">
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>视频流地址</label>
        <input class="form-input" id="formDeviceStream" placeholder="rtsp://...">
      </div>
      <div class="form-group">
        <label>固件版本</label>
        <input class="form-input" id="formDeviceFirmware" placeholder="v1.0.0">
      </div>
    </div>
  `, `
    <button class="btn btn-outline" onclick="closeModal()">取消</button>
    <button class="btn btn-primary" onclick="submitAddDevice()">确认添加</button>
  `);
};

window.submitAddDevice = async function() {
  const name = document.getElementById('formDeviceName').value.trim();
  const type = document.getElementById('formDeviceType').value;
  const ip = document.getElementById('formDeviceIp').value.trim();
  const location = document.getElementById('formDeviceLocation').value.trim();
  const streamUrl = document.getElementById('formDeviceStream').value.trim();
  const firmware = document.getElementById('formDeviceFirmware').value.trim() || 'v1.0.0';

  if (!name || !ip) {
    toast('请填写设备名称和 IP 地址', 'error');
    return;
  }

  try {
    await API.post('/devices', { name, type, ip, location, stream_url: streamUrl, firmware });
    toast('设备添加成功', 'success');
    closeModal();
    navigateTo('devices'); // 刷新
  } catch (err) {
    toast('添加失败: ' + err.message, 'error');
  }
};

// ── 编辑设备模态框 ───────────────────────────────────────────────────

window.showEditDeviceModal = async function(deviceId) {
  try {
    const device = await API.get(`/devices/${deviceId}`);
    openModal('编辑设备', `
      <div class="form-group">
        <label>设备名称</label>
        <input class="form-input" id="formEditName" value="${esc(device.name)}">
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>IP 地址</label>
          <input class="form-input" id="formEditIp" value="${esc(device.ip)}">
        </div>
        <div class="form-group">
          <label>状态</label>
          <select class="form-select" id="formEditStatus">
            <option value="online" ${device.status === 'online' ? 'selected' : ''}>在线</option>
            <option value="offline" ${device.status === 'offline' ? 'selected' : ''}>离线</option>
            <option value="error" ${device.status === 'error' ? 'selected' : ''}>故障</option>
          </select>
        </div>
      </div>
      <div class="form-group">
        <label>安装位置</label>
        <input class="form-input" id="formEditLocation" value="${esc(device.location)}">
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>视频流地址</label>
          <input class="form-input" id="formEditStream" value="${esc(device.stream_url)}">
        </div>
        <div class="form-group">
          <label>固件版本</label>
          <input class="form-input" id="formEditFirmware" value="${esc(device.firmware)}">
        </div>
      </div>
    `, `
      <button class="btn btn-outline" onclick="closeModal()">取消</button>
      <button class="btn btn-primary" onclick="submitEditDevice('${deviceId}')">保存</button>
    `);
  } catch (err) {
    toast('加载设备信息失败: ' + err.message, 'error');
  }
};

window.submitEditDevice = async function(deviceId) {
  const data = {
    name: document.getElementById('formEditName').value.trim(),
    ip: document.getElementById('formEditIp').value.trim(),
    status: document.getElementById('formEditStatus').value,
    location: document.getElementById('formEditLocation').value.trim(),
    stream_url: document.getElementById('formEditStream').value.trim(),
    firmware: document.getElementById('formEditFirmware').value.trim(),
  };

  if (!data.name || !data.ip) {
    toast('请填写设备名称和 IP 地址', 'error');
    return;
  }

  try {
    await API.put(`/devices/${deviceId}`, data);
    toast('设备更新成功', 'success');
    closeModal();
    navigateTo('devices');
  } catch (err) {
    toast('更新失败: ' + err.message, 'error');
  }
};

// ── 删除确认 ─────────────────────────────────────────────────────────

window.confirmDeleteDevice = function(deviceId, deviceName) {
  openModal('确认删除', `
    <div class="alert alert-warning">确定要删除设备 <strong>${esc(deviceName)}</strong>（${deviceId}）吗？此操作不可恢复。</div>
  `, `
    <button class="btn btn-outline" onclick="closeModal()">取消</button>
    <button class="btn btn-danger" onclick="submitDeleteDevice('${deviceId}')">确认删除</button>
  `);
};

window.submitDeleteDevice = async function(deviceId) {
  try {
    await API.del(`/devices/${deviceId}`);
    toast('设备已删除', 'success');
    closeModal();
    navigateTo('devices');
  } catch (err) {
    toast('删除失败: ' + err.message, 'error');
  }
};
