'use client';

import { useEffect, useState } from 'react';

/**
 * "Notifications" switch in the /admin header. Push needs the TORA Admin web
 * app: on iPhone it only exists once /admin is added to the Home Screen, so
 * Safari gets a hint instead of a button.
 */
type State = 'hidden' | 'install' | 'off' | 'on' | 'denied' | 'busy';

const SCOPE = '/admin';

export const isStandalone = () =>
    window.matchMedia('(display-mode: standalone)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;

function keyBytes(base64: string) {
    const raw = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export function AdminPushToggle() {
    const [state, setState] = useState<State>('hidden');

    useEffect(() => {
        if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
            setState(/iPhone|iPad/.test(navigator.userAgent) && !isStandalone() ? 'install' : 'hidden');
            return;
        }
        if (Notification.permission === 'denied') { setState('denied'); return; }
        navigator.serviceWorker.getRegistration(SCOPE)
            .then((reg) => reg?.pushManager.getSubscription())
            .then((sub) => setState(sub ? 'on' : 'off'))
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
            const keyRes = await fetch('/api/admin/push', { cache: 'no-store' });
            const { key, error } = await keyRes.json().catch(() => ({}));
            if (!keyRes.ok || !key) throw new Error(error || `HTTP ${keyRes.status}`);
            const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
            const res = await fetch('/api/admin/push', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ subscription: sub.toJSON() }),
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                await sub.unsubscribe();
                throw new Error(body?.error || `HTTP ${res.status}`);
            }
            setState('on');
        } catch (err) {
            setState('off');
            alert(`Could not turn on notifications: ${err instanceof Error ? err.message : err}`);
        }
    };

    const turnOff = async () => {
        setState('busy');
        try {
            const sub = await (await navigator.serviceWorker.getRegistration(SCOPE))?.pushManager.getSubscription();
            if (sub) {
                await fetch('/api/admin/push', {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ endpoint: sub.endpoint }),
                });
                await sub.unsubscribe();
            }
        } finally {
            setState('off');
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
