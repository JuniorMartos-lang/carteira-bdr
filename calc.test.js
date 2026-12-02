// Rodar com: node calc.test.js
const assert = require('assert');
const { posicoes, qtdEm, irDe, realizados, mensal, pregaoDe, tendencia, variacoes, mesesFechados, horarioAuto, resultadoDia, encerramentos, inicioCiclo, ciclosEncerrados, lucroPorAtivo, protegerSenha, confereSenha, gerarCodigo, limpaCodigo, hashSenha, cifrar, decifrar, b64, aleatorio } = require('./calc.js');
const perto = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);

// Dois lotes do mesmo ticker viram uma posição com preço médio (caso SPCX34 + Aporte)
const ops = [
  { data: '2026-08-05', ticker: 'SPCX34', tipo: 'C', qtd: 100, preco: 40 },
  { data: '2026-10-07', ticker: 'SPCX34', tipo: 'C', qtd: 100, preco: 60 },
  { data: '2026-08-06', ticker: 'DISB34', tipo: 'C', qtd: 250, preco: 35.076 },
  { data: '2026-10-06', ticker: 'DISB34', tipo: 'V', qtd: 250, preco: 34.412 },
];
const [spcx, disb] = posicoes(ops, { SPCX34: 55 });
perto(spcx.pm, 50);
perto(spcx.lucro, 200 * 55 - 10000);
perto(spcx.pct, 0.1);
assert.ok(disb.encerrado);
perto(disb.lucro, -166); // igual à aba Ativos Encerrados
perto(disb.pct, -166 / 8769);

// Tipo do ativo (ação/fundo) vem dos lançamentos
const [f] = posicoes([{ data: '2026-01-01', ticker: 'FUNDO X', tipo: 'C', qtd: 1, preco: 100, classe: 'F' },
  { data: '2026-01-02', ticker: 'FUNDO X', tipo: 'C', qtd: 1, preco: 100 }], {});
assert.strictEqual(f.classe, 'F');

// Venda parcial mantém o preço médio
const [p] = posicoes([
  { data: '2026-01-01', ticker: 'X', tipo: 'C', qtd: 10, preco: 10 },
  { data: '2026-01-02', ticker: 'X', tipo: 'C', qtd: 10, preco: 20 },
  { data: '2026-01-03', ticker: 'X', tipo: 'V', qtd: 5, preco: 30 },
], { X: 15 });
perto(p.pm, 15);
perto(p.realizado, 75);
assert.strictEqual(qtdEm(ops, 'DISB34', '2026-09-01'), 250);

// Encerrado: totais de compra e venda, data de encerramento e IR (15% só sobre lucro de BDR; fundo = retido na fonte)
perto(disb.custoVendido, 8769); perto(disb.vendido, 8603); assert.strictEqual(disb.qtdVendida, 250);
assert.strictEqual(disb.inicio, '2026-08-06'); assert.strictEqual(disb.fim, '2026-10-06');
perto(irDe(disb), 0); // prejuízo não paga
perto(irDe({ classe: 'A', lucro: 1000 }), 150);
assert.strictEqual(irDe({ classe: 'F', lucro: 1000 }), null);

// Lucro realizado por venda (inclusive venda parcial): DISB34 vendido com prejuízo de 166 sobre custo de 8769
const rz = realizados(ops);
assert.strictEqual(rz.length, 1); assert.strictEqual(rz[0].data, '2026-10-06'); perto(rz[0].realizado, -166); perto(rz[0].custo, 8769);
const rzp = realizados([{ data: '2026-01-01', ticker: 'X', tipo: 'C', qtd: 10, preco: 10 }, { data: '2026-01-05', ticker: 'X', tipo: 'V', qtd: 4, preco: 15 }]);
perto(rzp[0].realizado, 20); perto(rzp[0].custo, 40);

// Lucro mensal = diferença do lucro acumulado entre fins de mês
const m = mensal([
  { data: '2026-08-10', v: { A: [1050, 1000] } },
  { data: '2026-08-31', v: { A: [1100, 1000] } },
  { data: '2026-09-30', v: { A: [1080, 1000] } },
]);
perto(m[0].linhas.A.lucro, 100);
perto(m[1].linhas.A.lucro, -20);
perto(m[1].pct, -0.02);

