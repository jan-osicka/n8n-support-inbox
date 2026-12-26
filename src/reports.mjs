// The two pages that n8n shows after a run. Customer text is always escaped.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const css = `<style>*{box-sizing:border-box}body{margin:0;padding:28px;background:#f4f5f7;color:#1c2230;font:15px/1.5 "Segoe UI",system-ui,sans-serif}h1{font-size:24px;margin:0 0 4px}.sub{color:#596273;margin:0 0 20px}
.c{background:#fff;border:1px solid #dde1e8;border-radius:10px;padding:16px 18px;margin-bottom:12px;display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:24px}.t{display:inline-block;border-radius:5px;padding:1px 9px;margin:0 6px 8px 0;font-size:13px;font-weight:600;background:#e8ebf1}
.high{background:#c62828;color:#fff}.normal{background:#ffe2a8}.low{background:#e3efe4}.r{white-space:pre-line}.w{font-weight:600;color:#a43a12}.k{color:#596273;font-size:13px;margin-top:8px}b.s{display:block}ins{background:#c9efd0;text-decoration:none}del{background:#fbd5d5}@media(max-width:700px){.c{grid-template-columns:1fr;gap:10px}}</style>`;
const words = s => esc(s.replace(/_/g, ' '));
const WHY = { legal: 'legal threat or authority', money_dispute: 'dispute about money', personal_data: 'request about stored personal data', health: 'health question', injection: 'text that tries to instruct the AI', other_language: 'language the shop does not write in', no_article: 'no help page answers this', claim_check: 'the draft was not backed by the help pages', model_error: 'the AI model did not answer' };

export function inboxReport(rows) {
  const rank = { high: 0, normal: 1, low: 2 }, sorted = [...rows].sort((a, b) => rank[a.urgency] - rank[b.urgency]);
  const n = f => rows.filter(f).length, seconds = rows.reduce((s, r) => s + r.seconds, 0) / rows.length;
  return css + `<h1>${rows.length} emails sorted, ${n(r => r.route === 'draft')} replies ready to approve</h1><p class="sub">${n(r => r.urgency === 'high')} urgent. About ${seconds.toFixed(0)} seconds per email. Nothing has been sent.</p>` + sorted.map(r => `<div class="c"><div><span class="t ${esc(r.urgency)}">${esc(r.urgency)}</span><span class="t">${words(r.category ?? r.why ?? 'other')}</span><b class="s">${esc(r.subject)}</b><div>${esc(r.body)}</div><div class="k">${esc(r.from)}</div></div><div>${r.route === 'draft' ? `<div class="r">${esc(r.reply)}</div><div class="k">From the help page: ${esc(r.used.join(', '))}</div>` : `<div class="w">For a person: ${esc(WHY[r.why] ?? r.why)}</div>${r.problems?.length ? `<div class="k">${r.problems.map(esc).join('<br>')}</div>` : ''}`}</div></div>`).join('');
}

// Marks changed lines, which is enough for short help pages.
const lines = (a, b, tag) => a.split('\n').map(l => !l || b.split('\n').includes(l) ? esc(l) : `<${tag}>${esc(l)}</${tag}>`).join('\n');
export function pagesReport(findings, fixes) {
  const fine = findings.filter(f => !fixes.some(x => x.emails.includes(f.subject)));
  return css + `<h1>${fixes.length} help page${fixes.length === 1 ? '' : 's'} to update</h1><p class="sub">Replies that an agent rewrote: ${findings.length}. A person decides if a page changes.</p>` + fixes.map(f => `<div class="c"><div><b class="s">${esc(f.title)}: now</b><div class="r">${lines(f.before, f.after, 'del')}</div></div><div><b class="s">Suggested</b><div class="r">${lines(f.after, f.before, 'ins')}</div><div class="k">Because of: ${f.emails.map(esc).join(', ')}</div></div></div>`).join('') + (fine.length ? `<p class="sub">No page change needed for: ${fine.map(f => esc(f.subject)).join(', ')}. The help pages already have the right answer.</p>` : '');
}

// One row per conversation from its Chatwoot labels. "minutes" is the time to the first reply, or null.
const TOPICS = ['delivery', 'order-change', 'return-refund', 'damaged', 'payment-invoice', 'product', 'wholesale', 'other', 'legal', 'money-dispute', 'personal-data', 'health'];
export const weekRow = c => ({ topic: TOPICS.find(t => c.labels?.includes(t)) ?? 'other', status: ['approved', 'corrected', 'needs-person', 'ai-draft'].find(s => c.labels?.includes(s)) ?? null, minutes: c.first_reply_created_at > 0 ? (c.first_reply_created_at - c.created_at) / 60 : null });
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return !s.length ? null : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const time = m => m === null ? '-' : m < 90 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1)} h`;

export function weeklyReport(all, sample) {
  const rows = all.filter(r => r.status), of = (list, s) => list.filter(r => r.status === s).length, pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '-';
  const sent = list => of(list, 'approved') + of(list, 'corrected'), first = list => time(median(list.map(r => r.minutes).filter(m => m !== null)));
  const tile = (value, label) => `<div class="n"><b>${value}</b>${label}</div>`;
  const topics = [...new Set(rows.map(r => r.topic))].map(t => [t, rows.filter(r => r.topic === t)]).sort((a, b) => b[1].length - a[1].length);
  return css + `<style>.g{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:18px}.n{flex:1 1 170px;background:#fff;border:1px solid #dde1e8;border-radius:10px;padding:14px 18px;color:#596273}.n b{display:block;font-size:30px;line-height:1.2;color:#1c2230}table{width:100%;border-collapse:collapse;background:#fff;border:1px solid #dde1e8}td,th{padding:9px 14px;text-align:right;border-top:1px solid #e9ecf1}th{border:0;color:#596273;font-weight:600}td:first-child,th:first-child{text-align:left}</style>`
    + `<h1>This week: ${rows.length} emails</h1><p class="sub">${sample ? 'Sample numbers, invented for the demo.' : 'From the labels in Chatwoot.'}</p><div class="g">`
    + tile(pct(of(rows, 'approved'), sent(rows)), 'of finished AI replies sent unchanged') + tile(pct(of(rows, 'corrected'), sent(rows)), 'rewritten by an agent') + tile(pct(of(rows, 'needs-person'), rows.length), 'went straight to a person') + tile(first(rows), 'median time to first reply') + '</div>'
    + '<table><tr><th>Topic</th><th>Emails</th><th>Sent unchanged</th><th>Rewritten</th><th>For a person</th><th>First reply</th></tr>'
    + topics.map(([t, l]) => `<tr><td>${esc(t.replace('-', ' '))}</td><td>${l.length}</td><td>${pct(of(l, 'approved'), sent(l))}</td><td>${of(l, 'corrected')}</td><td>${of(l, 'needs-person')}</td><td>${first(l)}</td></tr>`).join('') + '</table>';
}
