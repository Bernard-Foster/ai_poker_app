---
name: dev-doctor
description: Diagnose missing npm scripts, wrong working directory, or startup failures in this repo. Use whenever npm, dev server, or test commands fail.
---

# Dev Doctor Skill

When a command fails (such as `Missing script: "dev"` or file not found), do NOT give up or blame the environment.

1. Run the diagnostic script via `execute_command`:
   `bash .cline/skills/dev-doctor/scripts/check.sh`
2. Read the exact `package.json` paths and `scripts` output.
3. Re-run the command from the correct subfolder (e.g., `cd web-app && npm run dev`) or report the exact script names found.
