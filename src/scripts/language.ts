export function preferredLanguage() {
  try {
    const saved = localStorage.getItem('language');
    if (saved === 'en' || saved === 'zh') return saved;
  } catch {}
  return navigator.language.startsWith('zh') ? 'zh' : 'en';
}

// Read the latest preference, including after a back/forward cache restore.
export function followLanguage(apply: (lang: 'zh' | 'en') => void) {
  const sync = () => apply(preferredLanguage());
  window.addEventListener('storage', (event) => {
    if (event.key === 'language' || event.key === null) sync();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) sync();
  });
}
