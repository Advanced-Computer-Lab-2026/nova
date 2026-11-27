// A browser Back navigation can restore the exact React state from before OAuth.
export function openCalendarAuthorization(url, onReturn) {
  window.addEventListener('pageshow', onReturn, { once: true });
  try {
    window.location.assign(url);
  } catch (error) {
    window.removeEventListener('pageshow', onReturn);
    throw error;
  }
}
