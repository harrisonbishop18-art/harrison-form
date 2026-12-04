import { useEffect, useMemo, useRef, useState } from 'react';
import { Bar, Empty, Header, Icon, Ring, Section, Segmented, Sheet, toast } from '../components/ui';
import { update, useData } from '../lib/store';
import type { AppData, FoodEntry, FoodItem, FoodSource, MealSlot, SavedMeal } from '../lib/types';
import { addDays, prettyDate, relativeDay, toISODate, uid, weekStart } from '../lib/dates';
import { dayEntries, dayTotals, entryTotals, estimateFromText, frequentEntries, itemFromRef, loggedDays, mealForTime, resolveTargets, roundMacros, searchFoods, sumItems } from '../lib/nutrition';
import { compressImage, deletePhoto, getPhoto, savePhoto } from '../lib/photos';
import { aiConfigured, callAi, AiError } from '../lib/ai';
import { navigate } from '../lib/router';
import { decodeBarcode, lookupBarcode, productItem, type Product } from '../lib/barcode';

const MEALS: { v: MealSlot; l: string }[] = [
  { v: 'breakfast', l: 'Breakfast' },
  { v: 'lunch', l: 'Lunch' },
  { v: 'dinner', l: 'Dinner' },
  { v: 'snack', l: 'Snacks' },
];

const SOURCE_LABEL: Record<FoodSource, string> = { estimate: 'Estimate', ai_estimate: 'AI estimate', label: 'Label ✓', manual: 'Manual' };

export function SourceBadge({ s }: { s: FoodSource }) {
  return <span className={`src src-${s}`}>{SOURCE_LABEL[s]}</span>;
}

// ---------------- Voice input ----------------
type SR = { start: () => void; stop: () => void; abort: () => void; lang: string; interimResults: boolean; continuous: boolean; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null };
function getSR(): (new () => SR) | null {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function useVoice(onText: (t: string, final: boolean) => void) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<SR | null>(null);
  const supported = !!getSR();
  const start = () => {
    const C = getSR();
    if (!C) return;
    setError(null);
    try {
      const r = new C();
      r.lang = 'en-GB';
      r.interimResults = true;
      r.continuous = false;
      r.onresult = (e) => {
        let text = '';
        let final = false;
        for (let i = 0; i < e.results.length; i++) {
          text += e.results[i][0].transcript;
          final = final || e.results[i].isFinal;
        }
        onText(text, final);
      };
      r.onerror = (e) => {
        setError(e.error === 'not-allowed' ? 'Microphone permission was denied. Use the microphone key on your keyboard instead.' : e.error === 'no-speech' ? "Didn't catch that — try again." : 'Voice input stopped. You can use the keyboard microphone instead.');
        setListening(false);
      };
      r.onend = () => setListening(false);
      rec.current = r;
      r.start();
      setListening(true);
    } catch {
      setError('Voice input is not available here. Use the microphone key on your keyboard.');
    }
  };
  const stop = () => {
    rec.current?.stop();
    setListening(false);
  };
  useEffect(() => () => rec.current?.abort(), []);
  return { supported, listening, error, start, stop };
}

// ---------------- Entry editor ----------------
function ItemRow({ item, onChange, onRemove }: { item: FoodItem; onChange: (i: FoodItem) => void; onRemove: () => void }) {
  const num = (k: keyof FoodItem, label: string, step = 1) => (
    <label className="mini-field">
      <span>{label}</span>
      <input type="number" inputMode="decimal" step={step} value={(item[k] as number | undefined) ?? ''} onChange={(e) => onChange({ ...item, [k]: e.target.value === '' ? 0 : Number(e.target.value), unknown: false })} />
    </label>
  );
  return (
    <div className={`item-edit ${item.unknown ? 'unknown' : ''}`}>
      <div className="item-edit-head">
        <input className="item-name" value={item.name} onChange={(e) => onChange({ ...item, name: e.target.value })} aria-label="Food name" />
        <button className="icon-btn small" onClick={onRemove} aria-label="Remove item"><Icon name="trash" size={16} /></button>
      </div>
      {item.unknown && <div className="tiny warn">Not recognised — enter the values or remove it.</div>}
      {item.qty && <div className="tiny muted">{item.qty}{item.grams ? ` (${item.grams} g)` : ''}</div>}
      <div className="mini-grid">
        {num('kcal', 'kcal')}
        {num('protein', 'Protein g', 0.1)}
        {num('carbs', 'Carbs g', 0.1)}
        {num('fat', 'Fat g', 0.1)}
        {num('fibre', 'Fibre g', 0.1)}
      </div>
    </div>
  );
}

