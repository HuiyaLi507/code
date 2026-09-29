/**
 * 告警管理 — 告警记录 + 告警规则
 */

registerPage('alarms', async (container) => {
  container.innerHTML = '<div class="loading">加载中</div>';

  try {
    const [alarms, rules] = await Promise.all([
      API.get('/alarms'),
      API.get('/alarms/rules'),
    ]);
    renderAlarms(container, alarms, rules);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-danger">加载失败: ${err.message}</div>`;
  }
});

function renderAlarms(container, alarms, rules) {
  container.innerHTML = `
    <!-- 统计 -->
    <div class="grid-4" style="margin-bottom:8px;">
      <div class="stat-card" style="padding:14px;">
        <div><div class="stat-value">${alarms.filter(a => a.status === 'unconfirmed').length}</div>
        <div class="stat-label">待处理</div></div>
      </div>
      <div class="stat-card" style="padding:14px;">
        <div><div class="stat-value">${alarms.filter(a => a.level === 'high').length}</div>
        <div class="stat-label">高危告警</div></div>
      </div>
      <div class="stat-card" style="padding:14px;">
        <div><div class="stat-value">${alarms.length}</div>
        <div class="stat-label">告警总数</div></div>
      </div>
      <div class="stat-card" style="padding:14px;">
        <div><div class="stat-value">${rules.filter(r => r.enabled).length}</div>
        <div class="stat-label">启用规则</div></div>
      </div>
    </div>

    <!-- 告警记录 -->
    <div class="card">
      <div class="card-header">
        <div class="card-title" style="margin:0;">🔔 告警记录</div>
        <div style="display:flex;gap:8px;">
          <select class="form-select" id="alarmLevelFilter" onchange="filterAlarms()" style="width:auto;">
            <option value="">全部级别</option>
            <option value="high">高危</option>
            <option value="medium">中危</option>
            <option value="low">低危</option>
          </select>
          <select class="form-select" id="alarmStatusFilter" onchange="filterAlarms()" style="width:auto;">
            <option value="">全部状态</option>
            <option value="unconfirmed">未确认</option>
            <option value="confirmed">已确认</option>
            <option value="resolved">已处理</option>
          </select>
        </div>
      </div>
      <div class="table-wrapper">
        <table>
          <thead>
            <tr><th>时间</th><th>设备</th><th>级别</th><th>类型</th><th>描述</th><th>状态</th><th>操作</th></tr>
          </thead>
          <tbody id="alarmTableBody"></tbody>
        </table>
      </div>
    </div>

    <!-- 告警规则 -->
    <div class="card">
      <div class="card-header">
        <div class="card-title" style="margin:0;">⚙️ 告警规则</div>
        <button class="btn btn-primary btn-sm" onclick="showAddRuleModal()">+ 添加规则</button>
      </div>
      <div class="table-wrapper">
        <table>
          <thead>
            <tr><th>规则名称</th><th>设备类型</th><th>条件</th><th>级别</th><th>状态</th><th>操作</th></tr>
          </thead>
          <tbody id="ruleTableBody"></tbody>
        </table>
      </div>
    </div>
  `;

  window._alarmsCache = alarms;
  window._rulesCache = rules;
  renderAlarmRows(alarms);
  renderRuleRows(rules);
}

function renderAlarmRows(alarms) {
  const tbody = document.getElementById('alarmTableBody');
  if (!tbody) return;

  if (!alarms.length) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:24px;">暂无告警记录</td></tr>';
    return;
  }

  const levelMap = { high: '高', medium: '中', low: '低' };
  const statusMap = { unconfirmed: '未确认', confirmed: '已确认', resolved: '已处理' };

  let html = '';
  for (const a of alarms) {
    html += `
      <tr>
        <td style="font-size:13px;">${esc(fmtTime(a.created_at))}</td>
        <td>${esc(a.device_name || '-')}</td>
        <td><span class="tag tag-${a.level}">${levelMap[a.level] || a.level}</span></td>
        <td>${esc(a.type || '-')}</td>
        <td>${esc(a.description || '-')}</td>
        <td><span class="tag tag-${a.status}">${statusMap[a.status] || a.status}</span></td>
        <td>
          <div class="btn-group">
            ${a.status === 'unconfirmed' ? `<button class="btn btn-sm btn-success" onclick="confirmAlarm('${a.id}')">确认</button>` : ''}
            ${a.status !== 'resolved' ? `<button class="btn btn-sm btn-outline" onclick="resolveAlarm('${a.id}')">处理</button>` : ''}
          </div>
        </td>
      </tr>
    `;
  }
  tbody.innerHTML = html;
}

