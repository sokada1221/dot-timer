interface AmbientOverlayProps {
  active: boolean;
  onWake: () => void;
}

export function AmbientOverlay({ active, onWake }: AmbientOverlayProps) {
  if (!active) {
    return null;
  }

  return (
    <button
      type="button"
      className="ambient-wake-layer"
      onClick={onWake}
      aria-label="OLED ambient mode active. Tap anywhere to wake controls."
    />
  );
}
