import { useState } from 'react';
import { clampMinutes } from '../timer/timerEngine';

interface PresetDockProps {
  presets: number[];
  selectedMinutes: number;
  onStartPreset: (minutes: number) => void;
}

export function PresetDock({ presets, selectedMinutes, onStartPreset }: PresetDockProps) {
  const [customOpen, setCustomOpen] = useState(false);
  const [customMinutes, setCustomMinutes] = useState(20);

  const adjustCustom = (delta: number) => {
    setCustomMinutes((prev) => clampMinutes(prev + delta));
  };

  if (customOpen) {
    return (
      <div className="custom-picker" role="group" aria-label="Custom duration">
        <div className="custom-stepper">
          <button
            type="button"
            className="stepper-btn"
            onClick={() => adjustCustom(-5)}
            aria-label="Decrease 5 minutes"
          >
            −5
          </button>
          <button
            type="button"
            className="stepper-btn"
            onClick={() => adjustCustom(-1)}
            aria-label="Decrease 1 minute"
          >
            −1
          </button>
          <span className="custom-readout" aria-live="polite">
            {customMinutes}
            <small>m</small>
          </span>
          <button
            type="button"
            className="stepper-btn"
            onClick={() => adjustCustom(1)}
            aria-label="Increase 1 minute"
          >
            +1
          </button>
          <button
            type="button"
            className="stepper-btn"
            onClick={() => adjustCustom(5)}
            aria-label="Increase 5 minutes"
          >
            +5
          </button>
        </div>
        <div className="custom-actions">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setCustomOpen(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setCustomOpen(false);
              onStartPreset(customMinutes);
            }}
          >
            Start {customMinutes}m
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="preset-dock" role="group" aria-label="Quick start durations">
      {presets.map((minutes) => (
        <button
          key={minutes}
          type="button"
          className="preset-btn"
          data-selected={selectedMinutes === minutes}
          onClick={() => onStartPreset(minutes)}
          aria-label={`Start ${minutes} minute timer`}
        >
          <span className="preset-num">{minutes}</span>
          <span className="preset-unit">min</span>
        </button>
      ))}
      <button
        type="button"
        className="preset-btn preset-custom"
        onClick={() => setCustomOpen(true)}
        aria-label="Custom duration"
      >
        <span className="preset-num">+</span>
        <span className="preset-unit">set</span>
      </button>
    </div>
  );
}