// Ativo vendido no meio do mês continua contando naquele mês (caso DISB34)
const m2 = mensal([
  { data: '2026-09-30', v: { A: [1000, 1000], B: [1100, 1000] } },
  { data: '2026-10-06', v: { A: [950, 1000], B: [1100, 1000] } },
  { data: '2026-10-19', v: { B: [1200, 1000] } },
]);
perto(m2[1].linhas.A.lucro, -50);
perto(m2[1].linhas.B.lucro, 100);
perto(m2[1].linhas.A.inv, 1000);

// Venda parcial no Mensal: 10 a R$ 10; vende 4 a R$ 15 no mês seguinte com o preço parado em 15.
// O lucro realizado (20) continua contando: o mês da venda dá 0, não -20.
const opsP = [{ data: '2026-08-01', ticker: 'X', tipo: 'C', qtd: 10, preco: 10 }, { data: '2026-09-10', ticker: 'X', tipo: 'V', qtd: 4, preco: 15 }];
const hp = [{ data: '2026-08-31', v: { X: [150, 100] } }, { data: '2026-09-30', v: { X: [90, 60] } }];
perto(mensal(hp, opsP)[1].linhas.X.lucro, 0);
perto(mensal(hp)[1].linhas.X.lucro, -20); // sem as operações, o comportamento antigo

// Data do pregão a partir do horário do brapi
assert.strictEqual(pregaoDe('2026-10-21T04:37:21.000Z'), '2026-10-20'); // qua 01h37 → fechamento de ter
assert.strictEqual(pregaoDe('2026-10-21T15:00:00.000Z'), '2026-10-21'); // qua 12h, pregão aberto
assert.strictEqual(pregaoDe('2026-10-20T21:00:00.000Z'), '2026-10-20'); // ter 18h, após o fechamento
assert.strictEqual(pregaoDe('2026-10-19T04:00:00.000Z'), '2026-10-16'); // seg 01h → sexta
assert.strictEqual(pregaoDe('2026-10-17T15:00:00.000Z'), '2026-10-16'); // sábado → sexta

// Cores do % diário (regra da planilha)
assert.deepStrictEqual(tendencia([0.01, 0.03, 0.02, 0.05, 0.04, -0.01, null, 0.02]),
  ['desce', 'sobe', 'desce', 'rec', 'desce', 'neg', '', 'desce']);
assert.deepStrictEqual(tendencia([0.05, 0.05]), ['sobe', 'rec']); // recorde repetido: verde só na última vez
assert.deepStrictEqual(tendencia([null, null]), ['', '']);

// Dash.: semana = sobre o fechamento da sexta anterior; mês = sobre o último fechamento do mês anterior
const cd = (dia, close) => ({ date: Date.UTC(+dia.slice(0, 4), +dia.slice(5, 7) - 1, +dia.slice(8), 3) / 1000, close }); // meia-noite em Brasília
const hv = [cd('2026-08-31', 80), cd('2026-09-29', 90), cd('2026-09-30', 100), cd('2026-10-01', 105), cd('2026-10-23', 110), cd('2026-10-26', 115)];
// meses fechados: o 1º mês do histórico não tem base, e o mês corrente ainda não fechou
const unix = d => Date.parse(d + 'T15:00Z') / 1000;
const mf = mesesFechados([['2026-08-20', 100], ['2026-08-31', 110], ['2026-09-30', 121], ['2026-10-30', 108.9], ['2026-11-03', 200]]
  .map(([d, close]) => ({ date: unix(d), close })), '2026-11-04');
assert.deepStrictEqual(Object.keys(mf), ['2026-09', '2026-10']);
perto(mf['2026-09'], 0.1); perto(mf['2026-10'], -0.1);
let vv = variacoes(121, hv, '2026-10-28'); // quarta
perto(vv.semana, 121 / 110 - 1); perto(vv.mes, 121 / 100 - 1);
vv = variacoes(121, hv, '2026-10-25'); // domingo: semana de 19 a 23/10 → base = último fechamento antes de 19/10 (01/10)
perto(vv.mes, 0.21); perto(vv.semana, 121 / 105 - 1);
perto(vv.mesAnt, 100 / 80 - 1); // setembro inteiro: 30/09 sobre 31/08
vv = variacoes(121, hv, '2026-10-26'); // segunda: semana anterior (19 a 23/10) = 23/10 sobre o último antes de 19/10 (01/10)
perto(vv.semana, 110 / 105 - 1); perto(vv.mes, 0.21);
perto(variacoes(121, hv, '2026-10-27').semana, 121 / 110 - 1); // terça: já é a semana corrente
assert.deepStrictEqual(variacoes(10, [], '2026-10-28'), { semana: null, mes: null, mesAnt: null });

