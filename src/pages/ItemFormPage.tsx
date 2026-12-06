import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useRepository } from '../data/RepositoryContext';
import { distinctValues } from '../data/repository';
import { todayIso } from '../domain/dates';
import type { Category, FreezerWithCompartments, ItemInput } from '../domain/types';
import { COUNT_UNITS, defaultFor, type CountUnit, type Measure, type QuantityDefault } from '../domain/quantity';
import { loadFormPrefs, saveFormPrefs } from '../lib/formPrefs';
import { PrinterHint } from '../components/PrinterHint';
import { LOAD_FAILED, NOT_IN_STOCK, SAVE_FAILED } from '../lib/messages';
import { printerErrorMessage } from '../printer/printerMessages';
import { usePrinter } from '../printer/PrinterContext';
import { canPrint } from '../printer/printerService';

type Fields = {
  name: string;
  details: string;
  amount: string;
  measure: Measure;
  count: string;
  countUnit: CountUnit;
  categoryId: string;
  freezerId: string;
  compartmentId: string;
  frozenAt: string;
};

const emptyItemFields = { name: '', details: '', amount: '', count: '' };
const defaultQuantityFields = { measure: 'weight' as Measure, countUnit: 'Portion' as CountUnit };

/** A whole number above 0, nothing (null) or not a number (NaN). */
function wholeNumber(text: string): number | null {
  const t = text.trim();
  if (!t) return null;
  return /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : NaN;
}

const NOT_PRINTED = 'Gespeichert, aber nicht gedruckt: kein Drucker ausgewählt.';

/** The reason a print failed, without a leading "Drucken fehlgeschlagen:". */
const printFailure = (e: unknown) => printerErrorMessage(e).replace(/^Drucken fehlgeschlagen: /, '');

function validate(f: Fields): string | null {
  if (!f.name.trim()) return 'Bitte Namen angeben';
  if (!f.categoryId) return 'Bitte Kategorie wählen';
  if (!f.freezerId || !f.compartmentId) return 'Bitte Gerät und Fach wählen';
  if (!f.frozenAt) return 'Bitte Datum angeben';
  if (Number.isNaN(wholeNumber(f.amount)) || Number.isNaN(wholeNumber(f.count))) return 'Bitte ganze Zahl angeben';
  return null;
}

function toInput(f: Fields): ItemInput {
  const amount = wholeNumber(f.amount);
  const count = wholeNumber(f.count);
  return {
    name: f.name.trim(),
    details: f.details.trim() || null,
    weight_g: f.measure === 'weight' ? amount : null,
    volume_ml: f.measure === 'volume' ? amount : null,
    count,
    count_unit: count === null ? null : f.countUnit,
    category_id: f.categoryId,
    compartment_id: f.compartmentId,
    frozen_at: f.frozenAt,
  };
}

/** Restores remembered selections, dropping any that no longer exist. */
function initialSelection(freezers: FreezerWithCompartments[], categories: Category[]) {
  const prefs = loadFormPrefs();
  const freezer = freezers.find((f) => f.id === prefs.freezerId);
  return {
    categoryId: categories.some((c) => c.id === prefs.categoryId) ? prefs.categoryId! : '',
    freezerId: freezer?.id ?? '',
    compartmentId: freezer?.compartments.some((c) => c.id === prefs.compartmentId)
      ? prefs.compartmentId!
      : '',
  };
}

