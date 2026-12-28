// Cálculos da carteira. Usado pelo app (index.html) e pelo teste (calc.test.js).

// ops: [{data:'2026-10-19', ticker, tipo:'C'|'V', qtd, preco}]
// precos: {TICKER: preço atual}
function posicoes(ops, precos) {
  const pos = {};
  [...ops].sort((a, b) => a.data.localeCompare(b.data)).forEach(o => {
    // inicio: data da primeira compra
    const p = pos[o.ticker] ||= { ticker: o.ticker, inicio: o.data, qtd: 0, investido: 0, realizado: 0, custoVendido: 0, vendido: 0, qtdVendida: 0 };
    p.classe = o.classe || p.classe; // 'A' ação / 'F' fundo; vale o último lançamento que informou
    p.fim = o.data; // data da última operação (para encerrados: quando foi encerrado)
    if (o.tipo === 'C') {
      p.qtd += o.qtd;
      p.investido += o.qtd * o.preco;
    } else {
      const pm = p.investido / p.qtd;
      p.realizado += (o.preco - pm) * o.qtd;
      p.custoVendido += pm * o.qtd;
      p.vendido += o.preco * o.qtd;
      p.qtdVendida += o.qtd;
      p.investido -= pm * o.qtd;
      p.qtd -= o.qtd;
      if (p.qtd === 0) p.investido = 0; // evita resíduo de arredondamento
    }
  });
  return Object.values(pos).map(p => {
    const encerrado = p.qtd === 0;
    const preco = precos[p.ticker];
    const pm = encerrado ? null : p.investido / p.qtd;
    const valor = encerrado || preco == null ? null : p.qtd * preco;
    const lucro = encerrado ? p.realizado : valor == null ? null : valor - p.investido;
    const base = encerrado ? p.custoVendido : p.investido;
    return { ...p, encerrado, pm, preco, valor, lucro, pct: lucro == null ? null : lucro / base };
  });
}

// IR sobre o lucro de um ativo encerrado: BDR/ação 15% (BDR não tem a isenção de R$ 20 mil); prejuízo não paga.
// Fundo: null = IR retido na fonte pelo próprio fundo.
// shortcut: não compensa prejuízos de outros meses nem day trade (20%); para isso, apurar por mês num ledger de IR.
const irDe = p => p.classe === 'F' ? null : Math.max(0, p.lucro) * 0.15;

// Vendas com o lucro realizado e o custo das ações vendidas, em ordem de data (Gráficos → "Incluir realizados")
function realizados(ops) {
  const pos = {}, eventos = [];
  [...ops].sort((a, b) => a.data.localeCompare(b.data)).forEach(o => {
    const p = pos[o.ticker] ||= { qtd: 0, inv: 0 };
    if (o.tipo === 'C') { p.qtd += o.qtd; p.inv += o.qtd * o.preco; return; }
    const pm = p.inv / p.qtd;
    eventos.push({ data: o.data, ticker: o.ticker, realizado: (o.preco - pm) * o.qtd, custo: pm * o.qtd, qtd: o.qtd, vendido: o.preco * o.qtd });
    p.inv -= pm * o.qtd; p.qtd -= o.qtd; if (p.qtd === 0) p.inv = 0;
  });
  return eventos;
}

// Vendas (lista de realizados) com data depois de 'de' e até 'ate', somadas por ativo: {TICKER: {qtd, vendido, custo}}
function vendasEntre(vendas, de, ate = '9999') {
  const r = {};
  for (const e of vendas) if (e.data > de && e.data <= ate) {
    const x = r[e.ticker] ||= { qtd: 0, vendido: 0, custo: 0 };
    x.qtd += e.qtd; x.vendido += e.vendido; x.custo += e.custo;
  }
  return r;
}

// Aba Resultados: tudo o que já foi vendido, uma linha por posição e mês da venda, inclusive a venda parcial (parcial: a
// posição continuou aberta depois dela). Vai pelo mês de cada venda: vender o resto depois não muda um mês já fechado.
function vendasPorMes(ops) {
  const ciclo = {}, lotes = [];
  [...ops].sort((a, b) => a.data.localeCompare(b.data)).forEach(o => {
    const c = ciclo[o.ticker] ||= { inicio: o.data, q: 0, inv: 0 };
    c.classe = o.classe || c.classe;
    if (o.tipo === 'C') { c.q += o.qtd; c.inv += o.qtd * o.preco; return; }
    if (c.lote?.fim.slice(0, 7) !== o.data.slice(0, 7))
      lotes.push(c.lote = { ticker: o.ticker, inicio: c.inicio, parcial: true, qtdVendida: 0, vendido: 0, custoVendido: 0 });
    const custo = c.inv / c.q * o.qtd, l = c.lote;
    l.fim = o.data; l.classe = c.classe; l.qtdVendida += o.qtd; l.vendido += o.qtd * o.preco; l.custoVendido += custo;
    c.q -= o.qtd; c.inv -= custo;
    if (c.q === 0) { l.parcial = false; delete ciclo[o.ticker]; }
  });
  return lotes.map(l => { const lucro = l.vendido - l.custoVendido; return { ...l, lucro, pct: lucro / l.custoVendido }; });
}

// Registro do dia gravado antes de uma compra ou venda lançada no mesmo dia: guarda a quantidade antiga (a venda parcial
// contaria duas vezes). Devolve o histórico com esses registros refeitos no preço que eles tinham; não grava nada.
function historicoCerto(historico, ops) {
  return historico.map(s => {
    const doDia = [...new Set(ops.filter(o => o.data === s.data).map(o => o.ticker))].filter(t => s.v[t]);
    if (!doDia.length) return s;
    const v = { ...s.v };
    for (const t of doDia) {
      const ate = ops.filter(o => o.ticker === t && o.data <= s.data).sort((a, b) => a.data.localeCompare(b.data));
      const estado = n => posicoes(ate.slice(0, n), {})[0], fim = estado(ate.length);
      if (fim.qtd === 0) { v[t] = [fim.custoVendido + fim.realizado, fim.custoVendido]; continue; } // como em registrarDia
      if (Math.abs(fim.investido - v[t][1]) < 0.01) continue;
      for (let n = ate.length - 1; n > 0 && ate[n].data === s.data; n--) { // a quantidade que valia quando foi gravado
        const p = estado(n);
        if (p.qtd > 0 && Math.abs(p.investido - v[t][1]) < 0.01) { v[t] = [v[t][0] / p.qtd * fim.qtd, fim.investido]; break; }
      }
    }
    return { ...s, v };
  });
}

