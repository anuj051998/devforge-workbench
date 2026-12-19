export interface PdfMetric {
  label: string;
  value: string;
}

export interface PdfTable {
  title: string;
  headers: string[];
  rows: string[][];
}

export function exportReportAsPdf(options: {
  title: string;
  subtitle?: string;
  containerEl: HTMLElement | null;
  metrics: PdfMetric[];
  tables?: PdfTable[];
}) {
  const chartImages: Array<{ caption: string; dataUrl: string }> = [];
  if (options.containerEl) {
    const canvases = Array.from(options.containerEl.querySelectorAll('canvas'));
    canvases.forEach((canvas, idx) => {
      try {
        const card = canvas.closest('div.rounded-lg, div.rounded');
        const heading =
          card?.querySelector('h2, div.font-semibold')?.textContent?.trim() ??
          `Chart ${idx + 1}`;
        chartImages.push({
          caption: heading,
          dataUrl: canvas.toDataURL('image/png', 1.0),
        });
      } catch {
        // ignore tainted canvas
      }
    });
  }

  const esc = (s: string) =>
    String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const metricsHtml = options.metrics
    .map(
      (m) => `
      <div class="metric">
        <div class="metric-label">${esc(m.label)}</div>
        <div class="metric-value">${esc(m.value)}</div>
      </div>`
    )
    .join('');

  const chartsHtml = chartImages
    .map(
      (c) => `
      <div class="chart-card">
        <div class="chart-title">${esc(c.caption)}</div>
        <img src="${c.dataUrl}" alt="${esc(c.caption)}" />
      </div>`
    )
    .join('');

  const tablesHtml = (options.tables ?? [])
    .map(
      (t) => `
      <div class="section">
        <h3>${esc(t.title)}</h3>
        <table>
          <thead><tr>${t.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
          <tbody>
            ${t.rows
              .map(
                (r) => `<tr>${r.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>`
    )
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(options.title)}</title>
  <style>
    @page { size: landscape; margin: 14mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color: #18181b;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 12px;
    }
    .header {
      border-bottom: 2px solid #4f46e5;
      padding-bottom: 10px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    h1 { margin: 0; font-size: 20px; color: #111827; }
    .sub { color: #52525b; margin-top: 4px; font-size: 11px; }
    .ts { color: #71717a; font-size: 11px; font-family: monospace; }
    .metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 10px;
      margin-bottom: 18px;
    }
    .metric {
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 10px;
      background: #fafafa;
    }
    .metric-label { font-size: 10px; text-transform: uppercase; color: #71717a; font-weight: 600; }
    .metric-value { font-size: 16px; font-weight: 700; margin-top: 4px; font-family: monospace; color: #18181b; }
    .charts {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 14px;
      margin-bottom: 18px;
    }
    .chart-card {
      border: 1px solid #e4e4e7;
      border-radius: 8px;
      padding: 10px;
      background: #18181b;
      color: #f4f4f5;
      break-inside: avoid;
    }
    .chart-title { font-size: 11px; font-weight: 600; margin-bottom: 8px; color: #e4e4e7; }
    .chart-card img { width: 100%; height: auto; display: block; }
    .section { margin-top: 16px; break-inside: avoid; }
    h3 { margin: 0 0 8px 0; font-size: 13px; color: #18181b; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { border: 1px solid #e4e4e7; padding: 6px 8px; text-align: left; }
    th { background: #f4f4f5; font-weight: 600; color: #3f3f46; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${esc(options.title)}</h1>
      ${options.subtitle ? `<div class="sub">${esc(options.subtitle)}</div>` : ''}
    </div>
    <div class="ts">Generated: ${new Date().toLocaleString()}</div>
  </div>
  <div class="metrics">${metricsHtml}</div>
  ${chartImages.length > 0 ? `<div class="charts">${chartsHtml}</div>` : ''}
  ${tablesHtml}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => {
      if (iframe.parentNode) document.body.removeChild(iframe);
    }, 2000);
  }, 250);
}
