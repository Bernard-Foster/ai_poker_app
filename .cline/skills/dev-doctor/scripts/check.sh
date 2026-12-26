#!/usr/bin/env bash
echo "=== PWD ==="
pwd
echo "=== GIT BRANCH ==="
git branch --show-current
echo "=== PACKAGE.JSON FILES ==="
find . -maxdepth 3 -name "package.json" -not -path "*/node_modules/*"
echo "=== WEB-APP SCRIPTS ==="
if [ -f web-app/package.json ]; then
  node -e "const p=require('./web-app/package.json'); console.log(JSON.stringify(p.scripts || {}, null, 2));"
else
  echo "web-app/package.json not found"
fi
