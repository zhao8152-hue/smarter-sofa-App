import React, { Component, ErrorInfo, ReactNode } from 'react';
import { t } from '../i18n';

// Detect language from localStorage or default to 'en'
function getLang(): string {
  try {
    const stored = localStorage.getItem('sofa-lang');
    if (stored) return stored;
  } catch {}
  return navigator.language?.startsWith('zh') ? 'zh'
    : navigator.language?.startsWith('de') ? 'de'
    : navigator.language?.startsWith('es') ? 'es'
    : navigator.language?.startsWith('ja') ? 'ja'
    : 'en';
}

interface Props {
  children?: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  errorType: 'unknown' | 'webgl' | 'context_lost';
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorType: 'unknown'
  };

  public static getDerivedStateFromError(error: Error): State {
    const msg = error.message?.toLowerCase() || '';
    if (msg.includes('webgl') || msg.includes('context') || msg.includes('gpu') || msg.includes('shader')) {
      return { hasError: true, errorType: 'webgl' };
    }
    if (msg.includes('context lost') || msg.includes('contextlost')) {
      return { hasError: true, errorType: 'context_lost' };
    }
    return { hasError: true, errorType: 'unknown' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorType: 'unknown' });
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      const isWebGLError = this.state.errorType === 'webgl' || this.state.errorType === 'context_lost';
      const lang = getLang();

      return (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-slate-50 text-slate-500 text-center">
          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mb-3">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
              <circle cx="12" cy="12" r="3"/>
              <line x1="1" y1="1" x2="23" y2="23"/>
            </svg>
          </div>
          <p className="font-bold text-slate-700 mb-1 text-sm">
            {isWebGLError ? t(lang, 'webglUnavailable') : t(lang, 'displayError')}
          </p>
          <p className="text-xs text-slate-400 max-w-[200px] leading-relaxed mb-4">
            {isWebGLError ? t(lang, 'webglErrorDesc') : t(lang, 'genericErrorDesc')}
          </p>
          <button
            className="px-5 py-2 bg-slate-900 text-white rounded-xl text-sm font-bold shadow-sm active:scale-95 transition-transform"
            onClick={this.handleRetry}
          >
            {t(lang, 'retry')}
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
