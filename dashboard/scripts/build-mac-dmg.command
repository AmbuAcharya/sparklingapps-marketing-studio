#!/bin/bash
set -e
cd "$(dirname "$0")/.."

echo "=== Sparkling Marketing Studio — macOS .dmg Builder ==="
if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js (>= 20) is required. Install from https://nodejs.org or: brew install node"
  exit 1
fi

echo "1/3 Installing dependencies..."
npm install

echo "2/3 Building Next.js standalone + macOS .dmg..."
npm run dist:mac

echo "3/3 Done! Your .dmg is in: $(pwd)/dist-desktop/"
open "$(pwd)/dist-desktop"
