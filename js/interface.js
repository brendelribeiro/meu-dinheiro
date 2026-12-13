// Pequenas ajudas usadas por todas as telas.

class Marcacao {
  constructor(texto) { this.texto = texto; }
  toString() { return this.texto; }
}

/**
 * Monta HTML com segurança: todo valor inserido com ${} é tratado como texto comum,
 * exceto quando ele próprio veio de html`...`. Listas são juntadas; null e false somem.
 */
export function html(partes, ...valores) {
  return new Marcacao(partes.reduce((texto, parte, i) => texto + converter(valores[i - 1]) + parte));
}

function converter(valor) {
  if (valor instanceof Marcacao) return valor.texto;
  if (Array.isArray(valor)) return valor.map(converter).join('');
  if (valor === null || valor === undefined || valor === false) return '';
  return String(valor).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

let relogio;

/** Mostra um aviso rápido no rodapé. "acao" é opcional: { nome, fazer }. */
export function avisar(texto, acao) {
  const caixa = document.getElementById('aviso');
  clearTimeout(relogio);
  caixa.innerHTML = html`<span>${texto}</span>${acao && html`<button type="button">${acao.nome}</button>`}`;
  caixa.classList.add('visivel');
  const esconder = () => {
    caixa.classList.remove('visivel');
    caixa.innerHTML = '';
  };
  caixa.querySelector('button')?.addEventListener('click', () => { esconder(); acao.fazer(); });
  relogio = setTimeout(esconder, acao ? 8000 : 3500);
}
