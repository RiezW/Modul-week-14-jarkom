import React, { useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import appHtml from './App.html?raw';
import './style.css';
import material1Html from './materials/material1.html?raw';
import material2Html from './materials/material2.html?raw';
import material3Html from './materials/material3.html?raw';
import homePageHtml from './pages/home.html?raw';
import learningPageHtml from './pages/learning.html?raw';
import gamePageHtml from './pages/game.html?raw';

const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mountRef.current) return;

    const parsed = new DOMParser().parseFromString(appHtml, 'text/html');
    const pageHtml = parsed.body.innerHTML
      .replace('<!-- PAGE_HOME -->', homePageHtml)
      .replace('<!-- PAGE_LEARNING -->', learningPageHtml)
      .replace('<!-- PAGE_GAME -->', gamePageHtml);
    const materialHtml = pageHtml
      .replace('<!-- MATERIAL_1 -->', material1Html)
      .replace('<!-- MATERIAL_2 -->', material2Html)
      .replace('<!-- MATERIAL_3 -->', material3Html);
    mountRef.current.innerHTML = materialHtml;

    // Delegate controls inside injected HTML. Inline handlers on raw markup are
    // inconsistent across browsers/module contexts; bind them from the React root.
    mountRef.current.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest('#game-type-selector')) {
        (window as typeof window & { closeArcadeMenu?: () => void }).closeArcadeMenu?.();
      }
      const control = target.closest<HTMLElement>('[onclick]');
      if (!control) return;
      const action = control.getAttribute('onclick');
      event.preventDefault();
      event.stopPropagation();
      const home = mountRef.current?.querySelector<HTMLElement>('#home-screen');
      const learning = mountRef.current?.querySelector<HTMLElement>('#learning-screen');
      const openGame = () => {
        if (home) { home.classList.add('hidden'); home.style.display = 'none'; }
        if (learning) { learning.classList.add('hidden'); learning.style.display = 'none'; }
        const briefing = mountRef.current?.querySelector<HTMLElement>('#briefing-modal');
        if (briefing) { briefing.classList.remove('hidden'); briefing.style.display = 'flex'; }
      };
      if (control.matches('.home-choice-game') || action === 'enterGame()') {
        openGame();
        return;
      }
      if (control.matches('.home-choice-learning')) {
        if (home) { home.classList.add('hidden'); home.style.display = 'none'; }
        if (learning) { learning.classList.remove('hidden'); learning.style.display = 'block'; }
        (window as typeof window & { switchLearningMaterial?: (id: string) => void }).switchLearningMaterial?.('1');
        return;
      }
      if (action === 'backToHome()') {
        if (learning) { learning.classList.add('hidden'); learning.style.display = 'none'; }
        if (home) { home.classList.remove('hidden'); home.style.display = 'grid'; }
        return;
      }
      if (action === 'toggleBriefingModal(false)') {
        const briefing = mountRef.current?.querySelector<HTMLElement>('#briefing-modal');
        briefing?.classList.add('hidden');
        if (briefing) briefing.style.display = 'none';
        return;
      }
      if (action) {
        control.removeAttribute('onclick');
        try {
          new Function('event', action).call(control, event);
        } catch (error) {
          console.error(`Failed to run control action: ${action}`, error);
        } finally {
          control.setAttribute('onclick', action);
        }
      }
    }, true);
    mountRef.current.addEventListener('keydown', (event) => {
      const menu = mountRef.current?.querySelector<HTMLElement>('#arcade-menu');
      if (event.key === 'Escape' && menu && !menu.classList.contains('hidden')) {
        (window as typeof window & { closeArcadeMenu?: () => void }).closeArcadeMenu?.();
        mountRef.current?.querySelector<HTMLButtonElement>('#arcade-menu-trigger')?.focus();
      }
    });
    mountRef.current.addEventListener('dragstart', (event) => {
      const target = event.target;
      if (target instanceof HTMLElement && target.dataset.wave) event.dataTransfer?.setData('text/plain', target.dataset.wave);
    });
    mountRef.current.addEventListener('dragover', (event) => {
      if ((event.target as Element | null)?.closest('[data-wave-slot]')) event.preventDefault();
    });
    mountRef.current.addEventListener('drop', (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const slot = target.closest<HTMLElement>('[data-wave-slot]');
      const wave = event.dataTransfer?.getData('text/plain');
      if (slot && wave) {
        event.preventDefault();
        (window as typeof window & { placeWave?: (index: number, wave: string) => void }).placeWave?.(Number(slot.dataset.waveSlot), wave);
      }
    });

    void import('./app.js').then(() => {
      if (typeof window.onload === 'function') {
        window.onload(new Event('load'));
      }
    }).catch((error) => console.error('Game module failed to load', error));
  }, []);

  return <div ref={mountRef} />;
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <App />
);

