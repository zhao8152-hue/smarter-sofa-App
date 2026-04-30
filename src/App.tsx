/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Home, Music2, Settings as SettingsIcon } from 'lucide-react';
import { AppState, initialSeatState, ModelConfig } from './types';
import { MODELS, loadModelConfig, getDefaultModelConfig } from './models';
import HomeTab from './components/HomeTab';
import MultimediaTab from './components/MultimediaTab';
import SettingsTab from './components/SettingsTab';
import { cn } from './lib/utils';
import { t } from './i18n';

export default function App() {
  // 读取语言偏好
  const getInitialLanguage = (): AppState['language'] => {
    try {
      const stored = localStorage.getItem('sofa-lang');
      if (stored && ['en','zh','de','es','ja'].includes(stored)) return stored as AppState['language'];
    } catch {}
    return 'en';
  };

  const [state, setState] = useState<AppState>({
    leftSeat: { ...initialSeatState },
    rightSeat: { ...initialSeatState },
    selection: 'both',
    activeTab: 'home',
    activeModelId: MODELS[0]?.id ?? 'sofa_recliner',
    rgb: {
      mode: 'gradient',
      color: '#3B82F6',
      brightness: 80,
    },
    audio: {
      volume: 50,
      treble: 50,
      bass: 50,
      preset: 'pop',
    },
    music: {
      isPlaying: false,
      progress: 30,
      repeatMode: 'loop',
    },
    language: getInitialLanguage(),
    user: {
      name: 'Alex Chen',
      avatar: ''
    }
  });

  // 模型配置状态
  const [modelConfig, setModelConfig] = useState<ModelConfig>(() => getDefaultModelConfig(state.activeModelId));

  // 当 activeModelId 变化时加载对应配置
  useEffect(() => {
    let cancelled = false;
    const modelId = state.activeModelId;

    // 先设为默认值（立即响应）
    setModelConfig(getDefaultModelConfig(modelId));

    // 异步加载配置文件
    loadModelConfig(modelId).then(config => {
      if (!cancelled && config) {
        setModelConfig(config);
      }
    });

    return () => { cancelled = true; };
  }, [state.activeModelId]);

  // 持久化语言
  useEffect(() => {
    try { localStorage.setItem('sofa-lang', state.language); } catch {}
  }, [state.language]);

  const renderTab = () => {
    switch (state.activeTab) {
      case 'home':
        return <HomeTab state={state} setState={setState} modelConfig={modelConfig} />;
      case 'multimedia':
        return <MultimediaTab state={state} setState={setState} />;
      case 'settings':
        return <SettingsTab state={state} setState={setState} />;
      default:
        return <HomeTab state={state} setState={setState} modelConfig={modelConfig} />;
    }
  };

  return (
    <div className="fixed inset-0 bg-[#f5f6f8] text-slate-800 flex flex-col font-sans select-none overflow-hidden max-w-[430px] mx-auto shadow-2xl">
      {/* Main Content */}
      <main className="flex-1 relative overflow-hidden bg-transparent">
        <AnimatePresence mode="wait">
          <motion.div
            key={state.activeTab}
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.2, ease: 'easeInOut' }}
            className="absolute inset-0 flex flex-col"
          >
            {renderTab()}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Bottom Navigation */}
      <nav className="h-[68px] bg-white border-t border-slate-100 flex items-center justify-around px-2 z-50 shrink-0 pb-safe">
        {[
          { id: 'home', icon: Home, label: t(state.language, 'navHome') },
          { id: 'multimedia', icon: Music2, label: t(state.language, 'navMedia') },
          { id: 'settings', icon: SettingsIcon, label: t(state.language, 'navSettings') },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setState(prev => ({ ...prev, activeTab: tab.id as any }))}
            className={cn(
              "flex flex-col items-center gap-1 transition-all duration-300 w-16",
              state.activeTab === tab.id ? "text-slate-900 scale-105" : "text-slate-300"
            )}
          >
            <tab.icon size={22} strokeWidth={state.activeTab === tab.id ? 2.5 : 2} fill={state.activeTab === tab.id ? "currentColor" : "none"} />
            <span className="text-[10px] font-bold tracking-widest">{tab.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
