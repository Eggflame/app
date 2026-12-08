#!/usr/bin/env bash
# Fails the check named by $1 when a manual devserver drill ($DRILL) targets it, so the rollback runs without broken code on main.
set -euo pipefail
point=$1
case ${DRILL:-} in
"") exit 0 ;;
unhealthy | e2e-failure) ;;
*)
	echo "::error::Unknown drill '$DRILL'."
	exit 1
	;;
esac
if [[ ${GITHUB_REF:-} != refs/heads/main ]]; then
	echo "::error::A drill runs only on main, not ${GITHUB_REF:-an unknown ref}."
	exit 1
fi
if [[ $DRILL == "$point" ]]; then
	echo "::error::Drill: $point fails on purpose. The devserver must roll back."
	exit 1
fi
