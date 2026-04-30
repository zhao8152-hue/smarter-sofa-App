import React, { useState, useRef, useEffect, useCallback } from 'react';
import { AppState } from '../types';
import { cn } from '../lib/utils';
import { Play, Pause, SkipBack, SkipForward, VolumeX, Volume2, Music, Shuffle, Repeat, Repeat1, ListMusic, Activity } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { t } from '../i18n';

interface Props {
  state: AppState;
  setState: React.Dispatch<React.SetStateAction<AppState>>;
}

// ─── Playlist Data ────────────────────────────────────────────────
interface Song {
  title: string;
  artist: string;
  duration: number; // seconds
  coverGradient: string;
  lyrics: string[];
}

const playlist: Song[] = [
  {
    title: 'Midnight Lounge',
    artist: 'Velvet Echo',
    duration: 270,
    coverGradient: 'from-indigo-400 to-purple-600',
    lyrics: [
      'Shadows dance across the room',
      'Moonlight whispers through the gloom',
      'Soft vibrations fill the air',
      'Midnight magic everywhere',
      'Let the rhythm take control',
      'Feel the warmth within your soul',
      'Candlelight and velvet dreams',
      'Nothing is as real as it seems',
      'Floating on a sea of calm',
      'Singing a midnight psalm',
    ],
  },
  {
    title: 'Sapphire Rain',
    artist: 'Luna Waves',
    duration: 225,
    coverGradient: 'from-blue-400 to-cyan-600',
    lyrics: [
      'Raindrops falling on the glass',
      'Time is moving slow at last',
      'Every drop a gentle sound',
      'Peace and quiet all around',
      'Close your eyes and drift away',
      'Sapphire colors paint the day',
      'Washing all your cares away',
      'In the sapphire rain we stay',
    ],
  },
  {
    title: 'Golden Hour',
    artist: 'Amber Drift',
    duration: 312,
    coverGradient: 'from-amber-400 to-orange-600',
    lyrics: [
      'Sunset paints the evening sky',
      'Golden clouds go drifting by',
      'Warmth upon your skin so light',
      'Everything feels just right',
      'Amber glow upon the sea',
      'This is where I want to be',
      'Hours turn to moments sweet',
      'Golden hour makes life complete',
      'Hold this feeling close and near',
      'Let the golden light appear',
    ],
  },
  {
    title: 'Velvet Skies',
    artist: 'Cloud Nine',
    duration: 248,
    coverGradient: 'from-rose-400 to-pink-600',
    lyrics: [
      'Crimson fading into blue',
      'Velvet skies above for you',
      'Stars begin to show their light',
      'Day surrenders to the night',
      'Floating on a cloud so high',
      'Watching time go gently by',
      'In this moment we are free',
      'Velvet skies and you and me',
    ],
  },
  {
    title: 'Ocean Breeze',
    artist: 'Coastal Dream',
    duration: 232,
    coverGradient: 'from-teal-400 to-emerald-600',
    lyrics: [
      'Waves are crashing on the shore',
      'Ocean calling evermore',
      'Salt upon the gentle breeze',
      'Swaying through the willow trees',
      'Seashells whisper tales of old',
      'Stories that the ocean told',
      'Drifting on the tide so free',
      'Ocean breeze and you and me',
    ],
  },
  {
    title: 'Stargazer',
    artist: 'Night Pulse',
    duration: 285,
    coverGradient: 'from-violet-400 to-indigo-600',
    lyrics: [
      'Counting stars across the sky',
      'Constellations drifting by',
      'Pulsing light from far away',
      'Dancing till the break of day',
      'Stargazer hold your gaze',
      'Lost in cosmic purple haze',
      'Nebula of dreams unfold',
      'Stories that the stars have told',
      'Infinite and boundless space',
      'Find your calm and find your place',
    ],
  },
  {
    title: 'Cherry Blossom',
    artist: 'Silk Road',
    duration: 210,
    coverGradient: 'from-pink-300 to-rose-500',
    lyrics: [
      'Petals drifting on the wind',
      'Where the river starts to bend',
      'Cherry blossoms pink and white',
      'Dancing in the fading light',
      'Silk and tea and ancient songs',
      'To this quiet place belongs',
      'Breathe in peace and breathe out pain',
      'Blossoms fall like gentle rain',
    ],
  },
  {
    title: 'Moonlit Walk',
    artist: 'Deep Horizon',
    duration: 301,
    coverGradient: 'from-slate-400 to-zinc-600',
    lyrics: [
      'Footsteps echo on the path',
      'Moonlight makes the shadows laugh',
      'Cool night air upon your face',
      'Moving at your own sweet pace',
      'Lanterns glow along the way',
      'Guiding you to end of day',
      'Deep horizon stretching far',
      'Every step a shooting star',
      'Walk until the world grows still',
      'Moonlight valley past the hill',
      'Rest your eyes and dream tonight',
      'Everything will be all right',
    ],
  },
];

