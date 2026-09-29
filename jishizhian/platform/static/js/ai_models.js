/**
 * AI 模型管理 — 状态查看 + 调用测试
 */

registerPage('ai-models', async (container) => {
  container.innerHTML = '<div class="loading">加载中</div>';

  try {
    const models = await API.get('/ai-models');
    renderAiModels(container, models);
  } catch (err) {
    container.innerHTML = `<div class="alert alert-danger">加载失败: ${err.message}</div>`;
  }
});

function renderAiModels(container, models) {
  container.innerHTML = `
    <div class="section-intro"><span class="eyebrow">智能分析</span><h2>模型中心</h2><p>统一管理文本、音频、视频与人脸分析任务。</p></div>

    <div class="grid-2">
      ${models.length > 0 ? models.map(m => renderModelCard(m)).join('') : '<div class="card" style="grid-column:1/-1;"><div class="empty-state"><div>暂时没有可用模型</div></div></div>'}
    </div>
  `;
}

function renderModelCard(model) {
  const statusDot = model.available ? 'online' : 'offline';
  const statusText = model.available ? '就绪' : '不可用';
  const engineLabels = {
    real: 'AI 后端推理',
    local: '本地模型',
    none: '未加载',
    'local-basic': '本地基础分析',
  };
  const engineText = engineLabels[model.engine] || model.engine || '未知';

  return `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
        <div>
          <span class="status-dot ${statusDot}" style="margin-right:8px;"></span>
          <strong style="font-size:16px;">${esc(model.name)}</strong>
        </div>
        <span class="tag ${model.available ? 'tag-online' : 'tag-offline'}">${statusText}</span>
      </div>
      <div style="font-size:13px;color:var(--text-secondary);margin-bottom:8px;">
        ${esc(model.description)}
      </div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:12px;">
        <span style="font-family:var(--font-mono);">${esc(model.model)}</span>
        <span style="margin-left:12px;">引擎: ${engineText}</span>
      </div>
      ${model.note ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:12px;">📝 ${esc(model.note)}</div>` : ''}
      <button class="btn btn-sm btn-outline" onclick="openModelTest('${model.key}', '${esc(model.name)}')" ${model.available ? '' : 'disabled'}>
        🧪 测试调用
      </button>
    </div>
  `;
}

// ── 模型测试 ─────────────────────────────────────────────────────────

window.openModelTest = function(modelKey, modelName) {
  const testForms = {
    text: `
      <div class="form-group">
        <label>输入文本</label>
        <textarea class="form-textarea" id="modelTestInput" rows="3" placeholder="请输入要检测的文本...">你这个废物，滚远点</textarea>
      </div>
    `,
    audio: `
      <div class="form-group">
        <label>音频文件</label>
        <input class="form-input" id="modelTestInput" value="03-01-01-01-02-01-01.wav" placeholder="文件名（位于 uploads/ 或测试数据目录）">
      </div>
      <div style="font-size:12px;color:var(--text-muted);">默认使用测试数据中的示例音频文件</div>
    `,
    video: `
      <div class="form-group">
        <label>视频/图片文件</label>
        <input class="form-input" id="modelTestInput" value="violence.png" placeholder="文件名">
      </div>
      <div style="font-size:12px;color:var(--text-muted);">默认使用测试数据中的示例图片</div>
    `,
    face: `
      <div class="form-group">
        <label>人脸图片文件</label>
        <input class="form-input" id="modelTestInput" value="face.png" placeholder="文件名">
      </div>
      <div style="font-size:12px;color:var(--text-muted);">默认使用测试数据中的示例图片</div>
    `,
  };

  openModal(`🧪 测试调用 — ${modelName}`, `
    ${testForms[modelKey] || '<div class="alert alert-warning">该模型暂不支持直接测试</div>'}
    ${modelKey !== 'text' ? '<div class="form-group"><label>或上传本机文件（优先使用）</label><input class="form-input" type="file" id="modelUpload"></div>' : ''}
    <div id="modelTestResult" style="margin-top:12px;display:none;">
      <label style="font-weight:600;font-size:13px;color:var(--text-secondary);">测试结果</label>
      <pre id="modelTestResultContent" style="background:var(--bg-input);border:1px solid var(--border-color);border-radius:4px;padding:12px;margin-top:4px;font-family:var(--font-mono);font-size:13px;overflow-x:auto;max-height:300px;"></pre>
    </div>
  `, `
    <button class="btn btn-outline" onclick="closeModal()">关闭</button>
    <button class="btn btn-primary" onclick="runModelTest('${modelKey}')">运行测试</button>
  `);
};

window.runModelTest = async function(modelKey) {
  const input = document.getElementById('modelTestInput')?.value?.trim();
  const resultDiv = document.getElementById('modelTestResult');
  const resultContent = document.getElementById('modelTestResultContent');

  resultDiv.style.display = 'block';
  resultContent.textContent = '调用中...';

  try {
    const body = {};
    if (modelKey === 'text') {
      body.content = input || '你这个废物，滚远点';
    } else {
      body.fileName = input || '';
      const upload = document.getElementById('modelUpload')?.files?.[0];
      if (upload) {
        const form = new FormData();
        form.append('file', upload);
        const response = await fetch('/api/ai-backend/upload', {method: 'POST', body: form});
        const saved = await response.json();
        if (!response.ok || saved.error) throw new Error(saved.error || '上传失败');
        body.fileName = saved.fileName;
      }
    }

    const result = await API.post(`/ai-models/${modelKey}/test`, body);
    if (result.error) throw new Error(result.error);
    resultContent.textContent = JSON.stringify(result, null, 2);
    toast('模型调用成功', 'success');
  } catch (err) {
    resultContent.textContent = '错误: ' + err.message;
    toast('调用失败: ' + err.message, 'error');
  }
};
