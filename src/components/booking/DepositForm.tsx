import { useState, type FormEvent } from 'react';
import { applyDiscount, formatArs, HOLD_MINUTES, POLICY_TEXT, quoteArs } from '../../config/booking-policy';

interface DepositFormProps {
  slug: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  total: number;
  arsPerUnit: number;
  whatsappHref: string;
  /** Muestra el campo del código de prueba (solo con el panel abierto). */
  allowTestCode: boolean;
  /** Muestra el campo del código de descuento. */
  allowDiscount: boolean;
}

const inputClass =
  'mt-1 block w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-base font-normal text-stone-900 sm:text-sm';

/** Datos de la persona y pago de la seña. El servidor vuelve a calcular todo antes de cobrar. */
export default function DepositForm({ slug, checkIn, checkOut, guests, total, arsPerUnit, whatsappHref, allowTestCode, allowDiscount }: DepositFormProps) {
  const [sending, setSending] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [discountText, setDiscountText] = useState('');
  const [discount, setDiscount] = useState<{ code: string; percent: number } | null>(null);
  const [discountError, setDiscountError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const full = quoteArs(total, arsPerUnit).totalArs;
  const { totalArs, depositArs } = quoteArs(discount ? applyDiscount(total, discount.percent) : total, arsPerUnit);

  async function applyCode() {
    const code = discountText.trim();
    if (!code) return;
    setChecking(true);
    setDiscountError(null);
    try {
      const response = await fetch('/api/discount', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const result = (await response.json()) as { percent?: number; error?: string };
      if (result.percent) setDiscount({ code, percent: result.percent });
      else setDiscountError(result.error ?? 'Ese código no es válido.');
    } catch {
      setDiscountError('No pudimos revisar el código. Probá de nuevo.');
    }
    setChecking(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setSending(true);
    setError(null);
    try {
      const response = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          property: slug,
          checkIn,
          checkOut,
          guests,
          depositArs,
          code,
          discount: discount?.code ?? '',
          name: data.get('name'),
          phone: data.get('phone'),
          email: data.get('email'),
          document: data.get('document'),
          accepted: data.get('accepted') === 'on',
        }),
      });
      const result = (await response.json()) as { url?: string; error?: string };
      if (result.url) {
        window.location.assign(result.url);
        return;
      }
      setError(result.error ?? 'No pudimos iniciar el pago. Probá de nuevo.');
    } catch {
      setError('No pudimos conectarnos. Revisá tu internet y probá de nuevo.');
    }
    setSending(false);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <dl className="space-y-2 rounded-2xl bg-white p-4 text-sm ring-1 ring-stone-200">
        {discount && (
          <>
            <div className="flex justify-between gap-4 text-stone-500">
              <dt>Total</dt>
              <dd className="line-through">{formatArs(full)}</dd>
            </div>
            <div className="flex justify-between gap-4 font-medium text-emerald-700">
              <dt>Descuento {discount.percent}%</dt>
              <dd>Total {formatArs(totalArs)}</dd>
            </div>
          </>
        )}
        <div className="flex justify-between gap-4 text-base font-semibold text-stone-900">
          <dt>Seña para reservar</dt>
          <dd>{formatArs(depositArs)}</dd>
        </div>
        <div className="flex justify-between gap-4 text-stone-600">
          <dt>Resto al llegar</dt>
          <dd>{formatArs(totalArs - depositArs)}</dd>
        </div>
      </dl>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium text-stone-700">
          Nombre y apellido
          <input name="name" required minLength={3} maxLength={80} autoComplete="name" className={inputClass} />
        </label>
        <label className="text-sm font-medium text-stone-700">
          WhatsApp
          <input
            name="phone"
            type="tel"
            required
            minLength={8}
            maxLength={25}
            autoComplete="tel"
            placeholder="Con código de área"
            className={inputClass}
          />
        </label>
        <label className="text-sm font-medium text-stone-700">
          Correo electrónico
          <input name="email" type="email" required maxLength={120} autoComplete="email" className={inputClass} />
        </label>
        <label className="text-sm font-medium text-stone-700">
          DNI o pasaporte
          <input name="document" required minLength={6} maxLength={25} autoComplete="off" className={inputClass} />
        </label>
      </div>

      {allowDiscount && (
        <div className="text-sm font-medium text-stone-700">
          {discount ? (
            <p className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-800">
              Código {discount.code.toUpperCase()}: {discount.percent}% de descuento
              <button
                type="button"
                onClick={() => {
                  setDiscount(null);
                  setDiscountText('');
                }}
                className="text-xs font-medium underline"
              >
                Quitar
              </button>
            </p>
          ) : (
            <>
              <label htmlFor="discount-code">¿Tenés un código de descuento?</label>
              <div className="mt-1 flex gap-2">
                <input
                  id="discount-code"
                  value={discountText}
                  onChange={(e) => setDiscountText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applyCode();
                    }
                  }}
                  maxLength={40}
                  autoComplete="off"
                  autoCapitalize="characters"
                  className={`${inputClass} mt-0 uppercase`}
                />
                <button
                  type="button"
                  onClick={applyCode}
                  disabled={checking || !discountText.trim()}
                  className="shrink-0 rounded-xl px-4 text-sm font-semibold text-stone-900 ring-1 ring-inset ring-stone-300 disabled:text-stone-400"
                >
                  {checking ? 'Revisando…' : 'Aplicar'}
                </button>
              </div>
              {discountError && <p className="mt-1 text-sm font-normal text-red-700">{discountError}</p>}
            </>
          )}
        </div>
      )}

      {allowTestCode && (
        <label className="block rounded-2xl bg-amber-50 p-4 text-sm font-medium text-amber-900">
          Código de prueba (solo lo ves vos, por tener el panel abierto)
          <input value={code} onChange={(e) => setCode(e.target.value)} maxLength={40} autoComplete="off" className={inputClass} />
        </label>
      )}

      <label className="flex items-start gap-3 text-sm leading-relaxed text-stone-600">
        <input name="accepted" type="checkbox" required className="mt-1 h-4 w-4 shrink-0" />
        <span>Acepto las condiciones: {POLICY_TEXT}</span>
      </label>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={sending}
        className="w-full rounded-full bg-stone-900 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-wait disabled:bg-stone-500"
      >
        {code.trim()
          ? sending ? 'Reservando…' : 'Reservar sin pagar (prueba)'
          : sending ? 'Abriendo Mercado Pago…' : `Pagar seña de ${formatArs(depositArs)}`}
      </button>
      <p className="text-center text-xs text-stone-500">
        Pagás en la página de Mercado Pago. Te guardamos las fechas {HOLD_MINUTES} minutos.{' '}
        <a href={whatsappHref} target="_blank" rel="noopener noreferrer" className="underline">
          Prefiero consultar por WhatsApp
        </a>
      </p>
    </form>
  );
}
