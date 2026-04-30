import React, { useState } from 'react';
import { AppState } from '../types';
import { cn } from '../lib/utils';
import { User, Bluetooth, AlertCircle, RefreshCw, Smartphone, ChevronRight, Globe, X } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { t } from '../i18n';

interface Props {
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
}

export default function SettingsTab({ state, setState }: Props) {
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editName, setEditName] = useState(state.user.name);
  const [editAvatar, setEditAvatar] = useState(state.user.avatar || '');

  const saveProfile = () => {
    setState(prev => ({
      ...prev,
      user: { ...prev.user, name: editName, avatar: editAvatar }
    }));
    setIsEditingProfile(false);
  };

  return (
    <div className="h-full flex flex-col relative w-full bg-[#f5f6f8]">
      {/* Background Grid */}
      <div className="absolute top-0 left-0 right-0 h-[30%] bg-[linear-gradient(to_right,#e5e7eb_1px,transparent_1px),linear-gradient(to_bottom,#e5e7eb_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
      <div className="absolute top-[20%] left-0 right-0 h-[10%] bg-gradient-to-b from-transparent to-[#f5f6f8] pointer-events-none" />

      {/* Header */}
      <div className="relative z-10 px-5 pt-8 pb-4 shrink-0">
        <h1 className="text-xl font-bold tracking-tight text-slate-800">{t(state.language, 'settingsCenter')}</h1>
      </div>

      <div className="flex-1 overflow-y-auto px-4 space-y-3 pb-8 z-20">
        
        {/* User Card */}
        <div 
          onClick={() => {
            setEditName(state.user.name);
            setEditAvatar(state.user.avatar || '');
            setIsEditingProfile(true);
          }}
          className="bg-white rounded-[20px] p-4 shadow-sm border border-slate-100 flex items-center gap-3 cursor-pointer active:scale-[0.98] transition-transform"
        >
           {state.user.avatar ? (
             <img src={state.user.avatar} alt="Avatar" className="w-12 h-12 rounded-full object-cover shadow-md border-2 border-white" />
           ) : (
             <div className="w-12 h-12 bg-gradient-to-br from-slate-800 to-slate-900 rounded-full flex items-center justify-center text-white shadow-md border-2 border-white">
               <User size={20} />
             </div>
           )}
           <div className="flex-1">
              <div className="text-base font-bold text-slate-800">{state.user.name || t(state.language, 'userDefault')}</div>
              <div className="text-[10px] text-blue-600 font-bold bg-blue-50 px-2 py-0.5 rounded-md w-fit mt-1">{t(state.language, 'sofaProMember')}</div>
           </div>
           <ChevronRight size={18} className="text-slate-300" />
        </div>

        {/* Device Status */}
        <div className="bg-white rounded-[20px] p-4 shadow-sm border border-slate-100 space-y-3">
           <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Smartphone size={14} className="text-slate-500" /> {t(state.language, 'currentDevice')}
              </h3>
              <span className="text-[10px] font-bold text-green-500 flex items-center gap-1 bg-green-50 px-2 py-1 rounded-full">
                 <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
                 {t(state.language, 'connected')}
              </span>
           </div>
           
           <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
              <div className="text-sm font-bold text-slate-800 mb-1">{t(state.language, 'deviceModel')}</div>
              <div className="text-[10px] text-slate-500 font-mono">{t(state.language, 'deviceMac')}</div>
           </div>

           <div className="grid grid-cols-2 gap-2">
              <button className="flex items-center justify-center gap-1.5 py-2.5 bg-red-50 text-red-600 font-bold text-[11px] border border-red-100 rounded-xl transition-all active:scale-95">
                <Bluetooth size={12} /> {t(state.language, 'disconnect')}
              </button>
              <button className="flex items-center justify-center gap-1.5 py-2.5 bg-slate-50 text-slate-600 font-bold text-[11px] border border-slate-200 rounded-xl transition-all active:scale-95">
                <RefreshCw size={12} /> {t(state.language, 'rematch')}
              </button>
           </div>
        </div>

        {/* Preferences */}
        <div className="bg-white rounded-[20px] p-2 shadow-sm border border-slate-100 divide-y divide-slate-50">
           <div className="relative w-full flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 transition-colors">
              <div className="flex items-center gap-3">
                 <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
                    <Globe size={16} />
                 </div>
                 <span className="text-sm font-bold text-slate-700">{t(state.language, 'language')}</span>
              </div>
              <div className="flex items-center gap-2 pointer-events-none">
                 <span className="text-sm font-bold text-slate-500">
                    {state.language === 'en' ? 'English' : state.language === 'zh' ? '中文' : state.language === 'de' ? 'Deutsch' : state.language === 'es' ? 'Español' : '日本語'}
                 </span>
                 <ChevronRight size={18} className="text-slate-300" />
              </div>
              <select 
                value={state.language} 
                onChange={(e) => setState(prev => ({ ...prev, language: e.target.value as any }))}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              >
                 <option value="en">English</option>
                 <option value="zh">中文</option>
                 <option value="de">Deutsch</option>
                 <option value="es">Español</option>
                 <option value="ja">日本語</option>
              </select>
           </div>
        </div>

        {/* Maintenance */}
        <div className="bg-white rounded-[20px] p-2 shadow-sm border border-slate-100 divide-y divide-slate-50">
           <SettingItem icon={RefreshCw} label={t(state.language, 'firmwareUpdate')} badge={t(state.language, 'firmwareVersion')} />
           <SettingItem icon={AlertCircle} label={t(state.language, 'diagnostics')} />
           <SettingItem icon={BookOpen} label={t(state.language, 'manual')} />
        </div>

      </div>

      {/* Profile Edit Overlay */}
      <AnimatePresence>
        {isEditingProfile && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 flex flex-col justify-end bg-black/40 backdrop-blur-sm pointer-events-auto"
          >
             <motion.div 
               initial={{ y: '100%' }}
               animate={{ y: 0 }}
               exit={{ y: '100%' }}
               transition={{ type: "spring", bounce: 0, duration: 0.4 }}
               className="bg-white rounded-t-3xl pt-6 pb-safe px-5 shadow-2xl relative"
             >
                <div className="flex justify-between items-center mb-6">
                   <h2 className="text-xl font-bold text-slate-800">{t(state.language, 'editProfile')}</h2>
                   <button onClick={() => setIsEditingProfile(false)} className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 active:scale-90">
                     <X size={16} />
                   </button>
                </div>
                
                <div className="space-y-4 mb-8">
                  <div>
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">{t(state.language, 'username')}</label>
                    <input 
                      type="text" 
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-800 font-medium focus:outline-none focus:border-blue-500 focus:bg-white transition-colors"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 block">{t(state.language, 'avatar')}</label>
                    <input 
                      type="text" 
                      value={editAvatar}
                      onChange={(e) => setEditAvatar(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 text-slate-800 font-medium focus:outline-none focus:border-blue-500 focus:bg-white transition-colors"
                    />
                  </div>
                </div>

                <div className="flex gap-3 mb-4">
                  <button onClick={() => setIsEditingProfile(false)} className="flex-1 py-3.5 rounded-xl text-slate-600 font-bold bg-slate-100 active:scale-95 transition-transform">
                    {t(state.language, 'cancel')}
                  </button>
                  <button onClick={saveProfile} className="flex-1 py-3.5 rounded-xl text-white font-bold bg-slate-900 active:scale-95 transition-transform">
                    {t(state.language, 'save')}
                  </button>
                </div>
             </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SettingItem({ icon: Icon, label, badge }: { icon: any; label: string; badge?: string }) {
  return (
    <button className="w-full flex items-center justify-between p-3 rounded-xl hover:bg-slate-50 transition-colors active:scale-[0.98]">
      <div className="flex items-center gap-3">
         <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500">
            <Icon size={16} />
         </div>
         <span className="text-sm font-bold text-slate-700">{label}</span>
      </div>
      <div className="flex items-center gap-2">
         {badge && <span className="bg-blue-600 text-white text-[10px] font-bold px-2 py-1 rounded-full">{badge}</span>}
         <ChevronRight size={18} className="text-slate-300" />
      </div>
    </button>
  );
}

function BookOpen(props: any) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
  )
}
