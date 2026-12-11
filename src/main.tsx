import React, { useEffect, useRef } from 'react';
import ReactDOM from 'react-dom/client';
import appHtml from './App.html?raw';
import './style.css';

const App: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mountRef.current) return;

    const parsed = new DOMParser().parseFromString(appHtml, 'text/html');
    mountRef.current.innerHTML = parsed.body.innerHTML;

    void import('./app.js').then(() => {
      if (typeof window.onload === 'function') {
        window.onload(new Event('load'));
      }
    });
  }, []);

  return <div ref={mountRef} />;
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <App />
);
