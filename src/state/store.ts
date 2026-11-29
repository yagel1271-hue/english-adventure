import { create } from 'zustand';
import type { Avatar, Profile } from '../engine/model';
import { newProfile } from '../engine/model';
import { load, save, uid, type AppData, type DeviceSettings } from '../services/storage';
import { configureAudio } from '../services/audio';
import { setSfx } from '../services/sfx';

export type Screen =
  | { name: 'profiles' }
  | { name: 'newProfile' }
  | { name: 'placement' }
  | { name: 'map' }
  | { name: 'zone'; zoneId: string }
  | { name: 'run'; mode: 'unit' | 'boss' | 'review'; zoneId?: string; unitId?: string; nonce?: number }
  | { name: 'house' }
  | { name: 'backpack' }
  | { name: 'editHero' }
  | { name: 'world3d' }
  | { name: 'parent' };

interface State {
  data: AppData;
  profileId: string | null;
  screen: Screen;
  go: (s: Screen) => void;
  selectProfile: (id: string | null) => void;
  createProfile: (name: string, avatar: Avatar) => string;
  update: (fn: (p: Profile) => void) => void;
  updateProfileById: (id: string, fn: (p: Profile) => void) => void;
  deleteProfile: (id: string) => void;
  setDevice: (d: Partial<DeviceSettings>) => void;
  setParent: (pin: { pinHash: string; salt: string }) => void;
  replaceAll: (d: AppData) => void;
}

const initial = load();
configureAudio(initial.device);
setSfx(initial.device.sfx);

function commit(data: AppData) {
  save(data);
  return { data };
}

export const useStore = create<State>((set, get) => ({
  data: initial,
  profileId: null,
  screen: { name: 'profiles' },
  go: (screen) => {
    set({ screen });
    window.scrollTo(0, 0);
  },
  selectProfile: (id) => set({ profileId: id }),
  createProfile: (name, avatar) => {
    const p = newProfile(name, avatar, uid());
    const data = { ...get().data, profiles: [...get().data.profiles, p] };
    set({ ...commit(data), profileId: p.id });
    return p.id;
  },
  update: (fn) => {
    const id = get().profileId;
    if (id) get().updateProfileById(id, fn);
  },
  updateProfileById: (id, fn) => {
    const data = get().data;
    const profiles = data.profiles.map((p) => {
      if (p.id !== id) return p;
      const copy = structuredClone(p);
      fn(copy);
      return copy;
    });
    set(commit({ ...data, profiles }));
  },
  deleteProfile: (id) => {
    const data = get().data;
    set({ ...commit({ ...data, profiles: data.profiles.filter((p) => p.id !== id) }), profileId: get().profileId === id ? null : get().profileId });
  },
  setDevice: (d) => {
    const data = get().data;
    const device = { ...data.device, ...d };
    configureAudio(device);
    setSfx(device.sfx);
    set(commit({ ...data, device }));
  },
  setParent: (pin) => {
    const data = get().data;
    set(commit({ ...data, parent: { ...data.parent, ...pin } }));
  },
  replaceAll: (d) => {
    configureAudio(d.device);
    set({ ...commit(d), profileId: null, screen: { name: 'profiles' } });
  },
}));

export function useProfile(): Profile {
  const { data, profileId } = useStore();
  const p = data.profiles.find((x) => x.id === profileId);
  if (!p) throw new Error('no profile');
  return p;
}
