#!/usr/bin/env bash
# Pull the newest lessons/feedback, then push your submitted answers.
set -e
cd "$(dirname "$0")"
git pull --rebase --autostash
git add answers
if git diff --cached --quiet; then
  echo "Không có bài làm mới để đẩy lên."
else
  git commit -m "answers: $(date +%F)"
fi
git push
echo "Xong. Bài mới nhất đã được tải về; bài làm của bạn đã được đẩy lên."
