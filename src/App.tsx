import { useEffect } from 'react';
import { Icon, Toaster, toast } from './components/ui';
import { useRoute, navigate } from './lib/router';
import { ErrorBoundary } from './components/ErrorBoundary';
import { getSaveError, useData } from './lib/store';
import { TodayScreen } from './screens/Today';
import { TrainScreen, IntervalScreen } from './screens/Train';
import { SessionScreen } from './screens/Session';
import { FoodScreen } from './screens/Food';
import { ActivityScreen } from './screens/Activity';
import { ProgressScreen, ExerciseDetail } from './screens/Progress';
import { CoachScreen } from './screens/Coach';
import { CheckInScreen } from './screens/CheckIn';
import { SettingsScreen } from './screens/Settings';
import { maybeAutoBackup } from './lib/cloud';

const TABS = [
  { id: 'today', label: 'Today', icon: 'today' },
  { id: 'train', label: 'Train', icon: 'train' },
  { id: 'food', label: 'Nutrition', icon: 'food' },
  { id: 'activity', label: 'Activity', icon: 'activity' },
  { id: 'progress', label: 'Progress', icon: 'progress' },
];

const TAB_OF: Record<string, string> = { session: 'train', interval: 'train', exercise: 'progress', checkin: 'progress', coach: 'progress', settings: 'today' };

export function App() {
  const data = useData();
  const [route, a, b] = useRoute();
  const err = getSaveError();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [route, a, b]);
  useEffect(() => {
    if (err) toast(err);
  }, [err, data]);
  useEffect(() => {
    maybeAutoBackup();
    const onVis = () => { if (document.visibilityState === 'visible') maybeAutoBackup(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  let screen;
  switch (route) {
    case 'train': screen = <TrainScreen />; break;
    case 'session': screen = <SessionScreen key={`${a}/${b}`} sessionId={a} date={b} />; break;
    case 'interval': screen = <IntervalScreen sessionId={a} date={b} />; break;
    case 'food': screen = <FoodScreen />; break;
    case 'activity': screen = <ActivityScreen />; break;
    case 'progress': screen = <ProgressScreen />; break;
    case 'exercise': screen = <ExerciseDetail id={a} />; break;
    case 'coach': screen = <CoachScreen />; break;
    case 'checkin': screen = <CheckInScreen />; break;
    case 'settings': screen = <SettingsScreen key={data.createdAt} focus={a} />; break;
    default: screen = <TodayScreen />;
  }
  const activeTab = TAB_OF[route] ?? route;
  const hideTabs = route === 'interval' || route === 'coach';

  return (
    <div className={`app ${hideTabs ? 'no-tabs' : ''}`}>
      <main><ErrorBoundary key={[route, a, b].join('/')}>{screen}</ErrorBoundary></main>
      {!hideTabs && (
        <nav className="tabbar" aria-label="Main">
          {TABS.map((t) => (
            <button key={t.id} className={activeTab === t.id ? 'on' : ''} onClick={() => navigate(t.id)} aria-current={activeTab === t.id ? 'page' : undefined}>
              <Icon name={t.icon} size={23} />
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
      )}
      <Toaster />
    </div>
  );
}
