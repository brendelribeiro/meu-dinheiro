// Conversão entre o que você digita, o que o app guarda e o que aparece na tela.
// Dinheiro é guardado em CENTAVOS inteiros; datas, como texto "aaaa-mm-dd".

const formatoReal = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const formatoNumero = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 });
const formatoMes = new Intl.DateTimeFormat('pt-BR', { month: 'long' });
const formatoSemana = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });

const VALOR_MAXIMO = 99_999_999_999; // R$ 999.999.999,99

/** 123456 → "R$ 1.234,56" */
export function dinheiro(centavos) {
  return formatoReal.format(centavos / 100);
}

/** 123456 → "1.234,56" */
export function numero(centavos) {
  return formatoNumero.format(centavos / 100);
}

/**
 * Lê o valor digitado e devolve centavos, ou null se não der para entender.
 * Aceita "80", "80,5", "1.234,56", "R$ 80,00" e também "80.50".
 */
export function lerValor(texto) {
  const limpo = texto.replace(/R\$|\s/g, '');
  const partes =
    limpo.match(/^(\d*|\d{1,3}(?:\.\d{3})+)(?:,(\d{0,2}))?$/) ?? // formato brasileiro
    limpo.match(/^(\d+)\.(\d{1,2})$/);                           // ponto como decimal
  if (!partes) return null;
  const reais = Number(partes[1].replaceAll('.', '') || 0);
  const centavos = Number((partes[2] ?? '').padEnd(2, '0'));
  const total = reais * 100 + centavos;
  return total > 0 && total <= VALOR_MAXIMO ? total : null;
}

/** Data local de hoje em "aaaa-mm-dd" (toISOString usaria o horário de Londres). */
export function hoje(agora = new Date()) {
  return montarData(agora.getFullYear(), agora.getMonth() + 1, agora.getDate());
}

/** "2026-12-13" → "13/12/2026" */
export function dataBR(iso) {
  return iso.split('-').reverse().join('/');
}

/** Lê "13/12/2026", "13/12/26", "13/12" ou "13122026". Devolve "aaaa-mm-dd" ou null. */
export function lerData(texto, referencia = hoje()) {
  const limpo = texto.trim();
  const partes =
    limpo.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/) ??
    limpo.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (!partes) return null;
  const dia = Number(partes[1]);
  const mes = Number(partes[2]);
  let ano = Number(partes[3] ?? referencia.slice(0, 4));
  if (ano < 100) ano += 2000;
  // O Date "corrige" 31/02 para março; se mudou, a data não existe.
  const data = new Date(ano, mes - 1, dia);
  const existe = data.getMonth() === mes - 1 && data.getDate() === dia;
  return existe && ano >= 2000 && ano < 2100 ? montarData(ano, mes, dia) : null;
}

/** "2026-12" → "Dezembro 2026" */
export function nomeMes(mes) {
  const [ano, m] = mes.split('-').map(Number);
  return `${maiuscula(formatoMes.format(new Date(ano, m - 1, 1)))} ${ano}`;
}

/** "2026-12-13" → "Domingo, 13/12/2026" */
export function nomeDia(iso) {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return `${maiuscula(formatoSemana.format(new Date(ano, mes - 1, dia)))}, ${dataBR(iso)}`;
}

/** Um dia dentro de um mês. O dia 31 vira 30, 29 ou 28 nos meses mais curtos. */
export function diaNoMes(mes, dia) {
  const [ano, m] = mes.split('-').map(Number);
  return `${mes}-${String(Math.min(dia, new Date(ano, m, 0).getDate())).padStart(2, '0')}`;
}

/** somarMeses("2026-12", 1) → "2027-01" */
export function somarMeses(mes, quantos) {
  const [ano, m] = mes.split('-').map(Number);
  const data = new Date(ano, m - 1 + quantos, 1);
  return montarData(data.getFullYear(), data.getMonth() + 1, 1).slice(0, 7);
}

/** somarDias("2026-12-31", 1) → "2027-01-01" */
export function somarDias(iso, quantos) {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return hoje(new Date(ano, mes - 1, dia + quantos));
}

/** Dias de uma data até outra (negativo se a segunda já passou). */
export function diasEntre(de, ate) {
  return Math.round((Date.parse(ate) - Date.parse(de)) / 86_400_000);
}

/** "2027-12-31" → "dezembro de 2027" */
export function mesPorExtenso(iso) {
  const [ano, mes] = iso.split('-').map(Number);
  return `${formatoMes.format(new Date(ano, mes - 1, 1))} de ${ano}`;
}

/** A segunda-feira da semana de uma data. */
export function inicioDaSemana(iso) {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const diasDesdeSegunda = (new Date(ano, mes - 1, dia).getDay() + 6) % 7;
  return somarDias(iso, -diasDesdeSegunda);
}

/** 2.57 horas → "2h34"; 0.4 → "24 min" */
export function tempoDeTrabalho(horas) {
  const minutos = Math.round(horas * 60);
  if (minutos < 60) return `${Math.max(1, minutos)} min`;
  return `${Math.floor(minutos / 60)}h${String(minutos % 60).padStart(2, '0')}`;
}

/** Tira acentos, maiúsculas e espaços extras, para comparar descrições parecidas. */
export function simplificar(texto) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
}

function montarData(ano, mes, dia) {
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function maiuscula(texto) {
  return texto[0].toUpperCase() + texto.slice(1);
}
