/**
 * Travas de segurança que não podem regredir sem ninguém perceber.
 *
 *   - Upload: o servidor só guarda o arquivo se o conteúdo for de fato a
 *     imagem que o data URL diz ser. Um HTML ou SVG rotulado de image/png é
 *     recusado.
 *   - IP do cliente: o Express só aceita X-Forwarded-For vindo de proxy da rede
 *     local. Cabeçalho forjado pelo visitante não pode trocar o IP usado no
 *     limite de tentativas de login.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import express from 'express';

import { conteudoConfere, lerDataUrl } from '../src/midia.ts';

const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

test('upload: PNG verdadeiro é aceito', () => {
  const r = lerDataUrl(`data:image/png;base64,${PNG_1PX}`);
  assert.equal(r.erro, '');
  assert.equal(r.extensao, 'png');
});

test('upload: HTML disfarçado de PNG é recusado', () => {
  const html = Buffer.from('<html><script>alert(document.cookie)</script></html>').toString('base64');
  const r = lerDataUrl(`data:image/png;base64,${html}`);
  assert.notEqual(r.erro, '');
});

test('upload: SVG com script rotulado como JPEG é recusado', () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>').toString('base64');
  const r = lerDataUrl(`data:image/jpeg;base64,${svg}`);
  assert.notEqual(r.erro, '');
});

test('upload: SVG declarado como SVG nem chega a ser considerado', () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64');
  const r = lerDataUrl(`data:image/svg+xml;base64,${svg}`);
  assert.notEqual(r.erro, '');
});

test('upload: assinaturas de cada formato aceito', () => {
  assert.ok(conteudoConfere(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), 'jpg'));
  assert.ok(conteudoConfere(Buffer.from('GIF89a\x01\x00', 'latin1'), 'gif'));
  assert.ok(conteudoConfere(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1'), 'webp'));
  assert.ok(conteudoConfere(Buffer.from('\x00\x00\x00\x1cftypavif', 'latin1'), 'avif'));
  // Formato trocado: um JPEG não passa como PNG.
  assert.equal(conteudoConfere(Buffer.from([0xff, 0xd8, 0xff, 0xe0]), 'png'), false);
});

test('trust proxy: X-Forwarded-For forjado pelo visitante não muda o IP', async () => {
  const app = express();
  app.set('trust proxy', 'loopback, linklocal, uniquelocal');
  app.get('/ip', (req, res) => {
    res.send(req.ip);
  });

  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const { port } = server.address() as { port: number };
  try {
    // O nginx acrescenta o IP real (aqui, 203.0.113.9) ao que o visitante mandou.
    const resp = await fetch(`http://127.0.0.1:${port}/ip`, {
      headers: { 'X-Forwarded-For': '1.2.3.4, 203.0.113.9' },
    });
    assert.equal(await resp.text(), '203.0.113.9');
  } finally {
    server.close();
  }
});
