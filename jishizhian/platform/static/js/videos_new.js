/**
 * 录像查看（独立版 — 内置演示数据，无需 API）
 */

// ── 模拟录像数据 ──────────────────────────────────────────────────── #

const MOCK_RECORDS = [
  { id: 'R001', cam: '教学楼A区-东门', loc: '教学楼A区东门入口', time: '2026-07-21 14:32:00', duration: '05:23', size: 128, type: '定时录像' },
  { id: 'R002', cam: '教学楼A区-走廊', loc: '教学楼A区2楼走廊', time: '2026-07-21 14:15:00', duration: '12:07', size: 342, type: '定时录像' },
  { id: 'R003', cam: '操场-主席台', loc: '操场主席台', time: '2026-07-21 13:50:00', duration: '03:45', size: 89, type: '告警触发' },
  { id: 'R004', cam: '图书馆-正门', loc: '图书馆正门', time: '2026-07-21 12:00:00', duration: '60:00', size: 1560, type: '定时录像' },
  { id: 'R005', cam: '食堂-大厅', loc: '食堂大厅', time: '2026-07-21 11:30:00', duration: '08:12', size: 215, type: '手动录像' },
  { id: 'R006', cam: '宿舍区-通道', loc: '3号宿舍楼通道', time: '2026-07-20 23:15:00', duration: '02:08', size: 45, type: '告警触发' },
  { id: 'R007', cam: '教学楼A区-东门', loc: '教学楼A区东门入口', time: '2026-07-20 22:00:00', duration: '30:00', size: 780, type: '定时录像' },
  { id: 'R008', cam: '停车场-地下车库', loc: '地下车库B区', time: '2026-07-20 20:30:00', duration: '15:00', size: 390, type: '定时录像' },
  { id: 'R009', cam: '实验室-走廊', loc: 'B栋3层实验室走廊', time: '2026-07-20 19:00:00', duration: '06:33', size: 167, type: '手动录像' },
  { id: 'R010', cam: '操场-主席台', loc: '操场主席台', time: '2026-07-20 18:00:00', duration: '04:20', size: 110, type: '定时录像' },
  { id: 'R011', cam: '图书馆-正门', loc: '图书馆正门', time: '2026-07-20 16:00:00', duration: '60:00', size: 1520, type: '定时录像' },
  { id: 'R012', cam: '食堂-大厅', loc: '食堂大厅', time: '2026-07-20 12:00:00', duration: '10:00', size: 260, type: '告警触发' },
];

const MOCK_CAMS = ['全部摄像头', '教学楼A区-东门', '教学楼A区-走廊', '操场-主席台', '图书馆-正门', '食堂-大厅', '宿舍区-通道', '停车场-地下车库', '实验室-走廊'];

// ── 页面渲染 ──────────────────────────────────────────────────────── #

