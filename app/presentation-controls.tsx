'use client';
import { useEffect, useState } from 'react';

export function PresentationControls() {
  const [dark, setDark] = useState(false);
  const [full, setFull] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let enabled = false;
    try { enabled = localStorage.getItem('vitta-presentation') === '1'; } catch {}
    document.documentElement.dataset.theme = enabled ? 'presentation' : 'light';
    setDark(enabled);
    const sync = () => setFull(Boolean(document.fullscreenElement));
    sync(); document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  function toggle() {
    const next = !dark;
    document.documentElement.dataset.theme = next ? 'presentation' : 'light';
    setDark(next);
    try { localStorage.setItem('vitta-presentation', next ? '1' : '0'); } catch {}
  }
  async function fullscreen() {
    setError('');
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setError('Tela cheia indisponível neste navegador. Use F11 no computador.'); }
  }
  return <div className="presentation-controls" aria-label="Opções de visualização">
    <button type="button" aria-pressed={dark} onClick={toggle}>{dark ? '☀ Modo claro' : '◐ Modo apresentação'}</button>
    <button type="button" onClick={() => void fullscreen()} aria-pressed={full}>{full ? 'Sair da tela cheia' : '⛶ Tela cheia'}</button>
    {error && <span role="status">{error}</span>}
  </div>;
}
