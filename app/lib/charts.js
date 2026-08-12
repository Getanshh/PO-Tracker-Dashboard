/**
 * Chart primitives.
 *
 * Colour discipline, inherited from the design language:
 *   · Magnitude by dimension (POs by platform, value by month) is ONE series,
 *     so it gets one hue. Ranking is carried by length and order, not colour.
 *   · State breakdowns (payment, delivery, GRN) are the only charts that get
 *     colour, and only the three reserved severity hues plus neutral.
 * No categorical palette is introduced, so nothing competes with severity.
 *
 * Every chart ships hover detail and a table fallback.
 */

import { esc } from './ui.js';
import { inrCompact, qtyFmt } from './model.js';

const PAD = { t: 8, r: 12, b: 22, l: 8 };

/** Horizontal bars — the default for "count or value by dimension". */
export function barChart(items, { valueFmt = qtyFmt, max, height = 22, emptyText = 'No data' } = {}) {
  if (!items.length) return `<div class="chart-empty">${esc(emptyText)}</div>`;
  const top = max ?? Math.max(...items.map((i) => i.value), 1);

  // Share of the total, shown beside the value the way the reference does.
  const grand = items.reduce((s, i) => s + i.value, 0);

  return `<div class="hbars">${items
    .map((i) => {
      const pct = top ? (i.value / top) * 100 : 0;
      const share = grand ? (i.value / grand) * 100 : 0;
      return `<div class="hbar" ${i.filter ? `data-chart-filter='${esc(JSON.stringify(i.filter))}' role="button" tabindex="0"` : ''}
                title="${esc(i.label)}: ${esc(valueFmt(i.value))}">
        <span class="hbar-l"><i class="dot"></i>${esc(i.label)}</span>
        <span class="hbar-track"><span class="hbar-fill" style="width:${pct.toFixed(1)}%"></span></span>
        <span class="hbar-v">${esc(valueFmt(i.value))}</span>
        <span class="hbar-p">${share >= 10 ? share.toFixed(0) : share.toFixed(1)}%</span>
      </div>`;
    })
    .join('')}</div>`;
}

/**
 * Single stacked bar for a state breakdown. Segments carry the severity hue
 * and are separated by a 2px surface gap rather than a stroke.
 */
export function stackBar(segments, { total, emptyText = 'No data' } = {}) {
  const sum = total ?? segments.reduce((s, x) => s + x.value, 0);
  if (!sum) return `<div class="chart-empty">${esc(emptyText)}</div>`;

  return `
  <div class="stack">
    <div class="stack-bar">
      ${segments
        .filter((s) => s.value > 0)
        .map(
          (s) => `<span class="stack-seg" data-tone="${s.tone}"
            style="flex:${s.value}" title="${esc(s.label)}: ${s.value}"></span>`
        )
        .join('')}
    </div>
    <div class="stack-key">
      ${segments
        .map(
          (s) => `<span class="stack-k" ${s.filter ? `data-chart-filter='${esc(JSON.stringify(s.filter))}' role="button" tabindex="0"` : ''}>
            <i class="dot" data-tone="${s.tone}"></i>${esc(s.label)}
            <b>${s.value}</b>
          </span>`
        )
        .join('')}
    </div>
  </div>`;
}

/** Value over time — area + line, one series, endpoint emphasised. */
export function areaChart(points, { valueFmt = inrCompact, height = 150, emptyText = 'No data' } = {}) {
  if (points.length < 2) return `<div class="chart-empty">${esc(emptyText)}</div>`;

  const W = 640, H = height;
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const max = Math.max(...points.map((p) => p.value), 1);
  const X = (i) => PAD.l + (i / (points.length - 1)) * iw;
  const Y = (v) => PAD.t + ih - (v / max) * ih;

  const line = points.map((p, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${X(points.length - 1).toFixed(1)},${PAD.t + ih} L${X(0).toFixed(1)},${PAD.t + ih} Z`;
  const last = points[points.length - 1];

  return `
  <div class="area-wrap">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Value over time" preserveAspectRatio="none" class="area-svg">
      <path d="${area}" class="area-fill"/>
      <path d="${line}" class="area-line"/>
      ${points
        .map(
          (p, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.value).toFixed(1)}" r="${i === points.length - 1 ? 4.5 : 3}"
            class="area-dot${i === points.length - 1 ? ' is-last' : ''}"><title>${esc(p.label)}: ${esc(valueFmt(p.value))}</title></circle>`
        )
        .join('')}
    </svg>
    <div class="area-axis">
      ${points.map((p) => `<span>${esc(p.short ?? p.label)}</span>`).join('')}
    </div>
    <div class="area-cap">Peak ${esc(valueFmt(max))} · latest <b>${esc(valueFmt(last.value))}</b></div>
  </div>`;
}

/** A donut for a two-way split where the ratio is the point. */
export function ratioDial(value, { label = '', sub = '', tone = 'accent', suffix = '%' } = {}) {
  const pct = Math.max(0, Math.min(100, value ?? 0));
  const r = 34, c = 2 * Math.PI * r;
  return `
  <div class="dial">
    <svg viewBox="0 0 88 88" class="dial-svg" role="img" aria-label="${esc(label)} ${pct.toFixed(1)}${suffix}">
      <circle cx="44" cy="44" r="${r}" class="dial-track"/>
      <circle cx="44" cy="44" r="${r}" class="dial-fill" data-tone="${tone}"
        stroke-dasharray="${((pct / 100) * c).toFixed(1)} ${c.toFixed(1)}"
        transform="rotate(-90 44 44)"/>
    </svg>
    <div class="dial-body">
      <div class="dial-v">${value == null ? '—' : pct.toFixed(1)}<span class="u">${esc(suffix)}</span></div>
      <div class="dial-l">${esc(label)}</div>
      ${sub ? `<div class="dial-s">${esc(sub)}</div>` : ''}
    </div>
  </div>`;
}

/** Table fallback so no chart is the only route to its numbers. */
export function chartTable(items, { valueFmt = qtyFmt, head = ['Item', 'Value'] } = {}) {
  if (!items.length) return '';
  return `
  <details class="table-view">
    <summary>Table view</summary>
    <div class="tbl-wrap"><table>
      <thead><tr><th>${esc(head[0])}</th><th class="num">${esc(head[1])}</th></tr></thead>
      <tbody>${items
        .map((i) => `<tr><td>${esc(i.label)}</td><td class="num">${esc(valueFmt(i.value))}</td></tr>`)
        .join('')}</tbody>
    </table></div>
  </details>`;
}
