import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../hooks/useAuth.ts';
import { useTopics } from '../hooks/useTopics.ts';
import { api, safeStorage } from '../lib/api.ts';
import {
  FocusMode,
  PomoMinutes,
  FocusTimerState,
  FocusTimerContext,
} from './focusTimerContextDef.ts';

const getStorageKey = (userId: string) => `meridian_focus_timer_${userId}`;

interface StoredTimerData {
  mode: FocusMode;
  pomoMinutes: PomoMinutes;
  isRunning: boolean;
  seconds: number;
  selectedTopicId: string | null;
  startedAt: string | null;
  lastTick: number;
}

export const FocusTimerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { topics } = useTopics();
  const userId = user?.id || 'demo-user';

  const [mode, setModeState] = useState<FocusMode>('stopwatch');
  const [pomoMinutes, setPomoMinutesState] = useState<PomoMinutes>(25);
  const [isRunning, setIsRunning] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [selectedTopicId, setSelectedTopicIdState] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<string | null>(null);

  const initialLoadDone = useRef(false);

  // Load from write-through localStorage on mount / user change
  useEffect(() => {
    try {
      const raw = safeStorage.getItem(getStorageKey(userId));
      if (raw) {
        const stored: StoredTimerData = JSON.parse(raw);
        setModeState(stored.mode);
        setPomoMinutesState(stored.pomoMinutes);
        setSelectedTopicIdState(stored.selectedTopicId);
        setStartedAt(stored.startedAt);

        if (stored.isRunning && stored.lastTick) {
          const elapsedSinceLastTick = Math.floor((Date.now() - stored.lastTick) / 1000);
          const restoredSeconds = stored.seconds + Math.max(0, elapsedSinceLastTick);
          setSeconds(restoredSeconds);
          setIsRunning(true);
        } else {
          setSeconds(stored.seconds);
          setIsRunning(false);
        }
      }
    } catch (e) {
      console.warn('Error reading stored focus timer:', e);
    }
    initialLoadDone.current = true;
  }, [userId]);

  // Sync default topic if none selected
  useEffect(() => {
    if (!selectedTopicId && topics.length > 0) {
      setSelectedTopicIdState(topics[0].id);
    }
  }, [topics, selectedTopicId]);

  // Write-through cache to localStorage
  useEffect(() => {
    if (!initialLoadDone.current) return;
    const data: StoredTimerData = {
      mode,
      pomoMinutes,
      isRunning,
      seconds,
      selectedTopicId,
      startedAt,
      lastTick: Date.now(),
    };
    safeStorage.setItem(getStorageKey(userId), JSON.stringify(data));
  }, [mode, pomoMinutes, isRunning, seconds, selectedTopicId, startedAt, userId]);

  // Flow class on document.body
  useEffect(() => {
    if (isRunning) {
      document.body.classList.add('flow');
    } else {
      document.body.classList.remove('flow');
    }
    return () => {
      document.body.classList.remove('flow');
    };
  }, [isRunning]);

  const finishAndLog = useCallback(async (): Promise<{ minutesLogged: number }> => {
    const elapsedMinutes = Math.round(seconds / 60);
    setIsRunning(false);

    if (elapsedMinutes > 0 && user) {
      const sessionStart = startedAt || new Date(Date.now() - seconds * 1000).toISOString();
      const sessionEnd = new Date().toISOString();

      await api.logSession(user.id, {
        topicId: selectedTopicId,
        mode,
        startedAt: sessionStart,
        endedAt: sessionEnd,
        minutes: elapsedMinutes,
      });
    }

    setSeconds(0);
    setStartedAt(null);
    return { minutesLogged: elapsedMinutes };
  }, [seconds, user, startedAt, selectedTopicId, mode]);

  // Timer Tick effect
  useEffect(() => {
    if (!isRunning) return;

    const interval = setInterval(() => {
      setSeconds((prev) => {
        const next = prev + 1;
        // Check pomodoro completion
        if (mode === 'pomodoro' && next >= pomoMinutes * 60) {
          finishAndLog();
          return 0;
        }
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [isRunning, mode, pomoMinutes, finishAndLog]);

  const start = () => {
    if (!startedAt) {
      setStartedAt(new Date().toISOString());
    }
    setIsRunning(true);
  };

  const pause = () => {
    setIsRunning(false);
  };

  const toggle = () => {
    if (isRunning) pause();
    else start();
  };

  const reset = () => {
    setIsRunning(false);
    setSeconds(0);
    setStartedAt(null);
  };

  const setMode = (newMode: FocusMode) => {
    setIsRunning(false);
    setSeconds(0);
    setStartedAt(null);
    setModeState(newMode);
  };

  const setPomoMinutes = (pomo: PomoMinutes) => {
    setIsRunning(false);
    setSeconds(0);
    setStartedAt(null);
    setPomoMinutesState(pomo);
  };

  const setSelectedTopicId = (topicId: string | null) => {
    setSelectedTopicIdState(topicId);
  };

  const state: FocusTimerState = {
    mode,
    pomoMinutes,
    isRunning,
    seconds,
    selectedTopicId,
    startedAt,
  };

  return (
    <FocusTimerContext.Provider
      value={{
        state,
        setMode,
        setPomoMinutes,
        setSelectedTopicId,
        start,
        pause,
        toggle,
        finishAndLog,
        reset,
      }}
    >
      {children}
    </FocusTimerContext.Provider>
  );
};
