/** Masters (org CRUD), catalogue browsers and data health. */

import { ENTITIES, byId, usageCount } from '../lib/org.js';
import { SKUS, RATE_CARD, FORMAT_CODE_MAP, DUPLICATE_EANS, SKU_BY_CODE } from '../generated/seed.js';
import * as M from '../lib/model.js';
import { esc, glyph } from '../lib/ui.js';

/* ------------------------------------------------------------- masters --- */

/**
 * Formats, platforms, brands and the rest are data. Adding a platform is a row,
 * not a deploy — that is the whole point of this screen.
 */
export function mastersView(org, pos, type = 'formats', q = '') {
  const def = ENTITIES[type];
  const needle = q.trim().toLowerCase();
  const list = (org[type] ?? []).filter((r) =>
    !needle || Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(needle))
  );

  const tabs = Object.entries(ENTITIES)
    .map(([k, v]) => `<button class="fchip" data-master-tab="${k}" data-on="${type === k}">
      ${esc(v.plural)}<span class="c">${(org[k] ?? []).length}</span></button>`)
    .join('');

  const rows = list.map((rec) => {
    const used = usageCount(pos, type, rec.id);
    const extra = def.fields
      .filter((f) => f.k !== 'name')
      .map((f) => {
        const v = rec[f.k];
        if (f.ref) return byId(org, f.ref, v)?.name ?? '—';
        if (f.type === 'bool') return v ? 'Yes' : 'No';
        return v ?? '—';
      });
    return `<tr ${rec.active === false ? 'class="is-archived"' : ''}>
      <td><b>${esc(rec.name)}</b>${rec.active === false ? ' <span class="tag" data-tone="muted">Archived</span>' : ''}</td>
      ${extra.map((v) => `<td>${esc(v)}</td>`).join('')}
      <td class="num">${used}</td>
      <td class="row-actions">
        <button class="btn btn-sm" data-edit-entity="${esc(type)}" data-id="${esc(rec.id)}">Edit</button>
        ${rec.active === false
          ? `<button class="btn btn-sm" data-restore-entity="${esc(type)}" data-id="${esc(rec.id)}">Restore</button>`
          : `<button class="btn btn-sm" data-archive-entity="${esc(type)}" data-id="${esc(rec.id)}">Archive</button>`}
        ${used === 0 ? `<button class="btn btn-sm" data-v="quiet" data-delete-entity="${esc(type)}" data-id="${esc(rec.id)}">Delete</button>` : ''}
      </td>
    </tr>`;
  }).join('');

  return `
  <section class="stack-lg">
    <div class="filterbar">${tabs}</div>

    <div>
      <div class="sec-row">
        <div><h2 class="sec">${esc(def.plural)}</h2><div class="sec-note">${esc(def.hint)}</div></div>
        <div class="chip-row">
          <input class="search" id="master-search" type="search" placeholder="Search…" value="${esc(q)}">
          <button class="btn" data-v="primary" data-new-entity="${esc(type)}">Add ${esc(def.label.toLowerCase())}</button>
        </div>
      </div>
      ${list.length ? `<div class="tbl-wrap"><table>
        <thead><tr>
          <th>${esc(def.fields[0].label)}</th>
          ${def.fields.slice(1).map((f) => `<th>${esc(f.label)}</th>`).join('')}
          <th class="num">In use</th><th></th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table></div>`
      : `<div class="empty"><div class="empty-t">No ${esc(def.plural.toLowerCase())} yet</div>
         <div class="empty-s">${esc(def.hint)}</div>
         <button class="btn" data-v="primary" data-new-entity="${esc(type)}">Add ${esc(def.label.toLowerCase())}</button></div>`}
      <p class="sec-note" style="margin-top:var(--s3);max-width:70ch">
        Records are <b>archived, never deleted</b> once a PO references them — a PO from last year must still
        resolve the platform it was raised against. Delete is only offered while a record is unused.
      </p>
    </div>
  </section>`;
}

