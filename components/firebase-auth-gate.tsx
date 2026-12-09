'use client'

import { createContext, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { browserLocalPersistence, inMemoryPersistence, onAuthStateChanged, sendPasswordResetEmail, setPersistence, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth'
import { doc, onSnapshot, serverTimestamp, updateDoc } from 'firebase/firestore'
import { useFirebaseServices } from '@/lib/firebase-context'

type Profile = { fullName?: string; email?: string; role: string; active: boolean }
type AuthState = 'loading' | 'signed-out' | 'unauthorized' | 'authorized' | 'error'

type AdministratorAccessValue = {
  isActiveAdmin: boolean
  role: string
}

const AdministratorAccessContext = createContext<AdministratorAccessValue>({
  isActiveAdmin: false,
  role: '',
})

export function useAdministratorAccess(): AdministratorAccessValue {
  return useContext(AdministratorAccessContext)
}

export function FirebaseAuthGate({ children }: { children: ReactNode }) {
  const { services, configError } = useFirebaseServices()
  const [state, setState] = useState<AuthState>('loading')
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [authError, setAuthError] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [resetMode, setResetMode] = useState(false)
  const lastLoginRecorded = useRef(new Set<string>())

  useEffect(() => {
    if (!services) {
      if (configError) setState('error')
      return
    }
    setState('loading')
    let active = true
    let stopProfile: (() => void) | undefined
    let profileTimer: ReturnType<typeof setTimeout> | undefined

    const clearProfileTimer = () => {
      if (profileTimer) {
        clearTimeout(profileTimer)
        profileTimer = undefined
      }
    }

    void setPersistence(services.auth, browserLocalPersistence).catch(() => {
      void setPersistence(services.auth, inMemoryPersistence).catch(() => undefined)
    })

    const authTimer = setTimeout(() => {
      if (active) setState(current => current === 'loading' ? 'signed-out' : current)
    }, 6000)

    const stopAuth = onAuthStateChanged(
      services.auth,
      nextUser => {
        clearTimeout(authTimer)
        clearProfileTimer()
        stopProfile?.()
        if (!active) return
        setUser(nextUser)
        setProfile(null)
        setAuthError('')
        if (!nextUser) {
          setState('signed-out')
          return
        }
        setState('loading')
        const profileRef = doc(services.db, 'users', nextUser.uid)
        profileTimer = setTimeout(() => {
          if (active) setState(current => current === 'loading' ? 'error' : current)
        }, 10000)
        stopProfile = onSnapshot(
          profileRef,
          snapshot => {
            if (!active) return
            if (!snapshot.exists() && snapshot.metadata.fromCache) {
              return
            }
            clearProfileTimer()
            const data = snapshot.data() as Profile | undefined
            if (!snapshot.exists() || !data || data.active !== true || !['admin', 'administrator'].includes(data.role?.toLowerCase())) {
              setState('unauthorized')
              return
            }
            setProfile(data)
            setState('authorized')
            if (!lastLoginRecorded.current.has(nextUser.uid)) {
              lastLoginRecorded.current.add(nextUser.uid)
              void updateDoc(profileRef, { lastLogin: serverTimestamp() }).catch(() => lastLoginRecorded.current.delete(nextUser.uid))
            }
          },
          () => {
            clearProfileTimer()
            if (active) setState('error')
          },
        )
      },
      () => {
        clearTimeout(authTimer)
        clearProfileTimer()
        if (active) setState('error')
      },
    )

    return () => {
      active = false
      clearTimeout(authTimer)
      clearProfileTimer()
      stopProfile?.()
      stopAuth()
    }
  }, [services, configError])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!services) return
    setBusy(true)
    setAuthError('')
    try {
      if (resetMode) {
        if (!email.trim()) throw new Error('Enter your administrator email address first.')
        await sendPasswordResetEmail(services.auth, email.trim())
        setAuthError('If the account exists, a password reset email has been sent.')
      } else {
        await signInWithEmailAndPassword(services.auth, email.trim(), password)
      }
    } catch (error) {
      const code = typeof error === 'object' && error && 'code' in error ? String(error.code) : ''
      const message = error instanceof Error ? error.message : ''
      const isConfigIssue = code.includes('operation-not-allowed') || code.includes('invalid-api-key')
      if (isConfigIssue) {
        console.error('[Auth]', 'signIn', { code: code || 'unknown' })
      }
      setAuthError(message.startsWith('Enter your') ? message : code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found') ? 'Email or password is incorrect.' : code.includes('too-many-requests') ? 'Too many attempts. Please wait and try again.' : code.includes('network-request-failed') ? 'Network unavailable. Check your connection and try again.' : isConfigIssue ? 'Sign-in is temporarily unavailable. Please contact your administrator.' : 'Could not complete sign-in. Check your details and try again.')
    } finally {
      setBusy(false)
    }
  }

  if (state === 'authorized' && user && profile) {
    return (
      <AdministratorAccessContext.Provider value={{ isActiveAdmin: true, role: profile.role }}>
        {children}
      </AdministratorAccessContext.Provider>
    )
  }
  if (state === 'loading') return <main className="auth-screen"><div className="auth-card auth-loading"><span className="auth-spinner"/><p>Checking administrator access…</p></div></main>
  if (state === 'error') return <main className="auth-screen"><div className="auth-card"><h1>Business Manager</h1><p>The portal is temporarily unavailable. Please try again later or contact your administrator.</p></div></main>
  if (state === 'unauthorized' && user) return <main className="auth-screen"><div className="auth-card"><h1>Administrator access required</h1><p>Your account does not have permission to access this portal. Please contact your company administrator for assistance.</p><button className="primary-action auth-submit" onClick={() => services && signOut(services.auth)}>Sign out</button></div></main>

  return <main className="auth-screen">
    <section className="auth-card" aria-labelledby="auth-title">
      <div className="auth-brand"><img src="/company-logo.jpg" alt="Independence View Loft Tours and Shuttle"/></div>
      <p className="auth-kicker">INDEPENDENCE VIEW LOFT</p>
      <h1 id="auth-title">{resetMode ? 'Reset your password' : 'Administrator sign in'}</h1>
      <p className="auth-description">{resetMode ? 'Enter your administrator email and we’ll send password reset instructions.' : 'Sign in with your authorized business account to access company records.'}</p>
      <form onSubmit={handleSubmit} className="auth-form">
        <label className="field"><span>Email address</span><input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></label>
        {!resetMode && <label className="field"><span>Password</span><input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>}
        {authError && <p className="auth-message" role="status">{authError}</p>}
        <button className="primary-action auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : resetMode ? 'Send reset email' : 'Sign in'}</button>
      </form>
      <button className="auth-link" onClick={() => { setResetMode(value => !value); setAuthError('') }}>{resetMode ? 'Back to sign in' : 'Forgot password?'}</button>
      <p className="auth-footnote">This portal is restricted to authorized users only.</p>
    </section>
  </main>
}
