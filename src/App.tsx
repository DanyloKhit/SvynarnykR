import { useEffect, useRef, useState } from 'react';
import { EndModal } from './components/EndModal';
import { GameHUD } from './components/GameHUD';
import { PauseModal } from './components/PauseModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { BarnSceneController } from './game/BarnScene';
import {
  MAX_PLAYER_HP,
  loadAudioVolume,
  loadBestTimeSec,
  loadBlackoutMode,
  loadMouseSens,
} from './game/rules';
import type { HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  outcome: null,
  missionStage: 'find_cat',
  catFound: false,
  pigsAlive: 28,
  pigsTotal: 28,
  kingDefeated: false,
  kingRewardClaimed: false,
  hp: MAX_PLAYER_HP,
  maxHp: MAX_PLAYER_HP,
  elapsedSec: 0,
  bestTimeSec: loadBestTimeSec(),
  isNewRecord: false,
  catAngered: false,
  catShotsTaken: 0,
  activeWeapon: null,
  ownedWeapons: [],
  ammo: 0,
  maxAmmo: 0,
  weaponAmmo: {},
  weaponMaxAmmo: {},
  gunsFound: 0,
  totalGunsInRun: 8,
  boarsKilled: 0,
  hitMarkerKind: null,
  sprinting: false,
  interactPrompt: null,
  damageFlash: 0,
  muted: false,
  masterVolume: loadAudioVolume(),
  mouseSensitivity: loadMouseSens(),
  isTouchDevice: false,
  isPcDevice: false,
  blackoutMode: loadBlackoutMode(),
  bannerTextUk: null,
  boss: null,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<BarnSceneController | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const ctrl = new BarnSceneController(mount, (snap) => setHud(snap), autostart);
    controllerRef.current = ctrl;

    return () => {
      ctrl.dispose();
      controllerRef.current = null;
    };
  }, []);

  return (
    <main className="relative w-full h-full overflow-hidden">
      {/* Isolated WebGL mount container */}
      <div ref={canvasMountRef} className="fixed inset-0 w-full h-full" />

      {hud.phase === 'title' && (
        <TitleScreen
          bestTimeSec={hud.bestTimeSec}
          blackoutMode={hud.blackoutMode}
          isTouchDevice={hud.isTouchDevice}
          onToggleBlackout={() => controllerRef.current?.toggleBlackoutMode()}
          onStart={() => controllerRef.current?.startGame()}
        />
      )}

      {hud.phase === 'playing' && (
        <>
          <GameHUD
            hud={hud}
            onToggleMute={() => controllerRef.current?.toggleMute()}
            onPause={() => controllerRef.current?.pauseGame()}
          />
          <TouchControls
            activeWeapon={hud.activeWeapon}
            ownedWeapons={hud.ownedWeapons}
            ammo={hud.ammo}
            maxAmmo={hud.maxAmmo}
            weaponAmmo={hud.weaponAmmo}
            weaponMaxAmmo={hud.weaponMaxAmmo}
            sprinting={hud.sprinting}
            interactPrompt={hud.interactPrompt}
            isTouchDevice={hud.isTouchDevice}
            onJoystick={(x, y) => controllerRef.current?.setJoystick(x, y)}
            onLookDelta={(dx, dy) => controllerRef.current?.addLookDelta(dx, dy)}
            onQuickTurn={() => controllerRef.current?.quickTurn180()}
            onCycleWeapon={() => controllerRef.current?.cycleWeapon()}
            onSelectWeapon={(w) => controllerRef.current?.selectWeapon(w)}
            onFire={() => controllerRef.current?.triggerFire()}
            onInteract={() => controllerRef.current?.triggerInteract()}
          />
        </>
      )}

      {hud.phase === 'paused' && (
        <PauseModal
          masterVolume={hud.masterVolume}
          mouseSensitivity={hud.mouseSensitivity}
          muted={hud.muted}
          blackoutMode={hud.blackoutMode}
          onToggleBlackout={() => controllerRef.current?.toggleBlackoutMode()}
          onVolumeChange={(v) => controllerRef.current?.setMasterVolume(v)}
          onSensitivityChange={(s) => controllerRef.current?.setMouseSensitivity(s)}
          onToggleMute={() => controllerRef.current?.toggleMute()}
          onResume={() => controllerRef.current?.resumeGame()}
          onRestart={() => controllerRef.current?.restartGame()}
          onTitle={() => controllerRef.current?.returnToTitle()}
        />
      )}

      {hud.phase === 'gameover' && (
        <EndModal
          hud={hud}
          onPlayAgain={() => controllerRef.current?.restartGame()}
          onTitle={() => controllerRef.current?.returnToTitle()}
        />
      )}
    </main>
  );
}
