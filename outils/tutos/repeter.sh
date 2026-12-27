# Répète des vidéos sans filmer (gestes seulement), en parallèle : bash outils/tutos/repeter.sh fr 05 11 16
L=$1; shift
for v in "$@"; do ( n=$(cd outils/tutos; ls $v-*.mjs | sed 's/.mjs//'); o=""; [ $L != fr ] && o="--langue=$L"; timeout 170 node outils/tutos/tourner.mjs $n --rapide $o > /c/ProjetRGIE/essais/rep-$L-$v.log 2>&1; echo "== $L $v : code $?"; tail -n 9 /c/ProjetRGIE/essais/rep-$L-$v.log | cut -c1-300 ) & done; wait
