import { formatTimeUk } from '../game/rules';

interface TitleScreenProps {
  bestTimeSec: number | null;
  blackoutMode: boolean;
  isTouchDevice: boolean;
  onToggleBlackout: () => void;
  onStart: () => void;
}

export function TitleScreen({
  bestTimeSec,
  blackoutMode,
  isTouchDevice,
  onToggleBlackout,
  onStart,
}: TitleScreenProps) {
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-6 sm:p-10 pointer-events-none">
      {/* Subtle directional gradient scrim leaving right/center 3D world breathing */}
      <div
        className="fixed inset-0 -z-10 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, rgba(16,13,10,0.45) 0%, rgba(16,13,10,0.18) 45%, rgba(16,13,10,0.78) 100%)',
        }}
      />

      {/* Top minimal crest */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5 text-xs font-medium text-[#d6cbb8] hud-text-shadow">
          <span>3D Пригода</span>
          {bestTimeSec !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                Найкращий час: {formatTimeUk(bestTimeSec)}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Lower-left / center-aligned calm negative space lockup */}
      <div className="max-w-2xl flex flex-col items-start gap-5 mb-4 sm:mb-8">
        {/* Bespoke inline SVG Title Lockup */}
        <svg
          viewBox="0 0 380 112"
          className="w-72 sm:w-96 h-auto overflow-visible"
          role="img"
          aria-label="Свинарник: Пошуки Кота"
        >
          {/* Minimalist barn roof + cat silhouette mark */}
          <path
            d="M8 46L34 22L60 46"
            fill="none"
            stroke="#e08a3c"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M22 44V35L28 40H40L46 35V44C46 50 41 54 34 54C27 54 22 50 22 44Z"
            fill="#f7f3eb"
          />
          <text
            x="76"
            y="50"
            fill="#f7f3eb"
            fontFamily="Manrope, sans-serif"
            fontWeight="800"
            fontSize="38"
            letterSpacing="-0.5"
          >
            СВИНАРНИК
          </text>
          <text
            x="77"
            y="82"
            fill="#d6cbb8"
            fontFamily="Manrope, sans-serif"
            fontWeight="500"
            fontSize="16"
            letterSpacing="0.3"
          >
            Порятунок кота і пошук Тирчика
          </text>
        </svg>

        <div className="flex flex-wrap items-center gap-3 pointer-events-auto">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="min-h-[50px] px-8 py-3.5 rounded-xl font-bold text-base tracking-tight active:scale-[0.98] transition-transform whitespace-nowrap"
            style={{
              backgroundColor: '#e08a3c',
              color: '#181410',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.45)',
            }}
          >
            Почати пошук
          </button>

          <button
            type="button"
            data-blackout-toggle="true"
            aria-pressed={blackoutMode}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleBlackout();
            }}
            className="min-h-[50px] px-4 py-3 rounded-xl flex items-center gap-2.5 text-sm font-semibold active:scale-[0.98] transition-colors whitespace-nowrap"
            style={{
              backgroundColor: blackoutMode ? 'rgba(224, 138, 60, 0.2)' : 'rgba(22, 18, 14, 0.78)',
              color: blackoutMode ? '#f6d29c' : '#d6cbb8',
              border: blackoutMode
                ? '1px solid rgba(224, 138, 60, 0.55)'
                : '1px solid rgba(247, 243, 235, 0.16)',
              boxShadow: '0 8px 20px rgba(0, 0, 0, 0.35)',
            }}
          >
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor: blackoutMode ? '#e08a3c' : 'rgba(214, 203, 184, 0.35)',
              }}
            />
            <span>Режим ліхтарика (Темрява)</span>
            <span className="text-xs font-mono-num opacity-80">
              {blackoutMode ? 'Увімк.' : 'Вимк.'}
            </span>
          </button>
        </div>

        {/* Flat single-line control hint */}
        <p className="text-xs text-[#c8bda9] hud-text-shadow">
          {isTouchDevice
            ? 'Стік Рух · Свайп Огляд · Кнопки Взяти, Постріл і Розворот'
            : 'WASD Рух · Миша / Стрілки Огляд · Shift Біг · E Взяти · ЛКМ / Пробіл Постріл · Q Зброя'}
        </p>
      </div>
    </div>
  );
}
