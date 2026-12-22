#!/bin/bash
set -e
cd "$(dirname "$0")/.."
npx vp build
site=$(mktemp -d)
cp -r dist/. "$site"
cd "$site"
touch .nojekyll
git init -q -b gh-pages
git add -A
git -c user.name="$(git -C "$OLDPWD" config user.name)" -c user.email="$(git -C "$OLDPWD" config user.email)" commit -qm "Publish the production build"
git push -qf "$(git -C "$OLDPWD" remote get-url origin)" gh-pages
cd "$OLDPWD"
rm -rf "$site"
