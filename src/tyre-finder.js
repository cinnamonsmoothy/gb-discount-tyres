const lookupApi = 'https://gb-discount-tyres-quxl24etta-nw.a.run.app';
const whatsappNumber = '447946015664';
const plateForm = document.querySelector('#plate-form');
const plateInput = document.querySelector('#plate-number');
const lookupError = document.querySelector('#lookup-error');
const results = document.querySelector('#tyre-results');
const quoteForm = document.querySelector('#quote-form');
const registrationPanel = document.querySelector('.reg-panel');
const sizeSelect = document.querySelector('#tyre-size');
const sizeEditor = document.querySelector('#size-editor');
const changeSizeButton = document.querySelector('#change-size');
const manualSize = document.querySelector('#manual-size');
const manualInputs = [...manualSize.querySelectorAll('select')];
let currentVehicle = null;
let lookupController = null;
let suggestedFitment = '';

// Leave the main quote button as the sole WhatsApp action while the mobile
// finder is in view, so the floating shortcut cannot cover form controls.
new IntersectionObserver(([entry]) => {
  document.documentElement.classList.toggle('finder-in-view', entry.isIntersecting);
}).observe(document.querySelector('#tyre-finder'));

// Use dropdowns for the three dimensions printed on the tyre sidewall.
[[125, 445, 10], [20, 100, 5], [10, 30, .5]].forEach(([min, max, step], index) => {
  for (let value = min; value <= max; value += step) {
    manualInputs[index].add(new Option(String(value), String(value)));
  }
});

function selected(name) {
  if (name === 'size') return sizeSelect.value || suggestedFitment;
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
  sizeSelect.required = !suggestedFitment;
  const isManual = selected('size') === 'manual';
  manualSize.hidden = !isManual;
  manualInputs.forEach(input => {
    input.disabled = !isManual;
    input.required = isManual;
  });
  const size = selectedSize();
  const isSuggested = Boolean(suggestedFitment) && !sizeSelect.value;
  const needsHelp = selected('size') === 'unsure';
  const heading = document.querySelector('#selected-size-value');
  heading.textContent = needsHelp ? 'Help me choose' : size || 'Choose your size';
  heading.classList.toggle('size-unconfirmed', needsHelp || !size);
  document.querySelector('#size-selection-note').textContent = isSuggested
    ? 'Suggested for your model. Check your tyre sidewall.'
    : needsHelp
      ? "We'll help you confirm the right size on WhatsApp."
      : size
        ? 'Your chosen size. Check it matches your tyre sidewall.'
        : isManual
          ? 'Choose the three measurements printed on your tyre.'
          : 'Choose the size on your tyres, or ask us for help.';
  changeSizeButton.hidden = !size && !sizeEditor.hidden;
}

function setSizeEditor(open) {
  sizeEditor.hidden = !open;
  changeSizeButton.setAttribute('aria-expanded', String(open));
  changeSizeButton.textContent = open ? 'Done' : 'Change size';
}

changeSizeButton.addEventListener('click', () => {
  if (!sizeEditor.hidden) {
    const controls = [sizeSelect, ...manualInputs];
    if (controls.some(control => !control.disabled && !control.reportValidity())) return;
  }
  setSizeEditor(sizeEditor.hidden);
  if (!sizeEditor.hidden) sizeSelect.focus();
});

function resetQuote() {
  currentVehicle = null;
  quoteForm.reset();
  suggestedFitment = '';
  setSizeEditor(false);
  results.hidden = true;
  registrationPanel.hidden = false;
  updateQuote();
}

function showVehicle(vehicle) {
  currentVehicle = vehicle;
  document.querySelector('#result-vehicle').textContent = vehicle.registration;
  document.querySelector('#vehicle-name').textContent = vehicleName(vehicle);
  document.querySelector('#vehicle-year').textContent = vehicle.year || '';
  document.querySelector('#vehicle-year').hidden = !vehicle.year;

  // The API does not rank its model-year possibilities. Show the first as
  // a suggestion, with other sizes available without claiming an exact fit.
  const sizes = [...new Set((Array.isArray(vehicle.fitments) ? vehicle.fitments : [])
    .filter(size => typeof size === 'string')
    .map(size => size.trim())
    .filter(size => /^\d{3}\s*\/\s*\d{2,3}\s*(?:ZR|R)\s*\d{2}(?:\.\d)?$/i.test(size)))];
  const firstSize = sizes[0] || '';
  suggestedFitment = firstSize;
  sizeSelect.replaceChildren(
    new Option(firstSize ? 'Use suggested size above' : 'Choose a size', ''),
    ...sizes.slice(1).map(size => new Option(size, size)),
    new Option('Choose the size on my tyres', 'manual'),
    new Option("I'm not sure, help me choose", 'unsure'),
  );
  setSizeEditor(!firstSize);
  updateQuote();
  registrationPanel.hidden = true;
  results.hidden = false;
  document.querySelector('#vehicle-name').focus({ preventScroll: true });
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

quoteForm.addEventListener('change', updateQuote);
quoteForm.addEventListener('input', updateQuote);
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
    'Thank you!',
  ].join('\n');
  const url = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
});