function FoodSearch({ onAdd }: { onAdd: (i: FoodItem) => void }) {
  const [q, setQ] = useState('');
  const [grams, setGrams] = useState<Record<string, string>>({});
  const results = searchFoods(q);
  return (
    <div className="food-search">
      <input placeholder="Search foods to add…" value={q} onChange={(e) => setQ(e.target.value)} />
      {results.map((f) => (
        <div key={f.name} className="search-row">
          <span className="grow">{f.name}</span>
          <input type="number" inputMode="numeric" className="grams" placeholder={String(f.serving)} value={grams[f.name] ?? ''} onChange={(e) => setGrams({ ...grams, [f.name]: e.target.value })} aria-label={`${f.name} grams`} />
          <span className="tiny muted">g</span>
          <button className="pill" onClick={() => { onAdd(itemFromRef(f, Number(grams[f.name]) || f.serving)); setQ(''); }}>Add</button>
        </div>
      ))}
      {q && <button className="pill" onClick={() => { onAdd({ name: q, kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 }); setQ(''); }}>+ Add “{q}” manually</button>}
    </div>
  );
}

function PhotoThumb({ id }: { id: string }) {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    getPhoto(id).then(setSrc).catch(() => {});
  }, [id]);
  return src ? <img className="meal-photo" src={src} alt="Meal" /> : null;
}

export function EntryEditor({ entry, isNew, onDone }: { entry: FoodEntry; isNew: boolean; onDone: () => void }) {
  const [e, setE] = useState<FoodEntry>(entry);
  const totals = roundMacros(sumItems(e.items));
  const setItem = (i: number, it: FoodItem) => setE({ ...e, items: e.items.map((x, j) => (j === i ? it : x)), source: e.source === 'label' ? 'label' : e.source === 'estimate' || e.source === 'ai_estimate' ? e.source : 'manual' });
  const save = () => {
    const clean = { ...e, items: e.items.filter((i) => i.name.trim()) };
    update((d) => {
      const i = d.food.findIndex((f) => f.id === clean.id);
      if (i >= 0) d.food[i] = clean;
      else d.food.push(clean);
    });
    toast(isNew ? 'Food logged' : 'Saved');
    onDone();
  };
  return (
    <div className="stack">
      {e.photoId && <PhotoThumb id={e.photoId} />}
      <label className="numfield">
        <span>Description</span>
        <input value={e.text} onChange={(x) => setE({ ...e, text: x.target.value })} />
      </label>
      <div className="chips">
        {MEALS.map((m) => (
          <button key={m.v} className={`chip-btn ${e.meal === m.v ? 'on' : ''}`} onClick={() => setE({ ...e, meal: m.v })}>{m.l}</button>
        ))}
      </div>
      <div className="entry-totals">
        <div><b>{totals.kcal}</b><small>kcal</small></div>
        <div><b>{totals.protein}g</b><small>protein</small></div>
        <div><b>{totals.carbs}g</b><small>carbs</small></div>
        <div><b>{totals.fat}g</b><small>fat</small></div>
        <div><b>{totals.fibre}g</b><small>fibre</small></div>
      </div>
      <div className="row between">
        <SourceBadge s={e.source} />
        {e.confidence && e.source !== 'label' && <span className="tiny muted">confidence: {e.confidence}</span>}
      </div>
      <label className="toggle-row">
        <input type="checkbox" checked={e.source === 'label'} onChange={(x) => setE({ ...e, source: x.target.checked ? 'label' : 'manual' })} />
        <span>These numbers are from a nutrition label (verified)</span>
      </label>
      {isNew && e.source === 'ai_estimate' && e.note && <p className="callout small"><b>To sharpen this:</b>&nbsp;{e.note} Adjust the grams or values below if so.</p>}
      {e.source === 'label' && e.note && <p className="tiny muted">{e.note}</p>}
      {e.source !== 'label' && <p className="tiny muted">Estimates are approximate. Adjust any number if you know the real quantity.</p>}
      {e.items.map((it, i) => (
        <ItemRow key={i} item={it} onChange={(x) => setItem(i, x)} onRemove={() => setE({ ...e, items: e.items.filter((_, j) => j !== i) })} />
      ))}
      <FoodSearch onAdd={(it) => setE({ ...e, items: [...e.items, it] })} />
      <FavouriteToggle entry={e} />
      <button className="btn primary" onClick={save}>{isNew ? 'Log food' : 'Save changes'}</button>
      {!isNew && (
        <button className="btn ghost danger" onClick={() => {
          if (!confirm('Delete this entry?')) return;
          update((d) => (d.food = d.food.filter((f) => f.id !== e.id)));
          if (e.photoId) deletePhoto(e.photoId).catch(() => {});
          onDone();
        }}>Delete entry</button>
      )}
    </div>
  );
}