export function entityForm(org, type, rec = {}) {
  const def = ENTITIES[type];
  const field = (f) => {
    if (f.ref) {
      const opts = (org[f.ref] ?? []).filter((r) => r.active !== false);
      return `<select class="inp" data-ef="${f.k}" id="ef-${f.k}">
        <option value="">— select —</option>
        ${opts.map((o) => `<option value="${esc(o.id)}" ${rec[f.k] === o.id ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}
      </select>`;
    }
    if (f.options) {
      return `<select class="inp" data-ef="${f.k}" id="ef-${f.k}">
        ${f.options.map((o) => `<option value="${esc(o)}" ${rec[f.k] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
      </select>`;
    }
    // A process rule that reads off a record — advance exemption, direct
    // invoicing — is a yes/no, and must read as one.
    if (f.type === 'bool') {
      return `<select class="inp" data-ef="${f.k}" id="ef-${f.k}">
        <option value="no" ${rec[f.k] ? '' : 'selected'}>No</option>
        <option value="yes" ${rec[f.k] ? 'selected' : ''}>Yes</option>
      </select>`;
    }
    return `<input class="inp ${f.mono ? 'mono' : ''}" id="ef-${f.k}" data-ef="${f.k}"
      type="${f.type ?? 'text'}" value="${esc(rec[f.k] ?? '')}">`;
  };

  return `
  <div class="drawer-head">
    <div><div class="drawer-title">
      ${rec.id ? 'Edit' : 'Add'} ${esc(def.label.toLowerCase())}</div>
      <div class="drawer-sub">${esc(def.hint)}</div></div>
    <button class="btn" data-close-drawer>Cancel</button>
  </div>
  <div class="drawer-body">
    <div class="card"><div class="form-grid">
      ${def.fields.map((f) => `<div class="form-row">
        <label for="ef-${f.k}">${esc(f.label)}${f.required ? ' *' : ''}</label>${field(f)}
        ${f.hint ? `<span class="hint" style="margin-top:2px">${esc(f.hint)}</span>` : ''}
      </div>`).join('')}
    </div></div>
    <div class="form-actions">
      <button class="btn" data-close-drawer>Cancel</button>
      <button class="btn" data-v="primary" data-save-entity="${esc(type)}" data-id="${esc(rec.id ?? '')}" data-autofocus>
        ${rec.id ? 'Save changes' : 'Add'}
      </button>
    </div>
  </div>`;
}

/* -------------------------------------------------------------- health --- */

export function healthView(rows, resolutions) {
  const unresolved = rows.flatMap((r) => r.po.lines.filter((l) => l.unresolved).map((l) => ({ r, l })));
  const resolvedCount = DUPLICATE_EANS.filter((d) => resolutions[d.ean]).length;
  const reviewRows = FORMAT_CODE_MAP.filter((m) => m.note);
  const noRate = SKUS.filter((s) => s.status === 'Active' && !RATE_CARD.some((r) => r.code === s.code));

  const dupes = DUPLICATE_EANS.map((d) => {
    const cands = d.codes.map((c) => SKU_BY_CODE.get(c)).filter(Boolean);
    const decided = resolutions[d.ean];
    return `<tr>
      <td class="mono sm">${esc(d.ean)}</td>
      <td>${cands.map((c) => `<div class="cand${decided === c.code ? ' is-picked' : ''}">
        <b>${esc(c.code)}</b> ${esc(c.desc)}${decided === c.code ? ' <span class="cand-tag">PO SKU</span>' : ''}</div>`).join('')}</td>
      <td>${decided
        ? `<div class="chip-row"><span class="chip" data-band="track">${glyph('track')}Resolved → ${esc(decided)}</span>
           <button class="btn btn-sm" data-unresolve-ean="${esc(d.ean)}">Change</button></div>`
        : `<div class="chip-row">${cands.map((c) => `<button class="btn btn-sm"
             data-pick-ean="${esc(d.ean)}" data-pick-code="${esc(c.code)}" title="${esc(c.desc)}">Use ${esc(c.code)}</button>`).join('')}</div>
           <div class="hint">${d.kind === 'legacy-duplicate'
             ? 'Legacy <code>***</code> duplicate — pick the real record.'
             : 'Shared barcode — pick the pack this EAN means on a PO.'}</div>`}</td>
    </tr>`;
  }).join('');

  return `
  <section class="stack-lg">
    <div class="kpis kpis-dense">
      <div class="kpi"><span class="kpi-l">SKUs in master</span><span class="kpi-v">${SKUS.length}</span></div>
      <div class="kpi" ${DUPLICATE_EANS.length - resolvedCount ? 'data-alarm="true"' : ''}>
        <span class="kpi-l">Unresolved barcodes</span><span class="kpi-v">${DUPLICATE_EANS.length - resolvedCount}</span>
        <span class="kpi-split"><span><b>${resolvedCount}</b> of ${DUPLICATE_EANS.length} decided</span></span></div>
      <div class="kpi" ${unresolved.length ? 'data-tone="act"' : ''}>
        <span class="kpi-l">Unmapped PO lines</span><span class="kpi-v">${unresolved.length}</span>
        <span class="kpi-split"><span>blocking <b>${new Set(unresolved.map((u) => u.r.po.id)).size}</b> POs</span></span></div>
      <div class="kpi"><span class="kpi-l">SKUs on base rate</span><span class="kpi-v">${noRate.length}</span>
        <span class="kpi-split"><span>no platform rate card row</span></span></div>
    </div>

    ${unresolved.length ? `
    <div>
      <div class="sec-row"><h2 class="sec">Unmapped PO lines</h2><span class="sec-note">Block invoicing</span></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>PO</th><th>On the PO</th><th>Why</th><th>Suggested</th><th></th></tr></thead>
        <tbody>${unresolved.map(({ r, l }) => `<tr>
          <td class="mono sm">${esc(r.po.poNumber)}</td>
          <td>${esc(l.rawDesc ?? l.articleCode ?? l.ean ?? '—')}</td>
          <td>${esc(l.why ?? '')}</td>
          <td>${l.candidates?.length ? `<b>${esc(l.candidates[0])}</b> ${esc(SKU_BY_CODE.get(l.candidates[0])?.desc ?? '')}` : '<span class="dim">none</span>'}</td>
          <td><button class="btn btn-sm" data-open-po="${esc(r.po.id)}">Open PO</button></td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>` : ''}

    <div>
      <div class="sec-row"><h2 class="sec">Duplicate barcodes</h2>
        <span class="sec-note">EAN → SKU is ambiguous for these</span></div>
      <p class="sec-note" style="max-width:78ch;margin-bottom:var(--s3)">
        Two root causes, two fixes. A ₹10 pack sharing a barcode with its 140/150 g sibling is a real packaging
        fact — pick which SKU that barcode means on a PO. A <code>***</code> record is a data error — pick the real
        one. <b>Once picked, that barcode stops blocking every future PO.</b>
      </p>
      <div class="tbl-wrap"><table>
        <thead><tr><th>EAN</th><th>Candidates</th><th>Resolution</th></tr></thead>
        <tbody>${dupes}</tbody></table></div>
    </div>

    ${reviewRows.length ? `
    <div>
      <div class="sec-row"><h2 class="sec">Mappings flagged for review</h2></div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Platform</th><th>Article code</th><th>Maps to</th><th>Note</th></tr></thead>
        <tbody>${reviewRows.map((m) => `<tr>
          <td>${esc(m.format)}</td>
          <td class="mono sm">${esc(m.articleCode ?? '—')}</td>
          <td>${m.code ? `<b>${esc(m.code)}</b> ${esc(SKU_BY_CODE.get(m.code)?.desc ?? '')}` : '<span class="dim">unmapped</span>'}</td>
          <td><span class="chip" data-band="act">${glyph('act')}${esc(m.note)}</span></td>
        </tr>`).join('')}</tbody>
      </table></div>
    </div>` : ''}
  </section>`;
}

/* ------------------------------------------------------------- catalogue -- */

export function catalogueView(tab = 'sku', q = '') {
  const needle = q.trim().toLowerCase();
  const match = (...f) => !needle || f.some((x) => String(x ?? '').toLowerCase().includes(needle));
  let table = '', count = 0;

  if (tab === 'sku') {
    const rows = SKUS.filter((s) => match(s.code, s.desc, s.ean, s.hsn));
    count = rows.length;
    table = `<table><thead><tr><th>Code</th><th>Description</th><th>EAN</th><th class="num">MRP</th>
      <th class="num">Case</th><th class="num">Base rate</th><th>HSN</th></tr></thead>
      <tbody>${rows.slice(0, 400).map((s) => `<tr>
        <td class="mono"><b>${esc(s.code)}</b></td><td>${esc(s.desc)}</td>
        <td class="mono sm">${esc(s.ean)}</td><td class="num">${s.mrp}</td>
        <td class="num">${s.caseSize}</td><td class="num">${s.baseRate.toFixed(2)}</td>
        <td class="mono sm">${esc(s.hsn)}</td></tr>`).join('')}</tbody></table>`;
  } else if (tab === 'rate') {
    const rows = RATE_CARD.filter((r) => match(r.code, r.format, SKU_BY_CODE.get(r.code)?.desc));
    count = rows.length;
    table = `<table><thead><tr><th>Code</th><th>Description</th><th>Platform</th>
      <th class="num">Rate</th><th class="num">Base</th></tr></thead>
      <tbody>${rows.map((r) => `<tr>
        <td class="mono"><b>${esc(r.code)}</b></td><td>${esc(SKU_BY_CODE.get(r.code)?.desc ?? '—')}</td>
        <td>${esc(r.format)}</td><td class="num">${r.rate.toFixed(2)}</td>
        <td class="num">${SKU_BY_CODE.get(r.code)?.baseRate.toFixed(2) ?? '—'}</td></tr>`).join('')}</tbody></table>`;
  } else {
    const rows = FORMAT_CODE_MAP.filter((m) => match(m.format, m.articleCode, m.ean, m.code, m.note));
    count = rows.length;
    table = `<table><thead><tr><th>Platform</th><th>Article code</th><th>EAN</th><th>Maps to</th><th>Note</th></tr></thead>
      <tbody>${rows.map((m) => `<tr>
        <td>${esc(m.format)}</td><td class="mono sm">${esc(m.articleCode ?? '—')}</td>
        <td class="mono sm">${esc(m.ean ?? '—')}</td>
        <td>${m.code ? `<b>${esc(m.code)}</b> ${esc(SKU_BY_CODE.get(m.code)?.desc ?? '')}` : '<span class="dim">unmapped</span>'}</td>
        <td>${esc(m.note ?? '')}</td></tr>`).join('')}</tbody></table>`;
  }

  return `
  <section class="stack-lg">
    <div class="filterbar">
      <button class="fchip" data-cat-tab="sku" data-on="${tab === 'sku'}">SKU master<span class="c">${SKUS.length}</span></button>
      <button class="fchip" data-cat-tab="rate" data-on="${tab === 'rate'}">Rate card<span class="c">${RATE_CARD.length}</span></button>
      <button class="fchip" data-cat-tab="map" data-on="${tab === 'map'}">Code map<span class="c">${FORMAT_CODE_MAP.length}</span></button>
      <input class="search" id="cat-search" type="search" placeholder="Search…" value="${esc(q)}">
      <span style="margin-left:auto" class="sec-note">${count} rows${tab === 'sku' && count > 400 ? ' · first 400' : ''}</span>
    </div>
    <div class="tbl-wrap">${table}</div>
    <p class="sec-note" style="max-width:76ch">
      The product catalogue compiles from <code>data/*.csv</code> at build time — edit those files and redeploy.
      Business masters (formats, platforms, brands) are editable live under <b>Masters</b>.
    </p>
  </section>`;
}
