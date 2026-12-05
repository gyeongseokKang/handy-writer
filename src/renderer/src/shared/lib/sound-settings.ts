import { create } from "zustand";

import type { Sound } from "@/shared/lib/sounds/engine";
import { typeSound } from "@/shared/lib/sounds/type";

const EFFECTS_KEY = "handy-writer:sound-effects";
const TYPING_KEY = "handy-writer:sound-typing";
const VOLUME_KEY = "handy-writer:sound-volume";

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 저장하지 못해도 이번 실행에서는 그대로 쓴다.
  }
}

function readVolume() {
  const value = Number(read(VOLUME_KEY));
  return read(VOLUME_KEY) === null || Number.isNaN(value) ? 0.6 : Math.min(1, Math.max(0, value));
}

interface SoundSettingsState {
  /** 복사·삭제·AI 완료 같은 동작의 효과음 (기본 켜짐) */
  effects: boolean;
  /** 글자를 칠 때 나는 타자 소리 (기본 꺼짐) */
  typing: boolean;
  volume: number;
  setEffects: (effects: boolean) => void;
  setTyping: (typing: boolean) => void;
  setVolume: (volume: number) => void;
}

export const useSoundSettings = create<SoundSettingsState>((set) => ({
  effects: read(EFFECTS_KEY) !== "0",
  typing: read(TYPING_KEY) === "1",
  volume: readVolume(),
  setEffects: (effects) => {
    save(EFFECTS_KEY, effects ? "1" : "0");
    set({ effects });
  },
  setTyping: (typing) => {
    save(TYPING_KEY, typing ? "1" : "0");
    set({ typing });
  },
  setVolume: (volume) => {
    save(VOLUME_KEY, String(volume));
    set({ volume });
  },
}));

/** 설정에서 효과음이 켜져 있을 때만 소리를 낸다. */
export function playEffect(sound: Sound) {
  if (useSoundSettings.getState().effects) sound.play();
}

/** 타자 소리 설정이 켜져 있을 때만 소리를 낸다. 음높이를 조금씩 달리해 기계처럼 들리지 않게 한다. */
export function playTyping() {
  if (useSoundSettings.getState().typing) typeSound.play({ pitch: 0.94 + Math.random() * 0.12, volume: 0.7 });
}
