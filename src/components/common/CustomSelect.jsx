import Icon from '../ui/Icon';
import {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  useId,
  forwardRef,
  useImperativeHandle,
} from 'react';
import { createPortal } from 'react-dom';
import { filterSelectOptions } from '../../utils/filterSelectOptions';

/**
 * Keyboard-accessible dropdown supporting:
 * - Programmatic open() via ref (for Enter-key flow between fields)
 * - ArrowUp / ArrowDown navigation across options + optional custom action row
 * - Enter to select highlighted option (or trigger onCreateCustom)
 * - Escape to close ONLY the dropdown (stopPropagation so parent modal stays open)
 */
const CustomSelect = forwardRef(function CustomSelect(
  {
    options = [],
    renderOption,
    value,
    multiple = false,
    selectionLabel,
    onTabNext,
    onChange,
    onSelectAndNext,
    placeholder = 'Select...',
    disabled = false,
    disabledPlaceholder = '',
    createLabel = '',
    createWhenNoMatch = false,
    onCreateCustom,
    className = '',
    autoOpenOnMount = false,
    autoFocus = false,
    searchable = false,
    searchMaxLength = 80,
    ariaLabel,
    typeahead = false,
    triggerClassName = '',
    menuClassName = '',
    triggerId,
    required = false,
    onFocus,
    onBlur,
    onOpenChange,
    menuPlacement = 'inline',
  },
  ref
) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const listId = useId();
  const [menuStyle, setMenuStyle] = useState(null);
  const openChangeRef = useRef(onOpenChange);
  useLayoutEffect(() => { openChangeRef.current = onOpenChange; });
  useLayoutEffect(() => { openChangeRef.current?.(isOpen); }, [isOpen]);
  const latestOptions = useRef({ options, value });
  useEffect(() => { latestOptions.current = { options, value }; }, [options, value]);

  const hasCreateOption = Boolean(createLabel && onCreateCustom && (!createWhenNoMatch ||
    (query.trim() && !options.some(option => [option.label, option.value].some(text => String(text).trim().toLowerCase() === query.trim().toLowerCase())))));
  const visibleOptions = searchable || typeahead ? filterSelectOptions(options, query) : options;
  const totalItems = visibleOptions.length + (hasCreateOption ? 1 : 0);

  const selectedValues = multiple && Array.isArray(value) ? value : [];
  const isSelected = option => multiple ? selectedValues.includes(option.value) : option.value === value;
  const names = multiple && !selectionLabel && selectedValues.length
    ? new Map(options.map(option => [option.value, option.selectionName ?? option.label]))
    : null;
  const summary = selectionLabel || (names && selectedValues.map(id => names.get(id)).filter(Boolean).join(', '));
  const selectedOption = multiple
    ? selectedValues.length ? { label: summary } : undefined
    : options.find((opt) => opt.value === value);
  const showingNames = multiple && !!summary && (!isOpen || !query);

  // Keep the full summary available for native Left/Right caret navigation.
  useLayoutEffect(() => {
    if (showingNames && searchable) {
      buttonRef.current?.setSelectionRange(0, 0);
      if (buttonRef.current) buttonRef.current.scrollLeft = 0;
    }
  }, [summary, showingNames, searchable]);

  function closeOnDoubleClick(event) {
    if (!multiple || disabled) return;
    event.preventDefault();
    event.stopPropagation();
    setIsOpen(false);
    setQuery('');
  }

  function search(text) {
    setQuery(text.slice(0, searchMaxLength));
    setHighlightedIndex(0);
    setIsOpen(true);
  }

  useImperativeHandle(ref, () => ({
    focus: () => {
      buttonRef.current?.focus();
    },
    open: () => {
      if (disabled) return;
      buttonRef.current?.focus();
      setQuery('');
      const currentIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
      setHighlightedIndex(currentIdx >= 0 ? currentIdx : Math.max(0, options.findIndex(opt => !opt.disabled)));
      setIsOpen(true);
    },
    close: () => { setIsOpen(false); setQuery(''); },
  }));

  useEffect(() => {
    if (autoOpenOnMount && !disabled) {
      const timer = window.setTimeout(() => {
        buttonRef.current?.focus();
        const { options: openingOptions, value: openingValue } = latestOptions.current;
        const currentIdx = openingOptions.findIndex(opt => opt.value === openingValue && !opt.disabled);
        setHighlightedIndex(currentIdx >= 0 ? currentIdx : Math.max(0, openingOptions.findIndex(opt => !opt.disabled)));
        setIsOpen(true);
      }, 20);
      return () => window.clearTimeout(timer);
    }
  }, [autoOpenOnMount, disabled]);

  // Close on outside click
  useEffect(() => {
    if (!isOpen) return;
    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target) && !listRef.current?.contains(e.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  // Reserve space inside scrollable forms and reveal the entire open menu.
  useEffect(() => {
    if (isOpen && menuPlacement === 'inline') {
      containerRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    }
  }, [isOpen, menuPlacement]);

  useLayoutEffect(() => {
    if (!isOpen || menuPlacement !== 'floating') return;
    function positionMenu() {
      // Searchable selects put the input and caret inside a flex trigger. The
      // input itself is narrower than its parent by the caret/padding width,
      // so measure the whole trigger to keep the floating menu aligned.
      const trigger = buttonRef.current?.closest('.dropdown-trigger') || buttonRef.current;
      const rect = trigger?.getBoundingClientRect();
      if (!rect) return;
      const below = window.innerHeight - rect.bottom - 12, above = rect.top - 12;
      const useAbove = below < Math.min(208, totalItems * 32 + 8) && above > below;
      const width = Math.min(rect.width, window.innerWidth - 24);
      const nextStyle = { position: 'fixed', zIndex: 100, boxSizing: 'border-box', width, minWidth: width, maxWidth: width, left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
        top: useAbove ? undefined : rect.bottom + 4, bottom: useAbove ? window.innerHeight - rect.top + 4 : undefined,
        maxHeight: Math.max(32, Math.min(208, useAbove ? above : below)) };
      setMenuStyle(previous => previous && Object.keys(nextStyle).every(key => previous[key] === nextStyle[key]) ? previous : nextStyle);
    }
    // Measure and commit before paint, including the very first opening/remount.
    positionMenu();
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    return () => { window.removeEventListener('resize', positionMenu); window.removeEventListener('scroll', positionMenu, true); };
  }, [isOpen, menuPlacement, totalItems]);

  // Scroll only the options list when navigating, keeping its trigger visible.
  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    const item = listRef.current.querySelectorAll('[role=option], .dropdown-create')[highlightedIndex];
    if (item) {
      const list = listRef.current;
      const itemTop = item.offsetTop;
      const itemBottom = itemTop + item.offsetHeight;
      if (itemTop < list.scrollTop) list.scrollTop = itemTop;
      else if (itemBottom > list.scrollTop + list.clientHeight) {
        list.scrollTop = itemBottom - list.clientHeight;
      }
    }
  }, [isOpen, highlightedIndex]);

  function selectByIndex(idx) {
    if (hasCreateOption && idx === visibleOptions.length) {
      const createValue = query.trim();
      setIsOpen(false);
      setQuery('');
      onCreateCustom?.(createValue);
      return;
    }
    const chosen = visibleOptions[idx];
    if (!chosen || chosen.disabled) return;
    if (multiple) {
      onChange?.(selectedValues.includes(chosen.value) ? selectedValues.filter(item => item !== chosen.value) : [...selectedValues, chosen.value], chosen.value);
      return;
    }
    onChange?.(chosen.value);
    setIsOpen(false);
    setQuery('');
    if (onSelectAndNext) {
      window.setTimeout(() => onSelectAndNext(chosen.value), 0);
    }
  }

  function moveHighlight(direction) {
    let next = highlightedIndex;
    for (let index = 0; index < totalItems; index++) {
      next = (next + direction + totalItems) % totalItems;
      if (!visibleOptions[next]?.disabled) { setHighlightedIndex(next); return; }
    }
  }

  function handleKeyDown(e) {
    if (disabled) return;
    if (e.nativeEvent?.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (multiple && e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      setIsOpen(false);
      setQuery('');
      onSelectAndNext?.();
      return;
    }
    if (typeahead && !searchable && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); setQuery(previous => (isOpen ? previous : '') + e.key); setHighlightedIndex(0); setIsOpen(true); return;
    }
    if (typeahead && !searchable && e.key === 'Backspace' && isOpen) {
      e.preventDefault(); setQuery(previous => previous.slice(0, -1)); setHighlightedIndex(0); return;
    }

    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        setQuery('');
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setQuery('');
        const currentIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
        setHighlightedIndex(currentIdx >= 0 ? currentIdx : Math.max(0, options.findIndex(opt => !opt.disabled)));
        setIsOpen(true);
      } else if (totalItems > 0) {
        moveHighlight(1);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setQuery('');
        const currentIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
        setHighlightedIndex(currentIdx >= 0 ? currentIdx : Math.max(0, options.findIndex(opt => !opt.disabled)));
        setIsOpen(true);
      } else if (totalItems > 0) {
        moveHighlight(-1);
      }
      return;
    }

    if (e.key === 'Enter' || (e.key === ' ' && !searchable)) {
      e.preventDefault();
      if (!isOpen) {
        setQuery('');
        const currentIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
        setHighlightedIndex(currentIdx >= 0 ? currentIdx : Math.max(0, options.findIndex(opt => !opt.disabled)));
        setIsOpen(true);
      } else {
        selectByIndex(highlightedIndex);
      }
      return;
    }

    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey && !e.metaKey && onTabNext) {
      e.preventDefault();
      setIsOpen(false);
      setQuery('');
      onTabNext();
      return;
    }
    if (e.key === 'Tab' && isOpen) {
      setIsOpen(false);
      setQuery('');
    }
  }

  function handleBlur(event) {
    if (containerRef.current?.contains(event.relatedTarget) || listRef.current?.contains(event.relatedTarget)) return;
    setIsOpen(false); setQuery(''); onBlur?.(event);
  }

  const menu = isOpen && <div ref={listRef} id={listId} role="listbox" aria-multiselectable={multiple || undefined} className={`dropdown-menu ${menuClassName} ${menuPlacement === 'floating' ? '' : 'relative mt-1'}`}
    style={menuPlacement === 'floating' ? { position: 'fixed', left: 0, top: 0, zIndex: 100, ...menuStyle, visibility: menuStyle ? 'visible' : 'hidden' } : undefined}>
    {visibleOptions.length === 0 && <div className="px-3 py-2 text-slate-400 italic">{query ? 'No matching options' : 'No options available'}</div>}
    {visibleOptions.map((opt, idx) => <button key={String(opt.value)} type="button" role="option" id={`${listId}-option-${idx}`}
      tabIndex={-1} disabled={opt.disabled} aria-selected={isSelected(opt)}
      onDoubleClick={closeOnDoubleClick} onMouseDown={event => { event.preventDefault(); event.stopPropagation(); }} onMouseEnter={() => setHighlightedIndex(idx)}
      onClick={event => { event.stopPropagation(); if (multiple && event.detail > 1) { closeOnDoubleClick(event); return; } selectByIndex(idx); }}
      className={`dropdown-option ${idx === highlightedIndex ? 'dropdown-option-highlighted' : isSelected(opt) ? 'dropdown-option-selected' : ''}`}>
      {renderOption ? renderOption(opt) : <span className="truncate">{opt.label}</span>}{isSelected(opt) && <span aria-hidden="true"><Icon name="check" /></span>}
    </button>)}
    {hasCreateOption && <button type="button" tabIndex={-1} onMouseEnter={() => setHighlightedIndex(visibleOptions.length)}
      onMouseDown={event => { event.preventDefault(); event.stopPropagation(); }} onClick={event => { event.stopPropagation(); selectByIndex(visibleOptions.length); }}
      className={`dropdown-option dropdown-create ${highlightedIndex === visibleOptions.length ? 'dropdown-option-highlighted' : ''}`}><span>+</span><span>{createLabel}{createWhenNoMatch && query.trim() ? ` “${query.trim()}”` : ''}</span></button>}
  </div>;
  return (
    <div ref={containerRef} onDoubleClick={closeOnDoubleClick} onBlur={handleBlur} className={`relative ${className}`}>
      {searchable ? <div className={`dropdown-trigger searchable-dropdown ${isOpen ? 'dropdown-open' : ''} ${disabled ? 'opacity-50' : ''} ${triggerClassName}`}>
        {multiple && isOpen && query && summary &&
          <span className="max-w-[50%] shrink-0 truncate" title={summary}>{summary}</span>}
        <input maxLength={showingNames ? undefined : searchMaxLength} title={multiple && summary ? summary : undefined}
          ref={buttonRef} id={triggerId} autoFocus={autoFocus} type="text" role="combobox" aria-label={ariaLabel || placeholder} aria-required={required} data-empty={!selectedOption || selectedOption.value === '' ? true : undefined}
          aria-autocomplete="list" aria-haspopup="listbox" aria-expanded={isOpen}
          aria-controls={isOpen ? listId : undefined}
          aria-activedescendant={isOpen && visibleOptions[highlightedIndex] ? `${listId}-option-${highlightedIndex}` : undefined}
          disabled={disabled} autoComplete="off"
          placeholder={disabled && disabledPlaceholder ? disabledPlaceholder : placeholder}
          value={showingNames ? summary : isOpen ? query : selectedOption?.label || ''}
          onFocus={event => { if (!multiple) event.currentTarget.select(); onFocus?.(event); }}
          onClick={() => { if (!isOpen) { setQuery(''); setHighlightedIndex(0); setIsOpen(true); } }}
          onPaste={event => {
            if (!showingNames) return;
            event.preventDefault();
            search(event.clipboardData.getData('text'));
          }}
          onChange={event => search(showingNames ? event.nativeEvent.data ?? '' : event.target.value)}
          onKeyDown={handleKeyDown}
          className={showingNames ? 'dropdown-search-input text-ellipsis' : 'dropdown-search-input'}
        />
        <button type="button" tabIndex={searchable ? -1 : undefined} disabled={disabled} aria-label={`Toggle ${ariaLabel || placeholder}`}
          onMouseDown={event => event.preventDefault()}
          onClick={() => { buttonRef.current?.focus(); setQuery(''); setHighlightedIndex(0); setIsOpen(open => !open); }}
          className="shrink-0 text-slate-400 cursor-pointer" aria-expanded={isOpen}>
          <svg className={`w-3.5 h-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
        </button>
      </div> : <button
        ref={buttonRef}
        id={triggerId}
        aria-label={ariaLabel}
        aria-required={required} data-empty={!selectedOption || selectedOption.value === '' ? true : undefined}
        onFocus={onFocus}
        type="button"
        autoFocus={autoFocus}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listId : undefined}
        disabled={disabled}
        onClick={() => {
          if (disabled) return;
          if (!isOpen) {
            const currentIdx = options.findIndex((opt) => opt.value === value && !opt.disabled);
            setHighlightedIndex(currentIdx >= 0 ? currentIdx : Math.max(0, options.findIndex(opt => !opt.disabled)));
          }
          setIsOpen((prev) => !prev);
        }}
        onKeyDown={handleKeyDown}
        className={`dropdown-trigger ${isOpen ? 'dropdown-open' : ''} ${triggerClassName}`}
      >
        <span className={`truncate ${!selectedOption ? 'text-slate-400' : ''}`}>
          {disabled && disabledPlaceholder
            ? disabledPlaceholder
            : selectedOption
            ? selectedOption.label
            : placeholder}
        </span>
        <svg
          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-blue-600' : ''
          }`}
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2.2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>}

      {menu && (menuPlacement === 'floating' && typeof document !== 'undefined' ? createPortal(menu, document.body) : menu)}
    </div>
  );
});

export default CustomSelect;
