import { useEffect, useState } from 'react';
import { AppData, Profile, fourColorOn, load, save, upsertProfile } from './profiles/store';
import { DamagedSave } from './ui/Recovery';
import { TableScreen } from './ui/TableScreen';
import { DrillsScreen, Home, LessonsScreen, LibraryScreen, ParentScreen, ProfilePicker, Screen, SettingsScreen } from './ui/screens';

/**
 * Top-level app: holds all saved data and which screen is showing.
 * Every change to a profile goes through setProfile so it is saved at once.
 */
export default function App() {
  const [opened] = useState(() => load());
  const [data, setData] = useState<AppData>(opened.data);
  // While a damaged save has no good copy, nothing is written until the player chooses.
  const [locked, setLocked] = useState(opened.status === 'damaged');
  const [notice, setNotice] = useState(opened.status === 'restored');
  const [saveFailed, setSaveFailed] = useState(false);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [screen, setScreen] = useState<Screen | 'parent'>('home');

  useEffect(() => { if (!locked) setSaveFailed(!save(data) && data.profiles.length > 0); }, [data, locked]);

  const profile = data.profiles.find((p) => p.id === profileId) ?? null;
  const setProfile = (p: Profile) => setData((d) => upsertProfile(d, p));
  const go = (s: Screen) => { setScreen(s); window.scrollTo?.(0, 0); };

  // The four-color deck is a whole-page CSS switch (clubs green, diamonds blue).
  const four = profile ? fourColorOn(profile) : false;
  useEffect(() => { document.documentElement.classList.toggle('four-color', four); }, [four]);

  let body;
  if (locked) body = <DamagedSave raw={opened.raw ?? ''} onFresh={() => setLocked(false)} />;
  else if (screen === 'parent') body = <ParentScreen data={data} onData={setData} back={() => setScreen('home')} />;
  else if (!profile) {
    body = (
      <ProfilePicker
        data={data}
        onPick={(id) => { window.scrollTo?.(0, 0); setProfileId(id); setScreen('home'); setData((d) => ({ ...d, lastProfileId: id })); }}
        onAdd={(p) => setData((d) => upsertProfile(d, p))}
        onParent={() => setScreen('parent')}
      />
    );
  } else if (screen === 'table') body = <TableScreen profile={profile} onProfile={setProfile} onExit={() => go('home')} />;
  else if (screen === 'lessons') body = <LessonsScreen p={profile} onProfile={setProfile} back={() => go('home')} />;
  else if (screen === 'drills') body = <DrillsScreen p={profile} onProfile={setProfile} back={() => go('home')} />;
  else if (screen === 'library') body = <LibraryScreen p={profile} back={() => go('home')} />;
  else if (screen === 'settings') body = <SettingsScreen p={profile} onChange={setProfile} back={() => go('home')} />;
  else body = <Home p={profile} go={go} onSwitch={() => setProfileId(null)} />;

  return (
    <div className="app">
      {notice && (
        <div className="card-panel row" role="status" style={{ marginBottom: 12 }}>
          <span>The latest save was damaged, so your last good copy was restored. Anything from the most recent visit may be missing.</span>
          <span className="spacer" />
          <button className="btn small" onClick={() => setNotice(false)}>OK</button>
        </div>
      )}
      {saveFailed && (
        <div className="card-panel" role="alert" style={{ marginBottom: 12 }}>
          This browser isn't saving your progress. Storage may be full or blocked (private browsing does this). Download a backup from Parent view before you close the page.
        </div>
      )}
      {body}
      <footer className="footer">
        Strategy videos by Daniel Negreanu on YouTube (@dnegspoker). This trainer is an independent study tool and is not affiliated with him.
      </footer>
    </div>
  );
}
