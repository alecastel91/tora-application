'use client';

import { useEffect, useState } from 'react';

/**
 * "Notifications" switch in the /admin header. Push needs the TORA Admin web
 * app: on iPhone it only exists once /admin is added to the Home Screen, so
 * Safari gets a hint instead of a button.
 */
type State = 'hidden' | 'install' | 'off' | 'on' | 'denied' | 'busy';

const SCOPE = '/admin';

// iPadOS Safari reports a Mac user agent; touch points give it away.
const isIos = () => /iPhone|iPad/.test(navigator.userAgent)
    || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function keyBytes(base64: string) {
    const raw = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

// GET the VAPID key, POST/DELETE this device; throws the server's error.
async function pushApi(method: 'GET' | 'POST' | 'DELETE', body?: unknown) {
    const res = await fetch('/api/admin/push', {
        method,
        cache: 'no-store',
        ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    return data;
}

// Same body shape as the service worker's pushsubscriptionchange handler.
const saveSubscription = (sub: PushSubscription) => pushApi('POST', { subscription: sub.toJSON() });

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function AdminPushToggle() {
    const [state, setState] = useState<State>('hidden');

    useEffect(() => {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
            setState(isIos() && !isStandalone() ? 'install' : 'hidden');
            return;
        }
        if (Notification.permission === 'denied') { setState('denied'); return; }
        // Re-send an existing subscription on every visit (an idempotent upsert),
        // so a row the backend lost or pruned comes back instead of the switch
        // saying "on" while nothing arrives.
        navigator.serviceWorker.getRegistration(SCOPE)
            .then((reg) => reg?.pushManager.getSubscription())
            .then((sub) => {
                setState(sub ? 'on' : 'off');
                if (sub) saveSubscription(sub).catch(() => {});
            })
            .catch(() => setState('off'));
    }, []);

    const turnOn = async () => {
        setState('busy');
        try {
            // First await: iOS only shows the permission prompt inside the tap.
            if (await Notification.requestPermission() !== 'granted') {
                setState(Notification.permission === 'denied' ? 'denied' : 'off');
                return;
            }
            const reg = await navigator.serviceWorker.register('/admin-sw.js', { scope: SCOPE });
            await navigator.serviceWorker.ready;
            const { key } = await pushApi('GET');
            if (!key) throw new Error('No push key');
            const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
            try {
                await saveSubscription(sub);
            } catch (err) {
                await sub.unsubscribe();
                throw err;
            }
            setState('on');
        } catch (err) {
            setState('off');
            alert(`Could not turn on notifications: ${message(err)}`);
        }
    };

    const turnOff = async () => {
        setState('busy');
        try {
            const sub = await (await navigator.serviceWorker.getRegistration(SCOPE))?.pushManager.getSubscription();
            if (sub) {
                // Backend first: if it refuses, the device stays subscribed and the switch stays on.
                await pushApi('DELETE', { endpoint: sub.endpoint });
                await sub.unsubscribe();
            }
            setState('off');
        } catch (err) {
            setState('on');
            alert(`Could not turn off notifications: ${message(err)}`);
        }
    };

    if (state === 'hidden') return null;
    const cls = 'text-white/60 hover:text-white text-sm uppercase tracking-wide disabled:opacity-50';
    const font = { fontFamily: 'var(--font-rajdhani), sans-serif' };
    if (state === 'install') return <span className="text-white/40 text-xs" style={font}>Add to Home Screen for notifications</span>;
    if (state === 'denied') return <span className="text-white/40 text-xs" style={font} title="Allow them in Settings → Notifications → TORA Admin">Notifications blocked</span>;
    return (
        <button onClick={state === 'on' ? turnOff : turnOn} disabled={state === 'busy'} className={cls} style={font}>
            {state === 'on' ? 'Notifications on' : 'Turn on notifications'}
        </button>
    );
}
