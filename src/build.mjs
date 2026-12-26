// Builds the n8n workflows from the files in this folder. Run: node src/build.mjs
// For a test build with ready credentials: MODEL_CREDENTIAL, MODEL, CHATWOOT_CREDENTIAL, CHATWOOT_URL, INBOX_ID, OUT.
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { shop } from './shop.mjs';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8').replace(/\r/g, ''), env = process.env;
const lib = p => read(p).replace(/^export /gm, ''), steps = lib('./steps.mjs'), reports = lib('./reports.mjs'), chatwoot = lib('./chatwoot.mjs');
const samples = JSON.parse(read('./samples.json')), help = JSON.parse(read('./help-pages.json'));
const out = new URL(env.OUT ? env.OUT + '/' : '../workflows/', import.meta.url); mkdirSync(out, { recursive: true });
const js = v => JSON.stringify(v, null, 2);

function workflow(name, build) {
  const nodes = [], connections = {}, chains = [];
  const add = (n, type, typeVersion, x, y, parameters, extra = {}) => { nodes.push({ id: n.toLowerCase().replace(/\W+/g, '-'), name: n, type: type.includes('.') ? type : 'n8n-nodes-base.' + type, typeVersion, position: [x * 220, y * 200], parameters, ...extra }); return n; };
  const link = (from, to, o = 0) => { const main = ((connections[from] ??= {}).main ??= []); while (main.length <= o) main.push([]); main[o].push({ node: to, type: 'main', index: 0 }); };
  build({
    add, link,
    path: (...names) => names.forEach((n, i) => names[i + 1] && link(n, names[i + 1])),
    code: (n, x, y, body, shared = steps) => add(n, 'code', 2, x, y, { jsCode: shared ? `// ---- this step ----\nconst run = () => {\n${body}\n};\n\n// ---- shared functions, from src/ ----\n${shared}\nreturn run();` : body }),
    ask: (n, x, y) => { chains.push(n); return add(n, '@n8n/n8n-nodes-langchain.chainLlm', 1.7, x, y, { promptType: 'define', text: '={{ $json.request.user }}', messages: { messageValues: [{ message: '={{ $json.request.system }}' }] } }, { onError: 'continueRegularOutput', retryOnFail: true, maxTries: 2 }); },
    // One model for every AI step, so there is one place to change it.
    model: (n, x, y) => { add(n, '@n8n/n8n-nodes-langchain.lmChatOpenAi', 1.2, x, y, { model: { __rl: true, mode: 'id', value: env.MODEL ?? 'gpt-4.1-mini' }, options: { temperature: 0 } }, env.MODEL_CREDENTIAL && { credentials: { openAiApi: { id: env.MODEL_CREDENTIAL, name: 'Model' } } }); connections[n] = { ai_languageModel: [chains.map(node => ({ node, type: 'ai_languageModel', index: 0 }))] }; },
    http: (n, x, y, method, url, body, pages) => add(n, 'httpRequest', 4.2, x, y, { method, url, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', ...(body && { sendBody: true, specifyBody: 'json', jsonBody: `={{ JSON.stringify(${body}) }}` }), options: { timeout: 15000, ...(pages && { pagination: { pagination: { paginationMode: 'updateAParameterInEachRequest', parameters: { parameters: [{ type: 'qs', name: 'page', value: '={{ $pageCount + 1 }}' }] }, paginationCompleteWhen: 'other', completeExpression: '={{ !$response.body.data.payload.length }}', limitPagesFetched: true, maxRequests: 40 } } }) } }, { ...(env.CHATWOOT_CREDENTIAL && { credentials: { httpHeaderAuth: { id: env.CHATWOOT_CREDENTIAL, name: 'Chatwoot' } } }), retryOnFail: method === 'GET' }),
    when: (n, x, y, expr) => add(n, 'if', 2.2, x, y, { conditions: { options: { caseSensitive: true, typeValidation: 'loose', version: 2 }, combinator: 'and', conditions: [{ id: 'c', leftValue: `={{ ${expr} }}`, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }] }, options: {} }),
    note: (n, x, y, width, height, content, color) => add(n, 'stickyNote', 1, x, y, { width, height, content, ...(color && { color }) }),
  });
  const file = name.toLowerCase().replace(/\W+/g, '-');
  writeFileSync(new URL(file + '.json', out), JSON.stringify({ name, nodes, connections, settings: { executionOrder: 'v1' }, pinData: {} }, null, 1) + '\n');
  console.log(file + '.json', nodes.length, 'nodes');
}
const shopNode = pages => `// The only node you need to edit: your shop and your help pages.
return [{ json: { shop: ${js(shop)},
pages: ${js(pages)} } }];`;
const chatwootNode = `// The address and the account number of your Chatwoot (the number is in its web address).
return [{ json: { chatwoot: ${js((env.CHATWOOT_URL ?? 'http://chatwoot:3000') + '/api/v1/accounts/1')} } }];`;

workflow('Support inbox', ({ add, link, path, code, ask, model, when, note }) => {
  add('Try it', 'manualTrigger', 1, 0, 0, {});
  code('Sample emails', 1, 0, `return ${js(samples.emails)}.map(json => ({ json }));`, '');
  add('From another workflow', 'executeWorkflowTrigger', 1.1, 0, 1, { inputSource: 'passthrough' });
  add('From any helpdesk', 'webhook', 2, 0, 2, { httpMethod: 'POST', path: 'support-inbox', authentication: 'headerAuth', responseMode: 'responseNode', options: {} }, { webhookId: 'support-inbox', disabled: !env.HOOK_CREDENTIAL, ...(env.HOOK_CREDENTIAL && { credentials: { httpHeaderAuth: { id: env.HOOK_CREDENTIAL, name: 'Support inbox key' } } }) });
  code('Read the email', 1, 1.5, `const hook = $('From any helpdesk').isExecuted, { from = '', subject = '', body } = hook ? $json.body ?? {} : $json;
if (typeof body !== 'string' || !body.trim() || body.length > 20000) throw new Error('Send "body" (the email text) and, if you have them, "subject" and "from"');
return [{ json: { from: String(from), subject: String(subject), body, source: hook ? 'webhook' : 'workflow' } }];`, '');
  code('Your shop', 2, 0.7, shopNode(help.current), '');
  code('Emails', 3, 0.7, `return $('Read the email').isExecuted ? $('Read the email').all() : $('Sample emails').all();`, '');
  add('One by one', 'splitInBatches', 3, 4, 0.7, { options: {} });
  code('Rules first', 5, 1.6, `// Risky emails go to a person before any AI reads them.
const email = $json, handover = ruleHandover(email.subject, email.body);
return [{ json: { email, started: Date.now(), handover, urgency: riskUrgency(handover) } }];`);
  when('Risky?', 6, 1.6, '!!$json.handover');
  code('Prepare sorting', 7, 1.6, `const { shop, pages } = $('Your shop').first().json;
return [{ json: { request: sortRequest(shop, $json.email, pages) } }];`);
  ask('AI: topic and urgency', 8, 1.6);
  code('Pick help pages', 9.4, 1.6, `const { shop, pages } = $('Your shop').first().json, { email } = $('Rules first').first().json;
const r = afterSort(shop, readAnswer($json), pages, hintFor(shop, email.subject + '\\n' + email.body));
return [{ json: r.handover ? { ...r, problems: modelProblem($json) } : { ...r, request: draftRequest(shop, email, r.language, r.pages) } }];`);
  when('No page?', 10.4, 1.6, '!!$json.handover');
  ask('AI: write the reply', 5, 3.4);
  code('Read the reply', 6.4, 3.4, `const { shop } = $('Your shop').first().json, { email } = $('Rules first').first().json, { request, pages, ...s } = $('Pick help pages').first().json;
const r = afterDraft(readAnswer($json), pages);
return [{ json: r.handover ? { ...s, ...r, problems: modelProblem($json) } : { ...s, ...r, request: checkRequest(shop, email, r.reply, pages) } }];`);
  when('No answer?', 7.3, 3.4, '!!$json.handover');
  ask('AI: check the facts', 8.2, 3.4);
  const decide = from => `const { shop } = $('Your shop').first().json, { email } = $('Rules first').first().json, { pages, language } = $('Pick help pages').first().json;
const { request, ...d } = $('${from}').first().json, r = afterCheck(readAnswer($json), strangeFacts(d.reply, email, pages));
`;
  code('All facts backed?', 9.5, 3.4, decide('Read the reply') + `if (r.handover !== 'claim_check') return [{ json: { ...d, ...r } }];
return [{ json: { ...d, first_problems: r.problems, request: repairRequest(shop, email, d.reply, r.problems, language, pages) } }];`);
  when('Needs repair?', 10.4, 3.4, '!!$json.request');
  ask('AI: repair', 5, 5.2);
  code('Read the repair', 6.4, 5.2, `const { shop } = $('Your shop').first().json, { pages } = $('Pick help pages').first().json, { request, ...d } = $('All facts backed?').first().json;
const r = afterDraft(readAnswer($json), pages);
return [{ json: r.handover ? { ...d, handover: 'claim_check', problems: d.first_problems } : { ...d, ...r, request: checkRequest(shop, $('Rules first').first().json.email, r.reply, pages) } }];`);
  when('Still no answer?', 7.3, 5.2, '!!$json.handover');
  ask('AI: check again', 8.2, 5.2);
  code('Facts backed now?', 9.5, 5.2, decide('Read the repair') + 'return [{ json: { ...d, ...r } }];');
  code('Result', 11.8, 3.4, `const { email, started } = $('Rules first').first().json, r = $json;
return [{ json: { ...email, route: r.handover ? 'handover' : 'draft', why: r.handover ?? null, category: r.category ?? null, urgency: r.urgency ?? 'normal', language: r.language ?? null, used: r.handover ? [] : r.used, reply: r.handover ? null : r.reply, problems: r.handover ? r.problems ?? [] : [], seconds: (Date.now() - started) / 1000 } }];`, '');
  model('Your AI model', 6.7, 7, {});
  add('Who asked?', 'switch', 3.2, 5, -0.5, { rules: { values: [['workflow', 'another workflow'], ['webhook', 'helpdesk']].map(([v, label]) => ({ outputKey: label, renameOutput: true, conditions: { options: { caseSensitive: true, typeValidation: 'loose', version: 2 }, combinator: 'and', conditions: [{ id: v, leftValue: '={{ $json.source }}', rightValue: v, operator: { type: 'string', operation: 'equals' } }] } })) }, options: { fallbackOutput: 'extra', renameFallbackOutput: 'try it' } });
  add('Give it back', 'noOp', 1, 6.3, -1.7, {});
  add('Send back', 'respondToWebhook', 1.1, 6.3, -0.8, { respondWith: 'json', responseBody: '={{ JSON.stringify($json) }}', options: {} });
  code('Build the page', 6.3, 0.1, 'return [{ json: { html: inboxReport($input.all().map(i => i.json)) } }];', reports);
  add('Open me: sorted inbox', 'html', 1.2, 7.4, 0.1, { html: '{{ $json.html }}' });

  path('Try it', 'Sample emails', 'Your shop', 'Emails', 'One by one'); path('From another workflow', 'Read the email', 'Your shop'); link('From any helpdesk', 'Read the email');
  link('One by one', 'Who asked?', 0); link('One by one', 'Rules first', 1);
  link('Who asked?', 'Give it back', 0); link('Who asked?', 'Send back', 1); link('Who asked?', 'Build the page', 2); link('Build the page', 'Open me: sorted inbox');
  const line = ['Rules first', 'Risky?', 'Prepare sorting', 'AI: topic and urgency', 'Pick help pages', 'No page?', 'AI: write the reply', 'Read the reply', 'No answer?', 'AI: check the facts', 'All facts backed?', 'Needs repair?', 'AI: repair', 'Read the repair', 'Still no answer?', 'AI: check again', 'Facts backed now?'];
  const gates = ['Risky?', 'No page?', 'No answer?', 'Still no answer?'];
  line.forEach((n, i) => { if (line[i + 1]) link(n, line[i + 1], gates.includes(n) ? 1 : 0); if (gates.includes(n)) link(n, 'Result', 0); });
  link('Needs repair?', 'Result', 1); link('Facts backed now?', 'Result'); link('Result', 'One by one');

  note('Start', 0, -2.1, 640, 330, '## AI support inbox\nSorts support emails by urgency and topic, and writes a reply from your help pages. A person approves every reply.\n\n1. Open **Your AI model** at the bottom and choose your account.\n2. Click **Execute workflow**. Eight invented emails run through.\n3. Open **Open me: sorted inbox** to see the result.\n\nThen put your own help pages into **Your shop**.\n\nFor a helpdesk other than Chatwoot, activate **From any helpdesk** and give it a Header Auth credential.');
  note('Part 1', 4.75, 0.85, 440, 310, '### 1. Rules\nLegal threats, disputes, health and data requests go to a person.', 3);
  note('Part 2', 6.8, 0.85, 980, 310, '### 2. Sort\nTopic, urgency, language and the help pages that can answer.', 5);
  note('Part 3', 4.75, 2.65, 705, 310, '### 3. Reply\nWritten only from those help pages.', 4);
  note('Part 4', 8, 2.65, 715, 310, '### 4. Fact check\nThe reply is compared with the help pages.', 6);
  note('Part 5', 4.75, 4.45, 1240, 310, '### 5. Repair\nA doubtful statement is taken out once and the reply is checked again. If it still does not pass, a person gets the email.', 7);
  note('Model', 4.75, 6.4, 1240, 280, '### One model for every AI step\nOpenAI by default. For Claude or another model,\nright-click this node and choose **Replace**. The connections stay.', 7);
});

workflow('Chatwoot inbox', ({ add, link, path, code, http, note }) => {
  const conv = "={{ $('Which conversation').first().json.api }}/";
  add('Chatwoot event', 'webhook', 2, 0, 0, { httpMethod: 'POST', path: env.CHATWOOT_PATH ?? 'chatwoot', responseMode: 'onReceived', options: {} }, { webhookId: 'chatwoot' });
  code('Your Chatwoot', 1, 0, chatwootNode, '');
  code('Which conversation', 2, 0, `// Only the numbers are taken from the event. Everything else is read from Chatwoot.
const e = $('Chatwoot event').first().json.body ?? {}, conversation = Number(e.conversation?.id), message = Number(e.id);
if (e.event !== 'message_created' || !Number.isInteger(conversation) || !Number.isInteger(message)) return [];
return [{ json: { api: $json.chatwoot + '/conversations/' + conversation, message } }];`, '');
  http('Read conversation', 3, 0, 'GET', conv + 'messages');
  code('What happened', 4, 0, `const what = whatHappened($json.payload ?? [], $('Which conversation').first().json.message);
return what ? [{ json: { ...what, labels: $json.meta?.labels ?? [] } }] : [];`, chatwoot);
  add('Which way', 'switch', 3.2, 5, 0, { rules: { values: [['draft', 'new email'], ['approve', 'agent wrote ok'], ['corrected', 'agent sent own reply']].map(([a, label]) => ({ outputKey: label, renameOutput: true, conditions: { options: { caseSensitive: true, typeValidation: 'strict', version: 2 }, combinator: 'and', conditions: [{ id: a, leftValue: '={{ $json.action }}', rightValue: a, operator: { type: 'string', operation: 'equals' } }] } })) }, options: {} });
  add('Support inbox', 'executeWorkflow', 1.2, 6.4, -1.2, { workflowId: { __rl: true, mode: env.INBOX_ID ? 'id' : 'list', value: env.INBOX_ID ?? '' }, workflowInputs: { mappingMode: 'defineBelow', value: {} }, options: { waitForSubWorkflow: true } }, { onError: 'continueRegularOutput' });
  code('Write the note', 7.4, -1.2, `const n = noteFor($json);
return [{ json: { ...n, labels: withStatus($('What happened').first().json.labels, n.status, n.topic) } }];`, chatwoot);
  http('Add private note', 8.4, -1.2, 'POST', conv + 'messages', "{ content: $json.note, message_type: 'outgoing', private: true }");
  http('Set labels', 9.4, -1.2, 'POST', conv + 'labels', "{ labels: $('Write the note').first().json.labels }");
  http('Set priority', 10.4, -1.2, 'POST', conv + 'toggle_priority', "{ priority: $('Write the note').first().json.priority }");
  http('Send the reply', 6.4, 0, 'POST', conv + 'messages', "{ content: $json.reply, message_type: 'outgoing', private: false }");
  code('Now approved', 7.4, 0, "return [{ json: { labels: withStatus($('What happened').first().json.labels, 'approved') } }];", chatwoot);
  http('Label approved', 8.4, 0, 'POST', conv + 'labels', '{ labels: $json.labels }');
  code('Now corrected', 6.4, 1.2, "return [{ json: { labels: withStatus($json.labels, 'corrected') } }];", chatwoot);
  http('Label corrected', 7.4, 1.2, 'POST', conv + 'labels', '{ labels: $json.labels }');
  path('Chatwoot event', 'Your Chatwoot', 'Which conversation', 'Read conversation', 'What happened', 'Which way');
  ['Support inbox', 'Send the reply', 'Now corrected'].forEach((n, o) => link('Which way', n, o));
  path('Support inbox', 'Write the note', 'Add private note', 'Set labels', 'Set priority'); path('Send the reply', 'Now approved', 'Label approved'); path('Now corrected', 'Label corrected');
  note('Start', 0, -2.9, 900, 480, '## Chatwoot inbox\nPuts each AI reply into Chatwoot as a private note. The customer sees nothing until an agent approves.\n\n- **Agent writes "ok"** as a private note: the reply is sent.\n- **Agent sends an own reply:** the conversation gets the label *corrected*, and **Improve help pages** learns from it.\n- **Customer writes again first:** the old draft is no longer sent.\n\n### Setup\n1. In Chatwoot, add an agent called *AI drafts* and add it to your inbox. Put its access token into a Header Auth credential with the name `api_access_token`, and choose it in the Chatwoot nodes.\n2. Publish your **Support inbox** workflow and choose it in the node **Support inbox**. Set the address in **Your Chatwoot**.\n3. Publish this workflow. In Chatwoot, add a webhook for *Message created* with the address of **Chatwoot event**.');
});

workflow('Improve help pages', ({ add, path, link, code, ask, model, http, note }) => {
  add('Try it', 'manualTrigger', 1, 0, 0, {});
  code('Sample corrections', 1, 0, `// Replies that an agent rewrote: the email, the AI draft and what the agent sent.
return ${js(samples.corrections)}.map(json => ({ json }));`, '');
  add('Every Monday', 'scheduleTrigger', 1.2, 0, 1.3, { rule: { interval: [{ field: 'weeks', triggerAtDay: [1], triggerAtHour: 7 }] } }, { disabled: !env.CHATWOOT_CREDENTIAL });
  code('Your Chatwoot', 1, 1.3, chatwootNode, '');
  http('Corrected conversations', 2, 1.3, 'GET', "={{ $json.chatwoot }}/conversations?status=all&labels[]=corrected", null, true);
  code('One per line', 3, 1.3, "return $input.all().flatMap(i => i.json.data?.payload ?? []).map(c => ({ json: { id: c.id } }));", '');
  http('Read each', 4, 1.3, 'GET', "={{ $('Your Chatwoot').first().json.chatwoot }}/conversations/{{ $json.id }}/messages");
  code('Last 7 days', 5, 1.3, `const since = Date.now() / 1000 - 7 * 24 * 3600;
return $input.all().map(i => correctionIn(i.json.payload ?? [], since)).filter(Boolean).map(json => ({ json }));`, chatwoot);
  code('Your shop', 6, 0, shopNode(help.before_fixes), '');
  code('Prepare questions', 7, 0, `const { shop, pages } = $('Your shop').first().json;
const corrections = $('Last 7 days').isExecuted ? $('Last 7 days').all() : $('Sample corrections').all();
return corrections.map(i => ({ json: { ...i.json, request: causeRequest(shop, i.json, pages) } }));`);
  ask('AI: find the page', 8, 0);
  code('Group by page', 9.4, 0, `const { shop, pages } = $('Your shop').first().json, corrections = $('Prepare questions').all().map(i => i.json);
const findings = $input.all().map((i, n) => ({ ...corrections[n], request: null, ...(readAnswer(i.json) ?? { cause: 'model_error' }) }));
if (findings.every(f => f.cause === 'model_error')) throw new Error('The AI model did not answer. ' + modelProblem($input.first().json));
const fixes = pagesToFix(shop, findings, pages);
return fixes.length ? fixes.map(f => ({ json: { ...f, findings } })) : [{ json: { findings, hits: [], request: { system: 'Answer with {}', user: 'Nothing to change.' } } }];`);
  ask('AI: suggest a text', 10.4, 0);
  code('Build the page', 11.8, 0, `const asked = $('Group by page').all().map(i => i.json);
const fixes = $input.all().map((i, n) => ({ a: readAnswer(i.json), f: asked[n] })).filter(x => x.f.page && typeof x.a?.text === 'string')
  .map(({ a, f }) => ({ id: f.page.id, title: f.page.title, before: f.page.text, after: a.text.trim(), change: a.change, emails: f.hits.map(h => h.subject) }));
return [{ json: { fixes, html: pagesReport(asked[0].findings, fixes) } }];`, steps + reports);
  add('Open me: suggested changes', 'html', 1.2, 12.8, 0, { html: '{{ $json.html }}' });
  model('Your AI model', 9.2, 1.5);
  path('Try it', 'Sample corrections', 'Your shop', 'Prepare questions', 'AI: find the page', 'Group by page', 'AI: suggest a text', 'Build the page', 'Open me: suggested changes');
  path('Every Monday', 'Your Chatwoot', 'Corrected conversations', 'One per line', 'Read each', 'Last 7 days', 'Your shop');
  note('Start', 0, -2, 760, 330, '## Improve help pages\nWhen an agent rewrites an AI reply, the help page behind it is often out of date. This workflow finds that page and suggests a better text.\n\n1. Choose your account in **Your AI model**. For Claude or another model, right-click it and choose **Replace**.\n2. Click **Execute workflow**. Four invented corrections run through.\n3. Open **Open me: suggested changes**.\n\nNothing is changed by itself. A person decides.');
  note('Real', 0, 2.2, 1300, 110, '### With your own inbox\nPut the same help pages into **Your shop** as in Support inbox. Set your address in **Your Chatwoot**, choose the credential in the two Chatwoot nodes and activate **Every Monday**. It then reads the conversations with the label *corrected*, which **Chatwoot inbox** sets when an agent sends an own reply.', 5);
});

workflow('Weekly numbers', ({ add, path, code, http, note }) => {
  add('Try it', 'manualTrigger', 1, 0, 0, {});
  code('Sample week', 1, 0, `// Invented numbers: topic, emails sent unchanged, rewritten, for a person, minutes to the first reply.
const week = [['delivery', 41, 5, 4, 35], ['return-refund', 24, 6, 5, 52], ['product', 22, 2, 3, 48], ['order-change', 15, 2, 1, 14], ['payment-invoice', 12, 3, 2, 40], ['damaged', 9, 2, 1, 31], ['money-dispute', 0, 0, 4, 22], ['legal', 0, 0, 2, 18]];
return week.flatMap(([topic, a, c, p, m]) => [['approved', a], ['corrected', c], ['needs-person', p]].flatMap(([status, n]) => Array.from({ length: n }, (_, i) => ({ json: { topic, status, minutes: m * (0.6 + 0.8 * ((i * 7) % 11) / 10) } }))));`, '');
  add('Every Monday', 'scheduleTrigger', 1.2, 0, 1.2, { rule: { interval: [{ field: 'weeks', triggerAtDay: [1], triggerAtHour: 7 }] } }, { disabled: !env.CHATWOOT_CREDENTIAL });
  code('Your Chatwoot', 1, 1.2, chatwootNode, '');
  http('All conversations', 2, 1.2, 'GET', '={{ $json.chatwoot }}/conversations?status=all', null, true);
  code('Last 7 days', 3, 1.2, `const since = Date.now() / 1000 - 7 * 24 * 3600;
return $input.all().flatMap(i => i.json.data?.payload ?? []).filter(c => c.created_at >= since).map(c => ({ json: weekRow(c) }));`, reports);
  code('Build the page', 4, 0, "return [{ json: { html: weeklyReport($input.all().map(i => i.json), $('Sample week').isExecuted) } }];", reports);
  add('Open me: weekly numbers', 'html', 1.2, 5, 0, { html: '{{ $json.html }}' });
  path('Try it', 'Sample week', 'Build the page', 'Open me: weekly numbers'); path('Every Monday', 'Your Chatwoot', 'All conversations', 'Last 7 days', 'Build the page');
  note('Start', 0, -1.9, 760, 300, '## Weekly numbers\nHow many AI replies went out unchanged, how many an agent rewrote, what went to a person and how fast customers got the first reply. Split by topic. If you add topics to your shop, add them to `TOPICS` in **Last 7 days** too.\n\n1. Click **Execute workflow** to see it with invented numbers.\n2. Open **Open me: weekly numbers**.\n\nFor your own numbers, set the address in **Your Chatwoot**, choose the credential in **All conversations**, activate **Every Monday** and publish.');
});
