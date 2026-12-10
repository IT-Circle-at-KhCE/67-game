let openModals = 0;

export function registerModal(): () => void {
  openModals += 1;
  return () => {
    openModals = Math.max(0, openModals - 1);
  };
}

export function isModalOpen(): boolean {
  return openModals > 0;
}