// Quantidade em carteira de um ticker numa data (para validar vendas)
function qtdEm(ops, ticker, data) {
  return ops.filter(o => o.ticker === ticker && o.data <= data)
    .reduce((s, o) => s + (o.tipo === 'C' ? o.qtd : -o.qtd), 0);
}

// historico: [{data, v:{TICKER:[valor, investido]}}] -> lucro de cada mês por ticker
// Lucro do mês = lucro acumulado no último registro do ativo no mês - lucro acumulado no fim do mês anterior.
// (por ativo: um ativo vendido no meio do mês some dos registros seguintes)
// ops (opcional): com vendas parciais, o lucro acumulado de um ativo ainda em carteira soma o que já foi realizado
// nessas vendas (o registro do dia só guarda a parte que sobrou); sem isso a venda parcial pareceria prejuízo.
// Ativo zerado não precisa: o registro dele já guarda o resultado total das vendas.
// % do mês: sobre o investido no fim do mês + o custo do que foi vendido no mês (senão a venda parcial aumentaria o %).
function mensal(historico, ops = []) {
  const h = [...historico].sort((a, b) => a.data.localeCompare(b.data));
  const fimDoMes = {}; // mês -> {ticker: [valor, investido, data do registro]}
  h.forEach(s => { const m = fimDoMes[s.data.slice(0, 7)] ||= {}; for (const [t, x] of Object.entries(s.v)) m[t] = [x[0], x[1], s.data]; });
  const vendas = realizados(ops);
  const realizadoAte = (t, d) => qtdEm(ops, t, d) > 0 ? vendas.filter(e => e.ticker === t && e.data <= d).reduce((a, e) => a + e.realizado, 0) : 0;
  const meses = Object.keys(fimDoMes).sort();
  const acum = {}; // último lucro acumulado conhecido por ticker
  return meses.map(m => {
    const linhas = {};
    let lucro = 0, investido = 0;
    Object.entries(fimDoMes[m]).forEach(([t, [valor, inv, d]]) => {
      const l = valor - inv + realizadoAte(t, d);
      const custo = vendas.filter(e => e.ticker === t && e.data <= d && e.data.slice(0, 7) === m).reduce((a, e) => a + e.custo, 0);
      const base = qtdEm(ops, t, d) > 0 ? inv + custo : custo || inv;
      linhas[t] = { lucro: l - (acum[t] || 0), pct: (l - (acum[t] || 0)) / base, inv: base };
      acum[t] = l;
      lucro += linhas[t].lucro;
      investido += base;
    });
    return { mes: m, linhas, lucro, pct: lucro / investido };
  });
}