function FavouriteToggle({ entry }: { entry: FoodEntry }) {
  const data = useData();
  const key = entry.text.trim().toLowerCase();
  const fav = data.savedMeals.find((m) => m.name.trim().toLowerCase() === key);
  if (!entry.items.length) return null;
  return (
    <button className="btn secondary" onClick={() => {
      update((d) => {
        if (fav) d.savedMeals = d.savedMeals.filter((m) => m.id !== fav.id);
        else d.savedMeals.unshift({ id: uid('m'), name: entry.text.trim() || 'Saved meal', items: structuredClone(entry.items), source: entry.source });
      });
      toast(fav ? 'Removed from favourites' : 'Saved to favourites — one tap to log it next time');
    }}>
      <Icon name="spark" size={16} /> {fav ? 'Remove from favourites' : 'Save as a favourite'}
    </button>
  );
}

// ---------------- Barcode ----------------
function BarcodeSheet({ product, onClose, onUse }: { product: Product | null; onClose: () => void; onUse: (item: FoodItem, p: Product) => void }) {
  const [grams, setGrams] = useState('');
  useEffect(() => setGrams(product?.servingG ? String(product.servingG) : '100'), [product]);
  if (!product) return null;
  const g = Number(grams) || 0;
  const it = productItem(product, g);
  return (
    <Sheet open={!!product} onClose={onClose} title="Scanned product">
      <div className="stack">
        <b>{product.name}</b>
        <div className="tiny muted">Per 100 g: {Math.round(product.per100.kcal)} kcal · P {product.per100.protein} · C {product.per100.carbs} · F {product.per100.fat}</div>
        <label className="numfield">
          <span>How much? (g)</span>
          <input type="number" inputMode="decimal" value={grams} onChange={(e) => setGrams(e.target.value)} aria-label="Grams" />
        </label>
        <div className="chips">
          {product.servingG && <button className="chip-btn" onClick={() => setGrams(String(product.servingG))}>1 serving{product.servingLabel ? ` (${product.servingLabel})` : ''}</button>}
          {product.servingG && <button className="chip-btn" onClick={() => setGrams(String(product.servingG! * 2))}>2 servings</button>}
          <button className="chip-btn" onClick={() => setGrams('100')}>100 g</button>
        </div>
        <div className="entry-totals">
          <div><b>{it.kcal}</b><small>kcal</small></div>
          <div><b>{Math.round(it.protein)}g</b><small>protein</small></div>
          <div><b>{Math.round(it.carbs)}g</b><small>carbs</small></div>
          <div><b>{Math.round(it.fat)}g</b><small>fat</small></div>
        </div>
        <button className="btn primary" disabled={!g} onClick={() => onUse(it, product)}>Continue</button>
        <p className="tiny muted">From Open Food Facts (crowd-sourced label data). Check it against the pack if something looks off.</p>
      </div>
    </Sheet>
  );
}

// ---------------- Logger ----------------
interface FoodAiResult {
  result: { items: FoodItem[]; confidence: 'low' | 'medium' | 'high'; summary: string; question?: string };
}

