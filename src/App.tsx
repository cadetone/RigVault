import { useEffect, useMemo, useRef, useState } from 'react';
import { seedData, type EnergyMonth, type Equipment, type Payout, type RigVaultData } from './data';

const STORAGE_KEY = 'rigvault-v2';

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brl0 = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const num = (v: number, d = 2) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const btcFmt = (v: number) => `${v.toLocaleString('pt-BR', { minimumFractionDigits: 8, maximumFractionDigits: 8 })} BTC`;
const fmtDate = (iso: string | null) => {
  if (!iso) return '—';
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};
const fmtDateTime = (iso: string) => {
  const d = new Date(iso);
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MONTHS_LONG = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const monthLabel = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS_SHORT[m - 1]}/${String(y).slice(2)}`;
};
const monthTitle = (key: string) => {
  const [y, m] = key.split('-').map(Number);
  return `${MONTHS_LONG[m - 1]} de ${y}`;
};
const payoutBrl = (p: Payout) => (p.usdBrl ? p.receivedUsdt * p.usdBrl : 0);
const optNum = (v: string) => (v === '' ? null : Number(v));

// PTAX de venda do fechamento oficial do Banco Central (API pública Olinda, sem chave).
// Busca os 10 dias até a data pedida e pega o último boletim publicado (dia útil).
async function fetchPtaxVenda(end: Date): Promise<{ value: number; date: string } | null> {
  const fmt = (d: Date) =>
    `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}-${d.getFullYear()}`;
  const start = new Date(end.getTime() - 10 * 86400000);
  const url = 'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/'
    + 'CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)'
    + `?@dataInicial='${fmt(start)}'&@dataFinalCotacao='${fmt(end)}'`
    + '&$top=1&$orderby=dataHoraCotacao desc&$format=json';
  const res = await fetch(url);
  if (!res.ok) return null;
  const json = await res.json();
  const row = json?.value?.[0];
  const value = Number(row?.cotacaoVenda);
  const date = String(row?.dataHoraCotacao ?? '').slice(0, 10);
  if (!Number.isFinite(value) || value <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return { value, date };
}


// Parâmetro Pearl (PRL) do WhatToMine (coins.json público, sem chave/token):
// base de cálculo do simulador. A resposta não traz Access-Control-Allow-Origin,
// então no navegador a busca direta pode cair em CORS; nesse caso usamos o
// último parâmetro registrado, sempre rotulado.
const PEARL_SOURCE_URL = 'https://whattomine.com/coins/469-prl-pearl';
const PEARL_API_URL = 'https://whattomine.com/coins.json';
const PEARL_STORAGE_KEY = 'rigvault-whattomine-prl-v1';
// estimated_rewards do WhatToMine refere-se ao hashrate padrão da calculadora
// da Pearl: 207 TH/s. A produção escala linearmente a partir dele.
const PEARL_BASE_HASHRATE_TH = 207;

interface PearlParam {
  exchangeRateBtc: number;
  difficulty: number;
  nethashPh: number;
  blockTimeSec: number;
  blockReward: number;
  estimatedRewards: number;
  estimatedRewards24: number | null;
  btcRevenue: number | null;
  fetchedAt: string;
}

// Último parâmetro registrado em 13/12/2026 (~19h20), lido do coins.json do WhatToMine.
const PEARL_FALLBACK: PearlParam = {
  exchangeRateBtc: 0.00003364,
  difficulty: 67888583,
  nethashPh: 101105.49,
  blockTimeSec: 189,
  blockReward: 2097.57,
  estimatedRewards: 1.8650,
  estimatedRewards24: 1.8734,
  btcRevenue: 0.00006274,
  fetchedAt: '2026-12-13T19:20:00-03:00',
};

function loadPearlParam(): PearlParam {
  try {
    const raw = localStorage.getItem(PEARL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PearlParam;
      if (parsed && parsed.exchangeRateBtc > 0 && parsed.estimatedRewards > 0 && parsed.fetchedAt) return parsed;
    }
  } catch { /* usa o registrado */ }
  return PEARL_FALLBACK;
}

async function fetchPearlParam(): Promise<PearlParam | null> {
  const res = await fetch(PEARL_API_URL, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  const json = await res.json();
  const coins = (json?.coins ?? {}) as Record<string, Record<string, unknown>>;
  const coin = coins.Pearl ?? Object.values(coins).find(c => Number(c?.id) === 469 || c?.tag === 'PRL');
  if (!coin) return null;
  const exchangeRateBtc = Number(coin.exchange_rate);
  const difficulty = Number(coin.difficulty);
  const nethashPh = Number(coin.nethash) / 1e15;
  const blockTimeSec = Number(coin.block_time);
  const blockReward = Number(coin.block_reward);
  const estimatedRewards = Number(coin.estimated_rewards);
  const estimatedRewards24 = Number(coin.estimated_rewards24);
  const btcRevenue = Number(coin.btc_revenue);
  if (!(exchangeRateBtc > 0) || !(estimatedRewards > 0) || !(difficulty > 0) || !(nethashPh > 0)) return null;
  return {
    exchangeRateBtc,
    difficulty,
    nethashPh,
    blockTimeSec: blockTimeSec > 0 ? blockTimeSec : PEARL_FALLBACK.blockTimeSec,
    blockReward: blockReward > 0 ? blockReward : PEARL_FALLBACK.blockReward,
    estimatedRewards,
    estimatedRewards24: estimatedRewards24 > 0 ? estimatedRewards24 : null,
    btcRevenue: btcRevenue > 0 ? btcRevenue : null,
    fetchedAt: new Date().toISOString(),
  };
}

function loadData(): RigVaultData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as RigVaultData;
      if (parsed && Array.isArray(parsed.equipment) && parsed.quotes) return parsed;
    }
  } catch { /* usa seed */ }
  return structuredClone(seedData);
}

interface MonthRow {
  key: string; label: string; totalBrl: number; usdt: number; btcSum: number;
  count: number; cumulative: number; variation: number | null;
  partial: boolean; current: boolean; best: boolean; days: number; daysInMonth: number;
}

export default function App() {
  const [data, setData] = useState<RigVaultData>(loadData);
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const [tip, setTip] = useState<{ key: string; left: number; top: number } | null>(null);
  const [accTip, setAccTip] = useState<{ idx: number; left: number; top: number } | null>(null);
  const [editingEq, setEditingEq] = useState<Equipment | null>(null);
  const [editingPay, setEditingPay] = useState<Payout | null>(null);
  const [editingEnergyMonth, setEditingEnergyMonth] = useState<EnergyMonth | null>(null);
  const [showPayouts, setShowPayouts] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ label: string; action: () => void } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [ptaxFallback, setPtaxFallback] = useState(false);
  const [pearl, setPearl] = useState<PearlParam>(loadPearlParam);
  const [pearlLive, setPearlLive] = useState(false);
  const [pearlLoading, setPearlLoading] = useState(false);
  const [simDailyManual, setSimDailyManual] = useState(false);
  const [sim, setSim] = useState({
    price: '', hashrate: '', hashrateUnit: 'TH/s',
    payment: 'parcelado' as 'vista' | 'parcelado', installments: '10', installmentValue: '',
    dailyUsdt: '', dailyBrl: '', dollar: '', extraWatts: '', tariff: '',
  });
  const chartRef = useRef<HTMLDivElement>(null);
  const accRef = useRef<HTMLDivElement>(null);

  useEffect(() => { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); }, [data]);

  // ---------- cálculos (mesmos critérios do RigVault do Muse) ----------
  const sortedPayouts = useMemo(
    () => [...data.payouts].sort((a, b) => a.payoutDate.localeCompare(b.payoutDate) || a.id - b.id),
    [data.payouts],
  );
  const investment = data.equipment.reduce((s, e) => s + (e.priceBrl ?? 0), 0);
  const noCostCount = data.equipment.filter(e => e.priceBrl === null).length;
  const receivedBrl = sortedPayouts.reduce((s, p) => s + payoutBrl(p), 0);
  const receivedUsdt = sortedPayouts.reduce((s, p) => s + p.receivedUsdt, 0);
  const receivedBtc = sortedPayouts.reduce((s, p) => s + (p.btcAmount ?? 0), 0);
  const feesUsdt = sortedPayouts.reduce((s, p) => s + (p.feeUsdt ?? 0), 0);
  const energyPeriodCost = data.energyMonths.reduce((s, m) => s + m.kwh * m.tariffBrlKwh, 0);
  const receivedNet = receivedBrl - energyPeriodCost;
  const balanceBrl = data.balance.totalBtc * data.balance.btcBrlQuote;
  const paybackPct = investment > 0 ? (receivedNet / investment) * 100 : 0;
  const paybackWithBalancePct = investment > 0 ? ((receivedNet + balanceBrl) / investment) * 100 : 0;
  const remaining = Math.max(investment - receivedNet, 0);
  const totalEconomic = receivedNet + balanceBrl;
  const remainingEconomic = Math.max(investment - totalEconomic, 0);

  // Ritmo médio: bruto total ÷ dias entre o 1º e o último saque × 30,44
  const rhythmDays = sortedPayouts.length > 1
    ? Math.max(1, Math.round((new Date(sortedPayouts[sortedPayouts.length - 1].payoutDate).getTime()
      - new Date(sortedPayouts[0].payoutDate).getTime()) / 86400000))
    : 0;
  const rhythmMonthly = rhythmDays > 0 ? (receivedBrl / rhythmDays) * 30.44 : 0;
  const forecastMonths = rhythmMonthly > 0 ? remaining / rhythmMonthly : 0;
  const forecastDate = forecastMonths > 0
    ? new Date(Date.now() + forecastMonths * 30.44 * 86400000)
      .toLocaleDateString('pt-BR', { month: 'short', year: 'numeric' }).replace('.', '')
    : '';

  const active = data.equipment.filter(e => e.status === 'minerando');
  const totalWatts = active.reduce((s, e) => s + (e.powerWatts ?? 0), 0);
  const measuredWatts = active.filter(e => e.powerSource === 'measured').reduce((s, e) => s + (e.powerWatts ?? 0), 0);
  const tdpWatts = totalWatts - measuredWatts;
  const hours = data.energy.hoursPerDay;
  const kwhDay = (totalWatts * hours) / 1000;
  const kwhMonth = kwhDay * 30;
  const kwhYear = kwhDay * 365;
  const energyMonthlyCost = kwhMonth * data.energy.tariffBrlKwh;
  const rhythmNetMonthly = rhythmMonthly - (data.energy.monthlyKwh > 0
    ? data.energy.monthlyKwh * data.energy.tariffBrlKwh
    : energyMonthlyCost);
  const installmentsMonthly = data.equipment.reduce((s, e) => s + (e.installmentValueBrl ?? 0), 0);
  const roiPct = paybackPct - 100;

  const months = useMemo<MonthRow[]>(() => {
    if (sortedPayouts.length === 0) return [];
    const firstKey = sortedPayouts[0].payoutDate.slice(0, 7);
    const firstDay = Number(sortedPayouts[0].payoutDate.slice(8, 10));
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
      const list = sortedPayouts.filter(p => p.payoutDate.startsWith(key));
      const total = list.reduce((s, p) => s + payoutBrl(p), 0);
      cumulative += total;
      const [yy, mm] = key.split('-').map(Number);
      const daysInMonth = new Date(yy, mm, 0).getDate();
      const current = key === currentKey;
      const partial = current || (i === 0 && firstDay > 1);
      const days = current ? now.getDate() : daysInMonth;
      return {
        key, label: monthLabel(key), totalBrl: total,
        usdt: list.reduce((s, p) => s + p.receivedUsdt, 0),
        btcSum: list.reduce((s, p) => s + (p.btcAmount ?? 0), 0),
        count: list.length, cumulative, variation: null as number | null,
        partial, current, best: false, days, daysInMonth,
      };
    });
    rows.forEach((r, i) => {
      if (i > 0 && rows[i - 1].totalBrl > 0) {
        r.variation = ((r.totalBrl - rows[i - 1].totalBrl) / rows[i - 1].totalBrl) * 100;
      }
    });
    const best = rows.reduce((a, r) => (r.totalBrl > (a?.totalBrl ?? -1) ? r : a), rows[0]);
    if (best && best.totalBrl > 0) best.best = true;
    return rows;
  }, [sortedPayouts]);

  const chartMonths = months.slice(-12);
  const bestMonth = months.find(r => r.best);
  const completeMonths = months.filter(r => !r.current && !r.partial);
  const avgCompleteMonth = completeMonths.length
    ? completeMonths.reduce((s, r) => s + r.totalBrl, 0) / completeMonths.length : 0;
  const currentMonth = months.find(r => r.current);
  const detail = months.find(r => r.key === selectedMonth) ?? bestMonth ?? months[months.length - 1];
  const tipRow = tip ? months.find(r => r.key === tip.key) : undefined;
  const maxBar = Math.max(...chartMonths.map(r => r.totalBrl), 0);
  const chartDomain = Math.max(maxBar, rhythmMonthly) * 1.22 || 1;
  const yTicks = [0, chartDomain / 3.8, (chartDomain / 3.8) * 2, chartDomain]
    .map(v => Math.round(v / 100) * 100 === 0 && v > 0 ? Math.round(v) : Math.round(v / 100) * 100);
  yTicks[3] = Math.round(chartDomain);

  const accumulated = useMemo(() => {
    let acc = 0;
    return sortedPayouts.map(p => { acc += payoutBrl(p); return { payout: p, acc }; });
  }, [sortedPayouts]);
  const accDomain = Math.max(investment, receivedBrl) * 1.08 || 1;

  const hashPills = useMemo(() => {
    const map = new Map<string, { value: number; unit: string }>();
    active.forEach(e => {
      if (e.hashrateValue === null) return;
      const cur = map.get(e.algorithm) ?? { value: 0, unit: e.hashrateUnit };
      cur.value += e.hashrateValue;
      map.set(e.algorithm, cur);
    });
    return [...map.entries()];
  }, [data.equipment]);

  const avgUsdtPerEquipment = active.length && rhythmDays > 0
    ? (receivedUsdt / rhythmDays * 30.44) / active.length : 0;
  const simPrice = sim.price === '' ? null : Number(sim.price);
  const simDollar = sim.dollar === '' ? data.quotes.usdBrl : Number(sim.dollar);
  const simHashrate = sim.hashrate === '' ? null : Math.max(Number(sim.hashrate) || 0, 0);
  // Parâmetro Pearl (PRL) do WhatToMine: estimated_rewards é a produção estimada
  // para o hashrate padrão de 207 TH/s; a produção por TH/s/dia é a divisão direta.
  // Preço derivado: exchange_rate (BTC) × BTC em US$ do app; R$ pela PTAX/dólar informado.
  const pearlPerThDay = pearl.estimatedRewards / PEARL_BASE_HASHRATE_TH;
  const pearlPer100ThDay = pearlPerThDay * 100;
  const pearlPriceUsd = pearl.exchangeRateBtc * data.quotes.btcUsd;
  const pearlPriceBrl = pearlPriceUsd * data.quotes.usdBrl;
  const simHashrateTh = simHashrate === null ? null
    : simHashrate * ({ 'TH/s': 1, 'GH/s': 0.001, 'MH/s': 0.000001, 'kH/s': 0.000000001 } as Record<string, number>)[sim.hashrateUnit];
  const pearlDailyPrl = simHashrateTh !== null ? simHashrateTh * pearlPerThDay : null;
  const pearlDailyUsdt = pearlDailyPrl !== null ? pearlDailyPrl * pearlPriceUsd : null;
  const pearlDailyBrl = pearlDailyUsdt !== null ? pearlDailyUsdt * simDollar : null;
  // Rendimento por dia: com hashrate informado, o parâmetro PRL preenche USDT/dia e R$/dia;
  // edição manual sobrescreve até recalcular. Sem hashrate, média diária por equipamento ativo.
  // O mês é automático: dia × 30,44.
  const simDailyUsdt = simDailyManual && sim.dailyUsdt !== ''
    ? Math.max(Number(sim.dailyUsdt) || 0, 0)
    : simDailyManual && sim.dailyBrl !== '' && simDollar > 0
      ? Math.max(Number(sim.dailyBrl) || 0, 0) / simDollar
      : pearlDailyUsdt !== null
        ? pearlDailyUsdt
        : avgUsdtPerEquipment / 30.44;
  const simDailyBrl = simDailyManual && sim.dailyBrl !== '' && sim.dailyUsdt === ''
    ? Math.max(Number(sim.dailyBrl) || 0, 0)
    : simDailyUsdt * simDollar;
  const simUsdt = simDailyUsdt * 30.44;
  const simInstallments = Math.max(1, Math.round(Number(sim.installments) || 10));
  const simInstallmentAuto = simPrice !== null ? simPrice / simInstallments : 0;
  const simInstallment = sim.installmentValue === ''
    ? simInstallmentAuto
    : Math.max(Number(sim.installmentValue) || 0, 0);
  const simWatts = sim.extraWatts === '' ? 0 : Number(sim.extraWatts);
  const simTariff = sim.tariff === '' ? data.energy.tariffBrlKwh : Number(sim.tariff);
  const simGross = simUsdt * simDollar;
  const simEnergyCost = (simWatts * hours / 1000) * 30 * simTariff;
  const simNet = simGross - simEnergyCost;
  const simPayback = simPrice !== null && simNet > 0 ? simPrice / simNet : null;

  const showTip = (clientX: number, clientY: number, key: string) => {
    const chart = chartRef.current;
    if (!chart) return;
    const rect = chart.getBoundingClientRect();
    const tipW = Math.min(276, rect.width - 8);
    const tipH = 196;
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let left = x + 44;
    if (left + tipW > rect.width - 4) left = x - tipW - 16;
    left = Math.max(4, Math.min(left, rect.width - tipW - 4));
    let top = y + 20;
    if (top + tipH > rect.height - 4) top = y - tipH - 12;
    top = Math.max(4, Math.min(top, Math.max(rect.height - tipH - 4, 4)));
    setTip({ key, left, top });
  };

  const refreshPearl = async () => {
    setPearlLoading(true);
    try {
      const param = await fetchPearlParam();
      if (param) {
        setPearl(param);
        setPearlLive(true);
        try { localStorage.setItem(PEARL_STORAGE_KEY, JSON.stringify(param)); } catch { /* segue sem salvar */ }
      } else {
        setPearlLive(false);
      }
    } catch {
      // CORS/rede: mantém o último parâmetro registrado, rotulado na tela.
      setPearlLive(false);
    } finally {
      setPearlLoading(false);
    }
  };

  const refreshQuotes = async () => {
    setRefreshing(true);
    void refreshPearl();
    const [btcRes, ptaxRes] = await Promise.allSettled([
      fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_change=true').then(r => r.json()),
      fetchPtaxVenda(new Date()),
    ]);
    const ptax = ptaxRes.status === 'fulfilled' ? ptaxRes.value : null;
    // Sem resposta da API do BCB, mantém o último fechamento registrado e rotula como fallback.
    setPtaxFallback(!ptax);
    setData(d => {
      const q = { ...d.quotes, updatedAt: new Date().toISOString() };
      if (btcRes.status === 'fulfilled' && btcRes.value?.bitcoin?.usd) {
        q.btcUsd = btcRes.value.bitcoin.usd;
        q.btcChangePct = btcRes.value.bitcoin.usd_24h_change ?? q.btcChangePct;
      }
      if (ptax) {
        q.usdBrl = ptax.value;
        q.usdBrlDate = ptax.date;
        q.usdBrlSource = 'bcb';
      } else if (!q.usdBrlSource) {
        q.usdBrlSource = 'registrado';
      }
      return { ...d, quotes: q };
    });
    setRefreshing(false);
  };

  // Atualiza as cotações ao abrir, para nunca mostrar o fechamento congelado do seed/localStorage.
  useEffect(() => { void refreshQuotes(); }, []);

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
  const saveEnergyMonth = (m: EnergyMonth) => {
    setData(d => ({
      ...d,
      energyMonths: m.id
        ? d.energyMonths.map(x => (x.id === m.id ? m : x))
        : [...d.energyMonths, { ...m, id: Math.max(0, ...d.energyMonths.map(x => x.id)) + 1 }],
    }));
    setEditingEnergyMonth(null);
  };

  const btcBrlNow = data.quotes.btcUsd * data.quotes.usdBrl;
  const arrivals = data.equipment.filter(e => e.acquiredDate && e.priceBrl !== null);

  return (
    <div className="app">
      <header className="hero">
        <img src="/logo-rigvault.png" alt="Logo RigVault — escudo RV" className="logo" />
        <div className="hero-text">
          <h1><span className="rig">Rig</span><span className="vault">Vault</span></h1>
          <p className="slogan">Sua operação blindada, <strong>seus lucros no controle.</strong></p>
        </div>
        <button className="btn-outline" onClick={refreshQuotes} disabled={refreshing}>
          <span className={refreshing ? 'spin' : ''}>↻</span> {refreshing ? 'Atualizando…' : 'Atualizar'}
        </button>
      </header>

      <section className="quotes">
        <div className="card quote">
          <span>BTC AGORA</span>
          <strong className="mono">US$ {num(data.quotes.btcUsd, 0)}</strong>
          <small className={data.quotes.btcChangePct >= 0 ? 'green' : 'red'}>
            {data.quotes.btcChangePct >= 0 ? '▲ +' : '▼ '}{num(data.quotes.btcChangePct)}%
          </small>
        </div>
        <div className="card quote">
          <span>DÓLAR PTAX · VENDA</span>
          <strong className="mono">R$ {num(data.quotes.usdBrl, 4)}</strong>
          <small>
            {ptaxFallback || data.quotes.usdBrlSource !== 'bcb'
              ? `último fechamento registrado · ${fmtDate(data.quotes.usdBrlDate)}`
              : `fechamento BCB · ${fmtDate(data.quotes.usdBrlDate)}`}
          </small>
        </div>
        <div className="card quote">
          <span>BTC EM REAIS</span>
          <strong className="mono">{brl0(btcBrlNow)}</strong>
          <small>BTC × PTAX venda · atualizado {fmtTime(data.quotes.updatedAt)}</small>
        </div>
      </section>

      <section className="card">
        <h2>💼 Payback do investimento</h2>
        <div className="payback-hero">
          <strong className="mono green">{num(paybackPct)}%</strong>
          <p>recuperado só com saques (líquido de energia) · <strong className="mono">{num(paybackWithBalancePct)}%</strong> incluindo o saldo atual na Kryptex</p>
        </div>
        <div className="progress"><div style={{ width: `${Math.min(Math.max(paybackPct, 0), 100)}%` }} /></div>
        <div className="figures">
          <Figure label="Já sacado (realizado, líquido)" value={brl(receivedNet)} sub={`bruto ${brl(receivedBrl)} − energia ${brl(energyPeriodCost)}`} />
          <Figure label="Investido" value={brl(investment)} sub="só equipamentos com custo cadastrado" />
          <Figure label="Falta recuperar (só saques)" value={brl(remaining)} />
          <Figure label="Saldo na Kryptex (não realizado)" value={brl(balanceBrl)} sub="ainda sujeito à cotação do BTC" />
          <Figure label="Total econômico (saques + saldo)" value={brl(totalEconomic)} sub={`faltam ${brl(remainingEconomic)} nessa visão`} />
          <Figure label="Previsão de payback" value={forecastMonths > 0 ? `~${num(forecastMonths)} meses` : '—'} sub={forecastDate ? `por volta de ${forecastDate}` : undefined} />
        </div>
        {noCostCount > 0 && (
          <p className="alert">⚠ O investimento não inclui {noCostCount} equipamentos sem custo cadastrado (a 3070 que você já tinha e os processadores). Edite cada um e informe o custo para o ROI ficar completo.</p>
        )}
      </section>

      <section className="kpis">
        <Kpi label="Total sacado" value={`${num(receivedUsdt)} USDT`} sub={`${data.payouts.length} saques`} />
        <Kpi label="BTC minerado (saques)" value={btcFmt(receivedBtc)} sub={`taxas pagas: ${num(feesUsdt)} USDT`} />
        <Kpi label="Resultado bruto (saques)" value={brl(receivedBrl)} sub="convertido pelo dólar de cada saque" />
        <Kpi label="Energia no período" value={brl(energyPeriodCost)} sub={energyPeriodCost === 0 ? 'custo atual zerado' : 'meses registrados'} />
        <Kpi label="Consumo estimado" value={`${num(kwhMonth)} kWh/mês`} sub={`${num(kwhDay, 3)} kWh/dia · ${num(kwhYear)} kWh/ano · ${num(hours)}h/dia · estimativa (medido + TDP)`} />
        <Kpi label="Potência dos componentes" value={`${totalWatts} W`} sub={`${measuredWatts} W medidos + ${tdpWatts} W de TDP estimado · custo estimado ${brl(energyMonthlyCost)}/mês`} />
        <Kpi label="Projeção mensal líquida" value={brl(rhythmNetMonthly)} sub={`bruto ${brl(rhythmMonthly)}/mês · média de ${rhythmDays} dias`} green />
        <Kpi label="ROI líquido até agora" value={`${num(roiPct)}%`} sub={`parcelas dos equipamentos: ${brl(installmentsMonthly)}/mês`} />
      </section>

      <section className="card">
        <h2>Rendimentos mensais</h2>
        <p className="section-sub">Saques de cada mês convertidos pelo dólar PTAX do dia de cada saque (bruto, antes da energia). Passe o mouse sobre uma barra para ver os dados do mês; clique ou toque para fixar o detalhe abaixo.</p>
        <div className="mini-cards">
          <div className="mini best">
            <span>🏆 Melhor mês</span>
            <strong className="mono">{bestMonth ? brl(bestMonth.totalBrl) : '—'}</strong>
            <small>{bestMonth?.label}</small>
          </div>
          <div className="mini">
            <span>Média / mês completo</span>
            <strong className="mono">{brl(avgCompleteMonth)}</strong>
            <small>{completeMonths.length} {completeMonths.length === 1 ? 'mês completo' : 'meses completos'} · parciais fora</small>
          </div>
          <div className="mini current">
            <span>Mês atual · parcial</span>
            <strong className="mono amber">{currentMonth ? brl(currentMonth.totalBrl) : '—'}</strong>
            <small>{currentMonth ? `${currentMonth.label} · ${currentMonth.days} dias até hoje` : ''}</small>
          </div>
        </div>
        <div className="legend">
          <span><i className="dot emerald" /> Rendimento do mês</span>
          <span><i className="dot bright" /> Melhor mês</span>
          <span><i className="dot amber-bg" /> Mês atual (parcial)</span>
          <span><i className="dash" /> Ritmo médio {brl0(rhythmMonthly)}/mês</span>
        </div>
        <div className="chart" ref={chartRef} onMouseLeave={() => setTip(null)}>
          <div className="y-axis" aria-hidden="true">
            {yTicks.map((t, i) => (
              <span key={i} style={{ bottom: `calc(2.6rem + (100% - 5.4rem) * ${t / chartDomain})` }}>
                {t === 0 ? 'R$ 0' : brl0(t)}
              </span>
            ))}
          </div>
          <div className="plot">
            {yTicks.map((t, i) => (
              <div key={i} className="grid-line" style={{ bottom: `${(t / chartDomain) * 100}%` }} />
            ))}
            {rhythmMonthly > 0 && (
              <div className="rhythm-line" style={{ bottom: `${(rhythmMonthly / chartDomain) * 100}%` }} />
            )}
            <div className="bars">
              {chartMonths.map(r => (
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
                  <span className="bar-area">
                    <span className="bar-col">
                      <span className="bar-value mono">{brl0(r.totalBrl)}</span>
                      <span
                        className={`bar ${r.best ? 'best' : ''} ${r.current ? 'current' : ''}`}
                        style={{ height: `max(${(r.totalBrl / chartDomain) * 100}%, 3px)` }}
                      />
                    </span>
                  </span>
                  <span className={`bar-label ${r.current ? 'amber' : ''}`}>
                    {r.label}
                    <small>{r.best ? 'melhor mês' : r.current ? 'atual · parcial' : r.partial ? 'parcial' : ''}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
          {tip && tipRow && (
            <div className="chart-tooltip" role="tooltip" style={{ left: tip.left, top: tip.top }}>
              <strong>{monthTitle(tipRow.key)}{tipRow.best && <em className="badge">melhor mês</em>}{tipRow.partial && <em className="badge amber-badge">parcial</em>}</strong>
              <dl>
                <div><dt>Rendimento</dt><dd className="green mono">{brl(tipRow.totalBrl)}</dd></div>
                <div><dt>USDT / BTC</dt><dd className="mono">{tipRow.count ? `${num(tipRow.usdt)} USDT / ${btcFmt(tipRow.btcSum)}` : '—'}</dd></div>
                <div><dt>Saques</dt><dd className="mono">{tipRow.count}</dd></div>
                <div><dt>Média/dia</dt><dd className="mono">{brl(tipRow.days ? tipRow.totalBrl / tipRow.days : 0)}/dia</dd></div>
                <div><dt>Acumulado</dt><dd className="mono">{brl(tipRow.cumulative)}</dd></div>
                <div><dt>Vs anterior</dt><dd className="mono">{tipRow.variation === null ? '—' : `${tipRow.variation >= 0 ? '+' : ''}${num(tipRow.variation, 1)}%`}</dd></div>
              </dl>
            </div>
          )}
        </div>
        {detail && (
          <div className="month-detail" aria-live="polite">
            <h3>{monthTitle(detail.key)}
              {detail.best && <em className="badge">melhor mês</em>}
              {detail.current && <em className="badge amber-badge">atual</em>}
              {detail.partial && <em className="badge amber-badge">parcial</em>}
            </h3>
            <dl>
              <div><dt>Rendimento</dt><dd className="mono">{brl(detail.totalBrl)}</dd></div>
              <div><dt>USDT / BTC</dt><dd className="mono">{detail.count ? `${num(detail.usdt)} USDT / ${btcFmt(detail.btcSum)}` : '—'}</dd></div>
              <div><dt>Saques</dt><dd className="mono">{detail.count}</dd></div>
              <div><dt>Média por dia ({detail.days} dias)</dt><dd className="mono">{brl(detail.days ? detail.totalBrl / detail.days : 0)}/dia</dd></div>
              <div><dt>Acumulado</dt><dd className="mono">{brl(detail.cumulative)}</dd></div>
              <div><dt>Vs mês anterior</dt><dd className="mono">{detail.variation === null ? '—' : `${detail.variation >= 0 ? '+' : ''}${num(detail.variation, 1)}%`}</dd></div>
            </dl>
            {detail.current && detail.count === 0 && (
              <p className="note">Nenhum saque registrado neste mês até agora — o saldo minerado ainda está na Kryptex.</p>
            )}
            {detail.partial && !detail.current && (
              <p className="note">Mês parcial: os registros começam em {fmtDate(sortedPayouts[0]?.payoutDate)}.</p>
            )}
          </div>
        )}
        <div className="month-list">
          {[...months].reverse().map(r => (
            <button key={r.key} className={`month-row ${detail?.key === r.key ? 'selected' : ''}`} onClick={() => setSelectedMonth(r.key)}>
              <span className="month-name">{r.label}
                {r.current && <em className="badge amber-badge">atual</em>}
                {r.partial && <em className="badge amber-badge">parcial</em>}
                {r.best && <em className="badge">melhor mês</em>}
                <small>{r.count} {r.count === 1 ? 'saque' : 'saques'}{r.count ? ` · ${num(r.usdt)} USDT · média ${num(r.days ? r.totalBrl / r.days : 0)}/dia` : ''}</small>
              </span>
              <span className={`mono ${r.best ? 'green' : ''}`}>{brl(r.totalBrl)}</span>
              <span className="mono muted">{r.variation === null ? '—' : `${r.variation >= 0 ? '+' : ''}${num(r.variation, 1)}%`}</span>
              <span className="mono muted">acum. {brl(r.cumulative)}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Recuperado bruto acumulado × investimento</h2>
        <p className="section-sub">Cada ponto é um saque convertido pelo dólar do dia, antes do custo de energia.
          {arrivals.map(e => ` ${e.name} chegou em ${fmtDate(e.acquiredDate)}.`).join('')}</p>
        <div className="acc-chart" ref={accRef} onMouseLeave={() => setAccTip(null)}>
          <svg viewBox="0 0 720 256" preserveAspectRatio="none" role="img" aria-label="Gráfico do acumulado de saques em relação ao investimento">
            <defs>
              <linearGradient id="accFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00C896" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#00C896" stopOpacity="0.03" />
              </linearGradient>
            </defs>
            {[0, 1500, 3000, accDomain].map((t, i) => {
              const y = 226 - (t / accDomain) * 200;
              return (
                <g key={i}>
                  <line x1="64" x2="712" y1={y} y2={y} stroke="#1D3A6B" strokeDasharray="4 5" />
                  <text x="58" y={y + 4} textAnchor="end" className="svg-text">{t === 0 ? 'R$ 0' : brl0(t)}</text>
                </g>
              );
            })}
            {investment > 0 && (
              <>
                <line x1="64" x2="712" y1={226 - (investment / accDomain) * 200} y2={226 - (investment / accDomain) * 200}
                  stroke="#F4B400" strokeWidth="2" strokeDasharray="7 6" />
                <text x="712" y={226 - (investment / accDomain) * 200 - 8} textAnchor="end" className="svg-text amber-text">
                  Investimento {brl(investment)}
                </text>
              </>
            )}
            {accumulated.length > 0 && (
              <>
                <polygon
                  points={`64,226 ${accumulated.map((a, i) => `${64 + (i / Math.max(accumulated.length - 1, 1)) * 648},${226 - (a.acc / accDomain) * 200}`).join(' ')} 712,226`}
                  fill="url(#accFill)"
                />
                <polyline
                  points={accumulated.map((a, i) => `${64 + (i / Math.max(accumulated.length - 1, 1)) * 648},${226 - (a.acc / accDomain) * 200}`).join(' ')}
                  fill="none" stroke="#00C896" strokeWidth="2.5"
                />
                {accumulated.map((a, i) => {
                  const x = 64 + (i / Math.max(accumulated.length - 1, 1)) * 648;
                  const y = 226 - (a.acc / accDomain) * 200;
                  return (
                    <g key={a.payout.id}>
                      <circle cx={x} cy={y} r="14" fill="transparent"
                        onTouchStart={e => {
                          const t = e.touches[0];
                          const rect = accRef.current?.getBoundingClientRect();
                          if (t && rect) setAccTip({ idx: i, left: Math.min(Math.max(t.clientX - rect.left + (accRef.current?.scrollLeft ?? 0) + 12, 4), rect.width + (accRef.current?.scrollLeft ?? 0) - 190), top: Math.max(t.clientY - rect.top - 64, 4) });
                        }}
                        onMouseEnter={e => {
                          const rect = accRef.current?.getBoundingClientRect();
                          if (rect) setAccTip({ idx: i, left: Math.min(Math.max(e.clientX - rect.left + (accRef.current?.scrollLeft ?? 0) + 12, 4), rect.width + (accRef.current?.scrollLeft ?? 0) - 190), top: Math.max(e.clientY - rect.top - 64, 4) });
                        }} />
                      <circle cx={x} cy={y} r="4.5" fill="#2EE66B" stroke="#040c1e" strokeWidth="1.5" pointerEvents="none" />
                      <text x={x} y="248" textAnchor="middle" className="svg-text">{fmtDate(a.payout.payoutDate).slice(0, 5)}</text>
                    </g>
                  );
                })}
              </>
            )}
          </svg>
          {accTip && accumulated[accTip.idx] && (
            <div className="chart-tooltip acc-tooltip" style={{ left: accTip.left, top: accTip.top }}>
              <strong>{fmtDate(accumulated[accTip.idx].payout.payoutDate)}</strong>
              <dl><div><dt>Acumulado</dt><dd className="green mono">{brl(accumulated[accTip.idx].acc)}</dd></div></dl>
            </div>
          )}
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>Saldo atual na Kryptex</h2>
            <p className="section-sub">Atualizado em {fmtDateTime(data.balance.snapshotAt)} · cotação usada: {brl(data.balance.btcBrlQuote)}/BTC</p>
          </div>
        </div>
        <div className="figures">
          <Figure label="Saldo total" value={btcFmt(data.balance.totalBtc)} sub={`≈ ${brl(balanceBrl)}`} />
          <Figure label="Disponível" value={btcFmt(data.balance.availableBtc)} sub={`≈ ${brl(data.balance.availableBtc * data.balance.btcBrlQuote)}`} />
          <Figure label="Pendente" value={btcFmt(data.balance.pendingBtc)} sub={`≈ ${brl(data.balance.pendingBtc * data.balance.btcBrlQuote)}`} />
          <Figure label="Ganhos de todos os tempos" value={btcFmt(data.balance.allTimeBtc)} sub={`≈ ${brl(data.balance.allTimeBtc * data.balance.btcBrlQuote)} · não somar aos saques`} />
        </div>
        <p className="note">Conferência: disponível + pendente = saldo total. Reconciliação: saques ({btcFmt(receivedBtc)}) + disponível = ganhos de todos os tempos; o pendente ainda está fora. Valor não realizado, sujeito à cotação do BTC.</p>
        <BalanceForm data={data} setData={setData} btcBrlNow={btcBrlNow} />
      </section>

      <section className="card">
        <div className="section-head">
          <div>
            <h2>Saques da Kryptex ({data.payouts.length})</h2>
            <p className="section-summary">{num(receivedUsdt)} USDT recebidos · {brl(receivedBrl)} no total</p>
          </div>
          <div className="actions">
            <button aria-expanded={showPayouts} onClick={() => setShowPayouts(v => !v)}>
              {showPayouts ? 'Ocultar saques' : 'Mostrar saques'}
            </button>
            {showPayouts && <button className="btn" onClick={() => setEditingPay(blankPayout())}>+ Novo saque</button>}
          </div>
        </div>
        {showPayouts && (
          <div className="payout-list">
            {[...accumulated].reverse().map(({ payout: p, acc }) => (
              <article key={p.id} className="item payout">
                <div className="payout-head">
                  <strong className="mono">{num(p.receivedUsdt)} USDT</strong>
                  <strong className="mono green">{brl(payoutBrl(p))}</strong>
                </div>
                <span className="muted">{fmtDate(p.payoutDate)} · {p.code} · {p.method}</span>
                <dl className="payout-grid">
                  <div><dt>BTC do saque</dt><dd className="mono">{p.btcAmount !== null ? btcFmt(p.btcAmount) : '—'}</dd></div>
                  <div><dt>BTC no dia</dt><dd className="mono">{p.btcPriceUsd ? `US$ ${num(p.btcPriceUsd, 0)}` : '—'}</dd></div>
                  <div><dt>Dólar no dia</dt><dd className="mono">{p.usdBrl ? `R$ ${num(p.usdBrl, 4)}` : '—'}{p.usdBrlDate && p.usdBrlDate !== p.payoutDate ? ` (${fmtDate(p.usdBrlDate).slice(0, 5)})` : ''}</dd></div>
                  <div><dt>Acumulado</dt><dd className="mono">{brl(acc)}</dd></div>
                </dl>
                <div className="payout-foot">
                  <small className="muted">Taxa Kryptex: {num(p.feeUsdt ?? 0)} USDT</small>
                  <div className="actions">
                    <button aria-label={`Editar saque de ${fmtDate(p.payoutDate)}`} onClick={() => setEditingPay(p)}>✎</button>
                    <button className="danger" aria-label={`Excluir saque de ${fmtDate(p.payoutDate)}`}
                      onClick={() => setConfirmDelete({
                        label: `Excluir o saque de ${fmtDate(p.payoutDate)} (${num(p.receivedUsdt)} USDT)?`,
                        action: () => setData(d => ({ ...d, payouts: d.payouts.filter(x => x.id !== p.id) })),
                      })}>🗑</button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Equipamentos de mineração</h2>
          <button className="btn" onClick={() => setEditingEq(blankEquipment())}>+ Novo equipamento</button>
        </div>
        <p className="section-sub">{active.length} equipamentos ativos minerando</p>
        <div className="pills">
          {hashPills.map(([algo, v]) => (
            <span key={algo} className="pill mono">{algo}: {num(v.value)} {v.unit}</span>
          ))}
          <span className="pill mono">{totalWatts} W · {num(kwhMonth)} kWh/mês</span>
        </div>
        <div className="grid equipment-grid">
          {data.equipment.map(e => (
            <article key={e.id} className="item">
              <strong>{e.name}</strong>
              <span className="muted">{e.type} · {e.status}</span>
              <dl className="eq-grid">
                <div><dt>Custo</dt><dd className="mono">{e.priceBrl !== null ? brl(e.priceBrl) : 'sem custo cadastrado'}</dd></div>
                <div><dt>Início / chegada</dt><dd className="mono">{fmtDate(e.acquiredDate)}</dd></div>
                <div><dt>Hashrate</dt><dd className="mono">{e.hashrateValue !== null ? `${num(e.hashrateValue)} ${e.hashrateUnit}` : '—'}</dd></div>
                <div><dt>Algoritmo</dt><dd>{e.algorithm}</dd></div>
                <div><dt>Potência</dt><dd className="mono">{e.powerWatts ?? '—'} W ({e.powerSource === 'measured' ? 'medida' : 'TDP estimado'})</dd></div>
                <div><dt>Consumo estimado 24h</dt><dd className="mono">{e.powerWatts !== null ? `${num(e.powerWatts * 24 / 1000, 3)} / ${num(e.powerWatts * 24 * 30 / 1000, 3)} kWh` : '—'}</dd></div>
                {e.installmentsCount ? (
                  <div><dt>Parcelas</dt><dd className="mono">{e.installmentsCount}x {brl(e.installmentValueBrl ?? 0)}</dd></div>
                ) : null}
              </dl>
              {e.notes && <small className="muted">{e.notes}</small>}
              <div className="actions">
                <button onClick={() => setEditingEq(e)}>Editar</button>
                <button className="danger" onClick={() => setConfirmDelete({
                  label: `Excluir ${e.name}?`,
                  action: () => setData(d => ({ ...d, equipment: d.equipment.filter(x => x.id !== e.id) })),
                })}>Excluir</button>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="card">
        <div className="section-head">
          <h2>Energia</h2>
          <button className="btn" onClick={() => setEditingEnergyMonth(blankEnergyMonth())}>+ Registrar mês</button>
        </div>
        <h3>Consumo dos equipamentos (visão macro, em kWh)</h3>
        <p className="section-sub">Potência dos componentes ativos a {num(hours)}h/dia, mês de 30 dias e ano de 365 dias. GPUs com potência medida na Kryptex; CPUs por TDP estimado. Não é medição de tomada.</p>
        <div className="figures">
          <Figure label="Potência total" value={`${totalWatts} W`} sub={`${measuredWatts} W medidos + ${tdpWatts} W TDP`} />
          <Figure label="Consumo por dia" value={`${num(kwhDay, 3)} kWh`} />
          <Figure label="Consumo por mês" value={`${num(kwhMonth)} kWh`} />
          <Figure label="Consumo por ano" value={`${num(kwhYear)} kWh`} />
          <Figure label="Custo mensal estimado" value={brl(energyMonthlyCost)} sub={`tarifa ${brl(data.energy.tariffBrlKwh)}/kWh`} />
          <Figure label="Custo por dia" value={brl(kwhDay * data.energy.tariffBrlKwh)} />
        </div>
        <p className="note">Limites da estimativa: o TDP da CPU é o teto térmico do fabricante, não o consumo real, e a conta exclui placa-mãe, fonte, monitor e o restante do notebook. Para incluir algo, cadastre um equipamento do tipo “Outro” com a potência dele.</p>
        <div className="figures two">
          {(['GPU', 'CPU'] as const).map(type => {
            const list = active.filter(e => e.type === type);
            const w = list.reduce((s, e) => s + (e.powerWatts ?? 0), 0);
            return (
              <Figure key={type} label={`${type} · ${list.length} ativos`} value={`${w} W`}
                sub={`${num(w * hours * 30 / 1000)} kWh/mês · ${type === 'GPU' ? 'medida' : 'TDP estimado'}`} />
            );
          })}
        </div>
        <h3>Detalhamento por equipamento</h3>
        <div className="breakdown">
          {[...active].sort((a, b) => (b.powerWatts ?? 0) - (a.powerWatts ?? 0)).map(e => {
            const w = e.powerWatts ?? 0;
            const pct = totalWatts ? (w / totalWatts) * 100 : 0;
            return (
              <div key={e.id} className="breakdown-row">
                <span>{e.name}{e.powerSource === 'tdp' ? ' (TDP)' : ''}</span>
                <span className="mono muted">{w} W · {num(pct)}% · {num(w * hours / 1000, 3)} kWh/dia · {num(w * hours * 30 / 1000)} kWh/mês</span>
                <span className="breakdown-bar"><span style={{ width: `${pct}%` }} /></span>
              </div>
            );
          })}
        </div>
        <h3>Horas de operação e tarifa</h3>
        <EnergyForm data={data} setData={setData} kwhMonth={kwhMonth} />
        <h3>Consumo por mês</h3>
        <p className="section-sub">Total registrado: <strong className="mono">{brl(energyPeriodCost)}</strong></p>
        {data.energyMonths.length === 0 ? (
          <p className="note">Nenhum mês registrado — por isso o resultado bruto é igual ao líquido. Registre um mês para descontar a energia do período.</p>
        ) : (
          <div className="month-list">
            {[...data.energyMonths].sort((a, b) => b.month.localeCompare(a.month)).map(m => (
              <div key={m.id} className="month-row static">
                <span className="month-name">{monthTitle(m.month)}<small>{num(m.kwh)} kWh · tarifa {brl(m.tariffBrlKwh)}/kWh{m.notes ? ` · ${m.notes}` : ''}</small></span>
                <span className="mono">{brl(m.kwh * m.tariffBrlKwh)}</span>
                <span className="actions">
                  <button onClick={() => setEditingEnergyMonth(m)}>Editar</button>
                  <button className="danger" onClick={() => setConfirmDelete({
                    label: `Excluir o registro de energia de ${monthTitle(m.month)}?`,
                    action: () => setData(d => ({ ...d, energyMonths: d.energyMonths.filter(x => x.id !== m.id) })),
                  })}>Excluir</button>
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <h2>Simulador — vale a pena outro equipamento?</h2>
        <p className="section-sub">Referência atual: média de <strong className="mono">{num(avgUsdtPerEquipment / 30.44)} USDT/dia</strong> ({num(avgUsdtPerEquipment)} USDT/mês) por equipamento ativo no ritmo dos saques. Com o hashrate informado, o rendimento por dia vem do parâmetro Pearl (PRL) do WhatToMine abaixo; o mês é calculado sozinho: dia × 30,44.</p>
        <div className="pearl-param">
          <div className="pearl-param-head">
            <strong>Parâmetro Pearl (PRL) — WhatToMine</strong>
            <span className={pearlLive ? 'badge' : 'badge amber-badge'}>
              {pearlLoading ? 'buscando…' : pearlLive ? 'atualizado da fonte' : 'último parâmetro registrado'}
            </span>
          </div>
          <p>
            Fonte: <a href={PEARL_SOURCE_URL} target="_blank" rel="noreferrer">whattomine.com/coins/469-prl-pearl</a>
            {' '}· {pearlLive ? 'buscado em' : 'registrado em'} {fmtDateTime(pearl.fetchedAt)}
            {!pearlLive && !pearlLoading ? ' (busca ao vivo indisponível no navegador — pode ser bloqueio de CORS da fonte)' : ''}
          </p>
          <dl>
            <div><dt>Preço derivado PRL</dt><dd className="mono">{brl(pearlPriceBrl)} · US$ {num(pearlPriceUsd, 4)}</dd></div>
            <div><dt>Cotação na fonte</dt><dd className="mono">{num(pearl.exchangeRateBtc, 8)} BTC</dd></div>
            <div><dt>100 TH/s produz</dt><dd className="mono">{num(pearlPer100ThDay, 4)} PRL/dia</dd></div>
            <div><dt>Bruto por 100 TH/s</dt><dd className="mono">{brl(pearlPer100ThDay * pearlPriceBrl)}/dia <small>antes da luz</small></dd></div>
            <div><dt>Dificuldade</dt><dd className="mono">{num(pearl.difficulty, 0)}</dd></div>
            <div><dt>Hashrate da rede</dt><dd className="mono">{num(pearl.nethashPh)} Ph/s</dd></div>
            <div><dt>Recompensa/bloco</dt><dd className="mono">{num(pearl.blockReward)} PRL <small>a cada {num(pearl.blockTimeSec, 0)}s</small></dd></div>
            <div><dt>Base WhatToMine</dt><dd className="mono">{num(pearl.estimatedRewards, 4)} PRL/dia <small>para {PEARL_BASE_HASHRATE_TH} TH/s</small></dd></div>
            <div><dt>Derivado</dt><dd className="mono">{num(pearlPerThDay, 6)} PRL/TH/s/dia</dd></div>
          </dl>
          <p className="field-note">Fórmula: produção/dia = hashrate (TH/s) × estimated_rewards ÷ {PEARL_BASE_HASHRATE_TH} TH/s; preço = cotação em BTC × BTC em US$; R$ pelo dólar PTAX (ou o dólar informado). Mês = dia × 30,44.</p>
          <div className="actions">
            <button type="button" disabled={pearlLoading}
              onClick={() => { setSimDailyManual(false); setSim(s => ({ ...s, dailyUsdt: '', dailyBrl: '' })); void refreshPearl(); }}>
              {pearlLoading ? 'Buscando parâmetro…' : 'Recalcular pelo WhatToMine'}
            </button>
          </div>
          {simDailyManual && <p className="field-note">Rendimento diário editado manualmente — o parâmetro do WhatToMine volta a mandar ao recalcular.</p>}
        </div>
        <div className="form inline">
          <label>Preço do equipamento (R$)
            <input type="number" step="0.01" min="0" placeholder="Ex.: 2800" value={sim.price}
              onChange={e => setSim({ ...sim, price: e.target.value })} /></label>
          <label>Quanto faz de hash
            <span className="hashrate-row">
              <input type="number" step="0.01" min="0" placeholder="Ex.: 75,94" value={sim.hashrate}
                onChange={e => setSim({ ...sim, hashrate: e.target.value })} />
              <select aria-label="Unidade do hashrate" value={sim.hashrateUnit}
                onChange={e => setSim({ ...sim, hashrateUnit: e.target.value })}>
                <option value="TH/s">TH/s</option>
                <option value="GH/s">GH/s</option>
                <option value="MH/s">MH/s</option>
                <option value="kH/s">kH/s</option>
              </select>
            </span></label>
          <div className="sim-field">
            <span className="sim-field-label">Investimento</span>
            <span className="sim-toggle" role="group" aria-label="Forma de pagamento do investimento">
              <button type="button" className={sim.payment === 'vista' ? 'btn' : ''}
                aria-pressed={sim.payment === 'vista'}
                onClick={() => setSim({ ...sim, payment: 'vista' })}>À vista</button>
              <button type="button" className={sim.payment === 'parcelado' ? 'btn' : ''}
                aria-pressed={sim.payment === 'parcelado'}
                onClick={() => setSim({ ...sim, payment: 'parcelado' })}>Parcelado</button>
            </span>
          </div>
          {sim.payment === 'parcelado' && (
            <>
              <label>Nº de parcelas
                <input type="number" step="1" min="1" placeholder="10" value={sim.installments}
                  onChange={e => setSim({ ...sim, installments: e.target.value })} /></label>
              <label>Valor da parcela (R$/mês)
                <input type="number" step="0.01" min="0"
                  placeholder={simPrice !== null ? num(simInstallmentAuto) : 'preço ÷ parcelas'}
                  value={sim.installmentValue}
                  onChange={e => setSim({ ...sim, installmentValue: e.target.value })} />
                <small className="field-note">Calculada do preço; edite se houver juros.</small></label>
            </>
          )}
          <label>Rendimento por dia (USDT/dia)
            <input type="number" step="0.01" min="0" placeholder={num(avgUsdtPerEquipment / 30.44)}
              value={simDailyManual ? sim.dailyUsdt : pearlDailyUsdt !== null ? pearlDailyUsdt.toFixed(4) : sim.dailyUsdt}
              onChange={e => { setSimDailyManual(true); setSim({ ...sim, dailyUsdt: e.target.value, dailyBrl: '' }); }} /></label>
          <label>Rendimento por dia (R$/dia)
            <input type="number" step="0.01" min="0" placeholder={num(simDailyBrl)}
              value={simDailyManual ? sim.dailyBrl : pearlDailyBrl !== null ? pearlDailyBrl.toFixed(4) : sim.dailyBrl}
              onChange={e => { setSimDailyManual(true); setSim({ ...sim, dailyBrl: e.target.value, dailyUsdt: '' }); }} />
            <small className="field-note">{pearlDailyPrl !== null && !simDailyManual
              ? `Automático pelo WhatToMine: ${num(simHashrateTh ?? 0, 4)} TH/s × ${num(pearlPerThDay, 6)} = ${num(pearlDailyPrl, 4)} PRL/dia. Editar sobrescreve até recalcular.`
              : 'Preencha USDT/dia ou R$/dia — o outro é convertido pelo dólar.'}</small></label>
          <label>Dólar (R$)
            <input type="number" step="0.0001" placeholder={num(data.quotes.usdBrl, 4)} value={sim.dollar}
              onChange={e => setSim({ ...sim, dollar: e.target.value })} /></label>
          <label>Consumo adicional (W)
            <input type="number" placeholder="Ex.: 70" value={sim.extraWatts}
              onChange={e => setSim({ ...sim, extraWatts: e.target.value })} /></label>
          <label>Tarifa de energia (R$/kWh)
            <input type="number" step="0.0001" placeholder={num(data.energy.tariffBrlKwh, 4)} value={sim.tariff}
              onChange={e => setSim({ ...sim, tariff: e.target.value })} /></label>
        </div>
        <p className="note">Rendimento automático: <strong className="mono">{num(simDailyUsdt)} USDT/dia</strong> ({brl(simDailyBrl)}/dia) × 30,44 = <strong className="mono">{num(simUsdt)} USDT/mês</strong> ({brl(simGross)}/mês bruto){simHashrate !== null ? <> · equipamento de <strong className="mono">{num(simHashrate)} {sim.hashrateUnit}</strong></> : null}{pearlDailyPrl !== null && !simDailyManual ? <> · <strong className="mono">{num(pearlDailyPrl, 4)} PRL/dia</strong> pelo WhatToMine</> : null}.</p>
        {simPrice === null ? (
          <p className="note">Informe o preço do equipamento para ver o payback estimado.</p>
        ) : (
          <div className="figures">
            {simHashrate !== null && (
              <Figure label="Hashrate" value={`${num(simHashrate)} ${sim.hashrateUnit}`} sub="informado na simulação" />
            )}
            <Figure label="Rendimento por mês" value={brl(simGross)}
              sub={`${num(simUsdt)} USDT/mês = ${num(simDailyUsdt)} USDT/dia × 30,44`} />
            <Figure label="Líquido por mês" value={brl(simNet)} sub={`bruto ${brl(simGross)} − energia ${brl(simEnergyCost)}`} />
            <Figure label="Payback estimado" value={simPayback !== null ? `${num(simPayback, 1)} meses` : 'não se paga'} />
            <Figure label="Resultado em 12 meses" value={brl(simNet * 12 - simPrice)} sub={`${num(simPrice ? (simNet * 12 / simPrice) * 100 : 0, 1)}% do preço em 1 ano`} />
            {sim.payment === 'parcelado' ? (
              <Figure label={`Parcela em ${simInstallments}x`} value={brl(simInstallment)}
                sub={simNet >= simInstallment
                  ? `o rendimento líquido mensal (${brl(simNet)}) cobre a parcela`
                  : `o rendimento líquido mensal (${brl(simNet)}) não cobre a parcela — faltam ${brl(simInstallment - simNet)}/mês`} />
            ) : (
              <Figure label="Pagamento" value="À vista" sub="sem parcela mensal" />
            )}
          </div>
        )}
        {simPrice !== null && (
          <p className="note">{simPayback !== null
            ? `Veredito: ${simHashrate !== null ? `o equipamento de ${num(simHashrate)} ${sim.hashrateUnit}, ` : ''}rendendo ${num(simDailyUsdt)} USDT/dia (${brl(simGross)}/mês bruto), se paga em ≈ ${num(simPayback, 1)} meses${sim.payment === 'parcelado'
              ? `; em ${simInstallments}x de ${brl(simInstallment)}, o líquido mensal ${simNet >= simInstallment ? 'cobre' : 'não cobre'} a parcela`
              : ', pago à vista, sem parcela mensal'}. Confira se o rendimento diário se sustenta antes de comprar.`
            : `Veredito: com esses números${simHashrate !== null ? ` (${num(simHashrate)} ${sim.hashrateUnit})` : ''} o equipamento não se paga — revise preço, rendimento diário ou consumo.`}</p>
        )}
      </section>

      <footer>
        <p className="methodology">
          Metodologia: cada saque é convertido pelo dólar PTAX do dia do saque (último dia útil quando o saque cai em fim de semana ou feriado),
          tratando 1 USDT = 1 dólar; o BTC exibido é o fechamento do dia. Meses parciais entram no gráfico, mas ficam fora da média de mês completo,
          e a média por dia usa os dias do mês (decorridos no mês atual). O ritmo médio é o bruto total dividido pelos dias entre o primeiro e o
          último saque, vezes 30,44. A energia do período vem dos meses registrados; a projeção usa a tarifa atual. O consumo em kWh aparece mesmo
          com tarifa zero: potência ÷ 1.000 × horas por dia, mês de 30 dias e ano de 365, somando potência medida das GPUs e TDP estimado das CPUs,
          sem placa-mãe, fonte e demais componentes.
        </p>
        <p>RigVault · Secure your hash. Maximize your yield. · Dados salvos neste navegador (localStorage).</p>
        <button onClick={() => setConfirmDelete({
          label: 'Restaurar os dados iniciais de 13/12/2026? Suas edições neste navegador serão apagadas.',
          action: () => setData(structuredClone(seedData)),
        })}>Restaurar dados iniciais</button>
      </footer>

      {editingEq && (
        <Modal onClose={() => setEditingEq(null)}>
          <EquipmentForm value={editingEq} onSave={saveEquipment} onCancel={() => setEditingEq(null)} />
        </Modal>
      )}
      {editingPay && (
        <Modal onClose={() => setEditingPay(null)}>
          <PayoutForm value={editingPay} onSave={savePayout} onCancel={() => setEditingPay(null)} />
        </Modal>
      )}
      {editingEnergyMonth && (
        <Modal onClose={() => setEditingEnergyMonth(null)}>
          <EnergyMonthForm value={editingEnergyMonth} onSave={saveEnergyMonth} onCancel={() => setEditingEnergyMonth(null)} />
        </Modal>
      )}
      {confirmDelete && (
        <Modal onClose={() => setConfirmDelete(null)}>
          <div className="confirm">
            <h3>Confirmar</h3>
            <p>{confirmDelete.label}</p>
            <div className="actions">
              <button onClick={() => setConfirmDelete(null)}>Cancelar</button>
              <button className="btn danger-btn" onClick={() => { confirmDelete.action(); setConfirmDelete(null); }}>Excluir</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="figure">
      <span>{label}</span>
      <strong className="mono">{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

function Kpi({ label, value, sub, green }: { label: string; value: string; sub: string; green?: boolean }) {
  return (
    <div className="card kpi">
      <span>{label}</span>
      <strong className={`mono ${green ? 'green' : ''}`}>{value}</strong>
      <small>{sub}</small>
    </div>
  );
}

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
        {children}
      </div>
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
const blankEnergyMonth = (): EnergyMonth => ({
  id: 0, month: new Date().toISOString().slice(0, 7), tariffBrlKwh: 0, kwh: 0, notes: '',
});

function EquipmentForm({ value, onSave, onCancel }: { value: Equipment; onSave: (e: Equipment) => void; onCancel: () => void }) {
  const [f, setF] = useState(value);
  return (
    <form className="form" onSubmit={e => { e.preventDefault(); onSave(f); }}>
      <h3 className="wide">{f.id ? 'Editar equipamento' : 'Novo equipamento'}</h3>
      <label>Tipo<select value={f.type} onChange={e => setF({ ...f, type: e.target.value })}><option>GPU</option><option>CPU</option><option>Outro</option></select></label>
      <label>Modelo<input required value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
      <label>Hashrate<input type="number" step="0.01" value={f.hashrateValue ?? ''} onChange={e => setF({ ...f, hashrateValue: optNum(e.target.value) })} /></label>
      <label>Unidade<input value={f.hashrateUnit} onChange={e => setF({ ...f, hashrateUnit: e.target.value })} /></label>
      <label>Algoritmo<input value={f.algorithm} onChange={e => setF({ ...f, algorithm: e.target.value })} /></label>
      <label>Potência (W)<input type="number" value={f.powerWatts ?? ''} onChange={e => setF({ ...f, powerWatts: optNum(e.target.value) })} /></label>
      <label>Origem da potência<select value={f.powerSource} onChange={e => setF({ ...f, powerSource: e.target.value as Equipment['powerSource'] })}><option value="measured">Medida</option><option value="tdp">TDP estimado</option></select></label>
      <label>Data de início / chegada<input type="date" value={f.acquiredDate ?? ''} onChange={e => setF({ ...f, acquiredDate: e.target.value || null })} /></label>
      <label>Situação<input value={f.status} onChange={e => setF({ ...f, status: e.target.value })} /></label>
      <label>Custo (R$)<input type="number" step="0.01" value={f.priceBrl ?? ''} onChange={e => setF({ ...f, priceBrl: optNum(e.target.value) })} /></label>
      <label>Parcelas<input type="number" value={f.installmentsCount ?? ''} onChange={e => setF({ ...f, installmentsCount: optNum(e.target.value) })} /></label>
      <label>Valor da parcela (R$)<input type="number" step="0.01" value={f.installmentValueBrl ?? ''} onChange={e => setF({ ...f, installmentValueBrl: optNum(e.target.value) })} /></label>
      <label className="wide">Observações<textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
      <div className="actions wide"><button type="button" onClick={onCancel}>Cancelar</button><button className="btn" type="submit">Salvar equipamento</button></div>
    </form>
  );
}

function PayoutForm({ value, onSave, onCancel }: { value: Payout; onSave: (p: Payout) => void; onCancel: () => void }) {
  const [f, setF] = useState(value);
  const [fetching, setFetching] = useState(false);
  const fetchQuotes = async () => {
    setFetching(true);
    try {
      const date = f.payoutDate;
      const [y, m, d] = date.split('-');
      const [btcRes, ptaxRes] = await Promise.allSettled([
        fetch(`https://api.coingecko.com/api/v3/coins/bitcoin/history?date=${d}-${m}-${y}`).then(r => r.json()),
        // PTAX de venda do fechamento BCB da data do saque (ou do último dia útil anterior).
        fetchPtaxVenda(new Date(`${date}T12:00:00`)),
      ]);
      setF(prev => {
        const next = { ...prev };
        if (btcRes.status === 'fulfilled' && btcRes.value?.market_data?.current_price?.usd) {
          next.btcPriceUsd = btcRes.value.market_data.current_price.usd;
        }
        const ptax = ptaxRes.status === 'fulfilled' ? ptaxRes.value : null;
        if (ptax) {
          next.usdBrl = ptax.value;
          next.usdBrlDate = ptax.date;
        }
        return next;
      });
    } catch { /* mantém campos manuais */ }
    setFetching(false);
  };
  return (
    <form className="form" onSubmit={e => { e.preventDefault(); onSave(f); }}>
      <h3 className="wide">{f.id ? 'Editar saque' : 'Novo saque'}</h3>
      <label>Data<input type="date" required value={f.payoutDate} onChange={e => setF({ ...f, payoutDate: e.target.value })} /></label>
      <label>Código<input value={f.code} onChange={e => setF({ ...f, code: e.target.value })} /></label>
      <label>Recebido (USDT)<input type="number" step="0.01" required value={f.receivedUsdt} onChange={e => setF({ ...f, receivedUsdt: Number(e.target.value) })} /></label>
      <label>Valor em BTC<input type="number" step="0.00000001" value={f.btcAmount ?? ''} onChange={e => setF({ ...f, btcAmount: optNum(e.target.value) })} /></label>
      <label>Taxa Kryptex (USDT)<input type="number" step="0.01" value={f.feeUsdt ?? ''} onChange={e => setF({ ...f, feeUsdt: optNum(e.target.value) })} /></label>
      <label>Método<input value={f.method} onChange={e => setF({ ...f, method: e.target.value })} /></label>
      <fieldset className="wide quotes-box">
        <legend>Cotações do dia do saque</legend>
        <button type="button" onClick={fetchQuotes} disabled={fetching}>{fetching ? 'Buscando…' : 'Buscar da data'}</button>
        <label>BTC fechamento (US$)<input type="number" step="0.01" placeholder="Automático se vazio" value={f.btcPriceUsd ?? ''} onChange={e => setF({ ...f, btcPriceUsd: optNum(e.target.value) })} /></label>
        <label>Dólar PTAX (R$)<input type="number" step="0.0001" placeholder="Automático se vazio" value={f.usdBrl ?? ''} onChange={e => setF({ ...f, usdBrl: optNum(e.target.value) })} /></label>
      </fieldset>
      <label className="wide">Observações<textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
      <p className="wide">Valor em reais: <strong className="green mono">{brl(payoutBrl(f))}</strong> (USDT recebido × PTAX da data)</p>
      <div className="actions wide"><button type="button" onClick={onCancel}>Cancelar</button><button className="btn" type="submit">Salvar saque</button></div>
    </form>
  );
}

