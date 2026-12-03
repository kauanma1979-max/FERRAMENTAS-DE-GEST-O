import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getApps } from 'firebase/app';
import firebaseConfig from '../firebase-applet-config.json';
import {
  DRIVE_SCOPES,
  FirebaseAuthFlowError,
  getDriveClientConfigSummary,
  getFirebaseAppInstance,
  getFirebaseAuthInstance,
  mapFirebaseAuthError,
} from './googleAuth';

describe('Firebase Auth — Inicialização única e diagnóstico de domínio', () => {
  it('inicializa uma única instância de Firebase App e Auth vinculada ao mesmo App', () => {
    const app1 = getFirebaseAppInstance();
    const app2 = getFirebaseAppInstance();
    const auth1 = getFirebaseAuthInstance();
    const auth2 = getFirebaseAuthInstance();

    assert.equal(app1, app2);
    assert.equal(auth1, auth2);
    assert.equal(auth1.app, app1);
    assert.equal(getApps().length, 1);
    assert.equal(app1.options.projectId, firebaseConfig.projectId);
    assert.equal(app1.options.authDomain, firebaseConfig.authDomain);
    assert.equal(app1.options.appId, firebaseConfig.appId);
  });

  it('mantém exclusivamente o escopo mínimo drive.file e configuração consistente', () => {
    assert.deepEqual([...DRIVE_SCOPES], ['https://www.googleapis.com/auth/drive.file']);
    const summary = getDriveClientConfigSummary();
    assert.equal(summary.projectId, 'gen-lang-client-0235979877');
    assert.equal(summary.authDomain, 'gen-lang-client-0235979877.firebaseapp.com');
    assert.equal(summary.scope, 'https://www.googleapis.com/auth/drive.file');
  });

  it('mapeia auth/unauthorized-domain informando domínio real da Vercel e projectId correto', () => {
    const mapped = mapFirebaseAuthError(
      { code: 'auth/unauthorized-domain', message: 'Firebase: Error (auth/unauthorized-domain).' },
      'ferramentas-de-gest-o.vercel.app'
    );

    assert.ok(mapped instanceof FirebaseAuthFlowError);
    assert.equal(mapped.code, 'auth/unauthorized-domain');
    assert.equal(mapped.currentHostname, 'ferramentas-de-gest-o.vercel.app');
    assert.equal(mapped.projectId, 'gen-lang-client-0235979877');
    assert.equal(mapped.authDomain, 'gen-lang-client-0235979877.firebaseapp.com');
    assert.match(mapped.message, /ferramentas-de-gest-o\.vercel\.app/);
    assert.match(mapped.message, /gen-lang-client-0235979877/);
  });

  it('trata auth/popup-blocked e auth/popup-closed-by-user com mensagens claras', () => {
    const blocked = mapFirebaseAuthError({ code: 'auth/popup-blocked' }, 'ferramentas-de-gest-o.vercel.app');
    const closed = mapFirebaseAuthError({ code: 'auth/popup-closed-by-user' }, 'ferramentas-de-gest-o.vercel.app');

    assert.ok(blocked instanceof FirebaseAuthFlowError);
    assert.equal(blocked.code, 'auth/popup-blocked');
    assert.ok(closed instanceof FirebaseAuthFlowError);
    assert.equal(closed.code, 'auth/popup-closed-by-user');
  });
});
