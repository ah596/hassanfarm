import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile
} from 'firebase/auth';
import { auth } from '../lib/firebase';
import api from '../lib/api';
import { createModuleStartup } from '../lib/moduleStartup';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [startupError, setStartupError] = useState('');
  const profileSyncUid = useRef(null);
  const startup = useRef(null);
  if (!startup.current) startup.current = createModuleStartup(api, () => auth.currentUser?.uid);

  const prepareSession = currentUser => {
    setStartupError('');
    setLoading(false);
    // Normal page loaders/errors handle individual modules; authentication is ready.
    void startup.current.start(currentUser.uid);
    return Promise.resolve();
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, currentUser => {
      api.setReadScope(currentUser?.uid || null);
      setUser(currentUser);
      if (!currentUser) {
        profileSyncUid.current = null;
        startup.current.reset();
        setStartupError('');
        setLoading(false);
        return;
      }
      void prepareSession(currentUser).catch(() => {});
      if (profileSyncUid.current === currentUser.uid) return;
      profileSyncUid.current = currentUser.uid;
      // Authentication is complete. Profile metadata must not delay navigation
      // or keep the full-screen data loader over an already loaded page.
      void currentUser.getIdToken()
        .then(idToken => api.post('/auth/login', { idToken }, { showLoader: false, timeout: 15000 }))
        .catch(() => {});
    });
    return unsubscribe;
  }, []);

  const login = async (email, password) => {
    const credential = await signInWithEmailAndPassword(auth, email, password);
    await prepareSession(credential.user);
    return credential.user;
  };

  const register = async ({ name, email, password }) => {
    const credential = await createUserWithEmailAndPassword(auth, email, password);
    if (name) {
      await updateProfile(credential.user, { displayName: name });
    }
    const idToken = await credential.user.getIdToken();
    await api.post('/auth/register', { idToken }).catch(() => {});
    await prepareSession(credential.user);
    return credential.user;
  };

  const logout = () => { startup.current.reset(); api.clearReadCache(); return signOut(auth); };
  const retryStartup = () => auth.currentUser ? prepareSession(auth.currentUser).catch(() => {}) : Promise.resolve();
  const resetPassword = email => sendPasswordResetEmail(auth, email);

  const value = useMemo(
    () => ({
      user,
      loading,
      startupError,
      retryStartup,
      login,
      register,
      logout,
      resetPassword
    }),
    [user, loading, startupError]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
