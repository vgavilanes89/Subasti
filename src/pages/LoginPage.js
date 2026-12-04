import React, { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import PasswordInput from '../components/PasswordInput';

const LoginPage = ({loc}) => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const { login } = useAuth();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const sessionExpired = searchParams.get('expired') === '1';

    const L = loc === 'en'
        ? {title:'Log In', email:'Email', pass:'Password', submit:'Log In', switch:"Don't have an account?", link:'Sign up', forgot:'Forgot your password?', expired:'You were logged out after 3 hours of inactivity. Please log in again.', error: 'Invalid credentials', suspended: 'This account has been suspended. Contact support for details.', signupPending: 'Your sign-up request is still waiting for an admin to verify your identity document. We will email you when your account is ready.', signupRejected: 'We could not verify your identity from your sign-up request, so no account was created. Check your email for details, or send a new request.'}
        : {title:'Iniciar Sesión', email:'Correo', pass:'Contraseña', submit:'Iniciar Sesión', switch:'¿No tienes una cuenta?', link:'Regístrate', forgot:'¿Olvidaste tu contraseña?', expired:'Cerramos tu sesión tras 3 horas de inactividad. Inicia sesión de nuevo.', error: 'Credenciales inválidas', suspended: 'Esta cuenta ha sido suspendida. Contacta a soporte para más detalles.', signupPending: 'Tu solicitud de registro aún espera que un administrador verifique tu documento de identidad. Te avisaremos por correo cuando tu cuenta esté lista.', signupRejected: 'No pudimos verificar tu identidad con tu solicitud de registro, así que no se creó una cuenta. Revisa tu correo para más detalles, o envía una nueva solicitud.'};

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        try {
            await login(email, password);
            navigate('/');
        } catch (err) {
            setError(err.message === 'ACCOUNT_SUSPENDED' ? L.suspended : err.message === 'SIGNUP_PENDING' ? L.signupPending : err.message === 'SIGNUP_REJECTED' ? L.signupRejected : L.error);
        }
    };

    return (
        <div className="max-w-md mx-auto mt-8">
            <div className="bg-white p-8 rounded-lg shadow-md border border-gray-200">
                <h1 className="text-2xl font-bold text-center text-gray-800 mb-6">{L.title}</h1>
                {sessionExpired && !error && <div className="mb-4 p-3 bg-amber-50 text-amber-800 rounded-lg text-sm">{L.expired}</div>}
                {error && <div className="mb-4 p-3 bg-red-100 text-red-700 rounded-lg text-sm">{error}</div>}
                <form onSubmit={handleSubmit} className="space-y-6">
                    <div>
                        <label className="text-sm font-bold text-gray-700 block mb-2">{L.email}</label>
                        <input type="email" value={email} onChange={e => setEmail(e.target.value)} required className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500"/>
                    </div>
                    <div>
                        <label className="text-sm font-bold text-gray-700 block mb-2">{L.pass}</label>
                        <PasswordInput loc={loc} value={password} onChange={e => setPassword(e.target.value)} required className="w-full p-3 border border-gray-300 rounded-lg focus:ring-purple-500 focus:border-purple-500"/>
                        <div className="text-right mt-2">
                            <Link to="/forgot-password" className="text-sm font-semibold text-purple-600 hover:underline">{L.forgot}</Link>
                        </div>
                    </div>
                    <button type="submit" className="w-full bg-purple-600 text-white py-3 rounded-lg font-semibold hover:bg-purple-700 transition-colors">{L.submit}</button>
                </form>
                <p className="text-center text-sm text-gray-600 mt-6">{L.switch} <Link to="/signup" className="font-semibold text-purple-600 hover:underline">{L.link}</Link></p>
            </div>
        </div>
    );
}

export default LoginPage;