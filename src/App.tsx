import { useStore } from './state/store';
import { Profiles, NewProfile, Placement, EditHero } from './ui/screens/Start';
import { MapScreen, ZoneScreen } from './ui/screens/World';
import { Run } from './ui/screens/Run';
import { House, Backpack } from './ui/screens/Home';
import { Parent } from './ui/screens/Parent';
import { World3D } from './ui/screens/World3D';

export default function App() {
  const { screen, profileId, data } = useStore();
  const hasProfile = !!profileId && data.profiles.some((p) => p.id === profileId);
  const needsProfile = !['profiles', 'newProfile', 'parent'].includes(screen.name);
  if (needsProfile && !hasProfile) return <Profiles />;
  switch (screen.name) {
    case 'profiles': return <Profiles />;
    case 'newProfile': return <NewProfile />;
    case 'placement': return <Placement />;
    case 'map': return <MapScreen />;
    case 'zone': return <ZoneScreen zoneId={screen.zoneId} />;
    case 'run': return <Run key={screen.nonce ?? 0} screen={screen} />;
    case 'house': return <House />;
    case 'backpack': return <Backpack />;
    case 'editHero': return <EditHero />;
    case 'world3d': return <World3D key={data.profiles.find((x) => x.id === profileId)?.world?.current ?? 'w1'} />;
    case 'parent': return <Parent />;
  }
}
