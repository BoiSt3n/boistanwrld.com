/**
 * BOI ST#N — Audio Helper Utilities
 * File: js/audio-helpers.js
 */

export function triggerCharacterEntranceTones() {
  const manager = window.boiAudioManager;
  if (!manager) return;
  const pitches = [261.63, 293.66, 329.63, 349.23, 392.00, 440.00, 493.88];
  pitches.forEach((pitch, index) => {
    setTimeout(() => {
      if (typeof manager.playOscillatorTone === 'function') {
        manager.playOscillatorTone(pitch, 180);
      }
    }, 150 + index * 150);
  });
}