// Data do pregão (AAAA-MM-DD) de uma cotação. O brapi marca o fechamento com a hora em que
// atualizou os dados (ex.: 01h37 do dia seguinte); antes das 10h de Brasília ainda é o pregão anterior.
// shortcut: pula só fim de semana, não feriados da B3; num feriado o fechamento do dia anterior cai no feriado.
function pregaoDe(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  const d = new Date(Date.UTC(+p.year, p.month - 1, +p.day));
  if (+p.hour < 10) d.setUTCDate(d.getUTCDate() - 1);
  while ([0, 6].includes(d.getUTCDay())) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

// Cor do % de lucro por dia, como a formatação condicional da aba "Agora Investimentos" da planilha.
// vals: % em ordem cronológica (null = sem posição no dia). Devolve, por dia:
// 'neg' negativo · 'rec' recorde (maior % de todos, última vez que ocorreu) ·
// 'sobe' positivo e maior que o dia anterior · 'desce' positivo e menor ou igual · '' zero/vazio
function tendencia(vals) {
  const max = Math.max(...vals.filter(v => v != null)), ultMax = vals.lastIndexOf(max);
  return vals.map((v, i) => v == null || v === 0 ? '' : v < 0 ? 'neg' : i === ultMax ? 'rec'
    : (vals[i - 1] != null && v > vals[i - 1]) || v === max ? 'sobe' : 'desce');
}

// Início da posição aberta de cada ativo: a primeira compra depois da última vez que a quantidade zerou (ou a
// primeira compra, se nunca zerou). Só ativos com posição aberta hoje. Mensal → "Ativos Abertos" ignora o que veio antes.
function inicioCiclo(ops) {
  const q = {}, ini = {};
  [...ops].sort((a, b) => a.data.localeCompare(b.data)).forEach(o => {
    if (!q[o.ticker]) ini[o.ticker] = o.data; // quantidade zerada (ou primeira operação): começa uma posição nova
    q[o.ticker] = (q[o.ticker] || 0) + (o.tipo === 'C' ? o.qtd : -o.qtd);
  });
  return Object.fromEntries(Object.entries(ini).filter(([t]) => q[t] > 0));
}

// Gráfico de barras de Resultados: lucro somado por ativo, das vendas (vendasPorMes) feitas nos meses (aaaa-mm;
// vazio = sem limite). Ativo vendido mais de uma vez no período soma; do maior para o menor.
function lucroPorAtivo(ciclos, ini, fim) {
  const soma = {};
  for (const p of ciclos) {
    const m = p.fim.slice(0, 7);
    if ((!ini || m >= ini) && (!fim || m <= fim)) soma[p.ticker] = (soma[p.ticker] || 0) + p.lucro;
  }
  return Object.entries(soma).map(([ticker, lucro]) => ({ ticker, lucro })).sort((a, b) => b.lucro - a.lucro);
}

// Resultados → tabela de lucro por ativo: primeiro as posições em aberto (lucro de agora sobre o investido), depois os
// vendidos somados por ativo (vendasPorMes: lucro sobre o custo das ações vendidas; parcial = só vendas parciais); cada grupo do maior
// lucro em R$ para o menor. soAbertos: só as abertas. Total: R$ somados; % = lucro total ÷ base total (não a soma dos %).
function tabelaLucro(ciclos, abertas, soAbertos) {
  const ab = abertas.filter(p => p.lucro != null).map(p => ({ ticker: p.ticker, aberto: true, lucro: p.lucro, base: p.investido }))
    .sort((a, b) => b.lucro - a.lucro);
  const enc = {};
  if (!soAbertos) for (const c of ciclos) { const e = enc[c.ticker] ||= { ticker: c.ticker, aberto: false, parcial: true, lucro: 0, base: 0 }; e.parcial &&= !!c.parcial; e.lucro += c.lucro; e.base += c.custoVendido; }
  const linhas = [...ab, ...Object.values(enc).sort((a, b) => b.lucro - a.lucro)].map(l => ({ ...l, pct: l.base ? l.lucro / l.base : null }));
  const lucro = linhas.reduce((x, l) => x + l.lucro, 0), base = linhas.reduce((x, l) => x + l.base, 0);
  return { linhas, total: { lucro, base, pct: base ? lucro / base : null } };
}
// Resultados → Lucro Mensal: vendas (vendasPorMes, inclusive parciais) agrupadas pelo mês, do mais recente para o mais antigo;
// cada mês é uma tabelaLucro (ativos somados e total)
function lucroMensal(ciclos) {
  const meses = {};
  for (const c of ciclos) (meses[c.fim.slice(0, 7)] ||= []).push(c);
  return Object.keys(meses).sort().reverse().map(mes => ({ mes, ...tabelaLucro(meses[mes], [], false) }));
}
// Resultados → Otimizador Imposto Renda: por mês da venda (vendas = realizados(ops), então a venda parcial conta), do mais
// recente para o mais antigo, sempre com o mês corrente. Ações/BDRs: 15% sobre o lucro líquido do mês, já descontado o
// prejuízo que sobrou de meses anteriores. Fundo entra no lucro, mas não no IR (retido na fonte).
// shortcut: day trade (20%, prejuízo só com day trade) e isenção de R$ 20 mil de ação brasileira não são tratados;
// separar as vendas por tipo se o usuário passar a fazer essas operações.
function irMensal(vendas, ehFundo, mesAtual) {
  const meses = { [mesAtual]: { lucro: 0, acoes: 0 } };
  for (const v of vendas) {
    const m = meses[v.data.slice(0, 7)] ||= { lucro: 0, acoes: 0 };
    m.lucro += v.realizado; if (!ehFundo(v.ticker)) m.acoes += v.realizado;
  }
  let prej = 0;
  return Object.keys(meses).sort().map(mes => {
    const m = meses[mes], liq = m.acoes - prej, r = { mes, ...m, prejAnterior: prej, base: Math.max(0, liq), ir: Math.max(0, liq) * 0.15 };
    prej = Math.max(0, -liq);
    return r;
  }).reverse();
}
// Quantas ações vender dos ativos em prejuízo para zerar a base do IR. ativos: [{ticker, qtd (disponível), pm, preco}].
// opcoes: cada ativo sozinho (até a quantidade que existe); plano: começa pelo maior prejuízo %, que exige vender menos
// dinheiro, e completa com os seguintes; resta = base que ainda sobra com imposto.
const emPrejuizo = ativos => ativos.filter(a => a.preco != null && a.preco < a.pm && a.qtd >= 1).sort((a, b) => a.preco / a.pm - b.preco / b.pm);
// venda de um ativo que gera o prejuízo pedido em meta (até a quantidade que existe)
function vendaPara(a, meta) {
  const perda = a.pm - a.preco, qtd = Math.min(Math.floor(a.qtd), Math.ceil(meta / perda - 1e-9));
  return { ticker: a.ticker, qtd, preco: a.preco, prejuizo: qtd * perda };
}
function otimizarIR(base, ativos) {
  const vende = (a, falta) => { const v = vendaPara(a, falta); return { ...v, resta: Math.max(0, falta - v.prejuizo) }; };
  const neg = emPrejuizo(ativos);
  let resta = base;
  const plano = [];
  if (base > 0) for (const a of neg) { if (resta < 0.005) break; const v = vende(a, resta); plano.push(v); resta = v.resta; }
  return { opcoes: base > 0 ? neg.map(a => vende(a, base)) : [], plano, resta };
}
// Mescla: divide a meta entre todos os ativos em prejuízo, na proporção do prejuízo que cada um tem; a sobra do
// arredondamento de um (ações inteiras) diminui a parte dos seguintes, então passa da meta em menos de uma ação
function mesclarIR(base, ativos) {
  const neg = emPrejuizo(ativos), max = a => Math.floor(a.qtd) * (a.pm - a.preco);
  let resta = base, soma = neg.reduce((s, a) => s + max(a), 0);
  const plano = neg.map(a => {
    const v = vendaPara(a, resta * Math.min(1, max(a) / soma));
    if (soma <= resta) v.qtd = Math.floor(a.qtd), v.prejuizo = max(a); // não chega: vende tudo
    resta = Math.max(0, resta - v.prejuizo); soma -= max(a);
    return v;
  });
  return { plano, resta: resta < 0.005 ? 0 : resta };
}
// Aba Compar.: última venda de cada ativo e o preço médio das vendas desse dia. parcial: a posição continuou aberta.
// Ativo vendido mais de uma vez aparece uma vez só, com a última venda (mesmo que hoje esteja recomprado).
// Devolve [{ticker, data, preco, parcial}] da venda mais antigo para o mais recente.
function encerramentos(ops) {
  const qtd = {}, ult = {};
  [...ops].sort((a, b) => a.data.localeCompare(b.data)).forEach(o => {
    qtd[o.ticker] = (qtd[o.ticker] || 0) + (o.tipo === 'C' ? o.qtd : -o.qtd);
    if (o.tipo !== 'V') return;
    const vendas = ops.filter(v => v.ticker === o.ticker && v.tipo === 'V' && v.data === o.data);
    const q = vendas.reduce((s, v) => s + v.qtd, 0);
    ult[o.ticker] = { ticker: o.ticker, data: o.data, preco: vendas.reduce((s, v) => s + v.qtd * v.preco, 0) / q, parcial: qtd[o.ticker] > 0 };
  });
  return Object.values(ult).sort((a, b) => a.data.localeCompare(b.data) || a.ticker.localeCompare(b.ticker));
}

// Resultado do dia de um conjunto de ativos (Resumo, Carteira e Diário): para cada ativo, lucro agora − lucro do
// registro anterior, mas só se ele estava em carteira nesse registro (vivoAntes); ativo comprado depois (ou recomprado
// depois de zerado) conta o lucro desde a compra. Ativo sem registro agora (vendido antes) não entra.
// atual/anterior: {TICKER: [valor, investido]}. base = valor anterior + dinheiro novo aplicado (% = r / base).
// Venda (total ou parcial) no dia: quem chama soma o que foi vendido em atual ([valor + vendido, investido + custo]).
// vendidoNoDia(t): valor vendido do ativo no dia; esse dinheiro volta para o caixa e paga as compras do
// mesmo dia, então não conta duas vezes na base (vendeu A e B e comprou C com o dinheiro: base = A + B de ontem, não + C).
// base = valores de ontem + max(0, dinheiro novo − dinheiro liberado pelas vendas). Devolve as partes para somar linhas.
function resultadoDia(atual, anterior, vivoAntes, vendidoNoDia = () => 0) {
  let r = 0, antes = 0, novo = 0, liberado = 0;
  const ts = Object.keys(atual);
  for (const t of ts) {
    const [v, inv] = atual[t], a = anterior[t] && vivoAntes(t) ? anterior[t] : null;
    r += v - inv - (a ? a[0] - a[1] : 0);
    antes += a ? a[0] : 0;
    novo += a ? Math.max(0, inv - a[1]) : inv;
    liberado += vendidoNoDia(t);
  }
  return ts.length ? somaDias([{ r, antes, novo, liberado }]) : null;
}
// junta os resultados do dia de vários ativos (linha Total): R$ somados, base sem contar duas vezes o dinheiro reaplicado
function somaDias(ds) {
  const s = k => ds.reduce((x, d) => x + (d?.[k] || 0), 0), r = s('r'), base = s('antes') + Math.max(0, s('novo') - s('liberado'));
  return { r, base, p: base ? r / base : null, antes: s('antes'), novo: s('novo'), liberado: s('liberado') };
}

// Atualização automática dos índices (HG) só em dia útil, das 10h00 às 18h00 de Brasília.
// shortcut: não conhece os feriados da B3; num feriado em dia útil ela roda à toa (só gasta cota).
function horarioAuto(data = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(data).map(x => [x.type, x.value]));
  const min = +p.hour * 60 + +p.minute;
  return !['Sat', 'Sun'].includes(p.weekday) && min >= 10 * 60 && min <= 18 * 60;
}

