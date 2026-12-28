import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import Icon from './Icon';

const pad = n => String(n).padStart(2, '0');
const iso = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parse = value => value ? new Date(`${value}T12:00:00`) : null;
const label = value => { const date = parse(value); return date ? `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}` : 'Select date'; };
const rangeLabel = (from, to) => {
  if (!from && !to) return 'Select date range';
  if (!to) return `${label(from)}  →  End date`;
  return `${label(from)}  →  ${label(to)}`;
};
const monthName = month => new Date(2020, month, 1).toLocaleDateString('en-IN', { month: 'long' });
const sameDay = (a, b) => a && b && iso(a) === iso(b);
const clampDate = (date, min, max) => min && iso(date) < min ? parse(min) : max && iso(date) > max ? parse(max) : date;

function calendarPosition(element) {
  if (!element) return null;
  const popup = element.querySelector('.date-picker-calendar')?.getBoundingClientRect();
  const rect = element.getBoundingClientRect(), width = popup?.width || Math.min(256, window.innerWidth - 16), height = popup?.height || 270;
  const below = rect.bottom + 6, above = rect.top - height - 6;
  return { left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)),
    top: Math.max(8, Math.min(below + height <= window.innerHeight - 8 ? below : above >= 8 ? above : below, window.innerHeight - height - 8)) };
}

function useCalendarPosition(open, ref, setPosition) {
  useEffect(() => {
    if (!open) return;
    const update = () => setPosition(calendarPosition(ref.current));
    update();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    const calendar = ref.current?.querySelector('.date-picker-calendar');
    if (calendar) observer?.observe(calendar);
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => { observer?.disconnect(); window.removeEventListener('resize', update); window.removeEventListener('scroll', update, true); };
  }, [open, ref, setPosition]);
}

