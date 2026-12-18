import { formatTimeUk } from '../game/rules';
import type { HudSnapshot } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onPause: () => void;
}

export function GameHUD({ hud, onToggleMute, onPause }: GameHUDProps) {

  return (
    <div className="fixed inset-0 pointer-events-none z-10">
      {/* Peripheral damage flash */}
      {hud.damageFlash > 0.01 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            opacity: hud.damageFlash * 0.65,
            background:
              'radial-gradient(circle at center, transparent 48%, rgba(185, 38, 28, 0.85) 100%)',
          }}
        />
      )}

      {/* Minimal center crosshair + crisp hit/kill marker */}
      <div
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none"
        aria-hidden="true"
      >
        <svg width="26" height="26" viewBox="0 0 26 26" fill="none">
          <path
            d="M13 4v4.2M13 17.8V22M4 13h4.2M17.8 13H22"
            stroke="rgba(247, 243, 235, 0.76)"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="13" cy="13" r="1.25" fill="rgba(247, 243, 235, 0.9)" />
          {hud.hitMarkerKind && (
            <path
              d="M6.5 6.5l3.6 3.6M19.5 6.5l-3.6 3.6M6.5 19.5l3.6-3.6M19.5 19.5l-3.6-3.6"
              stroke={hud.hitMarkerKind === 'kill' ? '#ef5d3a' : '#ffd573'}
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          )}
        </svg>
      </div>

      {/* Top-left cluster: Vitality + Time + Compact Objective */}
      <div className="absolute top-4 left-4 flex flex-col gap-1.5">
        <div
          className="px-3.5 py-2 rounded-xl flex items-center gap-3.5"
          style={{
            backgroundColor: 'rgba(18, 15, 12, 0.76)',
            border: '1px solid rgba(247, 243, 235, 0.12)',
          }}
        >
          {/* Vitality hearts */}
          <div
            className="flex items-center gap-1.5"
            aria-label={`Здоровʼя: ${hud.hp} з ${hud.maxHp}`}
            data-testid="hud-hp"
          >
            {Array.from({ length: hud.maxHp }).map((_, idx) => {
              const filled = idx < hud.hp;
              return (
                <svg
                  key={idx}
                  width="20"
                  height="20"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M12 20.5s-7-4.6-9-8.8C1.6 8.8 3.3 5.5 6.5 5.5c2 0 3.4 1.1 4.5 2.5 1.1-1.4 2.5-2.5 4.5-2.5 3.2 0 4.9 3.3 3.5 6.2-2 4.2-7 8.8-7 8.8z"
                    fill={filled ? '#d84a3a' : 'rgba(247, 243, 235, 0.1)'}
                    stroke={filled ? '#2b1210' : 'rgba(247, 243, 235, 0.35)'}
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                </svg>
              );
            })}
          </div>

          <span className="text-white/20" aria-hidden="true">
            |
          </span>

          {/* Elapsed time */}
          <div className="flex items-baseline gap-1.5">
            <span className="text-[11px] font-medium text-[#c5b9a5]">Час</span>
            <span
              className="text-base font-bold text-[#f7f3eb] font-mono-num"
              data-testid="hud-time"
            >
              {formatTimeUk(hud.elapsedSec)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 self-start">
          <div
            data-testid="hud-objective"
            className="px-3 py-1 rounded-xl flex items-center gap-2 text-xs font-medium"
            style={{
              backgroundColor: 'rgba(18, 15, 12, 0.72)',
              border:
                hud.missionStage === 'find_tyrchyk'
                  ? '1px solid rgba(224, 138, 60, 0.45)'
                  : '1px solid rgba(247, 243, 235, 0.1)',
              color: '#e8dfd1',
            }}
          >
            {hud.missionStage === 'find_cat' && (
              <span>
                Ціль: Знайти кота ·{' '}
                <span className={hud.kingDefeated ? 'text-[#f2c864] font-semibold' : 'text-[#c5b9a5]'}>
                  {hud.kingDefeated ? 'Король Свиней ✓' : 'Король Свиней'}
                </span>
              </span>
            )}
            {hud.missionStage === 'kill_pigs' && (
              <span>
                Ціль: Перебити свиней{' '}
                <strong className="font-mono-num text-[#e08a3c]">
                  ({hud.pigsAlive})
                </strong>{' '}
                ·{' '}
                <span className={hud.kingDefeated ? 'text-[#f2c864] font-semibold' : 'text-[#ef8458] font-semibold'}>
                  {hud.kingDefeated ? 'Короля подолано ✓' : 'Король Свиней'}
                </span>
              </span>
            )}
            {hud.missionStage === 'find_tyrchyk' && (
              <span className="text-[#f3ba78] font-semibold">
                Ціль: Знайти Тирчика {hud.kingDefeated ? '· Короля подолано ✓' : ''}
              </span>
            )}
          </div>

          {hud.kingRewardClaimed && (
            <span
              data-testid="hud-king-reward"
              className="px-2.5 py-1 rounded-xl text-[11px] font-semibold text-[#f2c864]"
              style={{
                backgroundColor: 'rgba(18, 15, 12, 0.76)',
                border: '1px solid rgba(242, 200, 100, 0.38)',
              }}
            >
              Трофей: +1 ❤️
            </span>
          )}

          {hud.sprinting && (
            <span
              className="px-2.5 py-1 rounded-xl text-[11px] font-semibold text-[#e08a3c]"
              style={{
                backgroundColor: 'rgba(18, 15, 12, 0.72)',
                border: '1px solid rgba(224, 138, 60, 0.32)',
              }}
            >
              Біг
            </span>
          )}
        </div>
      </div>

      {/* Top-right utility buttons */}
      <div className="absolute top-4 right-4 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          aria-label={hud.muted ? 'Увімкнути звук' : 'Вимкнути звук'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="w-11 h-11 rounded-xl flex items-center justify-center active:scale-95 transition-transform"
          style={{
            backgroundColor: 'rgba(18, 15, 12, 0.76)',
            border: '1px solid rgba(247, 243, 235, 0.14)',
            color: '#f7f3eb',
          }}
        >
          {hud.muted ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M11 5L6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          )}
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Пауза"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          className="w-11 h-11 rounded-xl flex items-center justify-center active:scale-95 transition-transform"
          style={{
            backgroundColor: 'rgba(18, 15, 12, 0.76)',
            border: '1px solid rgba(247, 243, 235, 0.14)',
            color: '#f7f3eb',
          }}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
            <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
          </svg>
        </button>
      </div>

      {/* Boss health & 4-stage bar (North Boar King Hall) */}
      {hud.boss && (
        <div
          data-testid="hud-boss"
          data-boss-phase={hud.boss.phase}
          className="absolute top-[4.85rem] md:top-4 left-1/2 -translate-x-1/2 w-[min(23.5rem,calc(100vw-2rem))] px-3.5 py-2 rounded-lg pointer-events-none"
          style={{
            backgroundColor: 'rgba(18, 15, 12, 0.86)',
            border: hud.boss.stunned
              ? '1px solid rgba(242, 200, 100, 0.7)'
              : hud.boss.phase === 4
                ? '1px solid rgba(220, 38, 38, 0.88)'
                : hud.boss.phase === 3
                  ? '1px solid rgba(235, 58, 44, 0.78)'
                  : hud.boss.phase === 2
                    ? '1px solid rgba(224, 102, 54, 0.65)'
                    : '1px solid rgba(224, 138, 60, 0.42)',
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs sm:text-sm font-bold tracking-wide text-[#f7f3eb] truncate">
                {hud.boss.nameUk}
              </span>
              {hud.boss.introActive ? (
                <span className="text-[11px] font-semibold text-[#f3ba78] shrink-0">
                  Вихід на бій
                </span>
              ) : hud.boss.stunned ? (
                <span className="text-[11px] font-semibold text-[#f2c864] shrink-0">
                  Приголомшений · ×2 шкода
                </span>
              ) : hud.boss.phase === 4 ? (
                <span className="text-[11px] font-semibold text-[#ff4d42] shrink-0">
                  Етап IV · {hud.boss.attackLabelUk ?? 'Смертельна лють'}
                </span>
              ) : hud.boss.phase === 3 ? (
                <span className="text-[11px] font-semibold text-[#ff6d4d] shrink-0">
                  Етап III · {hud.boss.attackLabelUk ?? 'Натиск'}
                </span>
              ) : hud.boss.phase === 2 ? (
                <span className="text-[11px] font-semibold text-[#ef8454] shrink-0">
                  Етап II · {hud.boss.attackLabelUk ?? 'Лють'}
                </span>
              ) : (
                <span className="text-[11px] font-medium text-[#d6c9b4] shrink-0">
                  Етап I{hud.boss.attackLabelUk ? ` · ${hud.boss.attackLabelUk}` : ''}
                </span>
              )}
            </div>
            <span className="text-xs font-semibold text-[#d6c9b4] font-mono-num shrink-0">
              {hud.boss.hp}/{hud.boss.maxHp}
            </span>
          </div>
          <div
            className="relative w-full h-2.5 rounded-sm overflow-hidden"
            style={{ backgroundColor: 'rgba(247, 243, 235, 0.1)' }}
          >
            <div
              className="h-full transition-all duration-150"
              style={{
                width: `${Math.max(0, Math.min(100, (hud.boss.hp / Math.max(1, hud.boss.maxHp)) * 100))}%`,
                backgroundColor: hud.boss.stunned
                  ? '#eab343'
                  : hud.boss.phase === 4
                    ? '#b91c1c'
                    : hud.boss.phase === 3
                      ? '#dc2f24'
                      : hud.boss.phase === 2
                        ? '#de602d'
                        : '#c87532',
              }}
            />
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-[25%] w-px"
              style={{ backgroundColor: 'rgba(18, 15, 12, 0.72)' }}
            />
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-[50%] w-px"
              style={{ backgroundColor: 'rgba(18, 15, 12, 0.72)' }}
            />
            <span
              aria-hidden="true"
              className="absolute inset-y-0 left-[75%] w-px"
              style={{ backgroundColor: 'rgba(18, 15, 12, 0.72)' }}
            />
          </div>
        </div>
      )}

      {/* Transient center-top event banner */}
      {hud.bannerTextUk && (
        <div
          className={`absolute ${hud.boss ? 'top-[8.95rem] md:top-[5.15rem]' : 'top-28 md:top-5'} left-1/2 -translate-x-1/2 max-w-[calc(100vw-2rem)] px-4 py-2 rounded-lg text-center pointer-events-none`}
          style={{
            backgroundColor: 'rgba(18, 15, 12, 0.84)',
            border: '1px solid rgba(224, 138, 60, 0.35)',
          }}
        >
          <span className="text-xs sm:text-sm font-medium text-[#f7f3eb] leading-snug">
            {hud.bannerTextUk}
          </span>
        </div>
      )}
    </div>
  );
}
