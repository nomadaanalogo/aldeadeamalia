import { useEffect, useState } from 'react';

interface PaymentsState {
  /** ¿Se puede reservar pagando la seña? */
  enabled: boolean;
  /** Panel abierto en este navegador: se puede usar el código de prueba. */
  test: boolean;
  /** Hay código de descuento cargado: se muestra el campo. */
  discount: boolean;
}

const OFF: PaymentsState = { enabled: false, test: false, discount: false };
let statePromise: Promise<PaymentsState> | null = null;

/** Mientras no se sepa si hay cobros, la web ofrece WhatsApp. */
export function usePayments(): PaymentsState {
  const [state, setState] = useState(OFF);
  useEffect(() => {
    statePromise ??= fetch('/api/reservations')
      .then((res) => res.json())
      .then((data: Partial<PaymentsState>) => ({ enabled: data.enabled === true, test: data.test === true, discount: data.discount === true }))
      .catch(() => OFF);
    statePromise.then(setState);
  }, []);
  return state;
}
