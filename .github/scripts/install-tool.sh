#!/usr/bin/env bash
set -euo pipefail

case $1 in
gitleaks)
	url=https://github.com/gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz
	sha=551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb
	;;
actionlint)
	url=https://github.com/rhysd/actionlint/releases/download/v1.7.12/actionlint_1.7.12_linux_amd64.tar.gz
	sha=8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8
	;;
zizmor)
	url=https://github.com/zizmorcore/zizmor/releases/download/v1.33.1/zizmor-x86_64-unknown-linux-gnu.tar.gz
	sha=3e6a301c7a820a2501915f5a9de8c0486da82bdec7965f068477538a98743d43
	;;
*)
	echo "Unknown tool $1. Add its release URL and SHA-256 here." >&2
	exit 1
	;;
esac

dir="$RUNNER_TEMP/tools"
mkdir -p "$dir"
curl -fsSL --retry 3 -o "$dir/$1.tar.gz" "$url"
echo "$sha  $dir/$1.tar.gz" | sha256sum --check --quiet
tar -xzf "$dir/$1.tar.gz" -C "$dir" "$1"
rm "$dir/$1.tar.gz"
