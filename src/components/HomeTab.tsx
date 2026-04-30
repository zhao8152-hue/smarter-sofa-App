import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { AppState, SeatState, ModelConfig } from '../types';
import { ErrorBoundary } from './ErrorBoundary';
import { cn } from '../lib/utils';
import {
  Wind, Thermometer, Activity, Aperture,
  ChevronDown, MoreHorizontal, Mic, RotateCcw,
  BookOpen, Briefcase, Users, User, Film, Moon, X, Disc, HeartHandshake,
  Loader2
} from 'lucide-react';
import { t } from '../i18n';
import { MODELS } from '../models';
import SofaVisualizer from './SofaVisualizer';

interface Props {
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
  modelConfig: ModelConfig;
}

export default function HomeTab({ state, setState, modelConfig }: Props) {
  const currentSeat = state.selection === 'right' ? state.rightSeat : state.leftSeat;
  const [isListening, setIsListening] = useState(false);
  const [voiceText, setVoiceText] = useState('');
  const [showModelPicker, setShowModelPicker] = useState(false);
  const headerRef = useRef<HTMLDivElement>(null);

  // 点击外部关闭模型选择器
  useEffect(() => {
    if (!showModelPicker) return;
    const handler = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setShowModelPicker(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showModelPicker]);

  const updateLevel = (key: 'ventilation' | 'heating' | 'massage', val: number) => {
    setState(prev => {
      const updateOne = (seat: SeatState) => ({
        ...seat,
        [key]: val
      });

      if (prev.selection === 'both') {
        return {
          ...prev, leftSeat: updateOne(prev.leftSeat), rightSeat: updateOne(prev.rightSeat),
        };
      }
      return {
        ...prev,
        [prev.selection === 'left' ? 'leftSeat' : 'rightSeat']: updateOne(
          prev.selection === 'left' ? prev.leftSeat : prev.rightSeat
        ),
      };
    });
  };

  const applyPreset = (preset: Partial<SeatState>) => {
    setState(prev => {
      const applyOne = (seat: SeatState) => ({ ...seat, ...preset });
      if (prev.selection === 'both') {
        return { ...prev, leftSeat: applyOne(prev.leftSeat), rightSeat: applyOne(prev.rightSeat) };
      }
      return {
        ...prev,
        [prev.selection === 'left' ? 'leftSeat' : 'rightSeat']: applyOne(
          prev.selection === 'left' ? prev.leftSeat : prev.rightSeat
        ),
      };
    });
  };

  const simulateVoiceCommand = () => {
    setIsListening(true);
    setVoiceText(t(state.language, 'listening'));

    setTimeout(() => {
      setVoiceText(t(state.language, 'switchingMovie'));
    }, 1500);

    setTimeout(() => {
      setVoiceText(t(state.language, 'switchedMovie'));
      applyPreset({ headAngle: 30, legAngle: 45, heating: 1 });
    }, 3000);

    setTimeout(() => {
      setIsListening(false);
      setVoiceText('');
    }, 4500);
  };

  const [activeControl, setActiveControl] = React.useState<'angle' | 'massage' | 'heating' | 'ventilation'>('angle');

  return (
    <div className="h-full flex flex-col relative w-full bg-[#f5f6f8]">
      {/* Grid Pattern Background */}
      <div className="absolute top-0 left-0 right-0 h-[40%] bg-[linear-gradient(to_right,#e5e7eb_1px,transparent_1px),linear-gradient(to_bottom,#e5e7eb_1px,transparent_1px)] bg-[size:24px_24px] pointer-events-none" />
      <div className="absolute top-[30%] left-0 right-0 h-[10%] bg-gradient-to-b from-transparent to-[#f5f6f8] pointer-events-none" />

      {/* Header */}
      <div ref={headerRef} className="relative z-30 px-4 pt-8 pb-2 flex justify-between items-center shrink-0 pointer-events-auto">
        <button className="w-8 h-8 bg-black rounded-full text-white flex items-center justify-center shrink-0 shadow-sm active:scale-90 transition-transform">
          <User size={16} />
        </button>
        <button onClick={() => setShowModelPicker(!showModelPicker)} className="flex items-center gap-1 font-bold text-lg text-slate-800 active:opacity-70 transition-opacity">
          {MODELS.find(m => m.id === state.activeModelId)?.name ?? modelConfig.name ?? t(state.language, 'doubleSofa')} <ChevronDown size={20} className="text-slate-500" />
        </button>
        {/* Model Picker Dropdown */}
        {showModelPicker && (
          <div className="absolute top-full left-1/2 -translate-x-1/2 mt-1 bg-white rounded-2xl shadow-2xl border border-slate-100 py-2 z-50 min-w-[180px] overflow-hidden">
            {MODELS.map(m => (
              <button
                key={m.id}
                onClick={() => {
                  setState(prev => ({ ...prev, activeModelId: m.id }));
                  setShowModelPicker(false);
                }}
                className={cn(
                  "w-full px-4 py-3 text-left text-sm font-bold transition-colors flex items-center gap-3",
                  state.activeModelId === m.id
                    ? "bg-slate-100 text-slate-900"
                    : "text-slate-600 hover:bg-slate-50"
                )}
              >
                <div className={cn(
                  "w-5 h-5 rounded-full border-2 flex items-center justify-center",
                  state.activeModelId === m.id ? "border-slate-900" : "border-slate-200"
                )}>
                  {state.activeModelId === m.id && <div className="w-2.5 h-2.5 rounded-full bg-slate-900" />}
                </div>
                <div className="flex flex-col">
                  <span>{m.name}</span>
                  {m.description && <span className="text-[10px] font-normal text-slate-400">{m.description}</span>}
                </div>
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-2">
          <button
            onClick={simulateVoiceCommand}
            className="w-8 h-8 rounded-full border border-slate-200 bg-white/80 backdrop-blur flex items-center justify-center shadow-sm active:scale-90 transition-transform text-slate-600 hover:text-blue-500 hover:border-blue-200"
          >
             <Mic size={16}/>
          </button>
        </div>
      </div>

      {/* Visualizer Area */}
      <div className="relative z-10 min-h-[220px] flex-1 flex items-center justify-center shrink-0">
        <ErrorBoundary>
            <SofaVisualizer state={state} setState={setState} modelConfig={modelConfig} />
        </ErrorBoundary>

        {/* Left Seat Status Overlay Float */}
        <div className="absolute left-3 bottom-0 flex flex-col items-start gap-2 pointer-events-none z-20">
           <div className="flex flex-col items-start text-[10px] font-bold text-slate-700 bg-white/60 backdrop-blur-md px-2 py-1.5 rounded-lg shadow-sm border border-slate-100">
              <span className="flex items-center gap-1 text-slate-400"><span className="text-slate-700">P{state.leftSeat.massage || 0}</span> {t(state.language, 'statusMassage')} ·</span>
              <span className="flex items-center gap-1 mt-0.5 text-slate-400"><span className="text-slate-700">P{state.leftSeat.heating || 0}</span> {t(state.language, 'statusHeating')} ·</span>
              <span className="flex items-center gap-1 mt-0.5 text-slate-400"><span className="text-slate-700">P{state.leftSeat.ventilation || 0}</span> {t(state.language, 'statusVenting')} ·</span>
           </div>
        </div>

        {/* Right Seat Status Overlay Float Note */}
        <div className="absolute right-3 bottom-0 flex flex-col items-end gap-2 pointer-events-none z-20">
           <div className="flex flex-col items-end text-[10px] font-bold text-slate-700 bg-white/60 backdrop-blur-md px-2 py-1.5 rounded-lg shadow-sm border border-slate-100">
              <span className="flex items-center gap-1 text-slate-400">· {t(state.language, 'statusMassage')} <span className="text-slate-700">P{state.rightSeat.massage || 0}</span></span>
              <span className="flex items-center gap-1 mt-0.5 text-slate-400">· {t(state.language, 'statusHeating')} <span className="text-slate-700">P{state.rightSeat.heating || 0}</span></span>
              <span className="flex items-center gap-1 mt-0.5 text-slate-400">· {t(state.language, 'statusVenting')} <span className="text-slate-700">P{state.rightSeat.ventilation || 0}</span></span>
           </div>
        </div>
      </div>

      {/* Content Area - Unified Control Card */}
      <div className="flex-1 overflow-y-auto px-4 pb-8 z-20 space-y-4 pt-10">
        <div className="bg-white rounded-[28px] p-5 shadow-sm border border-slate-100 min-h-[min-content]">

           {/* Compact Tab Switcher inside the card */}
           <div className="flex gap-2 mb-6">
             {[
               { id: 'angle', label: t(state.language, 'angle'), icon: Aperture },
               { id: 'massage', label: t(state.language, 'massage'), icon: Activity },
               { id: 'heating', label: t(state.language, 'heating'), icon: Thermometer },
               { id: 'ventilation', label: t(state.language, 'ventilation'), icon: Wind },
             ].map((ctrl) => (
               <button
                 key={ctrl.id}
                 onClick={() => setActiveControl(ctrl.id as any)}
                 className={cn(
                   "flex-1 py-2.5 rounded-[18px] flex flex-col items-center justify-center gap-1 transition-all",
                   activeControl === ctrl.id ? "bg-slate-900 text-white shadow-md" : "bg-slate-50 text-slate-500 hover:bg-slate-100"
                 )}
               >
                 <ctrl.icon size={18} className="mb-0.5" />
                 <span className="text-[10px] font-bold tracking-tight">{ctrl.label}</span>
               </button>
             ))}
           </div>

           {/* Controls Section */}
           <div>
             {activeControl === 'angle' ? (
               <div className="space-y-6">
                 <div className="space-y-4">
                   {/* Backrest Angle */}
                   <div className="flex items-center gap-3">
                     <span className="text-[11px] font-bold text-slate-600 w-10 shrink-0">{t(state.language, 'back')}</span>
                     <div className="flex-1 h-2 relative flex items-center">
                        <div className="absolute inset-x-0 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div className="absolute top-0 left-0 h-full bg-[#E87040]" style={{ width: `${(currentSeat.headAngle / 60) * 100}%` }} />
                        </div>
                        <input
                          type="range" min="0" max="60"
                          value={currentSeat.headAngle}
                          onChange={(e) => applyPreset({ headAngle: parseInt(e.target.value) })}
                          className="w-full absolute inset-0 opacity-0 cursor-pointer z-10"
                        />
                        <div
                          className="absolute w-4 h-4 bg-white rounded-full shadow-sm pointer-events-none border-2 border-[#E87040]"
                          style={{ left: `calc(${(currentSeat.headAngle / 60) * 100}% - 8px)` }}
                        />
                     </div>
                     <span className="text-[11px] font-bold text-slate-400 w-8 text-right shrink-0">{currentSeat.headAngle}°</span>
                   </div>

                   {/* Legrest Angle */}
                   <div className="flex items-center gap-3">
                     <span className="text-[11px] font-bold text-slate-600 w-10 shrink-0">{t(state.language, 'leg')}</span>
                     <div className="flex-1 h-2 relative flex items-center">
                        <div className="absolute inset-x-0 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                           <div className="absolute top-0 left-0 h-full bg-[#E87040]" style={{ width: `${(currentSeat.legAngle / 90) * 100}%` }} />
                        </div>
                        <input
                          type="range" min="0" max="90"
                          value={currentSeat.legAngle}
                          onChange={(e) => applyPreset({ legAngle: parseInt(e.target.value) })}
                          className="w-full absolute inset-0 opacity-0 cursor-pointer z-10"
                        />
                        <div
                          className="absolute w-4 h-4 bg-white rounded-full shadow-sm pointer-events-none border-2 border-[#E87040]"
                          style={{ left: `calc(${(currentSeat.legAngle / 90) * 100}% - 8px)` }}
                        />
                     </div>
                     <span className="text-[11px] font-bold text-slate-400 w-8 text-right shrink-0">{currentSeat.legAngle}°</span>
                   </div>
                 </div>

                 {/* Quick Presets (Scenes) */}
                 <div className="flex justify-between pt-4 border-t border-slate-50">
                    {[
                      { id: 'sleep', label: t(state.language, 'sleep'), icon: Moon, preset: { headAngle: 60, legAngle: 80 } },
                      { id: 'movie', label: t(state.language, 'movie'), icon: Film, preset: { headAngle: 45, legAngle: 15 } },
                      { id: 'read', label: t(state.language, 'read'), icon: BookOpen, preset: { headAngle: 30, legAngle: 45 } },
                      { id: 'host', label: t(state.language, 'welcome'), icon: HeartHandshake, preset: { headAngle: 0, waitAngle: 0, legAngle: 0, heating: 0, massage: 0, ventilation: 0 } },
                    ].map((m) => (
                      <button key={m.id} onClick={() => applyPreset(m.preset)} className="flex flex-col items-center gap-2 active:scale-95 transition-all">
                         <div className="w-10 h-10 bg-slate-50 rounded-full flex items-center justify-center text-slate-600 hover:text-slate-900 border border-slate-100 hover:bg-slate-100 transition-colors">
                           <m.icon size={18} strokeWidth={1.5} />
                         </div>
                         <span className="text-[10px] font-bold text-slate-500">{m.label}</span>
                      </button>
                    ))}
                 </div>
               </div>
             ) : (
               <div className="flex gap-2">
                 {[0, 1, 2, 3].map((level) => {
                   const isActive = currentSeat[activeControl as 'massage'|'heating'|'ventilation'] === level;
                   let label = '';
                   if (level === 0) label = t(state.language, 'off');
                   else if (level === 1) label = t(state.language, 'level1');
                   else if (level === 2) label = t(state.language, 'level2');
                   else if (level === 3) label = t(state.language, 'level3');

                   return (
                     <button
                       key={level}
                       onClick={() => updateLevel(activeControl as any, level)}
                       className={cn(
                          "flex-1 py-3 rounded-2xl text-[12px] font-bold transition-all border shadow-sm active:scale-95",
                          isActive ? "bg-slate-900 border-slate-900 text-white" : "bg-slate-50 border-slate-100 text-slate-500 hover:bg-slate-100"
                       )}
                     >
                        {label}
                     </button>
                   );
                 })}
               </div>
             )}
           </div>
        </div>
      </div>

      {/* Voice Assistant Overlay */}
      <AnimatePresence>
        {isListening && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 z-50 flex flex-col items-center justify-end pb-24 bg-black/40 backdrop-blur-sm pointer-events-auto"
          >
            <div className="absolute top-8 right-4">
               <button onClick={() => setIsListening(false)} className="w-8 h-8 rounded-full bg-white/20 backdrop-blur flex items-center justify-center text-white active:scale-90">
                 <X size={16} />
               </button>
            </div>

            <div className="flex flex-col items-center gap-8 w-full px-8">
               <motion.div
                 initial={{ y: 20, opacity: 0 }}
                 animate={{ y: 0, opacity: 1 }}
                 className="text-white text-lg font-bold text-center tracking-wide h-16 flex items-end drop-shadow-md"
               >
                 {voiceText}
               </motion.div>

               <div className="relative flex items-center justify-center w-24 h-24">
                 <motion.div
                   animate={{ scale: [1, 1.4, 1] }}
                   transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                   className="absolute inset-0 bg-blue-500 rounded-full blur-xl opacity-40 mix-blend-screen"
                 />
                 <motion.div
                   animate={{ scale: [1, 1.2, 1] }}
                   transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut", delay: 0.2 }}
                   className="absolute inset-2 bg-purple-500 rounded-full blur-lg opacity-40 mix-blend-screen"
                 />
                 <div className="w-16 h-16 bg-gradient-to-tr from-blue-600 to-purple-500 rounded-full flex items-center justify-center shadow-2xl relative z-10 border border-white/20">
                   <Mic size={24} className="text-white" />
                 </div>
               </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
