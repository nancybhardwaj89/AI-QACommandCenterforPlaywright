import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { useLiveRuns } from './hooks/useLiveRun';
import Dashboard from './pages/Dashboard';
import TestSuites from './pages/TestSuites';
import TestRuns from './pages/TestRuns';
import RunDetail from './pages/RunDetail';
import Failures from './pages/Failures';
import FailureDetail from './pages/FailureDetail';
import AIInsights from './pages/AIInsights';
import Trends from './pages/Trends';
import SettingsPage from './pages/Settings';
import NotFound from './pages/NotFound';

export default function App() {
  const live = useLiveRuns();

  return (
    <Layout activeRun={live.activeRun} connection={live.connection}>
      <Routes>
        <Route path="/" element={<Dashboard live={live} />} />
        <Route path="/suites" element={<TestSuites live={live} />} />
        <Route path="/runs" element={<TestRuns live={live} />} />
        <Route path="/runs/:id" element={<RunDetail live={live} />} />
        <Route path="/failures" element={<Failures />} />
        <Route path="/failures/:resultId" element={<FailureDetail />} />
        <Route path="/insights" element={<AIInsights />} />
        <Route path="/trends" element={<Trends />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}

export type LiveContext = ReturnType<typeof useLiveRuns>;
