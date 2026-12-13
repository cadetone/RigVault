import { useEffect, useMemo, useRef, useState } from 'react';
import { seedData, type Equipment, type Payout, type RigVaultData } from './data';

const STORAGE_KEY = 'rigvault-v1';

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = (v: number, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const btc = (v: number) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: 8, maximumFractionDigits: 8 })} BTC`;
const fmtDate = (iso: string | null) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  const names = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  return `${names[m - 1]}/${String(y).slice(2)}`;
};
const monthTitle = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  const names = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
  return `${names[m - 1]} de ${y}`;
};
const payoutBrl = (p: Payout) => (p.usdBrl ? p.receivedUsdt * p.usdBrl : 0);

function loadData(): RigVaultData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as RigVaultData;
  } catch { /* usa seed */ }
  return structuredClone(seedData);
}

interface MonthRow {
  key: string;
  label: string;
  totalBrl: number;
  usdt: number;
  btcSum: number;
  count: number;
  cumulative: number;
  variation: number | null;
  partial: boolean;
  current: boolean;
  best: boolean;
  days: number;
}

export default function App() {
  const [data, setData] = useState<RigVaultData>(loadData);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [tip, setTip] = useState<{ key: string; left: number; top: number } | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);

  // Tooltip de hover/toque: reposiciona e vira de lado perto das bordas,
  // sempre inteiro dentro do gráfico (sem corte), texto sólido sem neon.
  const showTip = (clientX: number, clientY: number, key: string) => {
    const chart = chartRef.current;
    if (!chart) return;
    const rect = chart.getBoundingClientRect();
    const tipW = Math.min(272, rect.width - 8);
    const tipH = 176;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    // Perto da borda direita, abre para a esquerda do cursor; senão, para a direita.
    let left = x > rect.width - tipW - 16 ? x - tipW - 12 : x + 12;
    left = Math.max(4, Math.min(left, rect.width - tipW - 4));
    let top = y - tipH - 12;
    if (top < 4) top = y + 16; // sem espaço acima: abre abaixo do cursor
    top = Math.max(4, Math.min(top, Math.max(rect.height - tipH - 4, 4)));
    setTip({ key, left, top });
  };
  const [editingEq, setEditingEq] = useState<Equipment | null>(null);
  const [editingPay, setEditingPay] = useState<Payout | null>(null);
  const [sim, setSim] = useState({ price: 2800, monthlyRevenue: 300, powerWatts: 70 });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }, [data]);

  const investment = data.equipment.reduce((s, e) => s + (e.priceBrl ?? 0), 0);
  const receivedBrl = data.payouts.reduce((s, p) => s + payoutBrl(p), 0);
  const receivedUsdt = data.payouts.reduce((s, p) => s + p.receivedUsdt, 0);
  const receivedBtc = data.payouts.reduce((s, p) => s + (p.btcAmount ?? 0), 0);
  const balanceBrl = data.balance.totalBtc * data.balance.btcBrlQuote;
  const paybackPct = investment > 0 ? (receivedBrl / investment) * 100 : 0;
  const remaining = Math.max(investment - receivedBrl, 0);
  const totalWatts = data.equipment.filter(e => e.status === 'minerando').reduce((s, e) => s + (e.powerWatts ?? 0), 0);
  const monthlyKwh = data.energy.monthlyKwh > 0
    ? data.energy.monthlyKwh
    : (totalWatts * data.energy.hoursPerDay * 30) / 1000;
  const energyCost = monthlyKwh * data.energy.tariffBrlKwh;

  const months = useMemo<MonthRow[]>(() => {
    if (data.payouts.length === 0) return [];
    const sorted = [...data.payouts].sort((a, b) => a.payoutDate.localeCompare(b.payoutDate));
    const firstKey = sorted[0].payoutDate.slice(0, 7);
    const now = new Date();
    const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const keys: string[] = [];
    let [y, m] = firstKey.split('-').map(Number);
    while (true) {
      const k = `${y}-${String(m).padStart(2, '0')}`;
      keys.push(k);
      if (k >= currentKey) break;
      m += 1; if (m > 12) { m = 1; y += 1; }
    }
    let cumulative = 0;
    const rows = keys.map((key, i) => {
      const list = sorted.filter(p => p.payoutDate.startsWith(key));
      const total = list.reduce((s, p) => s + payoutBrl(p), 0);
      cumulative += total;
      const [yy, mm] = key.split('-').map(Number);
      const daysInMonth = new Date(yy, mm, 0).getDate();
      const current = key === currentKey;
      const partial = current || i === 0;
      const days = current ? now.getDate() : daysInMonth;
      return {
        key, label: monthLabel(key), totalBrl: total,
        usdt: list.reduce((s, p) => s + p.receivedUsdt, 0),
        btcSum: list.reduce((s, p) => s + (p.btcAmount ?? 0), 0),
        count: list.length, cumulative, variation: null as number | null,
        partial, current, best: false, days,
      };
    });
    rows.forEach((r, i) => {
      if (i > 0 && rows[i - 1].totalBrl > 0) r.variation = ((r.totalBrl - rows[i - 1].totalBrl) / rows[i - 1].totalBrl) * 100;
    });
    const best = rows.reduce((a, r) => (r.totalBrl > (a?.totalBrl ?? -1) ? r : a), rows[0]);
    if (best && best.totalBrl > 0) best.best = true;
    return rows;
  }, [data.payouts]);

  const completeMonths = months.filter(r => !r.current && r.count > 0);
  const avgMonthly = completeMonths.length
    ? completeMonths.reduce((s, r) => s + r.totalBrl, 0) / completeMonths.length
    : 0;
  const estMonthsLeft = avgMonthly > 0 ? remaining / avgMonthly : 0;
  const maxMonth = Math.max(...months.map(r => r.totalBrl), 1);
  const detail = months.find(r => r.key === selectedMonth) ?? months[months.length - 2] ?? months[months.length - 1];
  const tipRow = tip ? months.find(r => r.key === tip.key) : undefined;

  const simKwh = (sim.powerWatts * data.energy.hoursPerDay * 30) / 1000;
  const simEnergy = simKwh * data.energy.tariffBrlKwh;
  const simNet = sim.monthlyRevenue - simEnergy;
  const simPayback = simNet > 0 ? sim.price / simNet : 0;

  const saveEquipment = (eq: Equipment) => {
    setData(d => ({
      ...d,
      equipment: eq.id
        ? d.equipment.map(e => (e.id === eq.id ? eq : e))
        : [...d.equipment, { ...eq, id: Math.max(0, ...d.equipment.map(e => e.id)) + 1 }],
    }));
    setEditingEq(null);
  };
  const savePayout = (p: Payout) => {
    setData(d => ({
      ...d,
      payouts: p.id
        ? d.payouts.map(x => (x.id === p.id ? p : x))
        : [...d.payouts, { ...p, id: Math.max(0, ...d.payouts.map(x => x.id)) + 1 }],
    }));
    setEditingPay(null);
  };

  return (
    <div className="app">
      <header className="hero">
        <img src="/logo-rigvault.png" alt="Logo RigVault — escudo RV" className="logo" />
        <div>
          <h1><span className="rig">Rig</span><span className="vault">Vault</span></h1>
          <p className="slogan">Sua operação blindada, seus lucros no controle.</p>
          <p className="sub">Mineração Kryptex · Segurança | Controle | Eficiência | Tranquilidade</p>
        </div>
      </header>

      <section className="kpis">
        <div className="card kpi"><span>Investimento registrado</span><strong>{brl(investment)}</strong><small>equipamentos com preço informado</small></div>
        <div className="card kpi"><span>Recebido em saques</span><strong className="green">{brl(receivedBrl)}</strong><small>{num(receivedUsdt)} USDT · {btc(receivedBtc)}</small></div>
        <div className="card kpi"><span>Payback</span><strong className="green">{num(paybackPct)}%</strong><small>faltam {brl(remaining)}</small></div>
        <div className="card kpi"><span>Saldo Kryptex</span><strong>{btc(data.balance.totalBtc)}</strong><small>≈ {brl(balanceBrl)} · {fmtDate(data.balance.snapshotAt)}</small></div>
        <div className="card kpi"><span>Consumo estimado</span><strong className="amber">{totalWatts} W</strong><small>{num(monthlyKwh)} kWh/mês · custo {brl(energyCost)}</small></div>
        <div className="card kpi"><span>Ritmo médio mensal</span><strong className="green">{brl(avgMonthly)}</strong><small>{estMonthsLeft > 0 ? `payback em ≈ ${num(estMonthsLeft, 1)} meses nesse ritmo` : 'sem meses completos ainda'}</small></div>
      </section>

      <section className="card">
        <h2>Rendimentos mensais</h2>
        <div className="chart" ref={chartRef} onMouseLeave={() => setTip(null)}>
          {avgMonthly > 0 && (
            <div className="avg-line" style={{ bottom: `calc(3.4rem + (100% - 6.2rem) * ${avgMonthly / maxMonth})` }}>
              <span>média {brl(avgMonthly)}/mês</span>
            </div>
          )}
          {months.map(r => (
            <button
              key={r.key}
              className={`bar-wrap ${detail?.key === r.key ? 'selected' : ''}`}
              onClick={() => setSelectedMonth(r.key)}
              onMouseEnter={e => showTip(e.clientX, e.clientY, r.key)}
              onMouseMove={e => showTip(e.clientX, e.clientY, r.key)}
              onTouchStart={e => { const t = e.touches[0]; if (t) showTip(t.clientX, t.clientY, r.key); }}
              onFocus={e => { const b = e.currentTarget.getBoundingClientRect(); showTip(b.left + b.width / 2, b.top + 40, r.key); }}
              onBlur={() => setTip(null)}
              aria-pressed={detail?.key === r.key}
              aria-label={`${r.label}: rendimento ${brl(r.totalBrl)}, ${r.count} saques, acumulado ${brl(r.cumulative)}`}
            >
              <span className="bar-value">{brl(r.totalBrl)}</span>
              <span className="bar-area">
                <span className={`bar ${r.best ? 'best' : ''} ${r.current ? 'current' : ''}`} style={{ height: `${Math.max((r.totalBrl / maxMonth) * 100, 2)}%` }} />
              </span>
              <span className="bar-label">{r.label}{r.partial ? ' · parcial' : ''}{r.best ? ' · melhor mês' : ''}{r.current ? ' · atual' : ''}</span>
            </button>
          ))}
          {tip && tipRow && (
            <div className="chart-tooltip" role="tooltip" style={{ left: tip.left, top: tip.top }}>
              <strong>{monthTitle(tipRow.key)}</strong>
              <dl>
                <div><dt>Rendimento</dt><dd className="green">{brl(tipRow.totalBrl)}</dd></div>
                <div><dt>USDT / BTC</dt><dd>{num(tipRow.usdt)} USDT · {btc(tipRow.btcSum)}</dd></div>
                <div><dt>Saques</dt><dd>{tipRow.count}</dd></div>
                <div><dt>Média/dia</dt><dd>{brl(tipRow.days ? tipRow.totalBrl / tipRow.days : 0)}</dd></div>
                <div><dt>Acumulado</dt><dd>{brl(tipRow.cumulative)}</dd></div>
                <div><dt>Vs anterior</dt><dd>{tipRow.variation === null ? '—' : `${tipRow.variation >= 0 ? '+' : ''}${num(tipRow.variation, 1)}%`}</dd></div>
              </dl>
            </div>
          )}
        </div>
        {detail && (
          <div className="month-detail" aria-live="polite">
            <h3>{detail.label}{detail.partial ? ' (parcial)' : ''}{detail.best ? ' · melhor mês' : ''}{detail.current ? ' · mês atual' : ''}</h3>
            <dl>
              <div><dt>Rendimento</dt><dd>{brl(detail.totalBrl)}</dd></div>
              <div><dt>USDT / BTC</dt><dd>{num(detail.usdt)} USDT · {btc(detail.btcSum)}</dd></div>
              <div><dt>Saques</dt><dd>{detail.count}</dd></div>
              <div><dt>Média/dia</dt><dd>{brl(detail.days ? detail.totalBrl / detail.days : 0)}</dd></div>
              <div><dt>Acumulado</dt><dd>{brl(detail.cumulative)}</dd></div>
              <div><dt>Vs anterior</dt><dd>{detail.variation === null ? '—' : `${detail.variation >= 0 ? '+' : ''}${num(detail.variation, 1)}%`}</dd></div>
            </dl>
          </div>
        )}
        <div className="table-wrap">
          <table>
            <thead><tr><th>Mês</th><th>Saques</th><th>Rendimento</th><th>Variação</th><th>Acumulado</th></tr></thead>
            <tbody>
              {months.map(r => (
                <tr key={r.key} onClick={() => setSelectedMonth(r.key)} className={detail?.key === r.key ? 'selected' : ''}>
                  <td>{r.label}{r.partial ? ' (parcial)' : ''}</td><td>{r.count}</td><td>{brl(r.totalBrl)}</td>
                  <td>{r.variation === null ? '—' : `${r.variation >= 0 ? '+' : ''}${num(r.variation, 1)}%`}</td>
                  <td>{brl(r.cumulative)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <h2>ROI / Payback</h2>
        <div className="progress"><div style={{ width: `${Math.min(paybackPct, 100)}%` }} /></div>
        <p>{brl(receivedBrl)} recebidos de {brl(investment)} investidos ({num(paybackPct)}%). Faltam {brl(remaining)}
          {estMonthsLeft > 0 && <> — no ritmo médio de {brl(avgMonthly)}/mês, ≈ {num(estMonthsLeft, 1)} meses</>}.
          Os ganhos incluem a RTX 3070 pré-existente, o notebook e as CPUs, sem preço registrado.</p>
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Equipamentos ({data.equipment.length})</h2>
          <button className="btn" onClick={() => setEditingEq(blankEquipment())}>Novo equipamento</button>
        </div>
        <div className="grid">
          {data.equipment.map(e => (
            <article key={e.id} className="item">
              <strong>{e.name}</strong>
              <span>{e.type} · {e.algorithm} · {e.status}</span>
              <span>{e.hashrateValue !== null ? `${num(e.hashrateValue)} ${e.hashrateUnit}` : 'hashrate —'} · {e.powerWatts ?? '—'} W ({e.powerSource === 'measured' ? 'medido' : 'TDP estimado'})</span>
              <span>{e.priceBrl !== null ? `${brl(e.priceBrl)}${e.installmentsCount ? ` em ${e.installmentsCount}x ${brl(e.installmentValueBrl ?? 0)}` : ''} · ${fmtDate(e.acquiredDate)}` : 'preço não registrado'}</span>
              {e.notes && <small>{e.notes}</small>}
              <div className="actions">
                <button onClick={() => setEditingEq(e)}>Editar</button>
                <button className="danger" onClick={() => confirm(`Excluir ${e.name}?`) && setData(d => ({ ...d, equipment: d.equipment.filter(x => x.id !== e.id) }))}>Excluir</button>
              </div>
            </article>
          ))}
        </div>
        {editingEq && <EquipmentForm value={editingEq} onSave={saveEquipment} onCancel={() => setEditingEq(null)} />}
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Saques Kryptex ({data.payouts.length})</h2>
          <button className="btn" onClick={() => setEditingPay(blankPayout())}>Novo saque</button>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Data</th><th>Código</th><th>Recebido</th><th>BTC</th><th>Dólar PTAX</th><th>Valor R$</th><th></th></tr></thead>
            <tbody>
              {[...data.payouts].sort((a, b) => b.payoutDate.localeCompare(a.payoutDate)).map(p => (
                <tr key={p.id}>
                  <td>{fmtDate(p.payoutDate)}</td><td>{p.code}<br /><small>{p.method}</small></td>
                  <td>{num(p.receivedUsdt)} USDT</td><td>{p.btcAmount !== null ? btc(p.btcAmount) : '—'}</td>
                  <td>{p.usdBrl ? `R$ ${num(p.usdBrl, 4)}` : '—'}<br /><small>{fmtDate(p.usdBrlDate)}</small></td>
                  <td className="green">{brl(payoutBrl(p))}</td>
                  <td><div className="actions">
                    <button onClick={() => setEditingPay(p)}>Editar</button>
                    <button className="danger" onClick={() => confirm('Excluir este saque?') && setData(d => ({ ...d, payouts: d.payouts.filter(x => x.id !== p.id) }))}>Excluir</button>
                  </div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editingPay && <PayoutForm value={editingPay} onSave={savePayout} onCancel={() => setEditingPay(null)} />}
      </section>

      <section className="grid two">
        <div className="card">
          <h2>Saldo Kryptex</h2>
          <p>Total {btc(data.balance.totalBtc)} (≈ {brl(balanceBrl)})<br />
            Disponível {btc(data.balance.availableBtc)} · Pendente {btc(data.balance.pendingBtc)}<br />
            All-time {btc(data.balance.allTimeBtc)} · BTC {brl(data.balance.btcBrlQuote)} · foto de {fmtDate(data.balance.snapshotAt)}</p>
          <BalanceForm data={data} setData={setData} />
        </div>
        <div className="card">
          <h2>Energia / kWh</h2>
          <p>Potência total {totalWatts} W (GPUs medidas na Kryptex; CPUs por TDP estimado, sem o restante dos computadores e perdas da fonte).
            Consumo ≈ {num(monthlyKwh)} kWh/mês a {data.energy.hoursPerDay}h/dia. Custo atual {brl(energyCost)}.</p>
          <EnergyForm data={data} setData={setData} />
        </div>
      </section>

      <section className="card">
        <h2>Simulador de novo equipamento</h2>
        <div className="form inline">
          <label>Preço (R$)<input type="number" value={sim.price} onChange={e => setSim({ ...sim, price: Number(e.target.value) })} /></label>
          <label>Rendimento esperado (R$/mês)<input type="number" value={sim.monthlyRevenue} onChange={e => setSim({ ...sim, monthlyRevenue: Number(e.target.value) })} /></label>
          <label>Potência (W)<input type="number" value={sim.powerWatts} onChange={e => setSim({ ...sim, powerWatts: Number(e.target.value) })} /></label>
        </div>
        <p>Consumo ≈ {num(simKwh)} kWh/mês · energia {brl(simEnergy)}/mês · líquido <strong className="green">{brl(simNet)}/mês</strong>
          {simPayback > 0 && <> · payback ≈ <strong>{num(simPayback, 1)} meses</strong> · ROI anual ≈ {num((simNet * 12 / sim.price) * 100, 1)}%</>}.</p>
      </section>

      <footer>
        <p>RigVault · Secure your hash. Maximize your yield. · Dados salvos neste navegador (localStorage).</p>
        <button onClick={() => confirm('Restaurar os dados iniciais de 13/12/2026? Suas edições neste navegador serão apagadas.') && setData(structuredClone(seedData))}>
          Restaurar dados iniciais
        </button>
      </footer>
    </div>
  );
}

const blankEquipment = (): Equipment => ({
  id: 0, name: '', type: 'GPU', acquiredDate: null, priceBrl: null, installmentsCount: null,
  installmentValueBrl: null, algorithm: '', hashrateValue: null, hashrateUnit: 'TH/s',
  powerWatts: null, powerSource: 'measured', status: 'minerando', notes: '',
});
const blankPayout = (): Payout => ({
  id: 0, payoutDate: new Date().toISOString().slice(0, 10), code: '', method: 'USDT BEP20',
  receivedUsdt: 0, feeUsdt: 0.5, btcAmount: null, btcPriceUsd: null, usdBrl: null, usdBrlDate: null, notes: '',
});

const optNum = (v: string) => (v === '' ? null : Number(v));

function EquipmentForm({ value, onSave, onCancel }: { value: Equipment; onSave: (e: Equipment) => void; onCancel: () => void }) {
  const [f, setF] = useState(value);
  return (
    <form className="form" onSubmit={e => { e.preventDefault(); onSave(f); }}>
      <h3>{f.id ? 'Editar equipamento' : 'Novo equipamento'}</h3>
      <label>Nome<input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Tipo<select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option>GPU</option><option>CPU</option><option>Outro</option></select></label>
      <label>Data de chegada<input type="date" value={f.acquiredDate ?? ''} onChange={e => setF({ ...f, acquiredDate: e.target.value || null })} /></label>
      <label>Preço (R$)<input type="number" step="0.01" value={f.priceBrl ?? ''} onChange={e => setF({ ...f, priceBrl: optNum(e.target.value) })} /></label>
      <label>Parcelas<input type="number" value={f.installmentsCount ?? ''} onChange={e => setF({ ...f, installmentsCount: optNum(e.target.value) })} /></label>
      <label>Valor da parcela (R$)<input type="number" step="0.01" value={f.installmentValueBrl ?? ''} onChange={e => setF({ ...f, installmentValueBrl: optNum(e.target.value) })} /></label>
      <label>Algoritmo<input value={f.algorithm} onChange={e => setF({ ...f, algorithm: e.target.value })} /></label>
      <label>Hashrate<input type="number" step="0.01" value={f.hashrateValue ?? ''} onChange={e => setF({ ...f, hashrateValue: optNum(e.target.value) })} /></label>
      <label>Unidade<input value={f.hashrateUnit} onChange={e => setF({ ...f, hashrateUnit: e.target.value })} /></label>
      <label>Potência (W)<input type="number" value={f.powerWatts ?? ''} onChange={e => setF({ ...f, powerWatts: optNum(e.target.value) })} /></label>
      <label>Fonte da potência<select value={f.powerSource} onChange={e => setF({ ...f, powerSource: e.target.value as Equipment['powerSource'] })}><option value="measured">Medido</option><option value="tdp">TDP estimado</option></select></label>
      <label>Status<input value={f.status} onChange={e => setF({ ...f, status: e.target.value })} /></label>
      <label className="wide">Observações<textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
      <div className="actions"><button className="btn" type="submit">Salvar</button><button type="button" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}

function PayoutForm({ value, onSave, onCancel }: { value: Payout; onSave: (p: Payout) => void; onCancel: () => void }) {
  const [f, setF] = useState(value);
  return (
    <form className="form" onSubmit={e => { e.preventDefault(); onSave(f); }}>
      <h3>{f.id ? 'Editar saque' : 'Novo saque'}</h3>
      <label>Data<input type="date" required value={f.payoutDate} onChange={e => setF({ ...f, payoutDate: e.target.value })} /></label>
      <label>Código<input value={f.code} onChange={e => setF({ ...f, code: e.target.value })} /></label>
      <label>Método<input value={f.method} onChange={e => setF({ ...f, method: e.target.value })} /></label>
      <label>Recebido (USDT)<input type="number" step="0.01" required value={f.receivedUsdt} onChange={e => setF({ ...f, receivedUsdt: Number(e.target.value) })} /></label>
      <label>Taxa (USDT)<input type="number" step="0.01" value={f.feeUsdt ?? ''} onChange={e => setF({ ...f, feeUsdt: optNum(e.target.value) })} /></label>
      <label>Quantidade BTC<input type="number" step="0.00000001" value={f.btcAmount ?? ''} onChange={e => setF({ ...f, btcAmount: optNum(e.target.value) })} /></label>
      <label>BTC fechamento (US$)<input type="number" step="0.01" value={f.btcPriceUsd ?? ''} onChange={e => setF({ ...f, btcPriceUsd: optNum(e.target.value) })} /></label>
      <label>Dólar PTAX (R$)<input type="number" step="0.0001" value={f.usdBrl ?? ''} onChange={e => setF({ ...f, usdBrl: optNum(e.target.value) })} /></label>
      <label>Data PTAX<input type="date" value={f.usdBrlDate ?? ''} onChange={e => setF({ ...f, usdBrlDate: e.target.value || null })} /></label>
      <p className="wide">Valor em reais: <strong className="green">{brl(payoutBrl(f))}</strong> (USDT recebido × PTAX da data)</p>
      <div className="actions"><button className="btn" type="submit">Salvar</button><button type="button" onClick={onCancel}>Cancelar</button></div>
    </form>
  );
}

function BalanceForm({ data, setData }: { data: RigVaultData; setData: (fn: (d: RigVaultData) => RigVaultData) => void }) {
  const b = data.balance;
  const set = (patch: Partial<typeof b>) => setData(d => ({ ...d, balance: { ...d.balance, ...patch } }));
  return (
    <div className="form inline">
      <label>Total (BTC)<input type="number" step="0.00000001" value={b.totalBtc} onChange={e => set({ totalBtc: Number(e.target.value) })} /></label>
      <label>Disponível (BTC)<input type="number" step="0.00000001" value={b.availableBtc} onChange={e => set({ availableBtc: Number(e.target.value) })} /></label>
      <label>Pendente (BTC)<input type="number" step="0.00000001" value={b.pendingBtc} onChange={e => set({ pendingBtc: Number(e.target.value) })} /></label>
      <label>All-time (BTC)<input type="number" step="0.00000001" value={b.allTimeBtc} onChange={e => set({ allTimeBtc: Number(e.target.value) })} /></label>
      <label>Cotação BTC (R$)<input type="number" step="0.01" value={b.btcBrlQuote} onChange={e => set({ btcBrlQuote: Number(e.target.value) })} /></label>
    </div>
  );
}

function EnergyForm({ data, setData }: { data: RigVaultData; setData: (fn: (d: RigVaultData) => RigVaultData) => void }) {
  const en = data.energy;
  const set = (patch: Partial<typeof en>) => setData(d => ({ ...d, energy: { ...d.energy, ...patch } }));
  return (
    <div className="form inline">
      <label>Tarifa (R$/kWh)<input type="number" step="0.0001" value={en.tariffBrlKwh} onChange={e => set({ tariffBrlKwh: Number(e.target.value) })} /></label>
      <label>Horas por dia<input type="number" step="0.5" min="0" max="24" value={en.hoursPerDay} onChange={e => set({ hoursPerDay: Number(e.target.value) })} /></label>
      <label>Consumo mensal medido (kWh, 0 = estimar)<input type="number" step="0.01" value={en.monthlyKwh} onChange={e => set({ monthlyKwh: Number(e.target.value) })} /></label>
    </div>
  );
}