// Atualização automática: dias úteis, 10h00–17h30 de Brasília (UTC-3)
{ // lucro por ativo: soma as posições encerradas no período, do maior para o menor
  const c = [{ ticker: 'A', fim: '2026-08-10', lucro: 100 }, { ticker: 'A', fim: '2026-09-05', lucro: 50 }, { ticker: 'A', fim: '2026-09-20', lucro: -20 },
    { ticker: 'B', fim: '2026-09-01', lucro: 200 }, { ticker: 'C', fim: '2026-10-01', lucro: -5 }];
  assert.deepStrictEqual(lucroPorAtivo(c), [{ ticker: 'B', lucro: 200 }, { ticker: 'A', lucro: 130 }, { ticker: 'C', lucro: -5 }]);
  assert.deepStrictEqual(lucroPorAtivo(c, '2026-08', '2026-08'), [{ ticker: 'A', lucro: 100 }]);
  assert.deepStrictEqual(lucroPorAtivo(c, '2026-09', '2026-10').map(x => x.lucro), [200, 30, -5]);
}
assert.ok(horarioAuto(new Date('2026-10-26T13:00:00Z')));   // seg 10h00
assert.ok(horarioAuto(new Date('2026-10-30T21:00:00Z')));   // sex 18h00
assert.ok(!horarioAuto(new Date('2026-10-26T12:59:00Z')));  // seg 09h59
assert.ok(!horarioAuto(new Date('2026-10-26T21:01:00Z')));  // seg 18h01
assert.ok(!horarioAuto(new Date('2026-10-31T15:00:00Z')));  // sábado 12h
assert.ok(!horarioAuto(new Date('2026-11-01T15:00:00Z')));  // domingo 12h

// Resultado do dia: A segue em carteira (sobe 10); B comprado hoje (lucro 5 desde a compra);
// D recomprado hoje — o registro anterior guardava o resultado da venda antiga (zerado), que não pode servir de base;
// C vendido ontem (só no registro anterior) não entra
const rd = resultadoDia({ A: [110, 100], B: [105, 100], D: [52, 50] },
  { A: [100, 100], C: [500, 400], D: [8603, 8769] }, t => t !== 'D');
perto(rd.r, 10 + 5 + 2); perto(rd.base, 100 + 100 + 50); perto(rd.p, 17 / 250);
perto(resultadoDia({ A: [230, 200] }, { A: [100, 100] }, () => true).r, 30); // comprou mais 100 hoje: lucro 30 − 0
perto(resultadoDia({ A: [230, 200] }, { A: [100, 100] }, () => true).base, 200); // valor de ontem + 100 novos
assert.strictEqual(resultadoDia({}, { A: [1, 1] }, () => true), null);

// Encerramentos: DISB34 zerado em 06/10 e recomprado depois continua listado (06/10); X zerado duas vezes → só a última,
// com o preço médio das duas vendas do dia; Y com venda parcial (não zerou) fica de fora
const enc = encerramentos([...ops, { data: '2026-10-27', ticker: 'DISB34', tipo: 'C', qtd: 10, preco: 39 },
  { data: '2026-01-01', ticker: 'X', tipo: 'C', qtd: 10, preco: 5 }, { data: '2026-02-01', ticker: 'X', tipo: 'V', qtd: 10, preco: 6 },
  { data: '2026-03-01', ticker: 'X', tipo: 'C', qtd: 10, preco: 7 }, { data: '2026-04-01', ticker: 'X', tipo: 'V', qtd: 4, preco: 8 },
  { data: '2026-04-01', ticker: 'X', tipo: 'V', qtd: 6, preco: 10 },
  { data: '2026-01-01', ticker: 'Y', tipo: 'C', qtd: 10, preco: 5 }, { data: '2026-02-01', ticker: 'Y', tipo: 'V', qtd: 4, preco: 6 }]);
assert.deepStrictEqual(enc.map(e => [e.ticker, e.data]), [['X', '2026-04-01'], ['DISB34', '2026-10-06']]);
perto(enc[0].preco, (4 * 8 + 6 * 10) / 10); perto(enc[1].preco, 34.412);