const formatTime = (seconds: number) => {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
};

export default function MultimediaTab({ state, setState }: Props) {
  // ─── Audio Player State ──────────────────────────────────────
  const [currentSongIndex, setCurrentSongIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [volume, setVolume] = useState(60);
  const [repeatMode, setRepeatMode] = useState<'none' | 'all' | 'one'>('none');
  const [isShuffle, setIsShuffle] = useState(false);
  const [isHapticSync, setIsHapticSync] = useState(false);
  const [isDraggingProgress, setIsDraggingProgress] = useState(false);

  // ─── Lighting State ──────────────────────────────────────────
  const [isLightOn, setIsLightOn] = useState(true);
  const [lightMode, setLightMode] = useState<'solid'|'breathing'|'flow'|'rhythm'>('solid');
  const [lightColor, setLightColor] = useState('hsl(210, 100%, 50%)');
  const [isDragging, setIsDragging] = useState(false);
  const wheelRef = useRef<HTMLDivElement>(null);

  const currentSong = playlist[currentSongIndex];
  const progress = Math.min((elapsed / currentSong.duration) * 100, 100);
  const currentLyricIndex = Math.min(
    Math.floor((elapsed / currentSong.duration) * currentSong.lyrics.length),
    currentSong.lyrics.length - 1
  );

  // ─── Progress Animation ──────────────────────────────────────
  useEffect(() => {
    if (!isPlaying || isDraggingProgress) return;
    const timer = setInterval(() => {
      setElapsed(prev => {
        const next = prev + 0.05;
        return next >= currentSong.duration ? currentSong.duration : next;
      });
    }, 50);
    return () => clearInterval(timer);
  }, [isPlaying, isDraggingProgress, currentSong.duration, currentSongIndex]);

  // ─── Handle Song End ─────────────────────────────────────────
  useEffect(() => {
    if (elapsed < currentSong.duration || !isPlaying) return;

    if (repeatMode === 'one') {
      setElapsed(0);
      return;
    }

    let nextIndex: number;
    if (isShuffle) {
      do { nextIndex = Math.floor(Math.random() * playlist.length); }
      while (nextIndex === currentSongIndex && playlist.length > 1);
    } else {
      nextIndex = currentSongIndex + 1;
    }

    if (nextIndex >= playlist.length) {
      if (repeatMode === 'all') {
        setCurrentSongIndex(0);
        setElapsed(0);
      } else {
        setIsPlaying(false);
        setElapsed(0);
      }
    } else {
      setCurrentSongIndex(nextIndex);
      setElapsed(0);
    }
  }, [elapsed]); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Global pointer-up listener for progress drag ────────────
  useEffect(() => {
    if (!isDraggingProgress) return;
    const handleUp = () => setIsDraggingProgress(false);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('touchend', handleUp);
    return () => {
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('touchend', handleUp);
    };
  }, [isDraggingProgress]);

  // ─── Next / Previous ─────────────────────────────────────────
  const playNext = useCallback(() => {
    let nextIndex: number;
    if (isShuffle) {
      do { nextIndex = Math.floor(Math.random() * playlist.length); }
      while (nextIndex === currentSongIndex && playlist.length > 1);
    } else {
      nextIndex = currentSongIndex + 1;
      if (nextIndex >= playlist.length) nextIndex = repeatMode === 'all' ? 0 : 0;
    }
    setCurrentSongIndex(nextIndex);
    setElapsed(0);
  }, [isShuffle, currentSongIndex, repeatMode]);

  const playPrev = useCallback(() => {
    if (elapsed > 3) {
      setElapsed(0);
      return;
    }
    let prevIndex: number;
    if (isShuffle) {
      do { prevIndex = Math.floor(Math.random() * playlist.length); }
      while (prevIndex === currentSongIndex && playlist.length > 1);
    } else {
      prevIndex = currentSongIndex - 1;
      if (prevIndex < 0) prevIndex = playlist.length - 1;
    }
    setCurrentSongIndex(prevIndex);
    setElapsed(0);
  }, [elapsed, isShuffle, currentSongIndex]);

  // ─── Color Wheel Handlers ────────────────────────────────────
  const updateColorFromEvent = (e: React.MouseEvent | React.TouchEvent | MouseEvent | TouchEvent) => {
    if (!isLightOn) return;
    let clientX: number, clientY: number;
    if ('touches' in e) {
        clientX = e.touches[0].clientX;
        clientY = e.touches[0].clientY;
    } else {
        clientX = (e as MouseEvent).clientX;
        clientY = (e as MouseEvent).clientY;
    }

    if (!wheelRef.current) return;
    const rect = wheelRef.current.getBoundingClientRect();
    const x = clientX - rect.left - rect.width / 2;
    const y = clientY - rect.top - rect.height / 2;
    const angle = Math.atan2(y, x);
    let hue = (angle * 180) / Math.PI + 90;
    if (hue < 0) hue += 360;
    setLightColor(`hsl(${Math.round(hue)}, 100%, 50%)`);
  };

  const handlePointerDown = (e: React.MouseEvent | React.TouchEvent) => {
    setIsDragging(true);
    updateColorFromEvent(e);
  };

  useEffect(() => {
    const handleGlobalPointerMove = (e: MouseEvent | TouchEvent) => {
        if (isDragging) updateColorFromEvent(e);
    };
    const handleGlobalPointerUp = () => setIsDragging(false);
    if (isDragging) {
        window.addEventListener('mousemove', handleGlobalPointerMove);
        window.addEventListener('touchmove', handleGlobalPointerMove, { passive: false });
        window.addEventListener('mouseup', handleGlobalPointerUp);
        window.addEventListener('touchend', handleGlobalPointerUp);
    }
    return () => {
        window.removeEventListener('mousemove', handleGlobalPointerMove);
        window.removeEventListener('touchmove', handleGlobalPointerMove);
        window.removeEventListener('mouseup', handleGlobalPointerUp);
        window.removeEventListener('touchend', handleGlobalPointerUp);
    };
  }, [isDragging]);

  const lightEffects = [
    { id: 'solid', label: t(state.language, 'solid') },
    { id: 'breathing', label: t(state.language, 'breathing') },
    { id: 'flow', label: t(state.language, 'flow') },
    { id: 'rhythm', label: t(state.language, 'rhythm') }
  ];

  return (
    <div className="h-full overflow-y-auto w-full flex flex-col pb-8">
      {/* Header */}
      <div className="px-4 pt-10 pb-4 shrink-0">
        <h2 className="text-xl font-bold text-slate-800">{t(state.language, 'atmosphere')}</h2>
      </div>

      {/* Content Area */}
      <div className="flex-1 overflow-y-auto px-4 space-y-4 pb-8 z-20 overflow-x-hidden">

        {/* Light Settings */}
        <div className="bg-white rounded-[20px] p-4 shadow-sm border border-slate-100">
          <div className="flex justify-between items-center mb-6">
            <h3 className="text-sm font-bold text-slate-800">{t(state.language, 'lightSettings')}</h3>
            <div
              onClick={() => setIsLightOn(!isLightOn)}
              className="w-10 h-5 bg-slate-200 rounded-full relative cursor-pointer"
            >
               <div className={cn("absolute top-0.5 bottom-0.5 w-4 rounded-full transition-all shadow-sm", isLightOn ? "right-0.5 bg-blue-500" : "left-0.5 bg-slate-400")} />
            </div>
          </div>

          {/* Color Wheel Controller */}
          <div className="flex justify-center mb-8 relative">
            <div
              ref={wheelRef}
              onMouseDown={(e) => isLightOn && handlePointerDown(e)}
              onTouchStart={(e) => isLightOn && handlePointerDown(e)}
              className={cn(
                "w-48 h-48 rounded-full shadow-inner relative transition-all duration-500",
                isLightOn ? "cursor-pointer touch-none" : "grayscale saturate-0 opacity-50 cursor-not-allowed"
              )}
              style={{ background: 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }}
            >
              <div className="absolute inset-8 bg-white rounded-full flex flex-col items-center justify-center shadow-lg border border-slate-50">
                 <div className="w-10 h-10 rounded-full mb-1 border-2 border-slate-200 transition-colors" style={{ backgroundColor: isLightOn ? lightColor : '#e2e8f0' }} />
                 <span className="text-[10px] text-slate-400 font-bold tracking-wider">{t(state.language, 'selectedColor')}</span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
             <div className="grid grid-cols-4 gap-2">
               {lightEffects.map((effect) => (
                 <button
                  key={effect.id}
                  onClick={() => setLightMode(effect.id as any)}
                  className={cn(
                    "py-2 rounded-xl text-xs font-bold transition-all border",
                    lightMode === effect.id ? "bg-slate-900 text-white border-slate-900" : "bg-slate-50 text-slate-500 border-slate-100 hover:bg-slate-100"
                  )}>
                   {effect.label}
                 </button>
               ))}
             </div>
          </div>
        </div>

        {/* Audio Player */}
        <div className="bg-white rounded-[20px] p-5 shadow-sm border border-slate-100 mb-6">
          <div className="flex items-center justify-between mb-4">
             <div className="text-xs font-bold text-slate-400 tracking-wider">{t(state.language, 'nowPlaying')}</div>
             <div className="flex items-center gap-1.5">
               <span className="text-[10px] text-slate-300 font-bold">{currentSongIndex + 1}/{playlist.length}</span>
               <button className="w-8 h-8 rounded-full bg-slate-50 flex items-center justify-center text-slate-400 hover:text-slate-600">
                 <ListMusic size={16} />
               </button>
             </div>
          </div>

          <div className="flex items-center gap-4 mb-5">
            {/* Album Art */}
            <div className={cn(
              "w-20 h-20 bg-gradient-to-br rounded-2xl flex items-center justify-center shrink-0 shadow-sm border border-slate-100 overflow-hidden relative",
              currentSong.coverGradient
            )}>
               <Music className="text-white/60 absolute" size={32} />
               <motion.div
                 animate={{ rotate: isPlaying ? 360 : 0 }}
                 transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
                 className="absolute inset-2 border-2 border-dashed border-white/30 rounded-full"
               />
            </div>
            <div className="flex-1 overflow-hidden">
               <h3 className="text-base font-bold text-slate-800 truncate mb-0.5">{currentSong.title}</h3>
               <div className="text-sm text-slate-400 font-medium truncate mb-2">{currentSong.artist}</div>

               {/* Lyrics Display */}
               <div className="w-full h-[48px] overflow-hidden relative">
                 <AnimatePresence mode="wait">
                   <motion.div
                     key={currentLyricIndex}
                     initial={{ opacity: 0, y: 6 }}
                     animate={{ opacity: 1, y: 0 }}
                     exit={{ opacity: 0, y: -6 }}
                     transition={{ duration: 0.3, ease: 'easeOut' }}
                     className="flex flex-col justify-center"
                   >
                     <p className="text-[9px] text-slate-300 h-[14px] leading-[14px] truncate">
                       {currentLyricIndex > 0 ? currentSong.lyrics[currentLyricIndex - 1] : '\u00A0'}
                     </p>
                     <p className="text-[11px] text-blue-500 font-bold h-[16px] leading-[16px] truncate">
                       {currentSong.lyrics[currentLyricIndex]}
                     </p>
                     <p className="text-[9px] text-slate-300 h-[14px] leading-[14px] truncate">
                       {currentLyricIndex < currentSong.lyrics.length - 1 ? currentSong.lyrics[currentLyricIndex + 1] : '\u00A0'}
                     </p>
                   </motion.div>
                 </AnimatePresence>
               </div>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="mb-5">
             <div className="flex justify-between items-center text-[10px] font-bold text-slate-400 mb-2">
                <span>{formatTime(elapsed)}</span>
                <span>{formatTime(currentSong.duration)}</span>
             </div>
             <div className="w-full h-1.5 relative flex items-center">
                <div className="absolute inset-x-0 h-1.5 bg-slate-100 rounded-full overflow-hidden pointer-events-none">
                  <div className="absolute top-0 left-0 h-full bg-blue-500 rounded-full" style={{ width: `${progress}%` }} />
                </div>
                <input
                  type="range" min="0" max="100" step="0.1"
                  value={progress}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setElapsed((val / 100) * currentSong.duration);
                  }}
                  onPointerDown={() => setIsDraggingProgress(true)}
                  className="w-full absolute inset-0 opacity-0 cursor-pointer z-10"
                />
                <div
                  className="absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-full top-1/2 -translate-y-1/2 shadow-sm pointer-events-none"
                  style={{ left: `calc(${progress}% - 6px)` }}
                />
             </div>
          </div>

          {/* Playback Controls */}
          <div className="flex justify-between items-center mb-6">
            <button
              onClick={() => setIsShuffle(!isShuffle)}
              className={cn("active:scale-95 transition-colors", isShuffle ? "text-blue-500" : "text-slate-300")}
            >
              <Shuffle size={20} />
            </button>
            <div className="flex items-center gap-6">
              <button
                onClick={playPrev}
                className="text-slate-400 hover:text-slate-600 active:scale-95 transition-transform"
              >
                <SkipBack size={24} fill="currentColor" />
              </button>
              <button
                onClick={() => setIsPlaying(!isPlaying)}
                className="w-16 h-16 bg-slate-900 text-white rounded-full flex items-center justify-center shadow-xl active:scale-95 transition-all hover:bg-slate-800"
              >
                 {isPlaying ? <Pause size={28} fill="currentColor" /> : <Play size={28} fill="currentColor" className="ml-1" />}
              </button>
              <button
                onClick={playNext}
                className="text-slate-400 hover:text-slate-600 active:scale-95 transition-transform"
              >
                <SkipForward size={24} fill="currentColor" />
              </button>
            </div>
            <button
              onClick={() => setRepeatMode(prev => prev === 'none' ? 'all' : prev === 'all' ? 'one' : 'none')}
              className={cn("active:scale-95 transition-colors relative", repeatMode !== 'none' ? "text-blue-500" : "text-slate-300")}
            >
              {repeatMode === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
              {repeatMode !== 'none' && <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-blue-500" />}
            </button>
          </div>

          {/* Volume Control */}
          <div className="flex items-center gap-3 px-3 py-3 bg-slate-50 rounded-xl mb-4">
            <VolumeX size={16} className="text-slate-400 shrink-0" />
            <div className="flex-1 h-1.5 relative flex items-center">
               <div className="absolute inset-x-0 h-1.5 bg-slate-200 rounded-full overflow-hidden pointer-events-none">
                 <div className="absolute top-0 left-0 h-full bg-slate-800 rounded-full" style={{ width: `${volume}%` }} />
               </div>
               <input
                 type="range" min="0" max="100"
                 value={volume}
                 onChange={(e) => setVolume(parseInt(e.target.value))}
                 className="w-full absolute inset-0 opacity-0 cursor-pointer z-10"
               />
               <div
                 className="absolute w-4 h-4 bg-white border border-slate-200 rounded-full top-1/2 -translate-y-1/2 shadow-sm pointer-events-none flex items-center justify-center"
                 style={{ left: `calc(${volume}% - 8px)` }}
               >
                  <div className="w-1 h-1 bg-slate-300 rounded-full" />
               </div>
            </div>
            <Volume2 size={16} className="text-slate-600 shrink-0" />
          </div>

          {/* Sound Preferences */}
          <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 no-scrollbar">
            {[{id:'pop',key:'eqPop'},{id:'jazz',key:'eqJazz'},{id:'rock',key:'eqRock'},{id:'bass',key:'eqBass'},{id:'classical',key:'eqClassical'}].map((eq) => (
               <button
                 key={eq.id}
                 onClick={() => setState(p => ({ ...p, audio: { ...p.audio, preset: eq.id as any } }))}
                 className={cn(
                   "px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition-colors border",
                   state.audio.preset === eq.id ? "bg-slate-900 border-slate-900 text-white" : "bg-white border-slate-200 text-slate-500 hover:bg-slate-50"
                 )}
               >
                 {t(state.language, eq.key as any)}
               </button>
            ))}
          </div>
        </div>

        {/* 4D Haptic Sync */}
        <div className="bg-white rounded-[20px] p-4 shadow-sm border border-slate-100 flex items-center justify-between mb-8">
           <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-blue-500">
                 <Activity size={20} />
              </div>
              <div className="flex flex-col">
                 <span className="text-sm font-bold text-slate-800">{t(state.language, 'hapticSync')}</span>
                 <span className="text-[10px] font-bold text-slate-400">{t(state.language, 'hapticSyncDesc')}</span>
              </div>
           </div>
           <div
             onClick={() => setIsHapticSync(!isHapticSync)}
             className={cn("w-12 h-6 rounded-full relative cursor-pointer transition-colors shadow-inner", isHapticSync ? "bg-blue-500" : "bg-slate-200")}
           >
              <div className={cn("absolute top-0.5 bottom-0.5 w-5 rounded-full bg-white transition-all shadow-sm", isHapticSync ? "right-0.5" : "left-0.5")} />
           </div>
        </div>

      </div>
    </div>
  );
}
