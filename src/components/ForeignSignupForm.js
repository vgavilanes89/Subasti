import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import PasswordChecklist, { PASSWORD_PROBLEM_TEXT } from './PasswordChecklist';
import PasswordInput from './PasswordInput';
import TurnstileWidget from './TurnstileWidget';
import { checkPassword } from '../lib/passwordPolicy';
import { countriesSorted } from '../data/countries';
import { DOCUMENT_TYPES } from '../data/foreignSignup';

// Sign-up for people without a Costa Rican cédula. Nothing is created here: it
// sends a request, and the person then sends a photo of their identity document
// to Subasti on WhatsApp. An admin checks it and approves (Admin → Sign-up requests).
const input = 'w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500';
const label = 'text-sm font-bold text-gray-700 block mb-2';

const TEXT = {
    en: {
        discTitle: 'Sign up with a passport or other official ID',
        discIntro: 'We verify your identity manually. It only takes 4 steps:',
        steps: [
            'Fill in the form with your details exactly as they appear on your document.',
            'Send us your document on WhatsApp. When you submit the form you get a reference code and a button that opens WhatsApp. Send us a clear photo of the page with your photo and your document number, along with that code.',
            'We review your information. A Subasti admin compares your document, on a video call, with the details you entered and with your face. Because this is a manual review, it can take a little while.',
            'We activate your account. We email you when it is ready. Until then you cannot log in, bid, buy or sell.',
        ],
        discNote: '🔒 We only use your document to verify your identity.',
        docType: 'Type of document',
        types: { passport: 'Passport', national_id: 'National ID card', residence_permit: 'Residence permit', other: 'Other government-issued ID' },
        docCountry: 'Country that issued it',
        docNumber: 'Document number',
        realName: 'Full name (as written on the document)',
        profileName: 'Profile Name (public)',
        profileNameHint: 'Letters and numbers only, no spaces.',
        email: 'Email',
        pass: 'Password',
        phone: 'Phone Number (with WhatsApp if possible)',
        residence: 'Country where you live',
        city: 'City',
        select: 'Select...',
        agreeStart: 'I have read and agree to the', agreeTerms: 'Terms and Conditions', agreeAnd: 'and the', agreePrivacy: 'Privacy Policy',
        submit: 'Send sign-up request',
        sending: 'Sending…',
        errors: {
            INVALID_DOCUMENT_TYPE: 'Choose the type of document.',
            INVALID_DOCUMENT_COUNTRY: 'Choose the country that issued the document.',
            INVALID_DOCUMENT_NUMBER: 'The document number should be 5 to 20 letters and numbers.',
            INVALID_NAME: 'Enter your full name as written on the document.',
            INVALID_PROFILE_NAME: 'Profile name can only contain letters and numbers (3 to 30).',
            INVALID_EMAIL: 'Enter a valid email address.',
            INVALID_PHONE: 'Enter a valid phone number, digits only.',
            INVALID_COUNTRY: 'Choose the country where you live.',
            INVALID_CITY: 'Enter your city.',
            WEAK_PASSWORD: 'Choose a stronger password.',
            TERMS_NOT_ACCEPTED: 'You need to accept the Terms and the Privacy Policy.',
            EMAIL_TAKEN: 'An account already exists with this email. Log in, or reset your password if you forgot it.',
            PROFILE_NAME_TAKEN: 'That profile name is already taken. Try another.',
            DOCUMENT_REGISTERED: 'An account already exists for this document. Log in, or reset your password if you forgot it.',
            REQUEST_PENDING: 'There is already a request waiting with this email or document. We will email you once it has been reviewed.',
            bot_check_failed: 'The security check did not pass. Please try again.',
            verification_unavailable: 'The security check is unavailable right now. Please try again later.',
            request_limit: 'Too many requests from your connection. Please try again later.',
            fallback: 'We could not send your request. Please try again.',
        },
        botCheckWait: 'Complete the security check, then send again.',
        doneTitle: 'Request sent. One more step.',
        doneRef: 'Your reference code',
        doneBody: (email) => `To finish, send us a photo of your document on WhatsApp, quoting this code. When an admin has verified it we will create your account and email ${email}.`,
        doneWhatsapp: 'Send my document on WhatsApp',
        doneNoWhatsapp: (email) => `We will contact you at ${email} with how to send your document.`,
        doneKeep: 'Keep this code. You will not be able to log in until your document has been verified.',
        doneHome: 'Back to the home page',
        waMessage: (ref, name, doc) => `Hello Subasti! I'm ${name}. I just asked for an account and I'm sending a photo of my ${doc} so you can verify me. Reference: ${ref}`,
    },
    es: {
        discTitle: 'Regístrate con pasaporte u otro documento oficial',
        discIntro: 'Verificamos tu identidad de forma manual. Solo toma 4 pasos:',
        steps: [
            'Completa el formulario con tus datos tal como aparecen en tu documento.',
            'Envíanos tu documento por WhatsApp. Al enviar el formulario recibirás un código de referencia y un botón para abrir WhatsApp. Mándanos una foto clara de la página con tu foto y tu número de documento, junto con ese código.',
            'Revisamos tu información. Un administrador de Subasti compara tu documento en una video llamada con los datos que ingresaste y tu rostro. Como es una revisión manual, puede tomar un poco de tiempo.',
            'Activamos tu cuenta. Te avisamos por correo cuando esté lista. Hasta entonces no podrás iniciar sesión, pujar, comprar ni vender.',
        ],
        discNote: '🔒 Usamos tu documento únicamente para verificar tu identidad.',
        docType: 'Tipo de documento',
        types: { passport: 'Pasaporte', national_id: 'Cédula o DNI de tu país', residence_permit: 'Permiso de residencia', other: 'Otro documento oficial de identidad' },
        docCountry: 'País que lo emitió',
        docNumber: 'Número del documento',
        realName: 'Nombre completo (como aparece en el documento)',
        profileName: 'Nombre de Perfil (público)',
        profileNameHint: 'Solo letras y números, sin espacios.',
        email: 'Correo',
        pass: 'Contraseña',
        phone: 'Número de Teléfono (con WhatsApp si es posible)',
        residence: 'País donde vives',
        city: 'Ciudad',
        select: 'Seleccionar...',
        agreeStart: 'He leído y acepto los', agreeTerms: 'Términos y Condiciones', agreeAnd: 'y la', agreePrivacy: 'Política de Privacidad',
        submit: 'Enviar solicitud de registro',
        sending: 'Enviando…',
        errors: {
            INVALID_DOCUMENT_TYPE: 'Elige el tipo de documento.',
            INVALID_DOCUMENT_COUNTRY: 'Elige el país que emitió el documento.',
            INVALID_DOCUMENT_NUMBER: 'El número del documento debe tener de 5 a 20 letras y números.',
            INVALID_NAME: 'Escribe tu nombre completo como aparece en el documento.',
            INVALID_PROFILE_NAME: 'El nombre de perfil solo puede tener letras y números (de 3 a 30).',
            INVALID_EMAIL: 'Escribe un correo válido.',
            INVALID_PHONE: 'Escribe un número de teléfono válido, solo dígitos.',
            INVALID_COUNTRY: 'Elige el país donde vives.',
            INVALID_CITY: 'Escribe tu ciudad.',
            WEAK_PASSWORD: 'Elige una contraseña más segura.',
            TERMS_NOT_ACCEPTED: 'Debes aceptar los Términos y la Política de Privacidad.',
            EMAIL_TAKEN: 'Ya existe una cuenta con este correo. Inicia sesión, o restablece tu contraseña si la olvidaste.',
            PROFILE_NAME_TAKEN: 'Ese nombre de perfil ya está en uso. Prueba con otro.',
            DOCUMENT_REGISTERED: 'Ya existe una cuenta para este documento. Inicia sesión, o restablece tu contraseña si la olvidaste.',
            REQUEST_PENDING: 'Ya hay una solicitud en espera con este correo o documento. Te escribiremos cuando se revise.',
            bot_check_failed: 'La verificación de seguridad no pasó. Inténtalo de nuevo.',
            verification_unavailable: 'La verificación de seguridad no está disponible ahora. Inténtalo más tarde.',
            request_limit: 'Demasiadas solicitudes desde tu conexión. Inténtalo más tarde.',
            fallback: 'No pudimos enviar tu solicitud. Inténtalo de nuevo.',
        },
        botCheckWait: 'Completa la verificación de seguridad y envía de nuevo.',
        doneTitle: 'Solicitud enviada. Falta un paso.',
        doneRef: 'Tu código de referencia',
        doneBody: (email) => `Para terminar, envíanos por WhatsApp una foto de tu documento, indicando este código. Cuando un administrador lo verifique crearemos tu cuenta y te avisaremos a ${email}.`,
        doneWhatsapp: 'Enviar mi documento por WhatsApp',
        doneNoWhatsapp: (email) => `Te contactaremos a ${email} para indicarte cómo enviar tu documento.`,
        doneKeep: 'Guarda este código. No podrás iniciar sesión hasta que verifiquemos tu documento.',
        doneHome: 'Volver al inicio',
        waMessage: (ref, name, doc) => `¡Hola Subasti! Soy ${name}. Acabo de solicitar una cuenta y les envío una foto de mi ${doc} para que me verifiquen. Referencia: ${ref}`,
    },
};

