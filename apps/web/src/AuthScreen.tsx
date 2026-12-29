import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, messageOf, type User } from './api.ts';
import { t } from './i18n.ts';
import { LanguageChoice } from './Language.tsx';
import { Button, Field, Logo } from './ui/kit.tsx';

export function AuthScreen({ onUser, why, invite }: { onUser: (u: User) => void; /** What it is needed for, when that is not plain. */ why?: string; /** An invitation to an organisation. New accounts belong to it. */ invite?: string }) {
  const [mode, setMode] = useState<'login' | 'register'>(invite ? 'register' : 'login'), [needCode, setNeedCode] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), [open, setOpen] = useState(true);
  useEffect(() => { api<{ registration: boolean }>('GET', '/info').then((i) => setOpen(i.registration || !!invite)).catch(() => {}); }, []);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true); setError('');
    try {
      const { user } = await api<{ user: User }>('POST', mode === 'register' && invite ? `/join/${invite}/register` : `/${mode}`, mode === 'register' ? { email: f.email, name: f.name, password: f.password } : { email: f.email, password: f.password, ...(f.code ? { code: f.code } : {}) });
      onUser(user);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'code_required') setNeedCode(true); else setError(messageOf(err));
    } finally { setBusy(false); }
  };
  const swap = () => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); setNeedCode(false); };
  return (
    <main className="auth">
      <section className="auth-brand">
        <Logo />
        <div><h1>{t('Create. Collaborate. Accomplish.')}</h1><p>{t('Write anywhere, even when the internet goes. Your work is kept on your device and joins the server when the connection returns.')}</p></div>
        <p className="made">{t('An African-born productivity platform for the world.')}</p>
      </section>
      <section className="auth-form">
        <form onSubmit={submit}>
          {why && <p className="notice">{why}</p>}
          <h2>{mode === 'login' ? t('Sign in') : t('Create your account')}</h2>
          {mode === 'register' && <Field label={t('Your name')} name="name" autoComplete="name" required maxLength={100} autoFocus />}
          <Field label={t('Email')} name="email" type="email" autoComplete="email" required maxLength={254} />
          <Field label={t('Password')} name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={mode === 'register' ? 10 : undefined} hint={mode === 'register' ? t('At least 10 characters. A few unrelated words work well.') : undefined} />
          {needCode && <Field label={t('Code from your authenticator app')} name="code" autoComplete="one-time-code" inputMode="text" required autoFocus hint={t('Lost your phone? Enter one of your recovery codes.')} />}
          {error && <p className="error" role="alert">{t(error)}</p>}
          <Button type="submit" look="primary" disabled={busy}>{busy ? t('One moment…') : mode === 'login' ? t('Sign in') : t('Create account')}</Button>
          {(open || mode === 'register') && <p className="swap">{mode === 'login' ? t('New here?') : t('Already have an account?')} <button type="button" onClick={swap}>{mode === 'login' ? t('Create an account') : t('Sign in')}</button></p>}
          <LanguageChoice small />
        </form>
      </section>
    </main>
  );
}
