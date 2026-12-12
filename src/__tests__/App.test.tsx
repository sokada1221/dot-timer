import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { App } from '../App';

describe('App', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('starts a 25-minute countdown in one tap and toggles between pixel and number views', () => {
    render(<App />);

    const preset25 = screen.getByRole('button', { name: /start 25 minute timer/i });
    fireEvent.click(preset25);

    expect(screen.getByRole('button', { name: /pause timer/i })).toBeInTheDocument();

    const pixelSurface = screen.getByRole('button', {
      name: /25 minutes remaining\. tap to switch to number view/i,
    });
    fireEvent.click(pixelSurface);

    expect(
      screen.getByRole('button', {
        name: /25 minutes remaining\. tap to switch to pixel view/i,
      }),
    ).toBeInTheDocument();
  });

  it('switches to Pomodoro mode and opens Settings sheet', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('tab', { name: /pomodoro/i }));
    expect(screen.getByRole('button', { name: /start focus/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /open settings/i }));
    expect(screen.getByRole('dialog', { name: /timer settings/i })).toBeInTheDocument();
    expect(screen.getByText(/soft chime/i)).toBeInTheDocument();
  });

  it('enters and wakes from OLED ambient mode without pausing the timer', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /start 10 minute timer/i }));
    fireEvent.click(screen.getByRole('button', { name: /enter oled ambient mode/i }));

    const wakeLayer = screen.getByRole('button', {
      name: /oled ambient mode active/i,
    });
    expect(wakeLayer).toBeInTheDocument();

    fireEvent.click(wakeLayer);
    expect(screen.getByRole('button', { name: /pause timer/i })).toBeInTheDocument();
  });
});
