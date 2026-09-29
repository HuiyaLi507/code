/** Actual local MP4 playback, including a clearly labelled synthetic test clip. */
registerPage('videos-new', async (container) => {
  container.innerHTML = '<div class="loading">加载中</div>';
  try {
    const records = await API.get('/local-recordings');
    container.innerHTML = `<div class="alert alert-info">本机录像目录中的实际视频。合成测试片段仅用于验证播放，不是摄像头录像。</div><div class="grid-2">${records.map(r => `
      <div class="card">
        <div class="card-title">${esc(r.demo ? '合成测试片段（8 秒）' : r.name)}</div>
        <video controls preload="metadata" style="width:100%;background:#000;border-radius:6px" src="${esc(r.url)}"></video>
        <div style="margin-top:8px;color:var(--text-secondary)">${esc(r.recorded_at)} · ${r.size_mb} MB</div>
      </div>`).join('') || '<div class="empty-state">暂无本地录像</div>'}</div>`;
  } catch (error) {
    container.innerHTML = `<div class="alert alert-danger">${esc(error.message)}</div>`;
  }
});