function EnergyMonthForm({ value, onSave, onCancel }: { value: EnergyMonth; onSave: (m: EnergyMonth) => void; onCancel: () => void }) {
  const [f, setF] = useState(value);
  return (
    <form className="form" onSubmit={e => { e.preventDefault(); onSave(f); }}>
      <h3 className="wide">{f.id ? 'Editar mês de energia' : 'Registrar mês de energia'}</h3>
      <label>Mês<input type="month" required value={f.month} onChange={e => setF({ ...f, month: e.target.value })} /></label>
      <label>Tarifa (R$/kWh)<input type="number" step="0.0001" value={f.tariffBrlKwh} onChange={e => setF({ ...f, tariffBrlKwh: Number(e.target.value) })} /></label>
      <label>Consumo (kWh)<input type="number" step="0.01" value={f.kwh} onChange={e => setF({ ...f, kwh: Number(e.target.value) })} /></label>
      <p className="wide">Custo do mês: <strong className="mono">{brl(f.kwh * f.tariffBrlKwh)}</strong></p>
      <label className="wide">Observações<textarea value={f.notes} onChange={e => setF({ ...f, notes: e.target.value })} /></label>
      <div className="actions wide"><button type="button" onClick={onCancel}>Cancelar</button><button className="btn" type="submit">Salvar mês</button></div>
    </form>
  );
}

