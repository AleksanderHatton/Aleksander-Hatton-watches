import React, { useState } from 'react';
import { Modal } from './ShopShell';
import { getCurrentUserProfile, supabase } from '../lib/supabase';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (session: { role: 'customer' | 'dealer'; user: any }) => void;
}

export default function AuthModal({ isOpen, onClose, onSuccess }: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form Fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    try {
      if (tab === 'login') {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });

        if (authError) {
          setError(authError.message || 'Authentication failed. Please check credentials.');
          setLoading(false);
          return;
        }

        const profile = await getCurrentUserProfile();
        if (!profile) {
          setError('Login succeeded but the customer profile could not be loaded.');
          setLoading(false);
          return;
        }

        setSuccess('Signed in. Opening your account…');
        setTimeout(() => {
          onSuccess({
            role: profile.role === 'admin' || profile.role === 'dealer' ? 'dealer' : 'customer',
            user: profile,
          });
          setLoading(false);
          onClose();
        }, 500);
      } else {
        if (!name.trim()) {
          setError('Please enter your full name.');
          setLoading(false);
          return;
        }

        const { error: registerError } = await supabase.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            data: {
              name: name.trim(),
              phone: phone.trim(),
            },
          },
        });

        if (registerError) {
          setError(registerError.message || 'Registration failed.');
          setLoading(false);
          return;
        }

        const profile = await getCurrentUserProfile();
        setSuccess('Please check your email for a confirmation link.');

        if (profile) {
          setTimeout(() => {
            onSuccess({
              role: profile.role === 'admin' || profile.role === 'dealer' ? 'dealer' : 'customer',
              user: profile,
            });
            setLoading(false);
            onClose();
          }, 700);
        } else {
          setLoading(false);
        }
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Couldn’t connect. Please try again.');
      setLoading(false);
    }
  };

  const handleTabSwitch = (newTab: 'login' | 'register') => {
    setTab(newTab);
    setError('');
    setSuccess('');
  };

  const login = tab === 'login';
  return (
    <Modal title={login ? 'Sign in' : 'Create an account'} close={onClose}>
      <form onSubmit={handleSubmit} className="fields">
        {!login && (
          <>
            <label className="full">
              Full name
              <input autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="full">
              Phone number (optional)
              <input autoComplete="tel" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </label>
          </>
        )}
        <label className="full">
          Email
          <input
            autoComplete="email"
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="full">
          Password
          <input
            autoComplete={login ? 'current-password' : 'new-password'}
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {success && <p role="status">{success}</p>}
        <button className="primary" disabled={loading}>
          {loading ? 'Please wait…' : login ? 'Sign in' : 'Create account'}
        </button>
        <button
          type="button"
          className="text-link"
          disabled={loading}
          onClick={() => handleTabSwitch(login ? 'register' : 'login')}
        >
          {login ? 'Create an account' : 'Already registered? Sign in'}
        </button>
      </form>
    </Modal>
  );
}
