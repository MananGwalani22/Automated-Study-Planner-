import React from 'react';
import { useTopics } from '../../hooks/useTopics.ts';
import { useFocusTimer } from '../../hooks/useFocusTimer.ts';
import { LcdClock } from '../focus/LcdClock.tsx';
import { ViewKey } from '../../lib/types.ts';

interface FocusViewProps {
  onNavigate: (view: ViewKey) => void;
}

export const FocusView: React.FC<FocusViewProps> = ({ onNavigate }) => {
  const { topics } = useTopics();
  const {
    state,
    setMode,
    setPomoMinutes,
    setSelectedTopicId,
    toggle,
    finishAndLog,
  } = useFocusTimer();

  const { mode, pomoMinutes, isRunning, seconds, selectedTopicId } = state;

  if (topics.length === 0) {
    return (
      <div>
        <h1 className="title">Focus</h1>
        <div className="grp" style={{ marginTop: '22px' }}>
          <div className="row" style={{ padding: '20px 16px', flexWrap: 'wrap' }}>
            <span className="mute" style={{ flex: 1 }}>
              Add your topics first. Then pick one here and start the timer.
            </span>
            <button className="btn" onClick={() => onNavigate('plan')}>
              Add topics
            </button>
          </div>
        </div>
      </div>
    );
  }

  const activeTopic = topics.find((t) => t.id === selectedTopicId) || topics[0];
  const displaySeconds = mode === 'pomodoro' ? Math.max(0, pomoMinutes * 60 - seconds) : seconds;
  const totalSeconds = mode === 'pomodoro' ? pomoMinutes * 60 : undefined;

  const handleFinishAndLog = async () => {
    const { minutesLogged } = await finishAndLog();
    if (minutesLogged > 0) {
      onNavigate('progress');
    }
  };

  return (
    <div>
      <h1 className="title">Focus</h1>
      <p className="sub">Pick a topic and start. Time is logged to it when you finish.</p>

      {/* Mode Selector */}
      <div className="ctr" style={{ marginTop: '22px' }}>
        <div className="seg">
          <button
            className={mode === 'stopwatch' ? 'on' : ''}
            onClick={() => setMode('stopwatch')}
          >
            Stopwatch
          </button>
          <button
            className={mode === 'pomodoro' ? 'on' : ''}
            onClick={() => setMode('pomodoro')}
          >
            Pomodoro
          </button>
        </div>
      </div>

      {/* LCD Clock Display */}
      <LcdClock
        seconds={displaySeconds}
        totalSeconds={totalSeconds}
        isRunning={isRunning}
      />

      {/* Topic Selector */}
      <div className="ctr" style={{ marginTop: 0 }}>
        <select
          value={activeTopic?.id || ''}
          onChange={(e) => setSelectedTopicId(e.target.value)}
          aria-label="Topic"
        >
          {topics.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      </div>

      {/* Action Buttons */}
      <div className="ctr">
        <button className="btn" onClick={toggle}>
          {isRunning ? 'Pause' : seconds > 0 ? 'Resume' : 'Start'}
        </button>
        <button className="btn g" onClick={handleFinishAndLog}>
          Finish and log
        </button>
      </div>

      {/* Pomodoro Duration Choice */}
      {mode === 'pomodoro' && (
        <div className="ctr">
          <div className="seg">
            <button
              className={pomoMinutes === 25 ? 'on' : ''}
              onClick={() => setPomoMinutes(25)}
            >
              25 / 5
            </button>
            <button
              className={pomoMinutes === 50 ? 'on' : ''}
              onClick={() => setPomoMinutes(50)}
            >
              50 / 10
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
