# Refilme des vidéos l'une après l'autre ; une ratée est refaite une fois. bash outils/tutos/refilmer.sh fr 01 02 nl 03
for a in "$@"; do case $a in fr|nl|de) L=$a; continue;; esac
O=""; [ $L != fr ] && O="--langue=$L"
for e in 1 2; do r=$(node outils/tutos/tout.mjs $a $O 2>&1 | tail -1); echo "$r"; case "$r" in *"gestes bons"*) break;; esac; done; done