function BalanceForm({ data, setData, btcBrlNow }: {
  data: RigVaultData;
  setData: (fn: (d: RigVaultData) => RigVaultData) => void;
  btcBrlNow: number;
}) {
  const [f, setF] = useState(data.balance);
  useEffect(() => { setF(data.balance); }, [data.balance]);
  return (
    <form className="form inline" onSubmit={e => {
      e.preventDefault();
      setData(d => ({ ...d, balance: { ...f, snapshotAt: new Date().toISOString() } }));
    }}>
      <label>Saldo total (BTC)<input type="number" step="0.00000001" value={f.totalBtc} onChange={e => setF({ ...f, totalBtc: Number(e.target.value) })} /></label>
      <label>Disponível (BTC)<input type="number" step="0.00000001" value={f.availableBtc} onChange={e => setF({ ...f, availableBtc: Number(e.target.value) })} /></label>
      <label>Pendente (BTC)<input type="number" step="0.00000001" value={f.pendingBtc} onChange={e => setF({ ...f, pendingBtc: Number(e.target.value) })} /></label>
      <label>Ganhos de todos os tempos (BTC)<input type="number" step="0.00000001" value={f.allTimeBtc} onChange={e => setF({ ...f, allTimeBtc: Number(e.target.value) })} /></label>
      <label>Cotação BTC/R$ usada<input type="number" step="0.01" value={f.btcBrlQuote} onChange={e => setF({ ...f, btcBrlQuote: Number(e.target.value) })} /></label>
      <div className="actions">
        <button type="button" onClick={() => setF({ ...f, btcBrlQuote: Math.round(btcBrlNow) })}>
          Usar cotação atual ({brl0(btcBrlNow)})
        </button>
        <button className="btn" type="submit">Salvar saldo</button>
      </div>
    </form>
  );
}

