// Automation definitions for the bookkeeping kit. gen-ext.js turns each into a Flow IR content file.
// '@form:<key>' is replaced by that form's sourceId (the installer remaps it to the tenant's form id).

const hidden = (name, type, binding, label, required = false) => ({ name, type, control: 'hidden', label, required, binding });
const formPicker = (name, form, label) => ({ name, type: 'uuid', control: 'form-picker', label, required: true, value: `@form:${form}` });
const fixed = (name, type, value, label) => ({ name, type, control: 'hidden', label, required: true, value });
const out = (name, type, description) => ({ name, type, description });
const node = (id, title, summary, libs, params, outputs) => ({ id, kind: 'python', title, summary, libs, params, outputs });
const step = (id, name) => `{{ steps.${id}.outputs.${name} }}`;
// Marks a param, trigger or automation that exists only for payroll. `node gen-ext.js <root> --without-payroll` builds
// Bookkeeping for Xero without them (for a tier that mustn't have payroll yet); the default build is unchanged.
const payrollOnly = (x) => ({ ...x, payrollOnly: true });

export const FORMS = ['setup', 'client-settings', 'bill-review', 'client-bill-approval', 'invoice-review', 'invoice-send-review',
  'payroll-settings', 'payrun', 'payroll-review', 'client-payroll-approval', 'check-findings', 'client-choice'];
export const PAYROLL_FORMS = ['payroll-settings', 'payrun', 'payroll-review', 'client-payroll-approval'];
// Wording that changes in the build without payroll (exact substrings of the definitions below).
export const WITHOUT_PAYROLL_TEXT = [
  ['Saves the setup, client or payroll settings answers', 'Saves the setup or client settings answers'],
  ['settings_saved, client_saved, payroll_saved, xero_org_not_found or ignored', 'settings_saved, client_saved, xero_org_not_found or ignored'],
];