// Início da posição aberta: DISB34 zerado em 06/10 e recomprado em 27/10 → 27/10; SPCX34 nunca zerou → 1ª compra;
// encerrado (sem posição aberta) fica de fora
assert.deepStrictEqual(inicioCiclo([...ops, { data: '2026-10-27', ticker: 'DISB34', tipo: 'C', qtd: 10, preco: 39 }]),
  { SPCX34: '2026-08-05', DISB34: '2026-10-27' });
assert.deepStrictEqual(inicioCiclo(ops), { SPCX34: '2026-08-05' });

// Resultados por posição encerrada: SPCX34 vendido todo e recomprado → a posição antiga aparece (com o lucro dela) e a
// nova, aberta, não; DISB34 encerrado aparece igual a posicoes()
const opsCiclo = [...ops, { data: '2026-10-26', ticker: 'SPCX34', tipo: 'V', qtd: 200, preco: 60 },
  { data: '2026-10-28', ticker: 'SPCX34', tipo: 'C', qtd: 50, preco: 51 }];
const cic = ciclosEncerrados(opsCiclo);
assert.deepStrictEqual(cic.map(p => [p.ticker, p.inicio, p.fim]), [['DISB34', '2026-08-06', '2026-10-06'], ['SPCX34', '2026-08-05', '2026-10-26']]);
perto(cic[1].lucro, 200 * 60 - 10000); perto(cic[1].custoVendido, 10000); assert.ok(cic[1].encerrado);
perto(cic[0].lucro, disb.lucro);
assert.strictEqual(posicoes(opsCiclo, {}).find(p => p.ticker === 'SPCX34').qtd, 50); // carteira: só a posição nova

