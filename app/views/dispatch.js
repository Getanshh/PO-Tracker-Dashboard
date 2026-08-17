/**
 * The dispatch desk.
 *
 * Dispatch_Working.xlsx is a column of nineteen workings with their check
 * points. On paper it is a checklist; here it is a set of queues, because the
 * question the desk actually asks is never "what is step 11" — it is "what is
 * waiting on me right now, and in what order do I load it".
 *
 * The release order is the sheet's own: Walmart, Reliance, Trent, Zepto,
 * Swiggy, Innovative, Blinkit. It is carried on the platform records, so a
 * change of priority is an edit on the Masters screen, not a change here.
 */

import * as M from '../lib/model.js';
import * as W from '../lib/workflow.js';
import { esc, glyph } from '../lib/ui.js';

const sum = (a, f) => a.reduce((s, r) => s + f(r), 0);

const ico = (id) =>
  `<span class="kpi-ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
    stroke-linecap="round" stroke-linejoin="round"><use href="#i-${id}"/></svg></span>`;

const tile = ({ label, value, sub, filter, alarm, tone, icon = 'doc' }) => `
  <button class="kpi" ${alarm ? 'data-alarm="true"' : ''} ${tone ? `data-tone="${tone}"` : ''}
    data-kpi='${esc(JSON.stringify(filter ?? {}))}'>
    <span class="kpi-l">${ico(icon)}${esc(label)}</span>
    <span class="kpi-v">${value}</span>
    ${sub ? `<span class="kpi-split"><span>${sub}</span></span>` : ''}
  </button>`;

/* ------------------------------------------------------------- a queue --- */

/**
 * A queue is a filter plus the one action that clears it. Nothing here is a
 * list you merely look at — every row leaves with a button.
 */
function queue({ title, note, rows, step, cta, tone = 'muted', empty }) {
  if (!rows.length) return `
    <div>
      <div class="sec-row"><h2 class="sec">${esc(title)}</h2>
        <span class="sec-note">${esc(note)}</span></div>
      <div class="mini-empty">${esc(empty)}</div>
    </div>`;

  return `
  <div>
    <div class="sec-row"><h2 class="sec">${esc(title)}</h2>
      <span class="sec-note">${esc(note)} · ${rows.length}</span></div>
    <div class="tbl-wrap"><table>
      <thead><tr><th>PO</th><th>Customer</th><th>Drop point</th>
        <th class="num">Qty</th><th class="num">Value</th><th>State</th><th></th></tr></thead>
      <tbody>${rows.map((r) => `<tr class="po-tr" data-open-po="${esc(r.po.id)}" tabindex="0" data-band="${r.p.band}">
        <td><span class="po-num">${esc(r.po.poNumber)}</span>
          <div class="td-sub">${esc(M.fmtDateShort(r.po.poDate))} · exp ${esc(M.fmtDateShort(r.po.poExpiry))}</div></td>
        <td>${esc(r.platformName)}<div class="td-sub">${esc(r.formatName)}</div></td>
        <td class="sm">${esc(r.po.dcLocation)}<div class="td-sub">${esc(r.locationName)}</div></td>
        <td class="num">${M.qtyFmt(M.poQty(r.po))}</td>
        <td class="num">${esc(M.inrCompact(r.p.value))}</td>
        <td><span class="chip" data-band="${r.p.band}">${glyph(r.p.band)}${esc(M.bandLabel(r.p))}</span></td>
        <td class="row-actions">
          <button class="btn btn-sm" data-v="${tone === 'breach' ? 'danger' : 'primary'}"
            data-step="${esc(step)}" data-po="${esc(r.po.id)}">${esc(cta)}</button>
        </td>
      </tr>`).join('')}</tbody>
    </table></div>
  </div>`;
}

/* ------------------------------------------------------------ the view --- */

