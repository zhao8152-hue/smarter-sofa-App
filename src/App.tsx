import { useCallback, useState, useEffect, useRef } from 'react';
import { Sofa, AudioLines, Settings2, Smartphone, Monitor } from 'lucide-react';
import { ModelConfig, AppState } from './types';
import { deliveredModels } from './models';
import { prefsKey, createState, stopComfort } from './control';
import HomeTab from './components/HomeTab';
import MultimediaTab from './components/MultimediaTab';
import { Portrait } from './components/Profile';
import SettingsTab from './components/SettingsTab';
import { t } from './i18n';

const models = deliveredModels();
const preview = new URLSearchParams(location.search);
export default function App() {
  const [phone, setPhone] = useState(
    () =>
      document.documentElement.dataset.view === 'phone' ||
      location.hash === '#phone' ||
      preview.get('phone') === '1',
  );
  const main = useRef<HTMLElement>(null);
  function switchLayout(phone: boolean) {
    window.scrollTo(0, 0);
    main.current?.scrollTo(0, 0);
    setPhone(phone);
  }
  const [state, setState] = useState(() => {
    let model = models[0];
    try {
      if (models.length > 1)
        model = models.find((m) => m.id === localStorage.getItem('sofa-active')) ?? model;
    } catch {}
    const initial = createState(model);
    const view = preview.get('view');
    if (view === 'settings') initial.activeTab = view;
    if (view === 'lighting' && (model.features.audio || model.features.rgb)) initial.activeTab = 'multimedia';
    return initial;
  });
  const { language: l, activeTab, activeModelId, deadline, user, memories, deviceName, firmware } = state;
  const config = state.model;
  function activate(m: ModelConfig) {
    if (state.locked) return;
    setState((s) => ({ ...createState(m), user: s.user, language: s.language, room: s.room }));

    window.scrollTo(0, 0);
    main.current?.scrollTo(0, 0);
  }
  const library = { models, activate };
  const [message, setMessage] = useState<{ text: string }>();
  const notify = useCallback((text: string) => setMessage({ text }), []);
  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(undefined), 2200);
    return () => clearTimeout(id);
  }, [message]);
  useEffect(() => {
    document.documentElement.lang = l;
    try {
      localStorage.setItem(
        prefsKey(activeModelId),
        JSON.stringify({ language: l, user, memories, deviceName, firmware }),
      );
      localStorage.setItem('sofa-lang', l);
      localStorage.setItem('sofa-user', JSON.stringify(user));
      if (models.length > 1 && !document.documentElement.dataset.preview)
        localStorage.setItem('sofa-active', activeModelId);
    } catch {
      notify(t(l, 'failed'));
    }
  }, [activeModelId, l, user, memories, deviceName, firmware, notify]);
  useEffect(() => {
    if (!deadline) return;
    function check() {
      if (Date.now() >= deadline!) setState((s) => (s.deadline === deadline ? stopComfort(s) : s));
    }
    const id = setTimeout(check, Math.max(0, deadline - Date.now()));
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [deadline]);
  const go = (activeTab: AppState['activeTab']) => {
    setMessage(undefined);
    main.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    setState((s) => ({ ...s, activeTab }));
  };
  const props = { state, setState, notify, library };
  const media = config.features.audio || config.features.rgb;
  return (
    <div className={phone ? 'previewing' : ''}>
      <div className="preview-bar">
        <span>
          <Smartphone size={17} />
          {t(l, 'phoneView')}
        </span>
        <button className="layout-switch" onClick={() => switchLayout(false)}>
          <Monitor size={16} />
          {t(l, 'desktopView')}
        </button>
      </div>
      <div className="app-shell">
        <header>
          <div className="wrap mast">
            <button className="brand" onClick={() => go('home')}>
              <svg viewBox="0 0 44 40" width="43" fill="currentColor" aria-hidden>
                <rect x="6" y="5" width="15" height="17" rx="5" />
                <rect x="23" y="5" width="15" height="17" rx="5" />
                <path d="M1 19a3.5 3.5 0 0 1 7 0v4a2 2 0 0 0 2 2h24a2 2 0 0 0 2-2v-4a3.5 3.5 0 0 1 7 0v8a6 6 0 0 1-6 6v2a1.4 1.4 0 0 1-1.4 1.4H33a1.4 1.4 0 0 1-1.4-1.4v-2H12v2a1.4 1.4 0 0 1-1.4 1.4H8A1.4 1.4 0 0 1 6.6 35v-2A6 6 0 0 1 1 27Z" />
              </svg>
              <span>Smarter Sofa</span>
            </button>
            <nav>
              {(
                [
                  ['home', Sofa, 'navHome'],
                  ['multimedia', AudioLines, 'navMedia'],
                  ['settings', Settings2, 'navSettings'],
                ] as const
              )
                .filter(([id]) => media || id !== 'multimedia')
                .map(([id, Icon, key]) => (
                  <button
                    key={id}
                    onClick={() => go(id)}
                    aria-current={activeTab === id ? 'page' : undefined}
                  >
                    <Icon size={21} />
                    {t(l, key)}
                  </button>
                ))}
            </nav>
            <div className="identity">
              <span>{t(l, 'demo')}</span>
              <button className="layout-switch" onClick={() => switchLayout(true)}>
                <Smartphone size={16} />
                {t(l, 'phoneView')}
              </button>
              <button className="avatar" aria-label={t(l, 'settingsCenter')} onClick={() => go('settings')}>
                <Portrait user={user} />
              </button>
            </div>
          </div>
        </header>
        <main key={activeModelId} ref={main} className="wrap">
          {activeTab === 'home' && <HomeTab {...props} modelConfig={config} />}
          <div hidden={activeTab !== 'multimedia'}>{media && <MultimediaTab {...props} />}</div>
          {activeTab === 'settings' && <SettingsTab {...props} navigate={go} />}
        </main>
        {message && (
          <div role="status" className="toast">
            {message.text}
          </div>
        )}
      </div>
    </div>
  );
}
