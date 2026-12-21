const http = require('http');
const { URL } = require('url');

const HOST = process.env.GCS_UI_HOST || '127.0.0.1';
const PORT = Number(process.env.GCS_UI_PORT || 8082);
const GCS_EMULATOR_PORT = process.env.GCS_EMULATOR_PORT || '4443';
const GCS_HOST = (
  process.env.STORAGE_EMULATOR_HOST || `http://127.0.0.1:${GCS_EMULATOR_PORT}`
).replace(/\/+$/, '');
const BUCKET = process.env.GCS_BUCKET || 'openextract-raw-dev';

const gcsUrl = new URL(GCS_HOST);
const localHosts = new Set([
  '127.0.0.1',
  'localhost',
  '::1',
  '[::1]',
  'gcs-emulator',
]);
if (!localHosts.has(gcsUrl.hostname.toLowerCase())) {
  console.error(
    `[gcs-ui] Refusing to connect to non-local STORAGE_EMULATOR_HOST "${gcsUrl.hostname}".`
  );
  process.exit(1);
}

function fetchGcs(reqPath) {
  return new Promise((resolve, reject) => {
    http
      .get(`${GCS_HOST}${reqPath}`, (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode || 500,
            body: Buffer.concat(chunks),
          })
        );
      })
      .on('error', reject);
  });
}