function Calendar({ value, month: visibleMonth, onSelect, min, max, rangeStart, rangeEnd, onMonthChange, style, keyboardNavigation = false, activeDate = '', onActiveDateChange, onKeyDown }) {
  const selected = parse(value), start = parse(rangeStart), end = parse(rangeEnd);
  const month = visibleMonth || selected || start || new Date();
  const [view, setView] = useState('days'), [year, setYear] = useState(month.getFullYear());
  const [yearStart, setYearStart] = useState(Math.floor(month.getFullYear() / 12) * 12);
  const calendarRef = useRef(null);
  useEffect(() => {
    if (view !== 'days') {
      const calendar = calendarRef.current;
      (calendar?.querySelector('.date-picker-choice.is-selected:not(:disabled)') || calendar?.querySelector('.date-picker-choice:not(:disabled)'))?.focus();
    }
  }, [view]);
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const startOffset = first.getDay();
  const cells = Array.from({ length: 42 }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index - startOffset + 1));
  const openYears = () => { setYear(month.getFullYear()); setYearStart(Math.floor(month.getFullYear() / 12) * 12); setView('years'); };
  const openMonths = () => { setYear(month.getFullYear()); setView('months'); };
  const monthAllowed = (y, m) => (!min || iso(new Date(y, m + 1, 0)) >= min) && (!max || iso(new Date(y, m, 1)) <= max);
  const navigate = direction => {
    if (view === 'years') setYearStart(n => Math.max(0, Math.min(9984, n + direction * 12)));
    else if (view === 'months') setYear(n => Math.max(1, Math.min(9999, n + direction)));
    else onMonthChange(clampDate(new Date(month.getFullYear(), month.getMonth() + direction, 1), min, max));
  };
  const chooseMonth = m => { onMonthChange(clampDate(new Date(year, m, 1), min, max)); setView('days'); };
  const choiceKeys = event => {
    const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 };
    if (!(event.key in offsets)) return;
    const choices = [...calendarRef.current.querySelectorAll('.date-picker-choice')], index = choices.indexOf(event.target);
    if (index < 0) return;
    event.preventDefault();
    let next = index + offsets[event.key];
    while (next >= 0 && next < choices.length && choices[next].disabled) next += offsets[event.key];
    choices[next]?.focus();
  };
  return <div ref={calendarRef} className="date-picker-calendar" style={style} role="dialog" aria-label="Choose date">
    <div className="date-picker-header">
      <button type="button" className="date-picker-nav" disabled={view === 'days' && !monthAllowed(month.getFullYear(), month.getMonth() - 1)} onClick={() => navigate(-1)} aria-label={`Previous ${view === 'days' ? 'month' : view === 'months' ? 'year' : 'years'}`}>‹</button>
      {view === 'days' ? <div className="date-picker-heading">
        <button type="button" onClick={openMonths} aria-label="Choose month">{monthName(month.getMonth())}</button>
        <button type="button" onClick={openYears} aria-label="Choose year">{month.getFullYear()}</button>
      </div> : view === 'months' ? <button type="button" className="date-picker-heading" onClick={() => { setYearStart(Math.floor(year / 12) * 12); setView('years'); }}>{year}</button>
        : <strong>{Math.max(1, yearStart)}–{Math.min(9999, yearStart + 11)}</strong>}
      <button type="button" className="date-picker-nav" disabled={view === 'days' && !monthAllowed(month.getFullYear(), month.getMonth() + 1)} onClick={() => navigate(1)} aria-label={`Next ${view === 'days' ? 'month' : view === 'months' ? 'year' : 'years'}`}>›</button>
    </div>
    {view !== 'days' ? <div className="date-picker-choices" onKeyDown={choiceKeys}>
      {view === 'months' ? Array.from({length:12}, (_, m) => <button type="button" key={m} disabled={!monthAllowed(year,m)}
        className={`date-picker-choice ${year === month.getFullYear() && m === month.getMonth() ? 'is-selected' : ''}`} onClick={() => chooseMonth(m)}>{monthName(m).slice(0,3)}</button>)
        : Array.from({length:12}, (_, i) => yearStart + i).filter(y => y >= 1 && y <= 9999).map(y => <button type="button" key={y}
          disabled={!Array.from({length:12}, (_, m) => monthAllowed(y,m)).some(Boolean)}
          className={`date-picker-choice ${y === year ? 'is-selected' : ''}`} onClick={() => { setYear(y); setView('months'); }}>{y}</button>)}
    </div> : <>
    <div className="date-picker-weekdays">{['Su','Mo','Tu','We','Th','Fr','Sa'].map(day => <span key={day}>{day}</span>)}</div>
    <div className="date-picker-grid" onKeyDown={onKeyDown}>{cells.map((date, index) => {
      const current = iso(date), outside = date.getMonth() !== month.getMonth(), disabled = Boolean((min && current < min) || (max && current > max));
      const inRange = start && end && date >= start && date <= end;
      return <button type="button" key={index} data-date={current} tabIndex={keyboardNavigation ? current === activeDate ? 0 : -1 : undefined} disabled={disabled} className={`date-picker-day ${outside ? 'is-outside' : ''} ${sameDay(date, selected) || sameDay(date, start) || sameDay(date, end) ? 'is-selected' : ''} ${inRange ? 'is-range' : ''}`} onFocus={() => onActiveDateChange?.(current)} onClick={() => onSelect(current)}>{date.getDate()}</button>;
    })}</div>
    <div className="date-picker-footer"><button type="button" onClick={() => onSelect('')}>Clear</button><button type="button" disabled={Boolean((min && iso(new Date()) < min) || (max && iso(new Date()) > max))} onClick={() => onSelect(iso(new Date()))}>Today</button></div>
    </>}
  </div>;
}

