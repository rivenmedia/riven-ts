import { use } from "react";

import { usePasskeyForm } from "./passkey-form-provider.tsx";
import { SinglePasskey } from "./single-passkey.tsx";

export function PasskeyList() {
  const { loadPasskeys } = usePasskeyForm();
  const passkeys = use(loadPasskeys);

  if (passkeys.length === 0) {
    return (
      <p className="mb-4 text-sm text-muted-foreground">
        No passkeys registered yet. Add a passkey for faster, more secure login.
      </p>
    );
  }

  return (
    <div className="mb-4 border-t border-border/60">
      {passkeys.map((passkey) => (
        <SinglePasskey key={passkey.id} passkey={passkey} />
      ))}
    </div>
  );
}
