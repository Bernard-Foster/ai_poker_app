---
name: commit
description: Stage, commit, push, and troubleshoot git errors using the terminal. Use whenever the user asks to commit, save progress, or push to GitHub.
---

# Git Commit & Push Skill

You do NOT have a built-in git tool. Always use `execute_command` to run git commands in the terminal. Never output raw JSON tool calls.

## Standard Workflow
1. Check current branch and status:
   `git branch --show-current && git status`
2. Stage changes:
   `git add -A`
3. Commit with a clear message:
   `git commit -m "<type>: <short summary>"`
4. Push to the **current branch** (NEVER hardcode `main`):
   `git push origin HEAD`

## Troubleshooting Common Errors
If any step fails, read the error message and apply the matching fix before retrying:

- **Error: `[rejected] ... (non-fast-forward)`**
  - First check if you pushed to the wrong branch (`git branch --show-current` vs the branch in the error).
  - If you ARE on the right branch, pull and rebase/merge before pushing again:
    `git pull origin $(git branch --show-current)`
  - If there are **no conflicts**, retry `git push origin HEAD`.
  - If there **are merge conflicts**, STOP and list the conflicted files for the user. Do NOT force-push (`git push -f`).

- **Error: `no upstream branch` / `fatal: The current branch has no upstream branch`**
  - Run: `git push -u origin HEAD`

- **Error: `nothing to commit, working tree clean`**
  - Do NOT create an empty commit. Report that there are no local changes to commit.

- **Note about `user.name` / `user.email` warning**
  - This warning is harmless during a commit. Mention it to the user once, but do not let it block the push.

## Rules
- Never claim a commit or push succeeded unless `execute_command` returned exit code `0`.
- Never run `git push --force` or `git reset --hard` unless the user explicitly asks.