// Dia (AAAA-MM-DD, horário de Brasília) de um candle do brapi (date em segundos unix)
const diaBR = seg => new Date(seg * 1000).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
// Dash.: fechamentos diários acumulados {AAAA-MM-DD: fechamento}; cada atualização (range=3mo) junta os novos aos que já havia,
// guardando no máximo os últimos `max` dias. Usado no gráfico Preço dos ativos para continuar a linha depois da venda.
function juntaFechamentos(antigo, hist, max = 800) {
  const f = { ...(antigo || {}) };
  for (const x of hist || []) if (x && x.close != null && x.date) f[diaBR(x.date)] = x.close;
  const ks = Object.keys(f).sort();
  for (const k of ks.slice(0, Math.max(0, ks.length - max))) delete f[k];
  return f;
}
// Aba Dash.: variações sobre fechamentos (null quando falta o fechamento de base).
// semana: preço atual sobre o último fechamento antes da segunda-feira desta semana (de segunda a sexta; no sábado e
//   no domingo, a semana que acabou). Na segunda-feira ainda mostra a semana anterior inteira, fechada na sexta.
// mes: preço atual sobre o último fechamento antes do dia 1º deste mês.
// mesAnt: mês anterior inteiro = último fechamento do mês anterior sobre o último fechamento antes dele.
// hist: historicalDataPrice do brapi [{date, close}]; hoje: 'AAAA-MM-DD'.
function variacoes(preco, hist, hoje) {
  const desloca = (iso, dias) => { const x = new Date(iso + 'T12:00Z'); x.setUTCDate(x.getUTCDate() + dias); return x.toISOString().slice(0, 10); };
  const dow = new Date(hoje + 'T12:00Z').getUTCDay();
  const segunda = desloca(hoje, -(dow === 0 ? 6 : dow - 1)), dia1 = hoje.slice(0, 8) + '01';
  const m = new Date(dia1 + 'T12:00Z'); m.setUTCMonth(m.getUTCMonth() - 1);
  const dias = hist.filter(h => h.close != null).map(h => [diaBR(h.date), h.close]).sort((x, y) => x[0].localeCompare(y[0]));
  const antes = lim => dias.filter(([dd]) => dd < lim).pop()?.[1] ?? null; // último fechamento antes do dia lim
  const varia = (fim, ini) => fim != null && ini != null ? fim / ini - 1 : null;
  return {
    semana: dow === 1 ? varia(antes(segunda), antes(desloca(segunda, -7))) : varia(preco, antes(segunda)),
    mes: varia(preco, antes(dia1)),
    mesAnt: varia(antes(dia1), antes(m.toISOString().slice(0, 10))),
  };
}

// % de cada mês já fechado que o histórico cobre por inteiro: { 'AAAA-MM': último fechamento do mês / último do mês antes dele - 1 }
function mesesFechados(hist, hoje) {
  const fins = {};
  hist.filter(h => h.close != null).map(h => [diaBR(h.date), h.close]).sort((x, y) => x[0].localeCompare(y[0]))
    .forEach(([d, c]) => { fins[d.slice(0, 7)] = c; });
  const lista = Object.entries(fins), r = {};
  lista.forEach(([m, c], i) => { if (i && m < hoje.slice(0, 7)) r[m] = c / lista[i - 1][1] - 1; });
  return r;
}

// --- Senha do app: guarda só o hash (PBKDF2), nunca a senha ---
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); }; // em pedaços: o backup cifrado pode ser grande
const deB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const aleatorio = n => crypto.getRandomValues(new Uint8Array(n));
async function hashSenha(senha, sal, iteracoes = 150000) {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: deB64(sal), iterations: iteracoes }, chave, 256);
  return b64(new Uint8Array(bits));
}
// cria {sal, hash} para guardar
async function protegerSenha(senha) { const sal = b64(aleatorio(16)); return { sal, hash: await hashSenha(senha, sal) }; }
async function confereSenha(senha, g) { return !!g && await hashSenha(senha, g.sal) === g.hash; }
// código de recuperação: 12 letras/números sem os que se confundem (0/O, 1/I/L), ex.: 7K3P-9QXM-2B4T
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const gerarCodigo = () => [...aleatorio(12)].map(x => LETRAS[x % LETRAS.length]).join('').replace(/(.{4})(?!$)/g, '$1-');
const limpaCodigo = c => c.toUpperCase().replace(/[^A-Z0-9]/g, ''); // aceita com ou sem traços/espaços

