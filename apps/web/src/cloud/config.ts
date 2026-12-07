/**
 * Cloud features (accounts, encrypted sync, admin) switch on only when the build has a
 * Firebase config. Without it the app stays fully local, exactly as before.
 * These values are public by design (they identify the project, they are not secrets);
 * access is controlled by Firestore security rules (firestore.rules).
 */
export interface CloudConfig {
  apiKey: string; authDomain: string; projectId: string; appId: string;
  /** Sign in with Apple needs a paid Apple Developer account; off until it is set up. */
  apple: boolean;
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};

export const cloudConfig: CloudConfig | null = env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID
  ? {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID ?? '',
      apple: env.VITE_AUTH_APPLE === '1',
    }
  : null;