export function dispatchView(rows, org, today = new Date()) {
  const live = rows.filter((r) => !M.TERMINAL_STATUSES.has(r.p.status) && r.p.status !== M.STATUS.ON_HOLD);

  /* ---- the nine queues, in the sheet's own order ---- */
  const toVerify = live.filter((r) => !r.po.verifiedDate && !r.p.correctionOpen);
  const withBuyer = live.filter((r) => r.p.correctionOpen);
  const toPi = live.filter((r) => r.po.verifiedDate && !r.po.piNo);
  const awaitingAdvance = live.filter((r) => r.p.advancePending && r.po.piNo && !r.po.dispatchDate);
  const toReady = live.filter((r) => r.po.piNo && !r.po.challanDate);
  const partReady = live.filter((r) => r.po.challanDate && r.p.ready.started && !r.p.ready.full && !r.po.dispatchDate);
  const awaitingVehicle = live.filter((r) => r.po.challanDate && !M.freightFinalised(r.po) && !r.po.dispatchDate);
  const toInvoice = live.filter((r) => r.po.challanDate && !r.po.invoiceNo);
  const noEway = live.filter((r) => r.po.invoiceNo && !r.po.ewayBillNo && !r.po.dispatchDate);
  const toLoad = live.filter((r) => r.po.invoiceNo && r.po.ewayBillNo && !r.po.dispatchDate)
    .sort((a, b) => a.releaseRank - b.releaseRank || M.byPriority(a, b));
  const noLr = live.filter((r) => r.po.dispatchDate && !r.po.lrNo);
  const toAppoint = live.filter((r) => r.po.dispatchDate && !r.po.appointmentDate);
  const apptClash = live.filter((r) => r.p.apptPastValidity);
  const toConfirm = live.filter((r) => r.po.appointmentDate && !r.po.deliveryDate &&
    r.po.appointmentDate <= M.toISO(today));

  /* ---- the two response clocks ---- */
  const withSla = rows.filter((r) => r.p.sla);
  const slaMissed = withSla.filter((r) => r.p.sla.breached);
  const ackMins = withSla.map((r) => r.p.sla.ackMins).filter((v) => v != null);
  const piMins = withSla.map((r) => r.p.sla.piMins).filter((v) => v != null);
  const mean = (xs) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

  const kpis = [
    tile({ icon: 'doc', label: 'To verify', value: toVerify.length,
      filter: { status: M.STATUS.PENDING }, tone: toVerify.length ? 'act' : null }),
    tile({ icon: 'alert', label: 'With the buyer', value: withBuyer.length,
      filter: { verification: 'correction' }, alarm: withBuyer.length > 0 }),
    tile({ icon: 'doc', label: 'PI to raise', value: toPi.length, filter: { piStatus: 'pending', status: M.STATUS.VERIFIED } }),
    tile({ icon: 'rupee', label: 'Advance pending', value: awaitingAdvance.length,
      filter: { advanceStatus: 'pending' }, alarm: awaitingAdvance.length > 0,
      sub: `${M.inrCompact(sum(awaitingAdvance, (r) => r.p.value))} held up` }),
    tile({ icon: 'box', label: 'Part ready', value: partReady.length, filter: { readiness: 'part' },
      sub: `${M.qtyFmt(sum(partReady, (r) => r.p.ready.pending))} pcs pending` }),
    tile({ icon: 'truck', label: 'Vehicle to finalise', value: awaitingVehicle.length, filter: { freightStatus: 'pending' } }),
    tile({ icon: 'doc', label: 'Invoiced, no e-way', value: noEway.length, filter: { ewayStatus: 'missing' },
      alarm: noEway.length > 0 }),
    tile({ icon: 'box', label: 'Ready to load', value: toLoad.length, filter: { status: M.STATUS.INVOICED },
      sub: toLoad.length ? `first: ${esc(toLoad[0].platformName)}` : '' }),
    tile({ icon: 'cal', label: 'Appointment to take', value: toAppoint.length,
      filter: { status: M.STATUS.DISPATCHED }, tone: toAppoint.length ? 'act' : null }),
    tile({ icon: 'alert', label: 'Appointment past expiry', value: apptClash.length,
      filter: { validity: 'clash' }, alarm: apptClash.length > 0 }),
    tile({ icon: 'clock', label: 'Response SLA missed', value: slaMissed.length, filter: { slaStatus: 'breached' },
      alarm: slaMissed.length > 0, sub: `${withSla.length - slaMissed.length} of ${withSla.length} met` }),
    tile({ icon: 'truck', label: 'LR to collect', value: noLr.length, filter: {},
      tone: noLr.length ? 'act' : null }),
  ].join('');

  /* ---- the release board ---- */
  const ranked = [...new Map(org.platforms
    .filter((p) => Number(p.releasePriority) > 0)
    .sort((a, b) => a.releasePriority - b.releasePriority)
    .map((p) => [p.id, p])).values()];

  const releaseBoard = toLoad.length ? `
    <div class="tbl-wrap"><table>
      <thead><tr><th class="num">#</th><th>PO</th><th>Customer</th><th>Drop point</th>
        <th class="num">Boxes</th><th class="num">Value</th><th>Vehicle</th><th></th></tr></thead>
      <tbody>${toLoad.map((r, i) => `<tr class="po-tr" data-open-po="${esc(r.po.id)}" tabindex="0">
        <td class="num"><b>${i + 1}</b></td>
        <td><span class="po-num">${esc(r.po.poNumber)}</span></td>
        <td>${esc(r.platformName)}${r.releaseRank < 999
          ? ` <span class="tag" data-tone="clear">Priority ${r.releaseRank}</span>`
          : ' <span class="tag" data-tone="muted">Unranked</span>'}</td>
        <td class="sm">${esc(r.po.dcLocation)}</td>
        <td class="num">${r.po.packages ?? Math.max(1, Math.round(M.poQty(r.po) / 120))}</td>
        <td class="num">${esc(M.inrCompact(r.p.value))}</td>
        <td class="sm">${esc(r.po.freight?.finalVendor ?? '—')}</td>
        <td class="row-actions">
          <button class="btn btn-sm" data-v="primary" data-step="dispatch" data-po="${esc(r.po.id)}">Dispatch</button>
        </td>
      </tr>`).join('')}</tbody>
    </table></div>` : '<div class="mini-empty">Nothing is invoiced and waiting to load.</div>';

  /* ---- the label sequence, exactly as the sheet prints it ---- */
  const labelCard = `
    <div class="card">
      <div class="sec-row"><h2 class="sec">Label sequence</h2>
        <span class="sec-note">Printed in this order</span></div>
      <ol class="seq">${W.LABEL_SEQUENCE.map((l, i) =>
        `<li><span class="seq-n">${i + 1}</span><span>${esc(l)}</span></li>`).join('')}</ol>
    </div>`;

  const releaseCard = `
    <div class="card">
      <div class="sec-row"><h2 class="sec">Release order</h2>
        <span class="sec-note">Edited on the Masters screen</span></div>
      <ol class="seq">${ranked.map((p) =>
        `<li><span class="seq-n">${p.releasePriority}</span><span>${esc(p.name)}</span></li>`).join('')}</ol>
      <p class="hint" style="max-width:44ch">Platforms without a rank load last, in the order they were raised.</p>
    </div>`;

  return `
  <section class="stack-lg">
    <div>
      <div class="sec-row"><h2 class="sec">The desk</h2>
        <span class="sec-note">Every tile opens its list</span></div>
      <div class="kpis kpis-dense">${kpis}</div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="sec-row"><h2 class="sec">Response times</h2>
          <span class="sec-note">Measured from PO receipt</span></div>
        <div class="stack-sm">
          <div class="meter" data-band="${mean(ackMins) > W.SLA.acknowledge.minutes ? 'act' : 'track'}">
            <div class="meter-top"><span class="dim">Validate — target ${W.SLA.acknowledge.minutes} min</span>
              <span class="mv">${mean(ackMins) ?? '—'} min</span></div>
            <div class="meter-track">
              <div class="meter-fill" style="width:${Math.min(100, ((mean(ackMins) ?? 0) / (W.SLA.acknowledge.minutes * 2)) * 100)}%"></div>
              <span class="meter-tick" style="left:50%"></span></div>
          </div>
          <div class="meter" data-band="${mean(piMins) > W.SLA.pi.minutes ? 'act' : 'track'}">
            <div class="meter-top"><span class="dim">Proforma invoice — target ${W.SLA.pi.minutes} min</span>
              <span class="mv">${mean(piMins) ?? '—'} min</span></div>
            <div class="meter-track">
              <div class="meter-fill" style="width:${Math.min(100, ((mean(piMins) ?? 0) / (W.SLA.pi.minutes * 2)) * 100)}%"></div>
              <span class="meter-tick" style="left:50%"></span></div>
          </div>
        </div>
        <p class="hint" style="max-width:52ch">
          Mean across ${withSla.length} POs that carry a receipt timestamp. The two targets are the
          sheet's own: validate within 5 minutes, PI within 20.
        </p>
      </div>
      ${releaseCard}
      ${labelCard}
      <div class="card">
        <div class="sec-row"><h2 class="sec">Today at the gate</h2></div>
        <div class="recon">
          ${[['Loading', toLoad.length], ['In transit', rows.filter((r) => r.po.dispatchDate && !r.po.deliveryDate).length],
             ['Slots today', rows.filter((r) => r.po.appointmentDate === M.toISO(today) && !r.po.grnDate).length],
             ['Boxes out', sum(rows.filter((r) => r.po.dispatchDate === M.toISO(today)), (r) => r.po.packages ?? 0)]]
            .map(([k, v]) => `<div class="recon-i"><span class="recon-k">${k}</span><span class="recon-v">${M.qtyFmt(v)}</span></div>`).join('')}
        </div>
      </div>
    </div>

    <div>
      <div class="sec-row"><h2 class="sec">Loading order</h2>
        <span class="sec-note">Invoiced, e-way raised, waiting on a vehicle bay</span></div>
      ${releaseBoard}
    </div>

    ${queue({ title: 'Validate the PO', note: 'Within 5 minutes of receipt', rows: toVerify,
      step: 'verify', cta: 'Verify', empty: 'Nothing waiting to be read.' })}

    ${queue({ title: 'With the buyer', note: 'A check point failed — chase the corrected PO', rows: withBuyer,
      step: 'correction-received', cta: 'Record corrected PO', tone: 'breach',
      empty: 'No PO is out for correction.' })}

    ${queue({ title: 'Raise the proforma invoice', note: 'Within 20 minutes of verification', rows: toPi,
      step: 'pi', cta: 'Raise PI', empty: 'Every verified PO has a PI.' })}

    ${queue({ title: 'Advance payment', note: 'Required outside Gujarat and Maharashtra', rows: awaitingAdvance,
      step: 'advance', cta: 'Record advance', tone: 'breach', empty: 'No advance outstanding.' })}

    ${queue({ title: 'Segregate & raise the challan', note: 'Ready quantity against the PI', rows: toReady,
      step: 'challan', cta: 'Record readiness', empty: 'Nothing waiting on the FG floor.' })}

    ${queue({ title: 'Finalise the vehicle', note: 'Quotation → negotiation → confirmation', rows: awaitingVehicle,
      step: 'freight', cta: 'Quotations', empty: 'Every ready load has a vehicle.' })}

    ${queue({ title: 'Tax invoice & e-way bill', note: 'After the loaded PI scan goes to sales', rows: toInvoice,
      step: 'invoice', cta: 'Invoice', empty: 'Nothing waiting to be invoiced.' })}

    ${queue({ title: 'Take the appointment', note: 'After dispatch, in the customer’s format', rows: toAppoint,
      step: 'appointment', cta: 'Book slot', empty: 'Every dispatched load has a slot.' })}

    ${queue({ title: 'Extend the PO validity', note: 'Appointment falls after expiry', rows: apptClash,
      step: 'extension', cta: 'Extend validity', tone: 'breach',
      empty: 'No appointment outlives its PO.' })}

    ${queue({ title: 'Confirm delivery', note: 'Written confirmation from the customer', rows: toConfirm,
      step: 'delivery', cta: 'Confirm', empty: 'Nothing awaiting confirmation.' })}
  </section>`;
}