export function ItemFormPage() {
  const repo = useRepository();
  const navigate = useNavigate();
  const { id } = useParams();
  const editing = Boolean(id);

  const [freezers, setFreezers] = useState<FreezerWithCompartments[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [detailSuggestions, setDetailSuggestions] = useState<string[]>([]);
  const [quantityDefaults, setQuantityDefaults] = useState<QuantityDefault[]>([]);
  const [fields, setFields] = useState<Fields | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const printer = usePrinter();

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [f, c, n, d, q, item] = await Promise.all([
          repo.listFreezers(),
          repo.listCategories(),
          repo.listItemNames(),
          repo.listItemDetails(),
          // Only a convenience: the form works without it.
          repo.listQuantityDefaults().catch(() => []),
          id ? repo.getItem(id) : Promise.resolve(null),
        ]);
        if (!active) return;
        setFreezers(f);
        setCategories(c);
        setNames(n);
        setDetailSuggestions(d);
        setQuantityDefaults(q);
        if (id && !item) {
          setError(NOT_IN_STOCK);
          return;
        }
        setFields(
          item
            ? {
                name: item.name,
                details: item.details ?? '',
                amount: String(item.weight_g ?? item.volume_ml ?? ''),
                measure: item.volume_ml !== null ? 'volume' : 'weight',
                count: String(item.count ?? ''),
                countUnit: item.count_unit ?? 'Portion',
                categoryId: item.category_id,
                freezerId: item.freezer.id,
                compartmentId: item.compartment_id,
                frozenAt: item.frozen_at,
              }
            : { ...emptyItemFields, ...defaultQuantityFields, ...initialSelection(f, c), frozenAt: todayIso() },
        );
      } catch {
        if (active) setError(LOAD_FAILED);
      }
    })();
    return () => {
      active = false;
    };
  }, [repo, id]);

  if (!fields) {
    return (
      <>
        <h1>{editing ? 'Bearbeiten' : 'Einfrieren'}</h1>
        {error ? <p className="error">{error}</p> : <p className="status">Laden …</p>}
      </>
    );
  }

  const set = (patch: Partial<Fields>) => setFields({ ...fields, ...patch });
  /** A new name takes over measure and unit of its newest earlier entry, if there is one. */
  const setName = (name: string) => {
    const known = defaultFor(quantityDefaults, name);
    set({
      name,
      ...(known?.measure ? { measure: known.measure } : {}),
      ...(known?.count_unit ? { countUnit: known.count_unit } : {}),
    });
  };
  const compartments = freezers.find((f) => f.id === fields.freezerId)?.compartments ?? [];

  async function save(print: boolean) {
    const current = fields!;
    const problem = validate(current);
    setNotice('');
    if (problem) {
      setError(problem);
      return;
    }
    setError('');
    setBusy(true);
    // Connect before saving: picking a Bluetooth printer needs a fresh tap, and a slow save
    // would let that expire. Saving happens either way.
    let connected = false;
    let connectError = '';
    if (print) {
      setConnecting(true);
      try {
        connected = await printer.ensureConnected();
      } catch (e) {
        connectError = printFailure(e);
      } finally {
        setConnecting(false);
      }
    }
    let saved;
    try {
      saved = id ? await repo.updateItem(id, toInput(current)) : await repo.createItem(toInput(current));
    } catch {
      setError(SAVE_FAILED);
      setBusy(false);
      return;
    }
    saveFormPrefs({
      categoryId: current.categoryId,
      freezerId: current.freezerId,
      compartmentId: current.compartmentId,
    });
    if (!id) {
      setNotice(`Gespeichert: ${saved.name} (${saved.short_code})`);
      setFields((prev) => (prev ? { ...prev, ...emptyItemFields } : prev));
      setNames(distinctValues([...names, saved.name]));
      setDetailSuggestions(distinctValues([...detailSuggestions, saved.details]));
    }
    // The item is stored at this point; a print problem must not look like a failed save.
    if (print && (connectError || !connected)) {
      setError(connectError ? `Gespeichert, aber Drucken fehlgeschlagen: ${connectError}` : NOT_PRINTED);
      setBusy(false);
      return;
    }
    if (print) {
      setPrinting(true);
      try {
        const view = await repo.getItem(saved.id);
        if (view) await printer.print(view);
      } catch (e) {
        setError(`Gespeichert, aber Drucken fehlgeschlagen: ${printFailure(e)}`);
        setBusy(false);
        setPrinting(false);
        return;
      }
      setPrinting(false);
    }
    setBusy(false);
    if (id) navigate(`/item/${id}`);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    save(false);
  }

  return (
    <>
      <h1>{editing ? 'Bearbeiten' : 'Einfrieren'}</h1>
      {notice && <p className="notice">{notice}</p>}
      <form className="card form" onSubmit={submit} noValidate>
        <label>
          Name
          <input
            value={fields.name}
            list="name-suggestions"
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <datalist id="name-suggestions">
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </datalist>
        <label>
          Details
          <input
            value={fields.details}
            list="details-suggestions"
            autoComplete="off"
            onChange={(e) => set({ details: e.target.value })}
          />
        </label>
        <datalist id="details-suggestions">
          {detailSuggestions.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </datalist>
        <fieldset className="quantity">
          <div className="measure">
            <label>
              <input
                type="radio"
                name="measure"
                checked={fields.measure === 'weight'}
                onChange={() => set({ measure: 'weight' })}
              />
              Gewicht (g)
            </label>
            <label>
              <input
                type="radio"
                name="measure"
                checked={fields.measure === 'volume'}
                onChange={() => set({ measure: 'volume' })}
              />
              Volumen (ml)
            </label>
          </div>
          <div className="row three-cols">
            <label>
              Menge
              <input
                value={fields.amount}
                inputMode="numeric"
                autoComplete="off"
                placeholder={fields.measure === 'weight' ? 'g' : 'ml'}
                onChange={(e) => set({ amount: e.target.value })}
              />
            </label>
            <label>
              Anzahl
              <input
                value={fields.count}
                inputMode="numeric"
                autoComplete="off"
                onChange={(e) => set({ count: e.target.value })}
              />
            </label>
            <label>
              Einheit
              <select value={fields.countUnit} onChange={(e) => set({ countUnit: e.target.value as CountUnit })}>
                {COUNT_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>
        <label>
          Kategorie
          <select value={fields.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
            <option value="">Bitte wählen</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="row two-cols">
          <label>
            Gerät
            <select
              value={fields.freezerId}
              onChange={(e) => {
                const freezer = freezers.find((f) => f.id === e.target.value);
                set({
                  freezerId: e.target.value,
                  compartmentId: freezer?.compartments.length === 1 ? freezer.compartments[0].id : '',
                });
              }}
            >
              <option value="">Bitte wählen</option>
              {freezers.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Fach
            <select value={fields.compartmentId} onChange={(e) => set({ compartmentId: e.target.value })}>
              <option value="">Bitte wählen</option>
              {compartments.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Eingefroren am
          <input type="date" value={fields.frozenAt} onChange={(e) => set({ frozenAt: e.target.value })} />
        </label>
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button type="submit" disabled={busy}>
            Speichern
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy || !canPrint(printer.state)}
            onClick={() => save(true)}
          >
            {connecting ? 'Verbinde …' : printing ? 'Druckt …' : 'Speichern & Label drucken'}
          </button>
        </div>
        <PrinterHint state={printer.state} />
      </form>
    </>
  );
}