registerPage('videos-new', (container) => {
  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div class="card-title" style="margin:0;">🎥 录像查看</div>
        <span style="color:var(--text-muted);font-size:13px;">共 ${MOCK_RECORDS.length} 条录像</span>
      </div>

      <div class="filter-bar">
        <select class="form-select" id="vnFilter" onchange="vnFilter()">
          ${MOCK_CAMS.map(c => `<option value="${c}">${c}</option>`).join('')}
        </select>
        <input class="form-input" type="date" id="vnDateFrom" onchange="vnFilter()" style="width:auto;">
        <input class="form-input" type="date" id="vnDateTo" onchange="vnFilter()" style="width:auto;">
        <button class="btn btn-sm btn-outline" onclick="vnFilter()">🔍 筛选</button>
        <button class="btn btn-sm btn-outline" onclick="vnReset()">↺ 重置</button>
      </div>

      <div id="vnList">
        <div class="grid-2" id="vnGrid">
          ${MOCK_RECORDS.map(r => vnCard(r)).join('')}
        </div>
      </div>
    </div>
  `;
  window._vnData = [...MOCK_RECORDS];
});

function vnCard(r) {
  return `
    <div class="card" style="padding:0;overflow:hidden;cursor:pointer;" onclick="vnPlay('${r.id}')">
      <div style="height:170px;position:relative;overflow:hidden;background:linear-gradient(135deg,#0a1628,#1a2a4a);display:flex;align-items:center;justify-content:center;">
        <div style="font-size:48px;opacity:0.3;">📹</div>
        <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,0.2);">
          <div style="width:44px;height:44px;border-radius:50%;background:rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;border:2px solid rgba(255,255,255,0.3);">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z"/></svg>
          </div>
        </div>
        <span style="position:absolute;bottom:6px;left:8px;font-size:11px;background:rgba(0,0,0,0.8);padding:2px 8px;border-radius:3px;color:#aaa;">${r.duration}</span>
        <span style="position:absolute;bottom:6px;right:8px;font-size:11px;background:rgba(0,0,0,0.8);padding:2px 8px;border-radius:3px;color:#aaa;">${r.size} MB</span>
        <span style="position:absolute;top:8px;right:8px;font-size:10px;background:rgba(255,0,0,0.8);padding:2px 6px;border-radius:3px;color:#fff;">REC</span>
      </div>
      <div style="padding:12px;">
        <div style="font-weight:600;margin-bottom:4px;">${esc(r.cam)}</div>
        <div style="font-size:12px;color:var(--text-secondary);display:flex;justify-content:space-between;">
          <span>📍 ${esc(r.loc)}</span>
          <span>${r.time}</span>
        </div>
        <div style="font-size:12px;color:var(--text-muted);margin-top:4px;">
          <span class="tag ${r.type === '告警触发' ? 'tag-high' : r.type === '手动录像' ? 'tag-medium' : 'tag-low'}">${r.type}</span>
        </div>
      </div>
    </div>
  `;
}

// ── 回放弹窗 ──────────────────────────────────────────────────────── #

window.vnPlay = function(id) {
  const r = window._vnData.find(x => x.id === id);
  if (!r) return;
  openModal('🎥 录像回放', `
    <div style="border-radius:4px;overflow:hidden;margin-bottom:16px;background:linear-gradient(135deg,#0a1628,#1a2a4a);position:relative;min-height:200px;display:flex;align-items:center;justify-content:center;">
      <div style="font-size:64px;opacity:0.15;">📹</div>
      <div style="position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(0,0,0,0.3);">
        <div style="width:64px;height:64px;border-radius:50%;background:rgba(74,158,255,0.8);display:flex;align-items:center;justify-content:center;margin-bottom:8px;">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z"/></svg>
        </div>
        <div style="font-size:13px;color:#fff;background:rgba(0,0,0,0.6);padding:4px 12px;border-radius:4px;font-family:monospace;">
          ${r.cam} · ${r.duration}
        </div>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
      <div class="form-group"><label>设备</label><div>${esc(r.cam)}</div></div>
      <div class="form-group"><label>时间</label><div>${r.time}</div></div>
      <div class="form-group"><label>位置</label><div>${esc(r.loc)}</div></div>
      <div class="form-group"><label>类型</label><div>${r.type}</div></div>
      <div class="form-group"><label>时长</label><div>${r.duration}</div></div>
      <div class="form-group"><label>文件大小</label><div>${r.size} MB</div></div>
    </div>
  `, `
    <button class="btn btn-outline" onclick="closeModal()">关闭</button>
  `);
};

// ── 筛选 ───────────────────────────────────────────────────────────── #

window.vnFilter = function() {
  const cam = document.getElementById('vnFilter').value;
  const from = document.getElementById('vnDateFrom').value;
  const to = document.getElementById('vnDateTo').value;

  let data = [...MOCK_RECORDS];
  if (cam && cam !== '全部摄像头') data = data.filter(r => r.cam === cam);
  if (from) data = data.filter(r => r.time >= from);
  if (to) data = data.filter(r => r.time <= to + ' 23:59:59');

  const grid = document.getElementById('vnGrid');
  if (grid) {
    grid.innerHTML = data.length
      ? data.map(r => vnCard(r)).join('')
      : '<div class="empty-state" style="grid-column:1/-1;"><div class="empty-icon">🎥</div>未找到匹配的录像</div>';
  }
  window._vnData = data;
};

window.vnReset = function() {
  document.getElementById('vnFilter').value = '全部摄像头';
  document.getElementById('vnDateFrom').value = '';
  document.getElementById('vnDateTo').value = '';
  window._vnData = [...MOCK_RECORDS];
  const grid = document.getElementById('vnGrid');
  if (grid) grid.innerHTML = MOCK_RECORDS.map(r => vnCard(r)).join('');
};
