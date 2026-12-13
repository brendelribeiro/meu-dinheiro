// Instalação e uso sem internet.
let convite; // o navegador avisa quando o app pode ser instalado

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  convite = e;
});

export const podeInstalar = () => Boolean(convite);
export const rodandoInstalado = () => matchMedia('(display-mode: standalone)').matches;

export async function instalar() {
  await convite?.prompt();
  convite = undefined; // cada convite só vale uma vez
}

/** Guarda o app no aparelho para abrir sem internet e pede ao navegador para não apagar os dados. */
export async function prepararOffline() {
  try {
    await navigator.serviceWorker?.register('sw.js');
    await navigator.storage?.persist?.();
  } catch (erro) {
    console.warn('O app funciona, mas não ficou guardado para uso sem internet.', erro);
  }
}
