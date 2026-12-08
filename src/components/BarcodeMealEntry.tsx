import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Barcode, CaretDown, MagnifyingGlass } from '@phosphor-icons/react';
import { barcodeCopy } from '../i18n/barcode.ts';
import { formatDecimalInput, formatNumber, interpolate, type Language } from '../i18n/language.ts';
import { mealMacrosCopy } from '../i18n/mealMacros.ts';
import { barcodeAmountLabel, barcodeNutritionKeys, barcodeNutritionLabel, barcodeUnits,
  parseBarcodeAmount, scaleBarcodeNutrition, unknownBarcodeNutrition, type BarcodeNutrition, type BarcodeReview, type BarcodeUnit } from '../lib/barcodeMeal.ts';
import { parseGtin, type BarcodeProduct } from '../lib/foodBarcode.ts';
import { lookupBarcode, type BarcodeSearchResult } from '../services/barcodeLookup.ts';
import BarcodeCamera from './BarcodeCamera';
import './BarcodeMealEntry.css';

interface Props {
  language: Language;
  owner: string;
  initialReview?: BarcodeReview | null;
  onBack: () => void;
  onReview: (review: BarcodeReview) => void;
}

function Nutrition({ language, values, title }: { language: Language; values: BarcodeNutrition; title: string }) {
  return <section className="barcode-nutrition">
    <h4>{title}</h4>
    <dl>{barcodeNutritionKeys.map(key => <div key={key}>
      <dt>{barcodeNutritionLabel(language, key)}</dt>
      <dd>{values[key] === null ? mealMacrosCopy[language].unknown
        : formatNumber(language, values[key], { maximumFractionDigits: 2 }) + (key === 'calories' ? ' kcal' : ' g')}</dd>
    </div>)}</dl>
  </section>;
}

export function BarcodeSource({ language, product }: { language: Language; product: BarcodeProduct }) {
  return <a className="barcode-source" href={product.sourceUrl} target="_blank" rel="noopener noreferrer">
    {barcodeCopy[language].attribution}
  </a>;
}

