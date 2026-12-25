// Serializes submissions before React has rendered the pending state.
export function createSubmitGuard(setPending: (pending: boolean) => void) {
  let pending = false;
  return async (submit: () => Promise<void>) => {
    if (pending) return;
    pending = true;
    setPending(true);
    try {
      await submit();
    } finally {
      pending = false;
      setPending(false);
    }
  };
}
