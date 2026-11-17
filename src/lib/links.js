// Web links attached to tasks and kept in the Vault.
//
// A link is { id, name, url, createdAt }. On a task it lives in `task.links`;
// in the Vault it's an asset with category 'link' and the same id, so
// renaming it in one place renames it everywhere.

const MAX_URL_LENGTH = 4096;

/**
 * Turns what the user typed or pasted into an openable http(s) URL, or null.
 * "youtube.com" → "https://youtube.com/"; javascript:, data:, file: … → null.
 */
export function normalizeLinkUrl(input) {
  let text = String(input || '').trim();
  if (!text || text.length > MAX_URL_LENGTH || /\s/.test(text)) return null;
  // Bare domains and "www." links: assume https
  if (!/^[a-z][a-z\d+.-]*:/i.test(text)) {
    if (text.startsWith('//')) text = text.slice(2);
    text = `https://${text}`;
  }
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.hostname;
  // Needs a real-looking host: a dot (example.com), localhost, or an IP
  if (!host || (!host.includes('.') && host !== 'localhost' && !host.startsWith('['))) return null;
  if (/^\.|\.$|\.\./.test(host)) return null;
  return url.href;
}

/** True if the text is (only) a link, e.g. what was pasted. */
export function looksLikeLink(text) {
  const t = String(text || '').trim();
  if (!t || /\s/.test(t)) return false;
  // Bare words with a dot ("file.txt", "v1.2") shouldn't count: require a scheme or www.
  if (!/^(https?:\/\/|www\.)/i.test(t)) return false;
  return Boolean(normalizeLinkUrl(t));
}

/** "www.youtube.com" → "youtube.com" */
export function linkHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

const KNOWN_SITES = [
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, 'YouTube'],
  [/^docs\.google\.com$/, (u) => (
    u.pathname.startsWith('/spreadsheets') ? 'Google Sheets'
      : u.pathname.startsWith('/presentation') ? 'Google Slides'
        : u.pathname.startsWith('/forms') ? 'Google Forms'
          : 'Google Docs'
  )],
  [/^drive\.google\.com$/, 'Google Drive'],
  [/^mail\.google\.com$/, 'Gmail'],
  [/^calendar\.google\.com$/, 'Google Calendar'],
  [/^meet\.google\.com$/, 'Google Meet'],
  [/^classroom\.google\.com$/, 'Google Classroom'],
  [/^maps\.google\.|^(www\.)?google\.[a-z.]+$/, (u) => (u.pathname.startsWith('/maps') || u.hostname.startsWith('maps.') ? 'Google Maps' : 'Google')],
  [/(^|\.)github\.com$/, 'GitHub'],
  [/(^|\.)gitlab\.com$/, 'GitLab'],
  [/(^|\.)stackoverflow\.com$/, 'Stack Overflow'],
  [/(^|\.)wikipedia\.org$/, 'Wikipedia'],
  [/(^|\.)reddit\.com$/, 'Reddit'],
  [/(^|\.)(twitter|x)\.com$/, 'X'],
  [/(^|\.)linkedin\.com$/, 'LinkedIn'],
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)facebook\.com$/, 'Facebook'],
  [/(^|\.)medium\.com$/, 'Medium'],
  [/(^|\.)notion\.(so|site)$/, 'Notion'],
  [/(^|\.)figma\.com$/, 'Figma'],
  [/(^|\.)canva\.com$/, 'Canva'],
  [/(^|\.)loom\.com$/, 'Loom'],
  [/(^|\.)spotify\.com$/, 'Spotify'],
  [/(^|\.)netflix\.com$/, 'Netflix'],
  [/(^|\.)amazon\.[a-z.]+$/, 'Amazon'],
  [/(^|\.)flipkart\.com$/, 'Flipkart'],
  [/(^|\.)chatgpt\.com$|(^|\.)openai\.com$/, 'ChatGPT'],
  [/(^|\.)claude\.ai$/, 'Claude'],
  [/(^|\.)leetcode\.com$/, 'LeetCode'],
  [/(^|\.)coursera\.org$/, 'Coursera'],
  [/(^|\.)udemy\.com$/, 'Udemy'],
  [/(^|\.)vercel\.com$/, 'Vercel'],
  [/(^|\.)supabase\.com$/, 'Supabase'],
  [/(^|\.)stackexchange\.com$/, 'Stack Exchange'],
  [/(^|\.)whatsapp\.com$/, 'WhatsApp'],
  [/(^|\.)zoom\.us$/, 'Zoom'],
  [/(^|\.)dropbox\.com$/, 'Dropbox'],
  [/(^|\.)(onedrive\.live|1drv)\.(com|ms)$/, 'OneDrive'],
];

/** A friendly default name: "YouTube" for youtube.com, else the host. */
export function suggestLinkName(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return '';
  }
  const host = u.hostname.replace(/^www\./i, '').toLowerCase();
  for (const [pattern, name] of KNOWN_SITES) {
    if (pattern.test(host)) return typeof name === 'function' ? name(u) : name;
  }
  return host;
}

/** Small site icon. Loaded from Google's favicon service (it sees the domain only). */
export function faviconUrl(url, size = 64) {
  const host = linkHost(url);
  return host ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=${size}` : '';
}

/**
 * Builds a link from user input. Returns null when the URL isn't usable.
 * @param {{ url: string, name?: string, id?: string }} input
 */
export function makeLink({ url, name, id }, makeId) {
  const clean = normalizeLinkUrl(url);
  if (!clean) return null;
  return {
    id: id || makeId(),
    name: String(name || '').trim().slice(0, 200) || suggestLinkName(clean),
    url: clean,
    createdAt: Date.now(),
  };
}

/** The Vault record for a link (same id as the task's copy). */
export function linkToVaultAsset(link) {
  return { ...link, type: 'link', category: 'link', isLink: true };
}

export function isLinkAsset(asset) {
  return asset?.category === 'link' || asset?.isLink === true || asset?.type === 'link';
}
