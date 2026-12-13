// Os potes e as categorias de cada um.
// Para mudar uma categoria, edite a lista. Os lançamentos antigos guardam o nome usado na época.

// "guardar: true" = encher o pote é bom (não é gasto).
// Meu Ouro não aparece ao registrar uma saída: ele recebe depósitos pelas metas.
// Quitar dívidas também não: ele recebe os pagamentos de cada dívida. Só ganha uma fatia se você tem dívidas.
export const POTES = [
  { id: 'ouro',       nome: 'Meu Ouro',   percentual: 10, guardar: true, categorias: [] },
  { id: 'essenciais', nome: 'Essenciais', percentual: 55, categorias: ['Moradia', 'Contas', 'Mercado', 'Transporte', 'Saúde'] },
  { id: 'dividas',    nome: 'Quitar dívidas', percentual: 0, categorias: [] },
  { id: 'liberdade',  nome: 'Liberdade',  percentual: 10, guardar: true, categorias: ['Investimentos', 'Negócio próprio'] },
  { id: 'educacao',   nome: 'Educação',   percentual: 10, categorias: ['Cursos', 'Livros', 'Ferramentas'] },
  { id: 'lazer',      nome: 'Lazer',      percentual: 10, categorias: ['Delivery', 'Restaurantes', 'Passeios', 'Assinaturas', 'Compras'] },
  { id: 'doacoes',    nome: 'Doações',    percentual: 5,  categorias: ['Família', 'Doações', 'Presentes'] },
];

// Ordem dos botões na tela Registrar: do mais usado para o menos usado.
export const POTES_DE_SAIDA = ['essenciais', 'lazer', 'educacao', 'doacoes', 'liberdade'].map(acharPote);

// De onde veio uma entrada. Alimenta renda extra e liberdade financeira.
export const ORIGENS = [
  { id: 'trabalho', nome: 'Trabalho' },
  { id: 'extra',    nome: 'Renda extra' },
  { id: 'passiva',  nome: 'Renda passiva' },
];

export function acharPote(id) {
  return POTES.find((p) => p.id === id);
}

export function acharOrigem(id) {
  return ORIGENS.find((o) => o.id === id);
}
