#!/usr/bin/env bash
# Run from the verified release checkout as the unprivileged build user.
set -euo pipefail

if (( EUID == 0 )); then
  echo 'The frontend build needs an unprivileged user.' >&2
  exit 1
fi

if [[ $(node -v) != v24.* ]]; then
  echo 'Node.js 24 is required on the release service PATH.' >&2
  exit 1
fi

chrome_libs="$HOME/.cache/verra-ssg/ubuntu24/root/usr/lib/x86_64-linux-gnu"
if [[ -d "$chrome_libs" ]]; then
  export LD_LIBRARY_PATH="$chrome_libs${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
fi

npm ci --include=dev --no-audit --no-fund
npm run spec:check
chrome_bin=$(node --input-type=module -e 'import puppeteer from "puppeteer"; console.log(await puppeteer.executablePath())')
dependencies=$(ldd "$chrome_bin")
if [[ "$dependencies" == *'not found'* ]]; then
  printf '%s\n' "$dependencies" >&2
  exit 1
fi

export VITE_API_URL=https://europewedding.cn
npm run build:seo
npm run test:home-first-paint