// --- Backup protegido com a senha do app ---
// A chave do backup é tirada da senha com o mesmo PBKDF2 (hashSenha), mas com um sal próprio, diferente do da entrada.
// O arquivo leva o sal (para tirar a chave de novo a partir da senha) e é cifrado com AES-GCM de 256 bits.
const chaveAes = (chave, uso) => crypto.subtle.importKey('raw', deB64(chave), 'AES-GCM', false, [uso]);
async function cifrar(texto, chave) {
  const iv = aleatorio(12);
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await chaveAes(chave, 'encrypt'), new TextEncoder().encode(texto));
  return { iv: b64(iv), dados: b64(new Uint8Array(c)) };
}
async function decifrar({ iv, dados }, chave) { // chave errada → erro (o AES-GCM confere a integridade)
  const t = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(iv) }, await chaveAes(chave, 'decrypt'), deB64(dados));
  return new TextDecoder().decode(t);
}

// --- Sincronização com o Google Drive ---
// A chave sai da senha do app com um sal fixo guardado no próprio arquivo de dados, então é a mesma em todos os
// aparelhos. O arquivo tem o formato do backup protegido, com "iteracoes", e por isso também abre pelo Restaurar comum.
const ITERACOES_SYNC = 600000;
const chaveSync = (senha, sal) => hashSenha(senha, sal, ITERACOES_SYNC);
const novoSal = () => b64(aleatorio(16));
async function cifrarComChave(dados, chave, sal) {
  return { carteiraBdrProtegido: 1, sal, iteracoes: ITERACOES_SYNC, ...await cifrar(JSON.stringify(dados), chave) };
}
async function decifrarComChave(o, chave) {
  if (!o?.carteiraBdrProtegido || o.iteracoes !== ITERACOES_SYNC) throw new Error('formato');
  return JSON.parse(await decifrar(o, chave));
}
// JSON com as chaves em ordem: a mesma informação dá sempre o mesmo texto, venha de onde vier
const canonico = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.keys(x).sort().map(c => [c, x[c]])) : x);
// assinatura curta (FNV-1a), para saber se os dados mudaram desde o último envio ou recebimento
function assinatura(texto) { let h = 2166136261; for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); } return texto.length + ':' + (h >>> 0).toString(36); }
// Compara dados antigos (um backup) com os atuais, item a item: quantos faltam nos atuais e quantos existem nos dois
// com conteúdo diferente. Lançamentos e aportes/saques pelo id; Diário pela data; Dash. pelo código (só o ativo e a
// caixa de marcar, porque as cotações mudam a toda atualização).
const LISTAS_COMPARADAS = [['ops', o => o.id], ['movs', m => m.id], ['historico', h => h.data],
  ['dash', a => a.ticker, a => ({ ticker: a.ticker, off: !!a.off })]];
function compararDados(antigo, atual) {
  let faltam = 0, diferentes = 0;
  for (const [lista, chave, ver = x => x] of LISTAS_COMPARADAS) {
    const agora = new Map((atual?.[lista] || []).map(x => [chave(x), canonico(ver(x))]));
    for (const x of antigo?.[lista] || []) {
      if (!agora.has(chave(x))) faltam++;
      else if (agora.get(chave(x)) !== canonico(ver(x))) diferentes++;
    }
  }
  return { faltam, diferentes };
}
const ehClienteGoogle = v => typeof v === 'string' && v.length <= 200 && /^[\w-]+\.apps\.googleusercontent\.com$/.test(v);
// db.google: ID do cliente do projeto no Google (vazio usa o do código) e data do último backup automático
const googleValido = g => g === undefined || (!!g && typeof g === 'object' && !Array.isArray(g)
  && (g.cliente === undefined || ehClienteGoogle(g.cliente))
  && (g.ultimoAutoEm === undefined || (typeof g.ultimoAutoEm === 'string' && g.ultimoAutoEm.length <= 40 && !isNaN(Date.parse(g.ultimoAutoEm)))));
// backup deste app: lançamentos válidos e, se houver, os dados do Google válidos
const backupValido = d => Array.isArray(d?.ops) && d.ops.every(o => o.data && o.ticker && 'CV'.includes(o.tipo) && [undefined, 'A', 'F'].includes(o.classe) && o.qtd > 0 && o.preco > 0)
  && googleValido(d.google);

