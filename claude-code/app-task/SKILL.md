---
name: app-task
description: Send tasks to, read tasks from, and edit tasks in the user's phone task app ("One Thing Now", shown as "Tasks"). Use when the user says to add, put, send or save something to their app, phone, task list or "Tasks"; asks what is on their list, what is due, or to review their tasks; or asks to change, reschedule, rename, re-split, finish, reopen or delete tasks in the app.
---

# Send tasks to the phone app

> If the app was cloned somewhere other than `~/one-thing-now`, replace that path everywhere below.

Tasks go through an encrypted inbox (a secret gist on the user's own GitHub account). The app picks them up the next time it is opened. Nothing to copy or paste.

## Steps

1. Write the task(s) as JSON in this exact format. Break real work into small concrete steps.

```json
{
  "format": "one-thing-now-tasks",
  "tasks": [
    {
      "title": "Short verb-first title",
      "list": "Work",
      "tags": ["work"],
      "due": "2026-12-05",
      "time": "",
      "stakes": 2,
      "notes": "Context the user will need: file paths, links, who it is for.",
      "steps": [
        { "text": "First tiny physical action, e.g. Open X", "est": 5 },
        { "text": "Next concrete step", "est": 25 }
      ]
    }
  ]
}
```

Field rules:
- `list`: a folder path. Folders nest with `/`, e.g. "Work/Reports" (up to 4 deep; there are no Work/Personal top folders any more, each project is its own top folder). Use the most specific existing folder (pull to see them; the snapshot's `lists`); a new path creates the folders. "Inbox" means unsorted.
- `due`: "YYYY-MM-DD" or "" (no deadline). `time`: "HH:MM" 24-hour or "". Only set what the user said or clearly implied; never invent deadlines.
- `stakes`: 1 low, 2 medium, 3 high.
- `tags`: up to 5 short lowercase words.
- Steps: `est` in minutes, 2-60 each (split anything longer). Use `0` only for an instant action such as "Text Sam the address"; give such a task a `time` so it jumps to the front of the app at that time.
- The first step should be a tiny way in (2-5 min). A task with no steps becomes one 15-minute step.
- Up to 100 tasks per send. Do not include the user's API keys or passwords.

2. Send it (from any directory):

```bash
cat > /tmp/otn-send.json <<'EOF'
...the JSON...
EOF
node ~/one-thing-now/scripts/inbox-send.mjs send /tmp/otn-send.json && rm /tmp/otn-send.json
```

The script validates with the app's own import code and refuses anything the app would reject; fix the JSON and resend if it complains.

3. Tell the user, in one or two lines, what was sent (titles and total time) and that it appears when they next open the app.

## Reading the user's tasks

```bash
node ~/one-thing-now/scripts/inbox-send.mjs pull          # readable summary with ids and fingerprints
node ~/one-thing-now/scripts/inbox-send.mjs pull --json   # everything (also saved to ~/.config/one-thing-now/snapshot.json)
```

The phone uploads an encrypted snapshot when tasks change (about 20 s after) and when the app goes to the background. It holds open tasks, tasks done in the last 30 days, lists and notes, the last 30 ticks, the task switched to, and what happened to recent edits. Always say how old the snapshot is. If it says "No snapshot yet", the user needs to add a GitHub token in the app (Settings → Claude Code): a fine-grained token with only Account permissions → Gists: Read and write, made on your own GitHub account (the one the inbox was set up with).

## Editing tasks

Pull first, then write an edits file and send it. `seen` can be left out: the script fills it in from the last pull.

```json
{
  "format": "one-thing-now-edits",
  "edits": [
    { "op": "update", "id": "TASK_ID", "set": { "title": "...", "due": "2026-12-08", "time": "10:00", "stakes": 3 } },
    { "op": "steps", "id": "TASK_ID", "steps": [ { "id": "EXISTING_STEP_ID", "text": "Kept step", "est": 10, "done": true }, { "text": "New step", "est": 15 } ] },
    { "op": "done", "id": "TASK_ID" },
    { "op": "reopen", "id": "TASK_ID" },
    { "op": "delete", "id": "TASK_ID" },
    { "op": "attach", "id": "TASK_ID", "files": [ { "path": "/absolute/path/file.pdf" } ] }
  ]
}
```

Write the file with a heredoc to /tmp/otn-edits.json, then:
`node ~/one-thing-now/scripts/inbox-send.mjs edit /tmp/otn-edits.json && rm /tmp/otn-edits.json`

Rules:
- `update` can set: title, notes, list (a folder path such as "Work"; moving a task between folders is an update), stakes (1-3), due ("YYYY-MM-DD" or ""), time ("HH:MM" or ""), tags (up to 5). Changing due/time resets the reminder to match (time → at that time, date only → the 8:30 morning card).
- `steps` replaces the whole step list. Keep existing step ids for steps that stay (keeps done state and times); omit the id for new steps. It must leave at least one open step; use `done` to finish a task. Step `est` is 0 (instant) or 2-60 minutes.
- `reopen` unticks all of a task's steps.
- Edits apply the next time the app opens. Any edit to a task the user changed on the phone after the snapshot is skipped (they see a note), and the next pull lists skipped edits at the bottom. Pull again and redo the edit if it still makes sense.
- For `delete`, and for edits to many tasks at once, say what will change and get the user's OK first.
- New tasks still go through `send`, not `edit`.

## Attaching files

A task, or one of its steps, can carry files (a tailored resume, a cover letter, a brief), up to 10 per task and 5 MB each. The script encrypts each file with the same key and puts it in a second secret gist; the app opens it in the phone's viewer and can save a copy to Documents › One Thing Now.

- New task: add `"files": [{ "path": "/absolute/path/Resume.pdf", "step": 2 }]` to the task in the tasks file. `step` is the step's number (1 = first step); leave it out to attach to the whole task. `name` is optional (defaults to the file name).
- Existing task (pull first): `{ "op": "attach", "id": "TASK_ID", "files": [{ "path": "/absolute/path/Resume.pdf", "step": "STEP_ID" }] }` in an edits file. Here `step` is the step id from the pull.
- Remove: `{ "op": "detach", "id": "TASK_ID", "files": ["FILE_ID"] }` (file ids are listed under each task in `pull`).
- attach and detach never conflict with changes made on the phone. `pull` removes uploaded files that no task uses any more.
- Attach only files the user wants on the phone. Never attach keys, passwords or setup codes.

## Other commands

- `node ~/one-thing-now/scripts/inbox-send.mjs status` — how many batches the inbox holds.
- `node ~/one-thing-now/scripts/inbox-send.mjs setup` — prints the phone's setup code (Settings → Claude Code). The code contains the encryption key: show it only to the user, never put it in a repo, commit, issue or message to anyone else.

If the script says "No inbox yet", run setup and ask the user to paste the code into the app.
Sending the same task twice is harmless: the app skips an open task with the same title.
