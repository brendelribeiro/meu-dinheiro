// Suas configurações. Enquanto você não muda nada, valem os padrões daqui.
import { listar, salvar } from './banco.js';
import { POTES } from './potes.js';

export const PERCENTUAIS_PADRAO = Object.fromEntries(POTES.map((p) => [p.id, p.percentual]));

const PADRAO = {
  id: 'geral',
  horasMes: 160,
  rendaEstimada: 0, // centavos; usada só enquanto não há meses anteriores registrados
  minimo48h: 20000, // centavos; compras acima disso passam pela regra das 48 horas (0 desliga)
  metaPrincipal: 'reserva',
  ouroAplicado: 0, // centavos de Meu Ouro que estão investidos (você informa)
  classes: {},       // gastos recorrentes que você reclassificou: { netflix: 'essencial' }
  aindaUso: {},      // mês em que você respondeu "Ainda uso": { netflix: '2026-12' }
  revisaoVista: '',  // último mês em que a revisão do mês anterior foi vista
  cartao: null,      // { fecha: 25, vence: 5 }
  percentuaisAntes: null, // a divisão de antes das dívidas, para voltar quando quitar tudo
  // Mudanças nos percentuais: [{ desde: "aaaa-mm", percentuais: { ouro: 10, ... } }].
  // Guardar o mês evita que uma mudança de hoje altere os meses passados.
  historicoPotes: [],
};

export async function carregarConfig() {
  const [salva] = await listar('config');
  return { ...PADRAO, ...salva };
}

/** Muda só os campos informados. */
export async function atualizarConfig(campos) {
  return salvar('config', { ...(await carregarConfig()), ...campos });
}

/** Percentuais que valiam em um mês ("aaaa-mm"). */
export function percentuaisDo(config, mes) {
  const achados = config.historicoPotes.filter((h) => h.desde <= mes).at(-1)?.percentuais ?? PERCENTUAIS_PADRAO;
  return { dividas: 0, ...achados }; // divisões salvas antes de existir o pote Quitar dívidas
}

/** Salva as configurações. Percentuais novos valem a partir do mês informado. */
export async function salvarConfig(config, { percentuais, mes, ...campos }) {
  const atuais = percentuaisDo(config, mes);
  const mudou = POTES.some((p) => percentuais[p.id] !== atuais[p.id]);
  const historicoPotes = mudou
    ? [...config.historicoPotes.filter((h) => h.desde < mes), { desde: mes, percentuais }]
    : config.historicoPotes;
  return salvar('config', { ...config, ...campos, historicoPotes });
}
