import { formatTimeUk } from '../game/rules';
import type { HudSnapshot } from '../game/types';

interface EndModalProps {
  hud: HudSnapshot;
  onPlayAgain: () => void;
  onTitle: () => void;
}

export function EndModal({ hud, onPlayAgain, onTitle }: EndModalProps) {
  const isVictory = hud.outcome === 'victory';
  const isEasterEgg = hud.outcome === 'easter_egg';
  const isNewRecord = isVictory && hud.isNewRecord;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-title"
      className="fixed inset-0 z-40 flex items-center justify-center p-5"
      style={{ backgroundColor: 'rgba(14, 11, 9, 0.72)' }}
    >
      <div
        className="w-full max-w-sm rounded-2xl p-6 flex flex-col gap-5"
        style={{
          backgroundColor: '#1b1713',
          border: isEasterEgg
            ? '1px solid rgba(239, 108, 53, 0.35)'
            : isNewRecord
              ? '1px solid rgba(224, 138, 60, 0.45)'
              : '1px solid rgba(247, 243, 235, 0.14)',
          boxShadow: '0 22px 50px rgba(0, 0, 0, 0.65)',
        }}
      >
        <div className="flex flex-col items-center gap-1.5 text-center">
          {isEasterEgg && (
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#ef6c35]">
              Секретна кінцівка
            </span>
          )}
          {isNewRecord && (
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#e08a3c]">
              Новий рекорд
            </span>
          )}
          <h2 id="end-title" className="text-2xl font-extrabold text-[#f7f3eb]">
            {isVictory
              ? 'Завдання виконано!'
              : isEasterEgg
                ? 'Кота вполювали...'
                : 'Кнури здолали вас'}
          </h2>
          <p className="text-sm text-[#c5b9a5]">
            {isVictory
              ? hud.kingDefeated
                ? 'Ви врятували кота, здолали Короля Свиней і всіх кнурів та знайшли Тирчика!'
                : 'Ви врятували кота, перемогли всіх свиней і знайшли Тирчика!'
              : isEasterEgg
                ? 'Ви відкрили секретну кінцівку: замість порятунку ви застрелили кота!'
                : 'Спробуйте знайти зброю, щоб відлякати кнурів.'}
          </p>
        </div>

        {/* 3 crisp tabular-nums stat tiles */}
        <div
          className="grid grid-cols-3 gap-2 py-3 px-2 rounded-xl text-center"
          style={{
            backgroundColor: 'rgba(247, 243, 235, 0.05)',
            border: '1px solid rgba(247, 243, 235, 0.08)',
          }}
        >
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[#b4a792]">Час</span>
            <span className="text-base font-bold text-[#f7f3eb] font-mono-num">
              {formatTimeUk(hud.elapsedSec)}
            </span>
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[#b4a792]">Зброя</span>
            <span className="text-base font-bold text-[#f7f3eb] font-mono-num">
              {hud.gunsFound}/{hud.totalGunsInRun}
            </span>
          </div>

          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] text-[#b4a792]">
              {isVictory ? (isNewRecord ? 'Новий рекорд' : 'Рекорд') : isEasterEgg ? 'Кіт' : 'Кнурів вбито'}
            </span>
            <span
              className="text-base font-bold font-mono-num"
              style={{ color: isEasterEgg ? '#ef6c35' : '#e08a3c' }}
            >
              {isVictory && hud.bestTimeSec !== null
                ? formatTimeUk(hud.bestTimeSec)
                : isEasterEgg
                  ? 'Застрелений'
                  : hud.boarsKilled}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onPlayAgain();
            }}
            className="min-h-[48px] px-5 py-3 rounded-xl font-bold text-sm active:scale-[0.98] transition-transform"
            style={{ backgroundColor: '#e08a3c', color: '#181410' }}
          >
            {isVictory ? 'Грати знову' : 'Спробувати знову'}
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
      </div>
    </div>
  );
}
