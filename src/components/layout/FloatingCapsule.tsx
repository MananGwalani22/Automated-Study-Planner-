import React from 'react';
import { useFocusTimer } from '../../hooks/useFocusTimer.ts';
import { useTopics } from '../../hooks/useTopics.ts';
import { ViewKey } from '../../lib/types.ts';

interface FloatingCapsuleProps {
  currentView: ViewKey;
  onNavigate: (view: ViewKey) => void;
}

export const FloatingCapsule: React.FC<FloatingCapsuleProps> = ({
  currentView,
  onNavigate,
}) => {
  const { state, toggle } = useFocusTimer();
  const { topics } = useTopics();
  const { isRunning, mode, pomoMinutes, seconds, selectedTopicId } = state;

  if (!isRunning || currentView === 'focus') {
    return null;
  }

  const activeTopic = topics.find((t) => t.id === selectedTopicId);
  const leftSeconds = mode === 'pomodoro' ? Math.max(0, pomoMinutes * 60 - seconds) : seconds;

  const fmt = (s: number) =>
    `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div id="cap" className="on" role="status" aria-live="polite">
      <b>{fmt(leftSeconds)}</b>&nbsp;
      <span style={{ maxWidth: '140px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {activeTopic?.name || 'Study Topic'}
      </span>
      <button className="tx" onClick={toggle} style={{ padding: '0 6px' }}>
        Pause
      </button>
      <button className="tx" onClick={() => onNavigate('focus')} style={{ padding: '0 6px' }}>
        Open
      </button>
    </div>
  );
};