// Senha: confere a certa, recusa a errada; código de recuperação no formato XXXX-XXXX-XXXX
(async () => {
  const g = await protegerSenha('minha senha');
  assert.ok(await confereSenha('minha senha', g));
  assert.ok(!await confereSenha('minha senhA', g));
  assert.ok(!await confereSenha('x', null));
  assert.notStrictEqual((await protegerSenha('minha senha')).hash, g.hash); // sal diferente a cada vez
  const c = gerarCodigo();
  assert.match(c, /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.strictEqual(limpaCodigo(' 7k3p 9qxm-2b4t '), '7K3P9QXM2B4T');
  // Backup cifrado: abre com a chave da mesma senha e sal; com senha errada dá erro; texto grande e com acentos volta igual
  const sal = b64(aleatorio(16)), chave = await hashSenha('senha forte 123', sal);
  const texto = JSON.stringify({ ops: Array.from({ length: 3000 }, (_, i) => ({ id: i, ticker: 'AÇÃO34' })) });
  const cif = await cifrar(texto, chave);
  assert.ok(!cif.dados.includes('AÇÃO34'));
  assert.strictEqual(await decifrar(cif, await hashSenha('senha forte 123', sal)), texto);
  await assert.rejects(decifrar(cif, await hashSenha('senha errada', sal)));
  // Sincronização: a chave sai da senha e do sal do arquivo, então é igual em dois aparelhos; outra senha não abre
  const k = require('./calc.js');
  const salS = k.novoSal(), chA = await k.chaveSync('senha-do-app-1', salS), chB = await k.chaveSync('senha-do-app-1', salS);
  assert.strictEqual(chA, chB);
  const dadosS = { ops: [{ id: 1, data: '2026-10-01', ticker: 'AAPL34', tipo: 'C', qtd: 1, preco: 10 }], google: { cliente: 'x-1.apps.googleusercontent.com', ultimoAutoEm: '2026-11-07T10:00:00.000Z' } };
  const arqS = JSON.parse(JSON.stringify(await k.cifrarComChave(dadosS, chA, salS)));
  assert.strictEqual(arqS.carteiraBdrProtegido, 1); assert.strictEqual(arqS.iteracoes, 600000); assert.strictEqual(arqS.sal, salS);
  assert.deepStrictEqual(await k.decifrarComChave(arqS, chB), dadosS);
  await assert.rejects(k.decifrarComChave(arqS, await k.chaveSync('outra-senha-1', salS)));
  // o Restaurar comum abre o arquivo de dados com a senha: hashSenha com as iterações do arquivo dá a mesma chave
  assert.deepStrictEqual(JSON.parse(await k.decifrar(arqS, await k.hashSenha('senha-do-app-1', arqS.sal, arqS.iteracoes))), dadosS);
  // ida e volta do backup com os dados do Google: continua válido e igual
  assert.ok(k.backupValido(dadosS)); assert.deepStrictEqual(JSON.parse(JSON.stringify(dadosS)), dadosS);
  assert.ok(k.backupValido({ ops: [] })); // backup antigo, sem google
  assert.ok(!k.backupValido({ ...dadosS, google: { cliente: 'nao-e-id' } }));
  assert.ok(!k.backupValido({ ...dadosS, google: { ultimoAutoEm: 'ontem' } }));
  assert.ok(!k.backupValido({ ops: [{ data: '2026-10-01', ticker: 'X', tipo: 'Z', qtd: 1, preco: 1 }] }));
  assert.ok(k.ehClienteGoogle('729588885596-bdhr47c2p7lbat77mtr5htsgnb787sbd.apps.googleusercontent.com'));
  // mesma informação em outra ordem: mesmo texto e mesma assinatura
  assert.strictEqual(k.canonico({ b: 1, a: { d: 2, c: [3, { f: 1, e: 2 }] } }), k.canonico({ a: { c: [3, { e: 2, f: 1 }], d: 2 }, b: 1 }));
  assert.strictEqual(k.assinatura(k.canonico({ x: 1, y: 2 })), k.assinatura(k.canonico({ y: 2, x: 1 })));
  assert.notStrictEqual(k.assinatura('{"x":1}'), k.assinatura('{"x":2}'));
  // backup de conflito comparado com os dados atuais
  const atual = { ops: [{ id: 1, v: 1 }, { id: 2 }], historico: [{ data: '2026-11-01', v: 5 }], dash: [{ ticker: 'A', preco: 9 }] };
  assert.deepStrictEqual(k.compararDados({ ops: [{ id: 1, v: 1 }], dash: [{ ticker: 'A', preco: 1 }] }, atual), { faltam: 0, diferentes: 0 }, 'sem nada a mais (cotação não conta)');
  assert.deepStrictEqual(k.compararDados({ ops: [{ id: 1, v: 9 }, { id: 3 }], movs: [{ id: 7 }], historico: [{ data: '2026-11-01', v: 6 }], dash: [{ ticker: 'A', off: true }, { ticker: 'B' }] }, atual), { faltam: 3, diferentes: 3 });
  // IA C/V: alvo em R$, ranking e leitura da resposta
  const ab = k.alvoBdr(18.4, 152.55, 236.67);
  assert.ok(Math.abs(ab.alvo - 28.546) < 0.01 && Math.abs(ab.abaixo - 0.3554) < 0.001);
  assert.strictEqual(k.alvoBdr(18.4, null, 236), null);
  assert.ok(k.alvoBdr(10, 100, 90).abaixo < 0, 'acima do alvo = negativo');
  const ls = [{ t: 'A', abaixo: 0.3 }, { t: 'B', abaixo: null }, { t: 'C', abaixo: -0.05 }, { t: 'D', abaixo: 0.1 }];
  assert.deepStrictEqual(k.rankIA(ls, true).map(l => l.t), ['C', 'D', 'A', 'B']);
  assert.deepStrictEqual(k.rankIA(ls, false).map(l => l.t), ['A', 'D', 'C', 'B']);
  assert.deepStrictEqual(k.jsonDaIA('```json\n{"X":{"a":1}}\n```'), { X: { a: 1 } });
  assert.strictEqual(k.jsonDaIA('sem json'), null);
  assert.strictEqual(k.dataUS('Nov 30, 2026'), '2026-11-30'); assert.strictEqual(k.dataUS('Sept 5, 2026'), '2026-09-05');
  assert.strictEqual(k.dataUS('01/12/2026'), '2026-12-01'); assert.strictEqual(k.dataUS('ontem'), ''); assert.strictEqual(k.dataUS(null), '');
  assert.ok(k.mesmaEmpresa('Space Exploration Technologies Corp.', 'Space Exploration Technologies'));
  assert.ok(!k.mesmaEmpresa('Space Exploration Technologies Corp.', 'Virgin Galactic Holdings, Inc.'));
  assert.ok(k.mesmaEmpresa('The Coca-Cola Company', 'Coca-Cola Co') && k.mesmaEmpresa('NVIDIA Corp', 'NVIDIA Corporation') && k.mesmaEmpresa('', 'X'));
  assert.ok(k.ehBdr('NVDC34') && k.ehBdr('M1TA34') && !k.ehBdr('IVVB11') && !k.ehBdr('PETR4'));
  console.log('ok');
})();
