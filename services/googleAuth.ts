import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  Auth,
  User,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import { GoogleUserInfo } from '../types';

// Escopo mínimo obrigatório: drive.file (NÃO solicitar drive ou drive.readonly)
export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

let singletonApp: FirebaseApp | null = null;
let singletonAuth: Auth | null = null;

export const getFirebaseAppInstance = (): FirebaseApp => {
  if (singletonApp) return singletonApp;

  if (!firebaseConfig.projectId || !firebaseConfig.authDomain || !firebaseConfig.apiKey) {
    throw new Error('Configuração Firebase incompleta em firebase-applet-config.json.');
  }

  singletonApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  return singletonApp;
};

export const getFirebaseAuthInstance = (): Auth => {
  if (singletonAuth) return singletonAuth;
  const app = getFirebaseAppInstance();
  singletonAuth = getAuth(app);
  return singletonAuth;
};

// Inicialização única garantida no carregamento do módulo
getFirebaseAuthInstance();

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
  authDomain: string;
  oAuthClientId: string;
  scope: string;
  hasOptionalPickerApiKey: boolean;
}

export class FirebaseAuthFlowError extends Error {
  code: string;
  currentHostname: string;
  projectId: string;
  authDomain: string;

  constructor(
    message: string,
    code: string,
    currentHostname: string,
    projectId: string,
    authDomain: string
  ) {
    super(message);
    this.name = 'FirebaseAuthFlowError';
    this.code = code;
    this.currentHostname = currentHostname;
    this.projectId = projectId;
    this.authDomain = authDomain;
  }
}

export const getCurrentBrowserHostname = (): string => {
  if (typeof window !== 'undefined' && window.location?.hostname) {
    return window.location.hostname;
  }
  return '';
};

export const mapFirebaseAuthError = (
  err: unknown,
  hostnameOverride?: string
): Error => {
  const firebaseCode =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const hostname = hostnameOverride ?? getCurrentBrowserHostname();
  const projectId = String(firebaseConfig.projectId || '');
  const authDomain = String(firebaseConfig.authDomain || '');

  if (firebaseCode === 'auth/unauthorized-domain') {
    return new FirebaseAuthFlowError(
      `Domínio "${hostname || 'atual'}" não autorizado no projeto Firebase "${projectId}" (${authDomain}). Adicione "${hostname}" em Authentication → Settings → Authorized domains no projeto "${projectId}".`,
      'auth/unauthorized-domain',
      hostname,
      projectId,
      authDomain
    );
  }

  if (firebaseCode === 'auth/popup-blocked') {
    return new FirebaseAuthFlowError(
      'O navegador bloqueou o popup de login do Google. Permita popups para este site e tente novamente.',
      'auth/popup-blocked',
      hostname,
      projectId,
      authDomain
    );
  }

  if (firebaseCode === 'auth/popup-closed-by-user') {
    return new FirebaseAuthFlowError(
      'Janela de login do Google fechada antes da conclusão.',
      'auth/popup-closed-by-user',
      hostname,
      projectId,
      authDomain
    );
  }

  if (err instanceof Error) return err;
  return new Error('Falha ao autenticar com o Google via Firebase Auth.');
};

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
  authDomain: String(firebaseConfig.authDomain || ''),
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
  const auth = getFirebaseAuthInstance();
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
  if (isSigningIn) {
    throw new Error('Já existe uma solicitação de login Google em andamento.');
  }

  try {
    isSigningIn = true;
    const auth = getFirebaseAuthInstance();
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
  } catch (err) {
    throw mapFirebaseAuthError(err);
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
  const auth = getFirebaseAuthInstance();
  cachedAccessToken = null;
  await signOut(auth);
};
