// Microphone permission helpers.
//
// Browsers only show the "Allow microphone?" pop-up while the permission is
// undecided. After it has been blocked (or the pop-up was dismissed a few
// times, which Chrome treats as a block for a while), getUserMedia fails
// instantly with no pop-up, and a web page can't bring it back: the user has
// to allow it in browser / phone settings. These helpers tell those cases
// apart so the app can show the right steps.

/** 'granted' | 'denied' | 'prompt' | 'unknown' */
export async function getMicPermissionState() {
  try {
    const status = await navigator.permissions?.query({ name: 'microphone' });
    return status?.state || 'unknown';
  } catch {
    return 'unknown'; // Firefox / older Safari don't support querying it
  }
}

/** Calls cb(state) whenever the microphone permission changes. Returns unsubscribe. */
export function watchMicPermission(cb) {
  let status = null;
  let cancelled = false;
  const onChange = () => cb(status.state);
  navigator.permissions?.query({ name: 'microphone' })
    .then(s => {
      if (cancelled) return;
      status = s;
      s.addEventListener?.('change', onChange);
    })
    .catch(() => {});
  return () => {
    cancelled = true;
    status?.removeEventListener?.('change', onChange);
  };
}

/**
 * Classifies a getUserMedia failure.
 * @returns {'blocked'|'dismissed'|'no-device'|'busy'|'insecure'|'unsupported'|'unknown'}
 */
export function classifyMicError(err) {
  const name = err?.name || '';
  if (name === 'UnsupportedError') return 'unsupported';
  if (name === 'InsecureContextError') return 'insecure';
  const message = String(err?.message || '');
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return /dismiss/i.test(message) ? 'dismissed' : 'blocked';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') return 'no-device';
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') return 'busy';
  return 'unknown';
}

/** Rough device / browser detection, only used to pick which steps to show. */
export function detectPlatform(ua = navigator.userAgent || '', { maxTouchPoints = navigator.maxTouchPoints || 0 } = {}) {
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  let browser = 'chrome';
  if (/Firefox|FxiOS/i.test(ua)) browser = 'firefox';
  else if (/SamsungBrowser/i.test(ua)) browser = 'samsung';
  else if (/Edg\//i.test(ua)) browser = 'edge';
  else if (isIOS || (/Safari/i.test(ua) && !/Chrome|Chromium/i.test(ua))) browser = 'safari';
  const os = isIOS ? 'ios' : isAndroid ? 'android' : /Windows/i.test(ua) ? 'windows' : /Mac OS X/i.test(ua) ? 'mac' : 'other';
  return { os, browser };
}

export function isInstalledApp() {
  try {
    return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  } catch {
    return false;
  }
}

/**
 * Step-by-step instructions for allowing the microphone on this device.
 * @returns {string[]}
 */
export function micUnblockSteps({ os, browser }, { installed = false, host = 'this site', siteState = 'unknown' } = {}) {
  if (os === 'android') {
    // An installed web app's own "App info" page only lists notifications:
    // its microphone access lives in the browser's site settings, and the
    // browser app itself also needs Android's microphone permission.
    const browserName = browser === 'samsung' ? 'Samsung Internet' : browser === 'firefox' ? 'Firefox' : browser === 'edge' ? 'Edge' : 'Chrome';
    const appStep = `Phone Settings → Apps → ${browserName} → Permissions → Microphone → "Allow only while using the app". ${installed ? 'The installed Manager app' : 'This site'} uses ${browserName}'s microphone access, so ${browserName} itself needs it.`;
    const siteStep = browser === 'samsung'
      ? `Samsung Internet → ☰ menu → Settings → Sites and downloads → Site permissions → Microphone: find ${host} and allow it.`
      : `${browserName} → ⋮ menu → Settings → Site settings → Microphone: turn on "Sites can ask", and if ${host} is under "Blocked", tap it → Allow.`;
    const tabStep = `Or open ${host} in a normal ${browserName} tab, tap the icon at the left of the address bar → Permissions → Microphone → Allow (or "Reset permissions").`;
    // Site-level block shows as "denied"; if the site isn't blocked, the
    // browser app's Android permission is the usual culprit.
    const steps = siteState === 'denied' ? [siteStep, tabStep, appStep] : [appStep, siteStep, tabStep];
    steps.push(installed ? 'Come back to Manager and tap Try again.' : 'Come back here and tap Try again.');
    return steps;
  }
  if (os === 'ios') {
    return [
      'Open the Settings app → Safari (or Apps → Safari) → Microphone, and choose Ask or Allow.',
      installed
        ? 'Then close Manager completely (swipe it away in the app switcher) and open it again. iPhone asks again each time the app starts.'
        : `Or in Safari, tap "aA" in the address bar → Website Settings → Microphone → Allow.`,
      'Tap Try again and choose Allow when asked.',
    ];
  }
  if (browser === 'firefox') {
    return [
      'Click the microphone or lock icon in the address bar and remove the "Blocked" microphone permission.',
      'Click Try again and choose Allow.',
    ];
  }
  if (browser === 'safari') {
    return [
      'Safari menu → Settings → Websites → Microphone, and set this website to Ask or Allow.',
      'Click Try again.',
    ];
  }
  const steps = [
    installed
      ? 'Click the ⋮ menu in the Manager window title bar → App info (or Site settings) → Microphone → Allow.'
      : 'Click the icon at the left of the address bar → Site settings (or the microphone toggle) → Microphone → Allow.',
  ];
  if (os === 'windows') steps.push('Still nothing? Windows Settings → Privacy & security → Microphone: turn on microphone access and "Let desktop apps access your microphone".');
  if (os === 'mac') steps.push('Still nothing? System Settings → Privacy & Security → Microphone, and turn your browser on.');
  steps.push('Click Try again.');
  return steps;
}
