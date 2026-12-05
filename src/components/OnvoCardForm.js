import React, { useEffect, useRef, useState } from 'react';

const SDK_URL = 'https://sdk.onvopay.com/sdk.js';
let sdkPromise;

function loadOnvoSdk() {
    if (window.onvo) return Promise.resolve(window.onvo);
    if (!sdkPromise) {
        sdkPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = SDK_URL;
            script.async = true;
            script.onload = () => (window.onvo ? resolve(window.onvo) : reject(new Error('ONVO_SDK_MISSING')));
            script.onerror = () => { sdkPromise = undefined; reject(new Error('ONVO_SDK_LOAD_FAILED')); };
            document.head.appendChild(script);
        });
    }
    return sdkPromise;
}

// ONVO's own card form (it collects the card and handles 3D Secure). The
// payment intent was created by our server, so the amount can't be changed here.
const OnvoCardForm = ({ paymentIntentId, publishableKey, loc, onSuccess, onError }) => {
    const containerRef = useRef(null);
    const [failed, setFailed] = useState(false);
    // The latest callbacks, without re-rendering the ONVO form when they change.
    const callbacks = useRef({});
    callbacks.current = { onSuccess, onError };

    useEffect(() => {
        let cancelled = false;
        const container = containerRef.current;
        loadOnvoSdk().then((onvo) => {
            if (cancelled || !container) return;
            onvo.pay({
                publicKey: publishableKey,
                paymentIntentId,
                paymentType: 'one_time',
                locale: loc === 'en' ? 'en' : 'es',
                onSuccess: (data) => callbacks.current.onSuccess && callbacks.current.onSuccess(data),
                onError: (data) => callbacks.current.onError && callbacks.current.onError(data),
            }).render(`#${container.id}`);
        }).catch(() => { if (!cancelled) setFailed(true); });
        return () => {
            cancelled = true;
            if (container) container.innerHTML = '';
        };
    }, [paymentIntentId, publishableKey, loc]);

    return (
        <div>
            <div id={`onvo-card-${paymentIntentId}`} ref={containerRef} />
            {failed && (
                <p className="text-sm text-red-600 bg-red-50 p-3 rounded-lg">
                    {loc === 'en' ? 'The card form could not load. Please try again.' : 'No se pudo cargar el formulario de tarjeta. Intente de nuevo.'}
                </p>
            )}
        </div>
    );
};

export default OnvoCardForm;
