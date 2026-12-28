// Rodar com: node calc.test.js
const assert = require('assert');
const { posicoes, qtdEm, irDe, realizados, mensal, pregaoDe, tendencia, variacoes, mesesFechados, horarioAuto, resultadoDia, somaDias, encerramentos, inicioCiclo, vendasEntre, vendasPorMes, historicoCerto, lucroPorAtivo, protegerSenha, confereSenha, gerarCodigo, limpaCodigo, hashSenha, cifrar, decifrar, b64, aleatorio } = require('./calc.js');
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
// caso real de 02/12/2026: vendeu NFLX34 e CATP34 e comprou ANTH34 com o dinheiro; a base não conta o dinheiro duas vezes
{
  const at = { NFLX34: [9959.04, 10003.5], CATP34: [8123.31, 9973.86], ANTH34: [18448.08, 18099.69] };
  const an = { NFLX34: [10077.6, 10003.5], CATP34: [8034.78, 9973.86] }, vend = t => t !== 'ANTH34' ? at[t][0] : 0;
  const tot = resultadoDia(at, an, t => t in an, vend);
  perto(tot.r, -118.56 + 88.53 + 348.39); perto(tot.base, 10077.6 + 8034.78 + (18099.69 - 9959.04 - 8123.31)); perto(tot.p, 318.36 / 18129.72);
  // linha a linha (Resumo) e somadas com somaDias: o mesmo total
  const linhas = Object.keys(at).map(t => resultadoDia({ [t]: at[t] }, an[t] ? { [t]: an[t] } : {}, () => true, vend));
  perto(linhas[0].p, -118.56 / 10077.6); perto(linhas[2].p, 348.39 / 18099.69);
  const s = somaDias(linhas); perto(s.r, tot.r); perto(s.base, tot.base);
  // vendeu mais do que comprou: o que sobra vai para o caixa, a base fica nos valores de ontem
  perto(resultadoDia({ A: [100, 90], B: [50, 50] }, { A: [95, 90] }, t => t === 'A', t => t === 'A' ? 100 : 0).base, 95);
}

// Encerramentos: DISB34 zerado em 06/10 e recomprado depois continua listado (06/10); X zerado duas vezes → só a última,
// com o preço médio das duas vendas do dia; Y com venda parcial (não zerou) entra marcado
const enc = encerramentos([...ops, { data: '2026-10-27', ticker: 'DISB34', tipo: 'C', qtd: 10, preco: 39 },
  { data: '2026-01-01', ticker: 'X', tipo: 'C', qtd: 10, preco: 5 }, { data: '2026-02-01', ticker: 'X', tipo: 'V', qtd: 10, preco: 6 },
  { data: '2026-03-01', ticker: 'X', tipo: 'C', qtd: 10, preco: 7 }, { data: '2026-04-01', ticker: 'X', tipo: 'V', qtd: 4, preco: 8 },
  { data: '2026-04-01', ticker: 'X', tipo: 'V', qtd: 6, preco: 10 },
  { data: '2026-01-01', ticker: 'Y', tipo: 'C', qtd: 10, preco: 5 }, { data: '2026-02-01', ticker: 'Y', tipo: 'V', qtd: 4, preco: 6 }]);
assert.deepStrictEqual(enc.map(e => [e.ticker, e.data, e.parcial]), [['Y', '2026-02-01', true], ['X', '2026-04-01', false], ['DISB34', '2026-10-06', false]]);
perto(enc[1].preco, (4 * 8 + 6 * 10) / 10); perto(enc[2].preco, 34.412);

// Início da posição aberta: DISB34 zerado em 06/10 e recomprado em 27/10 → 27/10; SPCX34 nunca zerou → 1ª compra;
// encerrado (sem posição aberta) fica de fora
assert.deepStrictEqual(inicioCiclo([...ops, { data: '2026-10-27', ticker: 'DISB34', tipo: 'C', qtd: 10, preco: 39 }]),
  { SPCX34: '2026-08-05', DISB34: '2026-10-27' });
assert.deepStrictEqual(inicioCiclo(ops), { SPCX34: '2026-08-05' });

// Resultados por posição encerrada: SPCX34 vendido todo e recomprado → a posição antiga aparece (com o lucro dela) e a
// nova, aberta, não; DISB34 encerrado aparece igual a posicoes()
const opsCiclo = [...ops, { data: '2026-10-26', ticker: 'SPCX34', tipo: 'V', qtd: 200, preco: 60 },
  { data: '2026-10-28', ticker: 'SPCX34', tipo: 'C', qtd: 50, preco: 51 }];
