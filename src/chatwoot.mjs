// Decisions of the "Chatwoot inbox" workflow. The AI writes its drafts as a Chatwoot user called "AI drafts".
export const isBot = s => s?.type === 'user' && s.name === 'AI drafts';
const DRAFT = 'Draft reply from the help pages', STATUS = ['ai-draft', 'needs-person', 'approved', 'corrected'];
const incoming = m => m.message_type === 0 && !m.private, publicReply = m => m.message_type === 1 && !m.private;
const saysOk = m => m.private && m.sender?.type === 'user' && !isBot(m.sender) && /^\s*ok[.!]?\s*$/i.test(m.content ?? '');

// Chatwoot replaces the whole label list, so the labels of the team are always sent along.
export const withStatus = (labels, status, topic) => [...new Set([...(labels ?? []).filter(l => !STATUS.includes(l)), ...(topic ? [topic] : []), status])];

// The event only says which message to look at. What happens is decided from the conversation as Chatwoot has it,
// so an invented event cannot send anything.
export function whatHappened(messages, id) {
  const list = [...messages].sort((a, b) => a.id - b.id), at = list.findIndex(m => m.id === id), m = list[at];
  if (!m) return null;
  if (incoming(m) && m.content?.trim()) return list.slice(at + 1).some(incoming) ? null : { action: 'draft', ...readEmail(m) };
  const note = list.slice(0, at).findLastIndex(x => x.private && isBot(x.sender));
  // A draft counts only until the customer writes again or somebody replies.
  if (note < 0 || list.slice(note + 1, at).some(x => incoming(x) || publicReply(x))) return null;
  if (saysOk(m)) { const reply = draftIn(list[note]); return reply && !list.slice(at + 1).some(x => incoming(x) || publicReply(x)) ? { action: 'approve', reply } : null; }
  // Answering an email that was left for a person is not a correction.
  return draftIn(list[note]) && publicReply(m) && m.sender?.type === 'user' && !isBot(m.sender) ? { action: 'corrected' } : null;
}

// The subject comes from the email itself, or from a first line like "**Subject**".
export function readEmail(m) {
  const text = m.content.trim(), subject = m.content_attributes?.email?.subject, line = /^\*\*(.*?)\*\*\s*\n([\s\S]*)$/.exec(text);
  return subject ? { subject, body: text } : line ? { subject: line[1], body: line[2].trim() } : { subject: '', body: text };
}
export const draftIn = m => new RegExp(`^\\*\\*${DRAFT}\\*\\*[^\\n]*\\n\\n---\\n\\n([\\s\\S]+?)\\n\\n---\\n\\n`).exec(m.content ?? '')?.[1] ?? null;

const WHY = { legal: 'legal threat or authority', money_dispute: 'dispute about money', personal_data: 'request about stored personal data', health: 'health question', injection: 'text that tries to instruct the AI', other_language: 'language we do not write in', no_article: 'no help page answers this', claim_check: 'the draft said something the help pages do not support', model_error: 'the AI did not answer' };
const RISK = ['legal', 'money_dispute', 'personal_data', 'health'];
export function noteFor(r) {
  const why = r?.why ?? 'model_error', draft = r?.route === 'draft', urgency = r?.urgency ?? 'normal';
  const topic = String(!draft && RISK.includes(why) ? why : r?.category ?? 'other').replace('_', '-');
  const head = `${topic.replace('-', ' ')}, ${urgency} urgency`, priority = { high: 'urgent', normal: 'medium', low: 'low' }[urgency] ?? 'medium';
  if (draft) return { topic, status: 'ai-draft', priority, note: `**${DRAFT}** (${r.used.join(', ')}) · ${head}\n\n---\n\n${r.reply}\n\n---\n\nWrite a private note with only "ok" to send it, or send your own reply.` };
  return { topic, status: 'needs-person', priority, note: `**A person must answer this:** ${WHY[why] ?? why}. · ${head}` + (r?.problems?.length ? `\n\n${r.problems.join('\n')}` : '') };
}

// The input of "Improve help pages": the email, what the AI wrote and what the agent sent, if that was after "since" (seconds).
export function correctionIn(messages, since = 0) {
  const list = [...messages].sort((a, b) => a.id - b.id);
  const sent = list.findLastIndex((m, i) => publicReply(m) && whatHappened(list, m.id)?.action === 'corrected' && m.created_at >= since);
  if (sent < 0) return null;
  const mail = list.slice(0, sent).findLast(incoming), note = list.slice(0, sent).findLast(m => m.private && isBot(m.sender));
  return mail ? { ...readEmail(mail), draft: draftIn(note) ?? 'no draft', correction: list[sent].content } : null;
}
