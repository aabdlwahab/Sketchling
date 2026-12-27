one(){ TEMP=0.4 QWEN=fast python3 -u lesson.py $1 $2 0 tuned strip qwen3 form > F-$1-$2.log 2>&1; }
export -f one
printf '%s\n' "interest r-1" "fridge r-1" "interest r-2" "fridge r-2" "interest r-3" "fridge r-3" "heart r-1" "cookie r-1" "dns r-1"| xargs -P 3 -L 1 bash -c 'one "$@"' _
