import { useEffect, useState } from 'react';

let enabledPromise: Promise<boolean> | null = null;

/** ¿Se puede reservar pagando la seña? Mientras no se sepa, la web ofrece WhatsApp. */
export function usePayments(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    enabledPromise ??= fetch('/api/reservations')
      .then((res) => res.json())
      .then((data: { enabled?: boolean }) => data.enabled === true)
      .catch(() => false);
    enabledPromise.then(setEnabled);
  }, []);
  return enabled;
}
