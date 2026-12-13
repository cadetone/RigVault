export interface Equipment {
  id: number;
  name: string;
  type: string;
  acquiredDate: string | null;
  priceBrl: number | null;
  installmentsCount: number | null;
  installmentValueBrl: number | null;
  algorithm: string;
  hashrateValue: number | null;
  hashrateUnit: string;
  powerWatts: number | null;
  powerSource: 'measured' | 'tdp';
  status: string;
  notes: string;
}

export interface Payout {
  id: number;
  payoutDate: string;
  code: string;
  method: string;
  receivedUsdt: number;
  feeUsdt: number | null;
  btcAmount: number | null;
  btcPriceUsd: number | null;
  usdBrl: number | null;
  usdBrlDate: string | null;
  notes: string;
}

export interface Balance {
  totalBtc: number;
  availableBtc: number;
  pendingBtc: number;
  allTimeBtc: number;
  btcBrlQuote: number;
  snapshotAt: string;
}

export interface EnergySettings {
  tariffBrlKwh: number;
  monthlyKwh: number;
  hoursPerDay: number;
}

export interface EnergyMonth {
  id: number;
  month: string;
  tariffBrlKwh: number;
  kwh: number;
  notes: string;
}

export interface Quotes {
  btcUsd: number;
  btcChangePct: number;
  // PTAX de venda (fechamento oficial do Banco Central), nunca comercial/turismo.
  usdBrl: number;
  usdBrlDate: string;
  usdBrlSource?: 'bcb' | 'registrado';
  updatedAt: string;
}

export interface RigVaultData {
  equipment: Equipment[];
  payouts: Payout[];
  balance: Balance;
  energy: EnergySettings;
  energyMonths: EnergyMonth[];
  quotes: Quotes;
}