function renderRuleRows(rules) {
  const tbody = document.getElementById('ruleTableBody');
  if (!tbody) return;

  if (!rules.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:24px;">暂无告警规则</td></tr>';
    return;
  }

  const typeMap = { camera: '监控设备', audio: '音频设备', gateway: '网关', all: '全部设备' };
  const levelMap = { high: '高危', medium: '中危', low: '低危' };

  let html = '';
  for (const r of rules) {
    html += `
      <tr>
        <td><strong>${esc(r.name)}</strong></td>
        <td>${typeMap[r.device_type] || r.device_type}</td>
        <td style="font-family:var(--font-mono);font-size:12px;color:var(--text-secondary);">${esc(r.condition)}</td>
        <td><span class="tag tag-${r.level}">${levelMap[r.level] || r.level}</span></td>
        <td>
          <span class="tag ${r.enabled ? 'tag-online' : 'tag-offline'}">${r.enabled ? '启用' : '禁用'}</span>
        </td>
        <td>
          <div class="btn-group">
            <button class="btn btn-sm btn-outline" onclick="toggleRule('${r.id}', ${!r.enabled})">
              ${r.enabled ? '禁用' : '启用'}
            </button>
            <button class="btn btn-sm btn-danger" onclick="deleteRule('${r.id}', '${esc(r.name)}')">删除</button>
          </div>
        </td>
      </tr>
    `;
  }
  tbody.innerHTML = html;
}

// ── 告警筛选 ─────────────────────────────────────────────────────────

window.filterAlarms = function() {
  const level = document.getElementById('alarmLevelFilter').value;
  const status = document.getElementById('alarmStatusFilter').value;
  let filtered = window._alarmsCache || [];
  if (level) filtered = filtered.filter(a => a.level === level);
  if (status) filtered = filtered.filter(a => a.status === status);
  renderAlarmRows(filtered);
};

// ── 告警操作 ─────────────────────────────────────────────────────────

window.confirmAlarm = async function(alarmId) {
  try {
    await API.put(`/alarms/${alarmId}`, { action: 'confirm' });
    toast('告警已确认', 'success');
    updateAlarmBadge();
    navigateTo('alarms');
  } catch (err) {
    toast('操作失败: ' + err.message, 'error');
  }
};

window.resolveAlarm = async function(alarmId) {
  try {
    await API.put(`/alarms/${alarmId}`, { action: 'resolve' });
    toast('告警已处理', 'success');
    updateAlarmBadge();
    navigateTo('alarms');
  } catch (err) {
    toast('操作失败: ' + err.message, 'error');
  }
};

// ── 规则操作 ─────────────────────────────────────────────────────────

window.toggleRule = async function(ruleId, enabled) {
  try {
    await API.put(`/alarms/rules/${ruleId}`, { enabled });
    toast(enabled ? '规则已启用' : '规则已禁用', 'success');
    navigateTo('alarms');
  } catch (err) {
    toast('操作失败: ' + err.message, 'error');
  }
};

window.deleteRule = async function(ruleId, ruleName) {
  openModal('确认删除', `
    <div class="alert alert-warning">确定要删除规则 <strong>${ruleName}</strong> 吗？</div>
  `, `
    <button class="btn btn-outline" onclick="closeModal()">取消</button>
    <button class="btn btn-danger" onclick="submitDeleteRule('${ruleId}')">确认删除</button>
  `);
};

window.submitDeleteRule = async function(ruleId) {
  try {
    await API.del(`/alarms/rules/${ruleId}`);
    toast('规则已删除', 'success');
    closeModal();
    navigateTo('alarms');
  } catch (err) {
    toast('删除失败: ' + err.message, 'error');
  }
};

// ── 添加规则 ─────────────────────────────────────────────────────────

window.showAddRuleModal = function() {
  openModal('添加告警规则', `
    <div class="form-group">
      <label>规则名称 *</label>
      <input class="form-input" id="formRuleName" placeholder="例如：夜间闯入告警">
    </div>
    <div class="form-row">
      <div class="form-group">
        <label>设备类型</label>
        <select class="form-select" id="formRuleDeviceType">
          <option value="all">全部设备</option>
          <option value="camera">监控设备</option>
          <option value="audio">音频设备</option>
          <option value="gateway">网关</option>
        </select>
      </div>
      <div class="form-group">
        <label>告警级别</label>
        <select class="form-select" id="formRuleLevel">
          <option value="high">高危</option>
          <option value="medium" selected>中危</option>
          <option value="low">低危</option>
        </select>
      </div>
    </div>
    <div class="form-group">
      <label>触发条件 *</label>
      <input class="form-input" id="formRuleCondition" placeholder="例如：movement_detected && time between 22:00-06:00">
    </div>
  `, `
    <button class="btn btn-outline" onclick="closeModal()">取消</button>
    <button class="btn btn-primary" onclick="submitAddRule()">确认添加</button>
  `);
};

window.submitAddRule = async function() {
  const name = document.getElementById('formRuleName').value.trim();
  const deviceType = document.getElementById('formRuleDeviceType').value;
  const level = document.getElementById('formRuleLevel').value;
  const condition = document.getElementById('formRuleCondition').value.trim();

  if (!name || !condition) {
    toast('请填写规则名称和触发条件', 'error');
    return;
  }

  try {
    await API.post('/alarms/rules', { name, device_type: deviceType, condition, level });
    toast('规则添加成功', 'success');
    closeModal();
    navigateTo('alarms');
  } catch (err) {
    toast('添加失败: ' + err.message, 'error');
  }
};
