#!/usr/bin/env bash
# Prints hotfix=true for a pull request from a hotfix/ branch of this repository into main.
set -euo pipefail
head_ref=$1
head_repo=$2
base_ref=$3
if [[ $head_ref == hotfix/* && $head_repo == "${GITHUB_REPOSITORY:?}" && $base_ref == main ]]; then
	echo "hotfix=true"
else
	echo "hotfix=false"
fi
