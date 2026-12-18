import { useRef, useState } from 'react';
import { WEAPONS } from '../game/rules';
import type { InteractPrompt, WeaponId } from '../game/types';

interface TouchControlsProps {
  activeWeapon: WeaponId | null;
  ownedWeapons: WeaponId[];
  ammo: number;
  maxAmmo: number;
  weaponAmmo: Partial<Record<WeaponId, number>>;
  weaponMaxAmmo: Partial<Record<WeaponId, number>>;
  sprinting: boolean;
  interactPrompt: InteractPrompt | null;
  isTouchDevice: boolean;
  onJoystick: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onQuickTurn: () => void;
  onCycleWeapon: () => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onFire: () => void;
  onInteract: () => void;
}

export function TouchControls({
  activeWeapon,
  ownedWeapons,
  ammo,
  maxAmmo,
  weaponAmmo,
  weaponMaxAmmo,
  sprinting,
  interactPrompt,
  isTouchDevice,
  onJoystick,
  onLookDelta,
  onQuickTurn,
  onCycleWeapon,
  onSelectWeapon,
  onFire,
  onInteract,
}: TouchControlsProps) {
  const [joyActive, setJoyActive] = useState(false);
  const [joyOrigin, setJoyOrigin] = useState<{ x: number; y: number } | null>(null);

  const knobRef = useRef<HTMLDivElement | null>(null);
  const joyPointerId = useRef<number | null>(null);
  const joyCenter = useRef({ x: 0, y: 0 });

  const lookPointerId = useRef<number | null>(null);
  const lastLookPos = useRef({ x: 0, y: 0 });

  const maxRadius = 46;
  const deadzone = 0.1;

  const setKnobVisual = (kx: number, ky: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;
    }
  };

  const updateStick = (clientX: number, clientY: number) => {
    const dx = clientX - joyCenter.current.x;
    const dy = clientY - joyCenter.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0.001 ? Math.sin(angle) * clamped : 0;
    setKnobVisual(kx, ky);

    const norm = clamped / maxRadius;
    if (norm <= deadzone) {
      onJoystick(0, 0);
      return;
    }
    const curved = Math.pow((norm - deadzone) / (1 - deadzone), 1.15);
    const dirX = dist > 0.001 ? dx / dist : 0;
    const dirY = dist > 0.001 ? dy / dist : 0;
    onJoystick(dirX * curved, -dirY * curved);
  };

  const resetStick = () => {
    joyPointerId.current = null;
    setJoyActive(false);
    setJoyOrigin(null);
    setKnobVisual(0, 0);
    onJoystick(0, 0);
  };

  const weaponSpec = activeWeapon ? WEAPONS[activeWeapon] : null;
  const mobileShowClass = isTouchDevice ? 'flex' : 'flex lg:hidden';
  const mobileBlockClass = isTouchDevice ? 'block' : 'block lg:hidden';
  const showDesktopHints = !isTouchDevice;

  return (
    <div className="fixed inset-0 pointer-events-none z-20">
      {/* Full playfield swipe-look layer (touch-only so PC mouse clicks hit the WebGL canvas directly) */}
      <div
        aria-label="Зона огляду камерою"
        className={`${mobileBlockClass} absolute top-20 right-0 bottom-0 left-0 pointer-events-auto touch-none`}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') return;
          if (lookPointerId.current !== null) return;
          lookPointerId.current = e.pointerId;
          lastLookPos.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'touch') return;
          if (lookPointerId.current !== e.pointerId) return;
          const dx = e.clientX - lastLookPos.current.x;
          const dy = e.clientY - lastLookPos.current.y;
          lastLookPos.current = { x: e.clientX, y: e.clientY };
          onLookDelta(dx, dy);
        }}
        onPointerUp={(e) => {
          if (lookPointerId.current !== e.pointerId) return;
          lookPointerId.current = null;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          lookPointerId.current = null;
        }}
      />

      {/* Dynamic floating thumbstick capture zone (bottom-left vertical phone thumb zone) */}
      <div
        aria-label="Віртуальний джойстик руху"
        data-testid="touch-joystick"
        className={`${mobileBlockClass} fixed left-0 bottom-0 w-[42%] h-[40%] max-w-[230px] max-h-[320px] pointer-events-auto touch-none`}
        onPointerDown={(e) => {
          if (e.pointerType !== 'touch') return;
          if (joyPointerId.current !== null) return;
          joyPointerId.current = e.pointerId;
          const cx = Math.max(64, Math.min(window.innerWidth * 0.36, e.clientX));
          const cy = Math.max(window.innerHeight * 0.6, Math.min(window.innerHeight - 64, e.clientY));
          joyCenter.current = { x: cx, y: cy };
          setJoyOrigin({ x: cx, y: cy });
          setJoyActive(true);
          e.currentTarget.setPointerCapture(e.pointerId);
          updateStick(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== 'touch') return;
          if (joyPointerId.current !== e.pointerId) return;
          updateStick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          if (joyPointerId.current !== e.pointerId) return;
          e.currentTarget.releasePointerCapture(e.pointerId);
          resetStick();
        }}
        onPointerCancel={() => {
          resetStick();
        }}
      >
        {/* Visual thumbstick ring (compact on 390px phones for generous margin to right controls) */}
        <div
          className="fixed w-24 h-24 sm:w-28 sm:h-28 rounded-full flex items-center justify-center pointer-events-none transition-opacity duration-100"
          style={{
            left: joyOrigin ? `${joyOrigin.x - 48}px` : '14px',
            top: joyOrigin ? `${joyOrigin.y - 48}px` : 'auto',
            bottom: joyOrigin ? 'auto' : 'max(1.5rem, env(safe-area-inset-bottom))',
            backgroundColor: joyActive ? 'rgba(20, 17, 14, 0.55)' : 'rgba(20, 17, 14, 0.36)',
            border: sprinting
              ? '2px solid rgba(224, 138, 60, 0.85)'
              : '1.5px solid rgba(247, 243, 235, 0.24)',
            opacity: joyActive ? 1 : 0.78,
          }}
        >
          <div
            className="w-10 h-10 sm:w-12 sm:h-12 rounded-full will-change-transform"
            ref={knobRef}
            style={{
              backgroundColor: sprinting ? '#e08a3c' : 'rgba(247, 243, 235, 0.88)',
              boxShadow: '0 3px 12px rgba(0, 0, 0, 0.5)',
            }}
          />
        </div>
      </div>

      {/* Bottom-right ergonomic action arc */}
      <div
        className="fixed right-3.5 sm:right-5 flex flex-col items-end gap-2.5 sm:gap-3 pointer-events-none"
        style={{ bottom: 'max(1.5rem, env(safe-area-inset-bottom))' }}
      >
        {interactPrompt && (
          <button
            type="button"
            tabIndex={-1}
            data-testid="interact-btn"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onInteract();
            }}
            onClick={(e) => {
              if (e.detail === 0) {
                e.currentTarget.blur();
                onInteract();
              }
            }}
            className="pointer-events-auto min-h-[48px] sm:min-h-[52px] px-4 sm:px-5 py-2.5 sm:py-3 rounded-xl font-semibold text-sm flex items-center gap-2.5 active:scale-95 transition-transform whitespace-nowrap"
            style={{
              backgroundColor:
                interactPrompt.kind === 'cat' || interactPrompt.kind === 'tyrchyk'
                  ? '#e08a3c'
                  : 'rgba(247, 243, 235, 0.94)',
              color: '#181410',
              boxShadow: '0 6px 20px rgba(0, 0, 0, 0.45)',
            }}
          >
            {showDesktopHints && (
              <kbd className="hidden lg:inline-flex items-center justify-center min-w-[22px] h-5 px-1.5 rounded bg-black/15 text-[11px] font-bold font-mono-num">
                E
              </kbd>
            )}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              {interactPrompt.kind === 'cat' ? (
                <path
                  d="M4 6l4 3h8l4-3v9a6 6 0 01-6 6h-4a6 6 0 01-6-6V6z"
                  stroke="#181410"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              ) : interactPrompt.kind === 'tyrchyk' ? (
                <>
                  <circle cx="12" cy="8" r="4" stroke="#181410" strokeWidth="2" />
                  <path
                    d="M5 20a7 7 0 0114 0"
                    stroke="#181410"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <path
                  d="M3 11h14l2 2v3h-4l-1 4h-3l1-4H3v-5z"
                  stroke="#181410"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
              )}
            </svg>
            <span>{interactPrompt.labelUk}</span>
          </button>
        )}

        <div className="flex items-end gap-2 sm:gap-3 pointer-events-none">
          {/* Quick 180-degree turn button for mobile/touch ergonomics */}
          <button
            type="button"
            tabIndex={-1}
            data-testid="turn-180-btn"
            aria-label="Швидкий розворот на 180 градусів"
            onPointerDown={(e) => {
              e.stopPropagation();
              e.currentTarget.blur();
              onQuickTurn();
            }}
            onClick={(e) => {
              if (e.detail === 0) {
                e.currentTarget.blur();
                onQuickTurn();
              }
            }}
            className={`${mobileShowClass} pointer-events-auto w-11 h-11 sm:w-12 sm:h-12 rounded-full items-center justify-center active:scale-95 transition-transform`}
            style={{
              backgroundColor: 'rgba(20, 17, 14, 0.72)',
              border: '1.5px solid rgba(247, 243, 235, 0.24)',
              color: '#f7f3eb',
              boxShadow: '0 4px 14px rgba(0, 0, 0, 0.45)',
            }}
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M9 14l-4-4 4-4"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M5 10h9a5 5 0 010 10h-3"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>

          {weaponSpec && (
            <div className="flex items-end gap-2 sm:gap-3 pointer-events-none">
              {/* Mobile / Touch compact weapon cycle pill */}
              <button
                type="button"
                tabIndex={-1}
                disabled={ownedWeapons.length <= 1}
                aria-label={
                  ownedWeapons.length > 1
                    ? `Змінити зброю (${weaponSpec.nameUk})`
                    : `${weaponSpec.nameUk}: ${ammo} з ${maxAmmo}`
                }
                onPointerDown={(e) => {
                  if (ownedWeapons.length <= 1) return;
                  e.stopPropagation();
                  e.currentTarget.blur();
                  onCycleWeapon();
                }}
                onClick={(e) => {
                  if (e.detail === 0 && ownedWeapons.length > 1) {
                    e.currentTarget.blur();
                    onCycleWeapon();
                  }
                }}
                className={`${mobileShowClass} pointer-events-auto min-h-[46px] sm:min-h-[48px] px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl text-right flex-col justify-center active:scale-95 transition-transform`}
                style={{
                  backgroundColor: 'rgba(20, 17, 14, 0.8)',
                  border:
                    ownedWeapons.length > 1
                      ? '1px solid rgba(224, 138, 60, 0.45)'
                      : '1px solid rgba(247, 243, 235, 0.14)',
                }}
              >
                <div className="text-xs font-semibold text-[#f7f3eb] whitespace-nowrap flex items-center justify-end gap-1.5">
                  <span>{weaponSpec.nameUk}</span>
                  {ownedWeapons.length > 1 && (
                    <span className="text-[10px] text-[#e08a3c] font-mono-num">
                      {ownedWeapons.indexOf(activeWeapon!) + 1}/{ownedWeapons.length}
                    </span>
                  )}
                </div>
                <div
                  className="text-[11px] font-mono-num"
                  style={{ color: ammo <= 0 ? '#e06b50' : ammo <= 2 ? '#e8b24c' : '#d6cbb8' }}
                >
                  {ammo}/{maxAmmo}
                </div>
              </button>

              {/* Desktop [1] [2] [3] clickable Weapon Arsenal Bar */}
              {showDesktopHints && (
                <div
                  className="hidden lg:flex items-center gap-1.5 pointer-events-auto"
                  role="group"
                  aria-label="Доступна зброя"
                >
                  {ownedWeapons.map((wId, idx) => {
                    const spec = WEAPONS[wId];
                    const isActive = wId === activeWeapon;
                    const wAmmo = weaponAmmo[wId] ?? (isActive ? ammo : 0);
                    const wMax = weaponMaxAmmo[wId] ?? spec.maxAmmo;
                    const isEmpty = wAmmo <= 0;

                    return (
                      <button
                        key={wId}
                        type="button"
                        tabIndex={-1}
                        aria-pressed={isActive}
                        aria-label={`${idx + 1}: ${spec.nameUk}, ${wAmmo} з ${wMax}`}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.currentTarget.blur();
                          onSelectWeapon(wId);
                        }}
                        onClick={(e) => {
                          if (e.detail === 0) {
                            e.currentTarget.blur();
                            onSelectWeapon(wId);
                          }
                        }}
                        className="px-3 py-2 rounded-xl text-left flex items-center gap-2.5 active:scale-95 transition-transform"
                        style={{
                          backgroundColor: isActive
                            ? 'rgba(32, 26, 20, 0.92)'
                            : 'rgba(18, 15, 12, 0.72)',
                          border: isActive
                            ? '1.5px solid rgba(224, 138, 60, 0.85)'
                            : '1px solid rgba(247, 243, 235, 0.14)',
                          opacity: isEmpty && !isActive ? 0.58 : 1,
                        }}
                      >
                        <kbd
                          className="inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded text-[11px] font-bold font-mono-num"
                          style={{
                            backgroundColor: isActive
                              ? '#e08a3c'
                              : 'rgba(247, 243, 235, 0.12)',
                            color: isActive ? '#181410' : '#d6cbb8',
                          }}
                        >
                          {idx + 1}
                        </kbd>
                        <div className="flex flex-col leading-tight">
                          <span className="text-xs font-semibold text-[#f7f3eb] whitespace-nowrap">
                            {spec.nameUk}
                          </span>
                          <span
                            className="text-[11px] font-mono-num"
                            style={{ color: isEmpty ? '#c86a52' : '#d6cbb8' }}
                          >
                            {wAmmo}/{wMax}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Circular Fire button for mobile/touch; desktop uses Left Click / Space directly */}
              <button
                type="button"
                tabIndex={-1}
                data-testid="fire-btn"
                aria-label={`Постріл (${weaponSpec.nameUk})`}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.blur();
                  onFire();
                }}
                onClick={(e) => {
                  if (e.detail === 0) {
                    e.currentTarget.blur();
                    onFire();
                  }
                }}
                className={`${mobileShowClass} pointer-events-auto w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-full items-center justify-center active:scale-95 transition-transform`}
                style={{
                  backgroundColor: ammo > 0 ? '#e08a3c' : 'rgba(90, 82, 74, 0.82)',
                  color: '#181410',
                  border: '2px solid rgba(247, 243, 235, 0.38)',
                  boxShadow: '0 8px 24px rgba(0, 0, 0, 0.52)',
                }}
              >
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <circle cx="12" cy="12" r="7" stroke="#181410" strokeWidth="2" />
                  <path
                    d="M12 2v4M12 18v4M2 12h4M18 12h4"
                    stroke="#181410"
                    strokeWidth="2"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
