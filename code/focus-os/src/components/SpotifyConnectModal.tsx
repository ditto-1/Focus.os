import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  X,
  Music,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  ShieldCheck,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { spotifyApi, SpotifyStatusResponse } from '../services/apiClient';
import { playMechanicalClick } from '../utils/audio';

interface SpotifyConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAuthorized: () => void;
  soundEnabled: boolean;
  userName?: string;
}

type AuthStep = 'loading' | 'ready' | 'authorizing' | 'success' | 'unconfigured' | 'error';

export const SpotifyConnectModal: React.FC<SpotifyConnectModalProps> = ({
  isOpen,
  onClose,
  onAuthorized,
  soundEnabled,
  userName,
}) => {
  const [step, setStep] = useState<AuthStep>('loading');
  const [statusInfo, setStatusInfo] = useState<SpotifyStatusResponse | null>(null);
  const [authUrl, setAuthUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showOwnerSetup, setShowOwnerSetup] = useState<boolean>(false);
  const [copiedUri, setCopiedUri] = useState<boolean>(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearPollTimer = () => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const prepareAuthFlow = useCallback(async () => {
    setStep('loading');
    setErrorMsg(null);
    setAuthUrl(null);

    const status = await spotifyApi.getStatus();
    setStatusInfo(status);

    if (!status) {
      setStep('error');
      setErrorMsg('Unable to check Spotify connection status. Please sign in and try again.');
      return;
    }

    if (status.connected) {
      setStep('success');
      return;
    }

    if (!status.configured) {
      setStep('unconfigured');
      return;
    }

    const res = await spotifyApi.getAuthUrl();
    if (res.ok && res.url) {
      setAuthUrl(res.url);
      setStep('ready');
    } else {
      setStep(res.configured === false ? 'unconfigured' : 'error');
      setErrorMsg(res.error || 'Could not initialize Spotify authorization.');
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearPollTimer();
      return;
    }
    prepareAuthFlow();
    return () => clearPollTimer();
  }, [isOpen, prepareAuthFlow]);

  useEffect(() => {
    if (!isOpen) return;

    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }

      if (event.data?.type === 'SPOTIFY_OAUTH_SUCCESS') {
        clearPollTimer();
        setStep('success');
        onAuthorized();
        setTimeout(() => {
          onClose();
        }, 1200);
      } else if (event.data?.type === 'SPOTIFY_OAUTH_ERROR') {
        clearPollTimer();
        setStep('error');
        setErrorMsg(
          typeof event.data.message === 'string' && event.data.message.trim()
            ? event.data.message
            : 'Spotify authorization was cancelled or could not be completed.'
        );
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isOpen, onAuthorized, onClose]);

  if (!isOpen) return null;

  const launchPopup = () => {
    playMechanicalClick(soundEnabled);
    if (!authUrl) {
      prepareAuthFlow();
      return;
    }

    setErrorMsg(null);
    const popup = window.open(
      authUrl,
      'spotify_oauth_popup',
      'width=540,height=720,menubar=no,toolbar=no'
    );

    if (!popup) {
      setStep('error');
      setErrorMsg(
        'Your browser blocked the Spotify authorization window. Please allow popups for this site and try again.'
      );
      return;
    }

    popupRef.current = popup;
    setStep('authorizing');

    clearPollTimer();
    pollTimerRef.current = setInterval(() => {
      if (popup.closed) {
        clearPollTimer();
        // Refresh status in case authorization completed right before closing
        spotifyApi.getStatus().then((latest) => {
          if (latest?.connected) {
            setStep('success');
            onAuthorized();
            setTimeout(() => onClose(), 900);
          } else {
            // Prepare a fresh state/URL in case user closed popup to retry
            prepareAuthFlow();
          }
        });
      }
    }, 500);
  };

  const handleCopyRedirectUri = async () => {
    if (!statusInfo?.redirectUri) return;
    try {
      await navigator.clipboard.writeText(statusInfo.redirectUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#2D3142]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spotify-connect-modal-title"
    >
      <div className="w-full max-w-md bg-[#FAF8F5] border-t-3 border-x-2 sm:border-3 border-[#2D3142] rounded-t-2xl sm:rounded-2xl pixel-shadow-lg overflow-hidden max-h-[92dvh] flex flex-col">
        {/* Mobile Sheet Handle */}
        <div className="sm:hidden pt-2 pb-1 bg-[#CADBFB] flex justify-center shrink-0">
          <span className="w-10 h-1 rounded-full bg-[#2D3142]/30" />
        </div>

        {/* Top Modal Bar */}
        <div className="flex items-center justify-between px-4 py-2.5 sm:py-3 bg-[#CADBFB] border-b-2 border-[#2D3142] shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 sm:w-6 sm:h-6 rounded-md bg-[#7FB685] border border-[#2D3142] flex items-center justify-center shrink-0">
              <Music className="w-3.5 h-3.5 text-[#2D3142]" />
            </div>
            <h2
              id="spotify-connect-modal-title"
              className="font-mono text-sm font-bold text-[#2D3142] truncate"
            >
              Connect Spotify Account
            </h2>
          </div>

          <button
            type="button"
            onClick={() => {
              playMechanicalClick(soundEnabled);
              onClose();
            }}
            aria-label="Close Spotify authorization modal"
            className="pixel-btn min-h-[40px] min-w-[40px] sm:min-h-[32px] sm:min-w-[32px] p-1.5 sm:p-1 bg-[#FAF8F5] hover:bg-[#ffdad6] border border-[#2D3142] rounded-md text-[#2D3142] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 overflow-y-auto">
          {step === 'loading' && (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-center">
              <RefreshCw className="w-6 h-6 text-[#2D3142] animate-spin" />
              <p className="font-mono text-xs text-[#2D3142]/80">
                Preparing secure Spotify authorization...
              </p>
            </div>
          )}

          {step === 'ready' && (
            <>
              <div className="bg-[#F2EFE9] border-2 border-[#2D3142] rounded-xl p-3.5 pixel-inset-soft space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#2D3142]">
                    focus.os × Spotify
                  </span>
                  {userName && (
                    <span className="font-mono text-[10px] font-bold px-2 py-0.5 bg-[#FAF8F5] border border-[#2D3142] rounded-xs text-[#2D3142]">
                      {userName}
                    </span>
                  )}
                </div>
                <p className="font-sans text-xs text-[#2D3142]/80 leading-relaxed">
                  Authorize your Spotify account so you can spin your personal playlists on the Focus Deck and sync playback.
                </p>
              </div>

              <div className="space-y-2">
                <div className="font-mono text-[11px] font-bold text-[#2D3142] uppercase tracking-wide">
                  Permissions requested
                </div>
                <ul className="space-y-1.5 text-xs font-sans text-[#2D3142]/85">
                  <li className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#35693F] shrink-0 mt-0.5" />
                    <span>View your Spotify display name & account plan</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#35693F] shrink-0 mt-0.5" />
                    <span>Read your saved and collaborative playlists</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#35693F] shrink-0 mt-0.5" />
                    <span>See currently playing track & control active playback</span>
                  </li>
                </ul>
              </div>

              <div className="grid grid-cols-1 sm:flex sm:items-center sm:justify-end gap-2 pt-1">
                <button
                  type="button"
                  id="authorize-spotify-confirm-btn"
                  onClick={launchPopup}
                  className="sm:order-2 pixel-btn min-h-[46px] sm:min-h-0 px-4 py-2.5 sm:py-2 bg-[#7FB685] hover:bg-[#A3CFAB] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] pixel-shadow-sm inline-flex items-center justify-center gap-1.5"
                >
                  <span>Authorize with Spotify</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    onClose();
                  }}
                  className="sm:order-1 pixel-btn min-h-[44px] sm:min-h-0 px-3.5 py-2 bg-[#F2EFE9] hover:bg-[#FAF8F5] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142]"
                >
                  Cancel
                </button>
              </div>
            </>
          )}

          {step === 'authorizing' && (
            <div className="py-5 space-y-4 text-center">
              <div className="w-12 h-12 mx-auto rounded-xl bg-[#CADBFB] border-2 border-[#2D3142] flex items-center justify-center">
                <RefreshCw className="w-6 h-6 text-[#2D3142] animate-spin" />
              </div>
              <div className="space-y-1">
                <div className="font-mono text-sm font-bold text-[#2D3142]">
                  Waiting for Spotify authorization...
                </div>
                <p className="font-sans text-xs text-[#2D3142]/75 leading-relaxed">
                  Finish signing in and approving access in the Spotify popup window. This dialog will update automatically.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={launchPopup}
                  className="pixel-btn min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 bg-[#CADBFB] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142]"
                >
                  Reopen Spotify Window
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearPollTimer();
                    try {
                      popupRef.current?.close();
                    } catch {
                      // Ignore
                    }
                    prepareAuthFlow();
                  }}
                  className="pixel-btn min-h-[44px] sm:min-h-0 px-3.5 py-2 sm:py-1.5 bg-[#F2EFE9] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {step === 'success' && (
            <div className="py-6 flex flex-col items-center justify-center gap-3 text-center">
              <div className="w-12 h-12 rounded-xl bg-[#7FB685] border-2 border-[#2D3142] flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6 text-[#2D3142]" />
              </div>
              <div className="space-y-1">
                <div className="font-mono text-sm font-bold text-[#2D3142]">
                  Spotify Connected!
                </div>
                <p className="font-sans text-xs text-[#2D3142]/75">
                  Syncing your Spotify profile and playlists now...
                </p>
              </div>
            </div>
          )}

          {step === 'unconfigured' && (
            <div className="space-y-3">
              <div className="p-3.5 bg-[#F2EFE9] border-2 border-[#2D3142] rounded-xl flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-[#2D3142] shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <div className="font-mono font-bold text-[#2D3142]">
                    Spotify account linking is not enabled yet
                  </div>
                  <p className="font-sans text-[#2D3142]/80 leading-relaxed">
                    You can still spin <strong>Lofi Girl</strong> and <strong>Deep Focus</strong> right on the Focus Deck. To enable personal Spotify account sign-in, the app owner needs to connect a Spotify Client ID.
                  </p>
                </div>
              </div>

              <div className="border-2 border-[#2D3142] rounded-xl overflow-hidden bg-[#FAF8F5]">
                <button
                  type="button"
                  onClick={() => setShowOwnerSetup((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 bg-[#F2EFE9] flex items-center justify-between font-mono text-xs font-bold text-[#2D3142]"
                >
                  <span>App Owner Setup Details</span>
                  {showOwnerSetup ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </button>

                {showOwnerSetup && statusInfo && (
                  <div className="p-3.5 space-y-2.5 text-xs border-t border-[#2D3142]">
                    <p className="font-sans text-[#2D3142]/80 leading-relaxed">
                      Add <code className="font-mono font-bold">SPOTIFY_CLIENT_ID</code> (and optionally <code className="font-mono font-bold">SPOTIFY_CLIENT_SECRET</code>) in Settings → Secrets, then add this Redirect URI to your Spotify Developer Dashboard:
                    </p>
                    <div className="flex items-center gap-2 bg-[#F2EFE9] border border-[#2D3142] rounded-lg px-2.5 py-1.5">
                      <code className="font-mono text-[11px] text-[#2D3142] truncate flex-1">
                        {statusInfo.redirectUri}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyRedirectUri}
                        className="pixel-btn px-2 py-1 bg-[#FAF8F5] border border-[#2D3142] rounded-md font-mono text-[10px] font-bold inline-flex items-center gap-1 shrink-0"
                      >
                        {copiedUri ? <Check className="w-3 h-3 text-[#35693F]" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedUri ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    onClose();
                  }}
                  className="pixel-btn min-h-[44px] sm:min-h-0 w-full sm:w-auto px-4 py-2 bg-[#CADBFB] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142]"
                >
                  Got it
                </button>
              </div>
            </div>
          )}

          {step === 'error' && (
            <div className="space-y-4">
              <div className="p-3.5 bg-[#FFF1F0] border-2 border-[#BA1A1A] rounded-xl flex items-start gap-2.5 text-xs">
                <AlertCircle className="w-4 h-4 text-[#BA1A1A] shrink-0 mt-0.5" />
                <div className="font-sans text-[#2D3142] leading-relaxed">
                  {errorMsg || 'Unable to connect Spotify right now.'}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:flex sm:justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    playMechanicalClick(soundEnabled);
                    onClose();
                  }}
                  className="pixel-btn min-h-[44px] sm:min-h-0 px-3.5 py-2 bg-[#F2EFE9] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142]"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={prepareAuthFlow}
                  className="pixel-btn min-h-[44px] sm:min-h-0 px-4 py-2 bg-[#7FB685] border-2 border-[#2D3142] rounded-lg font-mono text-xs font-bold text-[#2D3142] pixel-shadow-sm"
                >
                  Try Again
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
