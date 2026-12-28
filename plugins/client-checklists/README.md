# Client Checklists

Give every client its own copy of your master checklists: monthly bookkeeping, quarterly BAS, year-end and onboarding. Change, add or remove tasks for one client without touching the master, and keep a record of why any task was dropped.

## Getting started

**Once, by a workspace admin:**

1. Make sure **Records** is turned on for the workspace. The extension can't be installed without it.
2. Install **Client Checklists** from Extensions, then publish its two tables (*Client checklists* and *Client checklist tasks*) and its three automations.
3. Rename two Decision choices so they're clear (recommended): in the admin Record Designer, open *Client checklist tasks* › **Decision for this client** › Edit, and under **Choices** change *Remove* to **Remove (asks the approver first if the task is required)** and *Request removal* to **Ask approver to remove**. Only retype the labels: don't delete a choice (the ✕), as the automation still uses every choice. An extension update can't change these labels, so do this once in each workspace.
4. Don't switch on *Required* for **Reason**: that would block saving every task, including the ones you keep.

**Day-to-day use:**

1. **Make a master.** In Activity Templates, create your standard checklist (for example "Monthly bookkeeping"). Start a step's title with `[required]` if it can't be skipped without approval. Publish it.
2. **Give a client their copy.** In Automations, open *Client checklists: Add a checklist to a client*, click **Run now**, choose the client and the master, and how often it repeats. You can leave *Assigned to* and *Approver* empty: both default to you.
3. **Tailor the client's copy.** Under **Client Checklists** › *Client checklist tasks* in the sidebar, open a task and set **Decision for this client**: *Change for this client* (after filling in *Task name for this client*), *Remove* (fill in *Reason* first), or *Keep*. Use **Remove** for any removal: it removes an optional task straight away and sends a required one to the approver, and the Decision then shows *Ask approver to remove* while it waits. (Picking *Ask approver to remove* yourself sends any task, even an optional one, for approval.) The approver picks **Remove** to approve or **Keep** to decline. The status updates a few seconds after you save; reload the list to see it.
4. **Each period's work appears in WorkQ** automatically every morning, one item per task the client keeps, linked to the client.

## What's in the box

- **Custom tables:**
  - *Client checklists*: one row per client per master checklist (an Activity template), with who it's assigned to, the approver, and how often it repeats.
  - *Client checklist tasks*: the client's copy, one row per task.
- **Automations:**
  - *Client checklists: Add a checklist to a client*: run it with a client and a master to attach a checklist. It also runs every night at 1:30am (Sydney) to sync every client's copy with its master.
  - *Client checklists: Apply task decisions*: runs whenever a task changes; applies its Decision to its status and handles approvals for required tasks.
  - *Client checklists: Create this period's items*: every morning at 6am (Sydney), creates each active checklist's WorkQ items for the current period.

## How it works

1. **Masters are your own Activity templates.** Make one per checklist in Activity Templates. Start a step's title with `[required]` (for example "[required] Lodge the BAS") if it can't be skipped without approval; the marker is removed from the client's task name. A step tag `required` works too, where a template carries step tags.
2. **Attach a master to a client.** Run *Client checklists: Add a checklist to a client* and choose the client, the master, how often it repeats, who it's assigned to and the approver. Left empty, *Assigned to* and *Approver* default to you. The monthly *Due day* (default the 28th) and *First period starts* are set afterwards on the client checklist itself. Every step of the master becomes a task on the client's copy, with the status **Kept**.
3. **Tailor the copy in Records › Client checklist tasks.** Open a task and use its **Decision for this client**. The *Status* field is set for you: the platform doesn't let people change a custom table's status directly.
   - **Change a task:** fill in *Task name for this client*, *Due* or *Assign to*, and set Decision to **Change for this client**.
   - **Add a task for this client only:** create a task linked to the client checklist (leave *Master step ID* empty, and give *Task key* any unique text such as "added-1"); its status becomes **Added for this client** automatically.
   - **Remove an optional task:** fill in **Reason**, then set Decision to **Remove**. The status becomes **Removed**. (Without a reason, the Decision is cleared and you're told why.)
   - **Remove a required task:** fill in **Reason**, then set Decision to **Remove** (or **Request removal**). The status becomes **Removal requested**, and the approver (or, if the checklist has none, the person it's assigned to) gets a WorkQ approval item, linked to the client; WorkQ notifies them, and the notification opens the item. The approver sets Decision to **Remove** to approve, or **Keep** to decline; the WorkQ item closes either way.
   - **Undo:** set Decision to **Keep** to bring a removed task back.
   - Every status change is kept in the task's history (who and when). The reason is on the task. *Delete* only archives a task; use Decision instead.
4. **When a master changes**, the nightly sync updates every client's copy:
   - a new **required** step is added as Kept;
   - a new optional step arrives as **New in master** for review;
   - a step the master drops becomes **Retired in master**;
   - renamed steps update *Task in the master*, and the task's name too unless it has a name for this client.

   Tasks a person removed, or asked to remove, are never changed by the sync.

5. **Each period's WorkQ items** are created every morning by *Create this period's items*, once per period:
   - one item per task the client keeps (Kept, Changed, Added, and a removal still awaiting approval); Removed, Retired and New-in-master tasks are left out;
   - titled "<client>: <task> (<period>)", assigned to the task's *Assign to* (else the checklist's *Assigned to*), linked to the client (it shows on the client's WorkQ tab), labelled `checklist`, the client, the master and the period, visible to everyone in the workspace, and *high* priority when required;
   - due dates: monthly on the checklist's *Due day* (default the 28th); quarterly on the BAS due date (28 Oct, 28 Feb, 28 Apr, 28 Jul); yearly (year ended 30 June) on 31 October; a task's own *Due (days after the period starts)* overrides it;
   - a checklist starts on its *First period starts* date; *Last period created* shows the latest period done.

**Not in this version:** tasks that close themselves from ledger checks, and a variance view.

## Limits

- A notification sent by an automation (such as "Add a reason to remove…") opens the automation's run page, not the task: a platform limit.
- Assigning yourself an approval (when you are both requester and approver) sends no WorkQ notification; the item is still in your WorkQ.
- Reason can't be made required only for removals yet (the platform has no editor for that rule), so a removal without a reason is blocked after saving, with a notification, not on the form.
- A checklist's *Assigned to* and *Approver* can't be changed on its record page. To change them, run *Client checklists: Add a checklist to a client* again with the same client and master and the new people.
- People without access to Automations can't open a notification sent by an automation; its text says what to do.
- The approver is a person on the client checklist; if it's empty, the person the checklist is assigned to approves. With neither set, anyone can approve.
- Masters made in an extension are overwritten when that extension updates. Use your own Activity templates as masters.

## Configuration

No configuration variables are required. After installing:

1. Review and publish the two custom tables during extension setup.
2. Publish the three automations (they install as drafts).
