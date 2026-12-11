import { useEffect, useState } from 'react';

// Una sola consulta por visita, compartida por todos los componentes que muestran precios.
let ratePromise: Promise<number | null> | null = null;

function loadRate(): Promise<number | null> {
  ratePromise ??= fetch('/api/exchange-rate')
    .then((res) => res.json())
    .then((data: { usdToArs: number | null }) => data.usdToArs)
    .catch(() => null);
  return ratePromise;
}

/** Cotización USD → ARS (dólar oficial, venta), o null mientras carga o si no hay. */
export function useUsdToArs(): number | null {
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    loadRate().then(setRate);
  }, []);
  return rate;
}

/** "≈ $ 182.050 ARS", redondeado a la centena. */
export function formatArsEstimate(usd: number, rate: number): string {
  const ars = Math.round((usd * rate) / 100) * 100;
  return `≈ $ ${ars.toLocaleString('es-AR')} ARS`;
}
