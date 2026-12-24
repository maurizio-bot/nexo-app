# VIGILANTE DE PAROS (coordinación, en segundo plano). Sale y la despierta con: aviso del candado de una ejecutora, o 15 min sin ninguna rev/* corriendo.
# No se apaga: gancho_condiciones.js no deja cerrar el turno a coordinación sin él. Uso: bash tests/sim/parado.sh
R=repos/maurizio-bot/nexo-app; S=${NEXO_TMP:-/tmp/claude-0/s/982608662366/scratchpad}; mkdir -p $S; v=0; touch $S/avisos.vistos
for i in $(seq 1 115); do
 A=$(git ls-remote origin 'refs/heads/aviso/parado-*' 2>/dev/null | while read -r c r; do grep -q "$c" $S/avisos.vistos && continue; echo "$c" >> $S/avisos.vistos; f=$S/ult.${r##*parado-}; [ -n "$(find $f -mmin -20 2>/dev/null)" ] && continue; touch $f; git fetch -q origin "$r" && echo "session_${r##*parado-}: $(git log -1 --format='%s (%ct)' $c)"; done)
 [ -n "$A" ] && { echo "CANDADO: $A"; date -u +%s; exit 0; }
 n=$(gh api "$R/actions/runs?per_page=15" -q '[.workflow_runs[]|select((.head_branch|startswith("rev/")) and .status!="completed")]|length' 2>/dev/null)
 if [ "$n" = 0 ]; then v=$((v+1)); elif [ -n "$n" ]; then v=0; fi
 [ $v -ge 15 ] && { echo "CI VACÍO 15 min ($(date -u +%H:%M))"; exit 0; }
 sleep 60
done; echo "sin huecos: rearmar"
