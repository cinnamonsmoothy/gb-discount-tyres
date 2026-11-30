const lookupApi = 'https://gb-discount-tyres-quxl24etta-nw.a.run.app';
const whatsappNumber = '447946015664';
const plateForm = document.querySelector('#plate-form');
const plateInput = document.querySelector('#plate-number');
const lookupError = document.querySelector('#lookup-error');
const results = document.querySelector('#tyre-results');
const quoteForm = document.querySelector('#quote-form');
const quoteDetails = document.querySelector('#quote-details');
const sizeSelect = document.querySelector('#tyre-size');
const suggestedSize = document.querySelector('#suggested-size-choice');
const manualSize = document.querySelector('#manual-size');
const manualInputs = [...manualSize.querySelectorAll('select')];
let currentVehicle = null;
let lookupController = null;

// Use dropdowns for the three dimensions printed on the tyre sidewall.
[[125, 445, 10], [20, 100, 5], [10, 30, .5]].forEach(([min, max, step], index) => {
  for (let value = min; value <= max; value += step) {
    manualInputs[index].add(new Option(String(value), String(value)));
  }
});

function selected(name) {
  if (name === 'size' && suggestedSize.checked) return suggestedSize.value;
  return quoteForm.elements.namedItem(name)?.value || '';
}

function vehicleName(vehicle) {
  return [vehicle.make, vehicle.model].filter(Boolean).join(' ') || 'Vehicle details unavailable';
}

function selectedSize() {
  const size = selected('size');
  if (size === 'unsure') return 'Please help me confirm the right size';
  if (size !== 'manual') return size;
  if (manualInputs.some(input => !input.value || !input.validity.valid)) return '';
  const [width, profile, rim] = manualInputs.map(input => input.value);
  return `${width}/${profile} R${Number(rim)}`;
}

function updateQuote() {
  const hasBrand = Boolean(selected('brand'));
  quoteDetails.hidden = !hasBrand;
  quoteDetails.querySelectorAll('[name="size"], [name="suggested"], [name="quantity"]').forEach(input => {
    input.disabled = !hasBrand;
  });
  sizeSelect.required = !suggestedSize.checked;
  const isManual = hasBrand && selected('size') === 'manual';
  manualSize.hidden = !isManual;
  manualInputs.forEach(input => {
    input.disabled = !isManual;
    input.required = isManual;
  });
  const brand = selected('brand');
  const quantity = selected('quantity');
  document.querySelector('#quote-brand').textContent = brand === 'Budget' ? 'Budget tyres (no specific brand)' : brand || 'Choose your tyres';
  document.querySelector('#quote-size').textContent = selectedSize() || (isManual ? 'Complete your size above' : 'Choose a size above');
  document.querySelector('#quote-quantity').textContent = quantity ? `${quantity} ${quantity === '1' ? 'tyre' : 'tyres'}` : 'Choose how many';
}

function resetQuote() {
  currentVehicle = null;
  quoteForm.reset();
  suggestedSize.checked = false;
  suggestedSize.defaultChecked = false;
  suggestedSize.value = '';
  results.hidden = true;
  updateQuote();
}