function Logger({ date, onReview }: { date: string; onReview: (e: FoodEntry) => void }) {
  const [text, setText] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [usedVoice, setUsedVoice] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const scanRef = useRef<HTMLInputElement>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const base = useRef('');

  const findCode = async (code: string) => {
    try {
      const p = await lookupBarcode(code);
      if (p) setProduct(p);
      else toast(`No nutrition found for ${code}. Type it in instead.`);
    } catch (e) {
      toast((e as Error).message);
    }
  };
  const scan = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const code = await decodeBarcode(f);
      if (code) await findCode(code);
      else {
        const typed = prompt("Couldn't read the barcode. Type the numbers under it:");
        if (typed) await findCode(typed.replace(/\D/g, ''));
      }
    } catch {
      toast('Barcode scanning needs a connection the first time.');
    } finally {
      setBusy(false);
    }
  };
  const applyProduct = (item: FoodItem, p: Product) => {
    setProduct(null);
    const now = new Date();
    onReview({
      id: uid('f'),
      date,
      at: date === toISODate() ? now.toISOString() : `${date}T12:00:00.000Z`,
      meal: date === toISODate() ? mealForTime(now) : 'snack',
      text: p.name,
      items: [item],
      source: 'label',
      input: 'quick',
      note: `Open Food Facts · ${p.code}`,
    });
  };
  const voice = useVoice((t, final) => {
    setText((base.current ? base.current + ' ' : '') + t);
    setUsedVoice(true);
    if (final) base.current = (base.current ? base.current + ' ' : '') + t;
  });

  const pickPhoto = async (f?: File) => {
    if (!f) return;
    try {
      setPhoto(await compressImage(f));
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const analyse = async () => {
    if (!text.trim() && !photo) return toast('Describe what you ate, or add a photo');
    setBusy(true);
    const now = new Date();
    const entry: FoodEntry = {
      id: uid('f'),
      date,
      at: date === toISODate() ? now.toISOString() : `${date}T12:00:00.000Z`,
      meal: date === toISODate() ? mealForTime(now) : 'lunch',
      text: text.trim() || 'Meal photo',
      items: [],
      source: 'estimate',
      input: photo ? 'photo' : usedVoice ? 'voice' : 'text',
    };
    try {
      if (photo) {
        entry.photoId = uid('p');
        await savePhoto(entry.photoId, photo);
      }
      let usedAi = false;
      if (aiConfigured() && navigator.onLine) {
        try {
          const r = await callAi<FoodAiResult>({ action: 'food', text: text.trim() || undefined, image: photo ?? undefined });
          entry.items = r.result.items.map((i) => ({ ...i, kcal: Math.round(i.kcal) }));
          entry.confidence = r.result.confidence;
          entry.source = 'ai_estimate';
          if (r.result.question?.trim()) entry.note = r.result.question.trim();
          if (!text.trim()) entry.text = r.result.summary;
          usedAi = true;
        } catch (e) {
          toast(e instanceof AiError ? `${e.message} Using the built-in estimate instead.` : 'AI unavailable — using the built-in estimate.');
        }
      }
      if (!usedAi) {
        entry.items = text.trim() ? estimateFromText(text) : [];
        entry.source = 'estimate';
        entry.confidence = entry.items.some((i) => i.unknown) ? 'low' : 'medium';
        if (photo && !text.trim()) toast('Photo saved. Add a short description or enter the values — photo analysis needs AI (Settings → AI).');
      }
      onReview(entry);
      setText('');
      setPhoto(null);
      setUsedVoice(false);
      base.current = '';
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card logger">
      <textarea
        className="logger-text"
        placeholder="What did you eat? e.g. “2 eggs on toast and a latte” or “200g chicken, rice and broccoli”"
        value={text}
        onChange={(e) => { setText(e.target.value); base.current = e.target.value; }}
        rows={3}
      />
      {photo && (
        <div className="photo-preview">
          <img src={photo} alt="Meal to analyse" />
          <button className="icon-btn small" onClick={() => setPhoto(null)} aria-label="Remove photo"><Icon name="close" size={16} /></button>
        </div>
      )}
      <div className="logger-actions">
        <button className="icon-pill" onClick={() => fileRef.current?.click()} aria-label="Add photo">
          <Icon name="camera" /> Photo
        </button>
        {voice.supported ? (
          <button className={`icon-pill ${voice.listening ? 'live' : ''}`} onClick={() => (voice.listening ? voice.stop() : voice.start())} aria-label="Voice input">
            <Icon name="mic" /> {voice.listening ? 'Listening…' : 'Speak'}
          </button>
        ) : (
          <button className="icon-pill" onClick={() => { (document.querySelector('.logger-text') as HTMLTextAreaElement)?.focus(); toast('Tap the 🎤 on your keyboard to dictate'); }} aria-label="Voice input">
            <Icon name="mic" /> Speak
          </button>
        )}
        <button className="icon-pill" onClick={() => scanRef.current?.click()} aria-label="Scan barcode" disabled={busy}>
          <Icon name="barcode" /> Scan
        </button>
        <button className="btn primary grow" onClick={analyse} disabled={busy}>
          {busy ? 'Estimating…' : 'Estimate'}
        </button>
      </div>
      {voice.error && <p className="tiny warn">{voice.error}</p>}
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={scanRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { scan(e.target.files?.[0]); e.target.value = ''; }} />
      <BarcodeSheet product={product} onClose={() => setProduct(null)} onUse={applyProduct} />
      <p className="tiny muted">
        {aiConfigured() ? 'AI estimates from text or photos. ' : 'Built-in estimates from text (works offline). '}
        You can edit everything before saving.
      </p>
    </div>
  );
}

// ---------------- Day view ----------------
function MacroDash({ data, date }: { data: AppData; date: string }) {
  const t = resolveTargets(data.profile, data.targets);
  const m = roundMacros(dayTotals(data, date));
  return (
    <div className="card macro-dash">
      <div className="macro-top">
        <Ring value={m.kcal} max={t.kcal} size={108} stroke={9} label={<b>{m.kcal}</b>} sub={t.kcal ? `of ${t.kcal} kcal` : 'kcal'} />
        <div className="macro-protein">
          <div className="eyebrow">Protein</div>
          <div className="big-num">{m.protein}<span>/ {t.protein} g</span></div>
          <Bar value={m.protein} max={t.protein} tone="protein" />
          <div className="tiny muted">{Math.max(0, t.protein - m.protein)} g to go</div>
        </div>
      </div>
      <div className="macro-rows">
        {([
          ['Carbs', m.carbs, t.carbs, 'carbs'],
          ['Fat', m.fat, t.fat, 'fat'],
          ['Fibre', m.fibre, t.fibre, 'fibre'],
        ] as const).map(([l, v, max, tone]) => (
          <div key={l} className="macro-row">
            <span>{l}</span>
            <Bar value={v} max={max ?? v * 1.5 + 1} tone={tone} />
            <b>{v}{max ? <small>/{max}g</small> : <small>g</small>}</b>
          </div>
        ))}
      </div>
      {!t.kcal && (
        <button className="link-btn tiny" onClick={() => navigate('settings')}>Add height, age & sex in Settings for a calorie target →</button>
      )}
    </div>
  );
}

export function copyEntries(es: FoodEntry[], date: string, meal?: MealSlot) {
  const now = new Date();
  const today = toISODate();
  update((d) => {
    for (const e of es) d.food.push({ ...structuredClone(e), id: uid('f'), date, at: date === today ? now.toISOString() : `${date}T12:00:00.000Z`, meal: meal ?? e.meal, input: 'quick', photoId: undefined });
  });
}

function DayEntries({ data, date, onEdit }: { data: AppData; date: string; onEdit: (e: FoodEntry) => void }) {
  const entries = dayEntries(data, date);
  const today = toISODate();
  const prev = dayEntries(data, addDays(date, -1));
  if (!entries.length)
    return (
      <>
        {prev.length > 0 && (
          <button className="btn secondary wide" onClick={() => { copyEntries(prev, date); toast(`Copied ${prev.length} item${prev.length > 1 ? 's' : ''} from the day before`); }}>
            Same as {date === today ? 'yesterday' : 'the day before'} ({Math.round(sumItems(prev.map(entryTotals)).kcal)} kcal)
          </button>
        )}
        <Empty icon="food" title="Nothing logged yet">Type, speak, scan or snap your first meal above.</Empty>
      </>
    );
  return (
    <>
      {MEALS.map((m) => {
        const es = entries.filter((e) => e.meal === m.v);
        if (!es.length) return null;
        const tot = roundMacros(sumItems(es.map(entryTotals)));
        return (
          <div key={m.v} className="meal-group">
            <div className="meal-head">
              <h3>{m.l}</h3>
              <span className="tiny muted">{tot.kcal} kcal · {tot.protein} g protein</span>
              {date !== today && (
                <button className="link-btn tiny" onClick={() => { copyEntries(es, today, m.v); toast(`${m.l} copied to today`); }}>Copy to today</button>
              )}
            </div>
            <div className="card flush list">
              {es.map((e) => {
                const t = roundMacros(entryTotals(e));
                return (
                  <button key={e.id} className="list-item food-item" onClick={() => onEdit(e)}>
                    {e.photoId ? <Icon name="camera" size={18} /> : e.input === 'voice' ? <Icon name="mic" size={18} /> : <Icon name="food" size={18} />}
                    <div className="grow">
                      <b className="ellipsis">{e.text}</b>
                      <div className="tiny muted">
                        {e.items.length ? `${t.kcal} kcal · P ${t.protein} · C ${t.carbs} · F ${t.fat}` : 'No nutrition yet — tap to add'}
                      </div>
                    </div>
                    <SourceBadge s={e.source} />
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}

function History({ data, onPickDay }: { data: AppData; onPickDay: (d: string) => void }) {
  const today = toISODate();
  const t = resolveTargets(data.profile, data.targets);
  const weeks = [0, 1, 2, 3].map((i) => {
    const start = addDays(weekStart(today), -7 * i);
    const dates = Array.from({ length: 7 }, (_, j) => addDays(start, j)).filter((d) => d <= today);
    const logged = loggedDays(data, dates);
    const tots = logged.map((d) => dayTotals(data, d));
    const avg = (k: 'kcal' | 'protein' | 'carbs' | 'fat') => (tots.length ? Math.round(tots.reduce((s, x) => s + x[k], 0) / tots.length) : null);
    return { start, logged: logged.length, kcal: avg('kcal'), protein: avg('protein'), carbs: avg('carbs'), fat: avg('fat') };
  });
  const last14 = Array.from({ length: 14 }, (_, i) => addDays(today, -13 + i));
  const maxP = Math.max(t.protein, ...last14.map((d) => dayTotals(data, d).protein));
  const freq = frequentEntries(data, 8);
  return (
    <>
      <Section title="Protein — last 14 days">
        <div className="card">
          <div className="pbars">
            {last14.map((d) => {
              const p = Math.round(dayTotals(data, d).protein);
              return (
                <button key={d} className="pbar" onClick={() => onPickDay(d)} aria-label={`${prettyDate(d)}: ${p} g`}>
                  <div className="pbar-col">
                    <div className="pbar-target" style={{ bottom: `${(t.protein / maxP) * 100}%` }} />
                    <div className={`pbar-fill ${p >= t.protein * 0.9 ? 'hit' : ''}`} style={{ height: `${(p / maxP) * 100}%` }} />
                  </div>
                  <small>{prettyDate(d, { weekday: 'narrow' })}</small>
                </button>
              );
            })}
          </div>
          <p className="tiny muted center">Line = your {t.protein} g target. Tap a day to view it.</p>
        </div>
      </Section>
      <Section title="Weekly averages">
        <div className="card flush table-wrap">
          <table className="table">
            <thead>
              <tr><th>Week</th><th>Days</th><th>kcal</th><th>Prot g</th><th>Carb g</th><th>Fat g</th></tr>
            </thead>
            <tbody>
              {weeks.map((w, i) => (
                <tr key={w.start}>
                  <td>{i === 0 ? 'This' : prettyDate(w.start, { day: 'numeric', month: 'short' })}</td>
                  <td>{w.logged}</td>
                  <td>{w.kcal ?? '—'}</td>
                  <td>{w.protein ?? '—'}</td>
                  <td>{w.carbs ?? '—'}</td>
                  <td>{w.fat ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tiny muted pad">Averages use days with food logged.</p>
        </div>
      </Section>
      <Section title="What you eat most">
        {freq.length ? (
          <div className="card flush list">
            {freq.map((e) => (
              <div key={e.id} className="list-item static">
                <div className="grow">
                  <b className="ellipsis">{e.text}</b>
                  <div className="tiny muted">{Math.round(entryTotals(e).kcal)} kcal · {Math.round(entryTotals(e).protein)} g protein</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Empty icon="food" title="Not enough history yet" />
        )}
      </Section>
    </>
  );
}

export function FoodScreen() {
  const data = useData();
  const today = toISODate();
  const [date, setDate] = useState(today);
  const [tab, setTab] = useState<'day' | 'history'>('day');
  const [review, setReview] = useState<{ entry: FoodEntry; isNew: boolean } | null>(null);
  const freq = useMemo(() => frequentEntries(data, 6), [data]);

  const relog = (e: FoodEntry) => {
    const now = new Date();
    update((d) => {
      d.food.push({ ...structuredClone(e), id: uid('f'), date, at: date === today ? now.toISOString() : `${date}T12:00:00.000Z`, meal: date === today ? mealForTime(now) : e.meal, input: 'quick', photoId: undefined });
    });
    toast(`Logged ${e.text}`);
  };
  const relogSaved = (m: SavedMeal) => {
    const now = new Date();
    update((d) => {
      d.food.push({ id: uid('f'), date, at: date === today ? now.toISOString() : `${date}T12:00:00.000Z`, meal: date === today ? mealForTime(now) : 'lunch', text: m.name, items: structuredClone(m.items), source: m.source, input: 'quick' });
    });
    toast(`Logged ${m.name}`);
  };

  return (
    <div className="screen">
      <Header title="Nutrition" subtitle={relativeDay(date, today)} />
      <Segmented value={tab} onChange={setTab} options={[{ value: 'day', label: 'Day' }, { value: 'history', label: 'History' }]} />

      {tab === 'day' ? (
        <>
          <div className="week-nav">
            <button className="icon-btn" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day"><Icon name="back" /></button>
            <div className="center">
              <b>{prettyDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</b>
              {date !== today && <button className="link-btn tiny" onClick={() => setDate(today)}>Back to today</button>}
            </div>
            <button className="icon-btn" onClick={() => setDate(addDays(date, 1))} disabled={date >= today} aria-label="Next day"><Icon name="chevron" /></button>
          </div>
          <MacroDash data={data} date={date} />
          <Logger date={date} onReview={(entry) => setReview({ entry, isNew: true })} />
          {(freq.length > 0 || data.savedMeals.length > 0) && (
            <div className="quick-relog">
              <div className="tiny muted">Quick add</div>
              <div className="chips scroll">
                {data.savedMeals.map((m) => (
                  <button key={m.id} className="chip-btn fav" onClick={() => relogSaved(m)}>
                    ★ {m.name.length > 28 ? m.name.slice(0, 26) + '…' : m.name}
                  </button>
                ))}
                {freq.filter((e) => !data.savedMeals.some((m) => m.name.trim().toLowerCase() === e.text.trim().toLowerCase())).map((e) => (
                  <button key={e.id} className="chip-btn" onClick={() => relog(e)}>
                    + {e.text.length > 28 ? e.text.slice(0, 26) + '…' : e.text}
                  </button>
                ))}
              </div>
            </div>
          )}
          <DayEntries data={data} date={date} onEdit={(entry) => setReview({ entry, isNew: false })} />
        </>
      ) : (
        <History data={data} onPickDay={(d) => { setDate(d); setTab('day'); }} />
      )}

      <Sheet open={!!review} onClose={() => setReview(null)} title={review?.isNew ? 'Check & save' : 'Edit food'}>
        {review && <EntryEditor key={review.entry.id} entry={review.entry} isNew={review.isNew} onDone={() => setReview(null)} />}
      </Sheet>
    </div>
  );
}
