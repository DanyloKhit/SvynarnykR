interface PauseModalProps {
  masterVolume: number;
  mouseSensitivity: number;
  muted: boolean;
  blackoutMode: boolean;
  onToggleBlackout: () => void;
  onVolumeChange: (vol: number) => void;
  onSensitivityChange: (sens: number) => void;
  onToggleMute: () => void;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export function PauseModal({
  masterVolume,
  mouseSensitivity,
  muted,
  blackoutMode,
  onToggleBlackout,
  onVolumeChange,
  onSensitivityChange,
  onToggleMute,
  onResume,
  onRestart,
  onTitle,
}: PauseModalProps) {
  const effectiveVolumePct = muted ? 0 : Math.round(masterVolume * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
      className="fixed inset-0 z-40 flex items-center justify-center p-5"
      style={{ backgroundColor: 'rgba(14, 11, 9, 0.72)' }}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-6 flex flex-col gap-5"
        style={{
          backgroundColor: '#1b1713',
          border: '1px solid rgba(247, 243, 235, 0.14)',
          boxShadow: '0 20px 45px rgba(0, 0, 0, 0.6)',
        }}
      >
        <h2 id="pause-title" className="text-xl font-bold text-[#f7f3eb] text-center">
          Пауза
        </h2>

        <div
          className="rounded-xl p-3.5 flex flex-col gap-3.5"
          style={{
            backgroundColor: 'rgba(247, 243, 235, 0.04)',
            border: '1px solid rgba(247, 243, 235, 0.09)',
          }}
        >
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="pause-volume" className="font-semibold text-[#e6dfd1]">
                Гучність звуку
              </label>
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-[#e08a3c]">
                  {muted ? 'Вимк.' : `${effectiveVolumePct}%`}
                </span>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="px-2 py-0.5 rounded text-[11px] font-semibold transition-colors"
                  style={{
                    backgroundColor: muted
                      ? 'rgba(224, 138, 60, 0.22)'
                      : 'rgba(247, 243, 235, 0.1)',
                    color: muted ? '#e08a3c' : '#d6cbb8',
                  }}
                >
                  {muted ? 'Увімк.' : 'Тиша'}
                </button>
              </div>
            </div>
            <input
              id="pause-volume"
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : masterVolume}
              onChange={(e) => onVolumeChange(parseFloat(e.target.value))}
              className="w-full accent-[#e08a3c] cursor-pointer"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="pause-sens" className="font-semibold text-[#e6dfd1]">
                Чутливість миші
              </label>
              <span className="font-mono-num text-[#e08a3c]">{mouseSensitivity.toFixed(1)}×</span>
            </div>
            <input
              id="pause-sens"
              type="range"
              min={0.4}
              max={2.2}
              step={0.1}
              value={mouseSensitivity}
              onChange={(e) => onSensitivityChange(parseFloat(e.target.value))}
              className="w-full accent-[#e08a3c] cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[rgba(247,243,235,0.08)]">
            <span className="text-xs font-semibold text-[#e6dfd1]">
              Повна темрява (Ліхтарик)
            </span>
            <button
              type="button"
              data-blackout-toggle="true"
              aria-label={`Повна темрява (Ліхтарик): ${blackoutMode ? 'Увімк.' : 'Вимк.'}`}
              aria-pressed={blackoutMode}
              onClick={onToggleBlackout}
              className="px-2.5 py-1 rounded text-[11px] font-semibold transition-colors"
              style={{
                backgroundColor: blackoutMode
                  ? 'rgba(224, 138, 60, 0.24)'
                  : 'rgba(247, 243, 235, 0.1)',
                color: blackoutMode ? '#e08a3c' : '#d6cbb8',
              }}
            >
              {blackoutMode ? 'Увімк.' : 'Вимк.'}
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onResume();
            }}
            className="min-h-[46px] px-5 py-3 rounded-xl font-bold text-sm active:scale-[0.98] transition-transform"
            style={{ backgroundColor: '#e08a3c', color: '#181410' }}
          >
            Продовжити
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="min-h-[46px] px-5 py-3 rounded-xl font-semibold text-sm active:scale-[0.98] transition-transform"
            style={{
              backgroundColor: 'rgba(247, 243, 235, 0.08)',
              color: '#f7f3eb',
              border: '1px solid rgba(247, 243, 235, 0.12)',
            }}
          >
            Почати спочатку
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onTitle();
            }}
            className="min-h-[44px] px-5 py-2.5 rounded-xl font-medium text-sm text-[#c5b9a5] hover:text-[#f7f3eb] transition-colors"
          >
            Головне меню
          </button>
        </div>

        <p className="hidden sm:block text-[11px] text-center text-[#9e9280] leading-relaxed">
          WASD рух · Shift біг · E взяти · 1–3 або Q зброя · R рестарт · M звук
        </p>
      </div>
    </div>
  );
}