function showVehicle(vehicle) {
  currentVehicle = vehicle;
  document.querySelector('#result-vehicle').textContent = vehicle.registration;
  document.querySelector('#vehicle-name').textContent = vehicleName(vehicle);
  document.querySelector('#vehicle-year').textContent = vehicle.year || 'Not available';
  document.querySelector('#vehicle-make').textContent = vehicle.make || 'Not available';
  document.querySelector('#vehicle-trim').textContent = vehicle.version || vehicle.selectedTrim || 'Not available';
  document.querySelector('#quote-car').textContent = `${vehicle.registration} / ${vehicleName(vehicle)}${vehicle.year ? ` (${vehicle.year})` : ''}`;

  // The API does not rank its model-year possibilities. Show the first as
  // a suggestion, with other sizes available without claiming an exact fit.
  const sizes = [...new Set((Array.isArray(vehicle.fitments) ? vehicle.fitments : [])
    .filter(size => typeof size === 'string')
    .map(size => size.trim())
    .filter(size => /^\d{3}\s*\/\s*\d{2,3}\s*(?:ZR|R)\s*\d{2}(?:\.\d)?$/i.test(size)))];
  const firstSize = sizes[0] || '';
  suggestedSize.value = firstSize;
  suggestedSize.checked = Boolean(firstSize);
  suggestedSize.defaultChecked = Boolean(firstSize);
  document.querySelector('#suggested-size-value').textContent = firstSize;
  sizeSelect.replaceChildren(
    new Option(firstSize ? 'Use suggested size above' : 'Choose a size', ''),
    ...sizes.slice(1).map(size => new Option(size, size)),
    new Option('Choose the size on my tyres', 'manual'),
    new Option("I'm not sure, help me choose", 'unsure'),
  );
  document.querySelector('#size-select-label').textContent = firstSize ? 'Or choose another size' : 'Tyre size';
  document.querySelector('#suggested-sizes').hidden = !sizes.length;
  document.querySelector('#no-sizes').hidden = Boolean(sizes.length);
  updateQuote();
  results.hidden = false;
  document.querySelector('#results-title').focus({ preventScroll: true });
  results.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

function showError(message) {
  lookupError.textContent = message;
  lookupError.hidden = false;
}

plateInput.addEventListener('input', () => {
  // A changed registration must never retain a quote for the previous car.
  lookupController?.abort();
  resetQuote();
  lookupError.hidden = true;
});

document.querySelector('#change-registration').addEventListener('click', () => {
  resetQuote();
  plateInput.focus();
  plateInput.select();
});

plateForm.addEventListener('submit', async event => {
  event.preventDefault();
  lookupController?.abort();
  resetQuote();
  lookupError.hidden = true;
  const registration = plateInput.value.replace(/\s/g, '').toUpperCase();
  if (!/^[A-Z0-9]{2,8}$/.test(registration)) {
    showError('Enter a valid UK registration.');
    plateInput.focus();
    return;
  }

  const controller = new AbortController();
  lookupController = controller;
  const button = plateForm.querySelector('[type="submit"]');
  button.disabled = true;
  button.textContent = 'FINDING YOUR CAR...';
  plateForm.setAttribute('aria-busy', 'true');
  const timeout = setTimeout(() => controller.abort('timeout'), 60000);
  try {
    if (location.protocol === 'file:') throw new Error('Open start-site.cmd to use the registration finder.');
    const response = await fetch(`${lookupApi}/api/vehicle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ registration }),
      signal: controller.signal,
    });
    const vehicle = await response.json().catch(() => {
      throw new Error('Registration lookup is temporarily unavailable. Please try again or call us.');
    });
    if (!response.ok) throw new Error(vehicle.error || vehicle.detail || 'Registration lookup is unavailable.');
    if (!vehicle || typeof vehicle !== 'object' || !vehicle.registration) {
      throw new Error('We could not read your vehicle details. Please try again or call us.');
    }
    if (lookupController === controller && !controller.signal.aborted) showVehicle(vehicle);
  } catch (error) {
    if (lookupController !== controller) return;
    if (controller.signal.aborted && controller.signal.reason !== 'timeout') return;
    showError(controller.signal.reason === 'timeout'
      ? 'The lookup is taking too long. Please try again or call 020 8844 2156.'
      : error instanceof TypeError
        ? 'Could not reach the registration lookup service. Please try again or call 020 8844 2156.'
        : error.message);
  } finally {
    clearTimeout(timeout);
    if (lookupController === controller) {
      lookupController = null;
      button.disabled = false;
      button.textContent = 'FIND MY CAR';
      plateForm.removeAttribute('aria-busy');
    }
  }
});

function handleQuoteChange(event) {
  if (event.target === sizeSelect) suggestedSize.checked = !sizeSelect.value && Boolean(suggestedSize.value);
  if (event.target === suggestedSize && suggestedSize.checked) sizeSelect.value = '';
  updateQuote();
}
quoteForm.addEventListener('change', handleQuoteChange);
quoteForm.addEventListener('input', handleQuoteChange);
quoteForm.addEventListener('submit', event => {
  event.preventDefault();
  if (!currentVehicle || !quoteForm.reportValidity()) return;
  const size = selectedSize();
  const brand = selected('brand');
  const quantity = selected('quantity');
  if (!brand || !size || !quantity) return;
  const vehicle = currentVehicle;
  const message = [
    'Hi GB Discount Tyres, could I get a tyre quote please?',
    '',
    '*My car*',
    `Registration: ${vehicle.registration}`,
    `Vehicle: ${vehicleName(vehicle)}`,
    ...(vehicle.year ? [`Year: ${vehicle.year}`] : []),
    ...(vehicle.version || vehicle.selectedTrim ? [`Version: ${vehicle.version || vehicle.selectedTrim}`] : []),
    '',
    '*Tyres wanted*',
    brand === 'Budget' ? 'Preference: Budget tyres (no specific brand)' : `Brand: ${brand}`,
    `Size: ${size}`,
    `Quantity: ${quantity} ${quantity === '1' ? 'tyre' : 'tyres'}`,
    '',
    'Could you confirm availability and the total price including fitting?',
    '',
    selected('size') === 'unsure'
      ? 'Please help me confirm the right tyre size for my car. Thank you!'
      : 'Please also confirm this size is suitable for my car. Thank you!',
  ].join('\n');
  const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
});
