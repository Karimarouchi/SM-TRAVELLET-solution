// Rafraîchissement périodique qui tient compte de l'onglet :
// - onglet visible : toutes les `visibleMs` ;
// - onglet caché : toutes les `hiddenMs`, ou en pause si `hiddenMs` est null ;
// - retour sur l'onglet : une actualisation immédiate, puis le rythme normal.
// Remplace window.setInterval ; le premier appel reste à la charge de l'appelant.
export function startPolling(run: () => void, visibleMs: number, hiddenMs: number | null = null): () => void {
  let timer: number | undefined;

  const schedule = () => {
    window.clearInterval(timer);
    const ms = document.hidden ? hiddenMs : visibleMs;
    timer = ms ? window.setInterval(run, ms) : undefined;
  };

  const onVisibility = () => {
    if (!document.hidden) run();
    schedule();
  };

  schedule();
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