function EnergyForm({ data, setData, kwhMonth }: {
  data: RigVaultData;
  setData: (fn: (d: RigVaultData) => RigVaultData) => void;
  kwhMonth: number;
}) {
  const [f, setF] = useState(data.energy);
  useEffect(() => { setF(data.energy); }, [data.energy]);
  return (
    <form className="form inline" onSubmit={e => {
      e.preventDefault();
      setData(d => ({ ...d, energy: f }));
    }}>
      <label>Horas de operação por dia
        <input type="number" step="0.5" min="0" max="24" value={f.hoursPerDay}
          onChange={e => setF({ ...f, hoursPerDay: Number(e.target.value) })} /></label>
      <label>Tarifa atual (R$/kWh)
        <input type="number" step="0.0001" value={f.tariffBrlKwh}
          onChange={e => setF({ ...f, tariffBrlKwh: Number(e.target.value) })} /></label>
      <label>Consumo mensal manual (kWh)
        <input type="number" step="0.01" value={f.monthlyKwh}
          onChange={e => setF({ ...f, monthlyKwh: Number(e.target.value) })} /></label>
      <p>Custo manual: <strong className="mono">{brl(f.monthlyKwh * f.tariffBrlKwh)}</strong></p>
      <label className="wide">Horas por dia: {num(f.hoursPerDay, 1)}h
        <input type="range" min="0" max="24" step="0.5" value={f.hoursPerDay}
          onChange={e => setF({ ...f, hoursPerDay: Number(e.target.value) })} /></label>
      <div className="actions wide">
        <button type="button" onClick={() => setF({ ...f, monthlyKwh: Math.round(kwhMonth * 100) / 100 })}>
          Usar consumo estimado ({num(kwhMonth)} kWh/mês) no campo manual
        </button>
        <button className="btn" type="submit">Salvar energia</button>
      </div>
    </form>
  );
}
