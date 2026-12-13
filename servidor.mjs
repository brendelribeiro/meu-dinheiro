// Servidor local mínimo, só para abrir o app durante o desenvolvimento.
// Não guarda nada: os dados ficam no navegador.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

const PASTA = import.meta.dirname;
const PORTA = Number(process.env.PORTA) || 5180;
const TIPOS = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

createServer(async (pedido, resposta) => {
  try {
    const caminho = decodeURIComponent(new URL(pedido.url, 'http://local').pathname);
    const arquivo = normalize(join(PASTA, caminho === '/' ? 'index.html' : caminho));
    if (!arquivo.startsWith(PASTA + sep)) throw new Error('fora da pasta');
    const conteudo = await readFile(arquivo);
    const tipo = TIPOS[extname(arquivo)] ?? 'application/octet-stream';
    resposta.writeHead(200, { 'Content-Type': `${tipo}; charset=utf-8`, 'Cache-Control': 'no-store' });
    resposta.end(conteudo);
  } catch {
    resposta.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    resposta.end('Não encontrado');
  }
}).listen(PORTA, '127.0.0.1', () => console.log(`App em http://localhost:${PORTA}`));