// Dados iniciais editáveis, registrados em 13/12/2026.
// Depois do primeiro acesso, tudo fica salvo no localStorage do navegador.
export const seedData: RigVaultData = {
  equipment: [
    { id: 1, name: 'NVIDIA RTX 3070 (já tinha)', type: 'GPU', acquiredDate: null, priceBrl: null, installmentsCount: null, installmentValueBrl: null, algorithm: 'PearlHash (PRL)', hashrateValue: 74.35, hashrateUnit: 'TH/s', powerWatts: 113, powerSource: 'measured', status: 'minerando', notes: 'Já minerava antes das outras. Preço e data não informados. Leitura em 13/12/2026: 39 °C, 113 W, 69%. Associação do hashrate entre as duas 3070 feita pela ordem enviada; confirmar se estiver trocada.' },
    { id: 2, name: 'NVIDIA RTX 3070', type: 'GPU', acquiredDate: '2026-10-26', priceBrl: 2234.11, installmentsCount: 10, installmentValueBrl: 223.41, algorithm: 'PearlHash (PRL)', hashrateValue: 76.42, hashrateUnit: 'TH/s', powerWatts: 120, powerSource: 'measured', status: 'minerando', notes: 'Leitura em 13/12/2026: 40 °C, 120 W, 65%. Associação do hashrate entre as duas 3070 feita pela ordem enviada; confirmar se estiver trocada.' },
    { id: 3, name: 'NVIDIA RTX 5060', type: 'GPU', acquiredDate: '2026-11-22', priceBrl: 2799, installmentsCount: 10, installmentValueBrl: 279.9, algorithm: 'PearlHash (PRL)', hashrateValue: 75.94, hashrateUnit: 'TH/s', powerWatts: 69, powerSource: 'measured', status: 'minerando', notes: 'Leitura em 13/12/2026: 47 °C, 69 W, 65%.' },
    { id: 4, name: 'Intel Xeon E5-2680 v4', type: 'CPU', acquiredDate: null, priceBrl: null, installmentsCount: null, installmentValueBrl: null, algorithm: 'RandomX (XMR)', hashrateValue: 6.31, hashrateUnit: 'kH/s', powerWatts: 120, powerSource: 'tdp', status: 'minerando', notes: 'Hashrate informado em 13/12/2026. Potência estimada pelo TDP oficial Intel de 120 W; Kryptex não mostra o consumo real da CPU.' },
    { id: 5, name: 'Intel Xeon E5-2680 v4', type: 'CPU', acquiredDate: null, priceBrl: null, installmentsCount: null, installmentValueBrl: null, algorithm: 'RandomX (XMR)', hashrateValue: 5.63, hashrateUnit: 'kH/s', powerWatts: 120, powerSource: 'tdp', status: 'minerando', notes: 'Hashrate informado em 13/12/2026. Potência estimada pelo TDP oficial Intel de 120 W; Kryptex não mostra o consumo real da CPU.' },
    { id: 6, name: 'AMD Ryzen 5 3600 6-Core', type: 'CPU', acquiredDate: null, priceBrl: null, installmentsCount: null, installmentValueBrl: null, algorithm: 'RandomX (XMR)', hashrateValue: 4.2, hashrateUnit: 'kH/s', powerWatts: 65, powerSource: 'tdp', status: 'minerando', notes: 'Hashrate informado em 13/12/2026. Potência estimada pelo TDP padrão oficial AMD de 65 W; Kryptex não mostra o consumo real da CPU.' },
    { id: 7, name: 'NVIDIA RTX 3050 6GB Laptop GPU', type: 'GPU', acquiredDate: null, priceBrl: null, installmentsCount: null, installmentValueBrl: null, algorithm: 'PearlHash (PRL)', hashrateValue: 32.46, hashrateUnit: 'TH/s', powerWatts: 49, powerSource: 'measured', status: 'minerando', notes: 'Notebook. Leitura em 13/12/2026: 57 °C, 49 W.' },
    { id: 8, name: 'AMD Ryzen 5 2400G with Radeon Vega Graphics', type: 'CPU', acquiredDate: null, priceBrl: null, installmentsCount: null, installmentValueBrl: null, algorithm: 'RandomX (XMR)', hashrateValue: 1.38, hashrateUnit: 'kH/s', powerWatts: 65, powerSource: 'tdp', status: 'minerando', notes: 'Hashrate informado em 13/12/2026. Potência estimada pelo TDP padrão de 65 W do fabricante; Kryptex não mostra o consumo real da CPU.' },
  ],
  payouts: [
    { id: 1, payoutDate: '2026-10-23', code: 'KR#p4zox5', method: 'USDT BEP20', receivedUsdt: 44.55, feeUsdt: 0.5, btcAmount: 0.00056221, btcPriceUsd: 81189.43, usdBrl: 5.0377, usdBrlDate: '2026-10-23', notes: '' },
    { id: 2, payoutDate: '2026-11-03', code: 'KR#j5wpnx', method: 'USDT BEP20', receivedUsdt: 56.14, feeUsdt: 0.5, btcAmount: 0.00074828, btcPriceUsd: 77453.86, usdBrl: 5.4935, usdBrlDate: '2026-11-03', notes: '' },
    { id: 3, payoutDate: '2026-11-07', code: 'KR#6owzga', method: 'USDT BEP20', receivedUsdt: 15.28, feeUsdt: 0.5, btcAmount: 0.00021183, btcPriceUsd: 75867.59, usdBrl: 5.5013, usdBrlDate: '2026-11-06', notes: '' },
    { id: 4, payoutDate: '2026-11-12', code: 'KR#xklrqo', method: 'USDT BEP20', receivedUsdt: 21.34, feeUsdt: 0.5, btcAmount: 0.00031126, btcPriceUsd: 71460, usdBrl: 5.6143, usdBrlDate: '2026-11-12', notes: '' },
    { id: 5, payoutDate: '2026-11-24', code: 'KR#m58njn', method: 'USDT BEP20', receivedUsdt: 49.24, feeUsdt: 0.5, btcAmount: 0.00084784, btcPriceUsd: 59832, usdBrl: 5.8573, usdBrlDate: '2026-11-24', notes: '' },
    { id: 6, payoutDate: '2026-11-29', code: 'KR#n6m2am', method: 'USDT BEP20', receivedUsdt: 20.19, feeUsdt: 0.5, btcAmount: 0.0003537, btcPriceUsd: 60013.02, usdBrl: 5.543, usdBrlDate: '2026-11-27', notes: '' },
  ],
  balance: {
    totalBtc: 0.00090548,
    availableBtc: 0.00086841,
    pendingBtc: 0.00003707,
    allTimeBtc: 0.00390353,
    btcBrlQuote: 277643,
    snapshotAt: '2026-12-13T02:16:00-03:00',
  },
  energy: { tariffBrlKwh: 0, monthlyKwh: 0, hoursPerDay: 24 },
  energyMonths: [],
  quotes: {
    btcUsd: 47987.71,
    btcChangePct: 0.2494,
    // PTAX de venda, fechamento oficial BCB de 11/12/2026 (conferido na API Olinda).
    usdBrl: 5.7407,
    usdBrlDate: '2026-12-11',
    usdBrlSource: 'registrado',
    updatedAt: '2026-12-13T21:12:00-03:00',
  },
};