const ForeignSignupForm = ({ loc, toggle }) => {
    const L = TEXT[loc === 'en' ? 'en' : 'es'];
    const countries = useMemo(() => countriesSorted(loc), [loc]);
    const [form, setForm] = useState({
        documentType: '', documentCountry: '', documentNumber: '', realName: '', profileName: '', email: '', password: '',
        phoneCountry: '', phone: '', residenceCountry: '', city: '',
    });
    const [acceptedTerms, setAcceptedTerms] = useState(false);
    const [error, setError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [busy, setBusy] = useState(false);
    const [done, setDone] = useState(null);
    const [config, setConfig] = useState({ turnstileSiteKey: null, whatsappNumber: null });
    const botToken = useRef('');
    const botWidget = useRef(null);

    useEffect(() => {
        fetch('/api/signup-request?config=1')
            .then((res) => (res.ok ? res.json() : null))
            .then((data) => data && setConfig(data))
            .catch(() => {});
    }, []);

    const change = (e) => {
        const { name, value } = e.target;
        setError('');
        setForm((prev) => {
            const next = { ...prev, [name]: value };
            // Their phone is most likely from where they live.
            if (name === 'residenceCountry' && !prev.phoneCountry) next.phoneCountry = value;
            return next;
        });
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (busy) return;
        const policy = checkPassword(form.password, { email: form.email, profileName: form.profileName, realName: form.realName, cedula: form.documentNumber });
        if (!policy.ok) {
            setPasswordError(PASSWORD_PROBLEM_TEXT[loc === 'en' ? 'en' : 'es'][policy.problems[0]]);
            return;
        }
        if (config.turnstileSiteKey && !botToken.current) {
            setError(L.botCheckWait);
            return;
        }
        setBusy(true);
        setError('');
        try {
            const res = await fetch('/api/signup-request', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ...form, acceptedTerms, botToken: botToken.current }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (data.error === 'WEAK_PASSWORD') setPasswordError(PASSWORD_PROBLEM_TEXT[loc === 'en' ? 'en' : 'es'].TOO_COMMON);
                else setError(L.errors[data.error] || L.errors.fallback);
                return;
            }
            setDone({ reference: data.reference, whatsappNumber: data.whatsappNumber || config.whatsappNumber, email: form.email, name: form.realName, documentType: form.documentType });
        } catch {
            setError(L.errors.fallback);
        } finally {
            setBusy(false);
            // A bot-check token only works once.
            if (config.turnstileSiteKey) {
                botToken.current = '';
                botWidget.current?.reset();
            }
        }
    };

    if (done) {
        const doc = L.types[done.documentType]?.toLowerCase() || '';
        const link = done.whatsappNumber ? `https://wa.me/${done.whatsappNumber}?text=${encodeURIComponent(L.waMessage(done.reference, done.name, doc))}` : null;
        return (
            <div className="space-y-4" data-testid="foreign-signup-done">
                <h2 className="text-lg font-bold text-gray-800">{L.doneTitle}</h2>
                <div className="p-4 bg-purple-50 border border-purple-200 rounded-lg text-center">
                    <p className="text-xs text-gray-600">{L.doneRef}</p>
                    <p className="text-2xl font-mono font-bold text-purple-700 select-all">{done.reference}</p>
                </div>
                <p className="text-sm text-gray-700">{L.doneBody(done.email)}</p>
                {link ? (
                    <a href={link} target="_blank" rel="noopener noreferrer" className="block w-full text-center bg-green-600 text-white py-3 rounded-lg font-semibold hover:bg-green-700 transition-colors">{L.doneWhatsapp}</a>
                ) : (
                    <p className="text-sm text-gray-700 p-3 bg-gray-50 rounded-lg">{L.doneNoWhatsapp(done.email)}</p>
                )}
                <p className="text-xs text-gray-500">{L.doneKeep}</p>
                <Link to="/" className="block text-center text-sm font-semibold text-purple-600 hover:underline">{L.doneHome}</Link>
            </div>
        );
    }

    const field = (name, text, props = {}) => (
        <div>
            <label className={label} htmlFor={`foreign-${name}`}>{text}</label>
            <input id={`foreign-${name}`} name={name} value={form[name]} onChange={change} required className={input} {...props} />
        </div>
    );
    const countrySelect = (name, text) => (
        <div>
            <label className={label} htmlFor={`foreign-${name}`}>{text}</label>
            <select id={`foreign-${name}`} name={name} value={form[name]} onChange={change} required className={input}>
                <option value="">{L.select}</option>
                {countries.filter((c) => name !== 'documentCountry' || c.iso !== 'CR').map((c) => <option key={c.iso} value={c.iso}>{c.name}</option>)}
            </select>
        </div>
    );

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {toggle}
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-lg text-sm text-gray-800" data-testid="foreign-disclosure">
                <p className="font-bold mb-1">{L.discTitle}</p>
                <p className="mb-2">{L.discIntro}</p>
                <ol className="list-decimal pl-5 space-y-1">
                    {L.steps.map((s) => <li key={s}>{s}</li>)}
                </ol>
                <p className="mt-2 text-xs text-gray-600">{L.discNote}</p>
            </div>

            <div>
                <label className={label} htmlFor="foreign-documentType">{L.docType}</label>
                <select id="foreign-documentType" name="documentType" value={form.documentType} onChange={change} required className={input}>
                    <option value="">{L.select}</option>
                    {DOCUMENT_TYPES.map((t) => <option key={t} value={t}>{L.types[t]}</option>)}
                </select>
            </div>
            <div className="grid grid-cols-2 gap-4">
                {countrySelect('documentCountry', L.docCountry)}
                {field('documentNumber', L.docNumber, { maxLength: 30, autoComplete: 'off' })}
            </div>
            {field('realName', L.realName, { maxLength: 100, autoComplete: 'name' })}
            <div>
                {field('profileName', L.profileName, { maxLength: 30, autoComplete: 'username' })}
                <p className="text-xs text-gray-500 mt-1">{L.profileNameHint}</p>
            </div>
            {field('email', L.email, { type: 'email', autoComplete: 'email' })}
            <div>
                <label className={label}>{L.pass}</label>
                <PasswordInput loc={loc} name="password" value={form.password} onChange={(e) => { setPasswordError(''); change(e); }} required maxLength={200} autoComplete="new-password" className={input} />
                <PasswordChecklist password={form.password} context={{ ...form, cedula: form.documentNumber }} loc={loc} />
                {passwordError && <p className="text-xs text-red-500 mt-1">{passwordError}</p>}
            </div>
            <div>
                <label className={label} htmlFor="foreign-phone">{L.phone}</label>
                <div className="flex">
                    <select name="phoneCountry" value={form.phoneCountry} onChange={change} required aria-label={L.phone} className="p-3 border border-r-0 border-gray-300 rounded-l-lg bg-gray-50 focus:outline-none max-w-[9rem]">
                        <option value="">+</option>
                        {countries.map((c) => <option key={c.iso} value={c.iso}>{c.dial} {c.iso}</option>)}
                    </select>
                    <input id="foreign-phone" name="phone" type="tel" value={form.phone} onChange={change} required maxLength={20} autoComplete="tel-national" className="w-full p-3 border border-gray-300 rounded-r-lg focus:ring-purple-500 focus:border-purple-500" />
                </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
                {countrySelect('residenceCountry', L.residence)}
                {field('city', L.city, { maxLength: 100, autoComplete: 'address-level2' })}
            </div>

            <label className="flex items-start gap-2 text-sm text-gray-700 mt-2">
                <input type="checkbox" checked={acceptedTerms} onChange={(e) => setAcceptedTerms(e.target.checked)} required className="mt-0.5 h-5 w-5 flex-shrink-0 text-purple-600 focus:ring-purple-500 border-gray-300 rounded" />
                <span>
                    {L.agreeStart}{' '}
                    <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-purple-600 hover:underline">{L.agreeTerms}</a>
                    {' '}{L.agreeAnd}{' '}
                    <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-purple-600 hover:underline">{L.agreePrivacy}</a>.
                </span>
            </label>
            {config.turnstileSiteKey && (
                <TurnstileWidget ref={botWidget} siteKey={config.turnstileSiteKey} loc={loc} onToken={(t) => { botToken.current = t; }} onError={() => setError(L.errors.bot_check_failed)} />
            )}
            {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
            <button type="submit" disabled={busy || !acceptedTerms} className="w-full bg-purple-600 text-white py-3 rounded-lg font-semibold hover:bg-purple-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed">{busy ? L.sending : L.submit}</button>
        </form>
    );
};

export default ForeignSignupForm;