function contentTypeFor(name) {
  const ext = name.split('.').pop().toLowerCase();
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'json') return 'application/json; charset=utf-8';
  if (ext === 'html' || ext === 'htm') return 'text/html; charset=utf-8';
  if (ext === 'csv' || ext === 'txt') return 'text/plain; charset=utf-8';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Local GCS Explorer · ${BUCKET}</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0f172a; color: #e2e8f0; }
  header { padding: 12px 20px; background: #1e293b; border-bottom: 1px solid #334155; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
  header h1 { margin: 0; font-size: 15px; font-weight: 600; }
  header .sub { font-size: 12px; color: #94a3b8; }
  main { display: grid; grid-template-columns: 300px 1fr; height: calc(100vh - 49px); }
  aside { border-right: 1px solid #334155; overflow-y: auto; padding: 12px; background: #111827; }
  section { overflow: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 14px; }
  input[type=search] { width: 100%; padding: 8px 10px; border-radius: 6px; border: 1px solid #334155; background: #1e293b; color: #e2e8f0; margin-bottom: 10px; font-size: 13px; }
  .group { margin-bottom: 12px; }
  .group-title { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #94a3b8; padding: 4px 6px; font-weight: 600; }
  .item { display: flex; justify-content: space-between; align-items: center; padding: 6px 8px; border-radius: 5px; cursor: pointer; font-size: 13px; color: #cbd5e1; }
  .item:hover { background: #1e293b; }
  .item.active { background: #1d4ed8; color: #fff; }
  .badge { font-size: 11px; color: #94a3b8; background: #1e293b; padding: 1px 7px; border-radius: 10px; }
  .item.active .badge { background: rgba(255,255,255,.2); color: #fff; }
  .meta { color: #94a3b8; font-size: 13px; display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }
  .meta strong { color: #f8fafc; font-family: ui-monospace, monospace; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; }
  th, td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #1e293b; white-space: nowrap; }
  th { position: sticky; top: 0; background: #1e293b; color: #94a3b8; font-weight: 600; }
  tr:hover td { background: #1e293b66; }
  .actions { display: flex; gap: 6px; }
  a.btn, button.btn { display: inline-block; background: #334155; color: #e2e8f0; border: 0; text-decoration: none; padding: 4px 10px; border-radius: 5px; font-size: 12px; cursor: pointer; }
  a.btn.primary, button.btn.primary { background: #2563eb; color: #fff; }
  a.btn:hover, button.btn:hover { filter: brightness(1.12); }
  #preview { display: none; border: 1px solid #334155; border-radius: 8px; background: #111827; overflow: hidden; }
  #preview-bar { display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: #1e293b; font-size: 12.5px; }
  #preview-body { max-height: 46vh; overflow: auto; }
  #preview-body pre { margin: 0; padding: 12px; font-size: 12px; white-space: pre-wrap; word-break: break-word; }
  #preview-body iframe { width: 100%; height: 46vh; border: 0; background: #fff; }
</style>
</head>
<body>
<header>
  <h1>Local GCS Explorer · <code>gs://${BUCKET}</code></h1>
  <div class="sub" id="stats">Loading...</div>
</header>
<main>
  <aside>
    <input type="search" id="filter" placeholder="Filter region or source..." oninput="renderSidebar()" />
    <div id="sidebar">Loading...</div>
  </aside>
  <section>
    <div id="preview">
      <div id="preview-bar">
        <span id="preview-title"></span>
        <button class="btn" onclick="closePreview()">Close</button>
      </div>
      <div id="preview-body"></div>
    </div>
    <div id="content"><div class="meta">Select a source on the left.</div></div>
  </section>
</main>
<script>
let items = [];
let selectedPrefix = null;

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function fmtSize(b) {
  b = Number(b || 0);
  if (b < 1024) return b + ' B';
  if (b < 1048576) return (b / 1024).toFixed(1) + ' KB';
  return (b / 1048576).toFixed(2) + ' MB';
}

async function init() {
  const res = await fetch('/api/objects').then(r => r.json());
  items = res.items || [];
  const totalBytes = items.reduce((s, i) => s + Number(i.size || 0), 0);
  document.getElementById('stats').textContent =
    items.length.toLocaleString() + ' objects · ' + fmtSize(totalBytes);
  renderSidebar();
  if (items.length) {
    selectPrefix(items[0].name.split('/').slice(0, 3).join('/'));
  }
}

function renderSidebar() {
  const q = document.getElementById('filter').value.toLowerCase();
  const groups = {};
  for (const it of items) {
    const parts = it.name.split('/');
    const region = parts[0] || '(root)';
    const prefix = parts.length >= 3 ? parts.slice(0, 3).join('/') : region;
    if (q && !prefix.toLowerCase().includes(q)) continue;
    if (!groups[region]) groups[region] = {};
    groups[region][prefix] = (groups[region][prefix] || 0) + 1;
  }
  const html = Object.entries(groups).sort().map(([region, prefixes]) =>
    '<div class="group"><div class="group-title">' + esc(region) + '</div>' +
    Object.entries(prefixes).sort().map(([prefix, count]) => {
      const label = prefix.split('/')[2] || prefix;
      const cls = selectedPrefix === prefix ? 'item active' : 'item';
      return '<div class="' + cls + '" data-prefix="' + esc(prefix) + '" onclick="selectPrefix(this.dataset.prefix)">' +
        '<span>' + esc(label) + '</span><span class="badge">' + count + '</span></div>';
    }).join('') + '</div>'
  ).join('');
  document.getElementById('sidebar').innerHTML = html || '<div class="meta">No matches</div>';
}

function selectPrefix(prefix) {
  selectedPrefix = prefix;
  closePreview();
  renderSidebar();
  const files = items
    .filter(it => it.name === prefix || it.name.startsWith(prefix + '/'))
    .sort((a, b) => b.name.localeCompare(a.name));
  const totalBytes = files.reduce((s, f) => s + Number(f.size || 0), 0);
  const rows = files.map(f => {
    const fname = f.name.startsWith(prefix + '/') ? f.name.slice(prefix.length + 1) : f.name;
    const ext = fname.includes('.') ? fname.split('.').pop().toLowerCase() : '';
    const viewUrl = '/api/file?name=' + encodeURIComponent(f.name);
    const dlUrl = viewUrl + '&download=1';
    const canPreview = ['json', 'txt', 'csv', 'pdf'].includes(ext);
    return '<tr>' +
      '<td><code>' + esc(fname) + '</code></td>' +
      '<td>' + esc(ext.toUpperCase() || '-') + '</td>' +
      '<td>' + fmtSize(f.size) + '</td>' +
      '<td class="actions">' +
        (canPreview ? '<button class="btn primary" data-name="' + esc(f.name) + '" data-ext="' + esc(ext) + '" onclick="openPreview(this.dataset.name, this.dataset.ext)">Preview</button>' : '') +
        '<a class="btn" href="' + viewUrl + '" target="_blank" rel="noopener">Open</a>' +
        '<a class="btn" href="' + dlUrl + '">Download</a>' +
      '</td></tr>';
  }).join('');
  document.getElementById('content').innerHTML =
    '<div class="meta"><strong>gs://${BUCKET}/' + esc(prefix) + '/</strong><span>' +
    files.length + ' files · ' + fmtSize(totalBytes) + '</span></div>' +
    '<table><thead><tr><th>File</th><th>Type</th><th>Size</th><th>Actions</th></tr></thead><tbody>' +
    rows + '</tbody></table>';
}

async function openPreview(name, ext) {
  const box = document.getElementById('preview');
  const title = document.getElementById('preview-title');
  const body = document.getElementById('preview-body');
  const url = '/api/file?name=' + encodeURIComponent(name);
  title.textContent = name;
  box.style.display = 'block';
  if (ext === 'pdf') {
    body.innerHTML = '<iframe src="' + url + '"></iframe>';
  } else {
    body.innerHTML = '<pre>Loading...</pre>';
    const txt = await fetch(url).then(r => r.text());
    let formatted = txt;
    if (ext === 'json') {
      try { formatted = JSON.stringify(JSON.parse(txt), null, 2); } catch {}
    }
    body.innerHTML = '<pre>' + esc(formatted.slice(0, 200000)) + '</pre>';
  }
}

function closePreview() {
  document.getElementById('preview').style.display = 'none';
  document.getElementById('preview-body').innerHTML = '';
}

init();
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(HTML);
      return;
    }
    if (url.pathname === '/api/objects') {
      const r = await fetchGcs(
        `/storage/v1/b/${encodeURIComponent(BUCKET)}/o`
      );
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      res.end(r.body);
      return;
    }
    if (url.pathname === '/api/file') {
      const name = url.searchParams.get('name') || '';
      if (!name) {
        res.writeHead(400);
        res.end('Missing name');
        return;
      }
      const download = url.searchParams.get('download') === '1';
      const r = await fetchGcs(
        `/storage/v1/b/${encodeURIComponent(BUCKET)}/o/${encodeURIComponent(
          name
        )}?alt=media`
      );
      const safeFilename = name
        .split('/')
        .pop()
        .replace(/[^a-zA-Z0-9._-]/g, '_');
      res.writeHead(r.status, {
        'Content-Type': download
          ? 'application/octet-stream'
          : contentTypeFor(name),
        'Content-Disposition': `${
          download ? 'attachment' : 'inline'
        }; filename="${safeFilename}"`,
      });
      res.end(r.body);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(err.message);
  }
});

server.listen(PORT, HOST, () => {
  console.log(
    `[gcs-ui] Local GCS Explorer running at http://${HOST}:${PORT} (bucket: ${BUCKET}, host: ${GCS_HOST})`
  );
});
