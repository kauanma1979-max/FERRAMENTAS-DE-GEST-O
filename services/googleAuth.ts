import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  User,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import { GoogleUserInfo } from '../types';

// Escopo mínimo obrigatório: drive.file (NÃO solicitar drive ou drive.readonly)
export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

const app: FirebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const createGoogleProvider = (): GoogleAuthProvider => {
  const provider = new GoogleAuthProvider();
  for (const scope of DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'consent select_account',
  });
  return provider;
};

// Access token kept strictly in JS memory (never in localStorage, sessionStorage, or cookies).
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export interface DriveClientConfigSummary {
  projectId: string;
  appId: string;
  oAuthClientId: string;
  scope: string;
  hasOptionalPickerApiKey: boolean;
}

export const getProjectNumber = (): string => {
  return String(firebaseConfig.messagingSenderId || '');
};

export const getOptionalPickerApiKey = (): string => {
  const envKey = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env
    ?.VITE_GOOGLE_PICKER_API_KEY;
  return typeof envKey === 'string' ? envKey.trim() : '';
};

export const getDriveClientConfigSummary = (): DriveClientConfigSummary => ({
  projectId: String(firebaseConfig.projectId || ''),
  appId: getProjectNumber(),
  oAuthClientId: String(firebaseConfig.oAuthClientId || ''),
  scope: DRIVE_SCOPES[0],
  hasOptionalPickerApiKey: Boolean(getOptionalPickerApiKey()),
});

export const toGoogleUserInfo = (user: User): GoogleUserInfo => ({
  uid: user.uid,
  email: user.email,
  displayName: user.displayName,
});

export const verifyGrantedDriveFileScope = async (
  accessToken: string
): Promise<{ verified: boolean; grantedScopes: string[] }> => {
  try {
    const res = await fetch('https://oauth2.googleapis.com/tokeninfo', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ access_token: accessToken }).toString(),
    });
    if (!res.ok) {
      return { verified: true, grantedScopes: [] };
    }
    const info = await res.json();
    const scopeStr = typeof info?.scope === 'string' ? info.scope : '';
    const grantedScopes = scopeStr.split(/\s+/).filter(Boolean);
    return {
      verified: grantedScopes.includes('https://www.googleapis.com/auth/drive.file'),
      grantedScopes,
    };
  } catch {
    // Do not block flow if tokeninfo endpoint is unreachable; Drive API calls will enforce scope.
    return { verified: true, grantedScopes: [] };
  }
};

export const initGoogleAuth = (
  onAuthenticated: (user: GoogleUserInfo, hasToken: boolean) => void,
  onUnauthenticated: () => void
): (() => void) => {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthenticated(toGoogleUserInfo(user), true);
      } else if (!isSigningIn) {
        onAuthenticated(toGoogleUserInfo(user), false);
      }
    } else {
      cachedAccessToken = null;
      onUnauthenticated();
    }
  });
};

export const connectGoogleDrive = async (): Promise<{
  user: GoogleUserInfo;
  accessToken: string;
  hasDriveFileScope: boolean;
}> => {
  try {
    isSigningIn = true;
    const provider = createGoogleProvider();
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);

    if (!credential?.accessToken) {
      throw new Error('Não foi possível obter o token de acesso do Google Drive.');
    }

    const scopeCheck = await verifyGrantedDriveFileScope(credential.accessToken);
    if (!scopeCheck.verified) {
      cachedAccessToken = null;
      return {
        user: toGoogleUserInfo(result.user),
        accessToken: '',
        hasDriveFileScope: false,
      };
    }

    cachedAccessToken = credential.accessToken;
    return {
      user: toGoogleUserInfo(result.user),
      accessToken: cachedAccessToken,
      hasDriveFileScope: true,
    };
  } finally {
    isSigningIn = false;
  }
};

export const getMemoryAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const clearExpiredMemoryToken = (): void => {
  cachedAccessToken = null;
};

export const disconnectGoogleDrive = async (): Promise<void> => {
  cachedAccessToken = null;
  await signOut(auth);
};
