# Connect your own Claude Code to One Thing Now

Instructions for Claude Code. Do these steps on the user's computer. The user can stop at any point.

Each person has their own inbox: a secret gist on **their own** GitHub account, encrypted with a key that only
their computer and their phone hold. Never use anyone else's setup code, token or gist.

## 1. Check the tools

- `node --version` must be 18 or later. If not, ask the user to install Node.js from nodejs.org.
- `gh --version` must work. If not, ask the user to install the GitHub CLI from cli.github.com.
- `gh auth status` must show the user's **own** GitHub account. If it does not, ask them to run
  `! gh auth login` in this session (browser login, defaults are fine).

## 2. Get the code

If `~/one-thing-now` does not exist:

```bash
git clone https://github.com/ShalemSuma/one-thing-now.git ~/one-thing-now
```

If it exists, run `git -C ~/one-thing-now pull`. No `npm install` is needed for the scripts.
If you clone somewhere else, use that path in every step below.

## 3. Install the skill

Copy `~/one-thing-now/claude-code/app-task/SKILL.md` to `~/.claude/skills/app-task/SKILL.md` (make the folder).
If an `app-task` skill already exists there, ask before replacing it. If the clone is not at `~/one-thing-now`,
change that path in the copied file.

## 4. Create the inbox

```bash
node ~/one-thing-now/scripts/inbox-send.mjs setup
```

It creates a secret gist on the signed-in account and prints a setup code starting with `otn1:`.
Show the code **only to the user**. It contains their encryption key. Never write it to a file in a repo, an issue,
a commit or a message to anyone else. It is saved locally in `~/.config/one-thing-now/inbox.json` (mode 600).

## 5. Tell the user to finish on the phone

1. In the app: **Settings → Claude Code**, paste the setup code, save.
2. Optional, so Claude Code can also read and edit their tasks, not just add them: on github.com, make a
   **fine-grained personal access token** (Settings → Developer settings → Fine-grained tokens) on their own account
   with **no repository access** and only **Account permissions → Gists: Read and write**. Paste it in the same
   settings screen and tap **Save and send now**.

## 6. Test it

Send one small task:

```bash
cat > /tmp/otn-send.json <<'EOF'
{ "format": "one-thing-now-tasks", "tasks": [ { "title": "Say hi from Claude Code", "list": "Inbox", "steps": [ { "text": "Tick this off", "est": 2 } ] } ] }
EOF
node ~/one-thing-now/scripts/inbox-send.mjs send /tmp/otn-send.json && rm /tmp/otn-send.json
```

Ask the user to open the app: the task appears within a few seconds. If they added a token, run
`node ~/one-thing-now/scripts/inbox-send.mjs pull` about 30 seconds later. It should list their tasks.

From then on, they can just ask Claude Code to "add X to my app", "what's due this week?", or
"move my report to Friday". The app-task skill covers it.
