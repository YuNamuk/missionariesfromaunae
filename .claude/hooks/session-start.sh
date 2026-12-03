#!/bin/bash
# 클라우드 세션 준비. 로컬에서는 아무것도 하지 않는다.
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0

# 스크립트들이 --env-file=.env.local 을 요구하므로 빈 파일을 둔다. 실제 값은 클라우드 환경변수에서 온다.
[ -f .env.local ] || : > .env.local

if [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm ci --no-audit --no-fund >&2 || echo "npm ci 실패: 의존성을 직접 설치해야 합니다."
fi

missing=""
for k in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY; do
  [ -n "${!k}" ] || grep -q "^$k=." .env.local || missing="$missing $k"
done
[ -z "$missing" ] || echo "환경변수 없음:$missing. DB 스크립트(devreq 등)는 쓸 수 없고 사이트는 정적 시드로 동작합니다. docs/CLOUD.md 참고."
exit 0
