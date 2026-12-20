---
name: cruce
description: Usar al cerrar CADA turno de revisora, A, B o validador para vigilar a la siguiente sesión del anillo con tools/cruce.cjs, o al avisar/corregir una falla de cruce.
---
# Cruce en anillo (dueño 20-12 13:10 MX, permanente; movido de CLAUDE.md)
- Orden: revisora → A → B → validador → revisora (ids en la línea «> Anillo:» de TRASPASO; cada relevo pone su id ahí en el mismo turno).
- Al cerrar CADA turno: `get_session` de la siguiente y
  `node tools/cruce.cjs --yo <rol> --status <session_status> --model <model> --ctx <used_tokens> --upd <updated_at> [--pend 0]`
  (revisa > 10 min sin avance con pendiente, modelo ≠ Opus, ctx ≥ 240k/250k sin relevo, rev/* sin run de CI, archivada sin sucesora).
- Sin salida: nada (FOCO 18 b: solo se manda mensaje cuando hay falla). Con salida: esa línea «CRUCE …» por send_message a la revisora y a
  la afectada en ese turno; la revisora corrige en su siguiente turno; si la falla es de la revisora, el validador la despierta y, si no
  responde en 10 min, avisa al coordinador.
- Despertador (reemplazado por FOCO 18): A, B y validador escriben a la revisora SOLO al terminar un ítem («hecho X rev/<sha> / ctx Nk»),
  al trabarse («PARO <motivo>») o en el relevo («arranque Nk»). Nada de estado por turno, ni acuses de recibo ni «visto».
- Revisora: da trabajo al instante a quien no lo tenga, despierta a quien lleve > 10 min sin actividad, mira `list_events` (kinds
  result, ≤ 10) de A y B cada turno y corrige texto en el chat.
