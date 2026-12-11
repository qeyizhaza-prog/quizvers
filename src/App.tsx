import { useEffect, useState } from 'react';
import type { HostUser, PlanEntitlements } from './types/quizverse';
import { EntryHub } from './components/EntryHub';
import { GuestPlayerView } from './components/GuestPlayerView';
import { HostAuthModal } from './components/HostAuthModal';
import { HostWorkspace } from './components/HostWorkspace';
import { PresentationDisplay } from './components/PresentationDisplay';
import { apiFetch, setHostAuthToken } from './lib/api';

type ActiveRoute =
  | { view: 'hub'; initialPin?: string; focusedJoinOnly?: boolean }
  | {
      view: 'player';
      pin: string;
      sessionToken: string;
      initialState: any;
    }
  | {
      view: 'display';
      pin: string;
      returnHost?: { user: HostUser; entitlements: PlanEntitlements };
    }
  | { view: 'host'; user: HostUser; entitlements: PlanEntitlements };

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>(() => {
    const params = new URLSearchParams(window.location.search);
    const displayPin = params.get('display');
    if (displayPin) {
      return { view: 'display', pin: displayPin };
    }
    const joinPin = params.get('pin') || '';
    const isJoinPath =
      window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/join' ||
      params.get('mode') === 'join';
    return { view: 'hub', initialPin: joinPin, focusedJoinOnly: isJoinPath };
  });

  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Auto-restore guest session on browser refresh via Smart Reconnect
  useEffect(() => {
    if (route.view !== 'hub') return;
    const raw = sessionStorage.getItem('quizverse_guest_session');
    if (!raw) return;
    try {
      const saved = JSON.parse(raw) as { pin?: string; sessionToken?: string };
      if (!saved.pin || !saved.sessionToken) return;
      const params = new URLSearchParams(window.location.search);
      if (params.get('autoreconnect') === '1') {
        apiFetch<{ state: any }>('/api/games/reconnect', {
          method: 'POST',
          body: JSON.stringify({ pin: saved.pin, sessionToken: saved.sessionToken }),
        })
          .then((res) => {
            setRoute({
              view: 'player',
              pin: saved.pin!,
              sessionToken: saved.sessionToken!,
              initialState: res.state,
            });
          })
          .catch(() => {
            sessionStorage.removeItem('quizverse_guest_session');
          });
      }
    } catch {
      // ignore
    }
  }, [route.view]);

  const handleDemoHostEnter = async (role: 'host' | 'super_admin') => {
    try {
      const res = await apiFetch<{
        token: string;
        user: HostUser;
        entitlements: PlanEntitlements;
      }>('/api/auth/demo', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      setHostAuthToken(res.token);
      setRoute({ view: 'host', user: res.user, entitlements: res.entitlements });
    } catch {
      setAuthModalOpen(true);
    }
  };

  if (route.view === 'player') {
    return (
      <GuestPlayerView
        pin={route.pin}
        sessionToken={route.sessionToken}
        initialState={route.initialState}
        onExit={() => {
          window.history.replaceState({}, '', '/join');
          setRoute({ view: 'hub', initialPin: '', focusedJoinOnly: true });
        }}
      />
    );
  }

  if (route.view === 'display') {
    return (
      <PresentationDisplay
        pin={route.pin}
        onExit={() => {
          if (route.returnHost) {
            setRoute({
              view: 'host',
              user: route.returnHost.user,
              entitlements: route.returnHost.entitlements,
            });
          } else {
            window.history.replaceState({}, '', '/');
            setRoute({ view: 'hub' });
          }
        }}
      />
    );
  }

  if (route.view === 'host') {
    return (
      <HostWorkspace
        user={route.user}
        entitlements={route.entitlements}
        onUserUpdated={(user, entitlements) =>
          setRoute({ view: 'host', user, entitlements })
        }
        onOpenPresentation={(pin) => {
          const url = `${window.location.origin}/?display=${encodeURIComponent(pin)}`;
          const popup = window.open(
            url,
            `quizverse_display_${pin}`,
            'width=1280,height=800,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes'
          );
          if (popup) {
            popup.focus();
          } else {
            // Fallback to same-tab if browser blocks popup
            setRoute({
              view: 'display',
              pin,
              returnHost: { user: route.user, entitlements: route.entitlements },
            });
          }
        }}
        onLogout={() => {
          setHostAuthToken(null);
          setRoute({ view: 'hub' });
        }}
      />
    );
  }

  return (
    <>
      <EntryHub
        initialPin={route.initialPin}
        focusedJoinOnly={route.focusedJoinOnly}
        onGuestJoined={(data) => {
          window.history.replaceState(
            {},
            '',
            `/join?pin=${encodeURIComponent(data.pin)}&autoreconnect=1`
          );
          setRoute({
            view: 'player',
            pin: data.pin,
            sessionToken: data.sessionToken,
            initialState: data.initialState,
          });
        }}
        onOpenHostLogin={() => setAuthModalOpen(true)}
        onOpenPresentation={(pin) => setRoute({ view: 'display', pin })}
        onDemoHostEnter={handleDemoHostEnter}
      />

      {authModalOpen && (
        <HostAuthModal
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={({ user, entitlements }) => {
            setAuthModalOpen(false);
            setRoute({ view: 'host', user, entitlements });
          }}
        />
      )}
    </>
  );
}
