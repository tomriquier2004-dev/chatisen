import { useEffect, useState } from "preact/hooks";
import { api, realtime, useSession } from "./app/services";
import { AuthScreen } from "./features/auth/AuthScreen";
import { Shell } from "./features/shell/Shell";

/**
 * Racine de l'application : restaure la session au chargement (cookie de refresh httpOnly),
 * puis affiche la connexion ou l'espace connecté. La socket suit la session.
 */
export function App() {
  const session = useSession();
  const [restoring, setRestoring] = useState(true);

  useEffect(() => {
    void api
      .restore()
      .catch(() => null)
      .finally(() => setRestoring(false));
  }, []);

  const signedIn = session !== null;
  useEffect(() => {
    if (signedIn) realtime.connect();
    else realtime.disconnect();
  }, [signedIn]);

  if (restoring) {
    return (
      <p role="status" class="app-loading">
        <span class="app-loading-logo" aria-hidden="true">
          C
        </span>
        Chargement…
      </p>
    );
  }
  return session ? <Shell session={session} /> : <AuthScreen />;
}