export const DatePicker = forwardRef(function DatePicker({ id, value = '', onChange, onKeyDown, onSelectNext, onKeyUp, onBlur, onFocus, required = false, 'aria-invalid': ariaInvalid, 'aria-describedby': ariaDescribedBy, keyboardNavigation = false, native = false, min, max, placeholder = 'Select date', ariaLabel = 'Date', disabled = false, className = '' }, forwardedRef) {
  const [open, setOpen] = useState(false), [month, setMonth] = useState(() => parse(value) || new Date()), [position, setPosition] = useState(null), ref = useRef(null);
  const triggerRef = useRef(null),nativeRef=useRef(null);
  const [activeDate,setActiveDate]=useState(value||min||iso(new Date()));
  useCalendarPosition(open, ref, setPosition);
  useImperativeHandle(forwardedRef, () => ({ focus: () => (nativeRef.current||triggerRef.current)?.focus(), get element(){return nativeRef.current||triggerRef.current;}, get value(){return nativeRef.current?.value??value;}, scrollIntoView:options=>(nativeRef.current||triggerRef.current)?.scrollIntoView(options) }), [value]);
  useEffect(() => { const close = event => { if (!ref.current?.contains(event.target)) setOpen(false); }; document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close); }, []);
  useEffect(()=>{if(!open||!(keyboardNavigation||native))return;const frame=window.requestAnimationFrame(()=>ref.current?.querySelector(`[data-date="${activeDate}"]:not(:disabled)`)?.focus());return()=>window.cancelAnimationFrame(frame);},[open,keyboardNavigation,native,activeDate,month]);
  const text = value ? label(value) : placeholder;
  const typedDigits = useRef('');
  function resetDigits() { typedDigits.current = ''; }

  function handleNativeChange(event) {
    const year = event.target.value.split('-')[0];
    // Native date fields emit zero-padded partial years (e.g. 0002). Discard
    // preceding day/month keystrokes when the user starts typing the year.
    if (year && year !== value.split('-')[0] && Number(year) < 10) {
      typedDigits.current = year.slice(-1);
    }
    onChange?.(event);
  }

  function handleNativeKey(event) {
    const input = event.currentTarget;
    if (/^[0-9]$/.test(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Chrome otherwise rolls a fifth digit into a four-digit year. Day and month
      // already advance automatically, so only stop a completed year sequence.
      const year = input.value.split('-')[0];
      if (year && typedDigits.current === year) {
        event.preventDefault();
        return;
      }
      typedDigits.current = (typedDigits.current + event.key).slice(-4);
    } else if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
      resetDigits();
    }
    onKeyDown?.(event);
    if (event.key === 'ArrowDown' && !event.ctrlKey && !event.metaKey && (keyboardNavigation || native)) {
      event.preventDefault();
      if (!open) toggle();
    }
    if (onSelectNext && event.key === 'Enter' && !event.nativeEvent?.isComposing) {
      event.preventDefault();
      onSelectNext();
    }
  }

  const toggle = () => { if (disabled) return; const next = !open; if (next) { setPosition(calendarPosition(ref.current)); const initial=value||min||iso(new Date());setActiveDate(initial);setMonth(parse(initial)||new Date()); } setOpen(next); };
  function moveActiveDate(event){
    if(!keyboardNavigation&&!native)return;
    if(!open)return;
    const current=parse(activeDate)||parse(value)||new Date();let next=new Date(current);
    if(event.key==='ArrowLeft')next.setDate(next.getDate()-1);
    else if(event.key==='ArrowRight')next.setDate(next.getDate()+1);
    else if(event.key==='ArrowUp')next.setDate(next.getDate()-7);
    else if(event.key==='ArrowDown')next.setDate(next.getDate()+7);
    else if(event.key==='Home')next.setDate(next.getDate()-next.getDay());
    else if(event.key==='End')next.setDate(next.getDate()+6-next.getDay());
    else if(event.key==='PageUp')next.setMonth(next.getMonth()-1);
    else if(event.key==='PageDown')next.setMonth(next.getMonth()+1);
    else return;
    event.preventDefault();
    const minimum=parse(min),maximum=parse(max);
    if(minimum&&next<minimum)next=minimum;
    if(maximum&&next>maximum)next=maximum;
    const nextValue=iso(next);setActiveDate(nextValue);setMonth(new Date(next.getFullYear(),next.getMonth(),1));
  }
  if (native) return <div ref={ref} className={`date-picker-native-wrap ${className}`} onKeyDown={event => {
    if (open && event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); setOpen(false); nativeRef.current?.focus();
    }
  }}>
    <input ref={nativeRef} id={id} type="date" lang="en-GB" aria-label={ariaLabel}
      aria-invalid={ariaInvalid} aria-describedby={ariaDescribedBy} required={required}
      className={`form-input date-picker-native ${className}`} value={value} min={min} max={max || '9999-12-31'}
      disabled={disabled} onChange={handleNativeChange} onKeyDown={handleNativeKey} onKeyUp={onKeyUp}
      onPointerDown={resetDigits} onBlur={event => { resetDigits(); onBlur?.(event); }} onFocus={onFocus}/>
    <button type="button" tabIndex={-1} className="date-picker-native-toggle" disabled={disabled}
      aria-label={`Choose ${ariaLabel.toLowerCase()}`} aria-expanded={open} onClick={toggle}><Icon name="calendar"/></button>
    {open && <Calendar value={value} month={month} min={min} max={max} style={position}
      keyboardNavigation activeDate={activeDate} onActiveDateChange={setActiveDate}
      onKeyDown={moveActiveDate} onMonthChange={next => {
        setMonth(next); setActiveDate(iso(clampDate(next, min, max)));
      }} onSelect={next => {
        onChange?.({ target: { value: next } }); setOpen(false);
        window.requestAnimationFrame(() => {
          if (next && keyboardNavigation && onSelectNext) onSelectNext();
          else nativeRef.current?.focus();
        });
      }}/>}
  </div>;
  return <div className={`date-picker ${className}`.trim()} ref={ref} onKeyDown={event => {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    }
  }}><button ref={triggerRef} id={id} type="button" disabled={disabled} className={`date-picker-trigger ${value ? '' : 'is-placeholder'}`} aria-label={ariaLabel} aria-required={required || undefined} aria-expanded={open} aria-invalid={ariaInvalid} aria-describedby={ariaDescribedBy} onKeyDown={event=>{onKeyDown?.(event);if(keyboardNavigation&&!open&&event.key==='ArrowDown'){event.preventDefault();toggle();}}} onClick={toggle}><span>{text}</span><Icon name="calendar" /></button>{open && <Calendar value={value} month={month} min={min} max={max} style={position} keyboardNavigation={keyboardNavigation} activeDate={activeDate} onActiveDateChange={setActiveDate} onKeyDown={moveActiveDate} onMonthChange={next=>{setMonth(next);setActiveDate(iso(next));}} onSelect={next => { onChange?.({ target: { value: next } });if(next){setOpen(false);if(keyboardNavigation)window.requestAnimationFrame(()=>onSelectNext?.());} }} />}</div>;
});