const cic = vendasPorMes(opsCiclo);
assert.deepStrictEqual(cic.map(p => [p.ticker, p.inicio, p.fim]), [['DISB34', '2026-08-06', '2026-10-06'], ['SPCX34', '2026-08-05', '2026-10-26']]);
perto(cic[1].lucro, 200 * 60 - 10000); perto(cic[1].custoVendido, 10000); assert.ok(!cic[1].parcial);
// venda parcial (caso real de 28/12/2026: vendeu 632 de 846 NVDC34, com prejuízo)
{
  const c = (data, tipo, qtd, preco) => ({ data, ticker: 'NVDC34', tipo, qtd, preco });
  const ops = [c('2026-10-27', 'C', 412, 24.27), c('2026-10-30', 'C', 434, 23.05), c('2026-12-28', 'V', 632, 16.51)];
  const pm = 20002.94 / 846, prej = 632 * (16.51 - pm), [l, outra] = vendasPorMes(ops);
  assert.ok(l.parcial && !outra); assert.strictEqual(l.qtdVendida, 632); perto(l.lucro, prej);
  // vender o resto em janeiro cria outra linha; dezembro não muda
  const jan = vendasPorMes([...ops, c('2027-01-05', 'V', 214, 20)]);
  assert.deepStrictEqual(jan.map(x => [x.fim, x.parcial]), [['2026-12-28', true], ['2027-01-05', false]]); perto(jan[0].lucro, prej);
  perto(vendasEntre(realizados(ops), '2026-12-23').NVDC34.vendido, 632 * 16.51);
  assert.deepStrictEqual(vendasEntre(realizados(ops), '2026-12-28'), {});
  // registro do dia gravado antes da venda (846 ações): refeito para 214, sem mexer no original; o já certo não muda
  const nov = { data: '2026-11-30', v: { NVDC34: [846 * 17.61, 20002.94] } }, dez = { data: '2026-12-28', v: { NVDC34: [846 * 16.42, 20002.94] } };
  const h = historicoCerto([nov, dez], ops);
  perto(h[1].v.NVDC34[0], 214 * 16.42); perto(h[1].v.NVDC34[1], 214 * pm); perto(dez.v.NVDC34[1], 20002.94);
  assert.deepStrictEqual(historicoCerto(h, ops), h);
  // Mensal: prejuízo do mês contado uma vez, sobre tudo o que estava investido
  const m = mensal(h, ops)[1].linhas.NVDC34, certo = prej + 214 * (16.42 - pm) - 846 * (17.61 - pm);
  perto(m.lucro, certo); perto(m.pct, certo / 20002.94);
}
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
  assert.deepStrictEqual(k.candidatosEua('ANTH34', 'ANTH'), ['ANTH', 'ANT']);
  assert.deepStrictEqual(k.candidatosEua('NVDC34', 'nvda'), ['NVDA', 'NVDC', 'NVD']);
  assert.deepStrictEqual(k.candidatosEua('SPCX34', null), ['SPCX', 'SPC']);
  assert.deepStrictEqual(k.candidatosEua('M1TA34', 'Meta Platforms'), ['MTA']);
  assert.ok(k.ehBdr('NVDC34') && k.ehBdr('M1TA34') && !k.ehBdr('IVVB11') && !k.ehBdr('PETR4'));
  // PDF (Exportar → PDF): tabela estreita em pé, larga deitada; muitas linhas viram várias páginas com rodapé "Página X de Y"
  {
    const est = k.relatorioTabela({ titulo: 'Resumo', cab: ['Ativo', 'Lucro R$'], linhas: [['NVDC34', '-7016,84'], ['Total', '1622,96']], total: true, geradoEm: '2026-12-13' });
    assert.strictEqual(est.length, 1); assert.strictEqual(est[0].tam, k.A4);
    assert.ok(est[0].some(o => o.t === 'txt' && o.s === 'Página 1 de 1') && est[0].some(o => o.s && o.s.includes('gerado em 13/12/2026')));
    const larga = k.relatorioTabela({ titulo: 'Diário', cab: Array.from({ length: 20 }, (_, j) => 'Coluna ' + j), linhas: [Array(20).fill('12345,67')] });
    assert.strictEqual(larga[0].tam, k.A4P, 'tabela larga vai deitada');
    const muitas = k.relatorioTabela({ titulo: 'Lançamentos', cab: ['Data', 'Valor'], linhas: Array.from({ length: 200 }, (_, j) => ['01/12/2026', String(j)]) });
    assert.ok(muitas.length > 1 && muitas.at(-1).some(o => o.s === `Página ${muitas.length} de ${muitas.length}`));
    assert.ok(muitas[1].some(o => o.s === 'Lançamentos (continuação)'), 'cabeçalho repete');
    // número à direita, texto à esquerda
    const tx = est[0].filter(o => o.t === 'txt'), a = tx.find(o => o.s === 'NVDC34'), n = tx.find(o => o.s === '-7016,84');
    assert.ok(a.x < 100 && n.x > 200);
    const g = k.relatorioGrafico({ titulo: 'Preço', tipo: 'linha', rotulos: ['01/12', '02/12', '03/12'], fmtY: v => String(v),
      series: [{ nome: 'NVDC34', cor: '#2a78d6', vals: [15, null, 16] }, { nome: 'SPCX34', cor: '#eb6834', vals: [50, 51, 52] }],
      pontos: [{ i: 2, v: 52, cor: '#15803d' }], tabela: { cab: ['Data', 'NVDC34', 'SPCX34'], linhas: [['01/12', '15', '50']] }, geradoEm: '2026-12-13' });
    assert.strictEqual(g.length, 2); assert.strictEqual(g[0].tam, k.A4P);
    assert.strictEqual(g[0].filter(o => o.t === 'lin' && o.cor === '#2a78d6' && o.esp === 1.5).length, 0, 'sem dado no meio: a linha não liga');
    assert.strictEqual(g[0].filter(o => o.t === 'lin' && o.cor === '#eb6834' && o.esp === 1.5).length, 2);
    assert.ok(g[0].some(o => o.t === 'circ' && o.cor === '#15803d'));
    const b = k.relatorioGrafico({ titulo: 'Lucro', tipo: 'barra', rotulos: ['A', 'B'], fmtY: v => String(v), series: [{ vals: [10, -5] }] });
    assert.strictEqual(b[0].filter(o => o.t === 'ret').length, 2);
    const pdf = Buffer.from(k.pdfDeDesenho(g)).toString('latin1');
    assert.ok(pdf.startsWith('%PDF-1.4') && pdf.includes('/Count 2') && pdf.includes(`/MediaBox [0 0 ${k.A4P[0]} ${k.A4P[1]}]`) && pdf.trim().endsWith('%%EOF'));
  }
  // fechamentos do Dash. acumulados: junta, sobrescreve o mesmo dia, guarda só os últimos dias
  {
    const d = sec => Date.UTC(2026, 10, sec, 18) / 1000; // 18h UTC = 15h de Brasília
    let f = k.juntaFechamentos(null, [{ date: d(3), close: 10 }, { date: d(4), close: 11 }, { date: d(5), close: null }]);
    assert.deepStrictEqual(f, { '2026-11-03': 10, '2026-11-04': 11 });
    f = k.juntaFechamentos(f, [{ date: d(4), close: 12 }, { date: d(6), close: 13 }], 2);
    assert.deepStrictEqual(f, { '2026-11-04': 12, '2026-11-06': 13 });
  }
  // Resultados → tabela de lucro: abertos primeiro, encerrados somados por ativo, cada grupo do maior lucro R$
  {
    const ciclos = [{ ticker: 'A', lucro: 100, custoVendido: 1000 }, { ticker: 'B', lucro: -50, custoVendido: 500 }, { ticker: 'A', lucro: 20, custoVendido: 200 }];
    const abertas = [{ ticker: 'X', lucro: 10, investido: 100 }, { ticker: 'Y', lucro: 30, investido: 300 }, { ticker: 'F', lucro: null, investido: 50 }];
    const t1 = k.tabelaLucro(ciclos, abertas, false);
    assert.deepStrictEqual(t1.linhas.map(l => [l.ticker, l.aberto, l.lucro]), [['Y', true, 30], ['X', true, 10], ['A', false, 120], ['B', false, -50]]);
    assert.ok(Math.abs(t1.linhas[2].pct - 0.1) < 1e-9);
    assert.strictEqual(t1.total.lucro, 110); assert.ok(Math.abs(t1.total.pct - 110 / 2100) < 1e-9);
    const t2 = k.tabelaLucro(ciclos, abertas, true);
    assert.deepStrictEqual(t2.linhas.map(l => l.ticker), ['Y', 'X']); assert.strictEqual(t2.total.lucro, 40);
  }
  // Resultados → Lucro Mensal: pelo mês da venda final, mais recente primeiro; mesmo ativo somado dentro do mês
  {
    const c = (ticker, fim, lucro, custoVendido) => ({ ticker, fim, lucro, custoVendido });
    const m = k.lucroMensal([c('A', '2026-10-05', 100, 1000), c('B', '2026-10-31', -50, 500), c('A', '2026-10-20', 20, 200), c('A', '2027-01-02', 5, 100)]);
    assert.deepStrictEqual(m.map(x => [x.mes, x.total.lucro]), [['2027-01', 5], ['2026-10', 70]]);
    assert.deepStrictEqual(m[1].linhas.map(l => [l.ticker, l.lucro]), [['A', 120], ['B', -50]]);
    perto(m[1].total.pct, 70 / 1700); assert.deepStrictEqual(k.lucroMensal([]), []);
  }
  // Otimizador IR: prejuízo de um mês desconta nos seguintes; fundo não paga aqui; mês corrente sempre aparece
  {
    const v = (data, ticker, realizado) => ({ data, ticker, realizado });
    const m = k.irMensal([v('2026-08-10', 'A', 100), v('2026-08-20', 'B', -300), v('2026-09-01', 'A', 150), v('2026-10-01', 'A', 1050), v('2026-10-02', 'FD', 500)], t => t === 'FD', '2026-11');
    assert.deepStrictEqual(m.map(x => [x.mes, x.lucro, x.prejAnterior, x.base]), [['2026-11', 0, 0, 0], ['2026-10', 1550, 50, 1000], ['2026-09', 150, 200, 0], ['2026-08', -200, 0, 0]]);
    perto(m[1].ir, 150);
    const at = [{ ticker: 'X', qtd: 100, pm: 20, preco: 13 }, { ticker: 'Y', qtd: 10, pm: 50, preco: 25 }, { ticker: 'Z', qtd: 5, pm: 10, preco: 12 }, { ticker: 'S', qtd: 5, pm: 10, preco: null }];
    const o = k.otimizarIR(600, at); // Y (−50%) inteiro = 250; faltam 350 = 50 de X
    assert.deepStrictEqual(o.plano.map(p => [p.ticker, p.qtd, p.prejuizo]), [['Y', 10, 250], ['X', 50, 350]]); assert.strictEqual(o.resta, 0);
    assert.deepStrictEqual(o.opcoes.map(p => [p.ticker, p.qtd, p.resta]), [['Y', 10, 350], ['X', 86, 0]]);
    assert.strictEqual(k.otimizarIR(5000, at).resta, 5000 - 250 - 700); // não há prejuízo suficiente
    assert.deepStrictEqual(k.otimizarIR(0, at), { opcoes: [], plano: [], resta: 0 });
  }
  // Mescla: proporcional ao prejuízo de cada um, chega na meta passando menos de uma ação; sem prejuízo bastante, vende tudo
  {
    const at = [{ ticker: 'X', qtd: 100, pm: 20, preco: 13 }, { ticker: 'Y', qtd: 10, pm: 50, preco: 25 }, { ticker: 'Z', qtd: 5, pm: 10, preco: 12 }];
    const m = k.mesclarIR(475, at); // máximos: Y 250 + X 700 = 950 → metade de cada
    assert.deepStrictEqual(m.plano.map(p => [p.ticker, p.qtd, p.prejuizo]), [['Y', 5, 125], ['X', 50, 350]]); assert.strictEqual(m.resta, 0);
    for (const base of [1, 33.3, 600, 949.99, 950]) {
      const r = k.mesclarIR(base, at), t = r.plano.reduce((s, p) => s + p.prejuizo, 0);
      assert.ok(t >= base - 0.005 && t - base < 25 && r.resta === 0, base + ' ' + t);
      assert.ok(r.plano.every(p => p.qtd <= at.find(a => a.ticker === p.ticker).qtd));
    }
    const f = k.mesclarIR(5000, at); assert.deepStrictEqual(f.plano.map(p => p.qtd), [10, 100]); assert.strictEqual(f.resta, 4050);
    assert.deepStrictEqual(k.mesclarIR(100, [at[0]]).plano.map(p => p.qtd), [15]);
    assert.deepStrictEqual(k.mesclarIR(100, []), { plano: [], resta: 100 });
  }
  console.log('ok');
})();
