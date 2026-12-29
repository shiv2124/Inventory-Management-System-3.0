export function acceptsNumericText(text, precision = 0) {
  return (precision ? new RegExp(`^\\d*(?:\\.\\d{0,${precision}})?$`) : /^\d*$/).test(text);
}

// Stock supports fractional units to three decimal places.
export function acceptsStockQuantity(text) {
  return /^\d{0,6}(?:\.\d{0,3})?$/.test(text) && (text === '' || text === '.' || Number(text) <= 100000);
}

// Native spinners anchor the step grid at min. Align that grid to the
// typed fraction so 12.50 steps to 13.50, while a blank price starts at 1.
export function spinnerMinimum(value, min, places) {
  if (!places) return min;
  const scale = 10 ** places;
  const fraction = Math.round((Number(value) || 0) * scale) % scale;
  const floor = Math.round(Number(min) * scale);
  return (Math.ceil((floor - fraction) / scale) * scale + fraction) / scale;
}