export function DateRangePicker({ from = '', to = '', onFromChange, onToChange, onClear, max, native = false }) {
  const [open, setOpen] = useState(false), [phase, setPhase] = useState(from ? 'end' : 'start'), [month, setMonth] = useState(() => parse(from) || new Date()), [position, setPosition] = useState(null), ref = useRef(null);
  useCalendarPosition(open, ref, setPosition);
  useEffect(() => { const close = event => { if (!ref.current?.contains(event.target)) setOpen(false); }; document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close); }, []);
  const display = rangeLabel(from, to);
  const select = value => { if (phase === 'start' || !from || (from && to)) { onFromChange?.({ target: { value } }); onToChange?.({ target: { value: '' } }); setPhase('end'); } else { const next = value < from ? from : value; onToChange?.({ target: { value: next } }); setOpen(false); setPhase('start'); } };
  const toggle = () => { const next = !open; if (next) { setPosition(calendarPosition(ref.current)); setMonth(parse(from) || new Date()); } setOpen(next); };
  if(native)return <div className="date-picker date-range-picker date-range-native"><input type="date" lang="en-GB" aria-label="Start date" className="form-input date-range-native-input" value={from} max={max} onChange={onFromChange}/><span aria-hidden="true">–</span><input type="date" lang="en-GB" aria-label="End date" className="form-input date-range-native-input" value={to} max={max} onChange={onToChange}/></div>;
  return <div className="date-picker date-range-picker" ref={ref} onKeyDown={event => {
    if (open && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      ref.current?.querySelector('button')?.focus();
    }
  }}><button type="button" className={`date-picker-trigger ${from || to ? '' : 'is-placeholder'}`} aria-label="Date range" aria-expanded={open} onClick={toggle}>{display}<Icon name="calendar" /></button>{open && <Calendar value={phase === 'start' ? from : to} month={month} max={max} rangeStart={from} rangeEnd={to} style={position} onMonthChange={setMonth} onSelect={select} />}{(from || to) && <button type="button" className="date-picker-clear" onClick={() => { onClear?.(); setPhase('start'); }}>×</button>}</div>;
}