// IA C/V: preço-alvo em R$ = preço da BDR × (alvo lá fora ÷ preço lá fora); "abaixo" = quanto falta, em fração do alvo
// (negativo = já passou do alvo)
function alvoBdr(precoBdr, precoEua, alvoEua) {
  if (!(precoBdr > 0 && precoEua > 0 && alvoEua > 0)) return null;
  const alvo = precoBdr * alvoEua / precoEua;
  return { alvo, abaixo: (alvo - precoBdr) / alvo };
}
// compradas: mais perto do alvo primeiro (para vender; acima do alvo vem antes de todas); outras: mais longe primeiro
// (para comprar); sem alvo vão para o fim, na ordem em que vieram
function rankIA(linhas, compradas) {
  const com = linhas.filter(l => l.abaixo != null).sort((a, b) => compradas ? a.abaixo - b.abaixo : b.abaixo - a.abaixo);
  return [...com, ...linhas.filter(l => l.abaixo == null)];
}
// o JSON da resposta da IA (que às vezes vem entre ```json ... ```); null se não houver
function jsonDaIA(txt) {
  const m = String(txt || '').match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
}
// data como o StockAnalysis mostra ("Nov 30, 2026") → AAAA-MM-DD; já em AAAA-MM-DD ou dd/mm/aaaa também vale; senão ''
function dataUS(t) {
  const s = String(t || '').trim(), M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  let m = s.match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/);
  if (m && M.includes(m[1].toLowerCase())) return `${m[3]}-${String(M.indexOf(m[1].toLowerCase()) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : '';
}
// mesma empresa? compara a 1ª palavra que importa dos dois nomes ("Space Exploration Technologies Corp." × "Space Exploration
// Technologies" = sim; × "Virgin Galactic Holdings" = não). Sem um dos nomes não dá para conferir: considera que sim.
function mesmaEmpresa(a, b) {
  const p = n => String(n || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ')
    .split(/\s+/).filter(w => w && !['the', 'inc', 'corp', 'co', 'ltd', 'plc', 'sa', 'nv', 'ag'].includes(w))[0];
  return !p(a) || !p(b) || p(a) === p(b);
}
// palpites do código da ação nos EUA, em ordem: o da IA (se for um código válido), as letras do código da BDR e, sem a última,
// as 3 primeiras (ANTH34 → ANTH, ANT; SPCX34 → SPCX, SPC). Cada um é conferido pelo nome da empresa na página lida.
function candidatosEua(bdr, ia) {
  const ok = c => /^[A-Z]{1,5}(\.[A-Z])?$/.test(c), letras = String(bdr).slice(0, 4).replace(/\d/g, '');
  return [...new Set([String(ia || '').trim().toUpperCase(), letras, letras.slice(0, 3)])].filter(c => ok(c) && c.length >= 2);
}
// BDR: 4 letras/números + 31 a 39 (ex.: NVDC34, M1TA34, ROXO34)
const ehBdr = t => /^[A-Z0-9]{4}3[1-9]$/.test(t);


// ===== PDF A4 (copiado do Controle Diário, sem biblioteca): páginas = listas de desenho (txt, lin, ret, circ) =====
// --- PDF A4 de verdade (texto em Helvetica, sem biblioteca) ---
// Desenho em pontos (A4 = 595,28 x 841,89), com y de baixo para cima como no PDF. Cada pagina e uma lista de
// operacoes (txt, lin, ret, circ) que viram o arquivo (pdfDeDesenho) ou imagens para o visualizador do app.
const A4 = [595.28, 841.89];
const LARG_HELV = (() => {
  const w = {}, asc = ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~';
  const lw = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015,
    667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333,
    556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  [...asc].forEach((c, i) => { w[c] = lw[i]; });
  return w;
})();
// Largura do texto na Helvetica (negrito um pouco mais largo); letra acentuada mede como a sem acento.
function largTexto(t, tam, negrito) {
  return [...t].reduce((s, c) => s + (LARG_HELV[c] ?? LARG_HELV[c.normalize('NFD')[0]] ?? 600), 0) * tam / 1000 * (negrito ? 1.07 : 1);
}
function quebrarTexto(t, tam, max, negrito) {
  const linhas = [];
  let atual = '';
  for (const p of String(t).split(/\s+/).filter(Boolean)) {
    const tenta = atual ? atual + ' ' + p : p;
    if (largTexto(tenta, tam, negrito) <= max || !atual) atual = tenta; else { linhas.push(atual); atual = p; }
  }
  if (atual) linhas.push(atual);
  return linhas.length ? linhas : [''];
}
// Página deitada (A4 paisagem), para tabelas largas e gráficos
const A4P = [A4[1], A4[0]];
const PALETA_PDF = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948']; // mesmas cores dos gráficos (tema claro)
const CORES_PDF = { CINZA: '#565959', PRETO: '#0f1111', GRADE: '#dde3e6', CAB: '#e6f0f1', ZEBRA: '#f6f9fa', VERDE: '#15803d', VERMELHO: '#b42318', PRI: '#1e3a5f' };
// número no formato do app ("1234,56", "-3,5%") alinhado à direita na tabela
const ehNumeroPdf = s => /^[-−+]?\d[\d.]*(,\d+)?%?$/.test(String(s).trim());
// Páginas de uma tabela: T = { titulo, sub, cab: [textos], linhas: [[textos]], total: última linha em negrito }.
// Escolhe a página em pé ou deitada pela largura; se nem deitada couber, diminui a letra (até 5) e, por fim, corta com "…".
// O cabeçalho da tabela se repete em cada página. Sem rodapé (comRodapePdf põe em todas no fim).
function paginasTabela(T) {
  const M = 36, BASE = 8, cab = T.cab.map(String), linhas = T.linhas.map(l => cab.map((_, j) => String(l[j] ?? '')));
  const larg = (j, tam) => Math.max(largTexto(cab[j], tam, true), ...linhas.map((l, i) => largTexto(l[j], tam, T.total && i === linhas.length - 1))) + tam * 1.4;
  const somaBase = cab.reduce((s, _, j) => s + larg(j, BASE), 0);
  const tamPg = somaBase <= A4[0] - 2 * M ? A4 : A4P, LARG = tamPg[0] - 2 * M;
  const tam = Math.max(5, Math.min(BASE, BASE * LARG / somaBase));
  let w = cab.map((_, j) => larg(j, tam)); const soma = w.reduce((a, b) => a + b, 0);
  if (soma > LARG) w = w.map(x => x * LARG / soma); // ainda não coube: corta o texto das células
  else if (tamPg === A4P || soma < LARG) w = w.map(x => x + (LARG - soma) / w.length); // sobra: distribui
  const dir = cab.map((_, j) => { const v = linhas.map(l => l[j]).filter(s => s.trim()); return v.length > 0 && v.filter(ehNumeroPdf).length >= v.length / 2; });
  const H = tam * 1.9, xs = w.map((_, j) => M + w.slice(0, j).reduce((a, b) => a + b, 0));
  const corta = (s, tamT, max, neg) => { if (largTexto(s, tamT, neg) <= max) return s; let t = s; while (t && largTexto(t + '…', tamT, neg) > max) t = t.slice(0, -1); return t + '…'; };
  const paginas = []; let pg, y;
  const txt = (s, x, yy, tamT, o = {}) => pg.push({ t: 'txt', s, x: o.dir ? x - largTexto(s, tamT, o.negrito) : x, y: yy, tam: tamT, negrito: !!o.negrito, cor: o.cor || CORES_PDF.PRETO });
  const linha = (cel, neg) => cel.forEach((s, j) => { const pad = tam * 0.7, max = w[j] - 2 * pad, t = corta(s, tam, max, neg);
    txt(t, dir[j] ? xs[j] + w[j] - pad : xs[j] + pad, y - H * 0.66, tam, { negrito: neg, dir: dir[j] }); });
  const cabecalho = () => { pg.push({ t: 'ret', x: M, y: y - H, w: LARG, h: H, cor: CORES_PDF.CAB, fundo: CORES_PDF.CAB, raio: 3 }); linha(cab, true); y -= H; };
  const nova = cont => {
    pg = []; pg.tam = tamPg; paginas.push(pg); y = tamPg[1] - M;
    txt(T.titulo + (cont ? ' (continuação)' : ''), M, y - 14, cont ? 12 : 16, { negrito: true, cor: CORES_PDF.PRI }); y -= cont ? 24 : 30;
    if (T.sub && !cont) { txt(corta(T.sub, 9, LARG, false), M, y, 9, { cor: CORES_PDF.CINZA }); y -= 16; }
    cabecalho();
  };
  nova(false);
  if (!linhas.length) txt('Nada para mostrar com os filtros atuais.', M, y - 14, 9, { cor: CORES_PDF.CINZA });
  linhas.forEach((l, i) => {
    if (y - H < M + 26) nova(true);
    const tot = T.total && i === linhas.length - 1;
    if (tot) pg.push({ t: 'lin', x1: M, y1: y, x2: M + LARG, y2: y, cor: CORES_PDF.PRETO, esp: 0.8 });
    else if (i % 2) pg.push({ t: 'ret', x: M, y: y - H, w: LARG, h: H, cor: CORES_PDF.ZEBRA, fundo: CORES_PDF.ZEBRA, raio: 0 });
    linha(l, tot); y -= H;
  });
  return paginas;
}
// Página de um gráfico (A4 deitada): G = { titulo, sub, tipo: 'linha' | 'barra', rotulos: [eixo X], fmtY(v),
//   series: [{ nome, cor, vals: [números ou null], traco, cores: [cor de cada barra] }], pontos: [{ i, v, cor }] }
function paginaGrafico(G) {
  const [W, H] = A4P, M = 36, pg = []; pg.tam = A4P;
  const txt = (s, x, y, tam, o = {}) => pg.push({ t: 'txt', s: String(s), x: o.dir ? x - largTexto(String(s), tam, o.negrito) : o.meio ? x - largTexto(String(s), tam, o.negrito) / 2 : x, y, tam, negrito: !!o.negrito, cor: o.cor || CORES_PDF.PRETO });
  const lin = (x1, y1, x2, y2, cor, esp) => pg.push({ t: 'lin', x1, y1, x2, y2, cor, esp });
  let topo = H - M;
  txt(G.titulo, M, topo - 14, 16, { negrito: true, cor: CORES_PDF.PRI }); topo -= 30;
  // legenda das bolinhas (G.marcas = [[cor, nome]]), no canto direito, abaixo do título
  if (G.marcas) { let x = W - M;
    for (const [cor, nome] of [...G.marcas].reverse()) { x -= largTexto(nome, 8.5); txt(nome, x, topo + 2, 8.5, { cor: CORES_PDF.CINZA }); x -= 9;
      pg.push({ t: 'circ', cx: x, cy: topo + 5, r: 3.5, cor }); x -= 14; }
    topo -= 12; }
  if (G.sub) { txt(G.sub, M, topo, 9, { cor: CORES_PDF.CINZA }); topo -= 16; }
  // legenda (linhas): traço colorido + nome, quebrando a linha quando não cabe
  if (G.tipo === 'linha' && G.series.length > 1) {
    let x = M;
    for (const s of G.series) { const lw = 18 + largTexto(s.nome, 8.5) + 14;
      if (x + lw > W - M) { x = M; topo -= 13; }
      lin(x, topo + 3, x + 12, topo + 3, s.cor, s.traco ? 1 : 2.2); txt(s.nome, x + 16, topo, 8.5); x += lw; }
    topo -= 16;
  }
  const vals = G.series.flatMap(s => s.vals).filter(v => v != null);
  const x0 = M + 58, x1 = W - M - 8, y0 = M + 46, y1 = topo - 6;
  if (!vals.length) { txt('Sem dados com os filtros atuais.', M, y1 - 20, 10, { cor: CORES_PDF.CINZA }); return pg; }
  let min = Math.min(...vals), max = Math.max(...vals);
  if (G.tipo === 'barra' || G.zero) { min = Math.min(0, min); max = Math.max(0, max); }
  const bruto = max - min || Math.abs(max) || 1, ordem = 10 ** Math.floor(Math.log10(bruto)), passo = [0.1, 0.2, 0.5, 1, 2, 5].map(a => a * ordem).find(p => bruto / p <= 6);
  min = Math.floor(min / passo) * passo; max = Math.ceil(max / passo) * passo; if (max <= min) max = min + passo;
  const Y = v => y0 + (v - min) / (max - min) * (y1 - y0);
  for (let v = min; v <= max + passo / 2; v += passo) {
    const z = Math.abs(v) < passo / 2;
    lin(x0, Y(v), x1, Y(v), z ? CORES_PDF.CINZA : CORES_PDF.GRADE, z ? 0.8 : 0.5);
    txt(G.fmtY(Math.abs(v) < passo / 1e6 ? 0 : v), x0 - 6, Y(v) - 3, 8, { dir: true, cor: CORES_PDF.CINZA });
  }
  const n = G.rotulos.length;
  if (G.tipo === 'linha') {
    const X = i => n === 1 ? (x0 + x1) / 2 : x0 + i * (x1 - x0) / (n - 1);
    const marcas = Math.min(n, 12);
    for (let k = 0; k < marcas; k++) { const i = marcas === 1 ? 0 : Math.round(k * (n - 1) / (marcas - 1)); txt(G.rotulos[i], X(i), y0 - 14, 7.5, { meio: true, cor: CORES_PDF.CINZA }); }
    for (const s of G.series) s.vals.forEach((v, i) => { const a = s.vals[i - 1];
      if (i && v != null && a != null && (!s.traco || i % 2)) lin(X(i - 1), Y(a), X(i), Y(v), s.cor, s.traco ? 1.1 : 1.5); });
    for (const p of G.pontos || []) pg.push({ t: 'circ', cx: X(p.i), cy: Y(p.v), r: 3.2, cor: p.cor });
  } else {
    const slot = (x1 - x0) / Math.max(n, 1), bw = Math.min(26, slot * 0.62), s = G.series[0], tamR = Math.min(8, Math.max(5, slot / 6));
    s.vals.forEach((v, i) => { if (v == null) return; const cx = x0 + slot * (i + 0.5), a = Y(Math.max(v, 0)), b = Y(Math.min(v, 0));
      const c = (s.cores || [])[i] || (v >= 0 ? CORES_PDF.VERDE : CORES_PDF.VERMELHO);
      pg.push({ t: 'ret', x: cx - bw / 2, y: b, w: bw, h: Math.max(a - b, 1), cor: c, fundo: c, raio: 1.5 });
      txt(G.fmtRotulo ? G.fmtRotulo(v) : G.fmtY(v), cx, v >= 0 ? a + 3 : b - 9, tamR, { meio: true });
      let r = G.rotulos[i]; while (r.length > 1 && largTexto(r, tamR) > slot - 2) r = r.slice(0, -1);
      txt(r, cx, y0 - 12 - (n > 18 && i % 2 ? 9 : 0), tamR, { meio: true, cor: CORES_PDF.CINZA }); });
  }
  return pg;
}
// Rodapé em todas as páginas: "Carteira BDR · nome · gerado em dd/mm/aaaa" e "Página X de Y".
function comRodapePdf(paginas, rodape, geradoEm) {
  const d = String(geradoEm || ''), data = d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '';
  paginas.forEach((p, i) => {
    const [W] = p.tam || A4, M = 36;
    p.push({ t: 'lin', x1: M, y1: M + 12, x2: W - M, y2: M + 12, cor: '#e3e6e6', esp: 0.6 });
    p.push({ t: 'txt', s: `Carteira BDR  ·  ${rodape}${data ? '  ·  gerado em ' + data : ''}`, x: M, y: M, tam: 8, negrito: false, cor: CORES_PDF.CINZA });
    const s = `Página ${i + 1} de ${paginas.length}`;
    p.push({ t: 'txt', s, x: W - M - largTexto(s, 8), y: M, tam: 8, negrito: false, cor: CORES_PDF.CINZA });
  });
  return paginas;
}
// Relatório de uma tabela (Exportar → PDF): R = { titulo, sub, cab, linhas, total, geradoEm }
function relatorioTabela(R) { return comRodapePdf(paginasTabela(R), R.titulo, R.geradoEm); }
// Relatório de um gráfico: a página do gráfico (deitada) e, depois, a tabela com os números dele (R.tabela = { cab, linhas })
function relatorioGrafico(R) {
  const pags = [paginaGrafico(R)];
  if (R.tabela && R.tabela.linhas.length) pags.push(...paginasTabela({ titulo: R.titulo + ' – dados', cab: R.tabela.cab, linhas: R.tabela.linhas, total: R.tabela.total }));
  return comRodapePdf(pags, R.titulo, R.geradoEm);
}
// Monta o arquivo PDF das paginas desenhadas. Texto em WinAnsi (cp1252), gravado em hexadecimal.
function pdfDeDesenho(paginas) {
  const CP = { '€': 0x80, '…': 0x85, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };
  const hex = (t) => '<' + [...t].map((c) => { const n = CP[c] ?? c.charCodeAt(0); return (n < 256 ? n : 63).toString(16).padStart(2, '0'); }).join('') + '>';
  const rgb = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
  const f = (n) => Number(n.toFixed(2));
  const op = (o) => {
    if (o.t === 'txt') return `BT /${o.negrito ? 'F2' : 'F1'} ${o.tam} Tf ${rgb(o.cor)} rg ${f(o.x)} ${f(o.y)} Td ${hex(o.s)} Tj ET`;
    if (o.t === 'lin') return `${rgb(o.cor)} RG ${o.esp} w ${f(o.x1)} ${f(o.y1)} m ${f(o.x2)} ${f(o.y2)} l S`;
    if (o.t === 'circ') {
      const { cx, cy, r } = o, k = r * 0.552;
      return `${rgb(o.cor)} rg ${f(cx + r)} ${f(cy)} m ${f(cx + r)} ${f(cy + k)} ${f(cx + k)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} c ${f(cx - k)} ${f(cy + r)} ${f(cx - r)} ${f(cy + k)} ${f(cx - r)} ${f(cy)} c ${f(cx - r)} ${f(cy - k)} ${f(cx - k)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} c ${f(cx + k)} ${f(cy - r)} ${f(cx + r)} ${f(cy - k)} ${f(cx + r)} ${f(cy)} c f`;
    }
    const { x, y, w, h } = o, r = Math.min(o.raio, h / 2, w / 2), k = r * 0.552;
    const p = [`${f(x + r)} ${f(y)} m`, `${f(x + w - r)} ${f(y)} l`, `${f(x + w - r + k)} ${f(y)} ${f(x + w)} ${f(y + r - k)} ${f(x + w)} ${f(y + r)} c`, `${f(x + w)} ${f(y + h - r)} l`,
      `${f(x + w)} ${f(y + h - r + k)} ${f(x + w - r + k)} ${f(y + h)} ${f(x + w - r)} ${f(y + h)} c`, `${f(x + r)} ${f(y + h)} l`, `${f(x + r - k)} ${f(y + h)} ${f(x)} ${f(y + h - r + k)} ${f(x)} ${f(y + h - r)} c`,
      `${f(x)} ${f(y + r)} l`, `${f(x)} ${f(y + r - k)} ${f(x + r - k)} ${f(y)} ${f(x + r)} ${f(y)} c h`].join(' ');
    return o.fundo ? `${rgb(o.fundo)} rg ${rgb(o.cor)} RG 0.6 w ${p} B` : `${rgb(o.cor)} RG 0.6 w ${p} S`;
  };
  const objs = [];
  const add = (s) => { objs.push(s); return objs.length; };
  const cat = add(''), pags = add('');
  const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const kids = paginas.map((p) => {
    const corpo = p.map(op).join('\n');
    const c = add(`<< /Length ${corpo.length} >>\nstream\n${corpo}\nendstream`);
    return add(`<< /Type /Page /Parent ${pags} 0 R /MediaBox [0 0 ${(p.tam || A4)[0]} ${(p.tam || A4)[1]}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`);
  });
  objs[cat - 1] = `<< /Type /Catalog /Pages ${pags} 0 R >>`;
  objs[pags - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
  // Tudo e ASCII (o texto vai em hexadecimal), entao o tamanho em bytes e o numero de caracteres.
  let out = '%PDF-1.4\n';
  const offs = objs.map((o, i) => { const at = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return at; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root ${cat} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(out, (c) => c.charCodeAt(0));
}


if (typeof module !== 'undefined') module.exports = { posicoes, vendasEntre, vendasPorMes, historicoCerto, qtdEm, irDe, realizados, mensal, pregaoDe, tendencia, variacoes, mesesFechados, horarioAuto, resultadoDia, somaDias, encerramentos, inicioCiclo, lucroPorAtivo,
  protegerSenha, confereSenha, gerarCodigo, limpaCodigo, hashSenha, cifrar, decifrar, b64, aleatorio,
  chaveSync, novoSal, cifrarComChave, decifrarComChave, canonico, assinatura, compararDados, ehClienteGoogle, googleValido, backupValido,
  alvoBdr, rankIA, jsonDaIA, ehBdr, dataUS, mesmaEmpresa, candidatosEua, juntaFechamentos, tabelaLucro, lucroMensal, irMensal, otimizarIR, mesclarIR,
  A4, A4P, largTexto, quebrarTexto, pdfDeDesenho, paginasTabela, paginaGrafico, relatorioTabela, relatorioGrafico, PALETA_PDF };
