import { AUTH_STORAGE_KEY } from './localAccount.js';

// An unavailable network, expired JWT or missing notebook is not proof of deletion.
// Only Auth's explicit user_not_found response permits deleting a local copy.
export function createAccountGuard({ storage, fetch, serverUrl, publicKey, getOwner, onDeleted }) {
    let pending = null;
    return function checkAccount() {
        if (pending) return pending;
        const owner = getOwner();
        let session;
        try { session = JSON.parse(storage.getItem(AUTH_STORAGE_KEY)); } catch (_) { return Promise.resolve(false); }
        if (!owner || session?.user?.id !== owner || !session.access_token) return Promise.resolve(false);
        // The notebook client handles refresh. An expired token cannot verify deletion.
        if (session.expires_at && session.expires_at * 1000 <= Date.now()) return Promise.resolve(false);
        const token = session.access_token;
        pending = Promise.resolve().then(async () => {
            try {
                const response = await fetch(`${serverUrl}/auth/v1/user`, {
                    headers: { apikey: publicKey, Authorization: `Bearer ${token}`, 'X-Supabase-Api-Version': '2024-01-01' },
                    cache: 'no-store',
                });
                if (![401, 403, 404].includes(response.status)) return false;
                const body = await response.json();
                const errorCode = typeof body?.code === 'string' ? body.code : body?.error_code;
                if (errorCode !== 'user_not_found' || getOwner() !== owner) return false;
                // A login/account switch may have happened while the request ran.
                const latest = JSON.parse(storage.getItem(AUTH_STORAGE_KEY));
                if (latest?.user?.id !== owner || latest.access_token !== token) return false;
                await onDeleted(owner);
                return true;
            } catch (_) { return false; }
            finally { pending = null; }
        });
        return pending;
    };
}