export const AUTOMATIONS = [
  {
    key: 'start-setup',
    neutral: true,
    name: 'Bookkeeping: Start setup',
    description:
      'Creates the WorkQ items that set up bookkeeping: the Bookkeeping setup form (first run, or again when you choose to set up again) and one Client bookkeeping settings form per business you list. Run it again any time to add businesses.',
    triggers: [{ kind: 'manual' }],
    params: [
      {
        name: 'setup_again',
        type: 'str',
        control: 'select',
        label: 'Set up again?',
        description: 'Bookkeeping remembers its setup in Knowledge, even after the extension is removed and installed again. Choose Yes to get the Bookkeeping setup form again; submitting it replaces the saved setup. Client settings are kept.',
        required: false,
        options: [
          { value: 'no', label: 'No: keep the saved setup' },
          { value: 'yes', label: 'Yes: send me the Bookkeeping setup form again' },
        ],
        value: 'no',
      },
      {
        name: 'client_names',
        type: 'str',
        control: 'text',
        label: 'Client businesses to set up (one per line)',
        description: 'Leave blank on the first run to create only the Bookkeeping setup item.',
        required: false,
        value: '',
      },
      payrollOnly({
        name: 'payroll_names',
        type: 'str',
        control: 'text',
        label: 'Client businesses to set up payroll for (one per line)',
        description: 'Each needs its bookkeeping settings first.',
        required: false,
        value: '',
      }),
    ],
    scopes: ['workq:write', 'files:read'],
    forms: ['setup', 'client-settings', 'payroll-settings'],
    nodes: [
      node('start_setup', 'Create setup items', 'Creates the Bookkeeping setup item if bookkeeping isn’t set up yet (or when Set up again is Yes), and one client settings item per business listed, each with its form attached.', ['util'],
        [
          formPicker('setup_form', 'setup', 'Bookkeeping setup form'),
          formPicker('client_form', 'client-settings', 'Client bookkeeping settings form'),
          payrollOnly(formPicker('payroll_form', 'payroll-settings', 'Client payroll settings form')),
          hidden('client_names', 'str', '{{ params.client_names }}', 'Client names'),
          hidden('setup_again', 'str', '{{ params.setup_again }}', 'Set up again'),
          payrollOnly(hidden('payroll_names', 'str', '{{ params.payroll_names }}', 'Payroll client names')),
          hidden('actor', 'str', '{{ trigger.actor_user_id }}', 'Person who ran it'),
        ],
        [out('created_count', 'int', 'How many setup items were created'), out('summary', 'str', 'What happened')]),
    ],
    rootOrder: ['start_setup'],
  },

  {
    key: 'apply-setup',
    name: 'Bookkeeping: Apply setup (Xero)',
    description:
      'When a Bookkeeping setup or Client bookkeeping settings form is submitted, saves the answers to Knowledge (Bookkeeping/settings.json and Bookkeeping/Clients/<client>.json), finds the client’s Xero organisation, and creates the client’s inbox folder. When a Which client is this for? form is submitted, files the bill under the client chosen (setting the Xero organisation it’s addressed to up as a new client when asked), so Process bill takes it from there, and remembers the name it was addressed to.',
    triggers: [
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:setup' } },
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:client-settings' } },
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:client-choice' } },
      payrollOnly({ kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:payroll-settings' } }),
    ],
    params: [],
    scopes: ['workq:write', 'files:read', 'files:write', 'connectors:xero-api'],
    forms: ['setup', 'client-settings', 'client-choice', 'payroll-settings'],
    nodes: [
      node('apply_setup', 'Save the settings', 'Saves the setup, client or payroll settings answers to Knowledge, matches the client to a Xero organisation, and comments on the setup item with the next steps. A Which client is this for? answer files the bill under the chosen client.', ['util', 'xero', 'route', 'payroll'],
        [
          hidden('responses', 'dict', '{{ trigger.event.payload.responses }}', 'Form answers'),
          hidden('todo_id', 'str', '{{ trigger.event.subject.todo_id }}', 'Setup item'),
          hidden('form_id', 'str', '{{ trigger.event.subject.form_id }}', 'Submitted form', true),
          hidden('actor', 'str', '{{ trigger.actor_user_id }}', 'Person who submitted it'),
          formPicker('setup_form', 'setup', 'Bookkeeping setup form'),
          formPicker('client_form', 'client-settings', 'Client bookkeeping settings form'),
          formPicker('choice_form', 'client-choice', 'Which client is this for? form'),
          payrollOnly(formPicker('payroll_form', 'payroll-settings', 'Client payroll settings form')),
        ],
        [out('outcome', 'str', 'settings_saved, client_saved, payroll_saved, xero_org_not_found or ignored; for a client choice: filed, client_created, not_ours or unclear')]),
    ],
    rootOrder: ['apply_setup'],
  },

  {
    key: 'process-bill',
    name: 'Bookkeeping: Process bill, invoice or statement (Xero)',
    description:
      'When a PDF or a photo of one lands in Bookkeeping Inbox/<client> in Knowledge (or in Bookkeeping Inbox itself, when AI can tell which client it’s for), reads it (a scan or photo is read by AI from the image) and works out whether it is a supplier bill (addressed to the client), a sales invoice (issued by the client) or a statement. A PDF holding several invoices or statements is split into one PDF each, which Bookkeeping: File split documents puts back in the inbox folder. A bank or credit card statement is attached to its bank account in Xero and its closing balance compared with Xero’s; a statement of account is attached to the supplier or customer and compared with what Xero shows open; only differences reach WorkQ. A bill or invoice is checked, codes it (saved rule, then the contact’s history in Xero, then AI), creates a draft bill or sales invoice with the PDF attached in the client’s own Xero organisation, and sends it to the reviewer in WorkQ. Anything it can’t handle becomes an exception item.',
    triggers: [
      { kind: 'event', eventType: 'knowledge.file_created', filter: { scope: 'org' } },
      { kind: 'manual' },
    ],
    params: [
      {
        name: 'file_path',
        type: 'str',
        control: 'text',
        label: 'Knowledge file to process (manual re-runs only)',
        description: 'For example Bookkeeping Inbox/acme-plumbing/INV-1001.pdf',
        required: false,
        value: '',
      },
    ],
    scopes: ['files:read', 'files:write', 'workq:write', 'ai:generate', 'connectors:xero-api'],
    forms: ['bill-review', 'invoice-review', 'client-choice'],
    nodes: [
      node('resolve_file', 'Is this a bill or invoice?', 'Checks the new file is a PDF or a photo (JPG, PNG, WebP, GIF or TIFF; it becomes a PDF) in Bookkeeping Inbox. One in the inbox itself is matched to its client, or moves to Bookkeeping Failed/unmatched with a WorkQ item; filing it under a client later teaches the name it was addressed to.', ['util', 'route'],
        [hidden('path', 'str', '{{ trigger.event.subject.path ?? params.file_path }}', 'File path')],
        [out('should_process', 'bool', 'True for a PDF in a client inbox folder, or one in the inbox itself that was matched to a client'), out('path', 'str', 'Knowledge path'),
          out('client_folder', 'str', 'Client folder name (the matched client, for a file in the inbox itself)'), out('file_name', 'str', 'File name'), out('skip_reason', 'str', 'Why it was skipped'),
          out('learned', 'str', 'What was learned from a document filed by hand, or empty'),
          out('origin', 'dict', 'Where it came from: the email Email intake noted, or how it was placed')]),
      { id: 'gate', kind: 'if', title: 'Only PDFs for a client', summary: 'Continues only for PDFs in a client inbox folder, or matched to a client.',
        cond: 'steps["resolve_file"]["outputs"]["should_process"]',
        then: ['load_context', 'read_invoice', 'split_gate'], else: [] },
      node('load_context', 'Load settings', 'Loads the bookkeeping settings, the client’s settings and its coding rules.', ['util'],
        [hidden('folder', 'str', step('resolve_file', 'client_folder'), 'Client folder', true)],
        [out('ctx', 'dict', 'Settings, client and rules'), out('problem', 'str', 'Why processing stopped, or empty')]),
      node('read_invoice', 'Read the document', 'Has AI read the PDF (a scan or photo from the image): an invoice’s supplier, dates, lines, GST and total, or a statement’s account, period, balances and transactions. A PDF (up to 20 pages) holding several invoices or statements is split into one PDF each, in Bookkeeping Split.', ['util'],
        [hidden('path', 'str', step('resolve_file', 'path'), 'File path', true), hidden('problem', 'str', step('load_context', 'problem'), 'Problem so far'),
          hidden('folder', 'str', step('resolve_file', 'client_folder'), 'Client folder')],
        [out('invoice', 'dict', 'What the invoice says'), out('statement', 'dict', 'What the statement says, when it is one'),
          out('problem', 'str', 'Why processing stopped, or empty'), out('split_into', 'int', 'How many PDFs it was split into (0 when it wasn’t)')]),
      { id: 'split_gate', kind: 'if', title: 'One document?', summary: 'A PDF that was split stops here: each part is processed on its own.',
        cond: 'not steps["read_invoice"]["outputs"]["split_into"]', then: ['which_kind'], else: [] },
      { id: 'which_kind', kind: 'if', title: 'Statement or invoice?', summary: 'Statements are filed in Xero; bills and invoices are checked, coded and reviewed.',
        cond: 'steps["read_invoice"]["outputs"]["statement"]', then: ['file_statement'], else: ['check_and_code', 'post_draft', 'route_review'] },
      node('file_statement', 'File the statement in Xero', 'Matches the bank account (by number or name) or the supplier or customer and attaches the PDF to it in Xero. A bank statement whose lines aren’t in Xero yet becomes a CSV for Xero’s statement import, with a WorkQ item to upload it; a statement of account is compared with what Xero shows open.', ['util', 'xero'],
        [hidden('ctx', 'dict', step('load_context', 'ctx'), 'Context', true), hidden('statement', 'dict', step('read_invoice', 'statement'), 'Statement', true),
          hidden('path', 'str', step('resolve_file', 'path'), 'File path', true),
          hidden('origin', 'dict', step('resolve_file', 'origin'), 'Where it came from')],
        [out('outcome', 'str', 'filed, ready_to_import, filed_with_issues or exception'), out('todo_id', 'str', 'The WorkQ item, when one was needed'),
          out('csv_path', 'str', 'The CSV for Xero’s statement import, when one was made')]),
      node('check_and_code', 'Check and code', 'Works out whether it is a bill or a sales invoice, finds the supplier or customer in Xero, checks totals, GST, ABN, bank details and duplicates against the PDF, and codes each line from a saved rule, the contact’s history, or AI. A bill for another business waits for a Which client answer.', ['util', 'xero', 'route', 'checks'],
        [hidden('ctx', 'dict', step('load_context', 'ctx'), 'Context', true), hidden('invoice', 'dict', step('read_invoice', 'invoice'), 'Invoice'),
          hidden('origin', 'dict', step('resolve_file', 'origin'), 'Where it came from'),
          hidden('problem', 'str', step('read_invoice', 'problem'), 'Problem so far'), hidden('path', 'str', step('resolve_file', 'path'), 'File path', true)],
        [out('proposal', 'dict', 'The bill to post'), out('warnings', 'list[str]', 'Things to check'), out('blocking', 'list[str]', 'Things to fix before approving'),
          out('confidence', 'str', 'high, medium or low'), out('problem', 'str', 'Why processing stopped, or empty'),
          out('needs_client', 'dict', 'Who the bill is addressed to, when it must be asked which client it’s for; empty otherwise')]),
      node('post_draft', 'Create the draft in Xero', 'Creates a DRAFT bill or sales invoice in the client’s Xero organisation and attaches the PDF (new suppliers and customers wait for approval).', ['util', 'xero'],
        [hidden('ctx', 'dict', step('load_context', 'ctx'), 'Context', true), hidden('proposal', 'dict', step('check_and_code', 'proposal'), 'Bill'),
          hidden('blocking', 'list[str]', step('check_and_code', 'blocking'), 'Blocking issues'), hidden('problem', 'str', step('check_and_code', 'problem'), 'Problem so far'),
          hidden('needs_client', 'dict', step('check_and_code', 'needs_client'), 'Waiting for which client'),
          hidden('path', 'str', step('resolve_file', 'path'), 'File path', true)],
        [out('bill_id', 'str', 'Xero InvoiceID of the draft, or empty'), out('attach_error', 'str', 'Why the PDF could not be attached, or empty'),
          out('problem', 'str', 'Why processing stopped, or empty')]),
      node('route_review', 'Send for review', 'Creates the review item with the Bill review or Invoice review form (or skips review for small, confident bills when allowed), a Which client is this for? item for a bill addressed to another business, or an exception item if something went wrong. Moves the PDF out of the inbox.', ['util', 'xero'],
        [hidden('problem', 'str', step('post_draft', 'problem'), 'Problem so far'), hidden('ctx', 'dict', step('load_context', 'ctx'), 'Context', true),
          hidden('proposal', 'dict', step('check_and_code', 'proposal'), 'Bill'), hidden('warnings', 'list[str]', step('check_and_code', 'warnings'), 'Warnings'),
          hidden('blocking', 'list[str]', step('check_and_code', 'blocking'), 'Blocking issues'), hidden('confidence', 'str', step('check_and_code', 'confidence'), 'Confidence'),
          hidden('bill_id', 'str', step('post_draft', 'bill_id'), 'Draft bill'), hidden('attach_error', 'str', step('post_draft', 'attach_error'), 'Attachment error'),
          hidden('path', 'str', step('resolve_file', 'path'), 'File path', true), formPicker('review_form', 'bill-review', 'Bill review form'),
          hidden('origin', 'dict', step('resolve_file', 'origin'), 'Where it came from'),
          hidden('needs_client', 'dict', step('check_and_code', 'needs_client'), 'Waiting for which client'),
          formPicker('invoice_form', 'invoice-review', 'Invoice review form'),
          formPicker('client_choice_form', 'client-choice', 'Which client is this for? form')],
        [out('outcome', 'str', 'review, auto_approved, needs_client or exception'), out('todo_id', 'str', 'The WorkQ item created')]),
    ],
    rootOrder: ['resolve_file', 'gate'],
  },

  {
    key: 'apply-review',
    name: 'Bookkeeping: Apply bill or invoice review (Xero)',
    description:
      'When a Bill review, Invoice review, Invoice to send or Client bill approval form is submitted, applies the decision in the client’s Xero organisation: approve (with any changes), reject, or ask the client. Approved sales invoices go to Awaiting payment; Xero emails a raised invoice to the customer only when the reviewer says so. Bills over the client-approval limit get a follow-up item with a draft email. Coding changes are remembered for the supplier or customer.',
    triggers: [
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:bill-review' } },
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:invoice-review' } },
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:invoice-send-review' } },
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:client-bill-approval' } },
    ],
    params: [],
    scopes: ['files:read', 'files:write', 'workq:write', 'ai:generate', 'connectors:xero-api'],
    forms: ['bill-review', 'client-bill-approval', 'invoice-review', 'invoice-send-review'],
    nodes: [
      node('load_review', 'Load the bill', 'Loads the bill record for the item and reads the decision from the form.', ['util'],
        [
          hidden('todo_id', 'str', '{{ trigger.event.subject.todo_id }}', 'Review item'),
          hidden('form_id', 'str', '{{ trigger.event.subject.form_id }}', 'Submitted form', true),
          hidden('responses', 'dict', '{{ trigger.event.payload.responses }}', 'Form answers'),
          hidden('actor', 'str', '{{ trigger.actor_user_id }}', 'Reviewer'),
          formPicker('review_form', 'bill-review', 'Bill review form'),
          formPicker('approval_form', 'client-bill-approval', 'Client bill approval form'),
          formPicker('invoice_form', 'invoice-review', 'Invoice review form'),
          formPicker('send_form', 'invoice-send-review', 'Invoice to send form'),
        ],
        [out('ctx', 'dict', 'Settings, client and bill record'), out('decision', 'dict', 'What the reviewer decided'), out('problem', 'str', 'Why nothing will be applied, or empty')]),
      node('apply_decision', 'Apply the decision in Xero', 'Applies changes, then approves, deletes, or creates the follow-up item for the client, in the client’s Xero organisation.', ['util', 'xero'],
        [
          hidden('problem', 'str', step('load_review', 'problem'), 'Problem so far'),
          hidden('ctx', 'dict', step('load_review', 'ctx'), 'Context', true),
          hidden('decision', 'dict', step('load_review', 'decision'), 'Decision', true),
          formPicker('review_form', 'bill-review', 'Bill review form'),
          formPicker('approval_form', 'client-bill-approval', 'Client bill approval form'),
          formPicker('invoice_form', 'invoice-review', 'Invoice review form'),
          formPicker('send_form', 'invoice-send-review', 'Invoice to send form'),
        ],
        [out('outcome', 'str', 'approved, rejected, client_approval_requested or question_drafted'), out('followup_id', 'str', 'Follow-up item, if any'),
          out('changed_coding', 'bool', 'True when the reviewer changed an account or tax code'), out('record', 'dict', 'The updated bill record'),
          out('problem', 'str', 'Why it failed, or empty')]),
      node('close_review', 'Learn and close', 'Remembers the coding for the supplier when asked, comments on the item with the result, and completes it.', ['util', 'xero'],
        [
          hidden('problem', 'str', step('apply_decision', 'problem'), 'Problem'),
          hidden('ctx', 'dict', step('load_review', 'ctx'), 'Context', true),
          hidden('decision', 'dict', step('load_review', 'decision'), 'Decision', true),
          hidden('record', 'dict', step('apply_decision', 'record'), 'Bill record'),
          hidden('outcome', 'str', step('apply_decision', 'outcome'), 'Outcome'),
          hidden('changed_coding', 'bool', step('apply_decision', 'changed_coding'), 'Coding changed'),
          hidden('todo_id', 'str', '{{ trigger.event.subject.todo_id }}', 'Item'),
        ],
        [out('learned', 'str', 'Supplier whose coding was remembered, or empty')]),
    ],
    rootOrder: ['load_review', 'apply_decision', 'close_review'],
  },


  {
    key: 'draft-invoice',
    name: 'Bookkeeping: Draft requested invoice (Xero)',
    description:
      'When a client asks for an invoice to be raised (an email that Email intake files in Bookkeeping Requests/<client>, ' +
      'or run by hand with the request text), drafts the sales invoice in the client’s Xero organisation: the customer, ' +
      'the lines priced from Xero items or what the request says, and the coding. The reviewer approves it in WorkQ and ' +
      'chooses whether Xero emails it to the customer.',
    triggers: [
      { kind: 'event', eventType: 'knowledge.file_created', filter: { scope: 'org' } },
      { kind: 'manual' },
    ],
    params: [
      { name: 'client_name', type: 'str', control: 'text', label: 'Client business (manual runs only)', required: false, value: '',
        description: 'The business asking for the invoice, as in its client settings.' },
      { name: 'request_text', type: 'str', control: 'text', label: 'What to invoice (manual runs only)', required: false, value: '',
        description: 'For example: Please invoice Bayview Hospitality for 6 hours of plumbing labour in September.' },
    ],
    scopes: ['files:read', 'files:write', 'workq:write', 'ai:generate', 'connectors:xero-api'],
    forms: ['invoice-send-review'],
    nodes: [
      node('load_request', 'Is this an invoice request?', 'Reads the request filed by Email intake, or the one typed in, and loads the client’s settings.', ['util'],
        [hidden('path', 'str', '{{ trigger.event.subject.path }}', 'Request file'),
          hidden('client_name', 'str', '{{ params.client_name }}', 'Client'), hidden('request_text', 'str', '{{ params.request_text }}', 'Request')],
        [out('should_process', 'bool', 'True for a request to draft'), out('request', 'dict', 'The request'),
          out('ctx', 'dict', 'Settings, client and rules'), out('problem', 'str', 'Why it stopped, or empty'), out('skip_reason', 'str', 'Why it was skipped')]),
      { id: 'gate', kind: 'if', title: 'Only invoice requests', summary: 'Continues only for a request filed in Bookkeeping Requests, or one typed in.',
        cond: 'steps["load_request"]["outputs"]["should_process"]',
        then: ['draft_invoice', 'route_request'], else: [] },
      node('draft_invoice', 'Draft the invoice', 'Has AI read the customer and lines from the request, prices them from Xero items or the request, codes them, and creates a draft in Xero for an existing customer.', ['util', 'xero'],
        [hidden('ctx', 'dict', step('load_request', 'ctx'), 'Context', true), hidden('request', 'dict', step('load_request', 'request'), 'Request', true),
          hidden('problem', 'str', step('load_request', 'problem'), 'Problem so far')],
        [out('proposal', 'dict', 'The invoice to raise'), out('warnings', 'list[str]', 'Things to check'), out('blocking', 'list[str]', 'Things to fix before approving'),
          out('bill_id', 'str', 'Xero InvoiceID of the draft, or empty'), out('problem', 'str', 'Why it stopped, or empty')]),
      node('route_request', 'Send for approval', 'Creates the WorkQ item with the Invoice to send form, or an exception item if something went wrong. Files the request away.', ['util', 'xero'],
        [hidden('problem', 'str', step('draft_invoice', 'problem'), 'Problem so far'), hidden('ctx', 'dict', step('load_request', 'ctx'), 'Context', true),
          hidden('request', 'dict', step('load_request', 'request'), 'Request', true), hidden('proposal', 'dict', step('draft_invoice', 'proposal'), 'Invoice'),
          hidden('warnings', 'list[str]', step('draft_invoice', 'warnings'), 'Warnings'), hidden('blocking', 'list[str]', step('draft_invoice', 'blocking'), 'Blocking issues'),
          hidden('bill_id', 'str', step('draft_invoice', 'bill_id'), 'Draft invoice'), formPicker('send_form', 'invoice-send-review', 'Invoice to send form')],
        [out('outcome', 'str', 'review or exception'), out('todo_id', 'str', 'The WorkQ item created')]),
    ],
    rootOrder: ['load_request', 'gate'],
  },
  {
    key: 'ap-digest',
    name: 'Bookkeeping: Weekly AP digest (Xero)',
    description:
      'Every Monday morning, summarises each client’s bills from Xero (drafts, awaiting approval, due in the next 14 days, overdue) and the open review and exception items, saves it as an HTML artifact, and notifies the digest recipients.',
    triggers: [{ kind: 'schedule', cron: '0 8 * * 1', timezone: 'Australia/Sydney' }, { kind: 'manual' }],
    params: [],
    scopes: ['files:read', 'workq:read', 'ai:generate', 'artifacts:write', 'notify:send', 'connectors:xero-api'],
    forms: [],
    nodes: [
      node('gather_ap', 'Gather bills', 'Reads each client’s open bills from Xero and counts the open bookkeeping items.', ['util', 'xero'], [],
        [out('summary', 'dict', 'Per-client counts and amounts'), out('problem', 'str', 'Why the digest was skipped, or empty')]),
      node('publish_digest', 'Publish the digest', 'Writes a short commentary, saves the digest as an HTML artifact and notifies the recipients.', ['util'],
        [hidden('summary', 'dict', step('gather_ap', 'summary'), 'Summary', true), hidden('problem', 'str', step('gather_ap', 'problem'), 'Problem')],
        [out('artifact_url', 'str', 'Link to the digest')]),
    ],
    rootOrder: ['gather_ap', 'publish_digest'],
  },
  {
    key: 'ledger-checks',
    name: 'Bookkeeping: Ledger checks (Xero)',
    description:
      'Overnight, checks each client’s Xero file against the mySMB checks catalogue, wherever the entries came from: ' +
      'fraud and duplicate checks daily (changed supplier bank details, duplicate bills and invoices, spend money that ' +
      'matches a bill, new suppliers paid fast), the rest weekly (GST, attachments over $82.50, unreconciled and unsent ' +
      'items, suspense balances, lock dates, journals, GST registration). Keeps one Checks item per client in WorkQ, ' +
      'rewritten each run with what is open; tick a line or use the Check findings form to dismiss or snooze one. ' +
      'Publishes a weekly data quality report. Reads only: nothing is changed in Xero. Run by hand with a client’s name ' +
      'to check it now.',
    triggers: [
      { kind: 'schedule', cron: '*/30 0-5 * * *', timezone: 'Australia/Sydney' },
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:check-findings' } },
      { kind: 'manual' },
    ],
    params: [
      { name: 'client_name', type: 'str', control: 'text', label: 'Client business (manual runs only: checks it now)', required: false, value: '' },
      { name: 'look_back_months', type: 'str', control: 'text', label: 'Look back this many months (manual runs with a client only, for a test company; 0 to stop)', required: false, value: '' },
    ],
    scopes: ['files:read', 'files:write', 'workq:read', 'workq:write', 'artifacts:write', 'notify:send', 'connectors:xero-api',
      // The findings table, where the Ledger Health extension installs it (the checks skip it otherwise).
      'records:ledger_check_finding:write', 'records:ledger_client_health:write', 'records:ledger_health_snapshot:write'],
    forms: ['check-findings'],
    nodes: [
      node('apply_findings', 'Apply the Check findings form', 'For a submitted Check findings form: dismisses or snoozes the findings named by their refs (and any ticked lines), and moves the checklist to a fresh item so the form can be used again. Otherwise picks which clients to check.', ['util', 'checks'],
        [
          hidden('responses', 'dict', '{{ trigger.event.payload.responses }}', 'Form answers'),
          hidden('todo_id', 'str', '{{ trigger.event.subject.todo_id }}', 'Checks item'),
          hidden('form_id', 'str', '{{ trigger.event.subject.form_id }}', 'Submitted form'),
          hidden('actor', 'str', '{{ trigger.actor_user_id }}', 'Person'),
          hidden('client_name', 'str', '{{ params.client_name }}', 'Client'),
          formPicker('findings_form', 'check-findings', 'Check findings form'),
        ],
        [out('should_check', 'bool', 'True when clients should be checked now'), out('only', 'list[str]', 'Client slugs to check now (empty: every client due today)'),
          out('summary', 'str', 'What the form changed')]),
      { id: 'gate', kind: 'if', title: 'Check clients?', summary: 'Continues for the overnight schedule, a manual run, or a form asking to check again.',
        cond: 'steps["apply_findings"]["outputs"]["should_check"]', then: ['run_checks', 'publish_report'], else: [] },
      node('run_checks', 'Check the ledgers', 'For each client due a check (until the time budget runs out; the next run carries on): reads its Xero file, runs the daily or weekly checks, merges them with its findings file in Knowledge, and rewrites its Checks item in WorkQ.', ['util', 'xero', 'checks'],
        [hidden('only', 'list[str]', step('apply_findings', 'only'), 'Clients to check'), formPicker('findings_form', 'check-findings', 'Check findings form'),
          hidden('look_back_months', 'str', '{{ params.look_back_months }}', 'Look back (months)')],
        [out('summary', 'dict', 'Clients checked, findings open, new and resolved, errors'), out('problem', 'str', 'Why nothing was checked, or empty')]),
      node('publish_report', 'Publish the weekly report', 'Once a week, after every client is checked: saves the data quality report (open findings by business, and the client queries) as an HTML artifact and notifies the checks owner.', ['util', 'checks'],
        [hidden('summary', 'dict', step('run_checks', 'summary'), 'Summary', true), hidden('problem', 'str', step('run_checks', 'problem'), 'Problem')],
        [out('report_url', 'str', 'Link to the report, when one was published')]),
    ],
    rootOrder: ['apply_findings', 'gate'],
  },
  {
    key: 'split-relay',
    neutral: true,
    name: 'Bookkeeping: File split documents',
    description:
      'When Process bill splits a PDF that holds several invoices or statements, it saves the parts in Bookkeeping Split/<client>. '
      + 'This moves each part into the client’s Bookkeeping Inbox folder, where Process bill takes it like any other PDF (an '
      + 'automation’s own new files never start it again, so the move has to come from here). Other files are ignored.',
    triggers: [{ kind: 'event', eventType: 'knowledge.file_created', filter: { scope: 'org' } }],
    params: [],
    scopes: ['files:read', 'files:write'],
    forms: [],
    nodes: [
      node('relay', 'Move the part to the inbox', 'Moves a PDF saved in Bookkeeping Split/<client> into Bookkeeping Inbox/<client>.', ['util'],
        [hidden('path', 'str', '{{ trigger.event.subject.path }}', 'File path')],
        [out('moved_to', 'str', 'Where the part went, or empty when the file wasn’t a split part')]),
    ],
    rootOrder: ['relay'],
  },
  {
    key: 'abr-lookups',
    neutral: true,
    name: 'Bookkeeping: Register lookups (ABR)',
    description:
      'Every night before the ledger checks, looks up each client’s suppliers and customers on the Australian Business ' +
      'Register (ABN status, GST registration, DGR status) and saves the results, so Ledger checks can run the register ' +
      'checks: cancelled businesses still being billed or paid, GST charged by businesses that aren’t registered, ' +
      'donations to non-DGR bodies, ABNs that look wrong. Each business is re-checked weekly. Also searches the register ' +
      'for a few suppliers with no ABN. Needs the ABR Lookup extension; publish it only if that’s installed. Reads only. ' +
      'For a test company with made-up ABNs, a CSV in Bookkeeping/Test register named after the client is read instead ' +
      'of the register (see the README).',
    triggers: [{ kind: 'schedule', cron: '30 23 * * *', timezone: 'Australia/Sydney' }, { kind: 'manual' }],
    params: [
      { name: 'client_name', type: 'str', control: 'text', label: 'Client business (manual runs only: looks it up now)', required: false, value: '' },
    ],
    scopes: ['files:read', 'files:write', 'connectors:abr'],
    forms: [],
    nodes: [
      node('refresh_register', 'Look up the register', 'For each client with ledger checks on: looks up its ABNs (from Ledger checks and bill PDFs) that are new or over a week old, searches the register for a few suppliers with no ABN, and saves the results in Knowledge.', ['util', 'checks', 'abr'],
        [hidden('client_name', 'str', '{{ params.client_name }}', 'Client')],
        [out('summary', 'dict', 'Clients, ABNs looked up and names searched'), out('problem', 'str', 'Why nothing was looked up, or empty')]),
    ],
    rootOrder: ['refresh_register'],
  },
  {
    key: 'asset-lookups',
    name: 'Bookkeeping: Asset lookups (Xero Assets)',
    description:
      'Every Sunday night before the weekly ledger checks, reads each client’s fixed asset register in Xero (draft assets, ' +
      'and the fixed asset accounts its asset types use) and saves it, so Ledger checks can run the fixed asset checks: ' +
      'assets left in draft, and fixed asset accounts with a balance that no asset type uses. Needs Xero Assets API ' +
      '(from the Xero Official extension) connected; publish it only once that’s connected. Reads only.',
    triggers: [{ kind: 'schedule', cron: '0 23 * * 0', timezone: 'Australia/Sydney' }, { kind: 'manual' }],
    params: [
      { name: 'client_name', type: 'str', control: 'text', label: 'Client business (manual runs only: reads it now)', required: false, value: '' },
    ],
    scopes: ['files:read', 'files:write', 'connectors:xero-assets-api'],
    forms: [],
    nodes: [
      node('refresh_assets', 'Read the fixed asset register', 'For each client with ledger checks on: reads its draft fixed assets and the accounts its asset types use from Xero Assets, and saves them for Ledger checks.', ['util'],
        [hidden('client_name', 'str', '{{ params.client_name }}', 'Client')],
        [out('summary', 'dict', 'Clients read, draft assets and asset types'), out('problem', 'str', 'Why nothing was read, or empty')]),
    ],
    rootOrder: ['refresh_assets'],
  },


  // ── Payroll (phase 1: check and prepare; nothing is written to Xero Payroll) ──
  {
    payrollOnly: true,
    key: 'payroll-start',
    name: 'Bookkeeping: Start pay runs (Xero Payroll)',
    description:
      'Every hour on weekdays, for each client with payroll settings: on the preparation day of its pay calendar, opens the ' +
      'pay run item with the checklist and the Pay run form; says when the period’s timesheets are in Xero Payroll; and, if ' +
      'Deputy timesheets are late, drafts a chase email for the payroll officer to send.',
    triggers: [{ kind: 'schedule', cron: '0 7-17 * * 1-5', timezone: 'Australia/Sydney' }, { kind: 'manual' }],
    params: [
      { name: 'client_name', type: 'str', control: 'text', label: 'Client business (manual runs only: opens its pay run now)', required: false, value: '' },
    ],
    scopes: ['files:read', 'files:write', 'workq:write', 'ai:generate', 'connectors:xero-payroll-au-api'],
    forms: ['payrun'],
    nodes: [
      node('start_runs', 'Open pay runs and watch for timesheets', 'Opens each client’s pay run item on its preparation day, notes when timesheets are in Xero Payroll and drafts a chase when they’re late.', ['util', 'payroll'],
        [hidden('client_name', 'str', '{{ params.client_name }}', 'Client'), hidden('now', 'str', '{{ trigger.now }}', 'Run time'),
          formPicker('payrun_form', 'payrun', 'Pay run form')],
        [out('summary', 'str', 'What happened')]),
    ],
    rootOrder: ['start_runs'],
  },
  ...[['deputy', 'Xero Payroll + Deputy', ['connectors:xero-payroll-au-api', 'connectors:deputy']], ['xero', 'Xero Payroll', ['connectors:xero-payroll-au-api']]].map(
    ([provider, label, connectors]) => ({
      payrollOnly: true,
      key: `payroll-check-${provider}`,
      codeKey: 'payroll-check',
      name: `Bookkeeping: Check pay run (${label})`,
      description:
        'When the payroll officer chooses Run the checks on a pay run item (or run by hand with the client’s name): compares ' +
        (provider === 'deputy' ? 'Deputy hours with Xero Payroll per employee per day, ' : 'the timesheets in Xero Payroll, ') +
        'lists missing starters and salaried staff with timesheets, splits each casual’s shifts into penalty bands and checks ' +
        'the rates against the client’s pay guide, lists this period’s changes (junior birthdays, arrangements ending, 1 July) ' +
        'and reimbursement differences, runs the checks catalogue’s payroll checks (employee records, payslips, pay items and ' +
        'super owed), then posts a report and one drafted query email. Reads only. Publish one version.',
      triggers: [
        { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:payrun' } },
        { kind: 'manual' },
      ],
      params: [
        { name: 'client_name', type: 'str', control: 'text', label: 'Client business (manual runs only)', required: false, value: '' },
      ],
      scopes: ['files:read', 'files:write', 'workq:write', 'ai:generate', 'artifacts:write', ...connectors, 'connectors:xero-api'],
      forms: ['payrun'],
      nodes: [
        node('load_run', 'Find the pay run', 'Finds the pay run for the item (or the client’s open one), records the officer’s notes, and handles Cancel.', ['util', 'payroll'],
          [hidden('todo_id', 'str', '{{ trigger.event.subject.todo_id }}', 'Pay run item'),
            hidden('responses', 'dict', '{{ trigger.event.payload.responses }}', 'Form answers'),
            hidden('client_name', 'str', '{{ params.client_name }}', 'Client'), hidden('actor', 'str', '{{ trigger.actor_user_id }}', 'Person')],
          [out('should_check', 'bool', 'True when the checks should run'), out('ctx', 'dict', 'Settings, client, payroll settings and pay run'),
            out('problem', 'str', 'Why the checks won’t run, or empty')]),
        { id: 'gate', kind: 'if', title: 'Only when asked', summary: 'Continues only for Run the checks.',
          cond: 'steps["load_run"]["outputs"]["should_check"]', then: ['check', 'report'], else: [] },
        node('check', 'Check the pay run', 'Reads the pay calendar’s employees, timesheets, pay items and draft pay run from Xero Payroll' + (provider === 'deputy' ? ', the period’s Deputy timesheets,' : '') + ' the pay guide and the reimbursement file, runs the catalogue’s payroll checks (with the super liability’s balance from Xero), and works out what to fix.', ['util', 'xero', 'payroll'],
          [fixed('provider', 'str', provider, 'Timesheet source'), hidden('ctx', 'dict', step('load_run', 'ctx'), 'Context', true),
            hidden('problem', 'str', step('load_run', 'problem'), 'Problem so far')],
          [out('findings', 'dict', 'What the check found'), out('problem', 'str', 'Why the check stopped, or empty')]),
        node('report', 'Report and draft queries', 'Saves the check as an HTML report, comments a summary on the pay run item, and drafts one query email to the client.', ['util', 'payroll'],
          [hidden('ctx', 'dict', step('load_run', 'ctx'), 'Context', true), hidden('findings', 'dict', step('check', 'findings'), 'Findings'),
            hidden('problem', 'str', step('check', 'problem'), 'Problem so far')],
          [out('open_items', 'int', 'Things to fix or confirm'), out('report_url', 'str', 'The check report')]),
      ],
      rootOrder: ['load_run', 'gate'],
    })),
  {
    payrollOnly: true,
    key: 'payroll-pack',
    name: 'Bookkeeping: Build payroll review pack (Xero Payroll)',
    description:
      'When the payroll officer chooses Ready for review on a pay run item: reads the draft pay run from Xero Payroll and builds ' +
      'the review pack (totals, each employee’s pay, the last check, this period’s changes and notes), then sends it to the ' +
      'internal reviewer as a WorkQ item with the Payroll review form.',
    triggers: [
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:payrun' } },
      { kind: 'manual' },
    ],
    params: [
      { name: 'client_name', type: 'str', control: 'text', label: 'Client business (manual runs only)', required: false, value: '' },
    ],
    scopes: ['files:read', 'files:write', 'workq:write', 'artifacts:write', 'connectors:xero-payroll-au-api'],
    forms: ['payrun', 'payroll-review'],
    nodes: [
      node('build_pack', 'Build the review pack', 'Builds the review pack from the draft pay run and sends it to the internal reviewer.', ['util', 'payroll'],
        [hidden('todo_id', 'str', '{{ trigger.event.subject.todo_id }}', 'Pay run item'),
          hidden('responses', 'dict', '{{ trigger.event.payload.responses }}', 'Form answers'),
          hidden('client_name', 'str', '{{ params.client_name }}', 'Client'), hidden('actor', 'str', '{{ trigger.actor_user_id }}', 'Person'),
          formPicker('review_form', 'payroll-review', 'Payroll review form')],
        [out('outcome', 'str', 'in_review, no_draft, no_pay_run or ignored'), out('pack_url', 'str', 'The review pack')]),
    ],
    rootOrder: ['build_pack'],
  },
  {
    payrollOnly: true,
    key: 'payroll-review',
    name: 'Bookkeeping: Apply payroll review',
    description:
      'When the Payroll review or Client payroll approval form is submitted: an approved internal review creates the client ' +
      'approval item with a drafted email; changes go back to the payroll officer; the client’s approval completes the pay run ' +
      '(or asks the practice to post it, per the settings).',
    triggers: [
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:payroll-review' } },
      { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:client-payroll-approval' } },
    ],
    params: [],
    scopes: ['files:read', 'files:write', 'workq:write', 'ai:generate'],
    forms: ['payroll-review', 'client-payroll-approval'],
    nodes: [
      node('apply_payroll_review', 'Apply the review', 'Moves the pay run to client approval, back to the officer, or to done.', ['util', 'payroll'],
        [hidden('todo_id', 'str', '{{ trigger.event.subject.todo_id }}', 'Review item'),
          hidden('form_id', 'str', '{{ trigger.event.subject.form_id }}', 'Submitted form', true),
          hidden('responses', 'dict', '{{ trigger.event.payload.responses }}', 'Form answers'),
          hidden('actor', 'str', '{{ trigger.actor_user_id }}', 'Person'),
          formPicker('review_form', 'payroll-review', 'Payroll review form'),
          formPicker('client_form', 'client-payroll-approval', 'Client payroll approval form')],
        [out('outcome', 'str', 'What happened')]),
    ],
    rootOrder: ['apply_payroll_review'],
  },
  // Email intake: one automation per mailbox kind, so each only needs its own connector connected to publish.
  ...[
    ['outlook', 'Outlook', 'm365-mail-read', 'the owner’s Outlook mailbox',
      'Needs the Microsoft 365 extension, with Outlook connected by the automation’s owner.'],
    ['outlook-shared', 'Outlook shared mailbox', 'm365-mail-shared', 'the shared Outlook mailbox named in Bookkeeping setup (e.g. accounts@…)',
      'Needs the Microsoft 365 shared mailbox connection (m365-mail-shared, part of this extension), connected by an owner who has access to that mailbox.'],
    // Personal Microsoft accounts (Hotmail, Outlook.com, Live.com) can't sign in to the Microsoft 365 connection, which
    // is work or school only; they have their own Hotmail connection with the same mail tools.
    ['hotmail', 'Hotmail', 'hotmail-mail', 'the owner’s Hotmail or Outlook.com inbox',
      'Needs the Microsoft 365 extension, with hotmail-mail connected by the automation’s owner, signed in with that personal Microsoft account (Hotmail, Outlook.com or Live.com).'],
    ['gmail', 'Gmail', 'google-workspace-gmail', 'the owner’s Gmail',
      'Needs the Google Workspace extension, with Gmail connected by the automation’s owner.'],
  ].map(
    ([provider, label, server, mailbox, needs]) => ({
      key: `email-intake-${provider}`,
      codeKey: 'email-intake',
      neutral: true,
      name: `Bookkeeping: Email intake (${label})`,
      description:
        `Every 15 minutes, reads the new emails in ${mailbox}: the Inbox, any other folders (or Gmail labels) listed in ` +
        'Bookkeeping setup, and each client’s own mail folder. Carries on from where the last run stopped, so none are missed. ' +
        'AI picks out supplier bills, the clients’ own sales invoices, statements and requests to raise an invoice; each attachment ' +
        'is checked, so terms and conditions or a remittance sent with a bill are left alone. Several photos become one PDF (an ' +
        'iPhone’s HEIC photos are converted). Each bill is filed in its client’s Bookkeeping Inbox folder (by its mail folder, or by ' +
        'the names, trading names and ABN on it), where Process bill takes over. A bill with nothing readable attached (a link to ' +
        'view it online) becomes a WorkQ item. Other emails are left untouched. ' + needs,
      triggers: [{ kind: 'schedule', cron: '*/15 * * * *', timezone: 'Australia/Sydney' }, { kind: 'manual' }],
      params: [],
      scopes: ['files:read', 'files:write', 'workq:write', 'ai:generate', `connectors:${server}`],
      forms: [],
      nodes: [
        node('find_emails', 'Find new emails', `Lists the emails received in each ${label} folder to read since that folder’s last run, oldest first, that haven’t been looked at yet.`, ['util', 'mail', 'route'],
          [fixed('provider', 'str', provider, 'Mailbox')],
          [out('candidates', 'list[dict]', 'New emails, oldest first'), out('since', 'str', 'How far back a new folder looks'),
            out('cursors', 'dict', 'Where each folder carries on from next time'), out('notes', 'list[str]', 'Folders that couldn’t be read, and emails left for the next run'),
            out('problem', 'str', 'Why nothing was checked, or empty')]),
        node('triage_emails', 'Pick out the bills', 'Has AI decide which emails are supplier bills, sales invoices or statements (with a PDF, or photos when there is no PDF), requests to raise an invoice, or bills with nothing readable attached; everything else is left alone.', ['util', 'mail'],
          [fixed('provider', 'str', provider, 'Mailbox'), hidden('candidates', 'list[dict]', step('find_emails', 'candidates'), 'New emails'),
            hidden('problem', 'str', step('find_emails', 'problem'), 'Problem so far')],
          [out('bills', 'list[dict]', 'Emails carrying a supplier bill, sales invoice or statement'), out('requests', 'list[dict]', 'Emails asking for an invoice to be raised'),
            out('unreadable', 'list[dict]', 'Bills with no PDF or photo attached (a link, or a Word or Excel file)'),
            out('skipped', 'list[dict]', 'Emails left alone, and why')]),
        node('file_bills', 'File each one under its client', 'Checks each attachment, turns photos into one PDF, and files each bill, invoice or statement in its client’s Bookkeeping Inbox folder (starting Process bill) and each invoice request in Bookkeeping Requests. Anything it can’t place, and bills with nothing readable attached, become WorkQ items.', ['util', 'mail', 'route'],
          [fixed('provider', 'str', provider, 'Mailbox'), hidden('bills', 'list[dict]', step('triage_emails', 'bills'), 'Bills'),
            hidden('requests', 'list[dict]', step('triage_emails', 'requests'), 'Invoice requests'),
            hidden('unreadable', 'list[dict]', step('triage_emails', 'unreadable'), 'Bills with nothing readable attached'),
            hidden('skipped', 'list[dict]', step('triage_emails', 'skipped'), 'Left alone'),
            hidden('cursors', 'dict', step('find_emails', 'cursors'), 'Folder cursors'), hidden('notes', 'list[str]', step('find_emails', 'notes'), 'Notes'),
            hidden('since', 'str', step('find_emails', 'since'), 'Intake start'), hidden('problem', 'str', step('find_emails', 'problem'), 'Problem so far')],
          [out('filed', 'int', 'Bills and invoices filed under a client'), out('requested', 'int', 'Invoice requests filed under a client'),
            out('unmatched', 'int', 'Emails that need a client'), out('summary', 'str', 'What happened')]),
      ],
      rootOrder: ['find_emails', 'triage_emails', 'file_bills'],
    })),
];

// ── Bookkeeping checks for MYOB and QuickBooks (decision D18): the ledger checks with their own light setup ──
// `node gen-ext.js <root> myob` (or quickbooks) builds a checks-only pack. Its components have their own originKeys, so
// a workspace with Bookkeeping for Xero as well gets two separate sets; Knowledge (settings, clients, findings) is shared.
export const LEDGERS = {
  myob: { name: 'MYOB', server: 'myob-accounting', lib: 'myob', file: 'company file', register: true },
  quickbooks: { name: 'QuickBooks', server: 'quickbooks-accounting', lib: 'qbo', file: 'company', register: false },
};
export const CHECKS_FORMS = ['checks-setup', 'checks-client', 'check-findings'];

const withLedger = (n, ledger) => ({ ...n, params: [...n.params, fixed('ledger', 'str', ledger, 'Ledger')] });

export function checksAutomations(ledger) {
  const L = LEDGERS[ledger];
  if (!L) throw new Error(`unknown ledger ${ledger}`);
  const base = (key) => AUTOMATIONS.find((a) => a.key === key);
  const checks = base('ledger-checks');
  const what = ledger === 'myob'
    ? 'fraud and duplicate checks daily (duplicate bills and invoices, spend money that matches a bill, new suppliers paid ' +
      'fast), the rest weekly (GST, unreconciled and unsent items, suspense balances, journals, GST registration). Checks ' +
      'MYOB’s API can’t answer (attachments, supplier bank details, the lock period) are listed on the item as not checked. '
    : 'fraud and duplicate checks daily (duplicate bills and invoices, expenses that match a bill, new suppliers paid fast), ' +
      'the rest weekly (GST, attachments over $82.50, unsent invoices, suspense balances, the closing date, journals, GST ' +
      'registration). A QuickBooks connection reaches one company, so a client is checked while QuickBooks is connected to ' +
      'its company. Checks QuickBooks’ API can’t answer (ABNs, supplier bank details, reconciliation) are listed on the ' +
      'item as not checked. ';
  const pack = [
    {
      key: 'checks-start',
      name: `Bookkeeping: Start checks setup (${L.name})`,
      description:
        'Creates the WorkQ items that set up the ledger checks: the Bookkeeping checks setup form (first run only, and not ' +
        `when Bookkeeping for Xero is set up already) and one Client checks settings (${L.name}) form per business you list. ` +
        'Run it again any time to add businesses.',
      triggers: [{ kind: 'manual' }],
      params: [{ name: 'client_names', type: 'str', control: 'text', label: 'Client businesses to set up (one per line)',
        description: 'Leave blank on the first run to create only the Bookkeeping checks setup item.', required: false, value: '' }],
      scopes: ['workq:write', 'files:read'],
      forms: ['checks-setup', 'checks-client'],
      nodes: [withLedger(node('start_checks', 'Create setup items', 'Creates the Bookkeeping checks setup item if bookkeeping is not set up yet, and one client checks settings item per business listed, each with its form attached.', ['util'],
        [formPicker('setup_form', 'checks-setup', 'Bookkeeping checks setup form'), formPicker('client_form', 'checks-client', `Client checks settings (${L.name}) form`),
          hidden('client_names', 'str', '{{ params.client_names }}', 'Client names'), hidden('actor', 'str', '{{ trigger.actor_user_id }}', 'Person who ran it')],
        [out('created_count', 'int', 'How many setup items were created'), out('summary', 'str', 'What happened')]), ledger)],
      rootOrder: ['start_checks'],
    },
    {
      key: 'checks-apply',
      name: `Bookkeeping: Apply checks setup (${L.name})`,
      description:
        `When a Bookkeeping checks setup or Client checks settings (${L.name}) form is submitted, saves the answers to Knowledge ` +
        '(Bookkeeping/settings.json, keeping anything Bookkeeping for Xero saved, and Bookkeeping/Clients/<client>.json) and ' +
        `finds the client’s ${L.name} ${L.file}.`,
      triggers: [
        { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:checks-setup' } },
        { kind: 'event', eventType: 'form.response_submitted', filter: { form_id: '@form:checks-client' } },
      ],
      params: [],
      scopes: ['workq:write', 'files:read', 'files:write', `connectors:${L.server}`],
      forms: ['checks-setup', 'checks-client'],
      nodes: [withLedger(node('apply_checks', 'Save the settings', `Saves the setup or client answers to Knowledge, matches the client to its ${L.name} ${L.file}, and comments on the setup item with the next steps.`, ['util', L.lib],
        [hidden('responses', 'dict', '{{ trigger.event.payload.responses }}', 'Form answers'),
          hidden('todo_id', 'str', '{{ trigger.event.subject.todo_id }}', 'Setup item'),
          hidden('form_id', 'str', '{{ trigger.event.subject.form_id }}', 'Submitted form', true),
          hidden('actor', 'str', '{{ trigger.actor_user_id }}', 'Person who submitted it'),
          formPicker('setup_form', 'checks-setup', 'Bookkeeping checks setup form'), formPicker('client_form', 'checks-client', `Client checks settings (${L.name}) form`)],
        [out('outcome', 'str', 'settings_saved, client_saved, file_not_found, other_ledger or ignored')]), ledger)],
      rootOrder: ['apply_checks'],
    },
    {
      ...checks,
      codeKey: 'ledger-checks',
      name: `Bookkeeping: Ledger checks (${L.name})`,
      description:
        `Overnight, checks each client’s ${L.name} ${L.file} against the mySMB checks catalogue, wherever the entries came ` +
        `from: ${what}Keeps one Checks item per client in WorkQ, rewritten each run with what is open; tick a line or use the ` +
        'Check findings form to dismiss or snooze one. Publishes a weekly data quality report. Reads only: nothing is changed ' +
        `in ${L.name}. Run by hand with a client’s name to check it now.`,
      scopes: [...checks.scopes.filter((s) => !s.startsWith('connectors:')), `connectors:${L.server}`],
      nodes: checks.nodes.map((n) => {
        if (n.id === 'run_checks') return withLedger({ ...n, summary: n.summary.replace('its Xero file', `its ${L.name} ${L.file}`), libs: ['util', L.lib, 'checks'] }, ledger);
        if (n.id === 'publish_report') return withLedger(n, ledger);
        return n;
      }),
    },
  ];
  if (L.register) {
    const abr = base('abr-lookups');
    pack.push({
      ...abr,
      codeKey: 'abr-lookups',
      name: `Bookkeeping: Register lookups (ABR, ${L.name})`,
      description: abr.description.replace('each client’s suppliers and customers', `each ${L.name} client’s suppliers and customers`),
      // A quarter of an hour after Bookkeeping for Xero's, so a workspace with both doesn't send them to the register together.
      triggers: [{ kind: 'schedule', cron: '45 23 * * *', timezone: 'Australia/Sydney' }, { kind: 'manual' }],
      nodes: abr.nodes.map((n) => withLedger({ ...n, summary: n.summary.replace('(from Ledger checks and bill PDFs)', '(from Ledger checks)') }, ledger)),
    });
  }
  return pack;
}
