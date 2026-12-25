---
name: commit
description: Stage, commit, and optionally push git changes using the terminal. Use whenever the user asks to commit, save progress, or push to GitHub.
---

# Git Commit Skill

You do NOT have a built-in git tool. You MUST use `execute_command` to run git commands in the terminal.

## Steps
1. Check status:
   `git status`
2. Stage changes:
   `git add -A`
3. Commit with a clear, concise message (including any divergence/notes requested by the user):
   `git commit -m "<type>: <short summary>"`
4. Push only if the user explicitly asked to push:
   `git push`

## Rules
- Never claim a commit succeeded unless `execute_command` actually ran `git commit` and returned output.
- Never output raw JSON tool calls. Always invoke `execute_command` natively.