export default function BarcodeMealEntry({ language, owner, initialReview, onBack, onReview }: Props) {
  const copy = barcodeCopy[language];
  const inputId = useId();
  const amountId = useId();
  const unitId = useId();
  const [code, setCode] = useState(initialReview?.product.barcode ?? '');
  const [product, setProduct] = useState<BarcodeProduct | null>(initialReview?.product ?? null);
  const [failure, setFailure] = useState<Exclude<BarcodeSearchResult['status'], 'found'> | null>(null);
  const [loading, setLoading] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [quantity, setQuantity] = useState(initialReview?.amount
    ? formatDecimalInput(language, initialReview.amount.value) : '');
  const [unit, setUnit] = useState<BarcodeUnit>(initialReview?.amount?.unit ?? 'g');
  const [retryUntil, setRetryUntil] = useState(0);
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const productTitle = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    return () => { request.current?.abort(); request.current = null; };
  }, [owner]);
  useEffect(() => { if (product) productTitle.current?.focus({ preventScroll: true }); }, [product]);
  useEffect(() => {
    if (!retryUntil) return;
    const timer = setTimeout(() => setRetryUntil(0), Math.max(0, retryUntil - Date.now()));
    return () => clearTimeout(timer);
  }, [retryUntil]);

  async function find(raw: string) {
    if (request.current || retryUntil) return;
    const barcode = parseGtin(raw);
    if (!barcode) { setFailure('invalid_barcode'); return; }
    const controller = new AbortController();
    request.current = controller;
    setCode(barcode);
    setFailure(null);
    setLoading(true);
    try {
      const result = await lookupBarcode(barcode, owner, controller.signal);
      if (request.current !== controller || controller.signal.aborted) return;
      if (result.status === 'found') {
        setProduct(result.product);
        setUnit(barcodeUnits(result.product)[0] ?? 'g');
        setImageFailed(false);
      } else {
        setFailure(result.status);
        if (result.status === 'rate_limited') {
          const seconds = Math.min(300, Math.max(1, result.retryAfterSeconds || 30));
          setRetryUntil(Date.now() + seconds * 1000);
        }
      }
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }

  const amountValue = parseBarcodeAmount(quantity);
  const amount = amountValue === null ? null : { value: amountValue, unit };
  const nutrition = amount && product ? scaleBarcodeNutrition(product, amount) : null;
  const units = product ? barcodeUnits(product) : [];
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!product) { void find(code); return; }
    if (!units.length) onReview({ product, amount: null, nutrition: unknownBarcodeNutrition });
    else if (amount && nutrition) onReview({ product, amount, nutrition });
  }

  return <form onSubmit={submit} className="entry-form barcode-form" aria-busy={loading}>
    <div className="entry-form-content">
      <div className="barcode-content">
        {!product ? <>
          <h4 className="barcode-heading" ref={heading} tabIndex={-1}><Barcode size={23} aria-hidden="true" /> {copy.title}</h4>
          {!loading && !retryUntil ? <BarcodeCamera language={language} onDetected={value => { void find(value); }} /> : null}
          <div className="barcode-code-row">
            <label htmlFor={inputId} className="barcode-field">
              {copy.code}
              <input id={inputId} data-testid="barcode-code" type="text" inputMode="numeric" autoComplete="off"
                maxLength={18} value={code} placeholder={copy.codePlaceholder}
                aria-invalid={failure === 'invalid_barcode' || undefined}
                onChange={event => { setCode(event.target.value); if (!retryUntil) setFailure(null); }} />
            </label>
          </div>
          {loading ? <p role="status" className="barcode-feedback">{copy.searching}</p> : null}
          {failure ? <p role="status" className="barcode-feedback" data-testid="barcode-status">{copy[failure]}</p> : null}
        </> : <>
          <div className="barcode-product">
            <div className="barcode-product-image">
              {product.imageUrl && !imageFailed
                ? <img src={product.imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
                : <Barcode size={30} aria-hidden="true" />}
            </div>
            <div className="barcode-product-title">
              <h4 ref={productTitle} tabIndex={-1}>{product.name || copy.unnamed}</h4>
              {product.brand ? <p>{product.brand}</p> : null}
              <p className="barcode-product-code">{product.barcode}</p>
            </div>
          </div>
          {product.basis
            ? <Nutrition language={language} values={product.nutrients}
                title={interpolate(copy.per, { amount: barcodeAmountLabel(language, { value: product.basis.amount, unit: product.basis.unit }) })} />
            : <p className="barcode-feedback">{copy.noBasis}</p>}
          {barcodeNutritionKeys.some(key => product.nutrients[key] === null) && product.basis
            ? <p className="barcode-feedback">{copy.incomplete}</p> : null}
          <div className="barcode-attribution">
            <BarcodeSource language={language} product={product} />
            {product.imageUrl && !imageFailed ? <a className="barcode-source" href="https://creativecommons.org/licenses/by-sa/3.0/"
              target="_blank" rel="noopener noreferrer">{copy.imageAttribution}</a> : null}
          </div>
          {units.length > 0 ? <>
            <div className="barcode-amount-row">
              <label htmlFor={amountId} className="barcode-field">{copy.amount}
                <input id={amountId} data-testid="barcode-amount" inputMode="decimal" autoComplete="off"
                  type="text" maxLength={10} placeholder="0" value={quantity}
                  aria-invalid={!!quantity && !nutrition || undefined}
                  onChange={event => setQuantity(event.target.value)} />
              </label>
              <label htmlFor={unitId} className="barcode-field">{copy.unit}
                <span className="barcode-unit-control">
                  <select id={unitId} data-testid="barcode-unit" value={unit} onChange={event => setUnit(event.target.value as BarcodeUnit)}>
                    {units.map(value => <option key={value} value={value}>{value === 'serving' ? copy.servings : value}</option>)}
                  </select>
                  <CaretDown size={15} aria-hidden="true" />
                </span>
              </label>
            </div>
            {units.length > 1 && product.serving ? <p className="barcode-feedback">
              {interpolate(copy.servingSize, { amount: barcodeAmountLabel(language, { value: product.serving.amount, unit: product.serving.unit }) })}
            </p> : null}
            {quantity && !nutrition ? <p className="barcode-feedback" role="status">{copy.invalidAmount}</p> : null}
            {nutrition ? <Nutrition language={language} values={nutrition} title={copy.calculated} /> : null}
          </> : null}
          <button type="button" className="barcode-secondary" onClick={() => {
            setProduct(null); setQuantity(''); setCode('');
            requestAnimationFrame(() => document.getElementById(inputId)?.focus());
          }}>{copy.changeCode}</button>
        </>}
      </div>
    </div>
    <div className="entry-form-footer">
      <button type="button" className="entry-cancel" onClick={onBack}><ArrowLeft size={17} aria-hidden="true" /> {copy.back}</button>
      {product
        ? <button type="submit" data-testid="barcode-review" className="entry-save" disabled={units.length > 0 && !nutrition}>
            {units.length ? copy.review : copy.manual}
          </button>
        : <button type="submit" data-testid="barcode-lookup" className="entry-save" disabled={loading || !!retryUntil}>
            <MagnifyingGlass size={19} aria-hidden="true" /> {copy.search}
          </button>}
    </div>
  </form>;
}
